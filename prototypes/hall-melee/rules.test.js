// 大廳復仇近戰段「門檻三攻位」規則測試：node --test prototypes/hall-melee/rules.test.js
//
// 最後採用的數字（規格 docs/design/2026-12-25-hall-melee.md 第 6 節允許調的部分；12/25 用下面的程式玩家量出來）
//   照規格原值（14 人、到位後第 3 拍出手、之後每 5／4 拍、倒 4 人開三個攻位）：踩拍 24.3 秒就通關，
//     只招架反擊 25.7 秒，兩條路幾乎一樣快。原因是招架一次就等於打倒一個人，敵人出手越密，等著招架就越划算。
//   ENEMIES 14 → 26（桌板仍是 2 名，第 7 個和最後一個）：把通關時間拉到 40 秒以上。
//   STRIKE_FIRST 3 → 7、STRIKE_EVERY 5 → 7、STRIKE_EVERY_BOARD 4 → 6：出手變疏，主動刺才比等招架快。
//   OPEN_ALL_AFTER 4 → 8：人數變多，兩個攻位的熟悉期跟著拉長；三個攻位太早開時，招架的機會又變多。
//   HP 6、架勢 2／4、踉蹌 3 拍、各種判定窗照規格，沒有改。
//
// 主對話複查後再改的四件事（12/25，理由都是「玩的人會覺得不合理」，沒有真人驗證）：
//   BASH_CONE 0.7 → 0.95：面向中間盾撞時三個攻位都撞得到，符合「把面前的人全撞開」。
//   盾撞撞到已經踉蹌的人直接倒下：反擊剛好落在重擊拍時不會「明明該倒卻只是再晃一下」。
//   CANCEL_LATE 0 → 0.09：命中拍上踩拍刺倒出手的人就不受傷，不再差 0.01 秒就挨打。
//   亂刺被格開後 0.5 秒內不能招架（parryLockUntil，按了發 busy）：盾撞變強後亂按的勝率升到 77%，加這條後亂按擋不到、一定輸。
//   ENEMIES 26 → 28：盾撞變強後踩拍的通關時間掉到 39.9 秒，補兩個人拉回 40 秒以上。
//   下面「量到的結果」是改之前的數字；改之後的看跑測試時印出來的那幾行。
//
// 量到的結果（種子 1～80，每秒 60 幀；跑測試時會印出當次數字）：
//   踩拍 active：勝率 100%、踩拍比例 95.4%、通關中位數 43.3 秒、平均被打中 0.89 次。
//   粗心 sloppy（時機誤差 60 毫秒、漏擋 15%、轉身每秒 2.5 弧度）：勝率 87.5%、踩拍比例 83.0%、通關中位數 50.5 秒、被打中 3.23 次。
//   只招架反擊 counter：勝率 88.8%、通關中位數 58.1 秒（踩拍的 1.34 倍）、被打中 3.39 次。
//   亂按 mash：勝率 33.8%、碰巧踩到拍 46.3%、贏的那些局中位數 84.0 秒。
//   不按 idle：15.7 秒倒下。
//
// 程式玩家的假設（不是真人數據）：
//   時機誤差 40 毫秒、每次出手有 10% 的機率完全沒注意到、轉身每秒最多 4 弧度（左到中約 0.22 秒）。
//   要招架的那一拍不刺；重擊拍不會特地瞄在兩個人中間，所以盾撞多半只撞到一個人，真人刻意瞄可以更強。
//   亂按的程式玩家轉身和招架跟踩拍的一樣好，只有刺的時機是亂的；真人亂按時多半也顧不到招架，會更差。
//   第 8 項靠「會漏擋」這個假設成立：每一次都擋到的話，亂按也 100% 會贏，只是要約 89 秒（踩拍的兩倍）。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('./rules.js');
const K = R.T;

