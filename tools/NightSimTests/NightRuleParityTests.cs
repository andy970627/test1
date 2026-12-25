using System;
using System.Collections.Generic;
using System.Linq;
using System.Numerics;
using NUnit.Framework;
using Odyssey.Core;
using Odyssey.Sim;

namespace Odyssey.Sim.Tests
{
    /// <summary>
    /// 期末修正總表 #5：模擬器要跟遊戲同一套規則，數字才能拿來當平衡依據。
    /// ② 偷襲後的雷鳴要先定身再衝刺（BlindGameLoop.Zeus 的 ThunderStun），過場期間命中不判定；
    /// ③ 帶人推石時每位助推者各自計時、每 2 秒在自己的位置喘一聲（CrewLine.cs）。
    /// </summary>
    public class NightRuleParityTests
    {
        sealed class Snapshot
        {
            public float Time;
            public CyclopsState State;
            public bool ThunderDriven, Charging;
            public float SinceHeard;
        }

        /// <summary>巨人禱告中（必定判偷襲），玩家在 8 m 內打他一下；可選在定身期間再打一下。全程不出別的聲音。</summary>
        sealed class AmbushBot : IBot
        {
            readonly float secondShotAt;
            public readonly List<Snapshot> Log = new();
            bool shotOne, shotTwo;
            public AmbushBot(float secondShotAt = -1f) => this.secondShotAt = secondShotAt;
            public string Name => "test-ambush";
            public string Blurb => "";

            public void NewNight(Night n)
            {
                n.Brain.TryPray();
                n.Player = CaveMap.Clamp(n.Brain.Position + new Vector2(-5f, -2f));
                n.StonesCarried = 3;
            }

            public Intent Decide(Night n)
            {
                var b = n.Brain;
                Log.Add(new Snapshot { Time = n.Time, State = b.State, ThunderDriven = b.ThunderDriven, Charging = b.Charging, SinceHeard = b.SecondsSinceHeardPlayer });
                if (!shotOne)
                {
                    shotOne = true;
                    return new Intent { SlingAtGiant = true };
                }
                if (secondShotAt > 0f && !shotTwo && n.Time >= secondShotAt)
                {
                    shotTwo = true;
                    return new Intent { SlingAtGiant = true };
                }
                return new Intent();
            }
        }

        static Night NewNight(int seed, float seconds, IReadOnlyList<Vector2> crewSpots = null) =>
            new Night(new SimConfig { NightSeconds = seconds }, seed, new DecoyMemory(), crewSpots ?? Array.Empty<Vector2>(), crewSpots?.Count ?? 0, Array.Empty<Vector2>());

        static Night NewNight(int seed, float seconds, float thunderCooldown) =>
            new Night(new SimConfig { NightSeconds = seconds, ThunderCooldown = thunderCooldown }, seed, new DecoyMemory(), Array.Empty<Vector2>(), 0, Array.Empty<Vector2>());

        /// <summary>找出第一下就打中（判偷襲）的種子；打中機率 70%，前幾個種子一定有。</summary>
        static (NightResult Result, AmbushBot Bot) FirstAmbush(float seconds, float secondShotAt = -1f, int startSeed = 1)
        {
            for (int seed = startSeed; seed < startSeed + 50; seed++)
            {
                var bot = new AmbushBot(secondShotAt);
                NightResult r = NewNight(seed, seconds).Run(bot);
                if (r.Ambushes >= 1 || r.FairHits >= 1)
                    return (r, bot);
            }
            Assert.Fail("50 個種子都沒打中，測試設定壞了");
            return default;
        }

