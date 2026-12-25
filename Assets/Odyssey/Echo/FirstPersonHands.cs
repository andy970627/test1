using Odyssey.Core;
using UnityEngine;

/// <summary>
/// 第一人稱動作畫面（規格第 26 節 D；外形是物件改良清單 B 批）：雙手、反曲弓、彈弓、箭筒、拿木樁。
/// 外形在 HandShapes、擺位在 HandsLayout（都不碰引擎），這裡只決定現在做哪個動作、把東西擺上去。
/// 材質是回聲材質：平常全黑，聲音掃過時才看得到輪廓（不是自發光）。
/// 規格第 31 節：空白鍵的彈弓（左手握 Y 形彈弓、右手拉皮筋，拉的時候弓收起）；
/// 偷襲後的手抖（Tremble）與低頭時雙手垂下（Lower），由遊戲迴圈與雅典娜過場設定。
/// </summary>
public class FirstPersonHands : MonoBehaviour
{
    enum Act { Bow, Draw, Sling, Push, Brace, Wedge, Stake }

    const float SlingLinger = 0.25f;
    const float HeldStoneSize = 0.09f;

    EchoPlayer player;
    BoulderSlide slide;

    HandView leftHand, rightHand;
    Transform wedgeStone;
    Transform bowRoot, nockedArrow, stringUp, stringDown;
    Transform slingRoot, slingPouch, bandLeft, bandRight;
    Transform quiverRoot;
    Transform[] quiverArrows;

    float releaseTimer = 1f;
    float lastDraw;
    bool wasDrawing;
    float slingShown;
    float stakeThrust;

    /// <summary>手抖（0～1）：木馬的重量，偷襲後的那一夜。</summary>
    public float Tremble { get; set; }

    /// <summary>雙手垂下（0～1）：偷襲過場裡奧德修斯低頭的那一刻。</summary>
    public float Lower { get; set; }

    public void Init(EchoPlayer player, BoulderSlide slide, Transform cameraTransform)
    {
        this.player = player;
        this.slide = slide;

        transform.SetParent(cameraTransform, false);
        transform.localPosition = Vector3.zero;
        transform.localRotation = Quaternion.identity;

        leftHand = new HandView(transform, true);
        rightHand = new HandView(transform, false);
        // 塞楔子時右手捏著的石子
        wedgeStone = PropMeshes.PebblePart(rightHand.Hand, OdysseyPalette.HandStone, ToUnity(HandsLayout.HeldStone), HeldStoneSize);
        wedgeStone.gameObject.SetActive(false);

        BuildBow();
        BuildQuiver();
        BuildSlingshot();
    }

    static Vector3 ToUnity(System.Numerics.Vector3 v) => new(v.X, v.Y, v.Z);

    /// <summary>把 Core 算好的擺位套到物件上。</summary>
    public static void Place(Transform t, Placement p)
    {
        t.localPosition = ToUnity(p.Position);
        t.localRotation = new Quaternion(p.Rotation.X, p.Rotation.Y, p.Rotation.Z, p.Rotation.W);
    }

    /// <summary>長 1 公尺的線，拉成從 a 到 b。</summary>
    static void Stretch(Transform strand, System.Numerics.Vector3 a, System.Numerics.Vector3 b)
    {
        Vector3 from = ToUnity(a), span = ToUnity(b) - from;
        strand.localPosition = from;
        strand.localRotation = Quaternion.LookRotation(span);
        strand.localScale = new Vector3(1f, 1f, span.magnitude);
    }

    Transform Root(string name)
    {
        var root = new GameObject(name).transform;
        root.SetParent(transform, false);
        return root;
    }

    static Transform Part(Transform parent, string name, Mesh mesh, Color color) =>
        PropMeshes.Part(parent, name, mesh, color, Vector3.zero, Vector3.one);

    void BuildBow()
    {
        bowRoot = Root("BowViewmodel");
        Part(bowRoot, "Wood", PropMeshes.BowWood, OdysseyPalette.BowWood);
        Part(bowRoot, "Gold", PropMeshes.BowGold, OdysseyPalette.IthacaGold);
        stringUp = Part(bowRoot, "StringUp", PropMeshes.BowString, OdysseyPalette.BowString);
        stringDown = Part(bowRoot, "StringDown", PropMeshes.BowString, OdysseyPalette.BowString);

        // 搭在弦上的箭：和射出去的箭同一個外形，原點在箭尾。
        nockedArrow = new GameObject("NockedArrow").transform;
        nockedArrow.SetParent(bowRoot, false);
        PropMeshes.ArrowParts(nockedArrow, HandsLayout.NockedArrowLength, new Vector3(0f, 0f, HandsLayout.NockedArrowLength), OdysseyPalette.ArrowWood);
    }

