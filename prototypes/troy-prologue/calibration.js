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
 *   RissetCalib.estimate(tapTimesSec, beatTimesSec, opts?) → { offsetMs, spreadMs, ok, used, medianMs, total }
 *     - tapTimesSec：玩家每一下的時間（秒），和聲音層 calibClicks() 回傳的拍點用同一個時鐘。
 *     - 每下對最近的拍點取差，找最擠的一群（±80 毫秒內）；這群 ≥ 5 下、而且佔全部敲擊七成以上才 ok（2027-01-01，亂敲過不了）。
 *     - 第三個參數 { pool: true }：把前幾次重敲的敲擊和拍點接起來一起算，門檻改成六成、≥ 9 下。
 *     - medianMs：這群的中位數（沒夾）；offsetMs：夾在 ±150 毫秒內。ok 為 false 時 offsetMs 一律 0，
 *       畫面就算忘了看 ok，直接寫進 state.inputOffsetMs 也不會亂偏。
 *     - tooLarge: true：敲得穩，但 |medianMs| > 150，修不完（其他時候沒有這個欄位）。畫面要提醒，不能說已校準。
 *     - spreadMs：這群和中位數的「中位絕對偏差」（一半的敲擊離中位數不超過這麼多毫秒）；沒有敲擊時是 null。
 *     - used：這群的下數；total：收到的有限數值下數。
 *     - 數字四捨五入到 0.1 毫秒。
 *   RissetCalib.apply(tSec, offsetMs) → 校正後的秒數（tSec − offsetMs ÷ 1000）；給還沒走規則判定的地方用（例如畫面自己判的敲暗號）。
 *   RissetCalib.MAX_MS / MIN_TAPS：150／5。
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
  const MAX_MS = 150;       // 偏差上限（夾在 ±150 毫秒）
  const MIN_TAPS = 5;       // 同一群至少 5 下才算數
  // 2027-01-01 亂敲不能過（使用者選「兩個都補」）。數字由 tools/telemetry/calib-sim.js 掃出來：擋得住亂敲，又少誤擋節奏感一般的人
  const STEADY_MS = 80, STEADY_SHARE = 0.7;                 // 一次：七成以上的敲擊擠在 ±80 毫秒內
  const POOL_SHARE = 0.6, POOL_TAPS = 9;                    // 重敲時把前幾次合起來看：下數多了，可以放寬而不放過亂敲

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

  /** 拍距（毫秒）：相鄰拍點間隔的中位數；只有一拍時回 0（不繞回）。 */
  function periodMs(beats) {
    const gaps = [];
    for (let i = 1; i < beats.length; i++) if (beats[i] - beats[i - 1] > 1e-6) gaps.push((beats[i] - beats[i - 1]) * 1000);
    return median(gaps) || 0;
  }

  function estimate(tapTimesSec, beatTimesSec, opts) {
    const taps = finite(tapTimesSec), beats = finite(beatTimesSec).sort((a, b) => a - b);
    const pool = !!(opts && opts.pool), share = pool ? POOL_SHARE : STEADY_SHARE, min = pool ? POOL_TAPS : MIN_TAPS;
    const P = periodMs(beats), wrap = (x) => (P ? x - P * Math.round(x / P) : x);
    const raw = beats.length ? taps.map((t) => (t - nearest(beats, t)) * 1000) : [];
    // 找最擠的一群：以每一下為中心，差在 ±80 毫秒內的算同一群（晚 300 和早 300 在一圈上是同一個位置，所以繞回來比）
    let kept = [];
    for (const d of raw) {
      const near = raw.map((x) => d + wrap(x - d)).filter((x) => Math.abs(x - d) <= STEADY_MS + 1e-9);
      if (near.length > kept.length) kept = near;
    }
    const m = median(kept), med = m == null ? null : wrap(m), used = kept.length;
    const ok = used >= min && used >= share * taps.length;
    const spread = med == null ? null : median(kept.map((d) => Math.abs(d - m)));
    const out = {
      offsetMs: ok ? r1(Math.max(-MAX_MS, Math.min(MAX_MS, med))) : 0,
      spreadMs: spread == null ? null : r1(spread),
      ok,
      used,
      medianMs: med == null ? null : r1(med),
      total: taps.length,
    };
    if (ok && Math.abs(med) > MAX_MS + 1e-6) out.tooLarge = true;   // 敲得穩，但差得比修正上限多：畫面不能說「已校準」
    return out;
  }

  function apply(tSec, offsetMs) {
    const o = typeof offsetMs === 'number' && Number.isFinite(offsetMs) ? Math.max(-MAX_MS, Math.min(MAX_MS, offsetMs)) : 0;
    return tSec - o / 1000;
  }

  return { estimate, apply, MAX_MS, MIN_TAPS, STEADY_MS, STEADY_SHARE, POOL_SHARE, POOL_TAPS };
});
