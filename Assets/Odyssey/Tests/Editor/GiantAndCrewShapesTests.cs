using System.Collections.Generic;
using System.Linq;
using System.Numerics;
using NUnit.Framework;

namespace Odyssey.Core.Tests
{
    /// <summary>物件改良 D 批：巨人與同伴的外形、巨人每個狀態的姿勢。</summary>
    public class GiantAndCrewShapesTests
    {
        static IEnumerable<TestCaseData> Solids()
        {
            TestCaseData Case(string name, LowPolyShape shape) => new TestCaseData(shape).SetName(name);
            yield return Case("巨人軀幹", GiantShapes.Torso());
            yield return Case("巨人頭", GiantShapes.Head());
            yield return Case("巨人下顎", GiantShapes.Jaw());
            yield return Case("巨人嘴", GiantShapes.Mouth());
            yield return Case("巨人眼窩", GiantShapes.EyeSocket());
            yield return Case("巨人餘燼", GiantShapes.EyeEmber());
            yield return Case("巨人上臂", GiantShapes.UpperArm());
            yield return Case("巨人前臂", GiantShapes.Forearm());
            yield return Case("巨人大腿", GiantShapes.Thigh());
            yield return Case("巨人小腿", GiantShapes.Shin());
            yield return Case("同伴蹲袍", CrewShapes.SquatTunic());
            yield return Case("同伴蹲身", CrewShapes.SquatSkin());
            yield return Case("同伴蹲髮", CrewShapes.SquatHair());
            yield return Case("同伴蹲帶", CrewShapes.SquatBelt());
            yield return Case("同伴走袍", CrewShapes.WalkTunic());
            yield return Case("同伴走身", CrewShapes.WalkSkin());
            yield return Case("同伴走髮", CrewShapes.WalkHair());
            yield return Case("同伴走帶", CrewShapes.WalkBelt());
            yield return Case("同伴走腿", CrewShapes.WalkLeg());
        }

        [TestCaseSource(nameof(Solids))]
        public void Solid_IsClosedAndFacesOutward(LowPolyShape shape) => new PropShapesTests().Solid_IsClosedAndFacesOutward(shape);

        static IEnumerable<Vector3> Vertices(LowPolyShape s) =>
            Enumerable.Range(0, s.Coordinates.Count / 3).Select(i => new Vector3(s.Coordinates[i * 3], s.Coordinates[i * 3 + 1], s.Coordinates[i * 3 + 2]));

        // ── 巨人 ──────────────────────────────────────────────

        // 和 CyclopsBody 相同的組法。
        static Placement Joint(Placement parent, Vector3 at, Quaternion turn) => new(parent.Point(at), parent.Rotation * turn);

        static Placement Upper(GiantPose p, float hips) => new(new Vector3(0f, hips, 0f), HandsLayout.Euler(p.Lean, 0f, 0f));

        static Placement RightForearm(GiantPose p, Placement upper)
        {
            var arm = Joint(upper, GiantShapes.Shoulder, HandsLayout.Euler(-p.ArmRaise, -p.ArmIn, 0f));
            return Joint(arm, new(0f, -GiantShapes.UpperArmLength, 0f), HandsLayout.Euler(-p.Elbow, 0f, 0f) * HandsLayout.Euler(0f, -p.Twist, 0f));
        }

        static readonly Vector3 Palm = new(0f, -1.1f, 0f);

        /// <summary>每個狀態的手都在身體前面，不會伸到背後。</summary>
        [Test]
        public void Hands_StayInFront([Values] CyclopsState state, [Values(0f, 0.3f, 0.6f, 0.94f)] float time)
        {
            var pose = GiantPose.For(state, 1f, time);
            Assert.Greater(RightForearm(pose, Upper(pose, GiantShapes.HipHeight)).Point(Palm).Z, -0.1f);
        }

