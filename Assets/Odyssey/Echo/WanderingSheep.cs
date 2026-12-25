using Odyssey.Core;
using UnityEngine;

/// <summary>在洞裡亂走的羊：不時咩叫，照亮自己周圍，也蓋過 3 m 內的其他聲音。縫全開後湧向洞口。</summary>
public class WanderingSheep : MonoBehaviour
{
    const float Speed = 0.6f;
    const float MinBleat = 9f, MaxBleat = 20f;
    const float MinPause = 1f, MaxPause = 3f;

    const float StrideMeters = 0.75f;
    const float SwingDegrees = 24f;
    const float HeadDownSeconds = 0.5f;
    // 低頭、抬頭各要半秒，停太短會變成點頭。
    const float GrazeMinPause = 2f;
    const float GrazeChance = 0.8f;
    const float DarkWoolChance = 0.3f;

    System.Random look;
    readonly Transform[] legs = new Transform[4];
    Transform head;
    LegSwing swing;
    bool grazing;
    float headDown;
    Vector3 neckUp, neckDown;

    Bounds floor;
    System.Random rng;
    AudioSource voice;
    Vector3 target;
    float pauseUntil;
    float nextBleat;
    bool rushing;

    public bool IsRam { get; private set; }

    public void Init(Bounds floor, bool isRam, int seed)
    {
        this.floor = floor;
        IsRam = isRam;
        rng = new System.Random(seed);
        BuildBody(seed);
        Arrow.AddHitBox(gameObject, Vector3.up * 0.6f, 1.1f, 0.45f);

        voice = gameObject.AddComponent<AudioSource>();
        voice.clip = ProceduralAudio.Bleat();
        voice.spatialBlend = 1f;
        voice.rolloffMode = AudioRolloffMode.Linear;
        voice.minDistance = 1f;
        voice.maxDistance = 12f;
        voice.volume = 0.35f;
        voice.playOnAwake = false;
        ResetForNight();
    }

    /// <summary>天光引羊：改用 1.2 m/s 朝縫走（停在 goal 附近），不再亂逛。</summary>
    public void RushTo(Vector3 goal)
    {
        rushing = true;
        target = goal + new Vector3(Range(-1.2f, 1.2f), 0f, Range(-0.8f, 0f));
        pauseUntil = 0f;
    }

    /// <summary>鑽縫：直接站進縫裡。</summary>
    public void SqueezeAt(Vector3 gap)
    {
        transform.position = Ground(gap);
        target = transform.position;
    }

    /// <summary>鑽出去了：這一夜不再出現。</summary>
    public void Leave() => gameObject.SetActive(false);

    /// <summary>咩一聲（撞巨石、卡在縫裡）。</summary>
    public void Bleat()
    {
        voice.pitch = IsRam ? 0.8f : Range(0.95f, 1.15f);
        voice.Play();
        SoundBus.Emit(SoundKind.Bleat, transform.position + Vector3.up * 0.6f);
    }

    public void ResetForNight()
    {
        gameObject.SetActive(true);
        rushing = false;
        transform.position = Ground(RandomPoint());
        target = RandomPoint();
        pauseUntil = 0f;
        nextBleat = Time.time + Range(0f, MaxBleat);
    }

    void Update()
    {
        if (Time.time >= nextBleat)
        {
            nextBleat = Time.time + Range(MinBleat, MaxBleat);
            Bleat();
        }

        Animate(Walk(), Time.deltaTime);
    }

    /// <summary>朝目標走一步，回傳走了幾公尺。</summary>
    float Walk()
    {
        if (Time.time < pauseUntil)
            return 0f;
        Vector3 to = target - transform.position;
        to.y = 0f;
        if (to.magnitude < 0.2f)
        {
            // 湧向縫的羊到了就擠在那裡不走。
            if (rushing)
                return 0f;
            pauseUntil = Time.time + Range(MinPause, MaxPause);
            target = RandomPoint();
            grazing = pauseUntil - Time.time >= GrazeMinPause && look.NextDouble() < GrazeChance;
            return 0f;
        }
        float speed = rushing ? SheepRush.RushSpeed : Speed;
        float step = Mathf.Min(speed * Time.deltaTime, to.magnitude);
        transform.SetPositionAndRotation(Ground(transform.position + to.normalized * step), Quaternion.LookRotation(to));
        return step;
    }

