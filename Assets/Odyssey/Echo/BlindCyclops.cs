using System;
using System.Collections.Generic;
using Odyssey.Core;
using UnityEngine;
using NVector2 = System.Numerics.Vector2;

/// <summary>
/// 被刺瞎的波呂斐摩斯：由 CyclopsBrain 決定往哪走、何時摸索；這裡負責移動、
/// 腳步與呼吸聲（巨人只有出聲時才看得見）。
/// </summary>
public class BlindCyclops : MonoBehaviour
{
    const float MoveStepSeconds = 0.7f;
    const float RunStepSeconds = 0.45f;
    const float IdleBreathSeconds = 4f;
    const float EatChewSeconds = 0.5f;
    const float SoundHeight = 1.5f;

    Vector3 seat;
    Transform player;
    CyclopsBody body;
    CapsuleCollider hitBox;
    // 演出擺好的姿勢（岸邊坐著、天亮推石），不照大腦的狀態動。
    bool staged;
    bool seated;
    // 大腦停下後過了多久，用來把停下那一刻的動作做完。
    float stoppedSeconds;
    AudioSource roar;
    float soundTimer;

    public CyclopsBrain Brain { get; private set; }
    public bool Active { get; set; }
    /// <summary>參考電影的巨人比例（規格第 33 節 D）：放大 1.4 倍，約 6 m，頭快碰到洞頂。只是外觀與箭的判定範圍，大腦的距離規則不變。</summary>
    public const float Scale = 1.4f;

    public Vector3 HeadPosition => seated ? body.HeadCenter : transform.position + Vector3.up * 3.8f * Scale;

    public event Action<FailReason> CaughtPlayer;
    public event Action<int> AteCrew;
    public event Action<Vector3> RockLanded;
    public event Action PulledWedge;
    /// <summary>巨人自己發出聲音的那一刻（腳步、掃摸、嚼食、呼吸），帶著當時的狀態；SoundPlayer 依狀態播音效。</summary>
    public event Action<CyclopsState> Sounded;

    /// <summary>飛行中岩石的落點（給除錯面板）；沒有為 null。</summary>
    public Vector3? IncomingRock => rock != null ? rock.Target : null;

    Func<IReadOnlyList<NVector2>> crewPositions;
    ThrownRock rock;
    CyclopsState lastState;

    public void Init(BlindCaveLayout layout, DecoyMemory memory, Transform player, Func<IReadOnlyList<NVector2>> crewPositions)
    {
        this.player = player;
        this.crewPositions = crewPositions;
        seat = layout.Cave.CyclopsSeat;
        var rng = new System.Random();
        Brain = new CyclopsBrain(Flat(seat), memory, rng.NextDouble);
        body = gameObject.AddComponent<CyclopsBody>();
        body.Build();
        // 只給箭判斷「射中巨人」用的觸發範圍；巨人碰撞仍由 CyclopsBrain 的距離規則決定。跟著整體一起放大。
        hitBox = Arrow.AddHitBox(gameObject, Vector3.up * 2.1f, 4.2f, 0.9f);
        transform.localScale = Vector3.one * Scale;

        var breath = new GameObject("Breath").AddComponent<AudioSource>();
        breath.transform.SetParent(transform, false);
        breath.transform.localPosition = Vector3.up * 3.6f;
        breath.clip = ProceduralAudio.GiantBreath();
        breath.loop = true;
        breath.spatialBlend = 1f;
        breath.minDistance = 2f;
        breath.maxDistance = 30f;
        breath.volume = 0.9f;
        breath.Play();

        roar = gameObject.AddComponent<AudioSource>();
        roar.clip = ProceduralAudio.Roar();
        roar.spatialBlend = 0.6f;
        roar.minDistance = 4f;
        roar.maxDistance = 40f;
        roar.playOnAwake = false;

        SoundBus.Emitted += OnSound;
        ResetForNight();
    }

    void OnDestroy() => SoundBus.Emitted -= OnSound;

    public void ResetForNight()
    {
        Active = false;
        Brain.Reset(Flat(seat));
        lastState = Brain.State;
        soundTimer = 0f;
        if (rock != null)
            Destroy(rock.gameObject);
        rock = null;
        transform.rotation = Quaternion.identity;
        SyncTransform();
        Stand();
        staged = false;
        SetMoonlit(false);
    }

    public void Roar() => roar.Play();

    static readonly Color MoonSilhouette = OdysseyPalette.MoonSilhouette;
    Material moonMaterial;
    readonly System.Collections.Generic.Dictionary<Renderer, Material> darkMaterials = new();

    /// <summary>
    /// 岸邊（規格第 20 節 C）：巨人睡在巨石內側，靠縫裡透進的月光看得到輪廓。
    /// moonlit 為 true 時身體改用暗淡的自發光材質，false 時換回回聲材質。
    /// </summary>
    public void SetMoonlit(bool moonlit)
    {
        if (moonMaterial == null)
            moonMaterial = OdysseyMaterials.Create(Color.black, MoonSilhouette);
        foreach (var r in GetComponentsInChildren<Renderer>())
        {
            if (moonlit)
            {
                if (!darkMaterials.ContainsKey(r))
                    darkMaterials[r] = r.sharedMaterial;
                r.sharedMaterial = moonMaterial;
            }
            else if (darkMaterials.TryGetValue(r, out var original))
                r.sharedMaterial = original;
        }
    }