    void BuildQuiver()
    {
        quiverRoot = Root("QuiverViewmodel");
        Place(quiverRoot, HandsLayout.Quiver());
        Part(quiverRoot, "Leather", PropMeshes.Quiver, OdysseyPalette.BracerLeather);
        Part(quiverRoot, "Bronze", PropMeshes.QuiverBronze, OdysseyPalette.Bronze);
        Part(quiverRoot, "Strap", PropMeshes.QuiverStrap, OdysseyPalette.BowWood);

        quiverArrows = new Transform[EchoPlayer.MaxArrows];
        for (int i = 0; i < quiverArrows.Length; i++)
        {
            var arrow = new GameObject("QuiverArrow").transform;
            arrow.SetParent(quiverRoot, false);
            Place(arrow, HandsLayout.QuiverArrow(i));
            PropMeshes.ArrowParts(arrow, HandsLayout.QuiverArrowLength, Vector3.zero, OdysseyPalette.ArrowWood);
            quiverArrows[i] = arrow;
        }
    }

    void BuildSlingshot()
    {
        slingRoot = Root("SlingshotViewmodel");
        Place(slingRoot, HandsLayout.Sling());
        Part(slingRoot, "Fork", PropMeshes.SlingFork, OdysseyPalette.BowWood);
        slingPouch = Part(slingRoot, "Pouch", PropMeshes.SlingPouch, OdysseyPalette.BracerLeather);
        bandLeft = Part(slingRoot, "BandLeft", PropMeshes.SlingBand, OdysseyPalette.SlingBand);
        bandRight = Part(slingRoot, "BandRight", PropMeshes.SlingBand, OdysseyPalette.SlingBand);
        slingRoot.gameObject.SetActive(false);
    }

    void Update()
    {
        if (player == null)
            return;

        UpdateTremble();
        float dt = Time.deltaTime;
        float pull = StringPull(dt);
        // 暫停或過場時動作已經取消，畫面不要停在拉開的樣子。
        if (!player.InputEnabled)
            pull = lastDraw = slingShown = 0f;
        slingShown = player.Slingshot.Drawing ? SlingLinger : Mathf.Max(0f, slingShown - dt);
        Act act = CurrentAct(pull);

        // 雙手都要用的動作（推石、彈弓、木樁）弓先收起來。
        // 頂著巨石塞石子時左手不放開，弓也不拿出來。
        bool bracedWedge = act == Act.Wedge && Ajar;
        bool bow = act == Act.Bow || act == Act.Draw || (act == Act.Wedge && !bracedWedge);
        bowRoot.gameObject.SetActive(bow);
        quiverRoot.gameObject.SetActive(act != Act.Stake);
        slingRoot.gameObject.SetActive(act == Act.Sling);
        wedgeStone.gameObject.SetActive(act == Act.Wedge || (act == Act.Stake && player.Wedging));
        for (int i = 0; i < quiverArrows.Length; i++)
            quiverArrows[i].gameObject.SetActive(i < player.Arrows);

        switch (act)
        {
            case Act.Stake: UpdateStake(dt); break;
            case Act.Sling: UpdateSlingshot(dt); break;
            case Act.Push:
            case Act.Brace: UpdatePush(act, dt); break;
            case Act.Wedge when bracedWedge:
                leftHand.Show((int)Act.Brace, HandPose.Push, HandsLayout.PushHand(true, true), Vector3.zero, dt);
                ShowWedgeHand(dt);
                break;
            default: UpdateBow(act, pull, dt); break;
        }
    }

    /// <summary>巨石已經推開一點，要用手頂住。</summary>
    bool Ajar => slide.Opening > 0.05f;

    /// <summary>同時成立時，拉著的東西優先，其次推石、塞石子。</summary>
    Act CurrentAct(float pull)
    {
        if (player.CarryingStake)
            return Act.Stake;
        if (slingShown > 0f)
            return Act.Sling;
        if (player.Bow.Drawing || pull > 0f)
            return Act.Draw;
        if (player.AtBoulder && player.PushMode != PushMode.None)
            return Act.Push;
        // 塞石子時右手離開石面，要排在頂住前面，石子才看得到。
        if (player.Wedging)
            return Act.Wedge;
        if (player.AtBoulder && Ajar)
            return Act.Brace;
        return Act.Bow;
    }

    /// <summary>弦被拉開多少（0～1）；放開後很快彈回。</summary>
    float StringPull(float dt)
    {
        bool drawing = player.Bow.Drawing;
        if (drawing)
            lastDraw = player.Bow.Fraction;
        if (wasDrawing && !drawing)
            releaseTimer = 0f;
        else if (!drawing)
            releaseTimer += dt;
        wasDrawing = drawing;
        // 放開後 Bow.Fraction 就歸零，要用放開前那一刻的值才看得到弦彈回。
        return ViewPose.StringPull(lastDraw, drawing ? -1f : releaseTimer);
    }

