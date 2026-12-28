using System;

namespace Odyssey.Core
{
    /// <summary>
    /// 巨人每個狀態的姿勢（度）。只管畫面，抓人與吃人的距離規則在 CyclopsBrain。
    /// 兩手對稱：抬手往前為正、往內為正。
    /// </summary>
    public readonly struct GiantPose
    {
        /// <summary>上臂往前抬、往內收；手肘彎、前臂翻轉（180＝手心朝下）。</summary>
        public readonly float ArmRaise, ArmIn, Elbow, Twist;

        /// <summary>上半身前傾、低頭、張嘴。</summary>
        public readonly float Lean, Nod, Jaw;

        public GiantPose(float armRaise, float armIn, float elbow, float twist = 0f, float lean = 0f, float nod = 0f, float jaw = 0f)
        {
            ArmRaise = armRaise;
            ArmIn = armIn;
            Elbow = elbow;
            Twist = twist;
            Lean = lean;
            Nod = nod;
            Jaw = jaw;
        }

        /// <summary>坐著睡時大腿往前抬、膝蓋彎的角度。</summary>
        public const float SeatedThigh = 108f, SeatedKnee = 72f;

        /// <summary>坐著睡：上身前傾、頭垂下、手搭在膝上。</summary>
        public static readonly GiantPose Asleep = new(-8f, 21f, 126f, 180f, 26f, 30f, 6f);

        /// <param name="elapsed">進入這個狀態多久。</param>
        /// <param name="time">一直往前走的時間（晃動用）。</param>
        public static GiantPose For(CyclopsState state, float elapsed, float time)
        {
            switch (state)
            {
                case CyclopsState.Search:
                    // 彎下腰，兩手在人的高度左右掃。
                    return new(52f, -16f + MathF.Sin(time * 5f) * 32f, 12f, 180f, 20f, 8f, 4f);
                case CyclopsState.Throw:
                {
                    // 蓄力丟岩石：雙臂舉過頭頂，邊吼；手肘彎著，指尖才不會穿出洞頂。
                    float t = Math.Clamp(elapsed / CyclopsBrain.WindupSeconds, 0f, 1f);
                    return new(10f + 115f * t, 12f, 20f + 60f * t, 0f, -10f * t, -8f * t, 30f);
                }
                case CyclopsState.Pray:
                {
                    // 向波塞頓禱告：雙手按在胸口微微顫抖，仰頭。
                    float tremble = MathF.Sin(time * 20f) * 2f;
                    return new(20f + tremble, 40f, 112f, -30f, 0f, -16f, 8f + 5f * MathF.Sin(time * 4f));
                }
                case CyclopsState.Eat:
                    // 手捧到嘴前，下顎一秒嚼兩下（和嚼食聲同拍）。
                    return new(41f, 42f, 110f, -60f, 6f, 10f, 12f + 12f * MathF.Sin(time * 4f * MathF.PI));
                case CyclopsState.Guard:
                    // 守石：手低垂張開，隨時要抓。
                    return new(24f, -10f, 34f, 90f, 12f, 4f, 6f);
                default:
                    // 聆聽：自然微晃。
                    return new(4f + MathF.Sin(time * 1.5f) * 4f, -7f, 14f, 0f, 5f, 3f, 2f);
            }
        }

        /// <summary>從一個姿勢過渡到另一個（0～1）。</summary>
        public static GiantPose Blend(GiantPose a, GiantPose b, float t)
        {
            float Mix(float from, float to) => from + (to - from) * t;
            return new(Mix(a.ArmRaise, b.ArmRaise), Mix(a.ArmIn, b.ArmIn), Mix(a.Elbow, b.Elbow), Mix(a.Twist, b.Twist),
                Mix(a.Lean, b.Lean), Mix(a.Nod, b.Nod), Mix(a.Jaw, b.Jaw));
        }
    }
}
