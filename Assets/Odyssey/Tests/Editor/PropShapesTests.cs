using System;
using System.Collections.Generic;
using System.Linq;
using NUnit.Framework;

namespace Odyssey.Core.Tests
{
    /// <summary>物件改良 A 批的外形：封閉、面朝外、大小對、面數比原本的基本體少。</summary>
    public class PropShapesTests
    {
        static IEnumerable<TestCaseData> Solids()
        {
            yield return new TestCaseData(PropShapes.Pebble()).SetName("石子");
            yield return new TestCaseData(PropShapes.ThrownRock()).SetName("巨人丟的岩石");
            yield return new TestCaseData(PropShapes.ArrowShaft(0.7f)).SetName("箭桿");
            yield return new TestCaseData(PropShapes.ArrowHead()).SetName("箭頭");
            yield return new TestCaseData(PropShapes.StakeShaft()).SetName("木樁桿身");
            yield return new TestCaseData(PropShapes.StakeTip()).SetName("木樁尖端");
            for (int i = 0; i < 4; i++)
            {
                yield return new TestCaseData(PropShapes.TunnelRock(i)).SetName("隧道岩" + i);
                yield return new TestCaseData(PropShapes.Stalactite(i)).SetName("鐘乳石" + i);
                yield return new TestCaseData(PropShapes.Stalagmite(i)).SetName("石筍" + i);
            }
        }

        static (float X, float Y, float Z) Vertex(LowPolyShape s, int i) =>
            (s.Coordinates[i * 3], s.Coordinates[i * 3 + 1], s.Coordinates[i * 3 + 2]);

        /// <summary>每條邊剛好被方向相反的兩個面共用＝沒有破洞、繞序一致；帶號體積為正＝面朝外。</summary>
        [TestCaseSource(nameof(Solids))]
        public void Solid_IsClosedAndFacesOutward(LowPolyShape shape)
        {
            var edges = new Dictionary<((float, float, float), (float, float, float)), int>();
            float volume = 0f;
            for (int t = 0; t < shape.TriangleCount; t++)
            {
                var v = new[] { Vertex(shape, t * 3), Vertex(shape, t * 3 + 1), Vertex(shape, t * 3 + 2) };
                for (int k = 0; k < 3; k++)
                {
                    var edge = (v[k], v[(k + 1) % 3]);
                    edges[edge] = edges.TryGetValue(edge, out int n) ? n + 1 : 1;
                }
                volume += v[0].X * (v[1].Y * v[2].Z - v[1].Z * v[2].Y)
                        + v[0].Y * (v[1].Z * v[2].X - v[1].X * v[2].Z)
                        + v[0].Z * (v[1].X * v[2].Y - v[1].Y * v[2].X);
            }
            foreach (var ((a, b), n) in edges)
            {
                Assert.AreEqual(1, n, "同方向的邊重複");
                Assert.IsTrue(edges.ContainsKey((b, a)), "有破洞");
            }
            Assert.Greater(volume, 0f, "面朝內");
        }

        static (float Min, float Max) Range(LowPolyShape s, int axis)
        {
            var values = Enumerable.Range(0, s.Coordinates.Count / 3).Select(i => s.Coordinates[i * 3 + axis]).ToList();
            return (values.Min(), values.Max());
        }

        [Test]
        public void Rocks_FitInUnitCube([Values(0, 1, 2)] int detail, [Values(2f, 5f)] float squareness)
        {
            var rock = LowPolyShape.Rock(3, detail, 0.2f, squareness);
            Assert.AreEqual(20 * (int)Math.Pow(4, detail), rock.TriangleCount);
            for (int axis = 0; axis < 3; axis++)
            {
                var (min, max) = Range(rock, axis);
                Assert.GreaterOrEqual(min, -0.5001f);
                Assert.LessOrEqual(max, 0.5001f);
                Assert.Greater(max - min, 0.7f);
            }
        }

        [Test]
        public void SameSeed_SameRock_DifferentSeed_DifferentRock()
        {
            CollectionAssert.AreEqual(LowPolyShape.Rock(3).Coordinates, LowPolyShape.Rock(3).Coordinates);
            CollectionAssert.AreNotEqual(LowPolyShape.Rock(3).Coordinates, LowPolyShape.Rock(4).Coordinates);
        }

        [Test]
        public void Stake_IsTwoMetres_AndTipMeetsShaft()
        {
            var shaft = Range(PropShapes.StakeShaft(), 1);
            var tip = Range(PropShapes.StakeTip(), 1);
            Assert.AreEqual(-PropShapes.StakeLength / 2f, shaft.Min, 1e-4f);
            Assert.AreEqual(PropShapes.StakeLength / 2f, tip.Max, 1e-4f);
            Assert.AreEqual(shaft.Max, tip.Min, 1e-4f);
        }

        [Test]
        public void Arrow_PointsAtOrigin_AndIsAsLongAsAsked()
        {
            Assert.AreEqual(0f, Range(PropShapes.ArrowHead(), 1).Max, 1e-4f);
            Assert.AreEqual(-0.7f, Range(PropShapes.ArrowShaft(0.7f), 1).Min, 1e-4f);
            var feathers = Range(PropShapes.ArrowFeathers(0.7f), 1);
            Assert.Greater(feathers.Min, -0.7f);
            Assert.Less(feathers.Max, -0.5f);
        }

        /// <summary>Unity 的球一顆 768 面；石子換成 20 面，隧道岩最多 320 面。</summary>
        [Test]
        public void Shapes_AreCheaperThanASphere()
        {
            foreach (var data in Solids())
                Assert.Less(((LowPolyShape)data.Arguments[0]).TriangleCount, 768, data.TestName);
            Assert.AreEqual(20, PropShapes.Pebble().TriangleCount);
        }
    }
}
