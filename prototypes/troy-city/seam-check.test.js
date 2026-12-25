// 接縫檢查：node --test prototypes/troy-city/seam-check.test.js
// 先確認工具抓得到故意弄壞的區，再檢查現有的每一區。
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { check, loadDistricts } = require('./seam-check.js');

/** 一塊空的 d05，只有一條直直的主線和一名衛兵；每一項測試再弄壞一處。 */
const plain = (more) => Object.assign({ id: 'd05', start: { x: 174, z: 150, yaw: 0 }, walls: [], shadows: [], fires: [],
  guards: [{ id: 'd05-g1', route: [{ x: 200, z: 145 }, { x: 215, z: 145 }] }], botRoute: [{ x: 174, z: 150 }, { x: 310, z: 150 }, { x: 310, z: 133 }] }, more);
const kinds = (more) => check({ d05: plain(more) }).found.map((o) => o.kind);

test('沒弄壞的區：沒有問題', () => assert.deepStrictEqual(check({ d05: plain() }).found, []));
test('抓得到：接口被堵、走道有東西、衛兵走不到', () => {
  assert.ok(kinds({ walls: [{ x0: 238, x1: 242.6, z0: 166, z1: 168, name: '箱' }] }).includes('接口'));
  assert.ok(kinds({ walls: [{ x0: 250, x1: 252, z0: 149, z1: 151, name: '箱' }] }).includes('走道'));
  assert.ok(kinds({ walls: [{ x0: 206, x1: 208, z0: 130, z1: 170, name: '牆' }] }).includes('巡邏'));
  assert.ok(kinds({ walls: [{ x0: 206, x1: 208, z0: 130, z1: 170, name: '牆' }] }).includes('互通'));
});
test('現有的每一區：接口走得通、衛兵走得完路線、追人不會停在半路', () => {
  const { found, stats } = check(loadDistricts());
  assert.ok(Object.keys(stats).length >= 3);
  assert.deepStrictEqual(found, []);
});
