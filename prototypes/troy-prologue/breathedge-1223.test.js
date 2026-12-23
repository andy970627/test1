// 屏息時標出畫面外衛兵方向（feat-breathedge.js，?breathedge=1 才開）：只測純函式
const test = require('node:test');
const assert = require('node:assert');
const { BE, marks, place } = require('./feat-breathedge.js')._t;
const G = (guards, yaw) => ({ player: { x: 0, z: 0, yaw: yaw || 0 }, guards });

test('正前方看得到的衛兵不標，側面與背後的才標', () => {
  const m = marks(G([{ id: 'f', x: 0, z: -6 }, { id: 'r', x: 6, z: 0 }, { id: 'b', x: 0, z: 6 }, { id: 'l', x: -6, z: 0 }]));
  assert.deepStrictEqual(m.map((x) => x.id).sort(), ['b', 'l', 'r']);
  const by = Object.fromEntries(m.map((x) => [x.id, x]));
  assert.ok(Math.abs(by.r.ang - Math.PI / 2) < 1e-9, '右邊＝正 90 度');
  assert.ok(Math.abs(by.l.ang + Math.PI / 2) < 1e-9, '左邊＝負 90 度');
  assert.ok(Math.abs(Math.abs(by.b.ang) - Math.PI) < 1e-9, '背後＝180 度');
});
test('方向跟著玩家面向轉', () => {
  const m = marks(G([{ id: 'a', x: 6, z: 0 }], -Math.PI / 2));   // 面朝 +x：這名衛兵在正前方
  assert.strictEqual(m.length, 0);
});
test('太遠、倒下、沒作用的不標；由近到遠排，越近 k 越大', () => {
  const m = marks(G([{ id: 'far', x: BE.R + 1, z: 0 }, { id: 'down', x: 3, z: 0, state: 'down' }, { id: 'off', x: 3, z: 0, active: false },
    { id: 'n', x: 3, z: 0 }, { id: 'm', x: 0, z: 12 }]));
  assert.deepStrictEqual(m.map((x) => x.id), ['n', 'm']);
  assert.ok(m[0].k > m[1].k && m[0].k <= 1 && m[1].k >= 0);
});
test('畫面位置：右邊在右緣、左邊在左緣、背後在底部', () => {
  const W = 1000, H = 600;
  assert.ok(place(Math.PI / 2, W, H).x > W * 0.9);
  assert.ok(place(-Math.PI / 2, W, H).x < W * 0.1);
  const b = place(Math.PI, W, H);
  assert.ok(b.y > H * 0.9 && Math.abs(b.x - W / 2) < 1);
});
