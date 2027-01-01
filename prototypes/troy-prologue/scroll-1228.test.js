// 回紋帶一格一拍（feat-scroll.js，12/28、1/1）：拿真的規則時鐘跑，量花有沒有準時、有沒有倒退、每秒最多走幾格。
const test = require('node:test'), assert = require('node:assert/strict');
const R = require('./risset.js');
require('./feat-scroll.js');
const S = globalThis.TroyFeatures.scroll._t, DT = 1 / 60;

// 1/1 小節制：一格一拍
function barGame() {
  const g = R.createLevel({ startZone: 3 }); g.step(0, { start: true });
  g.setRhythm({ steady: true, push: 'dist', bar: true, ret: false }); return g;
}
const LAG = .2;
test('一格一拍：聽到拍點時格子剛好到位，花在最響一擊到中央，不倒退、不跳格', () => {
  const g = barGame(), st = S.newState(); let prev = null, beats = 0, hits = 0;
  for (let t = DT; t < 60 && g.phase === 'play'; t += DT) {
    g.step(t, {}); const h = t - LAG, b = R.barInfo(h, g); if (!b || h < 1) continue;
    const blind = R.blindWindows(h, h + 1e-3, g).some(w => h + 1e-4 >= w.from && h < w.to), s0 = st.s;
    S.barStep(st, b, g.cycle.t0, blind, 17, DT);
    if (prev) {
      assert.ok(st.s >= s0 - 1e-9, '倒退 ' + t); assert.ok((st.s - s0) / DT < 3.1, '太快 ' + ((st.s - s0) / DT).toFixed(2));
      if (b.beat !== prev.beat) { beats++; assert.ok(Math.abs(st.s - Math.round(st.s)) < 1e-6); if (b.beat === 1) { hits++; assert.ok(blind, '花到中央時不是最響一擊'); assert.ok(st.roses.includes(Math.round(st.s))); } }
    }
    prev = b;
  }
  assert.ok(beats > 50 && hits >= 3, beats + ' 拍、' + hits + ' 次');
});
test('一格一拍：16、8、4 拍速度一樣，只有花的間隔變；換檔時過去的花和下一朵都不搬家', () => {
  const st = S.newState(), P = .75, lens = [16, 8, 4, 4, 16]; let from = 0;
  for (const len of lens) {
    const before = st.hits && st.hits.slice();
    for (let i = 0; i < len; i++) for (const frac of [0, .5, .9]) {
      S.barStep(st, { beat: i + 1, len, start: from * P, period: P, frac }, 0, i === 0, 17, DT);
      const ahead = st.roses.filter(j => j > st.n);
      assert.equal(ahead[0], from + len); for (let q = 1; q < ahead.length; q++) assert.equal(ahead[q] - ahead[q - 1], len);
    }
    if (before) for (const j of before) if (j >= st.n - 17) assert.ok(st.hits.includes(j));
    from += len;
  }
});
test('一格一拍：被追每 4 拍也有最響一擊，花照樣在', () => {
  const g = barGame(); let n = 0, was = false;
  for (let t = DT; t < 40 && g.phase === 'play'; t += DT) { g.step(t, {}); if (t > 15) g.hunted = true;
    const b = R.barInfo(t, g); if (g.hunted && b && b.len === 4) { const on = R.blindWindows(t, t + 1e-6, g).some(w => t >= w.from && t < w.to); if (on && !was) { n++; assert.equal(b.beat, 1); } was = on; } }
  assert.ok(n >= 2, '只有 ' + n + ' 次');
});
