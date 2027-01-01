// 12/28 無限錯覺試驗場的量測：四種組合 × 四種踩法，看踩準比例、一圈多長、動靜多高。只能比高低，不是真人過關率。
// 用法：node tools/telemetry/illu-sim.js [每種幾局，預設 12]。測試 illusion-1228.test.js 也用這裡的 play()。
'use strict';
const path = require('path');
const P = path.join(__dirname, '../../prototypes/troy-prologue');
const R = require(path.join(P, 'risset.js')), LV = require(path.join(P, 'level-troy-final.js'));
// 和整關網頁相同的走法開關（index.html newGame）
const FULL = { TERRAIN_MODE: 'open', STEP_MODE: 'manual', MANUAL_TRIGGER: 'light', HUNT_MODE: 'mgs', HOP_MODE: true, HOP_HUNT_ONLY: true, MANUAL_MASH: true, GATE_MODE: 'hits', HUNT_NO_RUN: true, HUNT_HOLD_WALK: true, FEET_MODE: true };
const SETS = [['1 現況', false, 'dist'], ['2 只換加速來源', false, 'stir'], ['3 只踩穩鼓', true, 'dist'], ['4 兩個都換', true, 'stir']];
// 1/1 小節制：另外放，原本四種的清單與按鍵不動
const BAR = ['6 小節制', true, 'dist', true], BACK = ['7 回到你的速度', true, 'stir', true, true];

function make(set, seed, T) {
  const g = R.createLevel({ seed, lab: 'illu', level: R.resolveLevel(LV), startZone: 2, T: Object.assign({}, FULL, { STEADY_MODE: set[1], PACE_BY: set[2], BAR_MODE: !!set[3], BAR_RETURN: !!set[4] }, T) });
  g.step(0, {}); return g;
}
/** who：{sigma} 對準下一個踩得到的拍再加誤差；{rate} 每秒亂按幾下。near＝衛兵固定在幾公尺外背對你（量測用，null＝走開）。 */
function play(set, who, o) {
  o = Object.assign({ secs: 40, seed: 1, near: null, T: null }, o);
  const g = make(set, o.seed, o.T); if (o.near == null) g.labIllu({ guard: false });
  const rng = R.mulberry32(o.seed * 97 + 5), gauss = () => Math.sqrt(-2 * Math.log(Math.max(1e-12, rng()))) * Math.cos(2 * Math.PI * rng());
  const q = g.guards.find((x) => x.active), out = { T: 0, stir: 0, drive: 0, n: 0, ok: 0, frames: 0, phase: 'play' };
  let foot = 'R', last = -9, press = null, dir = 1, t = 0;
  const next = () => {
    if (who.rate) return last + (0.6 + 0.8 * rng()) / who.rate;
    const b = R.maskBeats(Math.max(t, last + 0.34), t + 3, g)[0];
    return b ? b.t + gauss() * who.sigma : null;
  };
  for (let i = 0; i < o.secs * 60 && g.phase === 'play'; i++) {
    t += 1 / 60;
    if (q && o.near != null) { q.x = g.player.x + o.near; q.z = g.player.z; q.yaw = R.yawTo(1, 0); }
    if (g.player.x > 25) dir = -1; if (g.player.x < 19.5) dir = 1;
    if (press == null) press = next();
    const inp = { mx: dir, mz: 0 };
    if (press != null && t >= press) { foot = foot === 'L' ? 'R' : 'L'; inp.foot = foot; inp.footAt = t; last = t; press = null; }
    g.step(t, inp);
    if (o.near != null && g.hunted) break;   // 衛兵距離的組合只看被追以前（被追一律最急，會混進別的規則）
    if (t > 8) { out.frames++; out.T += g.cycle.T; out.stir += g.stir.v; out.drive += g.drive; }
  }
  out.phase = g.phase; out.n = g.illuInfo.n; out.ok = g.illuInfo.ok; out.end = g.stir.v;
  for (const k of ['T', 'stir', 'drive']) out[k] /= Math.max(1, out.frames);
  out.hit = out.ok / Math.max(1, out.n); return out;
}
const WHO = { '踩得準（誤差 0.03 秒）': { sigma: 0.03 }, '一般（誤差 0.08 秒）': { sigma: 0.08 }, '每秒亂按 3 下': { rate: 3 }, '每秒亂按 6 下': { rate: 6 } };
module.exports = { SETS, BAR, BACK, WHO, play, make };

if (require.main === module) {
  const N = Math.max(1, +process.argv[2] || 12);
  console.log('| 組合 | 踩法 | 踩準 | 平均一圈（秒） | 平均動靜 |\n|---|---|---|---|---|');
  for (const s of [...SETS, BAR, BACK]) for (const [name, who] of Object.entries(WHO)) {
    const a = { hit: 0, T: 0, stir: 0 }; let m = 0;
    for (let i = 0; i < N; i++) {
      const r = play(s, who, { seed: i + 1, near: s[2] === 'dist' ? 6 : null });
      if (!r.frames) continue;   // 八秒內就被追的那局不算
      m++; for (const k in a) a[k] += r[k];
    }
    if (!m) { console.log(`| ${s[0]} | ${name} | 量不到：每局 8 秒內就被追 | — | — |`); continue; }
    for (const k in a) a[k] /= m;
    if (m < N) console.error(`${s[0]}／${name}：只有 ${m}／${N} 局撐過 8 秒沒被追`);
    console.log(`| ${s[0]} | ${name} | ${Math.round(a.hit * 100)}% | ${a.T.toFixed(1)} | ${s[2] === 'stir' ? Math.round(a.stir * 100) + '%' : '—'} |`);
  }
}
