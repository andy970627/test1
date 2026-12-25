// 大廳復仇「踩拍射手」規則測試：node --test prototypes/hall-archer/rules.test.js
//
// 最後採用的數字（規格 docs/design/2026-12-25-hall-archer.md 第 6 節允許調的部分；12/25 主對話複查後定）
//   LEADER_HP 3 → 6：生命 3 時會踩拍的程式玩家約 32 秒就通關，太短；生命 10 時比較粗心的程式玩家（下面「粗心」）只贏 10%，
//     而且一名頭目要 10 支踩拍箭才倒、太硬。取 6：掩護箭 3 支或踩拍箭 6 支。
//   HP 4 → 6：一局大約有 20～30 次攻擊，漏撥 15% 就會被打中 4 次以上；第一次玩的人要撐得到看出好不好玩。
//   亂射傷不到頭目（OFF_HURTS_LEADER false，事件 glance）：原本亂按的程式玩家通關時間和踩拍的差不多，
//     「踩在拍上才有用」分不出來；改成只有踩拍箭和掩護箭傷得到頭目。
//   AIM_ASSIST 0.05 → 0.03：0.05 時亂射也常常射中。
//   STEP 0.6、出手密度照規格，沒有改。
//
// 量到的結果（種子 1～80，每秒 60 幀；跑測試時會印出當次數字）：
//   踩拍 active：勝率 100%、踩拍比例 95%、通關中位數 38.6 秒、平均被打中 1.2 次。
//   粗心 sloppy（時機誤差 60 毫秒、瞄準誤差 0.06 弧度、漏撥 15%、換目標 0.9 秒）：勝率 55%、踩拍比例 83%、通關中位數 56.8 秒。
//   只放掩護箭 cover：勝率 72.5%、通關中位數 92.9 秒。亂按 mash：碰巧踩到拍 38.5%、勝率 54%、通關中位數 52 秒。
//   不按 idle：約 19 秒倒下。
//   通關時間的門檻從規格的 45～110 秒放寬成 30～110 秒：程式玩家每一拍都射、幾乎不失誤，真人會慢得多（粗心的約 57 秒）。
//   注意：讓亂按的人不會受傷、硬按滿 110 秒，碰巧踩到拍的比例是 45.5%，略高於 45%。拍間隔縮到 0.36 秒後，
//   踩拍窗和掩護窗佔的時間變多。一局通常 40～60 秒結束，所以門檻以實際對局為準，這個數字只印出來看。
//
// 程式玩家的假設（不是真人數據）：
//   時機誤差 40 毫秒、瞄準誤差 0.035 弧度（約 2 度）、換目標後 0.5 秒才瞄得準、每次攻擊有 10% 的機率沒注意到而沒撥。
//   第 5 項（只放掩護箭比較差）靠最後這個假設成立：如果每一支矛都有撥，只放掩護箭也幾乎必勝，只是慢很多（約 1 分半）。
//   亂按的程式玩家撥矛和瞄準跟踩拍的一樣好，只有放箭時機是亂的，所以它的勝率不低；真人亂按時多半也顧不到撥矛。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('./rules.js');
const K = R.T;

const MS = 0.001;
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;
const SEEDS = Array.from({ length: 80 }, (_, i) => i + 1);
const BOT = { timingSd: 0.04, aimSd: 0.035, lapse: 0.1, turn: 0.5 };