    void UpdateBow(Act act, float pull, float dt)
    {
        bool drawing = act == Act.Draw;
        Placement bow = HandsLayout.Bow(drawing ? pull : 0f);
        Place(bowRoot, bow);
        var middle = HandsLayout.StringPoint(pull);
        var nock = HandShapes.BowNock;
        Stretch(stringUp, nock, middle);
        Stretch(stringDown, new System.Numerics.Vector3(nock.X, -nock.Y, nock.Z), middle);
        nockedArrow.gameObject.SetActive(player.Bow.Drawing && player.Arrows > 0);
        nockedArrow.localPosition = ToUnity(middle);

        leftHand.Show((int)Act.Bow, HandPose.Grip, HandsLayout.BowHand(bow), Vector3.zero, dt);
        if (drawing)
            rightHand.Show((int)act, HandPose.Pinch, HandsLayout.StringHand(bow, pull), Vector3.zero, dt);
        else if (act == Act.Wedge)
            ShowWedgeHand(dt);
        else
            rightHand.Hide();
    }

    void ShowWedgeHand(float dt) =>
        rightHand.Show((int)Act.Wedge, HandPose.Pinch, HandsLayout.WedgeHand(1f - player.WedgeBusy / EchoPlayer.WedgeSeconds), Vector3.zero, dt);

    /// <summary>推石時手的抖動。</summary>
    Vector3 PushJitter()
    {
        float shake = ViewPose.PushShake(player.PushMode);
        return shake > 0f ? Random.insideUnitSphere * shake : Vector3.zero;
    }

    /// <summary>左手舉彈弓、右手把皮兜往後拉；放開後再留 0.25 秒。</summary>
    void UpdateSlingshot(float dt)
    {
        float pull = player.Slingshot.Fraction;
        Placement sling = HandsLayout.Sling();
        var pouch = HandsLayout.PouchPoint(pull);
        slingPouch.localPosition = ToUnity(pouch);
        var tip = HandShapes.ForkTip;
        var edge = HandShapes.PouchEdge;
        Stretch(bandRight, tip, pouch + edge);
        Stretch(bandLeft, new System.Numerics.Vector3(-tip.X, tip.Y, tip.Z), pouch + new System.Numerics.Vector3(-edge.X, edge.Y, edge.Z));

        leftHand.Show((int)Act.Sling, HandPose.Grip, HandsLayout.SlingHand(sling), Vector3.zero, dt);
        rightHand.Show((int)Act.Sling, HandPose.Pinch, HandsLayout.PouchHand(sling, pull), Vector3.zero, dt);
    }

    void UpdatePush(Act act, float dt)
    {
        Vector3 jitter = PushJitter();
        bool braced = act == Act.Brace;
        leftHand.Show((int)act, HandPose.Push, HandsLayout.PushHand(true, braced), jitter, dt);
        rightHand.Show((int)act, HandPose.Push, HandsLayout.PushHand(false, braced), jitter, dt);
    }

    void UpdateStake(float dt)
    {
        // 拿著木樁推石：整根往前頂，用力時跟著抖。
        stakeThrust = Mathf.MoveTowards(stakeThrust, player.PushMode != PushMode.None ? 1f : 0f, dt / HandsLayout.BlendSeconds);
        Placement stake = HandsLayout.Stake(player.MovedTonight, stakeThrust);
        Vector3 jitter = PushJitter();
        Place(player.StakeInHands, stake);
        // 木樁掛在鏡頭上；手抖、低頭時跟著雙手一起動。
        player.StakeInHands.localPosition += transform.localPosition + jitter;
        leftHand.Show((int)Act.Stake, HandPose.Hold, HandsLayout.StakeFrontHand(stake), jitter, dt);
        if (player.Wedging)
            ShowWedgeHand(dt);
        else
            rightHand.Show((int)Act.Stake, HandPose.Hold, HandsLayout.StakeRearHand(stake), jitter, dt);
    }

    /// <summary>整組手部：手抖時平滑地晃、低頭時往下垂。</summary>
    void UpdateTremble()
    {
        float t = Time.time * 9f;
        Vector3 shake = Tremble > 0f
            ? new Vector3(Mathf.PerlinNoise(t, 0.1f) - 0.5f, Mathf.PerlinNoise(0.4f, t) - 0.5f, 0f) * 0.02f * Tremble
            : Vector3.zero;
        transform.localPosition = shake + new Vector3(0f, -0.25f * Lower, 0f);
    }
}
