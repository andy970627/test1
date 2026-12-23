#!/usr/bin/env node
/* 追殺甩掉率量測（12/08，經驗檔對照第 4 項「追殺先量、不先改」）：只印、不改規則或數值。
 *
 *   node tools/telemetry/hunt-escape-sim.mjs                      # 期末七段地圖，三種躲法各 200 次
 *   node tools/telemetry/hunt-escape-sim.mjs --n 200 --strats run,random,hide --max 60 --json out.json
 *   node tools/telemetry/hunt-escape-sim.mjs --page --t '{"HUNT_NAV":true}'   # 用整關正式開關，再疊上要比的常數
 *   node tools/telemetry/hunt-escape-sim.mjs --page --blocked --strats stand,run,circle,hide   # 你和追兵一開始隔著障礙物
 *
 * 做法（每次）：
 *   1. 用 σ0.12 程式玩家（bot.js makeBot）照路線走，走到指定的段（第 2 段起、不含腹中，依序輪流）。
 *   2. 在那一段裡，第一次「不在最響一擊、有衛兵在 4～10 公尺內」時，叫 g.forceHunt 讓最近那名衛兵發現你（和正常被發現同一段程式）。
 *      走到前已經被抓、被追，或 120 秒內等不到這個時機，就跳過這一次（另計）。
 *   3. 換成要量的躲法，最多 --max 秒：甩掉（g.hunted 變回假）、被抓（fail）、時間到還在被追。
 *   同一個 seed 三種躲法的前半段完全一樣（規則與程式玩家都是決定性的），所以三種躲法是在同一批情境比較。
 *
 * 躲法：
 *   run    只按住 Shift 跑：一直往離追兵遠的方向跑，撞牆就轉 90 度；不找影子、不停、不屏息。
 *   random 亂跑不躲：每 0.8～2 秒換一個隨機方向，一半跑、三成五走、一成五站著；不找影子、不屏息。
 *   hide   躲影子（現行程式玩家的追殺做法）：跑進最近一塊影子離搜索線最遠的角，追兵靠近就屏息。
 *
 * 另外記：被發現時同一段還有幾名衛兵、喊聲叫來查看的人數、有沒有第二名衛兵也加入追殺（11/11「一名追兵時其他衛兵不反應」）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const Bots = require('./troy-bots.js');
const R = Bots.R;
const FINAL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../prototypes/troy-prologue/level-troy-final.js');
const DT = 1 / 60;

export const STRATS = {
  run: { name: '只按住 Shift 跑' },
  random: { name: '亂跑不躲' },
  hide: { name: '躲影子（現行程式玩家）' },
  stand: { name: '站著不動' },
  circle: { name: '繞著障礙物躲' }
};

const nearestHunter = (g) => {
  let best = null, bd = 1e9;
  for (const q of g.guards) if (q.active && q.state === 'hunted') { const d = Math.hypot(q.x - g.player.x, q.z - g.player.z); if (d < bd) { bd = d; best = q; } }
  return best;
};

/** 只按住 Shift 跑：方向＝離最近追兵的反方向；被擋住（實際移動不到預期三成）就把方向轉 90 度，維持 0.6 秒。 */
function makeRunner() {
  let turn = 0, turnUntil = -1, last = null, stuck = 0, sign = 1, first = true;
  return (g) => {
    const pl = g.player, t = g.time, q = nearestHunter(g);
    let ax = 0, az = 1;
    if (q) { const dx = pl.x - q.x, dz = pl.z - q.z, d = Math.hypot(dx, dz) || 1; ax = dx / d; az = dz / d; }
    if (last) {
      const moved = Math.hypot(pl.x - last.x, pl.z - last.z);
      stuck = moved < 0.3 * g.T.WALK * g.T.RUN_SPEED_MUL * DT ? stuck + 1 : 0;
      if (stuck >= 3 && t > turnUntil) { turn = (turn + sign * Math.PI / 2); turnUntil = t + 0.6; stuck = 0; if (Math.abs(turn) > Math.PI * 1.01) { sign = -sign; turn = 0; } }
    }
    if (t > turnUntil + 1.5) turn = 0;   // 轉開一陣子後，再回到「離追兵遠」的方向
    last = { x: pl.x, z: pl.z };
    const c = Math.cos(turn), s = Math.sin(turn);
    const inp = { mx: ax * c - az * s, mz: ax * s + az * c, run: true, dash: first };
    first = false;
    return inp;
  };
}

