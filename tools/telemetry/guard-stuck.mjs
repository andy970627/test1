#!/usr/bin/env node
/* 衛兵卡牆量測（12/23）：把衛兵和目標放到各區隨機的位置，分狀態看有沒有頂著牆或障礙物走不動。只量，不改規則。
 *
 *   node tools/telemetry/guard-stuck.mjs [--n 60] [--t '{"HUNT_NAV":true}'] [--solid] [--rules 另一份 risset.js] [--zones 3,4]
 *
 * 「卡住」＝他這時該走路，實際移動卻不到應有速度的兩成，連續 0.5 秒以上。
 * 狀態：巡邏、查看（走過去）、查看完走回、追殺（往最後知道的位置）、搜索（影子路線與附近亂走）、走回崗位（從區內任一點）。
 * 玩家移到地圖外，只看衛兵怎麼走；追到人、過關率另外用 hunt-chase.mjs 和 final-map-sim.mjs 量。
 */
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : (process.argv[i + 1] === undefined || /^--/.test(process.argv[i + 1]) ? true : process.argv[i + 1]); };
const P = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../prototypes/troy-prologue');
const R = require(path.resolve(String(arg('rules', path.join(P, 'risset.js')))));
let L = R.resolveLevel(require(path.join(P, 'level-troy-final.js')));
if (arg('solid', false)) L = require(path.join(P, 'feat-solid.js')).apply(L);
const { PAGE_T } = require('./feet-player.js');
const T = Object.assign({}, PAGE_T, { GUARD_NAV: true }, JSON.parse(arg('t', '{}')));
const N = +arg('n', 60), ZONES = String(arg('zones', '2,3,4,5,6,7')).split(',').map(Number), DT = 1 / 60;
const rects = L.walls.flatMap((w) => (w.walkCore || [w]).map((r) => ({ x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1, name: w.name })));
const gap = (x, z, r) => Math.hypot(x - Math.max(r.x0, Math.min(x, r.x1)), z - Math.max(r.z0, Math.min(z, r.z1)));
const free = (x, z) => x > 0.35 && z > 0.35 && x < 89.6 && z < 29.6 && !rects.some((r) => gap(x, z, r) < 0.31);
const nearest = (x, z) => rects.reduce((a, r) => (gap(x, z, r) < gap(x, z, a) ? r : a), rects[0]).name;

const stats = {};
function tally(kind, tr, hits) {
  const s = stats[kind] || (stats[kind] = { n: 0, stuck: 0, sec: 0, worst: 0, at: {} });
  if (!tr) return;
  s.n++;
  if (!hits.length) return;
  s.stuck++;
  for (const h of hits) { s.sec += h.sec; s.worst = Math.max(s.worst, h.sec); const k = `區${h.zone} ${nearest(h.x, h.z)}`; s.at[k] = (s.at[k] || 0) + 1; }
}
/** 他這一刻該不該在走路；該走回傳狀態名稱。 */
function moving(q, g, t) {
  if (q.state === 'patrol') { const w = q.route[q.route.length === 1 ? 0 : q.wp]; return !(q.pause > 0) && Math.hypot(w.x - q.x, w.z - q.z) > 0.1 ? '巡邏' : null; }
  if (q.state === 'checking') { const C = q.check, to = C.phase === 'walk' ? C.walkTo : C.phase === 'back' ? C.home : null; return to && Math.hypot(to.x - q.x, to.z - q.z) > 0.1 ? (C.phase === 'walk' ? '查看' : '查看走回') : null; }
  if (q.state === 'hunted') {
    if (g.huntStartUntil != null && t < g.huntStartUntil) return null;
    if (!q.search) return q.lastKnown && Math.hypot(q.lastKnown.x - q.x, q.lastKnown.z - q.z) > 0.35 ? '追殺' : null;
    const w = q.search.route[q.search.i]; return !q.search.done && w && q.search.pause === g.T.SEARCH_PAUSE && Math.hypot(w.x - q.x, w.z - q.z) > 0.1 ? '搜索' : null;
  }
  return null;
}
/** 跑到 until 秒或 stop() 為真；回傳各狀態看到的卡住段落。 */
function watch(g, t, sec, only, rename, stop) {
  const seen = new Set(), hits = {}, run = {}, end = t + sec;
  while (t < end && g.phase === 'play') {
    t += DT; g.player.x = -50; g.player.z = -50;
    const was = g.guards.map((q) => ({ x: q.x, z: q.z, k: q.active ? moving(q, g, t) : null }));
    g.step(t, {}); g.drain();
    g.guards.forEach((q, i) => {
      if (only && q.id !== only) return;
      let k = was[i].k; const r = run[q.id];
      if (k && rename && rename[k]) k = rename[k];
      const still = k && Math.hypot(q.x - was[i].x, q.z - was[i].z) < 0.2 * g.T.PATROL_SPEED * DT;
      if (k) seen.add(k);
      if (still && r && r.k === k) r.sec += DT; else { if (r && r.sec >= 0.5) (hits[r.k] = hits[r.k] || []).push(r); run[q.id] = still ? { k, sec: DT, x: q.x, z: q.z, zone: L.guards.find((o) => o.id === q.id).zone } : null; }
    });
    if (stop && stop()) break;
  }
  for (const r of Object.values(run)) if (r && r.sec >= 0.5) (hits[r.k] = hits[r.k] || []).push(r);
  for (const k of seen) tally(k, true, hits[k] || []);
}
const mk = (zone, seed) => { const g = R.createLevel({ t0: (seed * 1.37) % 10, seed, level: L, startZone: zone, T }); g.step(2, {}); if (g.phase === 'intro') g.step(2, { start: true }); g.drain(); return g; };