const MS = 0.001;
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;
const SEEDS = Array.from({ length: 80 }, (_, i) => i + 1);
const BOT = { timingSd: 0.04, lapse: 0.1, turnRate: 4 };
const SLOPPY = { style: 'active', timingSd: 0.06, lapse: 0.15, turnRate: 2.5 };
const [LEFT, MID, RIGHT] = K.SLOT_YAW;

/** 程式玩家玩一整局，回傳 {g, log}。 */
function play(seed, bot, { tune, fps = 60, max = 300 } = {}) {
  const g = R.createGame({ t0: 0, seed, tune }), st = {}, log = [];
  for (let i = 1; !g.over && i <= max * fps; i++) {
    const t = i / fps;
    R.step(g, t, R.botInput(g, t, st, bot));
    log.push(...g.events);
  }
  return { g, log };
}
/** 不按鍵推進到時間 t，收集事件。 */
function runTo(g, t, dt = 1 / 60) {
  const log = [];
  while (g.time < t - 1e-9 && !g.over) { R.step(g, Math.min(t, g.time + dt), {}); log.push(...g.events); }
  return log;
}
const thrust = (g, at, yaw) => { R.step(g, at, { yaw, thrust: true, thrustAt: at }); return g.events; };
const parry = (g, at, yaw) => { R.step(g, at, { yaw, parry: true, parryAt: at }); return g.events; };
const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; };
const pct = (v) => (v * 100).toFixed(1) + '%';
const only = (log, type) => log.filter((e) => e.type === type);
const at = (g, s) => g.enemies.find((e) => e.id === g.slots[s]);
function batch(bot) {
  const runs = SEEDS.map((s) => play(s, bot)), wins = runs.filter((r) => r.g.over === 'win');
  const sum = (f) => runs.reduce((n, r) => n + f(r.g.stats), 0);
  return { runs, winRate: wins.length / runs.length, onRate: sum((s) => s.bashes + s.on) / Math.max(1, sum((s) => s.thrusts)),
    winTime: wins.length ? median(wins.map((r) => r.g.time)) : null, hurts: sum((s) => s.hurts) / runs.length };
}
const cache = {};
const results = (style) => cache[style] || (cache[style] = batch(style === 'sloppy' ? SLOPPY : Object.assign({ style }, BOT)));
const show = (r) => `勝率 ${pct(r.winRate)}，踩拍比例 ${pct(r.onRate)}，通關中位數 ${r.winTime ? r.winTime.toFixed(1) : '無'} 秒，平均被打中 ${r.hurts.toFixed(2)} 次`;

// ---------- 1. 時鐘與分類 ----------
test('1 時鐘：間隔只減不增、有下限，beatInfo 和 beatTime 一致', () => {
  const g = R.createGame({ t0: 5 });
  assert.ok(near(R.beatTime(g, 0), 5 + K.LEAD_IN));
  let prev = Infinity;
  for (let k = 0; k < 300; k++) {
    const b = R.beatTime(g, k), d = R.beatTime(g, k + 1) - b;
    assert.ok(near(d, Math.max(K.BEAT_MIN, K.BEAT_START * K.BEAT_RATIO ** k)));
    assert.ok(d <= prev + 1e-9);
    prev = d;
    for (const off of [-0.17, 0, 0.17]) {
      const i = R.beatInfo(g, b + off);
      assert.equal(i.k, k); assert.ok(near(i.offset, off) && near(i.interval, d));
      assert.equal(i.bar, Math.floor(k / 8)); assert.equal(i.beatInBar, k % 8); assert.equal(i.accent, k % 8 === 0);
      assert.ok(i.phase >= 0 && i.phase <= 1);
    }
  }
  assert.ok(near(prev, K.BEAT_MIN));
});