/** 亂跑不躲：每段 0.8～2 秒，隨機方向；跑 50%、走 35%、站 15%。被擋住就提早換下一段。 */
function makeRandom(seed) {
  const rng = R.mulberry32(seed * 131 + 7);
  let until = -1, seg = null, last = null, stuck = 0, runPrev = false;
  return (g) => {
    const pl = g.player, t = g.time;
    if (last) stuck = Math.hypot(pl.x - last.x, pl.z - last.z) < 0.3 * g.T.WALK * DT && seg && seg.mode !== 'stand' ? stuck + 1 : 0;
    last = { x: pl.x, z: pl.z };
    if (t >= until || stuck >= 3) {
      const a = rng() * Math.PI * 2, m = rng();
      seg = { x: Math.cos(a), z: Math.sin(a), mode: m < 0.5 ? 'run' : m < 0.85 ? 'walk' : 'stand' };
      until = t + 0.8 + rng() * 1.2; stuck = 0;
    }
    if (seg.mode === 'stand') { runPrev = false; return {}; }
    const run = seg.mode === 'run';
    const inp = { mx: seg.x, mz: seg.z, run, dash: run && !runPrev };
    runPrev = run;
    return inp;
  };
}

/** 繞著障礙物躲：每 0.25 秒看 16 個方向，挑走過去後和追兵隔著東西、又離他遠的。 */
function makeCircler(level) {
  const geo = geometry(level);
  let until = -1, dir = null;
  return (g) => {
    const pl = g.player, t = g.time, q = nearestHunter(g);
    if (!q) return {};
    if (t >= until || !dir) {
      until = t + 0.25; let best = -1e9;
      for (let i = 0; i < 16; i++) {
        const a = i * Math.PI / 8, x = pl.x + Math.cos(a) * 0.9, z = pl.z + Math.sin(a) * 0.9;
        if (!geo.free(x, z) || !geo.free(pl.x + Math.cos(a) * 0.45, pl.z + Math.sin(a) * 0.45)) continue;
        const v = Math.hypot(x - q.x, z - q.z) + (geo.between(q.x, q.z, x, z) ? 3 : 0);
        if (v > best) { best = v; dir = { x: Math.cos(a), z: Math.sin(a) }; }
      }
    }
    return dir ? { mx: dir.x, mz: dir.z, run: true } : {};
  };
}

/** 碰撞塊的簡單幾何：free＝站得下人；between＝兩點之間隔著東西（留衛兵半徑）。 */
function geometry(level) {
  const rects = level.walls.flatMap((w) => w.walkCore || [w]);
  const free = (x, z) => x > 0.35 && z > 0.35 && x < 89.6 && z < 29.6
    && !rects.some((w) => Math.hypot(x - Math.max(w.x0, Math.min(x, w.x1)), z - Math.max(w.z0, Math.min(z, w.z1))) < 0.35);
  const between = (ax, az, bx, bz) => {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.1);
    for (let i = 1; i < n; i++) { const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n; if (rects.some((w) => x > w.x0 - 0.25 && x < w.x1 + 0.25 && z > w.z0 - 0.25 && z < w.z1 + 0.25)) return true; }
    return false;
  };
  return { free, between };
}

/** 隔著障礙物的情境：直接把你和一名衛兵放在障礙物兩側、相距 3～8 公尺，然後他發現你。 */
function placeBlocked(level, g, zone, seed) {
  const geo = geometry(level), rng = R.mulberry32(seed * 977 + 5), A = level.zones[zone].area;
  const qs = g.guards.filter((q) => q.active && q.state === 'patrol');
  if (!qs.length) return null;
  const q = qs[Math.floor(rng() * qs.length)];
  for (let k = 0; k < 4000; k++) {
    const px = A.x0 + rng() * (A.x1 - A.x0), pz = rng() * 30, a = rng() * Math.PI * 2, d = 3 + rng() * 5, x = px + Math.cos(a) * d, z = pz + Math.sin(a) * d;
    if (x < A.x0 || x > A.x1 || !geo.free(px, pz) || !geo.free(x, z) || !geo.between(x, z, px, pz)) continue;
    g.player.x = px; g.player.z = pz; q.x = x; q.z = z;
    return q;
  }
  return null;
}

/**
 * 跑一次。回傳 {seed, zone, skip, end: 'escape'|'caught'|'still', dur, dist0, others, called, joined, cause}。
 */
