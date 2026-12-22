#!/usr/bin/env node
/* 12/20 支援（教學 C）：下馬後第 2 區前段的程式玩家量測——只印、不改規則。
 *   node tools/telemetry/landing-sim.mjs [--n 30] [--map prototypes/troy-prologue/level-troy-final.js]
 * 用整關預設的常數（地形甲、火把下自己踩、追殺四點、小衝只在被追時、亂按、三擊落閂），從第 2 區落地點開始。
 * 印：每種程式玩家（完美、σ0.12、σ0.25）的整關通過率、第 2 區通過率、落地後第一次衛兵查看的秒數（中位、最早）、落地 10 秒內被查看的局數。
 */
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const Bots = require('./troy-bots.js');
const R = Bots.R;
export const MAIN_T = { COVER_MODE: true, TERRAIN_MODE: 'open', STEP_MODE: 'manual', MANUAL_TRIGGER: 'light', HUNT_MODE: 'mgs', HOP_MODE: true, HOP_HUNT_ONLY: true, MANUAL_MASH: true, GATE_MODE: 'hits' };
const med = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export function runOne(level, seed, bot, maxT = 600) {
  const g = R.createLevel({ t0: (seed * 1.37) % 10, seed, level, startZone: 2, T: MAIN_T });
  let t = 2; g.step(t, {}); g.step(t, { start: true });
  const land = t; let firstCheck = null, z2pass = false;
  while (g.phase === 'play' || g.phase === 'intro') {
    if (t > maxT) break;
    t += 1 / 60; g.step(t, bot(g));
    for (const e of g.drain()) if (e.type === 'sfx' && e.a === 'check_start' && firstCheck == null && g.zone <= 2) firstCheck = t - land;
    if (g.zone >= 3) z2pass = true;
  }
  return { win: g.phase === 'win', z2pass, firstCheck };
}

export function measure(level, n) {
  const bo = Bots.forBotLevel(level), out = {};
  for (const key of ['perfect', 'sigma12', 'sigma25']) {
    const rs = [];
    for (let s = 1; s <= n; s++) rs.push(runOne(level, s, Bots.makeBot(Object.assign({ cover: true }, key === 'perfect' ? {} : { sigma: key === 'sigma12' ? 0.12 : 0.25, seed: s }, bo))));
    const fc = rs.map((r) => r.firstCheck).filter((v) => v != null);
    out[key] = { n, win: rs.filter((r) => r.win).length, z2: rs.filter((r) => r.z2pass).length, checkMed: med(fc), checkMin: fc.length ? Math.min(...fc) : null, early: fc.filter((v) => v < 10).length };
  }
  return out;
}

/** 亂試的玩家：落地後在落地點 3 公尺內亂走（每 0.8～1.8 秒換方向、不屏息、不看拍）40 秒，量衛兵第一次查看是第幾秒、最近一次走到 9 公尺內是第幾秒 */
export function fumble(level, n) {
  const start = level.zones[2].start, fc = [], near = [];
  for (let s = 1; s <= n; s++) {
    const g = R.createLevel({ t0: (s * 1.37) % 10, seed: s, level, startZone: 2, T: MAIN_T });
    let t = 2; g.step(t, {}); g.step(t, { start: true });
    const land = t, rng = R.mulberry32(s); let f = null, nr = null, dir = [1, 0], sw = t;
    while (t < land + 40 && g.phase === 'play') {
      t += 1 / 60;
      if (t >= sw) { const a = rng() * Math.PI * 2; dir = [Math.cos(a), Math.sin(a)]; sw = t + 0.8 + rng(); }
      const P = g.player; if (Math.hypot(P.x - start.x, P.z - start.z) > 3) dir = [start.x - P.x, start.z - P.z];
      const ax = (v) => (Math.abs(v) > 0.3 ? Math.sign(v) : 0);
      g.step(t, { mx: ax(dir[0]), mz: ax(dir[1]) });
      for (const e of g.drain()) if (e.type === 'sfx' && e.a === 'check_start' && f == null) f = t - land;
      if (nr == null && g.guards.some((q) => q.zone === 2 && Math.hypot(q.x - start.x, q.z - start.z) < 9)) nr = t - land;
    }
    fc.push(f == null ? 40 : f); near.push(nr == null ? 40 : nr);
  }
  return { checkMed: med(fc), checkMin: Math.min(...fc), nearMed: med(near), nearMin: Math.min(...near) };
}

function main(argv) {
  let n = 30, map = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../prototypes/troy-prologue/level-troy-final.js');
  for (let i = 0; i < argv.length; i++) { if (argv[i] === '--n') n = +argv[++i]; else if (argv[i] === '--map') map = path.resolve(argv[++i]); }
  const level = R.resolveLevel(require(map));
  const m = measure(level, n), f = (v) => (v == null ? '—' : v.toFixed(1));
  console.log('| 程式玩家 | 整關通過 | 第 2 區通過 | 第一次被查看（中位／最早，秒） | 落地 10 秒內被查看 |\n|---|---|---|---|---|');
  for (const [k, o] of Object.entries(m)) console.log(`| ${k} | ${o.win}/${o.n} | ${o.z2}/${o.n} | ${f(o.checkMed)}／${f(o.checkMin)} | ${o.early}/${o.n} |`);
  const u = fumble(level, n);
  console.log(`\n亂試的玩家（落地點附近亂走 40 秒，${n} 局）：第一次被查看 中位 ${f(u.checkMed)}、最早 ${f(u.checkMin)} 秒；衛兵走到 9 公尺內 中位 ${f(u.nearMed)}、最早 ${f(u.nearMin)} 秒（40＝沒發生）`);
  return 0;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
