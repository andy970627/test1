'use strict';
// 開場校準的模擬（2027-01-01）：亂敲會不會過、節奏感普通的人會不會被誤擋、延遲太大會不會照樣說已校準。模擬不是真人。
// 執行：node tools/telemetry/calib-sim.js [每種次數，預設 5000]
const C = require('../../prototypes/troy-prologue/calibration.js');
const P = 0.6, N = 8;   // 遊戲的校準：拍距 0.6 秒、8 下
let s = 1;
const U = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const G = () => Math.sqrt(-2 * Math.log(1 - U())) * Math.cos(2 * Math.PI * U());
const beatsAt = (t0) => Array.from({ length: N }, (_, i) => t0 + i * P);
/** 人：晃動 sd 毫秒；slip＝手滑（隨便敲）的比例、也是漏敲的比例；lat＝裝置延遲。人習慣早敲約 25 毫秒。 */
const human = (sd, slip, lat) => { const bias = -25 + 15 * G(); return (b) => b.filter(() => U() >= slip).map((t) => t + (U() < slip ? (U() - 0.5) * P : (lat + bias + sd * G()) / 1000)); };
const random = (n) => () => (b) => Array.from({ length: n }, () => b[0] - P / 2 + U() * N * P);
const mash = (gap) => () => (b) => { const r = []; let t = b[0] - P / 2 + U() * gap; while (t < b[N - 1] + P / 2) { r.push(t); t += gap * (1 + 0.08 * G()); } return r; };
/** 照畫面的流程敲到過或敲滿 tries 次：先看這一次，沒過再把前幾次合起來看。回傳 {n, est}，沒過 est 為 null */
function play(make, tries) {
  const tap = make(), T = [], B = [];
  for (let n = 1; n <= tries; n++) {
    const b = beatsAt(n * 20), t = tap(b); T.push(...t); B.push(...b);
    let e = C.estimate([...t].sort((x, y) => x - y).slice(0, N), b); if (t.length < N || !e.ok || e.used < N - 1) e = C.estimate(t, b);   // 敲滿 N 下先看一次（八下有七下齊就收），不行再看整段
    if (!e.ok && n > 1) e = C.estimate(T, B, { pool: true });
    if (e.ok) return { n, est: e };
  }
  return { n: tries, est: null };
}
function rates(make, K) {
  let one = 0, two = 0, three = 0, far = 0;
  for (let i = 0; i < K; i++) { const r = play(make, 3); if (!r.est) continue; three++; if (r.n <= 2) two++; if (r.n === 1) { one++; if (r.est.tooLarge) far++; } }
  return { one: one / K, two: two / K, three: three / K, far: far / K };
}
const CASES = {
  '敲得穩（晃動 25 毫秒）': () => human(25, 0.02, 40), '一般（40）': () => human(40, 0.04, 40), '節奏感較差（60）': () => human(60, 0.06, 40), '很差（80）': () => human(80, 0.08, 40),
  '亂敲 8 下': random(8), '亂敲 12 下': random(12), '每秒連打 4 下': mash(0.25), '每秒連打 2.2 下': mash(0.45),
  '一般，延遲 100': () => human(40, 0.04, 100), '一般，延遲 150': () => human(40, 0.04, 150), '一般，延遲 250（藍牙）': () => human(40, 0.04, 250), '較差，延遲 250': () => human(60, 0.06, 250),
};
module.exports = { rates, CASES, seed: (n) => { s = n; } };
if (require.main === module) {
  const K = +process.argv[2] || 5000, p = (x) => (100 * x).toFixed(1).padStart(5) + '%';
  console.log('一次就過｜兩次內過｜三次內過｜第一次就提醒延遲太大');
  for (const k in CASES) { const r = rates(CASES[k], K); console.log([p(r.one), p(r.two), p(r.three), p(r.far)].join('｜'), k); }
}
