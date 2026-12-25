using System;
using System.Collections.Generic;

namespace Odyssey.Core
{
    /// <summary>
    /// 程式產生的低多邊形外形（物件改良清單第 5 節）：一串三角形，每面各自的頂點，呈現平面著色的稜角。
    /// 只算座標、不碰引擎，所以不開 Unity 也測得到；轉成 Unity 網格由 PropMeshes 負責。
    /// 繞序：Cross(b − a, c − a) 朝外（和 BoulderMesh 相同）。
    /// </summary>
    public sealed partial class LowPolyShape
    {
        readonly List<float> xyz = new();

        /// <summary>每 9 個數字是一個三角形（三個頂點的 x、y、z）。</summary>
        public IReadOnlyList<float> Coordinates => xyz;

        public int TriangleCount => xyz.Count / 9;

        void Triangle((float X, float Y, float Z) a, (float X, float Y, float Z) b, (float X, float Y, float Z) c)
        {
            foreach (var p in new[] { a, b, c })
            {
                xyz.Add(p.X);
                xyz.Add(p.Y);
                xyz.Add(p.Z);
            }
        }

        /// <summary>
        /// 不規則岩塊：把二十面體的頂點隨機往內推，放進邊長 1 的方塊（各軸 −0.5～0.5）。
        /// </summary>
        /// <param name="detail">細分次數：0＝20 面、1＝80 面、2＝320 面。</param>
        /// <param name="bumpiness">頂點最多往內推多少（0.2＝20%）。</param>
        /// <param name="squareness">2＝球形；越大越接近方塊（當石板、石柱用）。</param>
        public static LowPolyShape Rock(int seed, int detail = 0, float bumpiness = 0.2f, float squareness = 2f)
        {
            float g = (1f + MathF.Sqrt(5f)) / 2f;
            var points = new List<(float X, float Y, float Z)>
            {
                (-1, g, 0), (1, g, 0), (-1, -g, 0), (1, -g, 0),
                (0, -1, g), (0, 1, g), (0, -1, -g), (0, 1, -g),
                (g, 0, -1), (g, 0, 1), (-g, 0, -1), (-g, 0, 1),
            };
            int[] faces =
            {
                0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11,
                1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
                3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9,
                4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
            };
            for (int d = 0; d < detail; d++)
                faces = Subdivide(points, faces);

            // 相鄰的面共用同一個推過的頂點，岩塊才不會裂開。
            var rng = new Random(seed);
            for (int i = 0; i < points.Count; i++)
            {
                var (x, y, z) = points[i];
                float length = MathF.Pow(MathF.Pow(MathF.Abs(x), squareness) + MathF.Pow(MathF.Abs(y), squareness) + MathF.Pow(MathF.Abs(z), squareness), 1f / squareness);
                float r = 0.5f / length * (1f - bumpiness * (float)rng.NextDouble());
                points[i] = (x * r, y * r, z * r);
            }

            var shape = new LowPolyShape();
            for (int i = 0; i < faces.Length; i += 3)
                shape.Triangle(points[faces[i]], points[faces[i + 1]], points[faces[i + 2]]);
            return shape;
        }

        static int[] Subdivide(List<(float X, float Y, float Z)> points, int[] faces)
        {
            var middles = new Dictionary<(int, int), int>();
            int Middle(int a, int b)
            {
                var key = a < b ? (a, b) : (b, a);
                if (middles.TryGetValue(key, out int found))
                    return found;
                var (p, q) = (points[a], points[b]);
                points.Add((p.X + q.X, p.Y + q.Y, p.Z + q.Z));
                return middles[key] = points.Count - 1;
            }
            // 中點要先推回球面，下一次細分才均勻。
            for (int i = 0; i < points.Count; i++)
                points[i] = Unit(points[i]);
            var result = new List<int>();
            for (int i = 0; i < faces.Length; i += 3)
            {
                int a = faces[i], b = faces[i + 1], c = faces[i + 2];
                int ab = Middle(a, b), bc = Middle(b, c), ca = Middle(c, a);
                result.AddRange(new[] { a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca });
            }
            for (int i = 0; i < points.Count; i++)
                points[i] = Unit(points[i]);
            return result.ToArray();
        }

