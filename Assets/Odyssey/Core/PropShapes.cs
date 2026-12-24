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
        public const float StakeCharFrom = 0.62f;

        const float ArrowRadius = 0.007f;
        const float ArrowHeadLength = 0.06f;

        /// <summary>石子：20 面，全遊戲共用同一顆的外形。</summary>
        public static LowPolyShape Pebble() => LowPolyShape.Rock(5);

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
            (-1f, 0.066f), (-0.94f, 0.076f), (-0.62f, 0.07f), (-0.5f, 0.088f), (-0.38f, 0.07f),
            (-0.05f, 0.066f), (0.18f, 0.068f), (0.28f, 0.084f), (0.38f, 0.066f),
            (StakeCharFrom, 0.064f), (0.72f, 0.058f), (1f, 0f),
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

        /// <summary>鐘乳石：底面（接洞頂）在 y＝0、尖端在 y＝1；三段收細，尖端掛一滴。</summary>
        public static LowPolyShape Stalactite(int variant) => LowPolyShape.Tube(new[]
        {
            new LowPolyShape.Ring(0f, 0.55f),
            new LowPolyShape.Ring(0.42f, 0.46f),
            new LowPolyShape.Ring(0.5f, 0.32f),
            new LowPolyShape.Ring(0.68f, 0.26f),
            new LowPolyShape.Ring(0.74f, 0.16f),
            new LowPolyShape.Ring(0.94f, 0.06f),
            new LowPolyShape.Ring(0.965f, 0.09f),
            new LowPolyShape.Ring(1f, 0f),
        }, 7, 400 + variant, 0.25f);

        /// <summary>石筍：底面在 y＝0、頂端在 y＝1；底部有一圈往外攤開的裙邊，頂端是鈍的。</summary>
        public static LowPolyShape Stalagmite(int variant) => LowPolyShape.Tube(new[]
        {
            new LowPolyShape.Ring(0f, 0.8f),
            new LowPolyShape.Ring(0.1f, 0.55f),
            new LowPolyShape.Ring(0.4f, 0.42f),
            new LowPolyShape.Ring(0.46f, 0.32f),
            new LowPolyShape.Ring(0.74f, 0.24f),
            new LowPolyShape.Ring(0.8f, 0.17f),
            new LowPolyShape.Ring(0.97f, 0.1f),
            new LowPolyShape.Ring(1f, 0f),
        }, 7, 500 + variant, 0.22f);
    }
}
