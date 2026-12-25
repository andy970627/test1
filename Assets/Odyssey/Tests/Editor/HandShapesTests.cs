using System;
using System.Collections.Generic;
using System.Linq;
using System.Numerics;
using NUnit.Framework;

namespace Odyssey.Core.Tests
{
    /// <summary>物件改良 B 批：手、弓、彈弓、箭筒的外形與第一人稱擺位。</summary>
    public class HandShapesTests
    {
        static readonly HandPose[] Poses = (HandPose[])Enum.GetValues(typeof(HandPose));

        static IEnumerable<TestCaseData> Solids()
        {
            foreach (var pose in Poses)
            {
                yield return new TestCaseData(HandShapes.Hand(pose)).SetName("右手" + pose);
                yield return new TestCaseData(HandShapes.Hand(pose).Mirrored()).SetName("左手" + pose);
            }
            yield return new TestCaseData(HandShapes.Forearm()).SetName("前臂");
            yield return new TestCaseData(HandShapes.Bracer()).SetName("護腕");
            yield return new TestCaseData(HandShapes.BowWood()).SetName("弓身");
            yield return new TestCaseData(HandShapes.BowGold()).SetName("弓飾");
            yield return new TestCaseData(HandShapes.Strand(0.002f, 0.002f)).SetName("弦");
            yield return new TestCaseData(HandShapes.SlingFork()).SetName("彈弓");
            yield return new TestCaseData(HandShapes.SlingPouch()).SetName("皮兜");
            yield return new TestCaseData(HandShapes.Quiver()).SetName("箭筒");
            yield return new TestCaseData(HandShapes.QuiverBronze()).SetName("箭筒青銅");
            yield return new TestCaseData(HandShapes.QuiverStrap()).SetName("箭筒皮帶");
        }

        [TestCaseSource(nameof(Solids))]
        public void Solid_IsClosedAndFacesOutward(LowPolyShape shape) => new PropShapesTests().Solid_IsClosedAndFacesOutward(shape);

        /// <summary>換手型是頂點插值，三角形數量一定要一樣。</summary>
        [Test]
        public void EveryPose_HasSameTriangleCount() =>
            Assert.AreEqual(1, Poses.Select(p => HandShapes.Hand(p).TriangleCount).Distinct().Count());

        [Test]
        public void Euler_MatchesUnityOrder()
        {
            // Unity 的 Quaternion.Euler(90, 90, 0) 把前方轉到正下方、把上方轉到右方。
            var q = HandsLayout.Euler(90f, 90f, 0f);
            Assert.Less((Vector3.Transform(Vector3.UnitZ, q) - new Vector3(0f, -1f, 0f)).Length(), 1e-5f);
            Assert.Less((Vector3.Transform(Vector3.UnitY, q) - new Vector3(1f, 0f, 0f)).Length(), 1e-5f);
        }

        static IEnumerable<(string Name, bool Left, HandPose Pose, Placement Hand)> Hands()
        {
            foreach (float t in new[] { 0f, 0.5f, 1f })
            {
                var bow = HandsLayout.Bow(t);
                yield return ("握弓" + t, true, HandPose.Grip, HandsLayout.BowHand(bow));
                yield return ("勾弦" + t, false, HandPose.Pinch, HandsLayout.StringHand(bow, t));
                yield return ("拉皮兜" + t, false, HandPose.Pinch, HandsLayout.PouchHand(HandsLayout.Sling(), t));
                yield return ("塞石子" + t, false, HandPose.Pinch, HandsLayout.WedgeHand(t));
                var stake = HandsLayout.Stake(t, t);
                yield return ("木樁前手" + t, true, HandPose.Hold, HandsLayout.StakeFrontHand(stake));
                yield return ("木樁後手" + t, false, HandPose.Hold, HandsLayout.StakeRearHand(stake));
            }
            yield return ("握彈弓", true, HandPose.Grip, HandsLayout.SlingHand(HandsLayout.Sling()));
            foreach (bool braced in new[] { false, true })
                foreach (bool left in new[] { false, true })
                    yield return ($"推石{braced}{left}", left, HandPose.Push, HandsLayout.PushHand(left, braced));
        }

        static IEnumerable<Vector3> World(LowPolyShape shape, Placement at)
        {
            var c = shape.Coordinates;
            for (int i = 0; i < c.Count; i += 3)
                yield return at.Point(new Vector3(c[i], c[i + 1], c[i + 2]));
        }

        // 遊戲鏡頭：垂直視角 70 度。
        static readonly float HalfHeight = MathF.Tan(35f * MathF.PI / 180f);

