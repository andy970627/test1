using Odyssey.Core;
using UnityEngine;

/// <summary>
/// 第一人稱的一隻手（物件改良清單 B 批）：手、前臂、皮護腕。
/// 換動作時，手型的頂點和位置一起在 HandsLayout.BlendSeconds 內過渡；沒事做就收起來。
/// </summary>
public class HandView
{
    static readonly int PoseCount = System.Enum.GetValues(typeof(HandPose)).Length;

    readonly bool left;
    readonly GameObject root;
    readonly Transform hand, forearm;
    readonly Mesh mesh;
    readonly Vector3[][] poses = new Vector3[PoseCount][];
    readonly Vector3[] from, current;

    HandPose pose;
    int action = -1;
    float blend = 1f;
    Placement placeFrom, place;

    public HandView(Transform parent, bool left)
    {
        this.left = left;
        for (int i = 0; i < PoseCount; i++)
        {
            var shape = HandShapes.Hand((HandPose)i);
            poses[i] = PropMeshes.Vertices(left ? shape.Mirrored() : shape);
        }
        current = (Vector3[])poses[0].Clone();
        from = (Vector3[])poses[0].Clone();
        mesh = PropMeshes.Build(left ? "LeftHand" : "RightHand", current);
        mesh.MarkDynamic();

        root = new GameObject(left ? "LeftArm" : "RightArm");
        root.transform.SetParent(parent, false);
        hand = PropMeshes.Part(root.transform, "Hand", mesh, OdysseyPalette.HeroSkin, Vector3.zero, Vector3.one);
        forearm = PropMeshes.Part(root.transform, "Forearm", PropMeshes.Forearm, OdysseyPalette.HeroSkin, Vector3.zero, Vector3.one);
        PropMeshes.Part(forearm, "Bracer", PropMeshes.Bracer, OdysseyPalette.BracerLeather, Vector3.zero, Vector3.one);
        root.SetActive(false);
    }

    /// <summary>手的座標；拿著的東西掛在這裡。</summary>
    public Transform Hand => hand;

    public void Hide()
    {
        root.SetActive(false);
        action = -1;
    }

    /// <summary>
    /// 每幀呼叫：這隻手在做什麼、該在哪裡。
    /// </summary>
    /// <param name="newAction">動作編號；和上一幀不同就開始過渡。</param>
    /// <param name="shake">額外的抖動，不參與過渡。</param>
    public void Show(int newAction, HandPose newPose, Placement target, Vector3 shake, float dt)
    {
        if (action != newAction)
        {
            bool wasHidden = action < 0;
            placeFrom = wasHidden ? HandsLayout.Hidden(target) : place;
            current.CopyTo(from, 0);
            pose = newPose;
            action = newAction;
            blend = 0f;
            root.SetActive(true);
        }

        if (blend < 1f)
        {
            blend = Mathf.Min(1f, blend + dt / HandsLayout.BlendSeconds);
            var to = poses[(int)pose];
            for (int i = 0; i < current.Length; i++)
                current[i] = Vector3.Lerp(from[i], to[i], blend);
            mesh.vertices = current;
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
        }

        place = Placement.Blend(placeFrom, target, blend);
        FirstPersonHands.Place(hand, place);
        FirstPersonHands.Place(forearm, HandsLayout.Forearm(left, place));
        root.transform.localPosition = shake;
    }
}
