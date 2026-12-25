using System;
using System.Collections.Generic;

namespace Odyssey.Core
{
    public enum TransitionKind { Message, QuickFade }

    /// <summary>
    /// Submit 的結果：馬上開始播、排在後面、跟正在播／已排隊的請求完全相同而丟掉，
    /// 或畫面現在不能播（呼叫端要自己同步跑回呼）。
    /// </summary>
    public enum TransitionSubmit { Start, Queued, Duplicate, Unavailable }

    /// <summary>
    /// 一次黑幕轉場請求：種類、文字、速度和兩個回呼。
    /// 「相同」＝種類、文字、速度都一樣，而且兩個回呼是同一個委派（同目標同方法）；
    /// 回呼不同就不算相同，避免把呼叫端靠 onBlackout 做的重置丟掉。
    /// 已知限制：方法群組、只用到 this 的 lambda 每次建的委派相等，去重有效；
    /// 捕獲區域變數或參數的 lambda 每次是新閉包，永遠不相等，不會去重（寧可多播一次，不吞掉重置）。
    /// </summary>
    public sealed class TransitionRequest : IEquatable<TransitionRequest>
    {
        public TransitionKind Kind { get; }
        public string Year { get; }
        public string Title { get; }
        public string Subtitle { get; }
        public float Speed { get; }
        public Action OnBlackout { get; }
        public Action OnComplete { get; }

        TransitionRequest(TransitionKind kind, string year, string title, string subtitle, float speed, Action onBlackout, Action onComplete)
        {
            Kind = kind;
            Year = year ?? "";
            Title = title ?? "";
            Subtitle = subtitle ?? "";
            Speed = speed;
            OnBlackout = onBlackout;
            OnComplete = onComplete;
        }

        public static TransitionRequest Message(string year, string title, string subtitle, Action onBlackout, Action onComplete, float speed)
            => new TransitionRequest(TransitionKind.Message, year, title, subtitle, speed, onBlackout, onComplete);

        public static TransitionRequest Quick(Action onBlackout, Action onComplete)
            => new TransitionRequest(TransitionKind.QuickFade, "", "", "", 1f, onBlackout, onComplete);

        public bool Equals(TransitionRequest other)
            => other != null
            && Kind == other.Kind
            && Year == other.Year && Title == other.Title && Subtitle == other.Subtitle
            && Speed.Equals(other.Speed)
            && Equals(OnBlackout, other.OnBlackout)
            && Equals(OnComplete, other.OnComplete);

        public override bool Equals(object obj) => Equals(obj as TransitionRequest);

        public override int GetHashCode() => HashCode.Combine(Kind, Year, Title, Subtitle, Speed);
    }

    /// <summary>
    /// 黑幕轉場的排隊規則（不碰 Unity，LoopFailScreen 照這個播）：
    /// 一次只播一個；播放中收到的請求排到後面依序完整播放，回呼在它自己那次畫面全黑時才跑、文字跟著它走；
    /// 跟已排隊、或正在播而且還沒過全黑的請求完全相同就丟掉（同一個重置不會跑兩次）；
    /// 正在播的那次已過全黑（<see cref="PassBlackout"/>）就不算重複，照常再播一次，重置不會漏掉（暫選做法，12/25，作者未定案）。
    /// 收尾順序：先 <see cref="Finish"/> 取下一個，再跑剛播完那次的 onComplete——
    /// onComplete 裡再要轉場時，沒有下一個就直接開始，有的話排到它後面。
    /// </summary>
    public sealed class TransitionQueue
    {
        readonly Queue<TransitionRequest> pending = new Queue<TransitionRequest>();

        public TransitionRequest Current { get; private set; }
        public bool Busy => Current != null;
        /// <summary>正在播的那次已經跑完全黑的回呼（字幕停留、淡回中）。</summary>
        public bool PastBlackout { get; private set; }
        public int PendingCount => pending.Count;

        public TransitionSubmit Submit(TransitionRequest request) => Submit(request, true);

        /// <param name="canPlay">
        /// 畫面現在能不能播（例如 MonoBehaviour 的 isActiveAndEnabled）。不能播時不設 Current、回 Unavailable，
        /// 呼叫端要自己同步跑回呼；萬一還留著播不完的 Current／排隊也一併清掉，佇列不會永遠 Busy。
        /// </param>
        public TransitionSubmit Submit(TransitionRequest request, bool canPlay)
        {
            if (request == null)
                throw new ArgumentNullException(nameof(request));
            if (!canPlay)
            {
                Clear();
                return TransitionSubmit.Unavailable;
            }
            if (Current == null)
            {
                Current = request;
                PastBlackout = false;
                return TransitionSubmit.Start;
            }
            if (!PastBlackout && Current.Equals(request))
                return TransitionSubmit.Duplicate;
            foreach (TransitionRequest queued in pending)
            {
                if (queued.Equals(request))
                    return TransitionSubmit.Duplicate;
            }
            pending.Enqueue(request);
            return TransitionSubmit.Queued;
        }

        /// <summary>
        /// request 剛跑完全黑的回呼：之後再來相同的請求不算重複。
        /// 回呼裡清空又開了新的一次時，正在播的已經不是它，不能把新的那次標成過了全黑（所以比同一個物件，不比內容）。
        /// </summary>
        public void PassBlackout(TransitionRequest request)
        {
            if (Current != null && ReferenceEquals(Current, request))
                PastBlackout = true;
        }

        /// <summary>目前這次播完：回傳下一個要播的（已設成 Current），沒有就回傳 null 並變成閒置。</summary>
        public TransitionRequest Finish()
        {
            Current = pending.Count > 0 ? pending.Dequeue() : null;
            PastBlackout = false;
            return Current;
        }

        /// <summary>中途停用或開始播放失敗：丟掉正在播與排隊中的請求，不補跑回呼。</summary>
        public void Clear()
        {
            Current = null;
            PastBlackout = false;
            pending.Clear();
        }
    }
}
