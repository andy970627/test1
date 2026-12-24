using System;
using UnityEngine;

/// <summary>巨人朝聲音扔來的岩石：沿拋物線飛 1 秒，落地時回呼（發聲與判定由呼叫端負責）。</summary>
public class ThrownRock : MonoBehaviour
{
    const float ArcHeight = 3f;
    const float ShardSeconds = 6f;

    Vector3 from;
    Vector3 to;
    float seconds;
    float elapsed;
    Action<Vector3> landed;

    public Vector3 Target => to;

    public void Launch(Vector3 from, Vector3 to, float seconds, Action<Vector3> landed)
    {
        this.from = from;
        this.to = to;
        this.seconds = Mathf.Max(0.01f, seconds);
        this.landed = landed;

        PropMeshes.Part(transform, "Rock", PropMeshes.ThrownRock, OdysseyPalette.ThrownRock, Vector3.zero, new Vector3(0.75f, 0.6f, 0.65f));
        transform.position = from;
    }

    void Update()
    {
        elapsed += Time.deltaTime;
        float t = Mathf.Clamp01(elapsed / seconds);
        transform.position = Vector3.Lerp(from, to, t) + Vector3.up * (4f * ArcHeight * t * (1f - t));
        transform.Rotate(220f * Time.deltaTime, 90f * Time.deltaTime, 0f);
        if (t < 1f)
            return;
        landed?.Invoke(to);
        Shatter();
        Destroy(gameObject);
    }

    /// <summary>落地裂成三塊，留在地上幾秒（只是外觀：沒有碰撞、不出聲、撿不起來）。</summary>
    void Shatter()
    {
        var shards = new GameObject("RockShards");
        shards.transform.position = to;
        for (int i = 0; i < 3; i++)
        {
            float angle = i * 120f + transform.eulerAngles.y;
            Vector3 p = to + Quaternion.Euler(0f, angle, 0f) * Vector3.forward * 0.35f;
            p.y = CaveBuilder.GroundHeight(p) + 0.08f;
            float size = 0.42f - i * 0.07f;
            var shard = PropMeshes.Part(shards.transform, "Shard", PropMeshes.ThrownRock, OdysseyPalette.ThrownRock, p - to, new Vector3(size, size * 0.7f, size * 0.85f));
            shard.localRotation = Quaternion.Euler(i * 70f, angle, i * 40f);
        }
        Destroy(shards, ShardSeconds);
    }
}
