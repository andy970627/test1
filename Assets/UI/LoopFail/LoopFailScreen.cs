using System;
using System.Collections;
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

    public bool IsPlaying { get; private set; }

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
    {
        if (IsPlaying)
        {
            Defer(onBlackout, onComplete, () => ShowMessage(year, title, subtitle, onBlackout, onComplete, speed));
            return;
        }
        if (yearText != null) yearText.text = year;
        if (titleText != null) titleText.text = title;
        if (subtitleText != null) subtitleText.text = subtitle;
        StartCoroutine(Run(true, onBlackout, onComplete, speed));
    }

    /// <summary>不帶文字的短暫黑場轉場。</summary>
    public void QuickFade(Action onBlackout = null, Action onComplete = null)
    {
        if (IsPlaying)
        {
            Defer(onBlackout, onComplete, () => QuickFade(onBlackout, onComplete));
            return;
        }
        StartCoroutine(Run(false, onBlackout, onComplete, 1f));
    }

    enum Stage { Idle, ToBlack, Black, FromBlack }
    Stage stage = Stage.Idle;
    Action pendingBlackout, pendingComplete, queuedNext;

    /// <summary>
    /// 轉場正在播時又收到新請求：不播第二次畫面，但回呼不默默丟掉（呼叫端多半靠 onBlackout 重置關卡），
    /// 而且重置一定在畫面全黑時才做：
    /// 還在淡黑 → 併進這次的黑場一起執行；已經全黑 → onBlackout 立刻執行、onComplete 等這次淡回後；
    /// 已經在淡回 → 這次播完再完整播一次（文字也保留）。
    /// </summary>
    void Defer(Action onBlackout, Action onComplete, Action replay)
    {
        switch (stage)
        {
            case Stage.ToBlack:
                pendingBlackout += onBlackout;
                pendingComplete += onComplete;
                break;
            case Stage.Black:
                SafeInvoke(onBlackout);
                pendingComplete += onComplete;
                break;
            default:
                queuedNext += replay;
                break;
        }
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
        if (IsPlaying)
        {
            StopAllCoroutines();
            SetHidden();
            IsPlaying = false;
        }
        stage = Stage.Idle;
        pendingBlackout = pendingComplete = queuedNext = null;
    }

    IEnumerator Run(bool withText, Action onBlackout, Action onComplete, float speed)
    {
        float k = 1f / Mathf.Max(0.01f, speed);
        IsPlaying = true;
        stage = Stage.ToBlack;
        screenGroup.blocksRaycasts = true;
        contentGroup.alpha = 0f;

        yield return Fade(screenGroup, 0f, 1f, (withText ? fadeToBlack : quickFade) * k);
        stage = Stage.Black;
        // 回呼丟例外也要把轉場播完，不然 IsPlaying 一直是 true、畫面卡在全黑。
        SafeInvoke(onBlackout);
        while (pendingBlackout != null)
        {
            Action more = pendingBlackout;
            pendingBlackout = null;
            SafeInvoke(more);
        }
        if (withText)
        {
            yield return Fade(contentGroup, 0f, 1f, textFadeIn * k);
            yield return new WaitForSecondsRealtime(hold * k);
            yield return Fade(contentGroup, 1f, 0f, textFadeOut * k);
        }
        stage = Stage.FromBlack;
        yield return Fade(screenGroup, 1f, 0f, (withText ? fadeFromBlack : quickFade) * k);

        SetHidden();
        IsPlaying = false;
        stage = Stage.Idle;
        Action done = pendingComplete, next = queuedNext;
        pendingComplete = queuedNext = null;
        SafeInvoke(onComplete);
        SafeInvoke(done);
        next?.Invoke();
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
