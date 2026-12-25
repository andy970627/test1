using System.Collections.Generic;
using System.Numerics;
using NUnit.Framework;

namespace Odyssey.Core.Tests
{
    /// <summary>規格第 34 節 C：馬戎的酒。</summary>
    public class WineTests
    {
        static readonly Vector2 Far = new(0f, 60f);
        const float Frame = 0.05f;

        static CyclopsBrain Brain(double roll = 0.99) => new(Vector2.Zero, new DecoyMemory(), () => roll);

        static SoundEvent Snd(SoundKind kind, Vector2 at) => SoundRules.Create(kind, at, 0f, null);

        static void Run(CyclopsBrain b, float seconds)
        {
            for (float t = 0f; t < seconds; t += Frame)
                b.Tick(Frame, Far);
        }

        static CyclopsBrain DrunkBrain(double roll = 0.99)
        {
            var b = Brain(roll);
            Assert.IsTrue(b.Smell(0, new Vector2(1f, 0f)));
            Run(b, 1f + WineSkin.DrinkSeconds);
            Assert.IsTrue(b.Drunk);
            return b;
        }

        [Test]
        public void PourDistance_StopsBeforeObstacle()
        {
            Assert.AreEqual(WineSkin.PourAhead, WineSkin.PourDistance(float.PositiveInfinity), 1e-5f, "前面沒東西照舊");
            Assert.AreEqual(WineSkin.PourAhead, WineSkin.PourDistance(WineSkin.PourAhead + WineSkin.PuddleRadius), 1e-5f);
            Assert.AreEqual(0.25f, WineSkin.PourDistance(0.7f), 1e-5f, "整灘留在石面前");
            Assert.AreEqual(0f, WineSkin.PourDistance(0.3f), 1e-5f, "貼著石頭就倒在腳下，不會倒到身後");
        }

        [Test]
        public void WineSkin_TwoPours()
        {
            var w = new WineSkin();
            Assert.IsTrue(w.Pour());
            Assert.IsTrue(w.Pour());
            Assert.IsFalse(w.Pour());
            Assert.IsTrue(w.Empty);
            w.Reset();
            Assert.AreEqual(WineSkin.Pours, w.PoursLeft);
        }

        [Test]
        public void SmelledWithinReach_DrinksThenDrunkThenSober()
        {
            var b = Brain();
            var drank = new List<int>();
            b.Drank += drank.Add;
            Assert.IsFalse(b.Smell(7, new Vector2(11f, 0f)), "10 m 外聞不到");
            Assert.IsTrue(b.Smell(7, new Vector2(7f, 0f)), "剛才聞不到不算判斷過");
            Assert.AreEqual(CyclopsState.Investigate, b.State);
            Run(b, 2.2f);
            Assert.AreEqual(CyclopsState.Drink, b.State);
            b.Hear(Snd(SoundKind.Clap, new Vector2(3f, 0f)));
            Assert.AreEqual(CyclopsState.Drink, b.State, "喝的時候不理一般聲音");
            Run(b, WineSkin.DrinkSeconds);
            Assert.IsTrue(b.Drunk);
            CollectionAssert.AreEqual(new[] { 7 }, drank);
            Run(b, WineSkin.DrunkSeconds + Frame);
            Assert.IsFalse(b.Drunk);
        }

        [Test]
        public void SamePuddleOnlyOnce_ButSecondPourOnSameSpotWorks()
        {
            var b = Brain();
            var p = new Vector2(5f, 0f);
            Assert.IsTrue(b.Smell(0, p));
            b.Hear(Snd(SoundKind.Clap, new Vector2(-3f, 0f)));
            Run(b, 1f + CyclopsBrain.SearchSeconds);
            Assert.AreEqual(CyclopsState.Listen, b.State);
            Assert.IsFalse(b.Smell(0, p));
            Assert.IsTrue(b.Smell(1, p));
        }

        [Test]
        public void LouderSoundCallsHimAway_QuieterDoesNot()
        {
            var b = Brain();
            b.Smell(0, new Vector2(6f, 0f));
            b.Hear(Snd(SoundKind.Step, new Vector2(-1.5f, 0f)));
            Assert.AreEqual(new Vector2(6f, 0f), b.Target);
            b.Hear(Snd(SoundKind.Clap, new Vector2(-3f, 0f)));
            Assert.AreEqual(new Vector2(-3f, 0f), b.Target);
            Run(b, 1.2f);
            Assert.AreEqual(CyclopsState.Search, b.State, "到了是摸索，不是喝酒");
        }

