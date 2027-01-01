// 12/24 格子傳聲（feat-soundviz.js）：純函式檢查。預設只開格子傳聲、網址能全關；波的半徑照規則真的傳得到的距離；不閃。
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), path = require('path');
const { parseOn, waveSpec, DEFAULT_ON, WAVE_V, NW } = require('./feat-soundviz.js')._t;
const Rules = require('./risset.js');
const src = fs.readFileSync(path.join(__dirname, 'feat-soundviz.js'), 'utf8');
const T = Object.assign({}, Rules.T, { STEP_MODE: 'manual' });   // 整關頁面的走法
const ev = (a, o) => Object.assign({ type: 'sfx', a }, o);

test('預設只開格子傳聲；?sv=0 全關；帶字母就照網址；亂字不算', () => {
  assert.strictEqual(DEFAULT_ON, 'b');
  assert.strictEqual(parseOn(null), 'b');
  assert.strictEqual(parseOn('0'), '');
  assert.strictEqual(parseOn('bde'), 'bde');
  assert.strictEqual(parseOn('xyz9'), '');
});
test('踩歪的波傳到規則的耳朵半徑；亂按更遠；蹲著等比例縮', () => {
  const loud = waveSpec(ev('step_loud'), T), mash = waveSpec(ev('step_loud', { mash: true }), T), crouch = waveSpec(ev('step_loud', { crouch: true }), T);
  assert.strictEqual(loud.r, T.MANUAL_STEP_R);
  assert.ok(mash.r >= loud.r);
  assert.ok(Math.abs(crouch.r - T.MANUAL_STEP_R * T.CROUCH_R / T.MOVES_STEP_R) < 1e-9 && crouch.r < loud.r);
  assert.strictEqual(waveSpec(ev('step_loud'), Object.assign({}, T, { STEP_MODE: 'glide' })).r, T.STEP_R);
});
test('跑步、弄出聲響、喊人各用自己的距離；被鼓蓋住的不畫', () => {
  assert.strictEqual(waveSpec(ev('run_step', { masked: false }), T).r, T.RUN_R);
  assert.strictEqual(waveSpec(ev('run_step', { masked: true }), T), null);
  assert.strictEqual(waveSpec(ev('noise', { masked: false }), T).r, T.NOISE_R);
  assert.strictEqual(waveSpec(ev('noise', { masked: true }), T), null);
  assert.strictEqual(waveSpec(ev('hunt_call'), T).r, T.HUNT_CALL_R);
});
test('踩準的波小而淡，比踩歪不顯眼；減少動態時不畫', () => {
  const ok = waveSpec(ev('step_masked'), T), loud = waveSpec(ev('step_loud'), T);
  assert.ok(ok.r < loud.r && ok.k < loud.k);
  assert.strictEqual(waveSpec(ev('step_masked'), T, true), null);
  assert.ok(waveSpec(ev('step_loud'), T, true));
});
test('不是聲音的事件不畫；沒有常數時也不會壞', () => {
  assert.strictEqual(waveSpec({ type: 'msg', a: 'step_loud' }, T), null);
  assert.strictEqual(waveSpec(ev('breath_in'), T), null);
  assert.ok(waveSpec(ev('step_loud'), {}).r > 0);
});
test('光敏：亮帶只往外走一次、同時最多 8 個波；程式裡沒有來回閃的寫法', () => {
  assert.ok(WAVE_V > 0 && NW <= 8);
  assert.ok(!/Math\.sin\(|performance\.now\(\) *\//.test(src));   // 沒有用正弦或時間做明暗來回
});
