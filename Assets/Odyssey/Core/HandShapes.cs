using System;
using System.Collections.Generic;
using System.Numerics;

namespace Odyssey.Core
{
    /// <summary>手型：握細的東西（弓、彈弓）、推石面、捏（弦、皮兜、石子）、抱粗的東西（木樁）。</summary>
    public enum HandPose { Grip, Push, Pinch, Hold }

    /// <summary>
    /// 第一人稱的手、弓、彈弓、箭筒的外形（物件改良清單 B 批，第 1 節）。
    /// 手的座標：手腕在原點，手指朝 +Y，掌心朝 +Z，右手拇指在 −X；左手是右手的左右鏡射。
    /// 每種手型的三角形數量與順序都一樣，換手型時直接把頂點插值。
    /// </summary>
    public static class HandShapes
    {
        /// <summary>手臂從手腕往手肘、再往上臂的長度；夠長，尾端才不會在畫面裡露出來。</summary>
        public const float ForearmLength = 0.6f;

        // 食指到小指：指根 x、y、長度、半寬。
        static readonly (float X, float Y, float Length, float Half)[] Fingers =
        {
            (-0.031f, 0.086f, 0.076f, 0.0095f), (-0.0105f, 0.092f, 0.084f, 0.01f),
            (0.0105f, 0.089f, 0.078f, 0.0095f), (0.0305f, 0.081f, 0.062f, 0.0082f),
        };

        /// <summary>三個指節各彎幾度、手指張開幾度、拇指兩節的方向。</summary>
        static (float[] Bend, float Spread, Vector3 Thumb1, Vector3 Thumb2) Shape(HandPose pose) => pose switch
        {
            HandPose.Grip => (new[] { 62f, 78f, 62f }, 0f, new(-0.25f, 0.55f, 0.8f), new(0.45f, 0.6f, 0.65f)),
            HandPose.Push => (new[] { 4f, 9f, 7f }, 5f, new(-0.8f, 0.6f, 0.12f), new(-0.55f, 0.83f, 0.1f)),
            HandPose.Pinch => (new[] { 48f, 46f, 34f }, 0f, new(-0.25f, 0.6f, 0.76f), new(0.15f, 0.75f, 0.65f)),
            _ => (new[] { 36f, 24f, 22f }, 3f, new(-0.75f, 0.35f, 0.56f), new(-0.45f, 0.35f, 0.82f)),
        };

        /// <summary>被握住的東西，中心離手腕多遠（手的座標）。</summary>
        public static Vector3 GripPoint(HandPose pose) => pose switch
        {
            HandPose.Grip => new(0f, 0.076f, 0.034f),
            HandPose.Pinch => new(0f, 0.115f, 0.05f),
            HandPose.Hold => new(0f, 0.062f, 0.092f),
            _ => new(0f, 0.06f, 0.016f),
        };

        /// <summary>整隻右手（手掌、四指、拇指）。</summary>
        public static LowPolyShape Hand(HandPose pose)
        {
            var (bend, spread, thumb1, thumb2) = Shape(pose);
            var parts = new List<LowPolyShape>
            {
                LowPolyShape.Sweep(new LowPolyShape.Station[]
                {
                    new(new(0f, -0.012f, 0f), 0.025f, 0.018f),
                    new(new(0f, 0.018f, 0.002f), 0.034f, 0.019f),
                    new(new(0f, 0.062f, 0f), 0.041f, 0.016f),
                    new(new(0f, 0.094f, -0.001f), 0.038f, 0.011f),
                }, 8, Vector3.UnitX),
            };
            foreach (var (x, y, length, half) in Fingers)
            {
                float side = x / 0.031f * spread * MathF.PI / 180f;
                var at = new Vector3(x, y - 0.006f, 0f);
                var path = new List<LowPolyShape.Station> { new(at, half, half) };
                float angle = 0f;
                for (int k = 0; k < 3; k++)
                {
                    angle += bend[k] * MathF.PI / 180f;
                    at += new Vector3(MathF.Sin(side) * MathF.Cos(angle), MathF.Cos(side) * MathF.Cos(angle), MathF.Sin(angle)) * length * new[] { 0.44f, 0.32f, 0.24f }[k];
                    float thin = half * new[] { 0.98f, 0.9f, 0.66f }[k];
                    path.Add(new(at, thin, thin));
                }
                parts.Add(LowPolyShape.Sweep(path, 6, Vector3.UnitX));
            }
            var root = new Vector3(-0.022f, 0.016f, 0.004f);
            var joint = root + Vector3.Normalize(thumb1) * 0.046f;
            var tip = joint + Vector3.Normalize(thumb2) * 0.034f;
            // 量寬的方向取和拇指垂直的一邊，各手型都不會和拇指平行。
            parts.Add(LowPolyShape.Sweep(new LowPolyShape.Station[]
            {
                new(root, 0.014f, 0.014f), new(joint, 0.0115f, 0.0115f), new(tip, 0.0075f, 0.0075f),
            }, 6, Vector3.Cross(thumb1 + thumb2, new Vector3(0.6f, -0.8f, 0.3f))));
            return LowPolyShape.Merge(parts.ToArray());
        }