    /// <summary>岸邊：把巨人放在 ground 處坐著睡，面向 face。</summary>
    public void PlaceSleeping(Vector3 ground, Vector3 face)
    {
        PlaceMoonlit(ground, face);
        body.Sit();
        SetSeated(true);
    }

    /// <summary>天亮推回巨石：巨人站在 ground 處，面向 face。</summary>
    public void PlaceStanding(Vector3 ground, Vector3 face)
    {
        PlaceMoonlit(ground, face);
        Stand();
    }

    void Stand()
    {
        body.Stand();
        SetSeated(false);
    }

    /// <summary>坐下時箭的命中範圍跟著變矮、往前移（頭垂在膝蓋上方）。</summary>
    void SetSeated(bool sit)
    {
        seated = sit;
        hitBox.center = sit ? new Vector3(0f, 1.25f, 0.6f) : Vector3.up * 2.1f;
        hitBox.height = sit ? 2.5f : 4.2f;
    }

    void PlaceMoonlit(Vector3 ground, Vector3 face)
    {
        Active = false;
        staged = true;
        if (rock != null)
            Destroy(rock.gameObject);
        rock = null;
        transform.position = ground;
        Vector3 dir = face - ground;
        dir.y = 0f;
        if (dir.sqrMagnitude > 1e-4f)
            transform.rotation = Quaternion.LookRotation(dir);
        SetMoonlit(true);
    }

    void OnSound(SoundEvent e, Vector3 worldPos)
    {
        if (Active)
            Brain.Hear(e);
    }

    void Update()
    {
        if (Brain == null)
            return;
        if (!Active)
        {
            // 抓到人的那一刻大腦就停了，身體還要把動作做完，不然會定格在半路。
            if (!staged)
            {
                stoppedSeconds += Time.deltaTime;
                body.Animate(Brain.State, Brain.StateElapsed + stoppedSeconds, 0f, Time.deltaTime);
            }
            return;
        }
        stoppedSeconds = 0f;
        CyclopsTick tick = Brain.Tick(Time.deltaTime, Flat(player.position), crewPositions());
        Vector3 before = transform.position;
        SyncTransform();
        Vector3 step = transform.position - before;
        step.y = 0f;
        body.Animate(Brain.State, Brain.StateElapsed, step.magnitude, Time.deltaTime);

        // 開始蓄力丟岩石時低吼一聲。
        if (Brain.State == CyclopsState.Throw && lastState != CyclopsState.Throw)
        {
            Roar();
            SoundBus.Emit(SoundKind.Cyclops, HeadPosition);
        }
        lastState = Brain.State;
        EmitOwnSounds();

        if (tick.RockReleased)
            Throw(tick.RockTarget);
        if (tick.PullWedge)
            PulledWedge?.Invoke();
        if (tick.EatenCrew >= 0)
            AteCrew?.Invoke(tick.EatenCrew);
        if (tick.Player != FailReason.None)
        {
            Active = false;
            CaughtPlayer?.Invoke(tick.Player);
        }
    }

    void Throw(NVector2 target)
    {
        var to = new Vector3(target.X, 0f, target.Y);
        to.y = CaveBuilder.GroundHeight(to);
        rock = new GameObject("ThrownRock").AddComponent<ThrownRock>();
        rock.Launch(HeadPosition + Vector3.up * 0.5f, to, CyclopsBrain.FlightSeconds, landing =>
        {
            rock = null;
            SoundBus.Emit(SoundKind.RockImpact, landing + Vector3.up * 0.3f);
            RockLanded?.Invoke(landing);
        });
    }

    void SyncTransform()
    {
        var p = new Vector3(Brain.Position.X, 0f, Brain.Position.Y);
        p.y = CaveBuilder.GroundHeight(p);
        transform.position = p;
        NVector2 dir = Brain.Target - Brain.Position;
        if (Brain.IsMoving && dir.LengthSquared() > 1e-4f)
            transform.rotation = Quaternion.LookRotation(new Vector3(dir.X, 0f, dir.Y));
    }

    void EmitOwnSounds()
    {
        float interval = Brain.State switch
        {
            CyclopsState.Guard => RunStepSeconds,
            CyclopsState.Investigate => MoveStepSeconds,
            CyclopsState.Search => MoveStepSeconds,
            CyclopsState.Eat => EatChewSeconds,
            _ => IdleBreathSeconds,
        };
        soundTimer += Time.deltaTime;
        if (soundTimer < interval)
            return;
        soundTimer = 0f;
        SoundBus.Emit(SoundKind.Cyclops, transform.position + Vector3.up * SoundHeight);
        Sounded?.Invoke(Brain.State);
    }

    static NVector2 Flat(Vector3 v) => new(v.x, v.z);
}
