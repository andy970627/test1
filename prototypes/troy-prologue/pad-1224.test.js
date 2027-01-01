// 手把快速試玩版（feat-pad.js）：按鈕換成哪些鍵的純計算
const test = require('node:test');
const assert = require('node:assert');
global.window = {};
require('./feat-pad.js');
const P = global.window.TroyFeatures.pad;
const pad = (down = [], axes = [0, 0, 0, 0], values = {}) => ({
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i), value: values[i] != null ? values[i] : down.includes(i) ? 1 : 0 })), axes,
});
const NONE = { lobby: false, calib: false, story: false, cam: false, fail: false };

test('沒帶 ?pad=1 不做任何事', () => {
  assert.deepStrictEqual(P.init({ query: new URLSearchParams('') }), {});
});
test('L1 R1 是左右腳，跟著按鍵配置換', () => {
  assert.deepStrictEqual(P.feetCodes(null), ['KeyD', 'KeyF']);
  assert.deepStrictEqual(P.feetCodes('fit'), ['KeyD', 'KeyF']);
  assert.deepStrictEqual(P.feetCodes('fj'), ['KeyF', 'KeyJ']);
  assert.deepStrictEqual([...P.wanted(pad([4]), NONE, ['KeyD', 'KeyF'])], ['KeyD']);
  assert.deepStrictEqual([...P.wanted(pad([4, 5]), NONE, ['KeyD', 'KeyF'])], ['KeyD', 'KeyF']);
});
test('扳機按到三成才算：L2 屏息、R2 蹲', () => {
  assert.strictEqual(P.wanted(pad([], [0, 0, 0, 0], { 6: .2 }), NONE, ['KeyD', 'KeyF']).size, 0);
  assert.ok(P.wanted(pad([], [0, 0, 0, 0], { 6: .5 }), NONE, ['KeyD', 'KeyF']).has('Space'));
  assert.ok(P.wanted(pad([7]), NONE, ['KeyD', 'KeyF']).has('AltLeft'));
});
test('叉看場合：互動、確定、重來', () => {
  assert.strictEqual(P.crossCode(NONE), 'KeyE');
  assert.strictEqual(P.crossCode({ ...NONE, lobby: true }), 'Enter');
  assert.strictEqual(P.crossCode({ ...NONE, story: true }), 'Enter');
  assert.strictEqual(P.crossCode({ ...NONE, cam: true }), 'Space');
  assert.strictEqual(P.crossCode({ ...NONE, fail: true }), 'KeyR');
});
test('校準時踩拍的鍵都當空白鍵，別的不送', () => {
  assert.deepStrictEqual([...P.wanted(pad([4, 7, 9]), { ...NONE, calib: true }, ['KeyD', 'KeyF'])], ['Space']);
});
test('左搖桿和十字鍵給方向，推不夠不算', () => {
  assert.strictEqual(P.wanted(pad([], [.3, -.3, 0, 0]), NONE, ['KeyD', 'KeyF']).size, 0);
  assert.deepStrictEqual([...P.wanted(pad([], [.9, -.9, 0, 0]), NONE, ['KeyD', 'KeyF'])].sort(), ['ArrowRight', 'ArrowUp']);
  assert.ok(P.wanted(pad([14]), NONE, ['KeyD', 'KeyF']).has('ArrowLeft'));
});
test('搖桿死區內是 0，推到底是 1', () => {
  assert.strictEqual(P.axis(.1), 0);
  assert.strictEqual(P.axis(1), 1);
  assert.strictEqual(P.axis(-1), -1);
  assert.ok(P.axis(.5) > 0 && P.axis(.5) < .5);
});
test('沒整理過的 PS 手把換成標準排列；認不出來的只停掉右搖桿', () => {
  const raw = (down, axes, id) => ({ ...pad(down, axes), mapping: '', id, index: 0, connected: true }), PS = 'DualSense Wireless Controller (Vendor: 054c Product: 0ce6)';
  const rest = [0, 0, 0, -1, -1, 0, 0, 0, 0, 1.28];
  const n = P.normalize(raw([1], rest, PS));
  assert.ok(n.buttons[P.B.CROSS].pressed && !n.buttons[P.B.CIRCLE].pressed);
  assert.deepStrictEqual(n.axes, [0, 0, 0, 0]);                                   // 扳機軸靜止在 -1，不能當成右搖桿
  const hat = v => P.normalize(raw([], [...rest.slice(0, 9), v], PS)).buttons.map((b, i) => (b.pressed ? i : -1)).filter(i => i >= 0);
  assert.deepStrictEqual(hat(-1), [P.B.UP]); assert.deepStrictEqual(hat(-1 + 4 / 7), [P.B.RIGHT]);
  assert.deepStrictEqual(hat(1 / 7), [P.B.DOWN]); assert.deepStrictEqual(hat(5 / 7), [P.B.LEFT]);
  assert.deepStrictEqual(hat(0), []); assert.deepStrictEqual(hat(1.28), []);      // 還沒動過、沒按
  assert.deepStrictEqual(P.normalize(raw([], [.5, 0, -1, -1], 'Generic')).axes, [.5, 0, 0, 0]);
  const std = { ...pad(), mapping: 'standard' }; assert.strictEqual(P.normalize(std), std);
});
test('字卡只收叉、三角、圈；握著不動也算有人', () => {
  const S = { ...NONE, story: true };
  assert.deepStrictEqual([...P.wanted(pad([4, 5, 6, 15], [1, 0, 0, 0]), S, ['KeyD', 'KeyF'])], []);
  assert.deepStrictEqual([...P.wanted(pad([0]), S, ['KeyD', 'KeyF'])], ['Enter']);
  assert.ok(P.engaged(pad([7])) && P.engaged(pad([], [0, 0, .45, 0])) && !P.engaged(pad([], [.15, 0, 0, .15])));
});
