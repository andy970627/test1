// 執行：node --test prototypes/troy-prologue/etip-1223.test.js
// 12/23 互動鍵貼物件（feat-etip.js）：鍵放在畫面哪裡、現在按 E 對應哪個物件。畫面本身另用無頭瀏覽器截圖看。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const R = require('./risset.js');
const LV = require('./level-troy-final.js');
const win = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'feat-etip.js'), 'utf8'), { window: win, Math });
const { place, target } = win.TroyFeatures.etip;
const TAN = Math.tan(36 * Math.PI / 180), A = 16 / 9;

test('物件在畫面內：鍵就在投影位置，沒有箭頭', () => {
  const p = place({ x: 1, y: -.6, z: -2 }, TAN, A);
  assert.equal(p.off, false);
  assert.ok(Math.abs(p.x - (.5 + 1 / (2 * TAN * A) / 2)) < 1e-9 && p.y > .5);
});
test('準星周圍不放：正前方的物件把鍵推到圈外', () => {
  for (const v of [{ x: 0, y: 0, z: -2 }, { x: .05, y: .02, z: -2 }, { x: -.1, y: -.05, z: -3 }]) {
    const p = place(v, TAN, A);
    assert.ok(Math.hypot((p.x - .5) * A, p.y - .5) >= .0849);
  }
});
test('物件在左右或背後：貼左右邊，箭頭指那一邊', () => {
  const L = place({ x: -2, y: -.5, z: .3 }, TAN, A), Rr = place({ x: 2, y: -.5, z: -.2 }, TAN, A), B = place({ x: -.6, y: 0, z: 2 }, TAN, A);
  assert.ok(L.off && L.x === .04 && L.ang === Math.PI);
  assert.ok(Rr.off && Rr.x === .96 && Rr.ang === 0);
  assert.ok(B.off && B.x === .04, '背後偏左 → 左邊');
});
test('物件在腳下或太高：貼下緣、上緣，不會跑出畫面', () => {
  const F = place({ x: .1, y: -1.5, z: .1 }, TAN, A), U = place({ x: .2, y: 3, z: -1 }, TAN, A);
  assert.ok(F.off && F.x === .5 && F.y === .8 && F.ang === Math.PI / 2);
  assert.ok(U.off && U.y === .14 && U.ang === -Math.PI / 2);
  for (let i = 0; i < 2000; i++) {
    const a = i * 2.399, v = { x: Math.sin(a) * (i % 7) / 2, y: Math.cos(a * 1.7) * 2, z: Math.cos(a) * (i % 5) / 2 }, p = place(v, TAN, A);
    assert.ok(p.x >= .04 && p.x <= .96 && p.y >= .14 && p.y <= .8, JSON.stringify([v, p]));
  }
});

const T = { COVER_MODE: true, GATE_MODE: 'hits', FEET_MODE: true, HORSE_MODE: true, CONTACT_MODE: 'mix' };
function at(zone) {
  const level = R.resolveLevel(JSON.parse(JSON.stringify(LV)));
  const g = R.createLevel({ seed: 3, level, T, startZone: zone });
  g.step(2, {}); if (g.phase === 'intro') g.step(2, { start: true });
  return g;
}
test('門閂：站在旁邊才有鍵；蹲著、被追時沒有', () => {
  const g = at(LV.zones.length - 1), L = g.level.gate.latch;
  g.player.x = L.x - 1; g.player.z = L.z;
  assert.equal(target(g, R).kind, 'latch');
  g.player.crouching = true; assert.equal(target(g, R), null); g.player.crouching = false;
  g.hunted = true; assert.equal(target(g, R), null); g.hunted = false;
  g.player.x = L.x - R.T.LATCH_R - .1; assert.notEqual((target(g, R) || {}).kind, 'latch');
});
test('背後放倒：在他背後且夠近才有鍵；正面沒有', () => {
  const g = at(3), q = g.guards.find(q => q.active), f = { x: -Math.sin(q.yaw), z: -Math.cos(q.yaw) };
  for (const o of g.guards) if (o !== q) { o.active = false; o.state = 'down'; }
  const put = d => { g.player.x = q.x - f.x * d; g.player.z = q.z - f.z * d; };
  put(1.2); assert.deepEqual({ ...target(g, R) }, { kind: 'kill', id: q.id });
  put(R.T.TAKEDOWN_R + .1); assert.equal(target(g, R), null);
  put(-1.2); assert.equal(target(g, R), null);
});
test('腹中：暗門旁是暗門的鍵，其他地方只有能聽同伴說時才有鍵', () => {
  const g = at(LV.zones.findIndex(z => z.belly)), ex = g.level.zones[g.zone].exit;
  assert.equal(target(g, R, true).kind, 'talk');
  assert.equal(target(g, R, false), null);
  g.player.x = ex.x - 1; g.player.z = ex.z;
  assert.equal(target(g, R, true).kind, 'door');
});
