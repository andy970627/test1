/* 開場跟拍校準（2026-11-24，規則角色）
 *
 * 為什麼要有：判定只扣掉瀏覽器回報的 outputLatency，換喇叭或藍牙耳機時，實際延遲可能差上百毫秒，
 *   而腳步、暗號的判定窗只有 ±80 毫秒（STEP_WIN），整局都會踩不準
 *   （docs/design/2026-11-23-competitor-design-review.md 3.1「裝置延遲沒校準」）。
 *
 * 做法：開場請玩家跟著一串拍點敲幾下，量「敲擊時間 − 最近拍點」的差，取中位數當本局偏差。
 *   12/08（#12）：離群值改成「離全部差的中位數超過 200 毫秒」才剔除。以前用「|差| > 200」，延遲大（藍牙耳機）時
 *   偏晚那一側被剔掉，中位數算低（真實 190 算成 167.5）；延遲超過約 200 毫秒時整批剔光，ok:false，玩家不知道為什麼。
 *   - 差 > 0：玩家聽到的比時鐘晚（例如藍牙耳機），判定時把按鍵時間往前拉。
 *   - 判定那邊：risset.js 用 actAt − inputOffsetMs ÷ 1000 當按鍵時間（state.inputOffsetMs，預設 0）。
 *
 * 介面約定（名稱不要改，聲音與畫面角色同時在用）：
 *   RissetCalib.estimate(tapTimesSec, beatTimesSec) → { offsetMs, spreadMs, ok, used, medianMs, total }
 *     - tapTimesSec：玩家每一下的時間（秒），和聲音層 calibClicks() 回傳的拍點用同一個時鐘。
 *     - 每下對最近的拍點取差；離所有差的中位數超過 200 毫秒的當離群值剔除，剩下的再取一次中位數。
 *     - 有效 ≥ 5 下才 ok。
 *     - medianMs：有效差的中位數（沒夾）；offsetMs：夾在 ±MAX_MS 內的中位數。ok 為 false 時 offsetMs 一律 0，
 *       畫面就算忘了看 ok，直接寫進 state.inputOffsetMs 也不會亂偏。
 *     - spreadMs：有效差和中位數的「中位絕對偏差」（一半的敲擊離中位數不超過這麼多毫秒），
 *       用來告訴玩家敲得穩不穩；沒有有效敲擊時是 null。
 *     - used：有效下數；total：收到的有限數值下數。
 *     - clamped：ok 而且中位數超過上限、offsetMs 被截掉時為 true（畫面據此告訴玩家只補到上限）。
 *     - 數字四捨五入到 0.1 毫秒。
 *   RissetCalib.apply(tSec, offsetMs) → 校正後的秒數（tSec − offsetMs ÷ 1000）；給還沒走規則判定的地方用（例如畫面自己判的敲暗號）。
 *   RissetCalib.OUTLIER_MS / MAX_MS / MIN_TAPS：200／規則的 INPUT_OFFSET_MAX_MS（risset.js，目前 150）／5。
 *     MAX_MS 是用到時才讀 RissetRules（瀏覽器全域，或 Node 的 require('./risset.js')），所以要和 risset.js 一起載入，哪個先載入都可以。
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
  const OUTLIER_MS = 200;   // 離中位數超過就剔除
  const MIN_TAPS = 5;       // 有效下數 ≥ 5 才算數
  /** 偏差上限（毫秒）：規則 risset.js 的 INPUT_OFFSET_MAX_MS，這裡不另寫一份。 */
  function maxMs() {
    let R = typeof RissetRules !== 'undefined' ? RissetRules : null;   // eslint-disable-line no-undef
    if (!R && typeof require === 'function') R = require('./risset.js');
    if (!R || typeof R.INPUT_OFFSET_MAX_MS !== 'number') throw new Error('calibration.js 要和 risset.js 一起載入（讀 INPUT_OFFSET_MAX_MS）');
    return R.INPUT_OFFSET_MAX_MS;
  }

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
    const raw = beats.length ? taps.map((t) => (t - nearest(beats, t)) * 1000) : [];
    const center = median(raw);
    const diffs = center == null ? [] : raw.filter((d) => Math.abs(d - center) <= OUTLIER_MS + 1e-9);
    const used = diffs.length, ok = used >= MIN_TAPS;
    const med = median(diffs);
    const spread = med == null ? null : median(diffs.map((d) => Math.abs(d - med)));
    const MAX = maxMs();
    const off = med == null ? 0 : Math.max(-MAX, Math.min(MAX, med));
    return {
      offsetMs: ok ? r1(off) : 0,
      spreadMs: spread == null ? null : r1(spread),
      ok,
      used,
      medianMs: med == null ? null : r1(med),
      total: taps.length,
      clamped: ok && Math.abs(med) > MAX + 1e-9,
    };
  }

  function apply(tSec, offsetMs) {
    const MAX = maxMs();
    const o = typeof offsetMs === 'number' && Number.isFinite(offsetMs) ? Math.max(-MAX, Math.min(MAX, offsetMs)) : 0;
    return tSec - o / 1000;
  }

  return { estimate, apply, OUTLIER_MS, MIN_TAPS, get MAX_MS() { return maxMs(); } };
});
