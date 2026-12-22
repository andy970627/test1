// 執行：node --test prototypes/troy-prologue/fail-earliest.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('./risset.js');

const K = R.T;
const DT = 1 / 60;

/** 只留一名衛兵（固定站在 x, z、朝 yaw），其他放倒。 */
function solo(g, id, x, z, yaw) {
  let one = null;
  for (const q of g.guards) {
    if (q.id === id) { one = q; q.x = x; q.z = z; q.route = [{ x, z }]; q.wp = 0; q.baseYaw = yaw; q.yaw = yaw; q.susp = 0; }
    else { q.state = 'down'; q.active = false; }
  }
  return one;
}
const place = (g, x, z) => { g.player.x = x; g.player.z = z; };

test('被追上抓住（MOVES_MODE，一般追捕）：先跑步（run）引來查看，後因被看見（seen）轉追殺被抓 → failReason 與 msg 講最早的 run，failCode 維持 caught_seen', () => {
  const g = R.createLevel({ startZone: 2, T: { DYNAMIC: false } });
  const q = solo(g, 'g2a', 24, 22, R.yawTo(0, 1));   // 面朝南（背對西邊的玩家）
  place(g, 20.5, 22);                                // 距衛兵 3.5 公尺（在 RUN_R 內、STEP_R 外、空地無陰影）
  let t = 2; g.step(t, {}); g.drain();

  // 先犯 A：掩護窗外跑步 → 衛兵進 checking（slipChain[0] = 'run'）
  while (q.state === 'patrol' && t < 5) {
    t += DT;
    g.step(t, { mx: -1, run: true });
    g.drain();
  }
  assert.equal(q.state, 'checking', '先因跑步引來查看');
  assert.equal(g.hunted, false);

  // 後因 B：站著不動讓查看中的衛兵看清楚 → 轉追殺（huntCause = 'seen'）並追上抓住
  let failMsgs = [];
  while (g.phase === 'play' && t < 15) {
    t += DT;
    g.step(t, {});
    const ev = g.drain();
    if (g.phase === 'fail') failMsgs = ev.filter((e) => e.type === 'msg').map((e) => e.a);
  }
  assert.equal(g.phase, 'fail', '應被追上抓住');
  assert.ok(g.huntStartUntil != null && g.time >= g.huntStartUntil - 1e-9, '應走過喊聲空檔、由追捕分支抓住');
  assert.equal(g.failCode, 'caught_seen', 'failCode 維持追殺代號，不破舊測試');
  assert.equal(g.failCause, 'run', '最早的失誤是 run');
  assert.equal(g.failLine, R.failLineFor('run', g.T));
  const want = R.causesFor(g.T).run + '，之後被追上、抓住了。';
  assert.equal(g.failReason, want, 'failReason 應講最早的失誤（run），而非追殺原因（seen）');
  assert.ok(failMsgs.includes(want), '訊息列收到的 msg 事件也應講最早的失誤');
});

test('被抓住（MOVES_MODE，喊聲空檔內）：先高頻腳步露聲（move_high），後因被看見（seen）在 1 公尺內立刻被抓 → failReason 講 move_high，failCode 維持 caught_seen', () => {
  const g = R.createLevel({ startZone: 2, T: { DYNAMIC: false } });
  const q = solo(g, 'g2a', 24, 22, R.yawTo(0, 1));
  place(g, 20.5, 22);
  let t = 6.4; g.step(t, { breath: true });

  // 等到高頻（p > HIGH_P）且下一幀起步不在拍上
  while (!(g.cycle.p > K.HIGH_P + 0.02 && !g.cycle.blind && !R.stepMasked(t + DT, g)) && t < 9) {
    g.player.breathT = 0;
    t += DT;
    g.step(t, { breath: true });
    g.drain();
  }
  assert.ok(t < 9, '要找得到高頻離拍時刻');

  // 先犯 A：高頻離拍移動 → 進 checking（slipChain[0] = 'move_high'）
  t += DT; g.step(t, { mx: 1 }); g.drain();
  assert.equal(q.state, 'checking', '先因高頻腳步露聲引來查看');

  // 站到衛兵停步點正前方 0.5 公尺（屏息，只靠視線累積疑心），讓轉追殺當幀在喊聲空檔內就抓住
  place(g, q.check.walkTo.x - 0.5, q.check.walkTo.z);
  while (g.phase === 'play' && t < 20) {
    g.player.breathT = 0;
    t += DT;
    g.step(t, { breath: true });
    g.drain();
  }
  assert.equal(g.phase, 'fail');
  assert.ok(g.huntStartUntil != null && g.time < g.huntStartUntil, '應在喊聲空檔內被抓');
  assert.equal(g.failCode, 'caught_seen');
  assert.equal(g.failCause, 'move_high');
  assert.equal(g.failLine, R.failLineFor('move_high', g.T));
  assert.equal(g.failReason, R.causesFor(g.T).move_high + '，之後被追上、抓住了。');
});

