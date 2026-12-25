using System;
using System.Collections;
using Odyssey.Core;
using TMPro;
using UnityEngine;

/// <summary>
/// 失敗 / 重來畫面：畫面淡黑 → 浮現「第 N 年 / 被吹回島上」→ 在全黑時回呼讓呼叫端重置關卡 → 淡出。
/// 沒有按鈕，玩家無法選擇——只有「再試一次」。也提供不帶文字的快速轉場，以及自訂文字的訊息畫面。
/// </summary>
public class LoopFailScreen : MonoBehaviour
{
    public static LoopFailScreen Instance { get; private set; }

    [Header("References")]
    [SerializeField] CanvasGroup screenGroup;
    [SerializeField] CanvasGroup contentGroup;
    [SerializeField] TMP_Text yearText;
    [SerializeField] TMP_Text titleText;
    [SerializeField] TMP_Text subtitleText;

    [Header("Text")]
    [SerializeField] string yearFormat = "第 {0} 年";
    [Tooltip("周目數加上這個值才是顯示的年數。預設 7＝卡呂普索島的七年，第一次失敗顯示第 8 年。")]
    [SerializeField] int startingYear = 7;

    [Header("Timing (seconds, unscaled)")]
    [SerializeField] float fadeToBlack = 1.2f;
    [SerializeField] float textFadeIn = 0.8f;
    [SerializeField] float hold = 2.5f;
    [SerializeField] float textFadeOut = 0.6f;
    [SerializeField] float fadeFromBlack = 1.5f;
    [SerializeField] float quickFade = 0.3f;

    [Header("Font")]
    [Tooltip("有中文字形的 TMP 字型（例如 Noto Sans TC）。留空則嘗試載入系統字型。")]
    [SerializeField] TMP_FontAsset cjkFont;

    [SerializeField] bool persistAcrossScenes = true;

    string defaultTitle;
    string defaultSubtitle;

    readonly TransitionQueue queue = new TransitionQueue();

    /// <summary>有轉場正在播或排隊中。</summary>
    public bool IsPlaying => queue.Busy;

    /// <summary>現在能播轉場（物件作用中）。不能播時 ShowMessage／QuickFade 會同步跑回呼。</summary>
    public bool CanPlay => isActiveAndEnabled;

    void Awake()
    {
        if (Instance != null && Instance != this)
        {
            Destroy(gameObject);
            return;
        }
        Instance = this;
        if (persistAcrossScenes)
            DontDestroyOnLoad(gameObject);

        defaultTitle = titleText != null ? titleText.text : "";
        defaultSubtitle = subtitleText != null ? subtitleText.text : "";
        ApplyCjkFont();
        SetHidden();
    }

    void OnDestroy()
    {
        if (Instance == this)
            Instance = null;
    }

    public string FormatYear(int loopCount) => string.Format(yearFormat, startingYear + loopCount);

    /// <summary>
    /// 播放失敗畫面。onBlackout 在畫面全黑時呼叫——在這裡重載場景或把玩家送回起點。
    /// </summary>
    public void Play(int loopCount, Action onBlackout = null, Action onComplete = null)
        => ShowMessage(FormatYear(loopCount), defaultTitle, defaultSubtitle, onBlackout, onComplete);

    /// <summary>同失敗畫面的流程，但文字自訂（例如結局）。</summary>
    /// <param name="speed">播放速度倍率；2 = 所有淡入淡出與停留時間減半。</param>
    public void ShowMessage(string year, string title, string subtitle, Action onBlackout = null, Action onComplete = null, float speed = 1f)
        => Submit(TransitionRequest.Message(year, title, subtitle, onBlackout, onComplete, speed));

    /// <summary>不帶文字的短暫黑場轉場。</summary>
    public void QuickFade(Action onBlackout = null, Action onComplete = null)
        => Submit(TransitionRequest.Quick(onBlackout, onComplete));

    /// <summary>
    /// 轉場正在播時又收到請求：排到後面，這次播完再完整播一次（文字保留，回呼在它自己那次全黑時才跑，
    /// 不會在呼叫端堆疊裡同步執行）；跟已排隊、或還沒過全黑的請求完全相同就丟掉。規則在 Core 的 TransitionQueue。
    /// 物件被停用（Instance 只在 OnDestroy 清，停用時還指著這裡）時不排隊：直接同步跑回呼，佇列不會卡死。
    /// </summary>
    void Submit(TransitionRequest request)
    {
        switch (queue.Submit(request, CanPlay))
        {
            case TransitionSubmit.Start:
                StartRun(request);
                break;
            case TransitionSubmit.Unavailable:
                RunNow(request);
                break;
        }
    }