        /// <summary>手臂是斷在上臂的，斷口不能出現在畫面裡（算到 21:9 寬螢幕）。</summary>
        [Test]
        public void ArmEnd_IsAlwaysOffScreen()
        {
            foreach (var (name, left, _, hand) in Hands())
            {
                var arm = HandsLayout.Forearm(left, hand);
                float end = World(HandShapes.Forearm(), arm).Zip(HandShapes.Forearm().Coordinates.Where((_, i) => i % 3 == 1), (p, y) => (p, y))
                    .Where(v => v.y < -HandShapes.ForearmLength + 0.001f)
                    .Max(v => v.p.Z < 0.05f ? -9f : v.p.Y / (v.p.Z * HalfHeight));
                Assert.Less(end, -1f, name + "：看得到手臂斷口");
            }
        }

        /// <summary>手要看得到：至少有一半的頂點在 16:9 畫面裡。</summary>
        [Test]
        public void Hands_AreOnScreen()
        {
            foreach (var (name, left, pose, hand) in Hands())
            {
                var points = World(left ? HandShapes.Hand(pose).Mirrored() : HandShapes.Hand(pose), hand).ToList();
                int seen = points.Count(p => p.Z > 0.05f && MathF.Abs(p.Y) < p.Z * HalfHeight && MathF.Abs(p.X) < p.Z * HalfHeight * 16f / 9f);
                Assert.Greater(seen, points.Count / 2, name);
            }
        }

        /// <summary>瞄準時準星周圍 2 度內不能被手、弓、彈弓擋住。</summary>
        [Test]
        public void Aiming_KeepsCenterClear([Values(0f, 0.3f, 0.6f, 1f)] float draw)
        {
            var bow = HandsLayout.Bow(draw);
            var sling = HandsLayout.Sling();
            var shapes = new (string Name, LowPolyShape Shape, Placement At)[]
            {
                ("弓", HandShapes.BowWood(), bow),
                ("左手", HandShapes.Hand(HandPose.Grip).Mirrored(), HandsLayout.BowHand(bow)),
                ("右手", HandShapes.Hand(HandPose.Pinch), HandsLayout.StringHand(bow, draw)),
                ("彈弓", HandShapes.SlingFork(), sling),
                ("彈弓左手", HandShapes.Hand(HandPose.Grip).Mirrored(), HandsLayout.SlingHand(sling)),
                ("彈弓右手", HandShapes.Hand(HandPose.Pinch), HandsLayout.PouchHand(sling, draw)),
            };
            float clear = MathF.Tan(2f * MathF.PI / 180f);
            foreach (var (name, shape, at) in shapes)
            {
                var p = World(shape, at).Select(v => new Vector2(v.X / v.Z, v.Y / v.Z)).ToList();
                for (int i = 0; i < p.Count; i += 3)
                    Assert.Greater(DistanceToOrigin(p[i], p[i + 1], p[i + 2]), clear, name);
            }
        }

        static float DistanceToOrigin(Vector2 a, Vector2 b, Vector2 c)
        {
            float Cross(Vector2 p, Vector2 q) => p.X * q.Y - p.Y * q.X;
            float ab = Cross(a, b), bc = Cross(b, c), ca = Cross(c, a);
            if ((ab > 0f && bc > 0f && ca > 0f) || (ab < 0f && bc < 0f && ca < 0f))
                return 0f;
            float Edge(Vector2 p, Vector2 q)
            {
                var d = q - p;
                float t = d.LengthSquared() < 1e-12f ? 0f : Math.Clamp(-Vector2.Dot(p, d) / d.LengthSquared(), 0f, 1f);
                return (p + d * t).Length();
            }
            return MathF.Min(Edge(a, b), MathF.Min(Edge(b, c), Edge(c, a)));
        }

        /// <summary>握著的東西真的在手裡：握點離木樁中心線、弓握把都在 1 公分內。</summary>
        [Test]
        public void Grips_SitOnWhatTheyHold()
        {
            var bow = HandsLayout.Bow(1f);
            var held = HandsLayout.BowHand(bow).Point(HandShapes.GripPoint(HandPose.Grip));
            Assert.Less((held - bow.Position).Length(), 0.01f);
            held = HandsLayout.StringHand(bow, 1f).Point(HandShapes.GripPoint(HandPose.Pinch));
            Assert.Less((held - bow.Point(HandsLayout.StringPoint(1f))).Length(), 0.01f);

            var stake = HandsLayout.Stake(0f);
            foreach (var hand in new[] { HandsLayout.StakeFrontHand(stake), HandsLayout.StakeRearHand(stake) })
            {
                var offset = hand.Point(HandShapes.GripPoint(HandPose.Hold)) - stake.Position;
                var axis = stake.Turn(Vector3.UnitY);
                Assert.Less((offset - axis * Vector3.Dot(offset, axis)).Length(), 0.01f);
            }
        }
    }
}
