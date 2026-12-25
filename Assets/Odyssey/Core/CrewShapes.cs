using System;
using System.Numerics;

namespace Odyssey.Core
{
    /// <summary>
    /// 同伴的外形（物件改良清單 D 批）：+Z 朝前、腳底在 y＝0，公尺。
    /// 兩個姿勢：蹲著抱膝、半蹲前進；同一種顏色併成一個網格。
    /// </summary>
    public static class CrewShapes
    {
        /// <summary>半蹲前進時髖關節的高度、左右、前後。</summary>
        public const float HipHeight = 0.55f, HipSide = 0.1f, HipForward = -0.03f;

        // ── 蹲著抱膝 ──────────────────────────────────────────

        static readonly Vector3 SquatHead = new(0f, 0.83f, 0.1f);

        /// <summary>短袍：弓起的背，和蓋住大腿的下襬。</summary>
        public static LowPolyShape SquatTunic()
        {
            var thigh = Limb(8, (0.1f, 0.2f, -0.08f, 0.09f), (0.12f, 0.38f, 0.1f, 0.095f), (0.12f, 0.54f, 0.25f, 0.075f), (0.12f, 0.55f, 0.29f, 0.045f));
            return LowPolyShape.Merge(
                LowPolyShape.Sweep(new LowPolyShape.Station[]
                {
                    new(new(0f, 0.09f, -0.1f), 0.15f, 0.12f), new(new(0f, 0.24f, -0.15f), 0.2f, 0.15f), new(new(0f, 0.46f, -0.15f), 0.19f, 0.13f),
                    new(new(0f, 0.63f, -0.06f), 0.22f, 0.12f), new(new(0f, 0.72f, 0.01f), 0.1f, 0.08f),
                }, 8, Vector3.UnitX),
                thigh, thigh.Mirrored());
        }

        /// <summary>頭、抱住小腿的手臂、小腿與腳。</summary>
        public static LowPolyShape SquatSkin()
        {
            var shin = Limb(6, (0.12f, 0.53f, 0.25f, 0.05f), (0.115f, 0.34f, 0.23f, 0.055f), (0.1f, 0.09f, 0.18f, 0.038f), (0.1f, 0.05f, 0.18f, 0.03f));
            var arm = Limb(6, (0.19f, 0.62f, -0.04f, 0.055f), (0.27f, 0.45f, 0.14f, 0.05f), (0.2f, 0.36f, 0.31f, 0.04f), (0.02f, 0.33f, 0.35f, 0.045f));
            return LowPolyShape.Merge(Head(SquatHead, new(0f, 0.68f, -0.02f)), shin, shin.Mirrored(), Foot(new(0.1f, 0f, 0.18f)), Foot(new(0.1f, 0f, 0.18f)).Mirrored(), arm, arm.Mirrored());
        }

        public static LowPolyShape SquatHair() => Hair(SquatHead);

        public static LowPolyShape SquatBelt() => Belt(new(0f, 0.36f, -0.155f), new(0f, 0.41f, -0.152f), 0.205f, 0.148f);

        // ── 半蹲前進 ──────────────────────────────────────────

        static readonly Vector3 WalkHead = new(0f, 1.1f, 0.24f);

        /// <summary>短袍：上身前傾，下襬蓋到大腿一半。</summary>
        public static LowPolyShape WalkTunic() => LowPolyShape.Sweep(new LowPolyShape.Station[]
        {
            new(new(0f, 0.36f, -0.02f), 0.23f, 0.2f), new(new(0f, 0.58f, -0.05f), 0.18f, 0.14f), new(new(0f, 0.72f, 0f), 0.17f, 0.12f),
            new(new(0f, 0.9f, 0.09f), 0.22f, 0.12f), new(new(0f, 0.99f, 0.15f), 0.1f, 0.08f),
        }, 8, Vector3.UnitX);

