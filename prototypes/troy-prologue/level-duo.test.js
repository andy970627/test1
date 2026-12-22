// 12/22 支援：「腳與影」路線（level-troy-duo.js）與影子跳點判斷（jump-nodes.js）的資料檢查。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('./risset.js');
const J = require('./jump-nodes.js');
const L = R.resolveLevel(require('./level-troy-duo.js'));
const game = (n, to, over) => Object.assign({ level: L, zone: n.zone, time: 5, T: R.T, hunted: false, guards: [], cycle: { blind: true, blindFrom: 5 },
  player: { x: n.x, z: n.z, yaw: R.yawTo(to.x - n.x, to.z - n.z), hidden: true } }, over);

test('關卡與跳點資料沒有缺漏，規則開得起來', () => {
  R.validateLevel(L); assert.deepEqual(J.validate(L), []);
  R.createLevel({ level: L, startZone: 1, T: { TERRAIN_MODE: 'open' } });
});
test('每個跳點都在影子裡、不卡牆；每條連線在條件齊全時跳得過去', () => {
  for (const n of L.jumpNodes.nodes) {
    assert.ok(L.shadows.some((s) => R.inRect(n.x, n.z, s)), n.id + ' 要在影子裡');
    assert.ok(!L.walls.some((w) => n.x > w.x0 - 0.3 && n.x < w.x1 + 0.3 && n.z > w.z0 - 0.3 && n.z < w.z1 + 0.3), n.id + ' 卡牆');
    for (const id of n.links) {
      const to = J.nodeOf(L, id), r = J.best(game(n, to), { charge: 9 });
      assert.ok(r && r.ok && r.to.id === id, n.id + '→' + id + '：' + JSON.stringify(r && r.why));
    }
  }
});
test('條件不齊就不能跳，並說得出原因', () => {
  const a = J.nodeOf(L, 'n3b'), b = J.nodeOf(L, 'n3a'), st = J.createState();
  const why = (over, s) => J.check(game(a, b, over), a, b, s || { charge: 9 }).why;
  assert.deepEqual(why({}, st), ['charge']);
  for (let i = 0; i < 4; i++) J.onEvent(st, { type: 'sfx', a: 'step_masked' });
  assert.deepEqual(why({}, st), []);
  J.onEvent(st, { type: 'sfx', a: 'step_loud' }); assert.equal(st.charge, 0);
  assert.deepEqual(why({ hunted: true }), ['hunted']);
  assert.deepEqual(why({ cycle: { blind: false, blindFrom: 9 } }), ['beat']);
  assert.deepEqual(why({ guards: [{ active: true, state: 'patrol', x: b.x, z: b.z }] }), ['clear']);
  assert.deepEqual(J.parseWhen('beat:any,charge:0,hidden:0,bad:3'), { beat: 'any', charge: 0, hidden: false });
});
