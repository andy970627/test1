// 執行：node --test prototypes/bow-opening/rules.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('./rules.js');

const T = R.TUNING, H = T.heart, DT = 1 / 60;
const types = evs => evs.map(e => e.type);
const firstFlight = p => p.events.find(e => e.type === 'fire').flight;

// N 個種子各射一箭，回傳穿過十二孔的比例和平均偏差（弧度）
function shots(bot, n = 200) {
  let win = 0, dev = 0;
  for (let i = 0; i < n; i++) {
    const f = firstFlight(R.playThrough({ phase: 'aim' }, 1000 + i, { listenBars: 0, ...bot }, DT, 60));
    win += f.res.win ? 1 : 0; dev += f.deviation;
  }
  return { rate: win / n, dev: dev / n };
}

test('心跳不中斷：整段從開場到字卡，任何兩下的間隔都不超過平靜時的間隔', () => {
  // 模擬聲音層：每一格問一次「這一格有沒有心跳」，連同一次射偏、放開、重拉
  const round = R.createRound({}, R.createRng(3), 0);
  const miss = R.createBot({ release: 'loose', looseP: 0.95, aimError: { yaw: 0.03, pitch: 0 } }), good = R.createBot();
  const beats = [], phases = new Set();
  let prev = 0, missed = false;
  while (round.phase !== 'card' && round.clock < 120) {
    const evs = R.stepRound(round, DT, (missed ? good : miss)(round));
    if (types(evs).includes('again')) missed = true;
    beats.push(...R.heartBeatsBetween(round.heart, prev, round.clock));
    prev = round.clock; phases.add(round.phase);
  }
  assert.ok(missed && round.phase === 'card');
  assert.deepEqual([...phases], ['story', 'string', 'aim', 'flight', 'card']);
  assert.ok(beats[0].t <= H.firstBeat + 1e-9);
  assert.ok(round.clock - beats[beats.length - 1].t <= H.restPeriod + DT);
  for (let i = 1; i < beats.length; i++) {
    const gap = beats[i].t - beats[i - 1].t;
    assert.equal(beats[i].n, beats[i - 1].n + 1, '沒有漏拍、沒有重複');
    assert.ok(gap <= H.restPeriod + 1e-9 && gap >= H.drawMin - 1e-9, `間隔 ${gap}`);
    assert.ok(beats[i].gain > 0.2, '每一下都有聲音');
  }
});

test('每 4 下有一下特別重，定神窗從那一下開始、長 0.5 秒，而且比任何間隔都短', () => {
  const h = R.createHeart(0), beats = R.heartBeatsBetween(h, 0, 30);
  beats.forEach(b => assert.equal(b.heavy, b.n % 4 === 0));
  const heavy = beats.filter(b => b.heavy), light = beats.filter(b => !b.heavy);
  assert.ok(Math.min(...heavy.map(b => b.gain)) >= 1.6 * Math.max(...light.map(b => b.gain)));
  for (const b of heavy.slice(0, 5)) {
    assert.equal(R.heartAt(h, b.t - 0.001).hold, false);
    assert.equal(R.heartAt(h, b.t + 0.001).hold, true);
    assert.equal(R.heartAt(h, b.t + 0.499).hold, true);
    assert.equal(R.heartAt(h, b.t + 0.501).hold, false);
  }
  assert.ok(H.holdLen < H.drawMin);
});

test('拉弓時心跳真的變快，幅度溫和；放開後慢慢回到平靜', () => {
  const h = R.createHeart(0);
  R.setHeartMode(h, 'draw', 5);
  const b = R.heartBeatsBetween(h, 5, 25), gap = i => b[i + 1].t - b[i].t;
  for (let i = 1; i < b.length - 1; i++) {
    assert.ok(gap(i) <= gap(i - 1) + 1e-9, '一下比一下快或到下限');
    assert.ok(gap(i) >= gap(i - 1) * 0.96, '每一下最多快 4%');
  }
  assert.ok(Math.abs(gap(b.length - 2) - H.drawMin) < 1e-9);
  R.setHeartMode(h, 'rest', 25);
  const r = R.heartBeatsBetween(h, 25, 45);
  assert.ok(r[1].t - r[0].t < 0.7);
  assert.ok(Math.abs(r[r.length - 1].t - r[r.length - 2].t - H.restPeriod) < 1e-9);
});

test('換狀態時，已經約好的下一下時刻不變', () => {
  const h = R.createHeart(0), next = R.heartBeatsBetween(h, 5, 7)[0].t;
  R.setHeartMode(h, 'draw', 5);
  assert.equal(R.heartBeatsBetween(h, 5, 7)[0].t, next);
});