export function runOne(level, seed, strat, zone, o = {}) {
  const maxT = o.max || 60, waitT = 120;
  const t0 = (seed * 1.37) % 10;
  const g = R.createLevel({ t0, seed, level, startZone: o.blocked ? zone : undefined, T: Object.assign({ COVER_MODE: true }, o.T) });
  const bot = Bots.makeBot(Object.assign({ cover: true, sigma: 0.12, seed }, Bots.forBotLevel(level)));
  let t = 2, enterT = null, trig = null;
  g.step(t, {}); g.step(t, { start: true });
  const res = { seed, zone, skip: null };
  if (o.blocked) {
    const q = placeBlocked(level, g, zone, seed);
    if (!q || !g.forceHunt(q.id)) { res.skip = 'no_place'; return res; }
    res.hunter = q.id; res.dist0 = Math.hypot(q.x - g.player.x, q.z - g.player.z); trig = t;
  }
  // 前半段：程式玩家走到指定段，等時機
  while (!trig) {
    t += DT;
    if (t > 600) { res.skip = 'never_reached'; return res; }
    g.step(t, bot(g));
    g.drain();
    if (g.phase !== 'play' && g.phase !== 'intro') { res.skip = g.phase === 'win' ? 'passed' : 'failed_before'; return res; }
    if (g.hunted) { res.skip = 'hunted_before'; return res; }
    if (g.zone > zone) { res.skip = 'passed_zone'; return res; }
    if (g.zone !== zone || g.phase !== 'play') continue;
    if (enterT == null) enterT = t;
    if (t - enterT > waitT) { res.skip = 'no_chance'; return res; }
    if (g.cycle.blind) continue;
    let q = null, qd = 1e9;
    for (const o2 of g.guards) if (o2.active && o2.state === 'patrol') { const d = Math.hypot(o2.x - g.player.x, o2.z - g.player.z); if (d >= 4 && d <= 10 && d < qd) { qd = d; q = o2; } }
    if (!q) continue;
    res.dist0 = qd; res.hunter = q.id;
    // 被發現時離最近一塊影子多遠，和那塊影子是不是在追兵那一側（影子中心比你更靠近追兵）
    let sd = 1e9, sToward = false;
    for (const sh of level.shadows) {
      const cx = Math.max(sh.x0, Math.min(g.player.x, sh.x1)), cz = Math.max(sh.z0, Math.min(g.player.z, sh.z1)), d = Math.hypot(cx - g.player.x, cz - g.player.z);
      if (d < sd) { sd = d; sToward = Math.hypot((sh.x0 + sh.x1) / 2 - q.x, (sh.z0 + sh.z1) / 2 - q.z) < qd; }
    }
    res.shadow0 = sd; res.shadowToward = sToward;
    res.others = g.guards.filter((o2) => o2.active && o2 !== q).length;
    if (!g.forceHunt(q.id)) { res.skip = 'force_failed'; return res; }
    trig = t;
  }
  // 後半段：換成要量的躲法
  const ctl = strat === 'run' ? makeRunner() : strat === 'random' ? makeRandom(seed) : strat === 'stand' ? () => ({}) : strat === 'circle' ? makeCircler(level) : bot;
  const huntIds = new Set([res.hunter]), called = new Set();
  let sawAlerted = 0;
  for (const e of g.drain()) if (e.type === 'sfx' && e.a === 'hunt_call') for (const id of e.called || []) called.add(id);
  while (true) {
    t += DT;
    g.step(t, ctl(g));
    for (const e of g.drain()) {
      if (e.type !== 'sfx') continue;
      if (e.a === 'hunt_call') for (const id of e.called || []) called.add(id);
      if (e.a === 'alerted') sawAlerted++;
    }
    for (const q of g.guards) if (q.state === 'hunted') huntIds.add(q.id);
    if (g.phase === 'fail') {
      res.end = 'caught'; res.cause = g.failCode || null;
      let cq = null, cd = 1e9;
      for (const q of g.guards) { const d = Math.hypot(q.x - g.player.x, q.z - g.player.z); if (q.active && d < cd) { cd = d; cq = q; } }
      res.catcher = cq ? (cq.id === res.hunter ? 'first' : 'other') : null;
      break;
    }
    if (g.phase !== 'play') { res.end = 'other'; break; }
    if (!g.hunted) { res.end = 'escape'; break; }
    if (t - trig >= maxT) { res.end = 'still'; break; }
  }
  res.dur = t - trig;
  res.called = called.size;
  res.joined = huntIds.size - 1;
  res.alerted = sawAlerted;
  return res;
}

export function playZones(level) {
  const zs = [];
  level.zones.forEach((z, i) => { if (i >= 1 && !z.belly && level.guards.some((q) => q.zone === i)) zs.push(i); });
  return zs;
}

/** 收滿 n 次有效（沒跳過）的情境；三種躲法用同一批 seed。 */
export function simulate(level, strats, n, o = {}) {
  const zs = playZones(level), out = {}, skips = {};
  const seeds = [];
  for (let s = 1; seeds.length < n && s <= n * 10; s++) {
    const zone = zs[(s - 1) % zs.length];
    const r = runOne(level, s, strats[0], zone, o);
    if (r.skip) { skips[r.skip] = (skips[r.skip] || 0) + 1; continue; }
    seeds.push({ s, zone, first: r });
  }
  for (const st of strats) out[st] = seeds.map(({ s, zone, first }) => (st === strats[0] ? first : runOne(level, s, st, zone, o)));
  return { out, skips, zones: zs };
}