test('1 時鐘：一幀跨很多拍也每拍都發、每次出手都結算，和小步走一樣', () => {
  const a = R.createGame({ seed: 3 }), b = R.createGame({ seed: 3 });
  R.step(a, 60, {});
  const small = runTo(b, 60), ks = only(small, 'beat').map((e) => e.k);
  assert.deepEqual(a.events, small);
  assert.ok(ks.length > 20); assert.deepEqual(ks, ks.map((_, i) => i));
  assert.equal(a.over, 'fall'); assert.equal(only(small, 'hurt').length, K.HP);
});

test('1 分類：踩拍窗、盾撞窗邊界前後 1 毫秒', () => {
  const g = R.createGame();
  for (const k of [3, 13, 45, 203]) {
    const c = (o) => R.classifyThrust(g, R.beatTime(g, k) + o);
    assert.equal(c(-K.ON_EARLY + MS), 'on'); assert.equal(c(-K.ON_EARLY - MS), 'off');
    assert.equal(c(K.ON_LATE - MS), 'on'); assert.equal(c(K.ON_LATE + MS), 'off');
  }
  for (const bar of [0, 1, 6, 30]) {
    const b = R.beatTime(g, bar * 8), c = (o) => R.classifyThrust(g, b + o);
    assert.equal(c(-K.BASH_EARLY + MS), 'bash'); assert.notEqual(c(-K.BASH_EARLY - MS), 'bash');
    assert.equal(c(K.BASH_LATE - MS), 'bash'); assert.notEqual(c(K.BASH_LATE + MS), 'bash');
    assert.equal(R.beatInfo(g, b + 0.2).bashOpen, true); assert.equal(R.beatInfo(g, b - 0.1).bashOpen, false);
  }
});

test('1 盾撞每輪一次；冷卻中是 busy；亂刺後冷卻比較久、連珠歸零', () => {
  const g = R.createGame(), b = R.beatTime(g, 0), types = (ev) => ev.map((e) => e.type);
  assert.equal(R.beatInfo(g, b).bashUsed, false);
  assert.equal(only(thrust(g, b - 0.05, 0), 'thrust')[0].kind, 'bash');
  assert.equal(R.beatInfo(g, b).bashUsed, true);
  assert.ok(types(thrust(g, b + 0.1, 0)).includes('busy'));
  assert.equal(only(thrust(g, b + 0.25, 0), 'thrust')[0].kind, 'off', '這一輪撞過了');
  assert.ok(types(thrust(g, R.beatTime(g, 1), 0)).includes('busy'), '亂刺後 0.5 秒內都不能出手');
  assert.equal(only(thrust(g, R.beatTime(g, 2), 0), 'thrust')[0].kind, 'on');
  runTo(g, R.beatTime(g, 8) - 0.05);
  assert.equal(R.classifyThrust(g, R.beatTime(g, 8)), 'bash');
  assert.deepEqual([g.stats.thrusts, g.stats.bashes, g.stats.off, g.stats.on, g.streak], [3, 1, 1, 1, 0], '沒打到人，連珠不變');
});

// ---------- 2. 面向 ----------
test('2 面向：三個攻位各自的角度範圍', () => {
  const g = R.createGame(), D = Math.PI / 180;
  assert.deepEqual([LEFT, MID, RIGHT].map((y) => R.facingSlot(g, y)), [0, 1, 2]);
  assert.equal(R.facingSlot(g, LEFT + 25.9 * D), 0); assert.equal(R.facingSlot(g, LEFT + 26.1 * D), null);
  assert.equal(R.facingSlot(g, RIGHT - 25.9 * D), 2); assert.equal(R.facingSlot(g, RIGHT - 26.1 * D), null);
  assert.equal(R.facingSlot(g, LEFT / 2 + 0.01), 0); assert.equal(R.facingSlot(g, LEFT / 2 - 0.01), 1);
  assert.equal(R.facingSlot(g, RIGHT / 2 - 0.01), 2); assert.equal(R.facingSlot(g, RIGHT / 2 + 0.01), 1);
  R.step(g, 0.1, { yaw: 3 }); assert.equal(g.yaw, K.YAW_LIMIT, '轉身有範圍');
});

