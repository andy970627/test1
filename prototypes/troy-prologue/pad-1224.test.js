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
