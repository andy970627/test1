using System;
using System.Collections.Generic;
using System.Linq;
using System.Numerics;
using NUnit.Framework;

namespace Odyssey.Core.Tests
{
    /// <summary>物件改良 C 批：羊的外形。</summary>
    public class SheepShapesTests
    {
        static IEnumerable<TestCaseData> Solids()
        {
            for (int i = 0; i < SheepShapes.Builds; i++)
                yield return new TestCaseData(SheepShapes.Body(i)).SetName("羊身" + i);
            yield return new TestCaseData(SheepShapes.Head()).SetName("羊頭");
            yield return new TestCaseData(SheepShapes.Forelock()).SetName("頭頂的毛");
            yield return new TestCaseData(SheepShapes.Leg()).SetName("羊腿");
            yield return new TestCaseData(SheepShapes.Horns()).SetName("羊角");
        }

        [TestCaseSource(nameof(Solids))]
        public void Solid_IsClosedAndFacesOutward(LowPolyShape shape) => new PropShapesTests().Solid_IsClosedAndFacesOutward(shape);

        static IEnumerable<float> Axis(LowPolyShape s, int axis) => s.Coordinates.Where((_, i) => i % 3 == axis);

        /// <summary>18 隻合計要比原本的基本體（約 78,000 面）少很多。</summary>
        [Test]
        public void Flock_UsesFewTriangles()
        {
            int ewe = SheepShapes.Body(0).TriangleCount + SheepShapes.Head().TriangleCount + SheepShapes.Forelock().TriangleCount
                + 4 * SheepShapes.Leg().TriangleCount;
            Assert.Less(18 * ewe + SheepShapes.Horns().TriangleCount, 20000);
        }

        [Test]
        public void Leg_ReachesTheGround() =>
            Assert.AreEqual(-SheepShapes.HipHeight, Axis(SheepShapes.Leg(), 1).Min(), 0.01f);

        /// <summary>點在封閉外形裡面嗎：各三角形張開的立體角加起來，裡面是 4π、外面是 0。</summary>
        static bool Inside(LowPolyShape shape, Vector3 p)
        {
            var c = shape.Coordinates;
            double sum = 0;
            for (int i = 0; i < c.Count; i += 9)
            {
                var a = new Vector3(c[i], c[i + 1], c[i + 2]) - p;
                var b = new Vector3(c[i + 3], c[i + 4], c[i + 5]) - p;
                var d = new Vector3(c[i + 6], c[i + 7], c[i + 8]) - p;
                float la = a.Length(), lb = b.Length(), ld = d.Length();
                sum += 2 * Math.Atan2(Vector3.Dot(a, Vector3.Cross(b, d)),
                    la * lb * ld + Vector3.Dot(a, b) * ld + Vector3.Dot(b, d) * la + Vector3.Dot(d, a) * lb);
            }
            return Math.Abs(sum) > 2 * Math.PI;
        }

        /// <summary>腿根要埋在身體裡，站著和擺到底都不能露出斷口。</summary>
        [Test]
        public void LegTops_StayInsideBody([Range(0, SheepShapes.Builds - 1)] int variant, [Values(-24f, 0f, 24f)] float swing)
        {
            var body = SheepShapes.Body(variant);
            var top = Vertices(SheepShapes.Leg()).Where(v => v.Y > 0.1f).ToList();
            Assert.IsNotEmpty(top);
            foreach (float x in new[] { -SheepShapes.LegSide, SheepShapes.LegSide })
                foreach (float z in new[] { -SheepShapes.LegForward, SheepShapes.LegForward })
                    foreach (var v in top)
                        Assert.IsTrue(Inside(body, new Vector3(x, SheepShapes.HipHeight, z) + Vector3.Transform(v, HandsLayout.Euler(swing, 0f, 0f))), $"x={x} z={z}");
        }

        /// <summary>抬頭、低頭時脖子的斷口都要藏在身體裡，不能從背上翹出來。</summary>
        [Test]
        public void NeckEnd_StaysInsideBody([Range(0, SheepShapes.Builds - 1)] int variant, [Values(0f, 0.5f, 1f)] float down)
        {
            var body = SheepShapes.Body(variant);
            var (width, height, length) = SheepShapes.Build(variant);
            var neck = Vector3.Lerp(
                new(0f, SheepShapes.NeckHeight * height, SheepShapes.NeckForward * length),
                new(0f, SheepShapes.GrazeNeckHeight, SheepShapes.GrazeNeckForward * length), down);
            var end = Vertices(SheepShapes.Head()).Where(v => v.Z < -0.09f).ToList();
            Assert.IsNotEmpty(end);
            foreach (var v in end)
            {
                // 頭不跟著體型縮放，換回身體的座標再比。
                var p = neck + Vector3.Transform(v, HandsLayout.Euler(SheepShapes.HeadDownDegrees * down, 0f, 0f));
                Assert.IsTrue(Inside(body, new Vector3(p.X / width, p.Y / height, p.Z / length)));
            }
        }

        /// <summary>低頭到底時嘴要碰到地，但不能陷進去。</summary>
        [Test]
        public void Grazing_MouthTouchesTheGround()
        {
            float mouth = Vertices(SheepShapes.Head()).Min(v => Vector3.Transform(v, HandsLayout.Euler(SheepShapes.HeadDownDegrees, 0f, 0f)).Y);
            Assert.AreEqual(0f, SheepShapes.GrazeNeckHeight + mouth, 0.015f);
        }

        static IEnumerable<Vector3> Vertices(LowPolyShape s) =>
            Enumerable.Range(0, s.Coordinates.Count / 3).Select(i => new Vector3(s.Coordinates[i * 3], s.Coordinates[i * 3 + 1], s.Coordinates[i * 3 + 2]));

        /// <summary>箭的命中範圍沒改，所以大小要和原本的羊差不多（身體長 1.35、寬 0.95 公尺）。</summary>
        [Test]
        public void Body_KeepsOldSize([Range(0, SheepShapes.Builds - 1)] int variant)
        {
            var body = SheepShapes.Body(variant);
            var (width, _, length) = SheepShapes.Build(variant);
            Assert.That((Axis(body, 0).Max() - Axis(body, 0).Min()) * width, Is.InRange(0.6f, 1f));
            Assert.That((Axis(body, 2).Max() - Axis(body, 2).Min()) * length, Is.InRange(1.15f, 1.5f));
        }
    }
}