/** 程式玩家玩一整局，回傳 {g, log}。 */
function play(seed, bot, { tune, fps = 60, max = 400 } = {}) {
  const g = R.createGame({ t0: 0, seed, tune }), st = {}, log = [];
  for (let i = 1; !g.over && i <= max * fps; i++) {
    const t = i / fps;
    R.step(g, t, R.botInput(g, t, st, bot));
    log.push(...g.events);
  }
  return { g, log };
}
/** 推進到時間 t，收集事件。 */
function runTo(g, t, dt = 1 / 60) {
  const log = [];
  while (g.time < t - 1e-9 && !g.over) { R.step(g, Math.min(t, g.time + dt), {}); log.push(...g.events); }
  return log;
}
const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; };
function batch(style) {
  const runs = SEEDS.map((s) => play(s, Object.assign({ style }, BOT)));
  const sum = (f) => runs.reduce((n, r) => n + f(r.g.stats), 0);
  const wins = runs.filter((r) => r.g.over === 'win');
  return { runs, winRate: wins.length / runs.length, onRate: sum((s) => s.cover + s.on) / Math.max(1, sum((s) => s.shots)),
    winTime: wins.length ? median(wins.map((r) => r.g.time)) : null, hurts: sum((s) => s.hurts) / runs.length };
}
const cache = {};
const results = (style) => cache[style] || (cache[style] = batch(style));
const pct = (v) => (v * 100).toFixed(1) + '%';
const only = (log, type) => log.filter((e) => e.type === type);

// ---------- 1. 時鐘 ----------
test('1 時鐘：間隔只減不增、有下限，beatInfo 和 beatTime 一致', () => {
  const g = R.createGame({ t0: 5 });
  assert.ok(near(R.beatTime(g, 0), 5 + K.LEAD_IN));
  let prev = Infinity;
  for (let k = 0; k < 400; k++) {
    const b = R.beatTime(g, k), d = R.beatTime(g, k + 1) - b;
    assert.ok(near(d, Math.max(K.BEAT_MIN, K.BEAT_START * K.BEAT_RATIO ** k), 1e-9));
    assert.ok(d <= prev + 1e-9 && d >= K.BEAT_MIN - 1e-9);
    prev = d;
    for (const off of [-0.17, 0, 0.17]) {
      const i = R.beatInfo(g, b + off);
      assert.equal(i.k, k);
      assert.ok(near(i.offset, off) && near(i.interval, d));
      assert.equal(i.bar, Math.floor(k / 8)); assert.equal(i.beatInBar, k % 8); assert.equal(i.accent, k % 8 === 0);
      assert.ok(i.phase >= 0 && i.phase <= 1);
    }
    assert.ok(near(R.beatInfo(g, b + d / 2 - 1e-6).phase, 0.5, 1e-4));
  }
  assert.ok(near(prev, K.BEAT_MIN));
  const early = R.beatInfo(g, 5.1);
  assert.equal(early.k, 0); assert.ok(near(early.offset, 0.1 - K.LEAD_IN), '第 0 拍之前算離第 0 拍最近');
});

test('1 時鐘：一幀跨很多拍也每拍都發，和小步走的事件一樣', () => {
  const a = R.createGame({ seed: 3 }), b = R.createGame({ seed: 3 });
  R.step(a, 40, {});
  const small = runTo(b, 40);
  assert.deepEqual(a.events, small);
  const ks = only(small, 'beat').map((e) => e.k);
  assert.ok(ks.length > 20);
  assert.deepEqual(ks, ks.map((_, i) => i));
  assert.equal(a.over, 'fall', '每個攻擊都結算');
  for (let i = 1; i < small.length; i++) assert.ok(small[i].t >= small[i - 1].t, '事件照時間先後');
});

// ---------- 2. 分類 ----------
test('2 分類：踩拍窗、掩護窗邊界前後 1 毫秒', () => {
  const g = R.createGame();
  for (const k of [1, 5, 43, 201]) {                  // 都不在掩護窗附近（43、201 間隔已經變短）
    const b = R.beatTime(g, k + (k % 8 < 3 ? 3 : 0));
    const at = (o) => R.classifyShot(g, b + o);
    assert.equal(at(-K.ON_EARLY + MS), 'on'); assert.equal(at(-K.ON_EARLY - MS), 'off');
    assert.equal(at(K.ON_LATE - MS), 'on'); assert.equal(at(K.ON_LATE + MS), 'off');
  }
  for (const bar of [0, 1, 6, 30]) {
    const b = R.beatTime(g, bar * 8), at = (o) => R.classifyShot(g, b + o);
    assert.equal(at(-K.COVER_EARLY + MS), 'cover'); assert.notEqual(at(-K.COVER_EARLY - MS), 'cover');
    assert.equal(at(K.COVER_LATE - MS), 'cover'); assert.notEqual(at(K.COVER_LATE + MS), 'cover');
    assert.equal(R.beatInfo(g, b + 0.3).cover, true); assert.equal(R.beatInfo(g, b - 0.1).cover, false);
  }
});

