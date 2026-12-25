using System;
using System.Numerics;
using NUnit.Framework;

namespace Odyssey.Core.Tests
{
    /// <summary>
    /// 選項分支 api/cave-1208-cooldown（作者未定案）：降雷後的冷卻。
    /// 降雷後 <see cref="ZeusLaw.ThunderCooldownSeconds"/> 秒內再打中巨人，宙斯法則照常判定：
    /// 判正面就是一般的正面出手（巨人僵直、可贖回眷顧）；判偷襲就不降雷、巨人不受影響、眷顧不變，
    /// 只發出 <see cref="ZeusThunder.ThunderCooldownHit"/> 讓遊戲端接回饋音效。
    /// 冷卻從真正降雷那一刻算起，冷卻中的命中不會延長冷卻；換夜清掉；設成 0 就關掉（每次偷襲都降雷，等於現行規則）。
    /// </summary>
    public class ZeusThunderCooldownTests
    {
        const float Frame = 1f / 60f;
        static readonly Vector2 PlayerAt = new(-20f, 0f);
        static readonly Vector2 Hiding = new(0f, 30f);

        [Test]
        public void DefaultCooldown_Is8Seconds_FromTheOneConstant()
        {
            Assert.AreEqual(8f, ZeusLaw.ThunderCooldownSeconds);
            Assert.AreEqual(ZeusLaw.ThunderCooldownSeconds, new ZeusThunder().CooldownSeconds);
        }

        [Test]
        public void BeforeAnyThunder_AmbushIsAmbush()
        {
            var z = new ZeusThunder();
            Assert.IsFalse(z.InCooldown(0f));
            Assert.AreEqual(ZeusHitOutcome.Ambush, z.Resolve(ZeusVerdict.Ambush, 0f));
        }

        [Test]
        public void AmbushWithinCooldown_NoThunder_FiresCooldownEvent()
        {
            var z = new ZeusThunder();
            int fired = 0;
            z.ThunderCooldownHit += () => fired++;
            z.Strike(1, 10f);
            Assert.IsTrue(z.InCooldown(13f));
            Assert.AreEqual(ZeusHitOutcome.CooldownHit, z.Resolve(ZeusVerdict.Ambush, 13f));
            Assert.AreEqual(1, fired);
            Assert.AreEqual(1, z.StrikesTonight, "冷卻中的命中不算一記雷");
        }

        /// <summary>暫選做法 B：冷卻中他已經不是雷鳴驅動（例如回去禱告），偷襲照樣降雷，也不發事件。</summary>
        [Test]
        public void AmbushWithinCooldown_NotThunderDriven_StillThunders()
        {
            var z = new ZeusThunder();
            int fired = 0;
            z.ThunderCooldownHit += () => fired++;
            z.Strike(1, 10f);
            Assert.AreEqual(ZeusHitOutcome.Ambush, z.Resolve(ZeusVerdict.Ambush, 13f, thunderDriven: false));
            Assert.AreEqual(0, fired);
            Assert.AreEqual(ZeusHitOutcome.CooldownHit, z.Resolve(ZeusVerdict.Ambush, 13f, thunderDriven: true));
            Assert.AreEqual(1, fired);
            Assert.AreEqual(ZeusHitOutcome.Fair, z.Resolve(ZeusVerdict.Fair, 13f, thunderDriven: false));
            Assert.AreEqual(ZeusHitOutcome.Ambush, z.Resolve(ZeusVerdict.Ambush, 18f, thunderDriven: true), "滿 8 秒，衝刺中也恢復降雷");
        }

        [Test]
        public void CooldownEndsExactlyAt8Seconds()
        {
            var z = new ZeusThunder();
            z.Strike(0, 10f);
            Assert.AreEqual(ZeusHitOutcome.CooldownHit, z.Resolve(ZeusVerdict.Ambush, 17.99f));
            Assert.AreEqual(ZeusHitOutcome.Ambush, z.Resolve(ZeusVerdict.Ambush, 18f), "滿 8 秒就恢復降雷");
        }

        [Test]
        public void FairWithinCooldown_IsANormalFairHit_NoEvent()
        {
            var z = new ZeusThunder();
            int fired = 0;
            z.ThunderCooldownHit += () => fired++;
            z.Strike(0, 10f);
            Assert.AreEqual(ZeusHitOutcome.Fair, z.Resolve(ZeusVerdict.Fair, 12f));
            Assert.AreEqual(0, fired);
        }

        [Test]
        public void CooldownHit_DoesNotExtendCooldown()
        {
            var z = new ZeusThunder();
            z.Strike(0, 10f);
            Assert.AreEqual(ZeusHitOutcome.CooldownHit, z.Resolve(ZeusVerdict.Ambush, 17f));
            Assert.AreEqual(ZeusHitOutcome.Ambush, z.Resolve(ZeusVerdict.Ambush, 18.5f), "冷卻只從真正降雷算起");
        }

        [Test]
        public void NextRealThunder_RestartsCooldown()
        {
            var z = new ZeusThunder();
            z.Strike(0, 10f);
            z.Strike(0, 20f);
            Assert.AreEqual(ZeusHitOutcome.CooldownHit, z.Resolve(ZeusVerdict.Ambush, 27f));
        }

        [Test]
        public void ZeroCooldown_TurnsItOff_EveryAmbushThunders()
        {
            var z = new ZeusThunder(0f);
            int fired = 0;
            z.ThunderCooldownHit += () => fired++;
            z.Strike(0, 10f);
            Assert.IsFalse(z.InCooldown(10f));
            Assert.AreEqual(ZeusHitOutcome.Ambush, z.Resolve(ZeusVerdict.Ambush, 10.5f));
            Assert.AreEqual(0, fired);
        }

