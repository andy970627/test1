// 1/2 牆和地「素面加紋帶」（使用者選甲，feat-look.js）：預設開、?look=old 退回；主檔照約定讀它。
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8'), html = read('index.html');
const load = (search) => { const w = {}; w.window = w; w.location = { search }; w.URLSearchParams = URLSearchParams; vm.runInNewContext(read('feat-look.js'), w); return w.TroyLook; };
const A3 = { C_WALL: 0xd9884e, C_LINE: 0x120804 };

test('預設開；?look=old 退回，主檔這時當作沒有，原本的磚縫和黑方格還在', () => {
  assert.deepEqual(['', '?look=new', '?look=old', '?look=0'].map((q) => load(q).on), [true, true, false, false]);
  assert.match(html, /const LOOK = window\.TroyLook && TroyLook\.on \? TroyLook : null;/);
  assert.match(html, /LOOK \? LOOK\.floorCanvas\(document\) : a3FloorOld\(\)/);
  assert.match(html, /C_WALL: 0xe2682a, C_FLOOR: 0xd05a24, C_WOOD: 0xb04a1e/);
});
test('載入順序：feat-look 在主檔 A3 和 feat-hands 前面；手被火照到的顏色跟牆一樣', () => {
  const at = (s) => { const i = html.indexOf(s); assert.ok(i > 0, s); return i; };
  assert.ok(at('src="feat-look.js"') < at('src="feat-hands.js"') && at('src="feat-look.js"') < at('const A3 = {'));
  assert.match(read('feat-hands.js'), /TroyLook\.on \? TroyLook\.PAL\.C_WALL : 0xe2682a/);
});
test('牆、地、木頭的深淺拉得開：對比牆地 1.5、地木 1.3 以上', () => {
  const lin = (v) => (v /= 255, v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  const Y = (h) => .2126 * lin(h >> 16) + .7152 * lin(h >> 8 & 255) + .0722 * lin(h & 255), P = load('').PAL;
  const c = (a, b) => (Y(a) + .05) / (Y(b) + .05);
  assert.ok(c(P.C_WALL, P.C_FLOOR) > 1.5 && c(P.C_FLOOR, P.C_WOOD) > 1.3, [c(P.C_WALL, P.C_FLOOR), c(P.C_FLOOR, P.C_WOOD)].join());
});
test('牆面程式：括號成對、沒有 NaN；回紋帶在門框高度以上、牆腳帶以上', () => {
  const L = load(''), g = L.KEY_FN + L.wall(A3), n = (ch) => g.split(ch).length;
  assert.equal(n('{'), n('}')); assert.equal(n('('), n(')')); assert.doesNotMatch(g, /NaN|undefined/);
  assert.ok(L.BAND.y > 1.8 && L.BAND.y > L.DADO.h + L.DADO.line2);
});