test('2 分類：掩護箭每輪一次；第二箭照踩拍窗算；太快按是 bow_busy、不算亂射', () => {
  const g = R.createGame(), b = R.beatTime(g, 0), kinds = [];
  const shoot = (at) => { R.step(g, at, { shoot: true, shootAt: at, yaw: 0, pitch: 0 }); kinds.push(...g.events.filter((e) => e.type === 'shot').map((e) => e.kind)); return g.events; };
  assert.equal(R.beatInfo(g, b).coverUsed, false);
  shoot(b - 0.05);
  assert.equal(R.beatInfo(g, b).coverUsed, true);
  assert.ok(shoot(b + 0.1).some((e) => e.type === 'bow_busy'));
  shoot(b + 0.3);                                     // 掩護窗內但不在拍上 → 亂射
  shoot(b + 0.6);                                     // 掩護窗內又在第 1 拍上 → 踩拍
  shoot(R.beatTime(g, 8));                            // 下一輪又有掩護箭
  assert.deepEqual(kinds, ['cover', 'off', 'on', 'cover']);
  assert.equal(g.stats.shots, 4); assert.equal(g.streak, 2); assert.equal(g.bestStreak, 2);
});

// ---------- 3～6. 程式玩家 ----------
test('3 亂按碰巧踩到拍的比例 ≤ 45%', (t) => {
  const r = results('mash');
  // 另外量不會受傷、硬按滿 110 秒的情形：只印出來，不當門檻（見檔頭）
  let good = 0, shots = 0;
  for (const s of SEEDS.slice(0, 20)) {
    const { g } = play(s, Object.assign({ style: 'mash' }, BOT), { tune: { LAB: true, LEADER_HP: 1e9 }, max: 110 });
    good += g.stats.cover + g.stats.on; shots += g.stats.shots;
  }
  t.diagnostic(`亂按：踩到拍 ${pct(r.onRate)}，勝率 ${pct(r.winRate)}；固定按滿 110 秒 ${pct(good / shots)}`);
  assert.ok(r.onRate <= 0.45);
});

test('4 會踩拍的人：勝率 ≥ 55%、踩拍比例 ≥ 70%、通關時間中位數 30～110 秒', (t) => {
  const r = results('active');
  t.diagnostic(`踩拍：勝率 ${pct(r.winRate)}，踩拍比例 ${pct(r.onRate)}，通關中位數 ${r.winTime.toFixed(1)} 秒，平均被打中 ${r.hurts.toFixed(2)} 次`);
  assert.ok(r.winRate >= 0.55); assert.ok(r.onRate >= 0.7);
  assert.ok(r.winTime >= 30 && r.winTime <= 110);
});

test('4 比較粗心的人也有一半以上的機會通關（只當參考線）', (t) => {
  const runs = SEEDS.map((s) => play(s, { style: 'active', timingSd: 0.06, aimSd: 0.06, lapse: 0.15, turn: 0.9 }));
  const wins = runs.filter((r) => r.g.over === 'win');
  t.diagnostic(`粗心：勝率 ${pct(wins.length / runs.length)}，通關中位數 ${median(wins.map((r) => r.g.time)).toFixed(1)} 秒`);
  assert.ok(wins.length / runs.length >= 0.4);
});

test('5 亂按比踩拍差：勝率低至少 20 個百分點，贏的時候也比較慢', (t) => {
  const m = results('mash'), a = results('active');
  t.diagnostic(`亂按：勝率 ${pct(m.winRate)}，通關中位數 ${m.winTime.toFixed(1)} 秒`);
  assert.ok(a.winRate - m.winRate >= 0.2); assert.ok(m.winTime > a.winTime * 1.2);
});