test('2 位置：左攻位在 −x；從後面平滑走 2 拍到位', () => {
  const g = R.createGame({ tune: { HP: 1e9 } }), last = new Map();
  while (g.time < R.beatTime(g, 12)) {
    R.step(g, g.time + 1 / 60, {});
    for (const e of g.enemies.filter((x) => x.entered)) {
      const q = R.enemyPos(g, e, g.time), d = Math.hypot(q.x, q.z), p = last.get(e.id);
      assert.ok(q.z < 0 && d >= K.SLOT_DIST - 1e-6 && (p == null || (p - d >= -1e-9 && p - d < 0.15)));
      last.set(e.id, d);
    }
  }
  for (const s of [0, 1, 2]) if (g.slots[s]) {
    const q = R.enemyPos(g, at(g, s), g.time);
    assert.ok(near(Math.hypot(q.x, q.z), K.SLOT_DIST)); assert.equal(Math.round(q.x / Math.sin(LEFT) / K.SLOT_DIST) + 0, s - 1);
  }
});

// ---------- 3. 架勢 ----------
test('3 架勢：一般人踩拍刺 3 下倒，拿桌板的 5 下', () => {
  for (const [board, hits] of [[[], 3], [[1], 5]]) {
    const g = R.createGame({ tune: { LAB: true, BOARD_ORDER: board } });
    runTo(g, R.beatTime(g, 8) + 0.35);
    const e = at(g, 1), log = [];
    for (let i = 0; i < hits; i++) { assert.equal(e.down, false); log.push(...thrust(g, R.beatTime(g, 9 + i), MID)); }
    assert.equal(e.down, true); assert.equal(only(log, 'guard_hit').length, hits - 1);
    const d = only(log, 'down')[0];
    assert.deepEqual([d.id, d.slot, d.counter], [e.id, 1, false]); assert.equal(g.streak, hits);
  }
});

test('3 亂刺讓架勢回滿；面向的攻位沒人是 whiff', () => {
  const g = R.createGame({ tune: { LAB: true, BOARD_ORDER: [] } });
  runTo(g, R.beatTime(g, 8) + 0.35);
  const e = at(g, 1);
  thrust(g, R.beatTime(g, 9), MID); thrust(g, R.beatTime(g, 10), MID);
  assert.equal(e.guard, 0);
  const ev = thrust(g, R.beatTime(g, 11) + 0.2, MID);
  assert.equal(only(ev, 'deflect')[0].id, e.id); assert.equal(e.guard, K.GUARD); assert.equal(g.streak, 0);
  const h = R.createGame();                           // 第 2 拍還沒有人上來
  assert.equal(only(thrust(h, R.beatTime(h, 2), MID), 'whiff').length, 1); assert.equal(h.stats.on, 1); assert.equal(h.streak, 0);
});

test('3 踉蹌中一下就倒並標 counter；第 3 拍還算、第 4 拍不算；踉蹌中亂刺照樣被格開', () => {
  const after = (n, off = 0) => {
    const g = R.createGame({ tune: { LAB: true, BOARD_ORDER: [1] } });
    runTo(g, R.beatTime(g, 8) - 0.05);
    const e = at(g, 1);
    thrust(g, R.beatTime(g, 8), MID);
    assert.ok(e.staggerUntil > R.beatTime(g, 11));
    const ev = thrust(g, R.beatTime(g, 8 + n) + off, MID), d = only(ev, 'down')[0];
    return d ? d.counter && g.stats.counters === 1 : e.guard;
  };
  assert.equal(after(1), true); assert.equal(after(3), true);
  assert.equal(after(4), K.GUARD_BOARD - 1); assert.equal(after(1, 0.2), K.GUARD_BOARD);
});

