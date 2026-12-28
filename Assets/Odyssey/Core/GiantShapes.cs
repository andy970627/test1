using System;
using System.Collections.Generic;
using System.Numerics;

namespace Odyssey.Core
{
    /// <summary>
    /// 巨人的外形（物件改良清單 D 批）：+Z 朝前、+Y 朝上，站著時腳底在 y＝0，放大 1.4 倍前的公尺。
    /// 每一節的原點都在它的關節上，姿勢由 GiantPose 決定。
    /// </summary>
    public static class GiantShapes
    {
        /// <summary>髖關節高度、左右；大腿與小腿的長度。</summary>
        public const float HipHeight = 1.65f, HipSide = 0.45f, ThighLength = 0.82f, ShinLength = HipHeight - ThighLength;

        /// <summary>坐著睡時髖關節的高度。</summary>
        public const float SeatedHipHeight = 0.44f;

        /// <summary>箭射中頭的範圍（頭的座標，原點在頸部轉軸）。</summary>
        public static readonly Vector3 HeadHitCenter = new(0f, 0.45f, 0.1f);
        public const float HeadHitRadius = 0.6f;

        /// <summary>踝關節離地多高；腳掌繞著它轉，走路時才能保持水平。</summary>
        public const float AnkleHeight = 0.1f;

        /// <summary>肩關節、頸關節（上半身的座標，原點在兩髖中間）。</summary>
        public static readonly Vector3 Shoulder = new(0.96f, 1.36f, -0.04f);
        public static readonly Vector3 Neck = new(0f, 1.62f, 0.12f);

        /// <summary>下顎的關節（頭的座標）。</summary>
        public static readonly Vector3 JawHinge = new(0f, 0.23f, 0.08f);

        public const float UpperArmLength = 1f;

        /// <summary>軀幹：骨盆到粗脖子，背後隆起一塊駝背。</summary>
        public static LowPolyShape Torso() => LowPolyShape.Merge(
            LowPolyShape.Sweep(new LowPolyShape.Station[]
            {
                new(new(0f, -0.28f, 0f), 0.5f, 0.32f), new(new(0f, -0.05f, 0f), 0.7f, 0.42f), new(new(0f, 0.35f, 0.08f), 0.66f, 0.5f),
                new(new(0f, 0.85f, 0.04f), 0.8f, 0.54f), new(new(0f, 1.3f, -0.05f), 1f, 0.5f), new(new(0f, 1.52f, -0.08f), 0.86f, 0.42f),
                new(new(0f, 1.7f, 0f), 0.42f, 0.34f), new(new(0f, 1.95f, 0.1f), 0.3f, 0.28f),
            }, 10, Vector3.UnitX),
            Lump(810, 2, new(0f, 1.4f, -0.36f), new(0.74f, 0.44f, 0.4f), 0.14f));

        /// <summary>頭（原點在頸關節）：頭骨、眉骨、鼻子、耳朵；下顎另外一塊才張得開。</summary>
        public static LowPolyShape Head()
        {
            var ear = Lump(821, 0, new(0.47f, 0.42f, 0f), new(0.09f, 0.17f, 0.12f), 0.1f);
            return LowPolyShape.Merge(
                Lump(820, 2, new(0f, 0.52f, 0.04f), new(0.48f, 0.42f, 0.48f), 0.07f),
                // 眉骨壓在獨眼上方，回聲從旁邊來時眼窩才有陰影。
                Lump(822, 1, new(0f, 0.7f, 0.4f), new(0.33f, 0.075f, 0.12f), 0.1f),
                LowPolyShape.Sweep(new LowPolyShape.Station[]
                {
                    new(new(0f, 0.42f, 0.44f), 0.05f, 0.05f), new(new(0f, 0.32f, 0.55f), 0.1f, 0.08f), new(new(0f, 0.24f, 0.52f), 0.12f, 0.07f),
                    new(new(0f, 0.2f, 0.42f), 0.08f, 0.05f),
                }, 6, Vector3.UnitX),
                ear, ear.Mirrored());
        }

        /// <summary>下顎（原點在顎關節）：往前的扁方，前端翹起是下巴。</summary>
        public static LowPolyShape Jaw() => LowPolyShape.Sweep(new LowPolyShape.Station[]
        {
            new(new(0f, -0.06f, -0.06f), 0.26f, 0.09f), new(new(0f, -0.11f, 0.12f), 0.32f, 0.11f),
            new(new(0f, -0.13f, 0.3f), 0.28f, 0.11f), new(new(0f, -0.12f, 0.42f), 0.17f, 0.1f),
        }, 8, Vector3.UnitX);

        /// <summary>嘴裡的黑洞（頭的座標）：嘴閉著時被下顎遮住。</summary>
        public static LowPolyShape Mouth() => Lump(830, 1, new(0f, 0.16f, 0.28f), new(0.23f, 0.08f, 0.17f), 0f);

        /// <summary>被木樁燒焦的眼窩，與裡面的餘燼（頭的座標）。</summary>
        public static LowPolyShape EyeSocket() => Lump(831, 1, new(0f, 0.55f, 0.49f), new(0.21f, 0.14f, 0.07f), 0.18f);
        public static LowPolyShape EyeEmber() => Lump(832, 0, new(0f, 0.55f, 0.55f), new(0.085f, 0.055f, 0.045f), 0.15f);