test('被追上抓住（舊模式 MOVES_MODE: false）：先被看見（seen）起疑，後安撫偏拍（calm_off）被追上抓住 → failReason 講 seen，failCode 維持 caught_calm_off', () => {
  const g = R.createLevel({ startZone: 2, T: { DYNAMIC: false, COVER_MODE: false, MOVES_MODE: false } });
  const q = solo(g, 'g2a', 25, 22, 0);   // 面朝北，看著玩家
  place(g, 25, 19);
  let t = 1; g.step(t, { breath: true }); g.drain();

  // 先犯 A：屏息站著被看見 → 起疑（slipChain[0] = 'seen'）
  while (q.state === 'patrol' && t < 15) {
    g.player.breathT = 0;
    t += DT;
    g.step(t, { breath: true });
    g.drain();
  }
  assert.equal(q.state, 'suspicious', '先因被看見起疑');
  assert.equal(g.panic.active, true);

  // 後因 B：安撫偏離拍點 → 轉追殺（huntCause = 'calm_off'）並被追上抓住
  t += 0.2; g.step(t, { calm: true }); g.drain();
  assert.equal(g.hunted, true);

  while (g.phase === 'play' && t < 15) {
    t += DT;
    g.step(t, {});
    g.drain();
  }
  assert.equal(g.phase, 'fail');
  assert.equal(g.failCode, 'caught_calm_off');
  assert.equal(g.failCause, 'seen');
  assert.equal(g.failLine, R.failLineFor('seen', g.T));
  assert.equal(g.failReason, R.causesFor(g.T).seen + '，之後被追上、抓住了。');
});

test('退回機制：slipChain 為空時退回 seen；slipChain[0] 不在 CZ 時退回 huntCause 且不出現 undefined', () => {
  // 1. slipChain 為空、huntCause 為空 → 退回 CZ.seen
  const g = R.createLevel({ startZone: 2, T: { DYNAMIC: false } });
  const q = solo(g, 'g2a', 24, 22, 0);
  place(g, 24.4, 22);
  g.step(1, {}); g.drain();
  q.state = 'hunted'; q.lastKnown = { x: 24.4, z: 22 }; g.hunted = true;
  g.step(1 + DT, {});
  assert.equal(g.phase, 'fail');
  assert.equal(g.failCode, 'caught_seen');
  assert.equal(g.failReason, R.causesFor(g.T).seen + '，之後被追上、抓住了。');

  // 2. slipChain[0] 是 'takedown'（CZ 沒有這個鍵）、huntCause 是 'calm_fast' → 退回 CZ.calm_fast，不出現 undefined
  const h = R.createLevel({ startZone: 3, T: { DYNAMIC: false, COVER_MODE: false, MOVES_MODE: false } });
  const q2 = solo(h, 'g3a', 38, 23, 0);
  place(h, 38, 24.2);
  h.step(3, {});
  h.step(3, { takedown: true });
  const b0 = h.bass.anchor;
  h.step(b0, { calm: true });
  h.step(b0 + 0.5, { calm: true });
  q2.x = h.player.x + 0.5; q2.z = h.player.z;
  h.step(b0 + 0.6, {});
  assert.equal(h.phase, 'fail');
  assert.equal(h.failCause, 'takedown');
  assert.equal(h.failCode, 'caught_calm_fast');
  assert.equal(h.failReason, R.causesFor(h.T).calm_fast + '，之後被追上、抓住了。');
  assert.ok(!h.failReason.includes('undefined'));
});
