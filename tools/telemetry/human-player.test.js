// 像真人的程式玩家與「超出真人範圍」檢查（12/25）：手和眼睛的限制真的有作用、舊玩家照舊被標不可用、關掉限制就回到舊玩家的水準。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { R, makeBot, forBotLevel } = require('./troy-bots.js');
const { makeFeetWorld, PAGE_T } = require('./feet-player.js');
const { makeHumanWorld } = require('./human-player.js');
const { makeAudit, summarize, judge } = require('./human-range.js');
const level = R.resolveLevel(require('../../prototypes/troy-prologue/level-troy-final.js'));
const old = makeFeetWorld(R, makeBot, level, forBotLevel(level)), human = makeHumanWorld(R, level, old);
const NORMAL = { sigma: 0.12, avoid: true, kill: true, waitP: 0.6 };

function run(zone, seed, make, P, each) {
  const g = R.createLevel({ t0: (seed * 1.37) % 10, seed, level, T: PAGE_T, startZone: zone }), p = make(seed, P), a = makeAudit(level, human.sees);
  let t = 2; g.step(t, {}); if (g.phase === 'intro') g.step(t, { start: true });
  while (g.phase === 'play' && t < 92 && g.zone <= zone) { t += 1 / 60; const inp = p(g); a.frame(g, inp, p.know ? p.know() : null); if (each) each(g, inp, p); g.step(t, inp); g.drain(); }
  return { pass: g.phase === 'win' || g.zone > zone, b: a.result() };
}
const batch = (zone, n, make, P) => Array.from({ length: n }, (_, i) => run(zone, i + 1, make, P));

test('新玩家每一區都在真人範圍內；舊玩家會被標不可用，而且抓得到轉頭、屏息、隔牆知道三項', () => {
  for (const z of [3, 5, 7]) assert.deepEqual(judge(summarize(batch(z, 12, human, { ...NORMAL, human: true }).map((r) => r.b))), [], '第 ' + z + ' 區');
  const bad = judge(summarize(batch(5, 12, old, NORMAL).map((r) => r.b)));
  for (const k of ['turnMax', 'snap', 'breath', 'breathShort', 'wall']) assert.ok(bad.includes(k), k);
});

test('腳步一律朝鏡頭前方、左右腳輪流；屏息至少按 0.6 秒', () => {
  for (let seed = 1; seed <= 6; seed++) {
    let last = null, br = null;
    run(5, seed, human, { ...NORMAL, human: true }, (g, inp) => {
      if (inp.mx || inp.mz) assert.ok(Math.hypot(inp.mx + Math.sin(inp.yaw), inp.mz + Math.cos(inp.yaw)) < 1e-9);
      if (inp.foot) { assert.notEqual(inp.foot, last); last = inp.foot; }
      if (inp.breath && br == null) br = g.time; else if (!inp.breath && br != null) { assert.ok(g.time - br >= 0.6 - 1e-6, '只按 ' + (g.time - br)); br = null; }
    });
  }
});

test('看得到與看不到：前方看得到、背後看不到、高牆擋住看不到', () => {
  const w = { x0: 10, x1: 11, z0: 0, z1: 20 }, sees = makeHumanWorld(R, { walls: [w] }, old).sees, east = -Math.PI / 2;
  assert.equal(sees({ x: 2, z: 5 }, east, { x: 8, z: 5 }), true);
  assert.equal(sees({ x: 2, z: 5 }, -east, { x: 8, z: 5 }), false);
  assert.equal(sees({ x: 2, z: 5 }, east, { x: 14, z: 5 }), false);
  assert.equal(makeHumanWorld(R, { walls: [{ ...w, low: true }] }, old).sees({ x: 2, z: 5 }, east, { x: 14, z: 5 }), true);
});

test('關掉所有限制就回到舊玩家的水準（這一層本身沒有把玩家變笨）', () => {
  const free = { TURN_V: 1000, TURN_A: 1e6, SWITCH: 0, STICK: 0, SCAN: 0, REACT: 0, OMNI: true, BR_HOLD: 0, BR_GAP: 0 };
  const n = 40, rate = (l) => l.filter((r) => r.pass).length / n, a = rate(batch(5, n, old, NORMAL)), b = rate(batch(5, n, human, { ...NORMAL, human: free }));
  assert.ok(Math.abs(a - b) <= 0.15, `舊 ${a}、關掉限制 ${b}`);
});

test('檢查本身：真的瞬間轉頭、狂點屏息會被抓到，慢慢轉不會', () => {
  const g = { time: 0, player: { x: 2, z: 5, yaw: 0 }, guards: [] }, go = (f) => { const a = makeAudit(level, () => false); for (let i = 0; i < 600; i++) { g.time = i / 60; a.frame(g, f(i), []); } return judge(summarize([a.result()])); };
  assert.deepEqual(go((i) => ({ yaw: i * 0.05 })), []);
  assert.ok(go((i) => ({ yaw: i % 120 < 60 ? 0 : Math.PI })).includes('snap'));
  assert.ok(go((i) => ({ yaw: 0, breath: i % 12 < 6 })).includes('breathShort'));
});