// ---------- 4. 盾撞 ----------
test('4 盾撞：面向 ±0.95 弧度內到位的人都踉蹌（面向中間三個都撞到），範圍外的不受影響', () => {
  const hit = (yaw) => {
    const g = R.createGame({ tune: { LAB: true } });
    runTo(g, R.beatTime(g, 8) - 0.05);
    const ev = thrust(g, R.beatTime(g, 8), yaw), ids = only(ev, 'bash')[0].ids;
    assert.deepEqual(only(ev, 'stagger').map((e) => e.id), ids);
    return [0, 1, 2].filter((s) => ids.includes(g.slots[s]));
  };
  assert.deepEqual(hit(MID), [0, 1, 2]);
  assert.deepEqual(hit(LEFT), [0, 1]); assert.deepEqual(hit(RIGHT), [1, 2]);
});

test('4 盾撞：預備中的出手取消，踉蹌期間不出手，站穩後重新預備', () => {
  // 中間的人第 6 拍到位；第一次命中設在第 9 拍，第 8 拍的重擊剛好來得及打斷
  const g = R.createGame({ tune: { STRIKE_FIRST: 3, ENEMIES: 1 } }), log = runTo(g, R.beatTime(g, 8) - 0.05);
  const w = only(log, 'attack_warn')[0], e = at(g, 1);
  assert.equal(w.impactBeat, 9); assert.equal(R.upcomingAttacks(g, g.time).length, 1);
  const c = only(thrust(g, R.beatTime(g, 8), MID), 'attack_cancel');
  assert.deepEqual(c.map((x) => [x.id, x.by]), [[w.id, e.id]]); assert.equal(R.upcomingAttacks(g, g.time).length, 0);
  const next = only(runTo(g, R.beatTime(g, 16)), 'attack_warn')[0];
  assert.ok(next.t > e.staggerUntil); assert.equal(next.impactBeat, 14); assert.equal(g.hp, K.HP - 1, '只有後來那一下打中');
});

test('4 出手的人在命中前倒下：出手取消、不受傷', () => {
  const g = R.createGame({ tune: { STRIKE_FIRST: 5, ENEMIES: 2 } }), log = runTo(g, R.beatTime(g, 8) + 0.35);
  for (const k of [9, 10]) { thrust(g, R.beatTime(g, k), MID); log.push(...g.events); }
  assert.equal(only(log, 'attack_warn')[0].impactBeat, 11);
  const ev = thrust(g, R.beatTime(g, 11) - 0.05, MID);
  assert.equal(only(ev, 'down').length, 1); assert.equal(only(ev, 'attack_cancel').length, 1);
  runTo(g, R.beatTime(g, 11) + 0.2); assert.equal(g.hp, K.HP);
});

// ---------- 5. 出手與招架 ----------
test('5 出手：命中都在拍上、提前 2 拍預備、同一拍只有一個命中，每次都有下落', () => {
  for (const style of ['active', 'counter', 'mash', 'idle']) for (const { g, log } of results(style).runs) {
    const beats = new Set(), warns = new Map();
    for (const e of only(log, 'attack_warn')) {
      assert.ok(near(e.impactAt, R.beatTime(g, e.impactBeat)) && near(e.t, R.beatTime(g, e.impactBeat - 2)));
      assert.ok(!beats.has(e.impactBeat)); beats.add(e.impactBeat); warns.set(e.id, e);
      assert.ok(near(Math.hypot(e.from.x, e.from.z), K.SLOT_DIST));
    }
    for (const e of only(log, 'hurt')) assert.ok(near(e.t, warns.get(e.id).impactAt + K.PARRY_LATE));
    const ended = new Set(log.filter((e) => ['parry_ok', 'hurt', 'attack_cancel'].includes(e.type)).map((e) => e.id));
    for (const [id, w] of warns) assert.ok(ended.has(id) || w.impactAt + K.PARRY_LATE >= g.time - 1e-9);
  }
});

