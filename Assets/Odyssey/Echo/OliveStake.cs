using Odyssey.Core;
using UnityEngine;

/// <summary>
/// 刺瞎巨人的那根橄欖木樁（長 2 m）：拿著推巨石比較省力；也能插進縫裡當巨人拔不掉的楔子。
/// 放在地上時是剛體，倒地會響。
/// </summary>
public class OliveStake : MonoBehaviour
{
    Rigidbody body;
    Collider col;

    public bool Carried { get; private set; }
    public bool Planted { get; private set; }

    public void Init()
    {
        PropMeshes.Part(transform, "Shaft", PropMeshes.StakeShaft, OdysseyPalette.OliveWood, Vector3.zero, Vector3.one);
        PropMeshes.Part(transform, "BurntTip", PropMeshes.StakeTip, OdysseyPalette.StakeTip, Vector3.zero, Vector3.one);
        // 碰撞和原本的圓柱一樣（半徑 7 cm、長 2 m），滾動與落地聲不變。
        var capsule = gameObject.AddComponent<CapsuleCollider>();
        capsule.radius = 0.07f;
        capsule.height = PropShapes.StakeLength;
        col = capsule;

        body = gameObject.AddComponent<Rigidbody>();
        body.mass = 4f;
        body.collisionDetectionMode = CollisionDetectionMode.Continuous;
        // 落地＝玩家這邊的木樁聲。不能借乳酪（Cheese）的聲類：乳酪算誘餌，巨人會當成「不是你」、宙斯法則也不算聽見你。
        gameObject.AddComponent<ImpactEmitter>().Init(SoundKind.Drag, SoundRules.Loudness(SoundKind.Drag));
    }

    /// <summary>平放在地上（剛體）；從手上放下時橫在玩家面前。</summary>
    public void PlaceAt(Vector3 groundPos)
    {
        // 方向看鏡頭，不從手上的木樁反推：斜握時稍微低頭，反推的方向就會歪到壓住玩家。
        float yaw = Carried ? transform.parent.eulerAngles.y : transform.eulerAngles.y;
        Detach();
        transform.SetPositionAndRotation(groundPos + Vector3.up * 0.1f, Quaternion.Euler(0f, yaw, 90f));
        body.isKinematic = false;
        body.linearVelocity = Vector3.zero;
        body.angularVelocity = Vector3.zero;
        col.enabled = true;
    }

    /// <summary>拿在手上（雙手斜握）；走路的微晃由 FirstPersonHands 每幀更新。</summary>
    public void AttachTo(Transform hand)
    {
        body.isKinematic = true;
        col.enabled = false;
        transform.SetParent(hand, false);
        FirstPersonHands.Place(transform, HandsLayout.Stake(0f));
        Carried = true;
        Planted = false;
    }

    /// <summary>插在縫裡，斜靠著巨石，尖端朝洞外。</summary>
    public void PlantAt(Vector3 gapPos)
    {
        Detach();
        body.isKinematic = true;
        col.enabled = false;
        transform.SetPositionAndRotation(gapPos + Vector3.up * 0.4f, Quaternion.Euler(20f, 0f, 0f));
        Planted = true;
    }

    void Detach()
    {
        transform.SetParent(null, true);
        Carried = false;
        Planted = false;
    }
}
