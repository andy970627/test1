using System;
using System.Numerics;

namespace Odyssey.Core
{
    /// <summary>位置與方向；子物件的座標用 Point、Turn 換到上一層。</summary>
    public readonly struct Placement
    {
        public readonly Vector3 Position;
        public readonly Quaternion Rotation;

        public Placement(Vector3 position, Quaternion rotation)
        {
            Position = position;
            Rotation = rotation;
        }

        public Vector3 Point(Vector3 local) => Position + Turn(local);

        public Vector3 Turn(Vector3 local) => Vector3.Transform(local, Rotation);

        /// <summary>從一個姿勢過渡到另一個（0～1）。</summary>
        public static Placement Blend(Placement a, Placement b, float t) =>
            new(Vector3.Lerp(a.Position, b.Position, t), Quaternion.Slerp(a.Rotation, b.Rotation, t));
    }

    /// <summary>
    /// 第一人稱畫面的擺位（物件改良清單 B 批）：弓、彈弓、木樁放哪裡，手怎麼握上去。
    /// 座標是鏡頭的：+X 右、+Y 上、+Z 前，單位公尺。只管畫面，不影響射擊與推石的判定。
    /// </summary>
    public static class HandsLayout
    {
        /// <summary>拉滿弓時弦往後多少。</summary>
        public const float BowPull = 0.19f;

        /// <summary>拉滿彈弓時皮兜往後多少。</summary>
        public const float SlingPull = 0.17f;

        /// <summary>搭在弦上的箭、箭筒裡的箭各多長。</summary>
        public const float NockedArrowLength = 0.77f;
        public const float QuiverArrowLength = 0.5f;

        /// <summary>換動作時手移過去的時間。</summary>
        public const float BlendSeconds = 0.12f;

        /// <summary>和 Unity 的 Quaternion.Euler 相同的角度順序（先 Z、再 X、再 Y）。</summary>
        public static Quaternion Euler(float x, float y, float z)
        {
            const float Rad = MathF.PI / 180f;
            return Quaternion.CreateFromAxisAngle(Vector3.UnitY, y * Rad)
                * Quaternion.CreateFromAxisAngle(Vector3.UnitX, x * Rad)
                * Quaternion.CreateFromAxisAngle(Vector3.UnitZ, z * Rad);
        }

        // ── 道具 ──────────────────────────────────────────────

        /// <summary>弓：待機斜靠左下；拉弓時移到中間偏左，弦落在右下，不擋準星。</summary>
        public static Placement Bow(float draw) => Placement.Blend(
            new(new(-0.27f, -0.2f, 0.56f), Euler(8f, 14f, -16f)),
            new(new(-0.095f, -0.09f, 0.62f), Euler(-9f, -15f, -14f)), draw);

        /// <summary>弦被手指勾住的那一點（弓的座標）。</summary>
        public static Vector3 StringPoint(float pull) => new(0f, 0f, HandShapes.BowNock.Z - pull * BowPull);

        /// <summary>彈弓：拉的時候舉在中間偏左下。</summary>
        public static Placement Sling() => new(new(-0.1f, -0.165f, 0.56f), Euler(-16f, -30f, -10f));

        /// <summary>皮兜的位置（彈弓的座標）。</summary>
        public static Vector3 PouchPoint(float pull) => new(0f, 0.125f - 0.012f * pull, -0.05f - pull * SlingPull);

        /// <summary>箭筒：從右肩後探出來，只露筒口與箭尾。</summary>
        public static Placement Quiver() => new(new(0.44f, -0.265f, 0.5f), Euler(24f, 0f, -14f));

        /// <summary>箭筒裡第 i 支箭：箭頭朝下插著，各歪一點（箭筒的座標，箭朝 +Z、尖端在原點）。</summary>
        public static Placement QuiverArrow(int i)
        {
            float around = i * 2f * MathF.PI / 3f + 0.5f;
            var rotation = Euler(90f, 0f, 0f) * Euler(5f * MathF.Cos(around), 5f * MathF.Sin(around), 0f);
            return new(new(0.012f * MathF.Cos(around), -0.36f + 0.018f * i, 0.012f * MathF.Sin(around)), rotation);
        }

        /// <summary>塞楔子時石子在手裡的位置（右手的座標）。</summary>
        public static readonly Vector3 HeldStone = new(-0.004f, 0.112f, 0.052f);

        /// <summary>
        /// 木樁：雙手斜握，尖端往左前方。
        /// </summary>
        /// <param name="walked">走過的距離（公尺）；走路時跟著微晃。</param>
        /// <param name="thrust">推石時往前頂多少（0～1）。</param>
        public static Placement Stake(float walked, float thrust = 0f)
        {
            float step = walked * 2f * MathF.PI / 1.5f;
            var sway = new Vector3(0.006f * MathF.Sin(step), -0.009f * MathF.Abs(MathF.Cos(step)) + 0.009f, 0.1f * thrust);
            return new(new Vector3(-0.12f, -0.27f, 0.98f) + sway, Euler(84f, -40f, 0f));
        }