        [Test]
        public void ChasingYou_IgnoresWine_ThenSmellsItLater()
        {
            var b = Brain();
            b.Hear(Snd(SoundKind.Clap, new Vector2(-6f, 0f)));
            Assert.IsFalse(b.Smell(0, new Vector2(4f, 0f)));
            Assert.AreEqual(new Vector2(-6f, 0f), b.Target);
            Run(b, 2f);
            Assert.AreEqual(CyclopsState.Search, b.State);
            Assert.IsFalse(b.Smell(0, new Vector2(3f, 0f)), "摸索照常摸完");
            Run(b, CyclopsBrain.SearchSeconds);
            Assert.IsTrue(b.Smell(0, new Vector2(3f, 0f)), "追完才聞到，沒被提早用掉");
        }

        [Test]
        public void Pouring_DoesNotRevealYou_AndIsNotAFairHit()
        {
            var b = Brain();
            var at = new Vector2(4f, 0f);
            b.Hear(Snd(SoundKind.Pour, at));
            Assert.AreEqual(CyclopsState.Investigate, b.State, "6 m 內聽得到倒酒");
            Assert.IsFalse(b.TargetIsPlayerSound);
            Assert.Greater(b.SecondsSinceHeardPlayer, ZeusLaw.HeardWindow);
            Assert.IsTrue(b.Smell(0, at), "循倒酒聲走來時照樣聞得到");
            Assert.AreEqual(ZeusVerdict.Ambush, ZeusLaw.Judge(b, true));
            Run(b, 1.5f);
            Assert.AreEqual(CyclopsState.Drink, b.State);
            Assert.AreEqual(ZeusVerdict.Ambush, ZeusLaw.Judge(b, true), "趁他喝酒出手也是偷襲");
        }

        [Test]
        public void ThunderDrivenCharge_IgnoresWine()
        {
            var b = Brain();
            b.ThunderStun(new Vector2(-15f, 0f));
            Assert.IsFalse(b.Smell(0, new Vector2(3f, 0f)));
            Run(b, CyclopsBrain.StaggerSeconds + 0.2f);
            Assert.IsTrue(b.Charging);
            Assert.IsFalse(b.Smell(0, new Vector2(3f, 0f)));
            Assert.IsTrue(b.ThunderDriven);
        }

        [Test]
        public void HitOnTheWayToWine_ForgetsTheWine()
        {
            var b = Brain();
            b.Smell(0, new Vector2(8f, 0f));
            b.Stagger(new Vector2(-3f, 0f));
            Run(b, CyclopsBrain.StaggerSeconds + 1.2f);
            Assert.AreEqual(CyclopsState.Search, b.State);
        }

        [Test]
        public void BoulderSoundInterruptsDrinking()
        {
            var b = Brain();
            b.Smell(0, new Vector2(1f, 0f));
            Run(b, 1f);
            Assert.AreEqual(CyclopsState.Drink, b.State);
            b.Hear(Snd(SoundKind.Boulder, new Vector2(0f, 8f)));
            Assert.AreEqual(CyclopsState.Guard, b.State);
            Assert.IsFalse(b.Drunk);
        }

        [Test]
        public void Drunk_NoThrow_NoPray_SmallerSearch()
        {
            var b = DrunkBrain(roll: 0.0);
            Assert.IsFalse(b.TryPray());
            b.Hear(Snd(SoundKind.Boulder, new Vector2(12f, 0f)));
            b.Hear(Snd(SoundKind.Stone, new Vector2(12f, 0f)));
            Assert.AreNotEqual(CyclopsState.Throw, b.State, "roll 0 平常一定丟石，醉了不會");
            Assert.AreEqual(WineSkin.DrunkSearchRadius, b.CurrentSearchRadius);
        }

        [Test]
        public void Drunk_MissesTargetByUpToOneMeter_AndMissesYouWhenSearching()
        {
            var b = DrunkBrain();
            var at = b.Position + new Vector2(4f, 0f);
            b.Hear(Snd(SoundKind.Clap, at));
            float off = Vector2.Distance(at, b.Target);
            Assert.Greater(off, 0.5f);
            Assert.LessOrEqual(off, WineSkin.DrunkSway * 1.5f);
            var beside = b.Target + new Vector2(0f, 1.8f);
            for (float t = 0f; t < 3.5f; t += Frame)
                Assert.AreEqual(FailReason.None, b.Tick(Frame, beside).Player, "清醒時 2 m 內會摸到，醉了摸不到");
        }

        [Test]
        public void PrayerDoesNotInterruptWalkToWine_AndResetClearsAll()
        {
            var b = Brain();
            b.Smell(0, new Vector2(8f, 0f));
            Assert.IsFalse(b.TryPray());
            b.Reset(Vector2.Zero);
            Assert.IsTrue(b.TryPray());
            var d = DrunkBrain();
            d.Reset(Vector2.Zero);
            Assert.IsFalse(d.Drunk);
            Assert.AreEqual(CyclopsBrain.SearchRadius, d.CurrentSearchRadius);
        }
    }
}
