using System.Collections.Generic;
using Odyssey.Core;
using UnityEngine;
using UnityEngine.InputSystem;
using NVector2 = System.Numerics.Vector2;

/// <summary>
/// 馬戎的酒（規格第 34 節 C）：拿起酒囊、按住 G 倒酒、酒香引巨人過來喝、喝完醉 30 秒。
/// 規則在 Odyssey.Core（WineSkin、CyclopsBrain），這裡只接輸入、畫面與聲音。
/// </summary>
public partial class BlindGameLoop
{
    /// <summary>整場遊戲一囊、倒兩次；跨夜保留，新遊戲才補滿。</summary>
    public WineSkin Wine { get; } = new();

    const float WineReach = 1.2f;
    /// <summary>往前找障礙物的射線離腳底多高（公尺）：高過地面起伏，低於石面頂端。</summary>
    const float PourProbeHeight = 0.5f;
    /// <summary>拿在手上時縮小一點，免得擋住視線。</summary>
    const float HeldWineScale = 0.6f;
    static readonly Color PuddleColor = new(0.32f, 0.05f, 0.08f);

    sealed class WinePuddle
    {
        public int Id;
        public Vector3 At;
        public float Left;
        public GameObject Mark;
    }

    readonly List<WinePuddle> puddles = new();
    int nextPuddleId;
    Transform wineskin, wineskinParent;
    Vector3 wineskinHome, wineskinScale;
    Quaternion wineskinHomeRotation;
    bool carryingWine;
    float pourHeld;
    bool pourNeedsRelease;

    void InitWine(Transform skin)
    {
        wineskin = skin;
        wineskinParent = skin.parent;
        wineskinHome = skin.position;
        wineskinHomeRotation = skin.rotation;
        wineskinScale = skin.localScale;
        Cyclops.Brain.Drank += OnGiantDrank;
        player.ExtraInteract = TryTakeWine;
        player.CarryingOther = () => carryingWine;
        player.Used += kind =>
        {
            // 木樁和酒囊一次只能拿一樣。
            if (kind == PromptKind.TakeStake)
                DropWine();
        };
    }

    /// <summary>每夜重置：地上的酒乾掉、酒囊回到原處。倒掉的次數不補。</summary>
    void WineNewNight()
    {
        foreach (var p in puddles)
            Destroy(p.Mark);
        puddles.Clear();
        PlaceWineskin(wineskinHome);
        pourHeld = 0f;
        pourNeedsRelease = false;
    }

    /// <summary>拿得到酒囊：沒拿著、還有酒、夠近；面向還推得動的巨石時 E 一律當推（同木樁）。</summary>
    bool WineInReach =>
        !carryingWine && !Wine.Empty && !(player.AtBoulder && !Slide.IsOpen)
        && Flat(wineskin.position - PlayerPosition).magnitude <= WineReach;

    bool TryTakeWine()
    {
        if (!WineInReach)
            return false;
        TakeWine();
        MarkUsed(PromptKind.TakeWine);
        return true;
    }

    void TakeWine()
    {
        player.DropStakeHere();
        wineskin.SetParent(body.CameraTransform, false);
        wineskin.localPosition = new Vector3(0.3f, -0.35f, 0.55f);
        wineskin.localRotation = Quaternion.Euler(10f, 20f, 0f);
        wineskin.localScale = wineskinScale * HeldWineScale;
        carryingWine = true;
        pourHeld = 0f;
        // 剛用 G 放下木樁就拿酒囊：要先放開 G 才開始倒。
        pourNeedsRelease = true;
    }

    /// <summary>改拿木樁或倒空時，把酒囊放在腳邊。</summary>
    void DropWine()
    {
        if (!carryingWine)
            return;
        Vector3 at = PlayerPosition + FlatForward() * 0.5f;
        at.y = CaveBuilder.GroundHeight(at) + 0.25f;
        PlaceWineskin(at);
    }

