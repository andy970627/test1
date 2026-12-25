using System;

namespace Odyssey.Core
{
    /// <summary>雷霆的懲罰：有跟隨者就劈死一個，沒有就讓巨石往回滑。</summary>
    public enum ThunderPenalty { KillFollower, BoulderSlides }

    /// <summary>一記雷：只有當夜第一記會照亮洞穴。</summary>
    public readonly struct ThunderStrike
    {
        public readonly bool LightsCave;
        public readonly ThunderPenalty Penalty;

        public ThunderStrike(bool lightsCave, ThunderPenalty penalty)
        {
            LightsCave = lightsCave;
            Penalty = penalty;
        }
    }

    /// <summary>
    /// 宙斯的雷霆（規格第 31 節 B）：偷襲之後降下。本夜第幾記由 <see cref="StrikesTonight"/> 記著，換夜歸零。
    /// 降雷後的冷卻（<see cref="CooldownSeconds"/>）內再判偷襲不再降雷，見 <see cref="Resolve"/>。
    /// </summary>
    public sealed class ZeusThunder
    {
        public int StrikesTonight { get; private set; }

        /// <summary>降雷後的冷卻秒數；0＝沒有冷卻。預設 <see cref="ZeusLaw.ThunderCooldownSeconds"/>。</summary>
        public float CooldownSeconds { get; }

        /// <summary>
        /// 冷卻中打中巨人（判偷襲但不降雷）時發出。遊戲端在這裡接「打中了但宙斯不理」的回饋音效；
        /// 只發事件，巨人、眷顧、同伴都不受影響。
        /// </summary>
        public event Action ThunderCooldownHit;

        bool struckWithTime;
        float lastStrikeAt;

        public ZeusThunder() : this(ZeusLaw.ThunderCooldownSeconds) { }

        public ZeusThunder(float cooldownSeconds) => CooldownSeconds = Math.Max(0f, cooldownSeconds);

        /// <summary>降一記雷（不記時間，不啟動冷卻）。</summary>
        public ThunderStrike Strike(int followers)
        {
            bool first = StrikesTonight == 0;
            StrikesTonight++;
            return new ThunderStrike(first, followers > 0 ? ThunderPenalty.KillFollower : ThunderPenalty.BoulderSlides);
        }

        /// <summary>降一記雷，並從 now（秒，遊戲用 Time.time）開始冷卻。</summary>
        public ThunderStrike Strike(int followers, float now)
        {
            struckWithTime = true;
            lastStrikeAt = now;
            return Strike(followers);
        }

        /// <summary>now 時是否還在上一記雷的冷卻中（滿 <see cref="CooldownSeconds"/> 秒就結束）。</summary>
        public bool InCooldown(float now) =>
            CooldownSeconds > 0f && struckWithTime && now - lastStrikeAt < CooldownSeconds;

        /// <summary>
        /// 暫選做法 B（12/25，作者未定案）：冷卻只在雷鳴後的定身與衝刺中（<see cref="CyclopsBrain.ThunderDriven"/>）有效，
        /// 冷卻中他若已經回去禱告、吃人、守石，偷襲照樣降雷。拿掉這個多載、呼叫端改回下面那個，就是「8 秒內一律不降雷」。
        /// </summary>
        public ZeusHitOutcome Resolve(ZeusVerdict verdict, float now, bool thunderDriven)
        {
            if (verdict == ZeusVerdict.Ambush && !thunderDriven)
                return ZeusHitOutcome.Ambush;
            return Resolve(verdict, now);
        }

        /// <summary>
        /// 宙斯法則判定之後的處理：正面照舊；偷襲但在冷卻中，回傳 CooldownHit 並發出 <see cref="ThunderCooldownHit"/>
        /// （呼叫端不要降雷、不要動巨人與眷顧）；其餘偷襲回傳 Ambush，由呼叫端 <see cref="Strike(int, float)"/>。
        /// 冷卻中的命中不會延長冷卻。
        /// </summary>
        public ZeusHitOutcome Resolve(ZeusVerdict verdict, float now)
        {
            if (verdict == ZeusVerdict.Fair)
                return ZeusHitOutcome.Fair;
            if (!InCooldown(now))
                return ZeusHitOutcome.Ambush;
            ThunderCooldownHit?.Invoke();
            return ZeusHitOutcome.CooldownHit;
        }

        public void NewNight()
        {
            StrikesTonight = 0;
            struckWithTime = false;
        }
    }
}
