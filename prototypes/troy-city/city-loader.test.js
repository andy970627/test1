// 大城載入檔與分區找路：node --test prototypes/troy-city/city-loader.test.js
// 區檔還沒蓋好的用假的（fakeDistrict：40 道牆、3 名衛兵）；districts/d04.js 在的話就用真的。
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const R = require('../troy-prologue/risset.js');
const Bot = require('../troy-prologue/bot.js');
const { PAGE_T, makeFeetWorld } = require('../../tools/telemetry/feet-player.js');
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
  const solids = master.solids.filter((s) => !s.walkTop).concat([master.gate]).filter((s) => dist(r, (s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2) === 0);
  const ok = (x, z, m) => mine.every((p) => dist(p.rect, x, z) > 4 + m) && walls.concat(solids).every((w) => dist(w, x, z) > m) && x > r.x0 + m && x < r.x1 - m && z > r.z0 + m && z < r.z1 - m;
  for (let k = 0; walls.length < n && k < 20000; k++) {
    const x = r.x0 + rng() * W, z = r.z0 + rng() * H, a = 0.4 + rng() * 0.8, b = 0.4 + rng() * 0.8;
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

test('d04 一區用現有規則跑程式玩家：有人走到出口，沒有人卡到逾時', (t) => {
  const file = path.join(__dirname, 'districts', 'd04.js'), real = fs.existsSync(file);
  const D = real ? require(file) : Object.assign(fakeDistrict('d04', 0, 0), {   // 假的：一條直路、一名橫越的衛兵、路邊的影子和箱子
    start: { x: 112, z: 150, yaw: -Math.PI / 2 }, guards: [{ id: 'd04-g1', route: [{ x: 140, z: 135 }, { x: 140, z: 165 }] }],
    shadows: [{ x0: 110.5, z0: 147, x1: 114, z1: 153, name: '影' }, { x0: 125, z0: 147, x1: 130, z1: 153, name: '影' }, { x0: 150, z0: 147, x1: 155, z1: 153, name: '影' }],
    walls: [{ x0: 120, z0: 152, x1: 122, z1: 154, name: '箱', low: true }], botRoute: [{ x: 128, z: 150 }, { x: 152, z: 150 }, { x: 169, z: 150 }] });
  const c = Loader.build(master, GB, { d04: D }), goal = c.level.zones[1].goal, BO = Bot.forBotLevel(c.level), n = { 到了: 0, 被抓: 0, 逾時: 0 };
  assert.strictEqual(goal.port, 'p04-05');
  for (let s = 1; s <= 12; s++) {
    const g = R.createLevel({ t0: (s * 1.37) % 10, seed: s, level: c.level, nav: c.nav, startZone: 1, T: Object.assign({ COVER_MODE: true }, c.T) }), bot = Bot.makeBot(Object.assign({ cover: true, seed: s }, BO));
    let u = 2, r = '逾時'; g.step(u, {});
    while (u < 400) { u += 1 / 60; g.step(u, bot(g)); g.drain(); if (g.phase !== 'play') { r = '被抓'; break; } if (Math.hypot(g.player.x - goal.x, g.player.z - goal.z) < 1.8) { r = '到了'; break; } }
    n[r]++;
  }
  t.diagnostic((real ? '真的' : '假的') + ' d04，12 局：' + JSON.stringify(n));
  assert.ok(n.到了 > 0 && n.逾時 === 0, JSON.stringify(n));
});

test('分批啟用：每區只醒離玩家最近的幾名，數量可調；正在追人的一定醒著並占名額', () => {
  const D = fakeDistrict('d05', 0, 0), r = master.districts.find((d) => d.id === 'd05').rect, z = (r.z0 + r.z1) / 2;
  D.guards = Array.from({ length: 6 }, (_, i) => ({ id: 'd05-g' + (i + 1), route: [{ x: 180 + i * 25, z }, { x: 180 + i * 25, z: z + 4 }] }));
  const at = (g, x, t) => { g.player.x = x; g.player.z = z; g.player.y = 50; g.step(t, {}); g.drain(); return g.guards.filter((q) => q.active).map((q) => +q.id.slice(-1)).join(''); };
  const make = (opt) => game(Loader.build(master, GB, { d05: D }, opt), 1);
  let g = make();
  assert.strictEqual(at(g, 180, 2.1), '123');
  assert.strictEqual(at(g, 305, 2.2), '456');
  assert.strictEqual(at(make({ maxAwake: 1 }), 230, 2.1), '3');
  assert.strictEqual(at(make({ maxAwake: 0 }), 180, 2.1), '123456');
  // 醒著的和待命的差不多遠時不換人；明顯比較近才換
  g = make(); assert.strictEqual(at(g, 216, 2.1), '123');
  assert.strictEqual(at(g, 218.5, 2.2), '123');
  assert.strictEqual(at(g, 221, 2.3), '234');
  // 走遠了，還在查看的那一名照樣醒著
  g = make(); at(g, 180, 2.1); g.player.x = 305;
  const up = g.nav.awake(g.guards, g.player, 1, (q) => q.id === 'd05-g1');
  assert.deepStrictEqual([...up].map((q) => q.id).sort(), ['d05-g1', 'd05-g5', 'd05-g6']);
});

test('待命的照樣巡邏（idleWalk）：會走自己的路線，但不看不聽；沒開就定在原地', () => {
  const D = fakeDistrict('d05', 0, 0), r = master.districts.find((d) => d.id === 'd05').rect, z = (r.z0 + r.z1) / 2;
  D.guards = [{ id: 'd05-g1', route: [{ x: 180, z: z + 12 }] }, { id: 'd05-g2', route: [{ x: 200, z }, { x: 200, z: z + 6 }] }];
  const run = (opt) => {   // 玩家站在 g2 旁邊亂動 12 秒，可是名額給了更近的 g1，g2 一直待命
    const g = game(Loader.build(master, GB, { d05: D }, Object.assign({ maxAwake: 1 }, opt)), 1), q = g.guards.find((o) => o.id === 'd05-g2'), xs = [], zs = []; let t = 2;
    g.nav.awake = () => new Set();
    for (let k = 0; k < 720; k++) { t += 1 / 60; g.player.x = 200; g.player.z = z + 9; g.player.y = 0; g.step(t, { mx: k % 2 ? 1 : -1, mz: 0 }); g.drain(); assert.strictEqual(q.active, false); assert.strictEqual(q.state, 'patrol'); assert.strictEqual(q.susp, 0); assert.ok(!g.hunted); xs.push(q.x); zs.push(q.z); }
    return Math.max(...zs) - Math.min(...zs);
  };
  assert.ok(run({ idleWalk: true }) > 5.5);
  assert.ok(run({ idleWalk: ['d05'] }) > 5.5);
  assert.strictEqual(run({ idleWalk: ['d04'] }), 0);
  assert.strictEqual(run({}), 0);
});

test('跨區：玩家從 d04 走進 d05 會換區並存檔；追兵跟著過接口，不卡牆', () => {
  const c = cityOf(['d04', 'd05'], [0, 1]), g = game(c, 1, { CATCH_R: 0, CONTACT_MODE: null, REFLEX_MAX: 0 }), q = g.guards.find((o) => o.id === 'd04-g1'), z5 = c.zoneOf.d05;
  let t = 2;
  g.player.x = 176; g.player.z = 139; q.x = 160; q.z = 165; g.step(t += 1 / 60, {});
  assert.strictEqual(g.zone, z5); assert.strictEqual(g.checkpoint, z5);
  q.state = 'hunted'; q.lastKnown = { x: 176, z: 139 }; q.knownAt = t; g.hunted = true; g.huntPhase = 'hunt'; g.huntCount = { phase: 'hunt', n: 0, lose: 9, search: 9 }; g.huntKnownIdx = g.cycle.index; g.huntKnownAt = t;
  for (let k = 0; k < 60 * 30 && Math.hypot(q.x - 176, q.z - 139) > 1; k++) { t += 1 / 60; g.player.y = 50; g.huntKnownIdx = g.cycle.index; q.lastKnown = { x: 176, z: 139 }; g.step(t, {}); g.drain(); }
  assert.ok(Math.hypot(q.x - 176, q.z - 139) <= 1, `追兵停在（${q.x.toFixed(1)}, ${q.z.toFixed(1)}）`);
  g.retry(); assert.strictEqual(g.zone, z5);
  assert.ok(Math.hypot(g.player.x - c.level.zones[z5].start.x, g.player.z - c.level.zones[z5].start.z) < 0.01);
});

// 三區的區檔還在各自的分支上，合到一起以前這項會標「略過」
const TRIO = ['d01', 'd04', 'd05'], trioFile = (id) => path.join(__dirname, 'districts', id + '.js');
test('d01、d04、d05 接起來：程式玩家從木馬一路走到大街尾，被抓就從存檔點重來', { skip: !TRIO.every((id) => fs.existsSync(trioFile(id))) && '區檔還沒到齊' }, (t) => {
  const c = Loader.build(master, GB, Object.fromEntries(TRIO.map((id) => [id, require(trioFile(id))]))), Z = c.level.zones;
  const T = Object.assign({}, PAGE_T, c.T), level = R.resolveLevel(c.level), make = makeFeetWorld(R, Bot.makeBot, level, Bot.forBotLevel(level)), P = { sigma: 0.12, avoid: true, kill: true, waitP: 0.6 };
  const goal = Z[3].botRoute[Z[3].botRoute.length - 1], lost = { d01: 0, d04: 0, d05: 0 };   // 下一區還沒蓋，走到大街尾往北的巷口就算到
  for (let s = 1; s <= 4; s++) {
    const g = R.createLevel({ t0: s * 1.37, seed: s, level, nav: c.nav, T, startZone: 1 });
    let u = 2, me = make(s, P), ok = false; const seen = new Set([1]); g.step(u, {});
    while (u < 1500 && !ok) {
      u += 1 / 60; g.step(u, me(g)); g.drain(); seen.add(g.zone);
      for (const z of Z) if (z.district) assert.ok(g.guards.filter((q) => q.active && q.zone === z.id).length <= Loader.MAX_AWAKE, z.district + ' 醒著的衛兵超過上限');
      ok = Math.hypot(g.player.x - goal.x, g.player.z - goal.z) < 1.8;
      if (g.phase !== 'play') { lost[Z[g.zone].district]++; g.retry(); me = make(s * 100 + g.retries, P); }
    }
    assert.ok(ok, `第 ${s} 局停在（${g.player.x.toFixed(1)}, ${g.player.z.toFixed(1)}）`);
    assert.strictEqual(seen.size, 3); assert.strictEqual(g.checkpoint, 3);
  }
  t.diagnostic('4 局都走到底，途中被抓：' + JSON.stringify(lost));
});

// 12/25 在試玩頁抓到：衛城坡道的石塊離平台剛好 0.6 公尺，追人的衛兵想從縫裡過去，擠不進去就一直站著，玩家也一直算被追
test('剛好一個身體寬的縫：追人的衛兵會繞過去，不會定在縫口', { skip: !fs.existsSync(trioFile('d04')) && '沒有 d04 區檔' }, () => {
  const c = Loader.build(master, GB, { d04: require(trioFile('d04')) }), g = R.createLevel({ t0: 0, seed: 1, level: R.resolveLevel(c.level), nav: c.nav, T: Object.assign({}, PAGE_T, c.T, { HUNT_NAV: true }), startZone: 1 });
  g.step(1, {}); const a = { x: 137.314, z: 136.1 }, b = { x: 137.314, z: 133.7 }, P = g.nav.path(a, b);
  assert.ok(P && P.pts.length > 1 && P.len > 3, '應該繞過石塊，不是直直穿過縫：' + JSON.stringify(P));
});

test('只能往下跳的接口：玩家跳下去就爬不回來，衛兵兩邊都不過；繞得到的話走別條路', () => {
  const c = cityOf(['d02', 'd03', 'd11', 'd05', 'd01', 'd04']), p = c.ports.find((o) => o.id === 'p03-11');
  const g = game(c, c.zoneOf.d03, { CATCH_R: 0, CONTACT_MODE: null }), P = g.player;
  assert.strictEqual(p.kind, 'drop'); assert.ok(p.open);
  const push = (b, x, isP) => { const x0 = b.x; b.x += x; g.nav.oneWay(b, x0, b.z, isP); };
  P.x = p.cross.x - 0.5; P.z = p.lat;
  for (let k = 0; k < 10; k++) push(P, 0.2, true);
  assert.ok(P.x > p.cross.x + 1);
  for (let k = 0; k < 40; k++) push(P, -0.2, true);
  assert.strictEqual(P.x, p.cross.x);
  const q = { x: p.cross.x - 0.5, z: p.lat }; for (let k = 0; k < 10; k++) push(q, 0.2, false);
  assert.ok(q.x < p.cross.x);
  // 衛兵從崖下追到崖上：不穿過落差
  const a = { x: p.cross.x + 3, z: p.lat }, b = { x: p.cross.x - 3, z: p.lat }, way = g.nav.path(a, b);
  assert.ok(way && way.len > 50, way && way.len.toFixed(1));
});

test('重來：去過的別區裡放倒的衛兵不會站起來，不管區號大小；存檔那一區照舊全部復原', () => {
  const c = cityOf(['d04', 'd05', 'd06'], [0, 1]), g = game(c, c.zoneOf.d04), by = (id) => g.guards.find((q) => q.id === id); let t = 2;
  const to = (id) => { const s = c.level.zones[c.zoneOf[id]].start; g.player.x = s.x; g.player.z = s.z; g.step(t += 1 / 60, {}); assert.strictEqual(g.zone, c.zoneOf[id]); };
  to('d06'); to('d05');   // 先去區號大的，再到區號小的：存檔在 d05
  assert.ok(c.zoneOf.d06 > c.zoneOf.d05); assert.strictEqual(g.checkpoint, c.zoneOf.d05);
  for (const id of ['d04-g1', 'd05-g1', 'd06-g1']) { by(id).state = 'down'; by(id).active = false; }
  g.retry();
  assert.deepStrictEqual(['d04-g1', 'd05-g1', 'd06-g1'].map((id) => by(id).state), ['down', 'patrol', 'down']);
});

test('程式玩家穿得過任何方向的出口：大街往北、窄巷往東、城牆往西', () => {
  const ids = ['d05', 'd07', 'd10', 'd09'], D = Object.fromEntries(ids.map((id) => [id, fakeDistrict(id, 0, 0)]));
  const line = (id, a, b) => { D[id].start = { x: a.x, z: a.z, yaw: 0 }; D[id].botRoute = [a, b]; };
  line('d05', { x: 300, z: 150 }, { x: 310, z: 140 }); line('d07', { x: 312, z: 100 }, { x: 380, z: 55 }); line('d10', { x: 412, z: 60 }, { x: 414, z: 118 }); line('d09', { x: 400, z: 122 }, { x: 395, z: 130 });
  const c = Loader.build(master, GB, D), level = R.resolveLevel(c.level), T = Object.assign({}, PAGE_T, c.T), BO = Bot.forBotLevel(level), Z = level.zones;
  assert.deepStrictEqual([1, 2, 3].map((i) => Z[i].exit.axis + Z[i].exit.dir), ['z-1', 'x1', 'x-1']);
  for (const [name, make] of [['腳步玩家', () => makeFeetWorld(R, Bot.makeBot, level, BO)(1, { sigma: 0.05, avoid: true })], ['bot', () => Bot.makeBot(Object.assign({ cover: true, seed: 1 }, BO))]]) {
    const g = R.createLevel({ t0: 1, seed: 1, level, nav: c.nav, T: Object.assign({}, T, name === 'bot' ? { FEET_MODE: false } : {}), startZone: 1 }), me = make(); let t = 2; const seen = [1]; g.step(t, {});
    while (t < 400 && g.zone !== c.zoneOf.d09) { t += 1 / 60; g.step(t, me(g)); g.drain(); if (g.zone !== seen[seen.length - 1]) seen.push(g.zone); }
    assert.deepStrictEqual(seen.map((z) => Z[z].district), ids, `${name} 停在（${g.player.x.toFixed(1)}, ${g.player.z.toFixed(1)}）`);
  }
});

test('崖邊：台座與階梯的側面走不上去，正面的階梯走得通', () => {
  const c = cityOf(['d02', 'd09', 'd10'], [0, 0]), city = GB.build(master, { size: 'l', fill: 0 }), W = c.level.walls, L = W.filter((w) => w.name === '崖邊');
  assert.ok(L.length > 3);
  const free = (x, z) => !W.some((w) => dist(w, x, z) < BODY);
  // 走得到的相鄰兩點，高差都不超過一步
  for (const id of ['d02', 'd09', 'd10']) { const r = master.districts.find((d) => d.id === id).rect;
    for (let x = r.x0 + 0.5; x < r.x1 - 0.5; x += 0.25) for (let z = r.z0 + 0.5; z < r.z1 - 0.5; z += 0.25) for (const [a, b] of [[0.25, 0], [0, 0.25]]) {
      const dh = Math.abs(city.heightAt(x, z) - city.heightAt(x + a, z + b));
      if (dh > 0.6 && free(x, z) && free(x + a, z + b)) assert.fail(`${id}（${x}, ${z}）走得過 ${dh.toFixed(1)} 公尺的落差`);
    } }
  const g = game(c, c.zoneOf.d02), s = master.districts.find((d) => d.id === 'd02').stairs, up = g.nav.path({ x: 58, z: 100 }, { x: 58, z: 70 });
  assert.ok(up && up.pts.length > 1 && hitOnPath(c.level, { x: 58, z: 100 }, up.pts) === null);   // 台座西側要繞到階梯才上得去
  assert.ok(up.pts.some((p) => p.x > s.x0 - 1));
  const down = g.nav.path({ x: 415, z: 100 }, { x: 390, z: 122 }); assert.ok(down && down.len < 60);
});

test('高低差：崖下的衛兵抓不到、也看不到崖上的玩家；同一層照舊，斜坡一公尺內不影響', () => {
  const c = cityOf(['d03', 'd11', 'd09'], [0, 1]), p = c.ports.find((o) => o.id === 'p03-11');
  const run = (px, qx, z, hunted) => {
    const g = game(c, c.zoneOf.d11, { CONTACT_MODE: null, REFLEX_MAX: 0 }), q = g.guards.find((o) => o.id === 'd11-g1'); let t = 2;
    for (let k = 0; k < 40 && g.phase === 'play'; k++) {
      Object.assign(g.player, { x: px, z, y: 0 }); q.x = qx; q.z = z; q.yaw = R.yawTo(px - qx, 0);
      if (hunted) { q.state = 'hunted'; q.lastKnown = { x: px, z }; q.knownAt = t; g.hunted = true; }
      g.step(t += 1 / 60, {}); g.drain();
    }
    return { fail: g.phase === 'fail', state: q.state, susp: q.susp };
  };
  const x = p.cross.x, z = p.lat;
  assert.ok(run(x + 1.4, x + 1, z, true).fail);              // 同在崖下：抓得到（對照）
  assert.ok(!run(x - 0.4, x + 0.4, z, true).fail);           // 隔著 12 公尺的崖：抓不到
  const near = run(x + 3, x + 1, z), up = run(x - 1, x + 1, z);
  assert.ok(near.state !== 'patrol' || near.susp > 0); assert.ok(up.state === 'patrol' && !up.susp, JSON.stringify(up));
  assert.strictEqual(game(c, c.zoneOf.d09).nav.rise({ x: 340, z: 150 }, { x: 345, z: 150 }), 0);
});
