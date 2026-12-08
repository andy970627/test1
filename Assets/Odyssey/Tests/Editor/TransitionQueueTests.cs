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
    }
}
