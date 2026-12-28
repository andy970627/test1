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
            yield return Case("巨人腳掌", GiantShapes.Foot());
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

        /// <summary>吃和禱告時手貼近臉和胸口，但不能插進頭、下顎或身體；兩手也不交叉。</summary>
        [Test]
        public void Hands_DoNotPierceBody([Values(CyclopsState.Eat, CyclopsState.Pray)] CyclopsState state, [Values(0f, 0.125f, 0.25f, 0.375f)] float time)
        {
            var pose = GiantPose.For(state, 1f, time);
            var upper = Upper(pose, GiantShapes.HipHeight);
            var head = Joint(upper, GiantShapes.Neck, HandsLayout.Euler(pose.Nod, 0f, 0f));
            var jaw = Joint(head, GiantShapes.JawHinge, HandsLayout.Euler(System.Math.Max(0f, pose.Jaw), 0f, 0f));
            var hand = Hand(RightForearm(pose, upper));
            Assert.GreaterOrEqual(hand.Min(p => p.X), 0f, "過了中線，會和另一隻手穿在一起");
            AssertOutside(GiantShapes.Head(), head, hand, "頭");
            AssertOutside(GiantShapes.Jaw(), jaw, hand, "下顎");
            AssertOutside(GiantShapes.Torso(), upper, hand, "身體");
        }

        /// <summary>掃手時兩手各掃一邊，不會插進彼此。</summary>
        [Test]
        public void Searching_HandsDoNotCross([Values(0f, 0.3141593f, 0.6f, 0.94f)] float time)
        {
            var pose = GiantPose.For(CyclopsState.Search, 1f, time);
            Assert.GreaterOrEqual(Hand(RightForearm(pose, Upper(pose, GiantShapes.HipHeight))).Min(p => p.X), 0f);
        }

        /// <summary>頭的外形都在箭的命中範圍附近，射到頭不會穿過去。</summary>
        [Test]
        public void HeadHitRange_CoversHead()
        {
            float farthest = Vertices(GiantShapes.Head()).Max(v => Vector3.Distance(v, GiantShapes.HeadHitCenter));
            Assert.Less(farthest, GiantShapes.HeadHitRadius + 0.15f);
        }

        /// <summary>舉石時指尖不能穿出洞頂（中央 7 公尺高）。</summary>
        [Test]
        public void Throwing_StaysUnderCeiling([Values(0f, 0.4f, 0.8f, 1.2f)] float elapsed)
        {
            var pose = GiantPose.For(CyclopsState.Throw, elapsed, 0f);
            Assert.Less(1.4f * Hand(RightForearm(pose, Upper(pose, GiantShapes.HipHeight))).Max(p => p.Y), 6.95f);
        }

        static List<Vector3> Hand(Placement forearm) => Vertices(GiantShapes.Forearm()).Where(v => v.Y < -0.7f).Select(forearm.Point).ToList();

        static void AssertOutside(LowPolyShape shape, Placement at, List<Vector3> points, string name)
        {
            var back = Quaternion.Conjugate(at.Rotation);
            Assert.AreEqual(0, points.Count(p => SheepShapesTests.Inside(shape, Vector3.Transform(p - at.Position, back))), name);
        }

        [Test]
        public void Foot_SoleIsBelowAnkle() =>
            Assert.AreEqual(-GiantShapes.AnkleHeight, Vertices(GiantShapes.Foot()).Min(v => v.Y), 0.01f);

        /// <summary>站直時髖關節的高度要和腿長對得上。</summary>
        [Test]
        public void StandingHip_MatchesLegLength() => Assert.AreEqual(GiantShapes.HipHeight, GiantShapes.HipAboveSole(0f, 0f), 0.001f);

        /// <summary>坐著睡：腳底和屁股貼地，手擱在膝蓋上、沒有插進腿裡。</summary>
        [Test]
        public void Asleep_SitsOnTheGround()
        {
            Assert.AreEqual(GiantShapes.SeatedHipHeight, GiantShapes.HipAboveSole(GiantPose.SeatedThigh, GiantPose.SeatedKnee), 0.02f, "腳");
            var upper = Upper(GiantPose.Asleep, GiantShapes.SeatedHipHeight);
            Assert.That(Vertices(GiantShapes.Torso()).Min(v => upper.Point(v).Y), Is.InRange(-0.15f, 0.1f), "屁股");

            var thigh = new Placement(new(GiantShapes.HipSide, GiantShapes.SeatedHipHeight, 0f), HandsLayout.Euler(-GiantPose.SeatedThigh, 0f, 0f));
            var shin = Joint(thigh, new(0f, -GiantShapes.ThighLength, 0f), HandsLayout.Euler(GiantPose.SeatedKnee, 0f, 0f));
            var forearm = RightForearm(GiantPose.Asleep, upper);
            Assert.Less(Vector3.Distance(forearm.Point(Palm), shin.Position), 0.5f, "手離膝蓋太遠");
            AssertOutside(GiantShapes.Thigh(), thigh, Hand(forearm), "大腿");
            AssertOutside(GiantShapes.Shin(), shin, Hand(forearm), "小腿");
        }

        /// <summary>慢走的同伴一頓一頓地移動，腿仍要擺得開；真的停下才收回。</summary>
        [Test]
        public void LegSwing_KeepsGoingThroughShortPauses()
        {
            const float dt = 1f / 60f;
            var swing = new LegSwing(1.3f, 26f);
            float widest = 0f;
            for (int i = 0; i < 240; i++)
            {
                swing.Tick(i % 8 < 4 ? 1.8f * dt : 0f, dt);
                widest = System.Math.Max(widest, System.Math.Abs(swing.Degrees(0f)));
            }
            Assert.Greater(widest, 23f);
            for (int i = 0; i < 30; i++)
                swing.Tick(0f, dt);
            Assert.AreEqual(0f, swing.Degrees(0.25f), 0.01f);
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