        /// <summary>上臂（原點在肩）。</summary>
        public static LowPolyShape UpperArm() => LowPolyShape.Sweep(new LowPolyShape.Station[]
        {
            new(new(0f, 0.26f, 0f), 0.08f, 0.09f), new(new(0f, 0.18f, 0f), 0.22f, 0.24f), new(new(0f, 0f, 0f), 0.29f, 0.3f), new(new(0f, -0.25f, 0f), 0.25f, 0.26f),
            new(new(0f, -0.65f, 0f), 0.19f, 0.2f), new(new(0f, -UpperArmLength, 0f), 0.18f, 0.18f), new(new(0f, -UpperArmLength - 0.1f, 0f), 0.11f, 0.11f),
        }, 8, Vector3.UnitX);

        /// <summary>右前臂加手（原點在手肘）：手掌與五根粗指，指頭往前彎；左手用鏡射。</summary>
        public static LowPolyShape Forearm()
        {
            var parts = new List<LowPolyShape>
            {
                LowPolyShape.Sweep(new LowPolyShape.Station[]
                {
                    new(new(0f, 0.1f, 0f), 0.1f, 0.1f), new(new(0f, -0.04f, 0f), 0.19f, 0.19f), new(new(0f, -0.32f, 0f), 0.22f, 0.22f),
                    new(new(0f, -0.78f, 0f), 0.13f, 0.12f), new(new(0f, -0.96f, 0f), 0.22f, 0.1f), new(new(0f, -1.16f, 0.02f), 0.23f, 0.09f),
                }, 8, Vector3.UnitX),
            };
            for (int i = 0; i < 4; i++)
            {
                float x = -0.165f + 0.11f * i;
                float length = i == 0 || i == 3 ? 0.24f : 0.3f;
                parts.Add(Finger(new(x, -1.12f, 0.02f), new(x * 1.35f, -1.14f - length, 0.09f), 0.05f));
            }
            // 拇指在內側（右手的內側是 −X）。
            parts.Add(Finger(new(-0.17f, -0.98f, 0.03f), new(-0.36f, -1.18f, 0.13f), 0.056f));
            return LowPolyShape.Merge(parts.ToArray());
        }

        static LowPolyShape Finger(Vector3 from, Vector3 to, float radius) => LowPolyShape.Sweep(new LowPolyShape.Station[]
        {
            new(from, radius, radius), new(Vector3.Lerp(from, to, 0.55f), radius * 1.05f, radius * 1.05f), new(to, radius * 0.7f, radius * 0.7f),
        }, 5, Vector3.UnitZ);

        /// <summary>大腿（原點在髖）。</summary>
        public static LowPolyShape Thigh() => LowPolyShape.Sweep(new LowPolyShape.Station[]
        {
            new(new(0f, 0.18f, 0f), 0.2f, 0.22f), new(new(0f, 0f, 0f), 0.33f, 0.35f), new(new(0f, -0.35f, 0.02f), 0.3f, 0.32f),
            new(new(0f, -ThighLength, 0.02f), 0.22f, 0.23f), new(new(0f, -ThighLength - 0.12f, 0.02f), 0.14f, 0.15f),
        }, 8, Vector3.UnitX);

        /// <summary>小腿（原點在膝）。</summary>
        public static LowPolyShape Shin() => LowPolyShape.Sweep(new LowPolyShape.Station[]
        {
            new(new(0f, 0.12f, 0f), 0.13f, 0.14f), new(new(0f, -0.02f, 0.02f), 0.23f, 0.24f), new(new(0f, -0.3f, -0.04f), 0.23f, 0.25f),
            new(new(0f, -0.6f, 0f), 0.15f, 0.16f), new(new(0f, -ShinLength + AnkleHeight, 0f), 0.14f, 0.14f),
        }, 8, Vector3.UnitX);

        /// <summary>腳掌（原點在踝）：一塊扁方，前端是五根腳趾的寬度。</summary>
        public static LowPolyShape Foot() => LowPolyShape.Sweep(new LowPolyShape.Station[]
        {
            new(new(0f, 0.09f - AnkleHeight, -0.24f), 0.15f, 0.09f), new(new(0f, 0.13f - AnkleHeight, 0f), 0.2f, 0.13f),
            new(new(0f, 0.09f - AnkleHeight, 0.28f), 0.25f, 0.09f), new(new(0f, 0.06f - AnkleHeight, 0.5f), 0.22f, 0.06f),
        }, 4, Vector3.UnitX);

        /// <summary>腳掌踩平時，髖關節比腳底高多少（大腿往前抬、膝蓋彎的角度）。</summary>
        public static float HipAboveSole(float forward, float knee)
        {
            const float Rad = MathF.PI / 180f;
            return ThighLength * MathF.Cos(forward * Rad) + (ShinLength - AnkleHeight) * MathF.Cos((forward - knee) * Rad) + AnkleHeight;
        }

        static LowPolyShape Lump(int seed, int detail, Vector3 center, Vector3 half, float bumpiness) =>
            LowPolyShape.Rock(seed, detail, bumpiness).Warped(p => center + p * 2f * half);
    }
}