test('5 出手間隔：到位後 STRIKE_FIRST 拍，之後每 STRIKE_EVERY 拍（桌板用自己的）；撞在一起順延', () => {
  const beats = (tune) => only(runTo(R.createGame({ tune: Object.assign({ HP: 99 }, tune) }), 30), 'attack_warn').slice(0, 4).map((e) => e.impactBeat);
  const F = 4 + K.WALK_BEATS + K.STRIKE_FIRST;
  assert.deepEqual(beats({ ENEMIES: 1 }), [0, 1, 2, 3].map((i) => F + i * K.STRIKE_EVERY));
  assert.deepEqual(beats({ ENEMIES: 1, BOARD_ORDER: [1] }), [0, 1, 2, 3].map((i) => F + i * K.STRIKE_EVERY_BOARD));
  assert.deepEqual(beats({ ENEMIES: 2, STRIKE_EVERY: 1 }), [F, F + 1, F + 2, F + 3]);
});

test('5 招架：時間窗與面向都對才成功，成功後對方踉蹌、下一拍一下就倒', () => {
  const B = 4 + K.WALK_BEATS + K.STRIKE_FIRST;
  const tryAt = (off, yaw = MID) => {
    const g = R.createGame({ tune: { ENEMIES: 1 } }), t = R.beatTime(g, B) + off, log = runTo(g, t - 0.01);
    log.push(...parry(g, t, yaw)); log.push(...runTo(g, R.beatTime(g, B) + 0.3));
    return { g, res: ['parry_ok', 'parry_wrong', 'parry_miss'].map((x) => only(log, x).length).join('') + ' ' + g.hp };
  };
  for (const off of [-K.PARRY_EARLY + MS, 0, K.PARRY_LATE - MS]) assert.equal(tryAt(off).res, `100 ${K.HP}`);
  for (const off of [-K.PARRY_EARLY - MS, K.PARRY_LATE + MS]) assert.equal(tryAt(off).res, `001 ${K.HP - 1}`);
  assert.equal(tryAt(0, K.PARRY_CONE - 0.01).res, `100 ${K.HP}`);
  assert.equal(tryAt(0, K.PARRY_CONE + 0.01).res, `010 ${K.HP - 1}`, '沒面向他');
  const { g } = tryAt(0), ev = thrust(g, R.beatTime(g, B + 1), MID);
  assert.equal(only(ev, 'down')[0].counter, true);
  assert.equal(g.over, 'win', '最後一人倒下就贏');
});

test('5 招架：INPUT_LAG 讓按鍵時刻扣掉輸出延遲後剛好趕上的算數', () => {
  const late = (lag) => {
    const g = R.createGame({ tune: { ENEMIES: 1, INPUT_LAG: lag } }), hit = R.beatTime(g, 6 + K.STRIKE_FIRST);
    runTo(g, hit + 0.2);
    R.step(g, hit + 0.21, { yaw: 0, parry: true, parryAt: hit + 0.05 });
    return [g.stats.parries, g.hp];
  };
  assert.deepEqual(late(0), [0, K.HP - 1]); assert.deepEqual(late(0.15), [1, K.HP]);
});

test('5 上場：第 4 拍第一個人走中間；倒下 OPEN_ALL_AFTER 人前最多 2 個攻位；全倒就贏', () => {
  const sides = new Set();
  for (const { g, log } of results('active').runs) {
    const enters = only(log, 'enter'), taken = new Set();
    assert.ok(near(enters[0].t, R.beatTime(g, 4))); assert.equal(enters[0].slot, 1); sides.add(enters[1].slot);
    let downs = 0, most = 0;
    for (const e of log) {
      if (e.type === 'enter') { assert.ok(!taken.has(e.slot)); taken.add(e.slot); if (downs < K.OPEN_ALL_AFTER) assert.ok(taken.size <= 2); }
      if (e.type === 'down') { downs++; taken.delete(e.slot); }
      most = Math.max(most, taken.size);
    }
    assert.equal(most, 3);
    if (g.over !== 'win') continue;
    assert.equal(downs, K.ENEMIES);
    const w = log[log.length - 1];
    assert.equal(w.type, 'win'); assert.ok(near(w.time, w.t)); assert.equal(w.thrusts, g.stats.thrusts); assert.equal(w.counters, g.stats.counters);
  }
  assert.deepEqual([...sides].sort(), [0, 2]);
  assert.equal(R.createGame().enemies.filter((e) => e.board).length, 2);
});

