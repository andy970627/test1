// 12/25 石柱與台座造型（使用者選 A1，feat-stone.js）：預設開、?stone=old 退回；零件分類照約定。
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
const load = (search) => { const w = {}; w.window = w; w.location = { search }; w.URLSearchParams = URLSearchParams; vm.runInNewContext(read('feat-stone.js'), w); return w.TroyStone; };
const mesh = (type, p, c, ped) => ({ geometry: { type, parameters: p }, material: { color: { getHex: () => c } }, userData: ped ? { ped } : {} });
const A3 = { C_WALL: 0xf26b2a, C_LINE: 0x120804, C_WOOD: 0xb9542a };

test('預設開；?stone=old 退回原本的，主檔這時當作沒有', () => {
  assert.deepEqual(['', '?stone=1', '?stone=old', '?stone=0'].map((q) => load(q).on), [true, true, false, false]);
  assert.match(read('index.html'), /const STONE = window\.TroyStone && TroyStone\.on \? TroyStone : null;/);
});
test('只有牆留磚縫；石柱、台座、台階有自己的刻線，鐵件沒有', () => {
  const L = load(''), k = (...a) => L.kind(mesh(...a));
  assert.equal(k('CylinderGeometry', { height: 6.2, radialSegments: 10 }, 0x8a8272), 'col');
  assert.equal(k('CylinderGeometry', { height: 1, radialSegments: 3 }, 0x7a7262), 'plain', '三角山牆不是石柱');
  assert.equal(k('BoxGeometry', { height: 1.4 }, 0x6a6052, true), 'ped');
  assert.equal(k('BoxGeometry', { height: .25 }, 0x5a5a60), 'iron');
  assert.equal(k('BoxGeometry', { height: 4 }, 0x3c3833), 'brick');
  assert.deepEqual(['col', 'ped', 'step', 'iron', 'plain', 'brick'].map((x) => !!L.glsl(x, A3)), [true, true, true, false, false, false]);
});
