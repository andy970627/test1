using Odyssey.Core;
using UnityEngine;

/// <summary>
/// 巨人的身體（物件改良清單 D 批）：外形在 GiantShapes、每個狀態的姿勢在 GiantPose，這裡只負責組起來和擺姿勢。
/// 判定與規則不看這裡。
/// </summary>
public class CyclopsBody : MonoBehaviour
{
    // 走一步約 2.4 m（3.5 m/s、0.7 秒一步），一個來回是兩步。
    const float StrideMeters = 4.8f;
    const float SwingDegrees = 28f;
    const float KneeLift = 1.6f;
    const float PoseBlendPerSecond = 12f;

    readonly Transform[] thighs = new Transform[2], shins = new Transform[2], feet = new Transform[2], arms = new Transform[2], forearms = new Transform[2];
    readonly LegSwing swing = new(StrideMeters, SwingDegrees);
    Transform upper, head, jaw;
    GiantPose pose;

    /// <summary>頭的中心，會跟著姿勢動。</summary>
    public Vector3 HeadCenter => head.TransformPoint(Vector3.up * 0.5f);

    public void Build()
    {
        var skin = OdysseyPalette.GiantSkin;
        upper = Joint(transform, "Upper", Vector3.up * GiantShapes.HipHeight);
        PropMeshes.Part(upper, "Torso", PropMeshes.GiantTorso, skin, Vector3.zero, Vector3.one);

        head = Joint(upper, "HeadPivot", ToUnity(GiantShapes.Neck));
        // 彎腰時頭會伸到身體的命中範圍外，箭要另外認得出頭。
        var headHit = head.gameObject.AddComponent<SphereCollider>();
        headHit.isTrigger = true;
        headHit.center = ToUnity(GiantShapes.HeadHitCenter);
        headHit.radius = GiantShapes.HeadHitRadius;
        PropMeshes.Part(head, "Head", PropMeshes.GiantHead, skin, Vector3.zero, Vector3.one);
        PropMeshes.Part(head, "Mouth", PropMeshes.GiantMouth, OdysseyPalette.Charred, Vector3.zero, Vector3.one);
        PropMeshes.Part(head, "BlindEyeSocket", PropMeshes.GiantEyeSocket, OdysseyPalette.Charred, Vector3.zero, Vector3.one);
        PropMeshes.Part(head, "BlindEyeEmber", PropMeshes.GiantEyeEmber, OdysseyPalette.Ember, Vector3.zero, Vector3.one);
        jaw = PropMeshes.Part(head, "Jaw", PropMeshes.GiantJaw, skin, ToUnity(GiantShapes.JawHinge), Vector3.one);

        for (int i = 0; i < 2; i++)
        {
            float side = i == 0 ? -1f : 1f;
            Vector3 shoulder = ToUnity(GiantShapes.Shoulder);
            arms[i] = Joint(upper, "Arm", new Vector3(side * shoulder.x, shoulder.y, shoulder.z));
            PropMeshes.Part(arms[i], "UpperArm", PropMeshes.GiantUpperArm, skin, Vector3.zero, Vector3.one);
            forearms[i] = PropMeshes.Part(arms[i], "Forearm", PropMeshes.GiantForearm(left: i == 0), skin, Vector3.down * GiantShapes.UpperArmLength, Vector3.one);

            thighs[i] = Joint(transform, "Leg", new Vector3(side * GiantShapes.HipSide, GiantShapes.HipHeight, 0f));
            PropMeshes.Part(thighs[i], "Thigh", PropMeshes.GiantThigh, skin, Vector3.zero, Vector3.one);
            shins[i] = PropMeshes.Part(thighs[i], "Shin", PropMeshes.GiantShin, skin, Vector3.down * GiantShapes.ThighLength, Vector3.one);
            feet[i] = PropMeshes.Part(shins[i], "Foot", PropMeshes.GiantFoot, skin, Vector3.down * (GiantShapes.ShinLength - GiantShapes.AnkleHeight), Vector3.one);
        }
        Stand();
    }

    /// <summary>立刻站直（每夜開始）。</summary>
    public void Stand()
    {
        swing.Stop();
        pose = GiantPose.For(CyclopsState.Listen, 0f, 0f);
        ApplyPose();
        ApplyLegs();
    }

    /// <summary>立刻坐下睡著（岸邊）。</summary>
    public void Sit()
    {
        pose = GiantPose.Asleep;
        ApplyPose();
        SetHips(GiantShapes.SeatedHipHeight);
        for (int i = 0; i < 2; i++)
            SetLeg(i, GiantPose.SeatedThigh, GiantPose.SeatedKnee);
    }

    /// <param name="moved">這一幀水平移動幾公尺。</param>
    public void Animate(CyclopsState state, float elapsed, float moved, float dt)
    {
        // 換狀態時滑過去，不會瞬間跳成另一個姿勢。
        pose = GiantPose.Blend(pose, GiantPose.For(state, elapsed, Time.time), 1f - Mathf.Exp(-PoseBlendPerSecond * dt));
        swing.Tick(moved, dt);
        ApplyPose();
        ApplyLegs();
    }

    void ApplyPose()
    {
        upper.localRotation = Quaternion.Euler(pose.Lean, 0f, 0f);
        head.localRotation = Quaternion.Euler(pose.Nod, 0f, 0f);
        jaw.localRotation = Quaternion.Euler(Mathf.Max(0f, pose.Jaw), 0f, 0f);
        for (int i = 0; i < 2; i++)
        {
            float side = i == 0 ? 1f : -1f;
            arms[i].localRotation = Quaternion.Euler(-pose.ArmRaise, side * pose.ArmIn, 0f);
            forearms[i].localRotation = Quaternion.Euler(-pose.Elbow, 0f, 0f) * Quaternion.Euler(0f, side * pose.Twist, 0f);
        }
    }

    void ApplyLegs()
    {
        float hips = 0f;
        for (int i = 0; i < 2; i++)
        {
            float phase = i * 0.5f;
            // 往前跨的那條腿才彎膝。
            float forward = swing.Degrees(phase), knee = KneeLift * Mathf.Max(0f, swing.Degrees(phase + 0.25f));
            SetLeg(i, forward, knee);
            // 髖的高度看撐地的那條腿，那隻腳才剛好踩在地上，另一隻離地。
            hips = Mathf.Max(hips, GiantShapes.HipAboveSole(forward, knee));
        }
        SetHips(hips);
    }

    void SetHips(float height)
    {
        upper.localPosition = Vector3.up * height;
        foreach (var t in thighs)
            t.localPosition = new Vector3(t.localPosition.x, height, 0f);
    }

    void SetLeg(int i, float forward, float knee)
    {
        thighs[i].localRotation = Quaternion.Euler(-forward, 0f, 0f);
        shins[i].localRotation = Quaternion.Euler(knee, 0f, 0f);
        feet[i].localRotation = Quaternion.Euler(forward - knee, 0f, 0f);
    }

    static Transform Joint(Transform parent, string name, Vector3 at)
    {
        var joint = new GameObject(name).transform;
        joint.SetParent(parent, false);
        joint.localPosition = at;
        return joint;
    }

    static Vector3 ToUnity(System.Numerics.Vector3 v) => new(v.X, v.Y, v.Z);
}
