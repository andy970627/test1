/* 開場跟拍校準（2026-11-24，規則角色）
 *
 * 為什麼要有：判定只扣掉瀏覽器回報的 outputLatency，換喇叭或藍牙耳機時，實際延遲可能差上百毫秒，
 *   而腳步、暗號的判定窗只有 ±80 毫秒（STEP_WIN），整局都會踩不準
 *   （docs/design/2026-11-23-competitor-design-review.md 3.1「裝置延遲沒校準」）。
 *
 * 做法：開場請玩家跟著一串拍點敲幾下，量「敲擊時間 − 最近拍點」的差，取中位數當本局偏差。
 *   - 差 > 0：玩家聽到的比時鐘晚（例如藍牙耳機），判定時把按鍵時間往前拉。
 *   - 判定那邊：risset.js 用 actAt − inputOffsetMs ÷ 1000 當按鍵時間（state.inputOffsetMs，預設 0）。
 *
 * 介面約定（名稱不要改，聲音與畫面角色同時在用）：
 *   RissetCalib.estimate(tapTimesSec, beatTimesSec) → { offsetMs, spreadMs, ok, used, medianMs, total }
 *     - tapTimesSec：玩家每一下的時間（秒），和聲音層 calibClicks() 回傳的拍點用同一個時鐘。
 *     - 每下對最近的拍點取差；|差| > 200 毫秒的當離群值剔除。
 *     - 有效 ≥ 5 下才 ok。
 *     - 12/19：有效不夠時，若全部敲擊一致地晚（或早）超過 200 毫秒（離中位數 ±50 毫秒內 ≥ 5 下、達 3/4 以上），
 *       當成穩定的大延遲：ok、medianMs 是實際值、offsetMs 照樣夾 ±150，另帶 tooLarge: true（其他時候沒有這個欄位）。
 *     - medianMs：有效差的中位數（沒夾）；offsetMs：夾在 ±150 毫秒內的中位數。ok 為 false 時 offsetMs 一律 0，
 *       畫面就算忘了看 ok，直接寫進 state.inputOffsetMs 也不會亂偏。
 *     - spreadMs：有效差和中位數的「中位絕對偏差」（一半的敲擊離中位數不超過這麼多毫秒），
 *       用來告訴玩家敲得穩不穩；沒有有效敲擊時是 null。
 *     - used：有效下數；total：收到的有限數值下數。
 *     - 數字四捨五入到 0.1 毫秒。
 *   RissetCalib.apply(tSec, offsetMs) → 校正後的秒數（tSec − offsetMs ÷ 1000）；給還沒走規則判定的地方用（例如畫面自己判的敲暗號）。
 *   RissetCalib.OUTLIER_MS / MAX_MS / MIN_TAPS：200／150／5。
 *
 * 這個值只存這一局，不寫進存檔（下一局、換裝置都要重新量）。
 * 瀏覽器：<script src="calibration.js"> 掛 window.RissetCalib；Node：require('./calibration.js')。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.RissetCalib = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null), function () {
  'use strict';
  const OUTLIER_MS = 200;   // |差| 超過就剔除
  const MAX_MS = 150;       // 偏差上限（夾在 ±150 毫秒）
  const MIN_TAPS = 5;       // 有效下數 ≥ 5 才算數
  const STABLE_MS = 50;     // 12/19 calib-outlier：「穩定的大延遲」一致的範圍（離全部敲擊中位數 ±50 毫秒）
  const STABLE_SHARE = 0.75; // 一致的下數至少要有全部的 3/4

  const r1 = (x) => Math.round(x * 10) / 10;
  const median = (arr) => {
    const s = arr.slice().sort((a, b) => a - b), n = s.length;
    if (!n) return null;
    return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
  };
  const finite = (a) => (Array.isArray(a) ? a.filter((x) => typeof x === 'number' && Number.isFinite(x)) : []);

  /** 已排序的拍點裡，離 t 最近的那一拍（二分搜尋）。 */
  function nearest(sorted, t) {
    let lo = 0, hi = sorted.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (sorted[mid] <= t) lo = mid; else hi = mid;
    }
    return Math.abs(sorted[lo] - t) <= Math.abs(sorted[hi] - t) ? sorted[lo] : sorted[hi];
  }

  function estimate(tapTimesSec, beatTimesSec) {
    const taps = finite(tapTimesSec), beats = finite(beatTimesSec).sort((a, b) => a - b);
    const diffs = [];
    if (beats.length) {
      for (const t of taps) {
        const d = (t - nearest(beats, t)) * 1000;
        if (Math.abs(d) <= OUTLIER_MS + 1e-9) diffs.push(d);
      }
    }
    let used = diffs.length, ok = used >= MIN_TAPS, kept = diffs, tooLarge = false;
    // 12/19 calib-outlier：|差| ≤ 200 的有效下數不夠時，看是不是「穩定但很大」的延遲（藍牙耳機常見 > 200 毫秒）：
    //   全部敲擊對最近拍點的差取中位數 m，離 m ≤ STABLE_MS 的算一致；一致的 ≥ MIN_TAPS 下、且達全部的 STABLE_SHARE 以上，
    //   而且 |m| > OUTLIER_MS → 量得到、tooLarge（offsetMs 照舊夾在 ±MAX_MS，上限不動）。亂敲達不到這麼多一致的下數，照舊失敗。
    if (!ok && beats.length && taps.length) {
      const raw = taps.map((t) => (t - nearest(beats, t)) * 1000);
      const m = median(raw);
      const near = raw.filter((d) => Math.abs(d - m) <= STABLE_MS);
      if (Math.abs(m) > OUTLIER_MS && near.length >= MIN_TAPS && near.length >= STABLE_SHARE * raw.length) {
        kept = near; used = near.length; ok = true; tooLarge = true;
      }
    }
    const med = median(kept);
    const spread = med == null ? null : median(kept.map((d) => Math.abs(d - med)));
    const clamped = med == null ? 0 : Math.max(-MAX_MS, Math.min(MAX_MS, med));
    const out = {
      offsetMs: ok ? r1(clamped) : 0,
      spreadMs: spread == null ? null : r1(spread),
      ok,
      used,
      medianMs: med == null ? null : r1(med),
      total: taps.length,
    };
    if (tooLarge) out.tooLarge = true;   // 只在量到「穩定但超過 200 毫秒」時才有這個欄位（畫面可顯示「延遲過大」；顯示屬畫面工作）
    return out;
  }

  function apply(tSec, offsetMs) {
    const o = typeof offsetMs === 'number' && Number.isFinite(offsetMs) ? Math.max(-MAX_MS, Math.min(MAX_MS, offsetMs)) : 0;
    return tSec - o / 1000;
  }

  return { estimate, apply, OUTLIER_MS, MAX_MS, MIN_TAPS, STABLE_MS, STABLE_SHARE };
});
