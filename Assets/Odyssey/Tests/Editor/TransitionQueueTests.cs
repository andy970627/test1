using System;
using System.Collections.Generic;
using NUnit.Framework;

namespace Odyssey.Core.Tests
{
    /// <summary>
    /// 黑幕轉場排隊（審查 #3）：播放中又收到請求時排到後面依序播，回呼在自己那次的全黑才跑，
    /// 文字跟著請求走不會被吞，完全相同的請求丟掉。
    /// </summary>
    public class TransitionQueueTests
    {
        static TransitionRequest Msg(string title, Action blackout = null, Action complete = null)
            => TransitionRequest.Message("第 8 年", title, "", blackout, complete, 1f);

        [Test]
        public void Idle_FirstRequest_StartsImmediately()
        {
            var q = new TransitionQueue();
            var a = Msg("A");
            Assert.AreEqual(TransitionSubmit.Start, q.Submit(a));
            Assert.AreSame(a, q.Current);
            Assert.IsTrue(q.Busy);
        }

        [Test]
        public void WhilePlaying_SecondRequest_IsQueued_CallbacksNotRunSynchronously()
        {
            var q = new TransitionQueue();
            var log = new List<string>();
            q.Submit(Msg("A", () => log.Add("A黑"), () => log.Add("A完")));
            Assert.AreEqual(TransitionSubmit.Queued, q.Submit(Msg("B", () => log.Add("B黑"), () => log.Add("B完"))));
            Assert.AreEqual(0, log.Count, "排隊的請求不能在呼叫端堆疊裡同步跑回呼");
            Assert.AreEqual(1, q.PendingCount);
        }

        [Test]
        public void QueuedRequest_KeepsItsText()
        {
            var q = new TransitionQueue();
            q.Submit(Msg("A"));
            q.Submit(Msg("B"));
            TransitionRequest next = q.Finish();
            Assert.IsNotNull(next);
            Assert.AreEqual("B", next.Title, "第二則文字不能被吞");
            Assert.AreSame(next, q.Current);
        }

        [Test]
        public void Requests_PlayInSubmitOrder()
        {
            var q = new TransitionQueue();
            q.Submit(Msg("A"));
            q.Submit(Msg("B"));
            q.Submit(TransitionRequest.Quick(null, null));
            q.Submit(Msg("C"));
            Assert.AreEqual("B", q.Finish().Title);
            Assert.AreEqual(TransitionKind.QuickFade, q.Finish().Kind);
            Assert.AreEqual("C", q.Finish().Title);
            Assert.IsNull(q.Finish());
            Assert.IsFalse(q.Busy);
        }

        [Test]
        public void IdenticalRequest_WhileSamePlaying_IsDropped()
        {
            var q = new TransitionQueue();
            Action reset = () => { };
            q.Submit(Msg("A", reset));
            Assert.AreEqual(TransitionSubmit.Duplicate, q.Submit(Msg("A", reset)));
            Assert.AreEqual(0, q.PendingCount);
        }

        [Test]
        public void IdenticalRequest_AfterBlackout_PlaysAgain()
        {
            var q = new TransitionQueue();
            Action reset = () => { };
            q.Submit(Msg("A", reset));
            q.PassBlackout(q.Current);
            Assert.AreEqual(TransitionSubmit.Queued, q.Submit(Msg("A", reset)), "淡回中再來一次，重置不能漏掉");
            Assert.AreEqual(TransitionSubmit.Duplicate, q.Submit(Msg("A", reset)), "已經排了一次，第三次才算重複");
            Assert.IsNotNull(q.Finish());
            Assert.IsFalse(q.PastBlackout, "下一次從頭算");
            Assert.AreEqual(TransitionSubmit.Duplicate, q.Submit(Msg("A", reset)), "第二次還沒全黑，相同的仍丟掉");
            Assert.IsNull(q.Finish());
        }

        [Test]
        public void PassBlackout_OfClearedRequest_DoesNotMarkNewOne()
        {
            var q = new TransitionQueue();
            Action reset = () => { };
            var old = Msg("A", reset);
            q.Submit(old);
            q.Clear();
            q.Submit(Msg("A", reset));
            q.PassBlackout(old);
            Assert.IsFalse(q.PastBlackout, "內容一樣但不是同一次");
            Assert.AreEqual(TransitionSubmit.Duplicate, q.Submit(Msg("A", reset)));
        }

        [Test]
        public void Clear_AfterBlackout_ResetsFlag()
        {
            var q = new TransitionQueue();
            Action reset = () => { };
            q.PassBlackout(q.Current);
            Assert.IsFalse(q.PastBlackout, "沒有在播就沒有全黑可過");
            q.Submit(Msg("A", reset));
            q.PassBlackout(q.Current);
            q.Clear();
            Assert.IsFalse(q.PastBlackout);
            q.Submit(Msg("A", reset));
            Assert.AreEqual(TransitionSubmit.Duplicate, q.Submit(Msg("A", reset)));
        }

        [Test]
        public void IdenticalRequest_AlreadyQueued_IsDropped()
        {
            var q = new TransitionQueue();
            Action reset = () => { };
            q.Submit(Msg("A"));
            q.Submit(TransitionRequest.Quick(reset, null));
            Assert.AreEqual(TransitionSubmit.Duplicate, q.Submit(TransitionRequest.Quick(reset, null)));
            Assert.AreEqual(1, q.PendingCount);
        }