        /// <summary>前臂：手腕在原點，往 −Y 到手肘與上臂；略扁。</summary>
        public static LowPolyShape Forearm() => LowPolyShape.Sweep(new LowPolyShape.Station[]
        {
            new(new(0f, -ForearmLength, 0f), 0.05f, 0.048f),
            new(new(0f, -0.32f, 0f), 0.044f, 0.042f),
            new(new(0f, -0.24f, 0f), 0.05f, 0.044f),
            new(new(0f, -0.12f, 0f), 0.037f, 0.031f),
            new(new(0f, -0.03f, 0f), 0.027f, 0.021f),
            new(new(0f, 0.012f, 0f), 0.022f, 0.016f),
        }, 8, Vector3.UnitX);

        /// <summary>皮護腕：包在前臂外面，兩端有突起的邊。</summary>
        public static LowPolyShape Bracer() => LowPolyShape.Sweep(new LowPolyShape.Station[]
        {
            new(new(0f, -0.21f, 0f), 0.053f, 0.047f),
            new(new(0f, -0.196f, 0f), 0.053f, 0.047f),
            new(new(0f, -0.19f, 0f), 0.049f, 0.042f),
            new(new(0f, -0.075f, 0f), 0.036f, 0.03f),
            new(new(0f, -0.069f, 0f), 0.04f, 0.034f),
            new(new(0f, -0.055f, 0f), 0.039f, 0.033f),
        }, 8, Vector3.UnitX);

        // ── 弓 ────────────────────────────────────────────────

        /// <summary>弦掛在弓稍的位置：上下各 BowNock.Y，往後 BowNock.Z。</summary>
        public static readonly Vector3 BowNock = new(0f, 0.335f, -0.105f);

        /// <summary>弓身中心線：t 從 −1（下弓稍）到 1（上弓稍）；中間往前、弓臂往後彎、弓稍再往前翹。</summary>
        static Vector3 BowCurve(float t)
        {
            float a = MathF.Abs(t);
            // 握把內凹一點、弓臂往後，最外 15% 反翹。
            float back = 0.022f * MathF.Cos(a * MathF.PI * 2.2f) * (1f - a) - 0.15f * a * a * (1.55f - a);
            float flick = a > 0.8f ? (a - 0.8f) * (a - 0.8f) * 1.3f : 0f;
            return new Vector3(0f, t * 0.375f, back - 0.022f + flick);
        }

        static LowPolyShape BowPiece(float from, float to, int steps, float extra)
        {
            var path = new List<LowPolyShape.Station>();
            for (int i = 0; i <= steps; i++)
            {
                float t = from + (to - from) * i / steps;
                float a = MathF.Abs(t);
                float grip = a < 0.14f ? 0.004f : 0f;
                path.Add(new(BowCurve(t), 0.0175f - 0.0095f * a + grip * 0.3f + extra, 0.012f - 0.005f * a + grip + extra));
            }
            return LowPolyShape.Sweep(path, 6, Vector3.UnitX);
        }

        /// <summary>弓身（木頭）：一整條反曲弓。</summary>
        public static LowPolyShape BowWood() => BowPiece(-1f, 1f, 20, 0f);

        /// <summary>弓上的暗金飾邊：兩端弓稍與握把上下各一圈。</summary>
        public static LowPolyShape BowGold() => LowPolyShape.Merge(
            BowPiece(-1.01f, -0.93f, 1, 0.0022f), BowPiece(0.93f, 1.01f, 1, 0.0022f),
            BowPiece(-0.2f, -0.17f, 1, 0.0025f), BowPiece(0.17f, 0.2f, 1, 0.0025f));

