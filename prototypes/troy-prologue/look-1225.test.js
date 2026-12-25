// 12/25 石柱與選單暫選版（?look=1，feat-look.js）：沒帶參數不能動到畫面；零件分類、切換照約定。
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
const load = (search) => { const w = {}; w.window = w; w.location = { search }; w.URLSearchParams = URLSearchParams; vm.runInNewContext(read('feat-look.js'), w); return w; };
const mesh = (type, p, c, ped) => ({ geometry: { type, parameters: p }, material: { color: { getHex: () => c } }, userData: ped ? { ped } : {} });
const A3 = { C_WALL: 0xf26b2a, C_LINE: 0x120804, C_WOOD: 0xb9542a };

test('沒帶 ?look 就是關的；?look=1 先看新的、?look=old 先看舊的', () => {
  assert.equal(load('').TroyLook.on, false);
  assert.equal(load('?look=0').TroyLook.on, false);
  assert.deepEqual(['?look=1', '?look=old'].map((q) => { const L = load(q).TroyLook; return [L.on, L.isNew]; }), [[true, true], [true, false]]);
  assert.match(read('index.html'), /const LOOK = window\.TroyLook && TroyLook\.on \? TroyLook : null;/);
});
test('只有牆留磚縫；石柱、台座、台階有自己的刻線，鐵件沒有', () => {
  const L = load('?look=1').TroyLook, k = (...a) => L.kind(mesh(...a));
  assert.equal(k('CylinderGeometry', { height: 6.2, radialSegments: 10 }, 0x8a8272), 'col');
  assert.equal(k('CylinderGeometry', { height: 1, radialSegments: 3 }, 0x7a7262), 'plain', '三角山牆不是石柱');
  assert.equal(k('BoxGeometry', { height: 1.4 }, 0x6a6052, true), 'ped');
  assert.equal(k('BoxGeometry', { height: .25 }, 0x5a5a60), 'iron');
  assert.equal(k('BoxGeometry', { height: 4 }, 0x3c3833), 'brick');
  assert.deepEqual(['col', 'ped', 'step', 'iron', 'plain', 'brick'].map((x) => !!L.glsl(x, A3)), [true, true, true, false, false, false]);
});
test('切換只換哪一套看得到，兩套不會同時出現', () => {
  const L = load('?look=1').TroyLook, old = [{}], now = [{}], o = {};
  L.use({ old, now, swap: [{ o, old: 'a', now: 'b' }] });
  assert.deepEqual([old[0].visible, now[0].visible, o.material], [false, true, 'b']);
  L.set(false);
  assert.deepEqual([old[0].visible, now[0].visible, o.material], [true, false, 'a']);
});
test('選單樣式都限制在 html.lookNew 底下，切回舊的不留痕跡', () => {
  const css = read('feat-look.js').split('const CSS = `')[1].split('`;')[0];
  for (const l of css.split('\n').filter((x) => x.trim() && !x.startsWith('#lookBtn'))) for (const rule of l.split('}').filter((x) => x.includes('{'))) assert.match(rule.trim(), /^html\.lookNew /);
});
