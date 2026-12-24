using System;
using System.Collections.Generic;

namespace Odyssey.Core
{
    /// <summary>
    /// 洞裡小物件的外形（物件改良清單 A 批）：石子、岩塊、箭、橄欖木樁、鐘乳石、石筍。
    /// 只是外觀；碰撞與規則仍用各物件原本的數值。
    /// </summary>
    public static class PropShapes
    {
        /// <summary>石子的直徑（公尺）：地上、射出去、塞進縫裡都一樣大。</summary>
        public const float PebbleSize = 0.18f;

        /// <summary>木樁長度（公尺），尖端在 +Y。</summary>
        public const float StakeLength = 2f;

        /// <summary>木樁從這個高度（以中心為 0）往上是燒焦的尖端。</summary>
        public const float StakeCharFrom = 0.8f;

        const float ArrowRadius = 0.007f;
        const float ArrowHeadLength = 0.06f;

        /// <summary>石子：20 面，全遊戲共用同一顆的外形。</summary>
        public static LowPolyShape Pebble() => LowPolyShape.Rock(14, 0, 0.42f, 2.6f);

        /// <summary>巨人丟的岩石：和石子同一種做法，多細分一次，近看才不會太簡單。</summary>
        public static LowPolyShape ThrownRock() => LowPolyShape.Rock(21, 1, 0.22f);

        /// <summary>洞口隧道的岩塊：接近方塊的粗岩，填得滿原本方塊的位置。</summary>
        public static LowPolyShape TunnelRock(int variant) => LowPolyShape.Rock(300 + variant, 2, 0.12f, 5f);

        /// <summary>箭桿（木頭）：箭頭尖端在原點，往 −Y 延伸 length，桿尾略粗當箭尾。</summary>
        public static LowPolyShape ArrowShaft(float length) => LowPolyShape.Tube(new[]
        {
            new LowPolyShape.Ring(-length, ArrowRadius * 1.5f),
            new LowPolyShape.Ring(-length + 0.012f, ArrowRadius * 1.5f),
            new LowPolyShape.Ring(-length + 0.02f, ArrowRadius),
            new LowPolyShape.Ring(-ArrowHeadLength, ArrowRadius),
        }, 5);

        /// <summary>箭頭（青銅）：四面的尖錐。</summary>
        public static LowPolyShape ArrowHead() => LowPolyShape.Tube(new[]
        {
            new LowPolyShape.Ring(-ArrowHeadLength, 0.004f),
            new LowPolyShape.Ring(-ArrowHeadLength + 0.008f, 0.016f),
            new LowPolyShape.Ring(0f, 0f),
        }, 4);

        /// <summary>箭羽：三片。</summary>
        public static LowPolyShape ArrowFeathers(float length) =>
            LowPolyShape.Fins(3, -length + 0.025f, -length + 0.13f, ArrowRadius * 0.8f, 0.024f);

        /// <summary>木樁的桿身：略彎、粗細不一、兩個節瘤。</summary>
        public static LowPolyShape StakeShaft() => LowPolyShape.Tube(StakeRings(-StakeLength / 2f, StakeCharFrom), 7, 8, 0.12f);

        /// <summary>木樁燒焦、削尖的那一段。</summary>
        public static LowPolyShape StakeTip() => LowPolyShape.Tube(StakeRings(StakeCharFrom, StakeLength / 2f), 7, 9, 0.08f);

        // 木樁的輪廓：高度、半徑。平均粗細和原本的圓柱（半徑 0.07）差不多。
        static readonly (float Y, float Radius)[] StakeProfile =
        {
            (-1f, 0.07f), (-0.93f, 0.083f), (-0.6f, 0.077f), (-0.49f, 0.09f), (-0.36f, 0.076f),
            (-0.02f, 0.073f), (0.2f, 0.078f), (0.27f, 0.087f), (0.36f, 0.072f), (0.56f, 0.068f),
            (StakeCharFrom, 0.036f), (1f, 0f),
        };

        static List<LowPolyShape.Ring> StakeRings(float from, float to)
        {
            var rings = new List<LowPolyShape.Ring>();
            foreach (var (y, radius) in StakeProfile)
                if (y >= from && y <= to)
                {
                    // 整根微彎：中段偏 3.5 cm，兩端回到軸線上。
                    float bend = 0.035f * MathF.Cos(y * MathF.PI / 2f);
                    rings.Add(new LowPolyShape.Ring(y, radius, bend, bend * 0.3f));
                }
            return rings;
        }

        /// <summary>鐘乳石：底面（接洞頂）在 y＝0、尖端在 y＝1；三段收細、略歪，尖端掛一滴。</summary>
        public static LowPolyShape Stalactite(int variant) => Dripstone(400 + variant, new[]
        {
            (0f, 0.6f), (0.3f, 0.47f), (0.48f, 0.42f), (0.56f, 0.32f), (0.7f, 0.26f), (0.78f, 0.17f),
            (0.95f, 0.055f), (0.972f, 0.075f), (1f, 0f),
        });

        /// <summary>石筍：底面在 y＝0、頂端在 y＝1；底部有一圈往外攤開的裙邊，頂端是鈍的。</summary>
        public static LowPolyShape Stalagmite(int variant) => Dripstone(500 + variant, new[]
        {
            (0f, 0.85f), (0.06f, 0.66f), (0.18f, 0.52f), (0.38f, 0.44f), (0.46f, 0.36f), (0.68f, 0.28f),
            (0.75f, 0.21f), (0.94f, 0.12f), (1f, 0f),
        });

        /// <summary>滴水長成的石柱：每圈的圓心隨機偏一點，看起來不像車床車出來的。</summary>
        static LowPolyShape Dripstone(int seed, (float Y, float Radius)[] profile)
        {
            var rng = new Random(seed);
            var rings = new List<LowPolyShape.Ring>();
            foreach (var (y, radius) in profile)
            {
                float shift = 0.3f * radius;
                rings.Add(new LowPolyShape.Ring(y, radius, shift * (float)(rng.NextDouble() - 0.5), shift * (float)(rng.NextDouble() - 0.5)));
            }
            return LowPolyShape.Tube(rings, 7, seed, 0.32f);
        }
    }
}