        [Test]
        public void Ambush_StunsFirst_ThenChargesStillThunderDriven()
        {
            var (r, bot) = FirstAmbush(4f);
            Assert.AreEqual(1, r.Ambushes, "禱告中出手一定是偷襲");
            Assert.AreEqual(0, r.FairHits);

            // 偷襲之後的下一幀：雷鳴定身中，不是馬上衝刺。
            Snapshot after = bot.Log[1];
            Assert.AreEqual(CyclopsState.Stagger, after.State, "偷襲後要先定身（遊戲端 ThunderStun），模擬器卻直接衝刺");
            Assert.IsTrue(after.ThunderDriven);
            Assert.IsFalse(after.Charging);

            // 定身 2.5 秒內都不動。
            foreach (var s in bot.Log.Where(s => s.Time > 0.1f && s.Time < CyclopsBrain.StaggerSeconds - 0.1f))
                Assert.AreEqual(CyclopsState.Stagger, s.State, $"t={s.Time:0.00} 應該還在定身");

            // 定身結束：直接衝刺，仍是雷鳴驅動，也不算聽見你。
            Snapshot charge = bot.Log.FirstOrDefault(s => s.Time >= CyclopsBrain.StaggerSeconds + 0.1f);
            Assert.IsNotNull(charge, "巨人在定身結束前就抓到玩家了，測試距離要調");
            Assert.IsTrue(charge.Charging, "定身結束要衝刺");
            Assert.IsTrue(charge.ThunderDriven, "雷鳴後的衝刺仍是 ThunderDriven，補打不能判正面");
            Assert.Greater(charge.SinceHeard, ZeusLaw.HeardWindow, "定身結束不能算聽見你");
        }

        [Test]
        public void HitsDuringThunderScene_AreNotJudged()
        {
            // 遊戲端過場（2.5 秒）期間的命中直接略過；模擬器同樣不能再判一次偷襲或正面。
            int nights = 0;
            for (int start = 1; start <= 200 && nights < 15; start++)
            {
                var bot = new AmbushBot(secondShotAt: 1.0f);
                NightResult r = NewNight(start, 3f).Run(bot);
                if (r.Ambushes + r.FairHits == 0)
                    continue;
                nights++;
                Assert.AreEqual(2, r.Slings);
                Assert.AreEqual(1, r.Ambushes, $"種子 {start}：雷鳴過場中的命中又判了一次偷襲");
                Assert.AreEqual(0, r.FairHits, $"種子 {start}：雷鳴過場中的命中被判正面");
            }
            Assert.GreaterOrEqual(nights, 10);
        }

        /// <summary>
        /// 選項分支 api/cave-1208-cooldown：跟遊戲端同一條規則（ZeusThunder.Resolve）。
        /// 雷鳴後的衝刺中（過場 2.5 秒之後、降雷後 8 秒內）再打中：預設冷卻 8 秒 → 不降雷、巨人照樣衝刺，記一次冷卻中命中；
        /// 冷卻設 0 → 跟現行一樣再降一次雷、再定身。同一個種子兩種設定的亂數順序相同，打中與否一致。
        /// </summary>
        [Test]
        public void HitDuringThunderCharge_DefaultCooldown_NoSecondThunder_ZeroCooldown_ThundersAgain()
        {
            const float second = CyclopsBrain.StaggerSeconds + 0.5f;
            int cooldownNights = 0;
            for (int seed = 1; seed <= 200; seed++)
            {
                var botOn = new AmbushBot(secondShotAt: second);
                NightResult on = NewNight(seed, second + 0.5f, ZeusLaw.ThunderCooldownSeconds).Run(botOn);
                if (on.Ambushes + on.FairHits == 0 || on.Slings < 2)
                    continue;
                Assert.AreEqual(1, on.Ambushes, $"種子 {seed}：冷卻中又降了一次雷");
                Assert.AreEqual(0, on.FairHits);
                Assert.LessOrEqual(on.CooldownHits, 1);

                var botOff = new AmbushBot(secondShotAt: second);
                NightResult off = NewNight(seed, second + 0.5f, 0f).Run(botOff);
                Assert.AreEqual(0, off.CooldownHits, $"種子 {seed}：冷卻關掉還記冷卻中命中");
                Assert.AreEqual(on.CooldownHits + 1, off.Ambushes, $"種子 {seed}：冷卻中命中在冷卻關掉時應該是第二次偷襲");
                if (on.CooldownHits == 0)
                    continue;
                cooldownNights++;

                // 冷卻中命中後幾幀（Decide 先記錄再出手，出手那一幀可能晚一幀）：巨人還在衝刺、仍是雷鳴驅動，沒有僵直；冷卻關掉則再次雷鳴定身。
                Snapshot afterOn = botOn.Log.First(s => s.Time > second + 0.15f);
                Assert.AreEqual(CyclopsState.Investigate, afterOn.State, $"種子 {seed}：冷卻中命中不該讓巨人僵直");
                Assert.IsTrue(afterOn.Charging);
                Assert.IsTrue(afterOn.ThunderDriven);
                Snapshot afterOff = botOff.Log.First(s => s.Time > second + 0.15f);
                Assert.AreEqual(CyclopsState.Stagger, afterOff.State, $"種子 {seed}：冷卻關掉時應再次雷鳴定身");
            }
            Assert.GreaterOrEqual(cooldownNights, 10, "冷卻中命中的夜太少，測試設定要調");
        }