    Vector3 RandomPoint() => new(Range(floor.min.x, floor.max.x), 0f, Range(floor.min.z, floor.max.z));

    static Vector3 Ground(Vector3 p) => new(p.x, CaveBuilder.GroundHeight(p), p.z);

    float Range(float min, float max) => min + (float)rng.NextDouble() * (max - min);

    // ── 外觀（物件改良清單 C 批；外形在 SheepShapes）──────────────

    void BuildBody(int seed)
    {
        // 體型與毛色由種子決定，不用 rng：那一串亂數管走路和咩叫，多抽一次整夜的路線就變了。
        look = new System.Random(seed * 7919 + 13);
        int build = IsRam ? 0 : look.Next(SheepShapes.Builds);
        var (width, height, length) = SheepShapes.Build(build);
        float s = IsRam ? 1.35f : 1f;
        Color wool = !IsRam && look.NextDouble() < DarkWoolChance ? OdysseyPalette.WoolDark : OdysseyPalette.Wool;

        var root = new GameObject("Look").transform;
        root.SetParent(transform, false);
        root.localScale = Vector3.one * s;
        // 胖瘦只放大身體；高矮連腿一起，腳才會剛好踩在地上。
        var frame = new GameObject("Frame").transform;
        frame.SetParent(root, false);
        frame.localScale = new Vector3(1f, height, 1f);

        PropMeshes.Part(frame, "Body", PropMeshes.SheepBody(build), wool, Vector3.zero, new Vector3(width, 1f, length));
        head = new GameObject("HeadPivot").transform;
        head.SetParent(root, false);
        neckUp = new Vector3(0f, SheepShapes.NeckHeight * height, SheepShapes.NeckForward * length);
        // 頭不跟著體型縮放，所以低頭的高度也不縮放，三種體型的嘴才都剛好碰到地。
        neckDown = new Vector3(0f, SheepShapes.GrazeNeckHeight, SheepShapes.GrazeNeckForward * length);
        head.localPosition = neckUp;
        PropMeshes.Part(head, "Head", PropMeshes.SheepHead, OdysseyPalette.SheepDark, Vector3.zero, Vector3.one);
        PropMeshes.Part(head, "Forelock", PropMeshes.SheepForelock, wool, Vector3.zero, Vector3.one);
        if (IsRam)
            PropMeshes.Part(head, "Horns", PropMeshes.RamHorns, OdysseyPalette.Horn, Vector3.zero, Vector3.one);

        for (int i = 0; i < legs.Length; i++)
        {
            float x = (i % 2 == 0 ? -1f : 1f) * SheepShapes.LegSide * width;
            float z = (i < 2 ? -1f : 1f) * SheepShapes.LegForward * length;
            legs[i] = PropMeshes.Part(frame, "Leg", PropMeshes.SheepLeg, OdysseyPalette.SheepDark, new Vector3(x, SheepShapes.HipHeight, z), Vector3.one);
        }
        swing = new LegSwing(StrideMeters * s, SwingDegrees);
    }

    /// <summary>腿照走過的距離擺（對角的兩條一起）；停下來時有時低頭。</summary>
    void Animate(float moved, float dt)
    {
        swing.Tick(moved, dt);
        for (int i = 0; i < legs.Length; i++)
            legs[i].localRotation = Quaternion.Euler(swing.Degrees(i == 0 || i == 3 ? 0f : 0.5f), 0f, 0f);

        bool down = grazing && !rushing && Time.time < pauseUntil - HeadDownSeconds;
        headDown = Mathf.MoveTowards(headDown, down ? 1f : 0f, dt / HeadDownSeconds);
        float bow = Mathf.SmoothStep(0f, 1f, headDown);
        head.localPosition = Vector3.Lerp(neckUp, neckDown, bow);
        head.localRotation = Quaternion.Euler(SheepShapes.HeadDownDegrees * bow, 0f, 0f);
    }
}
