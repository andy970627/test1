// 大城載入檔與分區找路：node --test prototypes/troy-city/city-loader.test.js
// 區檔還沒蓋好的用假的（fakeDistrict：40 道牆、3 名衛兵）；districts/d04.js 在的話就用真的。
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const R = require('../troy-prologue/risset.js');
const Bot = require('../troy-prologue/bot.js');
const { PAGE_T } = require('../../tools/telemetry/feet-player.js');
const master = require('./city-master.js');
const GB = require('./city-greybox.js');
const Loader = require('./city-loader.js');

const BODY = 0.3;
const dist = (r, x, z) => Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));
const ports = GB.build(master, { size: 'l', fill: 0 }).ports;

/** 假區檔：區內隨機放 n 個箱子，避開接口附近；衛兵在空地來回。 */
function fakeDistrict(id, n = 40, guards = 3) {
  const M = master.districts.find((d) => d.id === id), r = M.rect, rng = R.mulberry32(+id.slice(1) * 71 + 5), walls = [];
  const mine = ports.filter((p) => p.a === id || p.b === id), W = r.x1 - r.x0, H = r.z1 - r.z0;
  const solids = master.solids.concat([master.gate]).filter((s) => dist(r, (s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2) === 0);
  const ok = (x, z, m) => mine.every((p) => dist(p.rect, x, z) > 4 + m) && walls.concat(solids).every((w) => dist(w, x, z) > m) && x > r.x0 + m && x < r.x1 - m && z > r.z0 + m && z < r.z1 - m;
  for (let k = 0; walls.length < n && k < 20000; k++) {
    const x = r.x0 + rng() * W, z = r.z0 + rng() * H, a = 0.4 + rng() * 1.2, b = 0.4 + rng() * 1.2;
    if (ok(x, z, 2.4)) walls.push({ x0: x - a, x1: x + a, z0: z - b, z1: z + b, name: '箱', low: walls.length % 2 === 0 });
  }
  const spot = (m) => { for (let k = 0; k < 20000; k++) { const x = r.x0 + rng() * W, z = r.z0 + rng() * H; if (ok(x, z, m)) return { x, z }; } return { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 }; };
  const s = spot(0.5);
  return { id, start: Object.assign({ yaw: 0 }, s), walls, shadows: [{ x0: s.x - 1, x1: s.x + 1, z0: s.z - 1, z1: s.z + 1, name: '影' }],
    guards: Array.from({ length: guards }, (_, i) => ({ id: id + '-g' + (i + 1), route: [spot(0.5), spot(0.5)] })), fires: [], botRoute: [] };
}
const cityOf = (ids, opt) => Loader.build(master, GB, Object.fromEntries(ids.map((id) => [id, fakeDistrict(id, ...(opt || []))])));
const ALL = master.districts.map((d) => d.id);
function game(c, zone, extra) {
  const g = R.createLevel({ t0: 0, seed: 1, level: c.level, nav: c.nav, startZone: zone, T: Object.assign({}, PAGE_T, c.T, extra) });
  g.step(2, {}); g.drain(); return g;
}
/** 沿路每 5 公分取樣，身體不碰牆。 */
function hitOnPath(level, a, pts) {
  let u = a;
  for (const p of pts) {
    const n = Math.max(1, Math.ceil(Math.hypot(p.x - u.x, p.z - u.z) / 0.05));
    for (let k = 0; k <= n; k++) { const x = u.x + (p.x - u.x) * k / n, z = u.z + (p.z - u.z) * k / n; const w = level.walls.find((o) => dist(o, x, z) < BODY - 0.01); if (w) return `${w.name}（${x.toFixed(1)}, ${z.toFixed(1)}）`; }
    u = p;
  }
  return null;
}

test('載入：十二區合成一張關卡，規則讀得進去；每名衛兵的區號對、起點落在自己那區', () => {
  const c = cityOf(ALL), g = game(c, 1);
  assert.strictEqual(c.level.zones.length, 13);
  assert.strictEqual(c.level.guards.length, 36);
  assert.strictEqual(new Set(c.level.guards.map((q) => q.id)).size, 36);
  for (const q of c.level.guards) { assert.strictEqual(c.level.zones[q.zone].district, q.id.slice(0, 3)); assert.strictEqual(g.nav.zoneAt(q.route[0].x, q.route[0].z), q.zone); }
  assert.strictEqual(c.level.zones[c.zoneOf.d09].exit.kind, 'gate');
});

test('錯的區檔會報看得懂的錯：衛兵編號重複、缺重來點、總圖沒有這一區', () => {
  const a = fakeDistrict('d04'), b = fakeDistrict('d05'); b.guards[0].id = a.guards[0].id;
  assert.throws(() => Loader.build(master, GB, { d04: a, d05: b }), /衛兵編號重複/);
  assert.throws(() => Loader.build(master, GB, { d04: Object.assign({}, a, { start: null }) }), /缺 start/);
  assert.throws(() => Loader.build(master, GB, { d99: a }), /總圖沒有 d99/);
});

test('接口：兩區都給的走得過去，鄰區沒給的封住', () => {
  const c = cityOf(['d04', 'd05']), at = (p) => (p.open ? p.cross : p.axis === 'x' ? { x: p.shut, z: p.lat } : { x: p.lat, z: p.shut }), hit = (p) => c.level.walls.some((w) => dist(w, at(p).x, at(p).z) < BODY);
  assert.ok(c.ports.length > 3);
  for (const p of c.ports) assert.strictEqual(hit(p), !p.open, p.id);
});

test('找路：全城任兩區之間都走得到、沿路不碰牆、換區只在接口', () => {
  const c = cityOf(ALL), g = game(c, 1), Z = c.level.zones, open = c.ports.filter((p) => p.kind !== 'drop');
  for (let i = 1; i < Z.length; i++) for (let j = 1; j < Z.length; j++) if (i !== j) {
    const a = Z[i].start, b = Z[j].start, P = g.nav.path(a, b), tag = Z[i].district + '→' + Z[j].district;
    assert.ok(P, tag + ' 走不到');
    assert.strictEqual(hitOnPath(c.level, a, P.pts), null, tag);
    let u = a, z0 = g.nav.zoneAt(a.x, a.z);
    for (const p of P.pts) {
      const n = Math.ceil(Math.hypot(p.x - u.x, p.z - u.z) / 0.1) || 1;
      for (let k = 1; k <= n; k++) {
        const x = u.x + (p.x - u.x) * k / n, z = u.z + (p.z - u.z) * k / n, z1 = g.nav.zoneAt(x, z);
        if (z1 !== z0) assert.ok(open.some((o) => Math.hypot(o.cross.x - x, o.cross.z - z) <= o.w / 2 + 0.2), `${tag} 在（${x.toFixed(1)}, ${z.toFixed(1)}）換區，那裡沒有接口`);
        z0 = z1;
      }
      u = p;
    }
  }
});

test('只有一區時，分區找路和原本的全圖找路一樣長', () => {
  const c = cityOf(['d04']); let graph, tools;
  R.createLevel({ level: c.level, startZone: 1, T: Object.assign({}, PAGE_T, c.T), nav: (t) => { tools = t; return c.nav(t); } });
  graph = tools.makeGraph(c.level.walls);
  const nav = c.nav(tools), rng = R.mulberry32(9), r = master.districts.find((d) => d.id === 'd04').rect; let n = 0;
  while (n < 150) {
    const [a, b] = [0, 1].map(() => ({ x: r.x0 + rng() * (r.x1 - r.x0), z: r.z0 + rng() * (r.z1 - r.z0) }));
    if (tools.blocked(a.x, a.z, BODY) || tools.blocked(b.x, b.z, BODY)) continue;
    n++; const P = nav.path(a, b), Q = tools.pathIn(graph, a, b);
    assert.ok(P && Q && Math.abs(P.len - Q.len) < 1e-6, `${JSON.stringify([a, b])}：${P && P.len} 和 ${Q && Q.len}`);
  }
});

test('被引到隔壁區的衛兵走得回自己的崗位', () => {
  const c = cityOf(['d04', 'd05', 'd12']);
  for (const [who, to] of [['d04-g1', 'd05'], ['d05-g1', 'd12'], ['d12-g1', 'd05']]) {
    const g = game(c, c.zoneOf[who.slice(0, 3)]), q = g.guards.find((o) => o.id === who), s = c.level.zones[c.zoneOf[to]].start, w = q.route[q.wp];
    q.x = s.x; q.z = s.z; let t = 2, ok = false;   // 玩家舉高 50 公尺：衛兵察覺不到，但人還在這一區、衛兵醒著
    while (t < 400 && !ok) { t += 1 / 30; g.player.y = 50; g.step(t, {}); g.drain(); ok = Math.hypot(q.x - w.x, q.z - w.z) < 0.1; }
    assert.ok(ok, `${who} 從 ${to} 回不來，停在（${q.x.toFixed(1)}, ${q.z.toFixed(1)}）`);
  }
});

test('十二區第一次繞路：只建路過的區，遠低於舊做法的 3.8 秒', (t) => {
  const c = cityOf(ALL, [40, 3]), Z = c.level.zones, time = (f) => { const a = performance.now(); f(); return performance.now() - a; };
  let g = game(c, 1); const near = time(() => g.nav.path(Z[1].start, Z[c.zoneOf.d04].start)), built = g.nav.stats.graphs;
  g = game(c, 1); const far = time(() => g.nav.path(Z[1].start, Z[c.zoneOf.d09].start)), again = time(() => g.nav.path(Z[1].start, Z[c.zoneOf.d09].start));
  t.diagnostic(`牆 ${c.level.walls.length} 道；到隔壁區 ${near.toFixed(0)} 毫秒（建 ${built} 區）；橫越全城 ${far.toFixed(0)} 毫秒（建 ${g.nav.stats.graphs} 區）；第二次 ${again.toFixed(1)} 毫秒`);
  assert.ok(built <= 4, '到隔壁區建了 ' + built + ' 區');
  assert.ok(far < 1500, '第一次繞路 ' + far.toFixed(0) + ' 毫秒');
});