        /// <summary>站在巨石推點、跟隨者貼在身邊，一直輕推。</summary>
        sealed class PushBot : IBot
        {
            public string Name => "test-push";
            public string Blurb => "";
            public void NewNight(Night n)
            {
                // 巨人禱告中聽不到，不會被磨擦聲引過來、提早結束這一夜。
                n.Brain.TryPray();
                n.Player = CaveMap.PushPoint;
                foreach (var c in n.Crew)
                    c.Mode = CrewMode.Following;
            }
            public Intent Decide(Night n) => new Intent { Push = PushMode.Light };
        }

        [Test]
        public void FourHelpers_EachPantOnceEvery2Seconds_AtTheirOwnSpot()
        {
            var p = CaveMap.PushPoint;
            var spots = new[] { p + new Vector2(0.5f, -0.3f), p + new Vector2(-0.5f, -0.3f), p + new Vector2(0.3f, -0.8f), p + new Vector2(-0.3f, -0.8f) };
            Night night = NewNight(3, 2.2f, spots);
            var pants = new List<Vector2>();
            night.Emitted += (kind, at) =>
            {
                if (kind == SoundKind.Pant && Vector2.Distance(at, night.Player) > 1e-3f)
                    pants.Add(at);
            };
            night.Run(new PushBot());

            // 遊戲（CrewLine.cs）：每位助推者各自計時，滿 2 秒在自己的位置喘一聲。2.2 秒內 4 人＝4 聲。
            Assert.AreEqual(4, pants.Count, "4 位助推者 2 秒內應各喘一聲");
            int distinct = pants.Select(a => (MathF.Round(a.X, 1), MathF.Round(a.Y, 1))).Distinct().Count();
            Assert.AreEqual(4, distinct, "每一聲要在各自的位置");
        }

        [Test]
        public void OneHelper_PantsEvery2Seconds()
        {
            var p = CaveMap.PushPoint;
            Night night = NewNight(3, 4.2f, new[] { p + new Vector2(0.5f, -0.3f) });
            int pants = 0;
            night.Emitted += (kind, at) =>
            {
                if (kind == SoundKind.Pant && Vector2.Distance(at, night.Player) > 1e-3f)
                    pants++;
            };
            night.Run(new PushBot());
            Assert.AreEqual(2, pants);
        }

        /// <summary>隔著 7 m 倒酒，倒完退開。</summary>
        sealed class PourBot : IBot
        {
            public CyclopsBrain Brain;
            public bool WasDrunk;
            public string Name => "test-pour";
            public string Blurb => "";

            public void NewNight(Night n)
            {
                Brain = n.Brain;
                n.Player = CaveMap.Clamp(n.Brain.Position + new Vector2(-6f, -3.6f));
                n.CarryingWine = true;
            }

            public Intent Decide(Night n)
            {
                WasDrunk |= n.Brain.Drunk;
                return n.Wine.PoursLeft == WineSkin.Pours
                    ? new Intent { Pour = true, MoveTo = n.Brain.Position }
                    : new Intent { MoveTo = new Vector2(-12f, -3f) };
            }
        }

        [Test]
        public void Wine_PouredAcrossTheCave_GiantDrinksAndGetsDrunk()
        {
            var bot = new PourBot();
            var wine = new WineSkin();
            var night = new Night(new SimConfig { NightSeconds = 20f }, 1, new DecoyMemory(), new List<Vector2>(), 0, new List<Vector2>(), wine);
            NightResult r = night.Run(bot);
            Assert.AreEqual(1, r.Pours);
            Assert.AreEqual(1, r.Drinks);
            Assert.IsTrue(bot.WasDrunk);
            Assert.AreEqual(1, wine.PoursLeft);
        }
    }
}
