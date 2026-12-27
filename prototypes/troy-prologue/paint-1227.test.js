// 12/27 畫面質感試做（feat-paint.js）：預設關、點名開哪幾項、離牆距離圖算得對、暗邊不會暗到像藏身處。
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
const load = (search) => { const w = {}; w.window = w; w.location = { search }; w.URLSearchParams = URLSearchParams; vm.runInNewContext(read('feat-paint.js'), w); return w.TroyPaint; };
const st = (s) => { const P = load(s); return [P.on, P.state.noise, P.state.ao, P.state.spark]; };

test('質感試做：沒帶參數或 0 是關的，材質原樣還回去', () => {
  for (const s of ['?map=final&art=3', '?paint=0', '?paint=']) assert.deepStrictEqual(st(s), [false, false, false, false], s);
  const old = () => {}, m = { onBeforeCompile: old, userData: {} };
  assert.strictEqual(load('').wrap(m, { floor: true }), m); assert.strictEqual(m.onBeforeCompile, old);
});
test('質感試做：1 全開，可以點名只開幾項', () => {
  assert.deepStrictEqual(st('?paint=1'), [true, true, true, true]); assert.deepStrictEqual(st('?paint=on'), [true, true, true, true]);
  assert.deepStrictEqual(st('?paint=ao,spark'), [true, false, true, true]);
});
test('質感試做：離牆距離圖，牆裡是 0、旁邊照公尺數、遠處封頂', () => {
  const D = load('').distMap([{ x0: 4, z0: 4, x1: 6, z1: 6 }], { w: 12, h: 10 }), at = (x, z) => D.data[Math.floor((z + 2) * 6) * D.w + Math.floor((x + 2) * 6)] / 255 * 1.5;
  assert.strictEqual(at(5, 5), 0); assert.ok(Math.abs(at(6.58, 5) - .58) < .02, String(at(6.58, 5))); assert.strictEqual(at(11, 9), 1.5);
});
test('質感試做：暗邊最多暗到六成，不會和全黑的藏身處混在一起', () => assert.ok(Math.min(...load('').AO) >= .6));
test('質感試做：主檔只在開著時才接材質', () => {
  const h = read('index.html'); assert.match(h, /const PAINT = window\.TroyPaint && TroyPaint\.on \? TroyPaint : null/);
  assert.strictEqual((h.match(/PAINT\.(wrap|bake)\(/g) || []).length, (h.match(/if \(PAINT\) PAINT\.(wrap|bake)\(/g) || []).length);
});
