using System;
using System.Numerics;
using NUnit.Framework;

namespace Odyssey.Core.Tests
{
    /// <summary>
    /// 期末修正總表 #2：雷罰定身結束後補打一下，不能被判正面、贖回雅典娜的眷顧（作者 2026-12-08 決定：這不算正常玩法）。
    /// 遊戲端（BlindGameLoop.Zeus.cs）偷襲時：巨人 ThunderStun、2.5 秒過場內命中不判定、過場播完由協程呼叫 Charge。
    /// 定身（StaggerSeconds）與過場（ZeusThunderScene.Duration）都是 2.5 秒，同一幀裡誰先結束不一定，兩種順序都要測。
    /// </summary>
    public class ZeusThunderRedeemTests
    {
        /// <summary>偷襲出手時玩家站的地方（雷鳴後衝刺的目標）。</summary>
        static readonly Vector2 PlayerAt = new(-20f, 0f);
        /// <summary>出手後玩家躲到的地方（不出聲、離巨人很遠）。</summary>
        static readonly Vector2 Hiding = new(0f, 30f);
        const float Frame = 1f / 60f;

        CyclopsBrain brain;
        AthenaFavor favor;

        [SetUp]
        public void SetUp()
        {
            brain = new CyclopsBrain(Vector2.Zero, new DecoyMemory(), () => 0.99);
            favor = new AthenaFavor();
        }

        /// <summary>遊戲端的偷襲：失去眷顧、雷鳴定身。</summary>
        void Ambush()
        {
            favor.OnAmbush();
            brain.ThunderStun(PlayerAt);
        }

        void Run(float seconds)
        {
            int frames = (int)Math.Round(seconds / Frame);
            for (int i = 0; i < frames; i++)
                brain.Tick(Frame, Hiding);
        }

        /// <summary>遊戲端 OnCyclopsHit：判定，正面就算一次正面出手（可能贖回）。回傳判定。</summary>
        ZeusVerdict Hit()
        {
            ZeusVerdict v = ZeusLaw.Judge(brain, true);
            if (v == ZeusVerdict.Fair)
                favor.OnFair();
            return v;
        }

        [Test]
        public void StunEndsBeforeCharge_SilentFollowUpHit_DoesNotRedeem()
        {
            Ambush();
            brain.Tick(CyclopsBrain.StaggerSeconds + 0.001f, Hiding); // 定身先結束
            brain.Charge(PlayerAt);                                    // 過場協程晚一步才衝
            Run(0.5f);
            Assert.AreEqual(ZeusVerdict.Ambush, Hit());
            Assert.IsFalse(favor.Has);
            Assert.IsFalse(favor.Redeemed);
        }

        [Test]
        public void ChargeBeforeStunEnds_SilentFollowUpHit_DoesNotRedeem()
        {
            Ambush();
            brain.Tick(CyclopsBrain.StaggerSeconds - 0.001f, Hiding); // 定身還沒結束
            brain.Charge(PlayerAt);                                    // 過場協程先衝
            Run(0.5f);
            Assert.AreEqual(ZeusVerdict.Ambush, Hit());
            Assert.IsFalse(favor.Has);
        }

        [Test]
        public void StunEndsBeforeCharge_SoundDuringCharge_StillDoesNotRedeem()
        {
            // 衝刺的目標是雷鳴時你站的地方，不是循著你後來的聲音而來；衝刺中聽到你也不換目標。
            Ambush();
            brain.Tick(CyclopsBrain.StaggerSeconds + 0.001f, Hiding);
            brain.Charge(PlayerAt);
            Run(0.5f);
            brain.Hear(new SoundEvent(SoundKind.Clap, brain.Position + new Vector2(-2f, 0f), 0.5f, 0f));
            Assert.AreEqual(0f, brain.SecondsSinceHeardPlayer);
            Run(0.2f);
            Assert.AreEqual(ZeusVerdict.Ambush, Hit());
            Assert.IsFalse(favor.Has);
        }

        [Test]
        public void ChargeBeforeStunEnds_SoundDuringCharge_StillDoesNotRedeem()
        {
            Ambush();
            brain.Tick(CyclopsBrain.StaggerSeconds - 0.001f, Hiding);
            brain.Charge(PlayerAt);
            Run(0.5f);
            brain.Hear(new SoundEvent(SoundKind.Clap, brain.Position + new Vector2(-2f, 0f), 0.5f, 0f));
            Run(0.2f);
            Assert.AreEqual(ZeusVerdict.Ambush, Hit());
            Assert.IsFalse(favor.Has);
        }

        [Test]
        public void ThunderStunEnd_DoesNotCountAsHearingYou()
        {
            Ambush();
            brain.Tick(CyclopsBrain.StaggerSeconds + 0.001f, Hiding);
            Assert.Greater(brain.SecondsSinceHeardPlayer, ZeusLaw.HeardWindow);
        }

        [Test]
        public void ThunderStunEnd_ChargesByItself_SameAsCoroutine()
        {
            // 兩種順序收斂到同一個狀態：定身先結束時，巨人自己就以衝刺衝向雷鳴時你站的地方。
            Ambush();
            Assert.IsTrue(brain.ThunderDriven);
            brain.Tick(CyclopsBrain.StaggerSeconds + 0.001f, Hiding);
            Assert.AreEqual(CyclopsState.Investigate, brain.State);
            Assert.AreEqual(PlayerAt, brain.Target);
            Assert.IsTrue(brain.Charging);
            Assert.IsTrue(brain.ThunderDriven);
        }

        [Test]
        public void DuringThunderStun_HitIsNotFair()
        {
            // 遊戲端過場期間本來就不判定；Core 這邊也不能把雷鳴造成的僵直判成正面。
            Ambush();
            Run(1f);
            Assert.AreEqual(CyclopsState.Stagger, brain.State);
            Assert.AreEqual(ZeusVerdict.Ambush, ZeusLaw.Judge(brain, true));
        }

        [Test]
        public void AfterChargeEnds_HeardAgain_FairHitCanRedeem()
        {
            // 衝刺摸索完就回到一般規則：之後真的出聲讓他循聲而來，正面出手照樣能贖回。
            Ambush();
            brain.Tick(CyclopsBrain.StaggerSeconds + 0.001f, Hiding);
            for (int i = 0; i < 60 * 10 && brain.State != CyclopsState.Listen; i++)
                brain.Tick(Frame, Hiding); // 衝到、摸索完就回到聆聽（約 6.3 秒）
            Assert.AreEqual(CyclopsState.Listen, brain.State);
            Assert.IsFalse(brain.Charging);
            Assert.IsFalse(brain.ThunderDriven);
            brain.Hear(new SoundEvent(SoundKind.Clap, brain.Position + new Vector2(3f, 0f), 0.5f, 0f));
            Assert.AreEqual(CyclopsState.Investigate, brain.State);
            Assert.AreEqual(ZeusVerdict.Fair, Hit());
            Assert.IsTrue(favor.Redeemed);
        }

        [Test]
        public void NormalStagger_ClearsThunderDriven()
        {
            Ambush();
            brain.Stagger(PlayerAt);
            Assert.IsFalse(brain.ThunderDriven);
        }

        [Test]
        public void Reset_ClearsThunderDriven()
        {
            Ambush();
            brain.Reset(Vector2.Zero);
            Assert.IsFalse(brain.ThunderDriven);
        }
    }
}