test('coverMode 關掉（對照用）：重的那一下不出聲，其他照舊', () => {
  try {
    H.coverMode = false;
    const b = R.heartBeatsBetween(R.createHeart(0), 0, 20);
    assert.ok(b.length > 10 && b.every(x => !x.heavy));
  } finally { H.coverMode = true; }
});

test('定神窗裡人聲照舊，不突然安靜', () => {
  const h = R.createHeart(0);
  R.setHeartMode(h, 'draw', 0);
  for (let t = 0; t < 15; t += 0.05) assert.ok(R.crowdLevel(h, t + 0.05) >= R.crowdLevel(h, t));
});

test('定神窗內外的偏差不同：窗內幾乎不偏，窗外至少偏 10 倍，成功率差很多', () => {
  const early = shots({ holdAt: 0.1 }), late = shots({ holdAt: 0.45 });
  const mid = shots({ release: 'loose', looseP: 0.5 }), end = shots({ release: 'loose', looseP: 0.95 });
  for (const s of [early, late]) assert.ok(s.rate >= 0.98, `窗內成功率 ${s.rate}`);
  for (const s of [mid, end]) {
    assert.ok(s.rate <= 0.35, `窗外成功率 ${s.rate}`);
    assert.ok(s.dev >= 10 * late.dev, `窗外偏差 ${s.dev}、窗內 ${late.dev}`);
  }
});

test('撐太久手會抖：錯過越多次定神窗，窗外越晃；窗內仍然射得中', () => {
  const now = shots({ release: 'loose', looseP: 0.8 }), later = shots({ release: 'loose', looseP: 0.8, holdIndex: 4 });
  assert.ok(later.dev > now.dev * 1.3, `${later.dev} > ${now.dev}`);
  assert.ok(shots({ holdIndex: 4 }).rate >= 0.98);
});

test('定神窗裡，心跳推手和起鬨都不推', () => {
  const h = R.createHeart(0), hb = R.heartAt(h, 0.4), list = [{ hitAt: 0.35, size: 1, dir: { x: 1, y: 0 }, ph: 0 }];
  assert.equal(hb.hold, true);
  assert.equal(R.heckleOffset(list, 0.4, hb).yaw, 0);
  assert.notEqual(R.heckleOffset(list, 0.4, { hold: false }).yaw, 0);
  assert.equal(T.draw.coverKick, 0);
});

test('只射一箭：程式玩家在定神窗放箭，30 個種子都一箭穿過十二孔、走到字卡', () => {
  for (let s = 0; s < 30; s++) {
    const { round, events } = R.playThrough({}, s);
    assert.equal(round.phase, 'card');
    assert.equal(round.over.passed, 12);
    assert.equal(round.over.shots, 1);
    assert.equal(firstFlight({ events }).inHold, true);
    assert.equal(events.filter(e => e.type === 'pass').length, 12);
    assert.equal(events.filter(e => e.type === 'card').length, 1);
    assert.ok(round.over.time > 25 && round.over.time < 60, `${round.over.time} 秒`);
  }
});

test('射偏一次再射中，整段仍在 90 秒內；沒有失敗狀態，直接回到瞄準', () => {
  const round = R.createRound({}, R.createRng(8), 0), evs = [];
  const miss = R.createBot({ release: 'loose', looseP: 0.9, aimError: { yaw: 0.03, pitch: 0 }, listenBars: 2 }), good = R.createBot({ listenBars: 2 });
  while (round.phase !== 'card' && round.clock < 200) {
    const e = R.stepRound(round, DT, (evs.some(x => x.type === 'again') ? good : miss)(round));
    if (e.some(x => x.type === 'again')) { assert.equal(round.phase, 'aim'); assert.equal(round.flight, null); }
    evs.push(...e);
  }
  assert.equal(evs.find(e => e.type === 'again').why, 'timing');
  assert.equal(round.over.shots, 2);
  assert.ok(round.over.time < 90, `${round.over.time} 秒`);
});

test('沒穿過的提示照原因給：沒拉滿、時機不對、沒對準', () => {
  const w = R.aimWindow();
  const why = (yaw, rel) => {
    const r = R.createRound({ phase: 'aim' }, R.createRng(1), 0);
    r.aim.yaw = yaw; r.aim.pitch = w.pitchMid;
    R.fireRound(r, { sway: { yaw: 0, pitch: 0, x: 0, y: 0 }, ...rel });
    return r.flight.why;
  };
  assert.equal(why(0, { power: 0.4, stage: 'drawing' }), 'power');
  assert.equal(why(0.03, { power: 1, stage: 'loose' }), 'timing');
  assert.equal(why(0.03, { power: 1, stage: 'hold' }), 'aim');
  assert.equal(why(0, { power: 1, stage: 'hold' }), null);
  for (const k of ['cancel', 'power', 'timing', 'aim']) assert.ok(R.TEXT.again[k]);
});

