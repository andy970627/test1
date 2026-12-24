using System.Collections.Generic;
using Odyssey.Core;
using UnityEngine;

/// <summary>
/// 把 PropShapes 的外形轉成 Unity 網格（同一種只做一份，全場共用），並組成場上的零件。
/// 都沒有碰撞體；要碰撞的物件自己加。
/// </summary>
public static class PropMeshes
{
    const int Variants = 4;

    static readonly Dictionary<string, Mesh> cache = new();

    public static Mesh Pebble => Get("Pebble", PropShapes.Pebble);
    public static Mesh ThrownRock => Get("ThrownRock", PropShapes.ThrownRock);
    public static Mesh StakeShaft => Get("StakeShaft", PropShapes.StakeShaft);
    public static Mesh StakeTip => Get("StakeTip", PropShapes.StakeTip);

    public static Mesh TunnelRock(int i) => Get("TunnelRock" + i % Variants, () => PropShapes.TunnelRock(i % Variants));
    public static Mesh Stalactite(int i) => Get("Stalactite" + i % Variants, () => PropShapes.Stalactite(i % Variants));
    public static Mesh Stalagmite(int i) => Get("Stalagmite" + i % Variants, () => PropShapes.Stalagmite(i % Variants));

    static Mesh Get(string name, System.Func<LowPolyShape> shape)
    {
        if (cache.TryGetValue(name, out var cached) && cached != null)
            return cached;
        var source = shape().Coordinates;
        var vertices = new Vector3[source.Count / 3];
        var triangles = new int[vertices.Length];
        for (int i = 0; i < vertices.Length; i++)
        {
            vertices[i] = new Vector3(source[i * 3], source[i * 3 + 1], source[i * 3 + 2]);
            triangles[i] = i;
        }
        var mesh = new Mesh { name = name, vertices = vertices, triangles = triangles };
        mesh.RecalculateNormals();
        mesh.RecalculateBounds();
        cache[name] = mesh;
        return mesh;
    }

    /// <summary>在 parent 底下放一個零件。</summary>
    public static Transform Part(Transform parent, string name, Mesh mesh, Color color, Vector3 localPos, Vector3 localScale)
    {
        var go = new GameObject(name);
        go.transform.SetParent(parent, false);
        go.transform.localPosition = localPos;
        go.transform.localScale = localScale;
        go.AddComponent<MeshFilter>().sharedMesh = mesh;
        go.AddComponent<MeshRenderer>().sharedMaterial = EchoMaterials.Create(color);
        return go.transform;
    }

    /// <summary>一顆石子，中心在 localPos。</summary>
    public static Transform PebblePart(Transform parent, Color color, Vector3 localPos, float size = PropShapes.PebbleSize) =>
        Part(parent, "Pebble", Pebble, color, localPos, Vector3.one * size);

    /// <summary>一支箭（桿、箭頭、三片羽）：尖端在 tip，朝 parent 的 +Z。</summary>
    public static void ArrowParts(Transform parent, float length, Vector3 tip, Color wood)
    {
        var root = new GameObject("ArrowMesh").transform;
        root.SetParent(parent, false);
        root.localPosition = tip;
        root.localRotation = Quaternion.Euler(90f, 0f, 0f);
        Part(root, "Shaft", Get("ArrowShaft" + length, () => PropShapes.ArrowShaft(length)), wood, Vector3.zero, Vector3.one);
        Part(root, "Head", Get("ArrowHead", PropShapes.ArrowHead), OdysseyPalette.Bronze, Vector3.zero, Vector3.one);
        Part(root, "Feathers", Get("ArrowFeathers" + length, () => PropShapes.ArrowFeathers(length)), OdysseyPalette.Feather, Vector3.zero, Vector3.one);
    }
}
