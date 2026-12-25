using System.Collections.Generic;
using System.Linq;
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

        /// <summary>腿根要埋在身體裡，擺動時才不會露出縫；身體也不能拖地。</summary>
        [Test]
        public void Hip_IsInsideBody([Range(0, SheepShapes.Builds - 1)] int variant)
        {
            float bottom = Axis(SheepShapes.Body(variant), 1).Min();
            Assert.Less(bottom, SheepShapes.HipHeight - 0.03f);
            Assert.Greater(bottom, 0.2f);
        }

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