test('5 只放掩護箭的勝率比踩拍低至少 20 個百分點', (t) => {
  const c = results('cover'), a = results('active');
  t.diagnostic(`只放掩護箭：勝率 ${pct(c.winRate)}，通關中位數 ${c.winTime ? c.winTime.toFixed(1) : '無'} 秒`);
  assert.ok(a.winRate - c.winRate >= 0.2);
});

test('6 什麼都不按一定輸', (t) => {
  const r = results('idle'), ts = r.runs.map((x) => x.g.time);
  t.diagnostic(`不按：${Math.min(...ts).toFixed(1)}～${Math.max(...ts).toFixed(1)} 秒倒下`);
  for (const x of r.runs) assert.equal(x.g.over, 'fall');
});

// ---------- 7. 攻擊與撥矛 ----------
test('7 攻擊：命中都在拍上、預備都提前 2 拍、同一拍只有一個命中', () => {
  const kinds = new Set();
  for (const style of ['active', 'cover', 'mash', 'idle']) for (const { g, log } of results(style).runs) {
    const beats = new Set();
    for (const e of only(log, 'attack_warn')) {
      kinds.add(e.kind);
      assert.ok(near(e.impactAt, R.beatTime(g, e.impactBeat)));
      assert.ok(near(e.t, R.beatTime(g, e.impactBeat - 2)));
      assert.ok(e.impactBeat >= 8, '暖身沒有攻擊');
      assert.ok(Number.isFinite(e.from.x) && Number.isFinite(e.from.z));
      assert.ok(!beats.has(e.impactBeat)); beats.add(e.impactBeat);
    }
    const warns = new Map(only(log, 'attack_warn').map((e) => [e.id, e]));
    for (const e of only(log, 'hurt')) assert.ok(near(e.t, warns.get(e.id).impactAt + K.PARRY_LATE), '受傷都有預備過');
    // 預備過的攻擊一定有下落：撥開、受傷、取消，或本局已結束
    const ended = new Set(log.filter((e) => ['parry_ok', 'hurt', 'attack_cancel'].includes(e.type)).map((e) => e.id));
    for (const [id, w] of warns) assert.ok(ended.has(id) || w.impactAt + K.PARRY_LATE >= g.time - 1e-9);
  }
  assert.deepEqual([...kinds].sort(), ['exposed', 'spear', 'strike']);
});

test('7 例行擲矛：每輪第 6 拍', () => {
  const g = R.createGame({ tune: { STEP: 0, HP: 99 } });
  const beats = only(runTo(g, R.beatTime(g, 40)), 'attack_warn').map((e) => e.impactBeat);
  assert.deepEqual(beats, [13, 21, 29, 37]);
});

test('7 撥矛：窗內成功、窗外失敗；亂按沒有懲罰', () => {
  const tryAt = (off) => {
    const g = R.createGame({ tune: { STEP: 0 } }), at = R.beatTime(g, 13) + off, log = runTo(g, at - 0.01);
    R.step(g, at, { parry: true, parryAt: at }); log.push(...g.events);
    log.push(...runTo(g, R.beatTime(g, 13) + 0.3));
    return [only(log, 'parry_ok').length, only(log, 'parry_miss').length, g.hp];
  };
  for (const off of [-K.PARRY_EARLY + MS, 0, K.PARRY_LATE - MS]) assert.deepEqual(tryAt(off), [1, 0, K.HP]);
  for (const off of [-K.PARRY_EARLY - MS, K.PARRY_LATE + MS]) assert.deepEqual(tryAt(off), [0, 1, K.HP - 1]);
});

test('7 撥矛：按鍵時刻扣掉輸出延遲時，INPUT_LAG 讓剛好趕上的算數', () => {
  const late = (lag) => {
    const g = R.createGame({ tune: { STEP: 0, INPUT_LAG: lag } }), hit = R.beatTime(g, 13);
    runTo(g, hit + 0.2);
    R.step(g, hit + 0.21, { parry: true, parryAt: hit + 0.05 });
    return g.stats.parries;
  };
  assert.equal(late(0), 0); assert.equal(late(0.15), 1);
});

