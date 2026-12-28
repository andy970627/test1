using System;

namespace Odyssey.Core
{
    /// <summary>
    /// 走路的簡單擺腿（作者 12/25 選的做法）：照走過的距離前後擺，不走就慢慢收回，不做抬腳與落地停頓。
    /// 羊、同伴、巨人之後的批次用同一套；每條腿給不同的 phase 就會交替。
    /// </summary>
    public sealed class LegSwing
    {
        const float BlendPerSecond = 6f;
        // 跟隨的同伴慢走時一頓一頓地移動；停不到這麼久不算停下，腿才不會一直收回去。
        const float RestSeconds = 0.15f;

        readonly float strideMeters;
        readonly float maxDegrees;
        float walked;
        float weight;
        float still = RestSeconds;

        /// <param name="strideMeters">走多遠算一個完整的前後擺。</param>
        /// <param name="maxDegrees">最多擺幾度。</param>
        public LegSwing(float strideMeters, float maxDegrees)
        {
            this.strideMeters = strideMeters;
            this.maxDegrees = maxDegrees;
        }

        /// <param name="movedMeters">這一幀水平移動的距離。</param>
        public void Tick(float movedMeters, float dt)
        {
            still = movedMeters > 0.05f * dt ? 0f : still + dt;
            bool walking = still < RestSeconds;
            // 只留一圈以內的零頭，整夜走下來精度也不會變差。
            walked = (walked + movedMeters) % strideMeters;
            weight = Math.Clamp(weight + (walking ? BlendPerSecond : -BlendPerSecond) * dt, 0f, 1f);
        }

        /// <summary>立刻收腿站好。</summary>
        public void Stop()
        {
            walked = 0f;
            weight = 0f;
            still = RestSeconds;
        }

        /// <param name="phase">0～1；左右腿差 0.5 就是交替。</param>
        /// <returns>這條腿繞髖關節前後擺的角度。</returns>
        public float Degrees(float phase) => maxDegrees * weight * MathF.Sin((walked / strideMeters + phase) * 2f * MathF.PI);
    }
}