// ---------- 6～8. 程式玩家 ----------
test('6 會踩拍的人：勝率 ≥ 70%、踩拍比例 ≥ 70%、通關時間中位數 40～100 秒', (t) => {
  const r = results('active');
  t.diagnostic(`踩拍 active：${show(r)}`);
  assert.ok(r.winRate >= 0.7); assert.ok(r.onRate >= 0.7); assert.ok(r.winTime >= 40 && r.winTime <= 100);
});

test('6 比較粗心的人勝率 ≥ 40%（參考線）', (t) => {
  const r = results('sloppy');
  t.diagnostic(`粗心：${show(r)}`);
  assert.ok(r.winRate >= 0.4);
});

test('7 只招架反擊：贏得了，但通關時間中位數至少是踩拍的 1.3 倍', (t) => {
  const r = results('counter'), a = results('active');
  t.diagnostic(`只招架反擊 counter：${show(r)}，是踩拍的 ${(r.winTime / a.winTime).toFixed(2)} 倍`);
  assert.ok(r.winRate >= 0.5); assert.ok(r.winTime >= a.winTime * 1.3);
});

test('8 亂按的勝率比踩拍低至少 20 個百分點；不按一定輸', (t) => {
  const m = results('mash'), ts = results('idle').runs.map((x) => x.g.time);
  t.diagnostic(`亂按 mash：${show(m)}`);
  t.diagnostic(`不按 idle：${Math.min(...ts).toFixed(1)}～${Math.max(...ts).toFixed(1)} 秒倒下`);
  assert.ok(results('active').winRate - m.winRate >= 0.2);
  for (const x of results('idle').runs) assert.equal(x.g.over, 'fall');
});

test('8 轉身太慢就擋不到側面的人', (t) => {
  const wrong = (turnRate) => SEEDS.slice(0, 20).reduce((n, s) => n + only(play(s, Object.assign({ style: 'active' }, BOT, { turnRate })).log, 'parry_wrong').length, 0);
  const slow = wrong(0.6), fast = wrong(4);
  t.diagnostic(`20 局裡方向不對的招架：每秒轉 0.6 弧度 ${slow} 次，每秒 4 弧度 ${fast} 次`);
  assert.ok(slow > fast);
});

// ---------- 試驗場與可重現 ----------
test('試驗場 LAB：不出手；倒下後三拍內原地換人；打再多人也不會結束', () => {
  const { g, log } = play(1, Object.assign({ style: 'active' }, BOT), { tune: { LAB: true }, max: 80 });
  assert.equal(only(log, 'attack_warn').length, 0); assert.equal(g.over, null); assert.ok(g.downCount > K.ENEMIES);
  for (const d of only(log, 'down')) {
    const n = log.find((e) => e.type === 'enter' && e.t > d.t && e.slot === d.slot);
    if (n) assert.ok(n.t - d.t < 3 * K.BEAT_START + 0.01);   // 盾撞一次撞倒好幾個時，一拍只補一個人，最慢第三拍補齊
  }
});

test('9 同一個種子、同樣的輸入，事件序列完全一樣；換種子就不同', () => {
  for (const style of ['active', 'counter', 'mash', 'idle']) for (const s of [1, 17, 42]) {
    const o = Object.assign({ style }, BOT);
    assert.deepEqual(play(s, o).log, play(s, o).log);
  }
  assert.notDeepEqual(play(1, { style: 'active' }).log, play(2, { style: 'active' }).log);
});
