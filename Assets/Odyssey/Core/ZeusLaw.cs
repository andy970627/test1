namespace Odyssey.Core
{
    /// <summary>宙斯法則的判定：正面出手（Fair）或偷襲（Ambush）。</summary>
    public enum ZeusVerdict { Fair, Ambush }

    /// <summary>
    /// 宙斯的法則（規格第 31 節 B）：巨人只有在「剛聽到你、並且正循著那個聲音找」時出手才算公平；
    /// 禱告、吃人、守石，或超過 3 秒沒聽過你，就是偷襲，宙斯會降雷；雷鳴定身與之後的衝刺中出手也算偷襲。
    /// </summary>
    public static class ZeusLaw
    {
        /// <summary>聽到玩家聲音後多少秒內算「剛聽到」（含）。</summary>
        public const float HeardWindow = 3f;

        /// <summary>直接用巨人現在的狀態判定（遊戲端用這個，免得漏傳雷鳴旗標）。</summary>
        public static ZeusVerdict Judge(CyclopsBrain brain, bool lawOn) =>
            Judge(brain.State, brain.HoldingBoulder, brain.SecondsSinceHeardPlayer, brain.TargetIsPlayerSound, lawOn, brain.ThunderDriven);

        /// <summary>
        /// thunderDriven：雷鳴定身中或雷鳴後的衝刺中（<see cref="CyclopsBrain.ThunderDriven"/>）。
        /// 那是宙斯的懲罰讓他衝過來，不是循著你的聲音：一律算偷襲，偷襲後補打不能贖回（期末修正總表 #2）。
        /// </summary>
        public static ZeusVerdict Judge(CyclopsState state, bool holdingBoulder, float secondsSinceHeardPlayer, bool targetIsPlayerSound, bool lawOn, bool thunderDriven)
        {
            if (lawOn && thunderDriven)
                return ZeusVerdict.Ambush;
            return Judge(state, holdingBoulder, secondsSinceHeardPlayer, targetIsPlayerSound, lawOn);
        }

        public static ZeusVerdict Judge(CyclopsState state, bool holdingBoulder, float secondsSinceHeardPlayer, bool targetIsPlayerSound, bool lawOn)
        {
            if (!lawOn)
                return ZeusVerdict.Fair;
            if (holdingBoulder || secondsSinceHeardPlayer > HeardWindow)
                return ZeusVerdict.Ambush;
            switch (state)
            {
                case CyclopsState.Investigate:
                case CyclopsState.Search:
                case CyclopsState.Throw:
                    return targetIsPlayerSound ? ZeusVerdict.Fair : ZeusVerdict.Ambush;
                case CyclopsState.Stagger:
                    return ZeusVerdict.Fair;
                default:
                    return ZeusVerdict.Ambush;
            }
        }
    }
}
