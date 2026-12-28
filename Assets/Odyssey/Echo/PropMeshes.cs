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

    // 第一人稱（B 批）
    public static Mesh Forearm => Get("Forearm", HandShapes.Forearm);
    public static Mesh Bracer => Get("Bracer", HandShapes.Bracer);
    public static Mesh BowWood => Get("BowWood", HandShapes.BowWood);
    public static Mesh BowGold => Get("BowGold", HandShapes.BowGold);
    public static Mesh BowString => Get("BowString", () => HandShapes.Strand(0.0016f, 0.0016f));
    public static Mesh SlingFork => Get("SlingFork", HandShapes.SlingFork);
    public static Mesh SlingPouch => Get("SlingPouch", HandShapes.SlingPouch);
    public static Mesh SlingBand => Get("SlingBand", () => HandShapes.Strand(0.0035f, 0.0022f));
    public static Mesh Quiver => Get("Quiver", HandShapes.Quiver);
    public static Mesh QuiverBronze => Get("QuiverBronze", HandShapes.QuiverBronze);
    public static Mesh QuiverStrap => Get("QuiverStrap", HandShapes.QuiverStrap);

    // 羊（C 批）
    public static Mesh SheepBody(int i) => Get("SheepBody" + i % SheepShapes.Builds, () => SheepShapes.Body(i % SheepShapes.Builds));
    public static Mesh SheepHead => Get("SheepHead", SheepShapes.Head);
    public static Mesh SheepForelock => Get("SheepForelock", SheepShapes.Forelock);
    public static Mesh SheepLeg => Get("SheepLeg", SheepShapes.Leg);
    public static Mesh RamHorns => Get("RamHorns", SheepShapes.Horns);

    // 巨人與同伴（D 批）
    public static Mesh GiantTorso => Get("GiantTorso", GiantShapes.Torso);
    public static Mesh GiantHead => Get("GiantHead", GiantShapes.Head);
    public static Mesh GiantJaw => Get("GiantJaw", GiantShapes.Jaw);
    public static Mesh GiantMouth => Get("GiantMouth", GiantShapes.Mouth);
    public static Mesh GiantEyeSocket => Get("GiantEyeSocket", GiantShapes.EyeSocket);
    public static Mesh GiantEyeEmber => Get("GiantEyeEmber", GiantShapes.EyeEmber);
    public static Mesh GiantUpperArm => Get("GiantUpperArm", GiantShapes.UpperArm);
    public static Mesh GiantForearm(bool left) => left
        ? Get("GiantForearmL", () => GiantShapes.Forearm().Mirrored())
        : Get("GiantForearmR", GiantShapes.Forearm);
    public static Mesh GiantThigh => Get("GiantThigh", GiantShapes.Thigh);
    public static Mesh GiantShin => Get("GiantShin", GiantShapes.Shin);
    public static Mesh GiantFoot => Get("GiantFoot", GiantShapes.Foot);
    public static Mesh CrewSquatTunic => Get("CrewSquatTunic", CrewShapes.SquatTunic);
    public static Mesh CrewSquatSkin => Get("CrewSquatSkin", CrewShapes.SquatSkin);
    public static Mesh CrewSquatHair => Get("CrewSquatHair", CrewShapes.SquatHair);
    public static Mesh CrewSquatBelt => Get("CrewSquatBelt", CrewShapes.SquatBelt);
    public static Mesh CrewWalkTunic => Get("CrewWalkTunic", CrewShapes.WalkTunic);
    public static Mesh CrewWalkSkin => Get("CrewWalkSkin", CrewShapes.WalkSkin);
    public static Mesh CrewWalkHair => Get("CrewWalkHair", CrewShapes.WalkHair);
    public static Mesh CrewWalkBelt => Get("CrewWalkBelt", CrewShapes.WalkBelt);
    public static Mesh CrewWalkLeg => Get("CrewWalkLeg", CrewShapes.WalkLeg);

    static Mesh Get(string name, System.Func<LowPolyShape> shape)
    {
        if (cache.TryGetValue(name, out var cached) && cached != null)
            return cached;
        return cache[name] = Build(name, Vertices(shape()));
    }

    /// <summary>外形的頂點，每三個一面。</summary>
    public static Vector3[] Vertices(LowPolyShape shape)
    {
        var source = shape.Coordinates;
        var vertices = new Vector3[source.Count / 3];
        for (int i = 0; i < vertices.Length; i++)
            vertices[i] = new Vector3(source[i * 3], source[i * 3 + 1], source[i * 3 + 2]);
        return vertices;
    }

    /// <summary>新做一份網格（不共用）；會變形的手用這個。</summary>
    public static Mesh Build(string name, Vector3[] vertices)
    {
        var triangles = new int[vertices.Length];
        for (int i = 0; i < triangles.Length; i++)
            triangles[i] = i;
        var mesh = new Mesh { name = name, vertices = vertices, triangles = triangles };
        mesh.RecalculateNormals();
        mesh.RecalculateBounds();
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