        /// <summary>頭，與往前探路的手臂。</summary>
        public static LowPolyShape WalkSkin()
        {
            var arm = Limb(6, (0.18f, 0.9f, 0.08f, 0.055f), (0.27f, 0.7f, 0.12f, 0.05f), (0.22f, 0.66f, 0.34f, 0.038f), (0.2f, 0.67f, 0.44f, 0.045f), (0.19f, 0.66f, 0.5f, 0.025f));
            return LowPolyShape.Merge(Head(WalkHead, new(0f, 0.95f, 0.12f)), arm, arm.Mirrored());
        }

        public static LowPolyShape WalkHair() => Hair(WalkHead);

        public static LowPolyShape WalkBelt() => Belt(new(0f, 0.63f, -0.038f), new(0f, 0.68f, -0.02f), 0.185f, 0.142f);

        /// <summary>一條彎著的腿：原點在髖關節。</summary>
        public static LowPolyShape WalkLeg() => LowPolyShape.Merge(
            Limb(6, (0f, 0.04f, 0f, 0.07f), (0f, -0.08f, 0.06f, 0.08f), (0f, -0.25f, 0.16f, 0.06f), (0f, -0.33f, 0.09f, 0.056f), (0f, -0.46f, -0.01f, 0.038f), (0f, -0.5f, -0.01f, 0.03f)),
            Foot(new(0f, -HipHeight, -0.01f)));

        // ── 共用 ──────────────────────────────────────────────

        /// <summary>頭（臉、鼻子、鬍子一體）與接到 neck 的脖子。</summary>
        static LowPolyShape Head(Vector3 at, Vector3 neck) => LowPolyShape.Merge(
            LowPolyShape.Rock(840, 1, 0.05f).Warped(p => at + new Vector3(p.X * 0.21f, p.Y * 0.27f, p.Z * 0.24f)),
            LowPolyShape.Sweep(new LowPolyShape.Station[]
            {
                new(at + new Vector3(0f, 0.04f, 0.1f), 0.012f, 0.012f), new(at + new Vector3(0f, -0.01f, 0.135f), 0.022f, 0.018f), new(at + new Vector3(0f, -0.03f, 0.1f), 0.018f, 0.014f),
            }, 5, Vector3.UnitX),
            LowPolyShape.Sweep(new LowPolyShape.Station[] { new(neck, 0.055f, 0.055f), new(at + new Vector3(0f, -0.04f, -0.02f), 0.05f, 0.05f) }, 6, Vector3.UnitX));

        /// <summary>頭髮：蓋住頭頂與後腦，前面留出臉。</summary>
        static LowPolyShape Hair(Vector3 at) => LowPolyShape.Rock(841, 1, 0.12f).Warped(p => at + new Vector3(p.X * 0.25f, 0.045f + p.Y * 0.25f, -0.04f + p.Z * 0.24f));

        static LowPolyShape Belt(Vector3 from, Vector3 to, float halfWidth, float halfDepth) =>
            LowPolyShape.Sweep(new LowPolyShape.Station[] { new(from, halfWidth, halfDepth), new(to, halfWidth, halfDepth) }, 8, Vector3.UnitX);

        /// <summary>腳掌：腳跟在 ankle 後面一點，腳底貼地。</summary>
        static LowPolyShape Foot(Vector3 ankle) => LowPolyShape.Sweep(new LowPolyShape.Station[]
        {
            new(ankle + new Vector3(0f, 0.035f, -0.05f), 0.035f, 0.035f), new(ankle + new Vector3(0f, 0.04f, 0.03f), 0.042f, 0.04f), new(ankle + new Vector3(0f, 0.022f, 0.17f), 0.045f, 0.022f),
        }, 4, Vector3.UnitX);

        static LowPolyShape Limb(int sides, params (float X, float Y, float Z, float Radius)[] path) =>
            LowPolyShape.Sweep(Array.ConvertAll(path, s => new LowPolyShape.Station(new(s.X, s.Y, s.Z), s.Radius, s.Radius)), sides, Vector3.UnitX);
    }
}
