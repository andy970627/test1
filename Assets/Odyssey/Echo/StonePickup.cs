using Odyssey.Core;
using UnityEngine;

/// <summary>洞裡散落的石子；走近就撿起，每一夜重新出現。</summary>
public class StonePickup : MonoBehaviour
{
    public bool Taken { get; private set; }

    public void Init(Vector3 groundPos)
    {
        // 這個物件的位置維持在離地 0.15 m（撿取距離照它算），只有外形往下放到貼地。
        const float height = 0.15f;
        transform.position = groundPos + new Vector3(0f, height, 0f);
        PropMeshes.PebblePart(transform, OdysseyPalette.Pebble, new Vector3(0f, PropShapes.PebbleSize * 0.4f - height, 0f));
    }

    public void Take()
    {
        Taken = true;
        gameObject.SetActive(false);
    }

    public void Respawn()
    {
        Taken = false;
        gameObject.SetActive(true);
    }
}