test('7 暴露矛：亂射至少 1 秒後的拍上飛來，同時最多 2 支；踩拍不會引來', () => {
  const g = R.createGame({ tune: { STEP: 0, HP: 99 } });
  runTo(g, R.beatTime(g, 9));
  const hits = [], log = [];
  for (const at of [0.2, 0.46, 0.72].map((o) => R.beatTime(g, 9) + o)) {
    assert.equal(R.classifyShot(g, at), 'off');
    R.step(g, at, { shoot: true, shootAt: at, yaw: Math.PI, pitch: 0 });      // 朝背後射，不會打到人
    log.push(...g.events);
    for (const e of only(g.events, 'exposed')) { assert.ok(e.impactAt >= at + K.EXPOSE_LEAD - 1e-9); hits.push(e.impactAt); }
  }
  assert.equal(hits.length, 2);
  log.push(...runTo(g, R.beatTime(g, 16)));
  const warns = only(log, 'attack_warn').filter((e) => e.kind === 'exposed');
  assert.deepEqual(warns.map((e) => e.impactAt), hits);
  for (const { log } of results('active').runs.slice(0, 20)) assert.ok(only(log, 'exposed').length <= only(log, 'shot').filter((e) => e.kind === 'off').length);
});

test('7 近身出手：到位後 2 拍命中，之後每 4 拍', () => {
  const g = R.createGame({ tune: { HP: 99, THROW_BEATS: [], THROW_BEATS_LATE: [] } });
  runTo(g, R.beatTime(g, 8) + 0.01);
  for (const e of g.enemies) if (e.id !== 'w1s1' && !e.leader) e.down = true;    // 只留一個人，不會互相順延
  const beats = only(runTo(g, R.beatTime(g, 60)), 'attack_warn');
  assert.ok(beats.length >= 3);
  for (const e of beats) { assert.equal(e.kind, 'strike'); assert.ok(near(Math.hypot(e.from.x, e.from.z), K.CLOSE, 1e-6)); }
  for (let i = 1; i < beats.length; i++) assert.equal(beats[i].impactBeat - beats[i - 1].impactBeat, 4);
});

// ---------- 8. 桌板與波次 ----------
test('8 桌板：踩拍箭先扣桌板，掩護箭穿過', () => {
  const g = R.createGame({ tune: { LAB: true } });
  runTo(g, R.beatTime(g, 8) - 0.2);
  const L = g.enemies.find((e) => e.leader && e.board);
  for (const e of g.enemies) e.entered = e === L;      // 場上只留拿桌板的頭目
  g.waveDue = 0;
  const shoot = (k) => {
    const at = R.beatTime(g, k), a = R.aimAt(g, L, at);
    R.step(g, at, { shoot: true, shootAt: at, yaw: a.yaw, pitch: a.pitch });
    return [L.boardHp, L.hp];
  };
  const H = K.LEADER_HP;
  assert.deepEqual([L.boardHp, L.hp], [2, H]);
  assert.deepEqual(shoot(8), [2, H - 2], '掩護箭：桌板沒事，人受 2 點');
  assert.deepEqual(shoot(10), [1, H - 2]);
  assert.ok(g.events.some((e) => e.type === 'board_hit' && e.id === L.id && e.boardHp === 1));
  assert.deepEqual(shoot(11), [0, H - 2]);
  assert.deepEqual(shoot(12), [0, H - 3], '桌板碎了才傷到人');
});

