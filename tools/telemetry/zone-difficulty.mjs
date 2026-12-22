#!/usr/bin/env node
/* 各區難度量測（只量，不改規則）：正式整關的設定，每區從區起點單獨跑很多局。
 *
 *   node tools/telemetry/zone-difficulty.mjs --out <資料夾> [--n 200] [--zones 1,2,3] [--players ...] [--shard 0/4]
 *   node tools/telemetry/zone-difficulty.mjs --out <資料夾> --idle            # 各區起點站著不動 90 秒
 *   node tools/telemetry/zone-difficulty.mjs --out <資料夾> --report          # 只印彙整表
 *
 * 分段存檔：每局一行寫進 <out>/<情況>.jsonl，重跑會跳過已經有的種子，中途停了直接重下同一個指令。
 * 程式玩家（左右腳交替，一下＝一步）：對準每個踩得到的鼓點按，按的時刻加上高斯誤差。
 *   skilled 踩拍誤差 0.05 秒、會避人、會下手；normal 0.12 秒、其餘相同；
 *   nokill 同 normal，但不知道第 5 區可以從背後下手；blind 0.12 秒、不避人（照路線直走，等於最差情況）。
 *   「會避人」＝下一步會走進衛兵當下看得到的範圍或身體 1.1 公尺內就停下、衛兵靠近就往空的方向退、火把顯示起疑過半就停下憋氣。
 * 一局一條命，過了這一區就算過；180 秒沒過算逾時。
 * --set '{"guards":{"g6a":{"route":[...]}},"T":{"CONTACT_MODE":null}}' 只在記憶體裡試改（配 --tag 名稱），不動檔案。
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Bots = require('./troy-bots.js'), R = Bots.R;
const { makeFeetWorld } = require('./feet-player.js');   // 左右腳程式玩家：和整關流程檢查（tools/flow-full.mjs）共用
const LEVEL_SRC = require('../../prototypes/troy-prologue/level-troy-final.js');

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : (process.argv[i + 1] === undefined || /^--/.test(process.argv[i + 1]) ? true : process.argv[i + 1]); };
const OUT = arg('out', null), N = +arg('n', 200), TAG = arg('tag', ''), SET = JSON.parse(arg('set', '{}'));
const [SH, SHN] = String(arg('shard', '0/1')).split('/').map(Number);
const ZONES = String(arg('zones', '1,2,3,4,5,6,7')).split(',').map(Number);
const PLAYERS = { skilled: { sigma: 0.05, avoid: true, kill: true, waitP: +arg('waitp', 0.6) }, normal: { sigma: 0.12, avoid: true, kill: true, waitP: +arg('waitp', 0.6) }, nokill: { sigma: 0.12, avoid: true, waitP: +arg('waitp', 0.6) }, blind: { sigma: 0.12, avoid: false } };
const USE = String(arg('players', 'skilled,normal,nokill,blind')).split(',');
if (!OUT) { console.error('要給 --out <資料夾>'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });

// 正式整關的開關（index.html newGame() 沒帶網址參數時的樣子）
const T = Object.assign({ COVER_MODE: true, GATE_MODE: 'hits', TERRAIN_MODE: 'open', STEP_MODE: 'manual', MANUAL_TRIGGER: 'light', HUNT_MODE: 'mgs', HOP_MODE: true, HOP_HUNT_ONLY: true,
  HUNT_NO_RUN: true, MANUAL_MASH: true, HUNT_HOLD_WALK: true, CONTACT_MODE: 'mix', FEET_MODE: true, HORSE_MODE: true }, SET.T || {});
const src = JSON.parse(JSON.stringify(LEVEL_SRC));
for (const [id, o] of Object.entries(SET.guards || {})) { const q = src.guards.find((g) => g.id === id); if (!q) throw new Error('沒有衛兵 ' + id); Object.assign(q, o); }
for (const [name, o] of Object.entries(SET.shadows || {})) { const s = src.shadows.find((x) => x.name === name); if (!s) throw new Error('沒有影子 ' + name); Object.assign(s, o); }
for (const [id, o] of Object.entries(SET.zones || {})) Object.assign(src.zones.find((z) => z.id === +id), o);
const level = R.resolveLevel(src), BO = Bots.forBotLevel(level);
const makePlayer = makeFeetWorld(R, Bots.makeBot, level, BO);
function runOne(zone, seed, P, idle) {
  const jit = seed % 2 === 1, jr = R.mulberry32(seed * 7 + 3), t0 = (seed * 1.37) % 10;
  const g = R.createLevel({ t0, seed, level, T, startZone: zone });
  const player = idle ? () => ({}) : makePlayer(seed, P);
  let t = 2, hunts = 0, checks = 0, first = null; g.step(t, {}); if (g.phase === 'intro') g.step(t, { start: true });
  const lim = idle ? 92 : 182;
  while (g.phase === 'play' && t < lim && g.zone <= zone) {
    t += jit ? 1 / 144 + jr() * (1 / 30 - 1 / 144) : 1 / 60;
    g.step(t, player(g));
    for (const e of g.drain()) if (e.type === 'sfx') {
      if (e.a === 'hunt') { hunts++; if (!first) first = [+g.player.x.toFixed(1), +g.player.z.toFixed(1)]; } else if (e.a === 'check_start') checks++;
    }
  }
  const pass = !idle && (g.phase === 'win' || (g.phase === 'play' && g.zone > zone)), pl = g.player;
  let near = null, nd = 1e9; for (const q of g.guards) if (q.active) { const d = Math.hypot(q.x - pl.x, q.z - pl.z); if (d < nd) { nd = d; near = q.id; } }
  return { s: seed, pass, t: +(t - 2).toFixed(1), end: pass ? 'pass' : g.phase === 'fail' ? g.failCause || g.failCode : idle ? 'safe' : 'timeout', code: g.failCode || null,
    x: +pl.x.toFixed(1), z: +pl.z.toFixed(1), zone: g.zone, near, hunts, checks, first, hid: !!pl.hidden };
}

const file = (name) => path.join(OUT, (TAG ? TAG + '_' : '') + name);
const load = (name) => fs.readdirSync(OUT).filter((f) => f.startsWith((TAG ? TAG + '_' : '') + name + '.')).flatMap((f) => fs.readFileSync(path.join(OUT, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
const cases = arg('idle') ? ZONES.map((z) => ['z' + z + '-idle', z, null, true]) : ZONES.flatMap((z) => USE.map((p) => ['z' + z + '-' + p, z, PLAYERS[p], false]));

if (!arg('report')) for (const [name, z, P, idle] of cases) {
  const done = new Set(load(name).map((r) => r.s)), f = file(name + '.' + SH + '.jsonl');
  for (let s = 1; s <= N; s++) if (s % SHN === SH && !done.has(s)) fs.appendFileSync(f, JSON.stringify(runOne(z, s, P, idle)) + '\n');
}
else {
  const top = (a, n = 3) => { const c = {}; for (const k of a) c[k] = (c[k] || 0) + 1; return Object.entries(c).sort((x, y) => y[1] - x[1]).slice(0, n).map(([k, v]) => k + ' ×' + v).join('、') || '—'; };
  const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
  console.log('| 情況 | 局 | 過關率（95% 範圍） | 過的人中位秒數 | 被追過 | 失敗原因 | 失敗位置（2 公尺格） | 最近的衛兵 |\n|---|---|---|---|---|---|---|---|');
  for (const [name, , , idle] of cases) {
    const r = load(name), n = r.length; if (!n) continue;
    const ok = r.filter((x) => idle ? x.end === 'safe' : x.pass), bad = r.filter((x) => !ok.includes(x)), p = ok.length / n, z = 1.96, d = 1 + z * z / n;
    const c = (p + z * z / 2 / n) / d, h = z * Math.sqrt(p * (1 - p) / n + z * z / 4 / n / n) / d;
    console.log(`| ${name} | ${n} | ${(p * 100).toFixed(1)}%（${((c - h) * 100).toFixed(0)}～${((c + h) * 100).toFixed(0)}） | ${idle ? '—' : med(ok.map((x) => x.t))} | ${(r.filter((x) => x.hunts).length / n * 100).toFixed(0)}% | ${top(bad.map((x) => x.end), 5)} | ${top(bad.map((x) => `(${2 * Math.floor(x.x / 2)},${2 * Math.floor(x.z / 2)})`), 4)} | ${top(bad.map((x) => x.near))} |`);
  }
}
