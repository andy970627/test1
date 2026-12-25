using System;
using System.Collections.Generic;
using System.Numerics;

namespace Odyssey.Core
{
    /// <summary>
    /// 羊的外形（物件改良清單 C 批，第 2.4 節）：毛團身體、頭頸與耳朵、會擺的腿、公羊的螺旋角。
    /// 單位公尺，腳底在 y＝0，朝 +Z；只是外觀，箭的命中範圍與走路規則不變。
    /// </summary>
    public static class SheepShapes
    {
        /// <summary>體型的種類數。</summary>
        public const int Builds = 3;

        /// <summary>身上的毛團數。</summary>
        public const int Tufts = 14;

        /// <summary>低頭最多幾度。</summary>
        public const float HeadDownDegrees = 65f;

        /// <summary>脖子轉軸（低頭時繞這裡轉）。</summary>
        public const float NeckHeight = 0.66f, NeckForward = 0.425f;

        /// <summary>低頭到底時脖子轉軸的位置：光是轉頭嘴還差 0.2 公尺才到地，前半身也要跟著壓低。</summary>
        public const float GrazeNeckHeight = 0.52f, GrazeNeckForward = 0.4f;

        /// <summary>頭離脖子轉軸多遠：轉軸藏在身體裡，低頭時脖子才不會從背上翹出來。</summary>
        static readonly Vector3 HeadAt = new(0f, 0.08f, 0.075f);

        /// <summary>腿的轉軸：髖關節高度、左右、前後。</summary>
        public const float HipHeight = 0.44f, LegSide = 0.18f, LegForward = 0.3f;

        const float BodyHeight = 0.64f;
        static readonly Vector3 BodyHalf = new(0.4f, 0.33f, 0.6f);

        /// <summary>體型：身體的寬、整隻的高、身體的長（1＝標準）。0 標準、1 矮胖、2 瘦高。</summary>
        public static (float Width, float Height, float Length) Build(int build) => build switch
        {
            1 => (1.12f, 0.94f, 0.97f),
            2 => (0.86f, 1.06f, 1.02f),
            _ => (1f, 1f, 1f),
        };

        /// <summary>羊身：一顆表面鼓起十幾個毛團的橢圓體，加一小截尾巴。</summary>
        public static LowPolyShape Body(int variant) => LowPolyShape.Merge(
            Woolly(700 + variant, Tufts, 2, new(0f, BodyHeight, -0.03f), BodyHalf),
            Woolly(720 + variant, 5, 1, new(0f, 0.66f, -0.66f), new(0.075f, 0.1f, 0.08f)));

        /// <summary>頭頂的一撮毛（頭的座標）。</summary>
        public static LowPolyShape Forelock() => Woolly(740, 6, 1, HeadAt + new Vector3(0f, 0.18f, 0.14f), new(0.115f, 0.085f, 0.14f));

        /// <summary>毛團：球面上均勻撒 tufts 個中心，離中心越近鼓得越高，團與團之間自然凹下去。</summary>
        static LowPolyShape Woolly(int seed, int tufts, int detail, Vector3 center, Vector3 half)
        {
            var rng = new Random(seed);
            var tops = new List<Vector3>();
            for (int i = 0; i < tufts; i++)
            {
                float y = 1f - (i + 0.5f) * 2f / tufts;
                float around = i * 2.39996f + 0.35f * (float)rng.NextDouble();
                float r = MathF.Sqrt(1f - y * y);
                tops.Add(new(r * MathF.Cos(around), y, r * MathF.Sin(around)));
            }
            // 一個毛團蓋住的角度：團數越多越小。
            float reach = 2.15f / MathF.Sqrt(tufts);
            return LowPolyShape.Rock(seed, detail, 0f).Warped(p =>
            {
                Vector3 dir = Vector3.Normalize(p);
                float nearest = float.MaxValue;
                foreach (var top in tops)
                    nearest = MathF.Min(nearest, MathF.Acos(Math.Clamp(Vector3.Dot(dir, top), -1f, 1f)));
                float dome = MathF.Sqrt(MathF.Max(0f, 1f - nearest * nearest / (reach * reach)));
                return center + dir * half * (0.72f + 0.38f * dome);
            });
        }