        [Test]
        public void Eating_BringsHandsToMouth()
        {
            var pose = GiantPose.For(CyclopsState.Eat, 1f, 0f);
            var upper = Upper(pose, GiantShapes.HipHeight);
            var mouth = Joint(upper, GiantShapes.Neck, HandsLayout.Euler(pose.Nod, 0f, 0f)).Point(new(0f, 0.16f, 0.45f));
            Assert.Less(Vector3.Distance(RightForearm(pose, upper).Point(Palm), mouth), 0.45f);
        }

        /// <summary>掃手時手在人的高度（放大 1.4 倍後約 0.8～2.2 公尺）。</summary>
        [Test]
        public void Searching_SweepsAtHumanHeight([Values(0f, 0.3f, 0.6f, 0.94f)] float time)
        {
            var pose = GiantPose.For(CyclopsState.Search, 1f, time);
            Assert.That(1.4f * RightForearm(pose, Upper(pose, GiantShapes.HipHeight)).Point(Palm).Y, Is.InRange(0.8f, 2.2f));
        }

        [Test]
        public void Shin_ReachesTheGround() =>
            Assert.AreEqual(-GiantShapes.ShinLength, Vertices(GiantShapes.Shin()).Min(v => v.Y), 0.02f);

        /// <summary>坐著睡：腳跟碰到地、屁股貼地，手也沒有插進地裡。</summary>
        [Test]
        public void Asleep_SitsOnTheGround()
        {
            var hip = new Placement(new(GiantShapes.HipSide, GiantShapes.SeatedHipHeight, 0f), HandsLayout.Euler(-GiantPose.SeatedThigh, 0f, 0f));
            var knee = Joint(hip, new(0f, -GiantShapes.ThighLength, 0f), HandsLayout.Euler(GiantPose.SeatedKnee, 0f, 0f));
            Assert.That(Vertices(GiantShapes.Shin()).Min(v => knee.Point(v).Y), Is.InRange(-0.12f, 0.08f), "腳");
            var upper = Upper(GiantPose.Asleep, GiantShapes.SeatedHipHeight);
            Assert.That(Vertices(GiantShapes.Torso()).Min(v => upper.Point(v).Y), Is.InRange(-0.15f, 0.1f), "屁股");
            var forearm = RightForearm(GiantPose.Asleep, upper);
            Assert.Greater(Vertices(GiantShapes.Forearm()).Min(v => forearm.Point(v).Y), 0f, "手");
        }

        // ── 同伴 ──────────────────────────────────────────────

        [Test]
        public void Crew_StandsOnTheGround()
        {
            Assert.AreEqual(0f, Vertices(CrewShapes.SquatSkin()).Min(v => v.Y), 0.02f);
            Assert.AreEqual(-CrewShapes.HipHeight, Vertices(CrewShapes.WalkLeg()).Min(v => v.Y), 0.02f);
        }

        /// <summary>箭的命中範圍是 1.2 公尺高，外形要差不多一樣高。</summary>
        [Test]
        public void Crew_FitsHitBox()
        {
            Assert.That(Vertices(CrewShapes.SquatHair()).Max(v => v.Y), Is.InRange(0.9f, 1.3f));
            Assert.That(Vertices(CrewShapes.WalkHair()).Max(v => v.Y), Is.InRange(1f, 1.35f));
        }

        /// <summary>原本 12 個同伴約 49,000 面。</summary>
        [Test]
        public void Crew_UsesFewTriangles()
        {
            int squat = CrewShapes.SquatTunic().TriangleCount + CrewShapes.SquatSkin().TriangleCount + CrewShapes.SquatHair().TriangleCount + CrewShapes.SquatBelt().TriangleCount;
            int walk = CrewShapes.WalkTunic().TriangleCount + CrewShapes.WalkSkin().TriangleCount + CrewShapes.WalkHair().TriangleCount + CrewShapes.WalkBelt().TriangleCount
                + 2 * CrewShapes.WalkLeg().TriangleCount;
            Assert.Less(12 * System.Math.Max(squat, walk), 12000);
        }
    }
}