        // ── 手 ────────────────────────────────────────────────

        /// <summary>
        /// 讓手握住一根東西。
        /// </summary>
        /// <param name="thumbward">沿著那根東西、拇指那一端的方向。</param>
        /// <param name="palm">掌心朝哪裡（會修成和 thumbward 垂直）。</param>
        static Placement Grasp(bool left, HandPose pose, Vector3 point, Vector3 thumbward, Vector3 palm)
        {
            Vector3 x = Vector3.Normalize(left ? thumbward : -thumbward);
            Vector3 z = Vector3.Normalize(palm - x * Vector3.Dot(palm, x));
            Vector3 y = Vector3.Cross(z, x);
            // System.Numerics 的矩陣是列向量，三列就是三個軸。
            var rotation = Quaternion.CreateFromRotationMatrix(new Matrix4x4(
                x.X, x.Y, x.Z, 0f, y.X, y.Y, y.Z, 0f, z.X, z.Y, z.Z, 0f, 0f, 0f, 0f, 1f));
            return new(point - Vector3.Transform(HandShapes.GripPoint(pose), rotation), rotation);
        }

        /// <summary>左手握弓：拇指朝上，掌心推著握把往前。</summary>
        public static Placement BowHand(Placement bow) =>
            Grasp(true, HandPose.Grip, bow.Point(Vector3.Zero), bow.Turn(Vector3.UnitY), bow.Turn(new(0.85f, 0f, 0.5f)));

        /// <summary>右手勾弦：手指在弦前面往後勾。</summary>
        public static Placement StringHand(Placement bow, float pull) =>
            Grasp(false, HandPose.Pinch, bow.Point(StringPoint(pull)), bow.Turn(Vector3.UnitY), bow.Turn(new(-1f, 0f, 0.1f)));

        public static Placement SlingHand(Placement sling) =>
            Grasp(true, HandPose.Grip, sling.Point(new(0f, -0.01f, 0f)), sling.Turn(Vector3.UnitY), sling.Turn(new(0.85f, 0f, 0.5f)));

        /// <summary>右手捏著皮兜往後拉。</summary>
        public static Placement PouchHand(Placement sling, float pull) =>
            Grasp(false, HandPose.Pinch, sling.Point(PouchPoint(pull)), sling.Turn(Vector3.UnitY), sling.Turn(new(-1f, 0f, 0.1f)));

        /// <summary>雙手按在石面上；頂住時收近、手肘彎。</summary>
        public static Placement PushHand(bool left, bool braced)
        {
            float side = left ? -1f : 1f;
            return new(new(side * ViewPose.HandSpread(braced) * 0.5f, braced ? -0.17f : -0.2f, braced ? 0.48f : 0.58f),
                Euler(-6f, side * 4f, side * -9f));
        }

        /// <summary>右手捏著石子塞進縫裡。</summary>
        public static Placement WedgeHand(float progress)
        {
            float reach = ViewPose.WedgeReach(progress);
            return new(new(0.16f, -0.2f + reach * 0.3f, 0.36f + reach), Euler(38f, -10f, 14f));
        }

        /// <summary>左手在前，從上面抓著木樁。</summary>
        public static Placement StakeFrontHand(Placement stake) =>
            Grasp(true, HandPose.Hold, stake.Point(new(0f, -0.13f, 0f)), stake.Turn(-Vector3.UnitY), new(0.2f, -1f, 0.45f));

        /// <summary>右手在後，也從上面抓著。</summary>
        public static Placement StakeRearHand(Placement stake) =>
            Grasp(false, HandPose.Hold, stake.Point(new(0f, -0.47f, 0f)), stake.Turn(Vector3.UnitY), new(0f, -1f, 0.45f));

        // 手肘大概在身體兩側、畫面下緣外。
        static readonly Vector3 LeftElbow = new(-0.36f, -0.52f, 0.12f);
        static readonly Vector3 RightElbow = new(0.36f, -0.5f, 0.02f);

        /// <summary>前臂：從手腕指向畫面外的手肘。</summary>
        public static Placement Forearm(bool left, Placement hand)
        {
            Vector3 up = Vector3.Normalize(hand.Position - (left ? LeftElbow : RightElbow));
            // 前臂較寬的那一面跟著手背轉。
            Vector3 wide = hand.Turn(Vector3.UnitX);
            Vector3 x = Vector3.Normalize(wide - up * Vector3.Dot(wide, up));
            Vector3 z = Vector3.Cross(x, up);
            return new(hand.Position, Quaternion.CreateFromRotationMatrix(new Matrix4x4(
                x.X, x.Y, x.Z, 0f, up.X, up.Y, up.Z, 0f, z.X, z.Y, z.Z, 0f, 0f, 0f, 0f, 1f)));
        }

        /// <summary>還沒伸進畫面時手的位置（從下面抬上來）。</summary>
        public static Placement Hidden(Placement target) => new(target.Position + new Vector3(0f, -0.3f, -0.08f), target.Rotation);
    }
}
