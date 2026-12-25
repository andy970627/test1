using System;
using System.Collections.Generic;
using System.Numerics;

namespace Odyssey.Core
{
    /// <summary>物件改良 B 批加的做法：沿任意路徑掃出來的扁管（手指、弓身、樹枝），以及合併、鏡射。</summary>
    public sealed partial class LowPolyShape
    {
        /// <summary>路徑上的一站：中心、左右半寬（沿 across 方向）、另一個方向的半厚。</summary>
        public readonly struct Station
        {
            public readonly Vector3 Center;
            public readonly float HalfWidth, HalfDepth;

            public Station(Vector3 center, float halfWidth, float halfDepth)
            {
                Center = center;
                HalfWidth = halfWidth;
                HalfDepth = halfDepth;
            }
        }

        /// <summary>
        /// 沿路徑一站一站接起來、兩端封口的扁管。
        /// </summary>
        /// <param name="across">半寬量的方向；不能和路徑平行。</param>
        public static LowPolyShape Sweep(IReadOnlyList<Station> path, int sides, Vector3 across)
        {
            var points = new (float X, float Y, float Z)[path.Count, sides];
            for (int r = 0; r < path.Count; r++)
            {
                // 轉彎處用前後兩段的平均方向，管子才不會在關節處變細。
                Vector3 before = r > 0 ? Vector3.Normalize(path[r].Center - path[r - 1].Center) : Vector3.Zero;
                Vector3 after = r + 1 < path.Count ? Vector3.Normalize(path[r + 1].Center - path[r].Center) : Vector3.Zero;
                Vector3 along = Vector3.Normalize(before + after);
                Vector3 wide = Vector3.Normalize(across - along * Vector3.Dot(across, along));
                Vector3 deep = Vector3.Cross(wide, along);
                for (int s = 0; s < sides; s++)
                {
                    // 偏半格：4 邊時是面朝前的方柱，不是稜朝前的菱形。
                    float angle = (s + 0.5f) * 2f * MathF.PI / sides;
                    float fit = 1f / MathF.Cos(MathF.PI / sides);
                    Vector3 p = path[r].Center + wide * (MathF.Cos(angle) * path[r].HalfWidth * fit) + deep * (MathF.Sin(angle) * path[r].HalfDepth * fit);
                    points[r, s] = (p.X, p.Y, p.Z);
                }
            }

            var shape = new LowPolyShape();
            for (int r = 0; r + 1 < path.Count; r++)
                for (int s = 0; s < sides; s++)
                {
                    int n = (s + 1) % sides;
                    shape.Triangle(points[r, s], points[r + 1, s], points[r, n]);
                    shape.Triangle(points[r, n], points[r + 1, s], points[r + 1, n]);
                }
            shape.Cap(CapRing(path[0]), points, 0, sides, false);
            shape.Cap(CapRing(path[path.Count - 1]), points, path.Count - 1, sides, true);
            return shape;
        }

        static Ring CapRing(Station s) => new(s.Center.Y, s.HalfWidth, s.Center.X, s.Center.Z);

        /// <summary>把幾個外形併成一個（同一個材質只畫一次）。</summary>
        public static LowPolyShape Merge(params LowPolyShape[] parts)
        {
            var shape = new LowPolyShape();
            foreach (var part in parts)
                shape.xyz.AddRange(part.xyz);
            return shape;
        }

        /// <summary>每個頂點搬到 move 給的新位置；同一點一定搬到同一處，所以不會裂開。</summary>
        public LowPolyShape Warped(Func<Vector3, Vector3> move)
        {
            var shape = new LowPolyShape();
            for (int i = 0; i < xyz.Count; i += 3)
            {
                Vector3 p = move(new Vector3(xyz[i], xyz[i + 1], xyz[i + 2]));
                shape.xyz.Add(p.X);
                shape.xyz.Add(p.Y);
                shape.xyz.Add(p.Z);
            }
            return shape;
        }

        /// <summary>左右鏡射（右手變左手）；繞序一起反過來，面才不會朝內。</summary>
        public LowPolyShape Mirrored()
        {
            var shape = new LowPolyShape();
            for (int i = 0; i < xyz.Count; i += 9)
                foreach (int v in new[] { 0, 6, 3 })
                {
                    shape.xyz.Add(-xyz[i + v]);
                    shape.xyz.Add(xyz[i + v + 1]);
                    shape.xyz.Add(xyz[i + v + 2]);
                }
            return shape;
        }
    }
}
