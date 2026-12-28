// 回紋帶往前捲（feat-scroll.js，12/28）：拿真的規則時鐘跑，量花有沒有準時、有沒有倒退、每秒最多換幾格。
const test = require('node:test'), assert = require('node:assert/strict');
const R = require('./risset.js');
require('./feat-scroll.js');
const S = globalThis.TroyFeatures.scroll._t, DT = 1 / 60;

/** 假時鐘：每圈長度 Tof(t)，最響一擊開始後 0.6 秒是掩護窗。回傳每一幀的紀錄。 */
function run(Tof, secs, { mul = 1, hunted = () => false } = {}) {
  const st = S.newState(), out = []; let p = 0, T = Tof(0), start = 0;
  for (let t = 0; t < secs; t += DT) {
    T += Math.max(-T * .2 * DT, Math.min(T * .2 * DT, Tof(t) - T));      // 和規則一樣：每秒最多變 20%
    p += DT / T; if (p >= 1) { p -= 1; start = t; }
    const s0 = st.s, blind = t - start < .6;
    S.step(st, { t, blind, blindFrom: t + (1 - p) * T, T, hunted: hunted(t), mul }, DT);
    out.push({ t, ds: st.s - s0, v: st.v, blind, first: blind && start === t, rose: st.rose, s: st.s, hold: st.hold });
  }
  return out;
}
const WORLD = { 平靜: () => 12, 中間: () => 7, 起疑: () => 4, 忽近忽遠: t => (Math.floor(t / 9) % 2 ? 4 : 12), 慢慢靠近: t => Math.max(4, 12 - t / 6) };

for (const [name, Tof] of Object.entries(WORLD)) for (const mul of [1, S.C.HALF]) {
  test(`${name}、速度 ×${mul}：花在最響一擊準時到中央、停住、不倒退、每秒不超過 ${S.C.VMAX} 格`, () => {
    const L = run(Tof, 90, { mul }); let hits = 0;
    for (const f of L) {
      assert.ok(f.ds >= -1e-9, '倒退了 ' + f.t);
      if (!f.blind) assert.ok(f.v <= S.C.VMAX + 1e-9);
      if (f.first && f.t > 1) { hits++; assert.ok(Math.abs(f.rose - f.s) < .3, `第 ${f.t.toFixed(1)} 秒最響一擊時花還差 ${(f.rose - f.s).toFixed(2)} 格`); }
    }
    assert.ok(hits >= 5);
    for (let i = 60; i < L.length; i++) if (L[i].blind && L[i - 6].blind) assert.equal(L[i].ds, 0, '掩護窗裡應該停住');
  });
}
test('一圈裡越捲越快：後段明顯比前段快', () => {
  const L = run(() => 8, 40).filter(f => !f.blind && f.t > 16 && f.t < 24);
  const a = L.slice(5, 65), b = L.slice(-60), m = q => q.reduce((s, f) => s + f.v, 0) / q.length;
  assert.ok(m(b) / m(a) > 1.5, (m(b) / m(a)).toFixed(2));
});
test('被追時一直捲、沒有花、不停；甩掉後花會回來', () => {
  const L = run(() => 3, 40, { hunted: t => t > 10 && t < 25 });
  for (const f of L) if (f.t > 10.1 && f.t < 24.9) { assert.equal(f.rose, null); assert.ok(f.ds > 0); }
  assert.ok(L.some(f => f.t > 26 && f.first && Math.abs(f.rose - f.s) < .3));
});
test('接真的規則：站著不動跑 60 秒，花每次都準時', () => {
  const g = R.createLevel({ startZone: 3 }), st = S.newState(); let was = true, hits = 0;
  g.step(0, { start: true });
  for (let t = DT; t < 60 && !g.hunted && g.phase === 'play'; t += DT) {
    g.step(t, {});
    const c = g.cycle, first = c.blind && !was; was = c.blind;
    S.step(st, { t, blind: c.blind, blindFrom: c.blindFrom, T: c.T, hunted: false }, DT);
    if (first && t > 1) { hits++; assert.ok(Math.abs(st.rose - st.s) < .3, `第 ${t.toFixed(1)} 秒差 ${(st.rose - st.s).toFixed(2)} 格`); }
  }
  assert.ok(hits >= 2, '只遇到 ' + hits + ' 次最響一擊');
});