const q = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), i = (s.length - 1) * p, lo = Math.floor(i); return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo); };
const f1 = (v) => (v == null ? '—' : v.toFixed(1));
const pct = (a, b) => (b ? (a / b * 100).toFixed(0) + '%' : '—');

export function summarize(rs) {
  const n = rs.length, by = (e) => rs.filter((r) => r.end === e);
  const esc = by('escape'), ed = esc.map((r) => r.dur);
  const byZone = {};
  for (const r of rs) { const b = byZone[r.zone] || (byZone[r.zone] = { n: 0, escape: 0, caught: 0, still: 0 }); b.n++; b[r.end] = (b[r.end] || 0) + 1; }
  return {
    n, escape: esc.length, caught: by('caught').length, still: by('still').length, other: by('other').length,
    escMed: q(ed, 0.5), escP25: q(ed, 0.25), escP75: q(ed, 0.75), escP90: q(ed, 0.9),
    caughtMed: q(by('caught').map((r) => r.dur), 0.5),
    caughtByOther: by('caught').filter((r) => r.catcher === 'other').length,
    joinedAny: rs.filter((r) => r.joined > 0).length, calledAny: rs.filter((r) => r.called > 0).length,
    othersAny: rs.filter((r) => r.others > 0).length,
    byZone
  };
}

export function report(level, res, o = {}) {
  const L = [`地圖：期末七段（level-troy-final.js）；每種躲法 ${res.out[Object.keys(res.out)[0]].length} 次，同一批情境；最多追 ${o.max || 60} 秒。`,
    `被發現的段：${res.zones.map((z) => z + ' ' + level.zones[z].name).join('、')}（依序輪流）。跳過的情境：${Object.entries(res.skips).map(([k, v]) => k + ' ' + v).join('、') || '無'}。`, '',
    '| 躲法 | 甩掉 | 被抓 | 時間到還在被追 | 甩掉要幾秒（中位；四分位） | 被抓前撐幾秒（中位） | 被抓的裡面是別的衛兵抓到 | 有第二名衛兵加入追殺 | 喊聲叫來查看 |',
    '|---|---|---|---|---|---|---|---|---|'];
  const S = {};
  for (const [k, rs] of Object.entries(res.out)) {
    const s = S[k] = summarize(rs);
    L.push(`| ${STRATS[k].name} | ${pct(s.escape, s.n)}（${s.escape}） | ${pct(s.caught, s.n)}（${s.caught}） | ${pct(s.still, s.n)}（${s.still}） | ${f1(s.escMed)}；${f1(s.escP25)}～${f1(s.escP75)} | ${f1(s.caughtMed)} | ${pct(s.caughtByOther, s.caught)} | ${pct(s.joinedAny, s.n)} | ${pct(s.calledAny, s.n)} |`);
  }
  L.push('', '各段甩掉率：', '', '| 段 | ' + Object.keys(res.out).map((k) => STRATS[k].name).join(' | ') + ' |', '|---|' + Object.keys(res.out).map(() => '---|').join(''));
  for (const z of res.zones) L.push(`| ${z} ${level.zones[z].name} | ` + Object.keys(res.out).map((k) => { const b = S[k].byZone[z]; return b ? `${pct(b.escape || 0, b.n)}（抓 ${b.caught || 0}／還追 ${b.still || 0}）` : '—'; }).join(' | ') + ' |');
  L.push('');
  return { text: L.join('\n'), S };
}

function main(argv) {
  const o = { n: 200, strats: 'run,random,hide', max: 60, json: null, T: {} };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--n') o.n = +argv[++i];
    else if (argv[i] === '--strats') o.strats = argv[++i];
    else if (argv[i] === '--max') o.max = +argv[++i];
    else if (argv[i] === '--json') o.json = argv[++i];
    else if (argv[i] === '--blocked') o.blocked = true;
    else if (argv[i] === '--page') { o.T = Object.assign({}, require('./feet-player.js').PAGE_T, { GUARD_NAV: true }, o.T); delete o.T.FEET_MODE; }
    else if (argv[i] === '--t') Object.assign(o.T, JSON.parse(argv[++i]));
  }
  const level = R.resolveLevel(require(FINAL));
  const t0 = Date.now();
  const res = simulate(level, o.strats.split(','), o.n, o);
  const { text, S } = report(level, res, o);
  console.log(text);
  process.stderr.write(`[hunt-escape-sim] 完成 ${((Date.now() - t0) / 1000).toFixed(0)} 秒\n`);
  if (o.json) fs.writeFileSync(o.json, JSON.stringify({ summary: S, skips: res.skips, runs: res.out }, null, 1));
  return 0;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