        [Test]
        public void CustomCooldown_IsUsed()
        {
            var z = new ZeusThunder(3f);
            z.Strike(0, 0f);
            Assert.AreEqual(ZeusHitOutcome.CooldownHit, z.Resolve(ZeusVerdict.Ambush, 2.9f));
            Assert.AreEqual(ZeusHitOutcome.Ambush, z.Resolve(ZeusVerdict.Ambush, 3f));
        }

        [Test]
        public void NewNight_ClearsCooldown()
        {
            var z = new ZeusThunder();
            z.Strike(0, 10f);
            z.NewNight();
            Assert.IsFalse(z.InCooldown(11f));
            Assert.AreEqual(ZeusHitOutcome.Ambush, z.Resolve(ZeusVerdict.Ambush, 11f));
        }

        [Test]
        public void StrikeWithTime_KeepsLightAndPenaltyRules()
        {
            var z = new ZeusThunder();
            ThunderStrike a = z.Strike(1, 0f);
            ThunderStrike b = z.Strike(0, 9f);
            Assert.IsTrue(a.LightsCave);
            Assert.AreEqual(ThunderPenalty.KillFollower, a.Penalty);
            Assert.IsFalse(b.LightsCave);
            Assert.AreEqual(ThunderPenalty.BoulderSlides, b.Penalty);
        }

        /// <summary>
        /// 跟遊戲端 OnCyclopsHit 同一套流程：偷襲 → 雷鳴定身 → 衝刺中再打中。
        /// 雷鳴驅動中宙斯法則判偷襲；冷卻中不降雷，巨人照樣衝刺（不僵直、不換目標），眷顧也不再變動。
        /// </summary>
        [Test]
        public void HitDuringThunderCharge_InCooldown_GiantAndFavorUnchanged()
        {
            var brain = new CyclopsBrain(Vector2.Zero, new DecoyMemory(), () => 0.99);
            var favor = new AthenaFavor();
            var z = new ZeusThunder();
            float now = 0f;

            // 第一下：偷襲，降雷。
            Assert.AreEqual(ZeusHitOutcome.Ambush, z.Resolve(ZeusLaw.Judge(brain.State, false, 999f, false, true, false), now));
            z.Strike(1, now);
            favor.OnAmbush();
            brain.ThunderStun(PlayerAt);

            // 定身結束、開始衝刺（3 秒後，還在冷卻中）。
            brain.Tick(CyclopsBrain.StaggerSeconds + 0.001f, Hiding);
            for (int i = 0; i < 30; i++)
                brain.Tick(Frame, Hiding);
            now = CyclopsBrain.StaggerSeconds + 0.5f;
            Assert.IsTrue(brain.Charging);
            Assert.IsTrue(brain.ThunderDriven);

            ZeusVerdict v = ZeusLaw.Judge(brain, true);
            Assert.AreEqual(ZeusVerdict.Ambush, v, "雷鳴驅動中仍判偷襲");
            Assert.AreEqual(ZeusHitOutcome.CooldownHit, z.Resolve(v, now, brain.ThunderDriven));
            // 遊戲端對 CooldownHit 什麼都不做：不呼叫 Stagger、ThunderStun、Favor。
            Assert.AreEqual(CyclopsState.Investigate, brain.State);
            Assert.IsTrue(brain.Charging);
            Assert.AreEqual(PlayerAt, brain.Target);
            Assert.AreEqual(1, z.StrikesTonight);
            Assert.IsFalse(favor.Has);
            Assert.IsFalse(favor.Redeemed);
        }

        /// <summary>雷鳴後衝刺途中撞到同伴開始吃：不再算雷鳴驅動，冷卻中偷襲照樣降雷。</summary>
        [Test]
        public void EatingDuringThunderCharge_EndsThunderDriven_AmbushThunders()
        {
            var brain = new CyclopsBrain(Vector2.Zero, new DecoyMemory(), () => 0.99);
            var z = new ZeusThunder();
            z.Strike(1, 0f);
            brain.ThunderStun(PlayerAt);
            brain.Tick(CyclopsBrain.StaggerSeconds + 0.001f, Hiding);
            Assert.IsTrue(brain.ThunderDriven);

            var crew = new[] { brain.Position };
            CyclopsTick tick = brain.Tick(Frame, Hiding, crew);
            Assert.AreEqual(0, tick.EatenCrew);
            Assert.AreEqual(CyclopsState.Eat, brain.State);
            Assert.IsFalse(brain.ThunderDriven);
            Assert.IsFalse(brain.Charging);
            Assert.AreEqual(ZeusHitOutcome.Ambush, z.Resolve(ZeusLaw.Judge(brain, true), 4f, brain.ThunderDriven));
        }

        /// <summary>雷鳴定身與衝刺中不開始禱告：先衝完，懲罰不會被禱告取消。</summary>
        [Test]
        public void Prayer_WaitsUntilThunderChargeEnds()
        {
            var brain = new CyclopsBrain(Vector2.Zero, new DecoyMemory(), () => 0.99);
            brain.ThunderStun(PlayerAt);
            Assert.IsFalse(brain.TryPray(), "定身中");
            brain.Tick(CyclopsBrain.StaggerSeconds + 0.001f, Hiding);
            Assert.IsTrue(brain.ThunderDriven);
            Assert.IsFalse(brain.TryPray(), "衝刺中");
            Assert.AreEqual(CyclopsState.Investigate, brain.State);

            for (float t = 0f; t < 30f && brain.ThunderDriven; t += Frame)
                brain.Tick(Frame, Hiding);
            Assert.IsFalse(brain.ThunderDriven, "衝完、摸索完就結束");
            Assert.IsTrue(brain.TryPray());
        }
    }
}