    /// <summary>
    /// 開始播這一次。StartCoroutine 失敗（丟例外，或物件未作用中時記錯誤並回傳 null）時清空佇列、改成同步跑回呼，
    /// 不留下永遠播不完的 Current（不然 IsPlaying 一直是 true，之後的轉場全部只排隊不播）。
    /// </summary>
    void StartRun(TransitionRequest request)
    {
        Coroutine started;
        try
        {
            started = StartCoroutine(Run(request));
        }
        catch (Exception e)
        {
            Debug.LogException(e);
            started = null;
        }
        if (started != null)
            return;
        queue.Clear();
        RunNow(request);
    }

    /// <summary>畫面不能播：照原本的保險在呼叫端堆疊裡依序跑回呼，流程不會停住。</summary>
    static void RunNow(TransitionRequest request)
    {
        SafeInvoke(request.OnBlackout);
        SafeInvoke(request.OnComplete);
    }

    /// <summary>逐一呼叫，某個回呼丟例外不影響其他回呼與轉場收尾。</summary>
    static void SafeInvoke(Action a)
    {
        if (a == null)
            return;
        foreach (Delegate d in a.GetInvocationList())
        {
            try
            {
                ((Action)d).Invoke();
            }
            catch (Exception e)
            {
                Debug.LogException(e);
            }
        }
    }

    void OnDisable()
    {
        // 協程中途被停用時不會跑到結尾：保證遮罩收起、IsPlaying 歸零，之後的轉場不會全被忽略。
        // 排隊中的回呼不在這裡補跑：停用多半是換場景或關閉物件，這時重置關卡反而會碰到已銷毀的東西。
        if (queue.Busy)
        {
            StopAllCoroutines();
            SetHidden();
        }
        queue.Clear();
    }

    IEnumerator Run(TransitionRequest request)
    {
        bool withText = request.Kind == TransitionKind.Message;
        if (withText)
        {
            if (yearText != null) yearText.text = request.Year;
            if (titleText != null) titleText.text = request.Title;
            if (subtitleText != null) subtitleText.text = request.Subtitle;
        }
        float k = 1f / Mathf.Max(0.01f, request.Speed);
        screenGroup.blocksRaycasts = true;
        contentGroup.alpha = 0f;

        yield return Fade(screenGroup, 0f, 1f, (withText ? fadeToBlack : quickFade) * k);
        // 回呼丟例外也要把轉場播完，不然 IsPlaying 一直是 true、畫面卡在全黑。
        SafeInvoke(request.OnBlackout);
        // 過了全黑：之後再來相同的請求照常排隊再播，不當重複丟掉。
        queue.PassBlackout(request);
        if (withText)
        {
            yield return Fade(contentGroup, 0f, 1f, textFadeIn * k);
            yield return new WaitForSecondsRealtime(hold * k);
            yield return Fade(contentGroup, 1f, 0f, textFadeOut * k);
        }
        yield return Fade(screenGroup, 1f, 0f, (withText ? fadeFromBlack : quickFade) * k);

        SetHidden();
        // 先取下一個再跑 onComplete：onComplete 裡再要轉場時，沒有排隊就直接開始，有的話排到後面。
        TransitionRequest next = queue.Finish();
        SafeInvoke(request.OnComplete);
        // onComplete 可能停用了物件（OnDisable 已清空排隊），這時不再開下一段。
        if (next != null && queue.Current == next && isActiveAndEnabled)
            StartRun(next);
    }

    static IEnumerator Fade(CanvasGroup group, float from, float to, float duration)
    {
        for (float t = 0f; t < duration; t += Time.unscaledDeltaTime)
        {
            group.alpha = Mathf.Lerp(from, to, t / duration);
            yield return null;
        }
        group.alpha = to;
    }

    void SetHidden()
    {
        if (screenGroup != null)
        {
            screenGroup.alpha = 0f;
            screenGroup.blocksRaycasts = false;
        }
        if (contentGroup != null)
            contentGroup.alpha = 0f;
    }

    void ApplyCjkFont()
    {
        TMP_FontAsset font = cjkFont != null ? cjkFont : OdysseyFonts.Cjk;
        if (font == null)
            return;
        foreach (TMP_Text text in new[] { yearText, titleText, subtitleText })
        {
            if (text != null)
                text.font = font;
        }
    }

    [ContextMenu("Test Play (loop 1)")]
    void TestPlay() => Play(1, () => Debug.Log("LoopFailScreen: blackout — reset level here."));
}