        /// <summary>一段線（弓弦、皮筋）：從原點沿 +Z 長 1 公尺，用的時候縮放長度。</summary>
        public static LowPolyShape Strand(float halfWidth, float halfDepth) => LowPolyShape.Sweep(new LowPolyShape.Station[]
        {
            new(Vector3.Zero, halfWidth, halfDepth), new(Vector3.UnitZ, halfWidth, halfDepth),
        }, 4, Vector3.UnitX);

        // ── 彈弓 ──────────────────────────────────────────────

        /// <summary>右邊叉尖綁皮筋的位置（左邊是 −X）；握把中心在原點。</summary>
        public static readonly Vector3 ForkTip = new(0.052f, 0.137f, 0.004f);

        /// <summary>彈弓：一根天然分叉的樹枝，兩叉粗細略不同。</summary>
        public static LowPolyShape SlingFork() => LowPolyShape.Merge(
            LowPolyShape.Sweep(new LowPolyShape.Station[]
            {
                new(new(0.004f, -0.085f, 0f), 0.013f, 0.013f), new(new(0.002f, -0.075f, 0f), 0.0165f, 0.016f),
                new(new(-0.001f, 0f, 0.001f), 0.0135f, 0.013f), new(new(0f, 0.045f, 0f), 0.0165f, 0.014f),
                new(new(0f, 0.066f, 0f), 0.017f, 0.012f),
            }, 6, Vector3.UnitX),
            Prong(1f, 1f), Prong(-1f, 0.88f));

        static LowPolyShape Prong(float side, float thick) => LowPolyShape.Sweep(new LowPolyShape.Station[]
        {
            new(new(side * 0.002f, 0.045f, 0f), 0.011f * thick, 0.0115f * thick),
            new(new(side * 0.026f, 0.076f, 0.002f), 0.0115f * thick, 0.011f * thick),
            new(new(side * 0.046f, 0.108f, 0.004f), 0.0095f * thick, 0.0095f * thick),
            new(new(side * 0.053f, 0.15f, 0.004f), 0.0085f * thick, 0.0085f * thick),
        }, 6, Vector3.UnitZ);

        /// <summary>皮筋接在皮兜右邊的位置（皮兜的座標；左邊是 −X）。</summary>
        public static readonly Vector3 PouchEdge = new(0.024f, 0f, 0.008f);

        /// <summary>皮兜：一小片對折的皮，中心在原點，寬面朝 ±Z。</summary>
        public static LowPolyShape SlingPouch() => LowPolyShape.Sweep(new LowPolyShape.Station[]
        {
            new(new(-0.024f, 0f, 0.008f), 0.007f, 0.002f), new(new(-0.01f, 0f, 0f), 0.014f, 0.0025f),
            new(new(0.01f, 0f, 0f), 0.014f, 0.0025f), new(new(0.024f, 0f, 0.008f), 0.007f, 0.002f),
        }, 4, Vector3.UnitY);

        // ── 箭筒 ──────────────────────────────────────────────

        /// <summary>箭筒：筒口中心在原點、筒身往 −Y；筒口真的是空的。</summary>
        public static LowPolyShape Quiver() => LowPolyShape.Tube(new LowPolyShape.Ring[]
        {
            new(-0.42f, 0.036f), new(-0.4f, 0.042f), new(-0.2f, 0.048f), new(-0.02f, 0.054f), new(0f, 0.054f),
            new(0f, 0.046f), new(-0.09f, 0.042f),
        }, 9);

        /// <summary>箭筒的青銅件：筒口一圈，下面一個皮帶扣。</summary>
        public static LowPolyShape QuiverBronze() => LowPolyShape.Merge(
            LowPolyShape.Tube(new LowPolyShape.Ring[]
            {
                new(-0.09f, 0.04f), new(-0.026f, 0.05f), new(-0.026f, 0.059f), new(0.003f, 0.06f), new(0.003f, 0.045f), new(-0.088f, 0.041f),
            }, 9),
            LowPolyShape.Sweep(new LowPolyShape.Station[]
            {
                new(new(-0.03f, -0.105f, -0.052f), 0.02f, 0.006f), new(new(0.03f, -0.105f, -0.052f), 0.02f, 0.006f),
            }, 4, Vector3.UnitY));

        /// <summary>箭筒上的皮帶：繞筒身一圈。</summary>
        public static LowPolyShape QuiverStrap() => LowPolyShape.Tube(new LowPolyShape.Ring[]
        {
            new(-0.118f, 0.045f), new(-0.118f, 0.0555f), new(-0.092f, 0.0565f), new(-0.092f, 0.045f),
        }, 9);
    }
}