test('上弦：按住就會上好，放開只是慢慢鬆，不會失敗', () => {
  const s = { tension: 0, done: false };
  for (let i = 0; i < 60; i++) R.stepString(s, DT, true);
  const at = s.tension;
  for (let i = 0; i < 30; i++) R.stepString(s, DT, false);
  assert.ok(s.tension < at && s.tension > at * 0.5);
  for (let i = 0; i < 60 * T.string.fillTime; i++) R.stepString(s, DT, true);
  assert.equal(s.done, true);
});

test('上弦完還按著不會直接拉弓，要先放開', () => {
  const round = R.createRound({ phase: 'string' }, R.createRng(1), 0);
  for (let i = 0; i < 60 * 6; i++) R.stepRound(round, DT, { down: true });
  assert.equal(round.phase, 'aim'); assert.equal(round.draw.drawing, false);
  R.stepRound(round, DT, { down: false }); R.stepRound(round, DT, { down: true });
  assert.equal(round.draw.drawing, true);
});

test('故事可以一句一句跳過', () => {
  const round = R.createRound({}, R.createRng(1), 0), evs = [];
  for (let i = 0; i <= R.TEXT.story.length; i++) evs.push(...R.stepRound(round, DT, { skip: i > 0 }));
  assert.deepEqual(evs.filter(e => e.type === 'story').map(e => e.text), R.TEXT.story);
  assert.equal(round.phase, 'string');
});

test('拉弓上升音：拉得越滿音越高，D3 升到 A4', () => {
  let last = 0;
  for (let p = 0; p <= 1.0001; p += 0.05) { const f = R.drawPitch(p); assert.ok(f > last); last = f; }
  assert.ok(Math.abs(R.drawPitch(0) - 146.83) < 0.01 && Math.abs(R.drawPitch(1) - 440) < 0.1);
});

test('放得太早算取消，心跳照跳', () => {
  const round = R.createRound({ phase: 'aim' }, R.createRng(2), 0);
  R.stepRound(round, DT, { down: true });
  assert.ok(types(R.stepRound(round, DT, { down: false })).includes('cancel'));
  assert.equal(round.phase, 'aim'); assert.equal(round.heart.mode, 'rest'); assert.equal(round.shots, 0);
});

test('箭飛行：十二孔照順序奏完主題十二音，字卡在最後一個音奏完之後才出現', () => {
  const { round, events } = R.playThrough({ phase: 'aim' }, 5), f = round.flight;
  events.filter(e => e.type === 'pass').forEach((e, i) => { assert.equal(e.axe, i); assert.equal(e.note.midi, R.THEME12.notes[i].midi); });
  for (let i = 1; i < 12; i++) {
    assert.ok(Math.abs(f.notes[i].at - f.notes[i - 1].at - f.notes[i - 1].units * T.flight.themeUnit) < 1e-6);
  }
  const last = f.notes[11], at = t => events.find(e => e.type === t).time;
  assert.ok(at('card') - at('fire') >= last.at + last.units * T.flight.themeUnit);
});

test('再射一次：從字卡回到瞄準，箭數歸零', () => {
  const { round } = R.playThrough({ phase: 'aim' }, 5);
  R.shootAgain(round);
  assert.deepEqual([round.phase, round.shots, round.over, round.flight], ['aim', 0, null, null]);
  const bot = R.createBot();
  while (round.phase !== 'card' && round.clock < 100) R.stepRound(round, DT, bot(round));
  assert.equal(round.over.passed, 12);
});

test('給 input.now 就照音訊時鐘走；每幀 0.2 秒的慢機器，程式玩家也能走到字卡', () => {
  const round = R.createRound({ phase: 'aim' }, R.createRng(1), 100);
  R.stepRound(round, 0, { now: 100.5 });
  assert.equal(round.clock, 100.5);
  for (let s = 0; s < 20; s++) assert.equal(R.playThrough({}, 300 + s, {}, 0.2).round.phase, 'card');
});

test('同一個種子重跑，結果完全一樣', () => {
  const run = () => R.playThrough({}, 42).events.map(e => e.type + e.time);
  assert.deepEqual(run(), run());
});