        /// <summary>頭、脖子、兩隻耳朵（原點在脖子轉軸）。</summary>
        public static LowPolyShape Head()
        {
            var ear = LowPolyShape.Sweep(new LowPolyShape.Station[]
            {
                new(new(0.07f, 0.15f, 0.2f), 0.02f, 0.015f), new(new(0.15f, 0.16f, 0.19f), 0.044f, 0.014f),
                new(new(0.24f, 0.13f, 0.17f), 0.034f, 0.01f), new(new(0.3f, 0.085f, 0.16f), 0.008f, 0.005f),
            }, 6, Vector3.UnitZ).Warped(p => p + HeadAt);
            return LowPolyShape.Merge(
                LowPolyShape.Sweep(new LowPolyShape.Station[]
                {
                    new(new(0f, -0.05f, -0.1f), 0.07f, 0.07f), new(new(0f, -0.02f, -0.04f), 0.1f, 0.105f), new(HeadAt + new Vector3(0f, 0.05f, 0.05f), 0.108f, 0.125f),
                    new(HeadAt + new Vector3(0f, 0.14f, 0.18f), 0.105f, 0.115f), new(HeadAt + new Vector3(0f, 0.115f, 0.3f), 0.09f, 0.1f),
                    new(HeadAt + new Vector3(0f, 0.04f, 0.43f), 0.064f, 0.07f), new(HeadAt + new Vector3(0f, 0f, 0.5f), 0.057f, 0.058f),
                    new(HeadAt + new Vector3(0f, -0.018f, 0.53f), 0.037f, 0.035f),
                }, 8, Vector3.UnitX),
                ear, ear.Mirrored());
        }

        /// <summary>一條腿：原點在髖關節，往下到蹄，往上一截埋在身體裡。</summary>
        public static LowPolyShape Leg() => LowPolyShape.Sweep(new LowPolyShape.Station[]
        {
            new(new(0f, -HipHeight, 0.012f), 0.038f, 0.046f), new(new(0f, -HipHeight + 0.055f, 0.004f), 0.031f, 0.034f),
            new(new(0f, -HipHeight + 0.075f, 0f), 0.025f, 0.026f), new(new(0f, -0.22f, -0.008f), 0.032f, 0.036f),
            new(new(0f, 0f, 0f), 0.056f, 0.07f), new(new(0f, 0.11f, 0f), 0.035f, 0.045f),
        }, 6, Vector3.UnitX);

        /// <summary>角的節數。</summary>
        public const int HornRings = 6;

        /// <summary>公羊的一對螺旋角（頭的座標）：六節，一節比一節細，繞一圈多往外撇。</summary>
        public static LowPolyShape Horns()
        {
            var path = new List<LowPolyShape.Station>();
            const int PerRing = 3;
            for (int i = 0; i <= HornRings * PerRing; i++)
            {
                float t = i / (float)(HornRings * PerRing);
                // 從頭頂往後、往下、再往前捲。
                float angle = (75f + 400f * t) * MathF.PI / 180f;
                float radius = 0.16f - 0.085f * t;
                var at = new Vector3(0.06f + 0.2f * t, 0.09f + MathF.Sin(angle) * radius, 0.1f + MathF.Cos(angle) * radius);
                // 每節前粗後細，看得出一圈一圈的紋。
                float ridge = 1.12f - 0.12f * (i % PerRing);
                float thick = i == HornRings * PerRing ? 0.004f : (0.058f - 0.044f * t) * ridge;
                path.Add(new(at, thick, thick));
            }
            var horn = LowPolyShape.Sweep(path, 6, Vector3.UnitX);
            return LowPolyShape.Merge(horn, horn.Mirrored()).Warped(p => p + HeadAt);
        }
    }
}