    void PlaceWineskin(Vector3 at)
    {
        carryingWine = false;
        wineskin.SetParent(wineskinParent, false);
        wineskin.SetPositionAndRotation(at, wineskinHomeRotation);
        wineskin.localScale = wineskinScale;
    }

    /// <summary>身體面向的水平方向：抬頭或低頭時，倒出去的距離不變。</summary>
    Vector3 FlatForward() => Flat(body.transform.forward).normalized;

    void UpdateWine(float dt)
    {
        UpdatePourKey(dt);
        // 酒香：每一灘都讓巨人聞（同一灘他只會被引一次），時間到就乾掉。
        for (int i = puddles.Count - 1; i >= 0; i--)
        {
            WinePuddle p = puddles[i];
            p.Left -= dt;
            if (p.Left <= 0f)
            {
                RemovePuddle(i);
                continue;
            }
            if (Cyclops.Active)
                Cyclops.Brain.Smell(p.Id, new NVector2(p.At.x, p.At.z));
        }
    }

    void UpdatePourKey(float dt)
    {
        var keyboard = Keyboard.current;
        if (!carryingWine || keyboard == null || !player.InputEnabled || !keyboard.gKey.isPressed)
        {
            pourHeld = 0f;
            pourNeedsRelease = false;
            return;
        }
        if (pourNeedsRelease)
            return;
        pourHeld += dt;
        if (pourHeld < WineSkin.PourHoldSeconds)
            return;
        pourHeld = 0f;
        pourNeedsRelease = true;
        PourWine();
    }

    /// <summary>倒一次酒：地上一灘暗紅（只有回聲照得到）、悶悶的水聲（巨人聽得到，但不算聽見你）。</summary>
    void PourWine()
    {
        if (!Wine.Pour())
            return;
        Vector3 ahead = FlatForward();
        bool blocked = Physics.Raycast(PlayerPosition + Vector3.up * PourProbeHeight, ahead, out RaycastHit hit,
            WineSkin.PourAhead + WineSkin.PuddleRadius, Physics.DefaultRaycastLayers, QueryTriggerInteraction.Ignore);
        Vector3 at = PlayerPosition + ahead * WineSkin.PourDistance(blocked ? hit.distance : float.PositiveInfinity);
        at.y = CaveBuilder.GroundHeight(at);
        var mark = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
        mark.name = "WinePuddle";
        Destroy(mark.GetComponent<Collider>());
        mark.transform.position = at + Vector3.up * 0.02f;
        mark.transform.localScale = new Vector3(WineSkin.PuddleRadius * 2f, 0.01f, 0.7f);
        mark.GetComponent<Renderer>().sharedMaterial = EchoMaterials.Create(PuddleColor);
        puddles.Add(new WinePuddle { Id = nextPuddleId++, At = at, Left = WineSkin.ScentSeconds, Mark = mark });
        SoundBus.Emit(SoundKind.Pour, at);
        MarkUsed(PromptKind.Pour);
        if (Wine.Empty)
            DropWine();
    }

    void OnGiantDrank(int puddle)
    {
        int i = puddles.FindIndex(p => p.Id == puddle);
        if (i >= 0)
            RemovePuddle(i);
        Hint(HintKind.Drunk);
        PlaytestDriver.Mark("drunk");
    }

    void RemovePuddle(int i)
    {
        Destroy(puddles[i].Mark);
        puddles.RemoveAt(i);
    }

    /// <summary>酒囊的物體提示（WorldPrompts 來問）；現在沒有就回傳 null。</summary>
    public (PromptKind Kind, string Text, Vector3 At)? WinePrompt()
    {
        if (carryingWine)
            return (PromptKind.Pour, "按住 G 倒酒", body.CameraTransform.position + body.CameraTransform.forward * 1.6f - Vector3.up * 0.3f);
        if (WineInReach && !player.RecruitFirst)
            return (PromptKind.TakeWine, "E 拿起酒囊", wineskin.position + Vector3.up * 0.6f);
        return null;
    }
}