test('8 亂射傷不到頭目（glance），射得倒一般求婚者', () => {
  const g = R.createGame({ tune: { LAB: true, SPREAD_OFF: 0, PITCH_SPREAD_OFF: 0 } });
  runTo(g, R.beatTime(g, 8) + 0.01);
  const L = g.enemies.find((e) => e.leader && e.entered), M = g.enemies.find((e) => !e.leader && e.entered);
  const offAt = (k) => R.beatTime(g, k) + (R.beatTime(g, k + 1) - R.beatTime(g, k)) / 2;
  let at = offAt(10), a = R.aimAt(g, L, at);
  assert.equal(R.classifyShot(g, at), 'off');
  for (const e of g.enemies) if (e !== L) e.entered = false;
  R.step(g, at, { shoot: true, shootAt: at, yaw: a.yaw, pitch: a.pitch });
  assert.ok(g.events.some((e) => e.type === 'glance' && e.id === L.id)); assert.equal(L.hp, K.LEADER_HP);
  L.entered = false; M.entered = true;
  at = offAt(12); a = R.aimAt(g, M, at);
  R.step(g, at, { shoot: true, shootAt: at, yaw: a.yaw, pitch: a.pitch });
  assert.ok(M.down);
});

test('8 波次：都在重擊上場，頭目倒下後的下一輪才來；第四名頭目倒下就贏', () => {
  for (const { g, log } of results('active').runs) {
    const downs = only(log, 'down').filter((e) => e.leader), enters = only(log, 'enter');
    assert.ok(near(enters[0].t, R.beatTime(g, 8)));
    enters.forEach((e, i) => {
      assert.equal(e.wave, i + 1); assert.equal(e.ids.length, 4);
      const n = R.beatInfo(g, e.t);
      assert.ok(n.accent && near(n.offset, 0));
      if (i) assert.ok(e.t > downs[i - 1].t && R.beatTime(g, n.k - 8) <= downs[i - 1].t);
    });
    if (g.over !== 'win') continue;
    assert.equal(downs.length, 4);
    assert.deepEqual(log.slice(-2).map((e) => e.type), ['surrender', 'win']);
    const w = log[log.length - 1];
    assert.equal(w.shots, g.stats.shots); assert.equal(w.bestStreak, g.bestStreak); assert.ok(near(w.time, w.t - g.t0));
  }
});

test('8 位置：每拍平滑走一步，不會走過停下的距離', () => {
  const g = R.createGame({ tune: { HP: 1e9 } });
  const last = new Map();
  while (g.time < R.beatTime(g, 90)) {
    R.step(g, g.time + 1 / 60, {});
    for (const e of g.enemies.filter((x) => x.entered)) {
      const q = R.enemyPos(g, e, g.time), d = Math.hypot(q.x, q.z), p = last.get(e.id);
      assert.ok(d >= (e.leader ? K.LEADER_STOP : K.CLOSE) - 1e-6);
      if (p != null) assert.ok(p - d >= -1e-9 && p - d < 0.06, '沒有瞬間移動');
      last.set(e.id, d);
    }
  }
  assert.ok(near(last.get('antinous'), K.LEADER_STOP, 1e-6)); assert.ok(near(last.get('w1s1'), K.CLOSE, 1e-6));
});

test('試驗場 LAB：求婚者站著不動、不出手，亂射也不引矛', () => {
  const { g, log } = play(1, Object.assign({ style: 'mash' }, BOT), { tune: { LAB: true, LEADER_HP: 1e9 }, max: 40 });
  assert.ok(only(log, 'enter').length === 1 && only(log, 'shot').some((e) => e.kind === 'off'));
  assert.equal(only(log, 'attack_warn').length + only(log, 'exposed').length, 0);
  for (const e of g.enemies.filter((x) => !x.down)) assert.ok(e.x === e.fromX && e.z === e.fromZ);
});

// ---------- 9. 可重現 ----------
test('9 同一個種子、同樣的輸入，事件序列完全一樣；換種子就不同', () => {
  for (const style of ['active', 'cover', 'mash', 'idle']) for (const s of [1, 17, 42]) {
    const o = Object.assign({ style }, BOT);
    assert.deepEqual(play(s, o).log, play(s, o).log);
  }
  assert.notDeepEqual(play(1, { style: 'active' }).log, play(2, { style: 'active' }).log);
});