        [Test]
        public void SameText_DifferentCallback_IsNotDuplicate()
        {
            var q = new TransitionQueue();
            q.Submit(Msg("A", () => { }));
            Assert.AreEqual(TransitionSubmit.Queued, q.Submit(Msg("A", () => { })), "回呼不同就是不同的請求，重置不能被丟掉");
        }

        [Test]
        public void DifferentText_SameCallback_IsNotDuplicate()
        {
            var q = new TransitionQueue();
            Action reset = () => { };
            q.Submit(Msg("A", reset));
            Assert.AreEqual(TransitionSubmit.Queued, q.Submit(Msg("B", reset)));
        }

        [Test]
        public void AfterFinish_SameRequestCanPlayAgain()
        {
            var q = new TransitionQueue();
            Action reset = () => { };
            q.Submit(Msg("A", reset));
            q.Finish();
            Assert.AreEqual(TransitionSubmit.Start, q.Submit(Msg("A", reset)));
        }

        [Test]
        public void SubmitDuringOnCompleteOfLast_StartsImmediately()
        {
            // 收尾時先 Finish 再跑 onComplete：onComplete 裡再要一次轉場，要能直接開始，不會卡在排隊。
            var q = new TransitionQueue();
            q.Submit(Msg("A"));
            Assert.IsNull(q.Finish());
            Assert.AreEqual(TransitionSubmit.Start, q.Submit(Msg("B")));
        }

        [Test]
        public void Clear_DropsCurrentAndPending()
        {
            var q = new TransitionQueue();
            q.Submit(Msg("A"));
            q.Submit(Msg("B"));
            q.Clear();
            Assert.IsFalse(q.Busy);
            Assert.AreEqual(0, q.PendingCount);
            Assert.IsNull(q.Current);
        }

        [Test]
        public void Speed_IsPartOfIdentity()
        {
            var q = new TransitionQueue();
            Action reset = () => { };
            q.Submit(TransitionRequest.Message("y", "t", "s", reset, null, 1f));
            Assert.AreEqual(TransitionSubmit.Queued, q.Submit(TransitionRequest.Message("y", "t", "s", reset, null, 2f)));
        }
        // ---------- 審查 B-1：畫面不能播時不能卡死佇列 ----------

        [Test]
        public void CannotPlay_DoesNotBecomeCurrent()
        {
            // LoopFailScreen 被停用但 Instance 還在時：不能把請求設成 Current（之後永遠 Busy、所有轉場只排隊不播），
            // 要回 Unavailable 讓呼叫端同步跑回呼。
            var q = new TransitionQueue();
            Assert.AreEqual(TransitionSubmit.Unavailable, q.Submit(Msg("A"), false));
            Assert.IsFalse(q.Busy);
            Assert.IsNull(q.Current);
            Assert.AreEqual(0, q.PendingCount);
        }

        [Test]
        public void CannotPlay_ThenCanPlay_StartsNormally()
        {
            var q = new TransitionQueue();
            q.Submit(Msg("A"), false);
            var b = Msg("B");
            Assert.AreEqual(TransitionSubmit.Start, q.Submit(b, true));
            Assert.AreSame(b, q.Current);
        }

        [Test]
        public void CannotPlay_WithStaleState_ClearsSoQueueIsNotStuck()
        {
            // 萬一還留著播不完的 Current／排隊（畫面已不能播），不能讓它們永遠擋住後面的轉場。
            var q = new TransitionQueue();
            q.Submit(Msg("A"));
            q.Submit(Msg("B"));
            Assert.AreEqual(TransitionSubmit.Unavailable, q.Submit(Msg("C"), false));
            Assert.IsFalse(q.Busy);
            Assert.AreEqual(0, q.PendingCount);
            Assert.AreEqual(TransitionSubmit.Start, q.Submit(Msg("D")));
        }

        [Test]
        public void CannotPlay_EvenIfIdenticalToCurrent_IsUnavailableNotDuplicate()
        {
            // 不能播時一律交回呼叫端同步跑，不會因為跟卡住的那個相同就被當重複丟掉。
            var q = new TransitionQueue();
            Action reset = () => { };
            q.Submit(Msg("A", reset));
            Assert.AreEqual(TransitionSubmit.Unavailable, q.Submit(Msg("A", reset), false));
        }

        // ---------- 審查 B-3：去重靠委派相等的實際範圍 ----------

        sealed class Owner
        {
            public int N;
            public void Reset() => N = 0;
            public Action ThisOnly() => () => N++;
            public Action Capturing(int x) => () => N += x;
        }

        [Test]
        public void MethodGroup_AndThisOnlyLambda_FromSameOwner_AreDuplicates()
        {
            // 委派相等＝同目標同方法：方法群組、只用到 this 的 lambda，每次建的委派都相等，去重有效。
            var o = new Owner();
            var q = new TransitionQueue();
            q.Submit(TransitionRequest.Quick(o.Reset, o.ThisOnly()));
            Assert.AreEqual(TransitionSubmit.Duplicate, q.Submit(TransitionRequest.Quick(o.Reset, o.ThisOnly())));
        }

        [Test]
        public void LambdaCapturingLocals_IsNeverDuplicate_KnownLimit()
        {
            // 捕獲區域變數或參數的 lambda 每次是新的閉包物件，永遠不相等 → 不去重（寧可多播一次，不吞掉重置）。
            var o = new Owner();
            var q = new TransitionQueue();
            q.Submit(TransitionRequest.Quick(o.Capturing(1), null));
            Assert.AreEqual(TransitionSubmit.Queued, q.Submit(TransitionRequest.Quick(o.Capturing(1), null)));
        }
    }
}