        static (float X, float Y, float Z) Unit((float X, float Y, float Z) p)
        {
            float length = MathF.Sqrt(p.X * p.X + p.Y * p.Y + p.Z * p.Z);
            return (p.X / length, p.Y / length, p.Z / length);
        }

        /// <summary>分段管子的一圈：圓心與半徑；半徑 0 就收成一個尖。</summary>
        public readonly struct Ring
        {
            public readonly float X, Y, Z, Radius;

            public Ring(float y, float radius, float x = 0f, float z = 0f)
            {
                X = x;
                Y = y;
                Z = z;
                Radius = radius;
            }
        }

        /// <summary>
        /// 沿 +Y 一圈一圈接起來的管子（木樁、箭桿、箭頭、鐘乳石）；rings 由下往上排，兩端自動封口。
        /// </summary>
        /// <param name="jitter">每個頂點的半徑最多往內縮多少，讓管子不是正圓。</param>
        public static LowPolyShape Tube(IReadOnlyList<Ring> rings, int sides, int seed = 0, float jitter = 0f)
        {
            var rng = new Random(seed);
            var points = new (float X, float Y, float Z)[rings.Count, sides];
            for (int r = 0; r < rings.Count; r++)
                for (int s = 0; s < sides; s++)
                {
                    float angle = s * 2f * MathF.PI / sides;
                    float radius = rings[r].Radius * (1f - jitter * (float)rng.NextDouble());
                    points[r, s] = (rings[r].X + MathF.Cos(angle) * radius, rings[r].Y, rings[r].Z + MathF.Sin(angle) * radius);
                }

            var shape = new LowPolyShape();
            for (int r = 0; r + 1 < rings.Count; r++)
                for (int s = 0; s < sides; s++)
                {
                    int n = (s + 1) % sides;
                    if (rings[r].Radius > 0f)
                        shape.Triangle(points[r, s], points[r + 1, s], points[r, n]);
                    if (rings[r + 1].Radius > 0f)
                        shape.Triangle(points[r, n], points[r + 1, s], points[r + 1, n]);
                }
            shape.Cap(rings[0], points, 0, sides, false);
            shape.Cap(rings[rings.Count - 1], points, rings.Count - 1, sides, true);
            return shape;
        }

        void Cap(Ring ring, (float X, float Y, float Z)[,] points, int r, int sides, bool top)
        {
            if (ring.Radius <= 0f)
                return;
            var center = (ring.X, ring.Y, ring.Z);
            for (int s = 0; s < sides; s++)
            {
                var a = points[r, s];
                var b = points[r, (s + 1) % sides];
                if (top)
                    Triangle(center, b, a);
                else
                    Triangle(center, a, b);
            }
        }

        /// <summary>繞著 Y 軸均勻排開的薄片（箭羽）：每片貼著軸心往外伸 width，兩面都看得到。</summary>
        public static LowPolyShape Fins(int count, float bottom, float top, float inner, float width)
        {
            var shape = new LowPolyShape();
            for (int i = 0; i < count; i++)
            {
                float angle = i * 2f * MathF.PI / count;
                float c = MathF.Cos(angle), s = MathF.Sin(angle);
                (float, float, float) At(float radius, float y) => (c * radius, y, s * radius);
                // 前緣斜的平行四邊形，看得出箭往哪邊飛。
                float slant = (top - bottom) * 0.35f;
                var a = At(inner, bottom);
                var b = At(inner + width, bottom);
                var d = At(inner + width, top - slant);
                var e = At(inner, top);
                shape.Triangle(a, b, d);
                shape.Triangle(a, d, e);
                shape.Triangle(a, d, b);
                shape.Triangle(a, e, d);
            }
            return shape;
        }
    }
}