for (const zone of ZONES) {
  const rng = R.mulberry32(17 + zone), A = L.zones[zone].area, ids = L.guards.filter((q) => q.zone === zone).map((q) => q.id);
  const pick = (c, r) => { for (;;) { const x = c ? c.x + (rng() * 2 - 1) * r : A.x0 + rng() * (A.x1 - A.x0), z = c ? c.z + (rng() * 2 - 1) * r : rng() * 30; if (x > A.x0 && x < A.x1 && free(x, z)) return { x, z }; } };
  for (const id of ids) watch(mk(zone, 3), 2, 60, id);
  for (let i = 0; i < N; i++) {
    const id = ids[i % ids.length];
    { const g = mk(zone, i), q = g.guards.find((o) => o.id === id), p = pick(); q.x = p.x; q.z = p.z; const w = q.route[q.wp] || q.route[0]; watch(g, 2, 40, id, { 巡邏: '走回崗位' }, () => Math.hypot(w.x - q.x, w.z - q.z) < 0.1); }
    { const g = mk(zone, i), q = g.guards.find((o) => o.id === id), a = pick(), p = pick(a, 8); q.x = a.x; q.z = a.z; g.player.x = -50; g.player.z = -50; g.step(2.02, {}); g.noise({ t: 2.02, x: p.x, z: p.z }); watch(g, 2.02, 40, null, { 巡邏: '巡邏（查看後）' }, () => !g.guards.some((o) => o.active && o.state === 'checking')); }
    { const g = mk(zone, i), q = g.guards.find((o) => o.id === id), a = pick(), p = pick(a, 9); q.x = a.x; q.z = a.z; g.player.x = p.x; g.player.z = p.z; if (g.forceHunt(id)) { for (const o of g.guards) if (o.state === 'hunted') o.lastKnown = { x: p.x, z: p.z }; watch(g, 2, 30, id, { 巡邏: '甩掉後走回' }); } }
  }
}
console.log(`開關 ${arg('t', '（整關預設）')}${arg('solid', false) ? '，棚柱火盆會擋路' : ''}，每區每種 ${N} 次`);
console.log('| 狀態 | 看到幾次 | 卡住 | 最久（秒） | 常卡的地方 |\n|---|---|---|---|---|');
for (const [k, s] of Object.entries(stats)) console.log(`| ${k} | ${s.n} | ${s.stuck}（${(s.stuck / s.n * 100).toFixed(0)}%） | ${s.worst.toFixed(1)} | ${Object.entries(s.at).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([a, n]) => `${a} ${n}`).join('、') || '—'} |`);
