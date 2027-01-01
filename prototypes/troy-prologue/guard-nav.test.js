// 衛兵繞路（12/23）：巡邏路線走得通；查看不頂牆；被引開後從任何地方都走得回崗位；黑窗黑門只開在屋子上。
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const R = require('./risset.js');
const L = R.resolveLevel(require('./level-troy-final.js'));
const T = { COVER_MODE: true, GATE_MODE: 'hits', TERRAIN_MODE: 'open', HUNT_MODE: 'mgs', GUARD_NAV: true };
const mk = (zone, seed, extra) => { const g = R.createLevel({ t0: 1, seed, level: L, startZone: zone, T: Object.assign({}, T, extra) }); g.step(2, {}); g.drain(); return g; };
const away = (g) => { g.player.x = -50; g.player.z = -50; };   // 玩家移開，只看衛兵走路
const hits = (x, z, r) => L.walls.some((w) => (w.walkCore || [w]).some((q) => Math.hypot(x - Math.max(q.x0, Math.min(x, q.x1)), z - Math.max(q.z0, Math.min(z, q.z1))) < r));

test('巡邏路線：每名衛兵的每一段都沒有被牆或東西擋住', () => {
  for (const d of L.guards) d.route.forEach((a, i) => {
    const b = d.route[(i + 1) % d.route.length];
    for (let u = 0; u <= 1; u += 0.02) { const x = a.x + (b.x - a.x) * u, z = a.z + (b.z - a.z) * u; assert.ok(!hits(x, z, 0.3), `${d.id} 的路線在 (${x.toFixed(1)}, ${z.toFixed(1)}) 被擋住`); }
  });
});

test('走回崗位：把衛兵放到同一區任何走得到的地方，一分鐘內都回得到路線（開關關著會有人卡住）', () => {
  const run = (nav) => {
    const rng = R.mulberry32(5), bad = [];
    for (const d of L.guards) for (let k = 0; k < 14; k++) {
      const A = L.zones[d.zone].area; let p;
      do p = { x: A.x0 + rng() * (A.x1 - A.x0), z: rng() * 30 }; while (hits(p.x, p.z, 0.31));
      const g = mk(d.zone, 7, { GUARD_NAV: nav }), q = g.guards.find((o) => o.id === d.id), w = q.route[q.wp];
      q.x = p.x; q.z = p.z; let ok = false;
      for (let t = 2; t < 62 && !ok; t += 1 / 30) { away(g); g.step(t, {}); g.drain(); ok = Math.hypot(q.x - w.x, q.z - w.z) < 0.1; }
      if (!ok) bad.push(`${d.id} 從 (${p.x.toFixed(1)}, ${p.z.toFixed(1)}) 卡在 (${q.x.toFixed(1)}, ${q.z.toFixed(1)})`);
    }
    return bad;
  };
  assert.deepStrictEqual(run(true), []);
  assert.ok(run(false).length > 5, '舊走法應該抓得到卡住的例子，不然這個測試沒有在測');
});

test('查看：聲音在建築後面也不會頂著牆走超過半秒', () => {
  const rng = R.mulberry32(5); let n = 0;
  for (let i = 0; i < 120; i++) {
    const zone = 2 + i % 6, g = mk(zone, i), A = L.zones[zone].area, p = { x: A.x0 + rng() * (A.x1 - A.x0), z: rng() * 30 };
    let t = 2, q = null;
    for (let k = 0; k < 60 && !q; k++) { t += 1 / 10; away(g); g.step(t, {}); g.noise({ t, x: p.x, z: p.z }); q = g.guards.find((o) => o.state === 'checking'); }
    if (!q) continue;
    n++; let st = 0, mx = 0;
    for (const s = t; t < s + 60 && q.state === 'checking';) {
      t += 1 / 30; away(g); const x = q.x, z = q.z, ph = q.check.phase; g.step(t, {}); g.drain();
      st = (ph === 'walk' || ph === 'back') && Math.hypot(q.x - x, q.z - z) < 0.008 ? st + 1 / 30 : 0; mx = Math.max(mx, st);
    }
    assert.ok(q.state !== 'checking', `${q.id} 查看 (${p.x.toFixed(1)}, ${p.z.toFixed(1)}) 一分鐘沒做完`);
    assert.ok(mx <= 0.5, `${q.id} 查看 (${p.x.toFixed(1)}, ${p.z.toFixed(1)}) 頂牆 ${mx.toFixed(1)} 秒`);
  }
  assert.ok(n > 40, '查看次數太少：' + n);
});

test('遊戲頁面有打開繞路、追殺繞路預設開（慢四分之一）、?nav= 可退回；黑窗黑門只開在標了 house 的屋子', () => {
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  const line = html.split('\n').find((l) => l.includes("URLQ.get('nav')"));   // 直接跑頁面那一行，每種參數都驗
  const nav = (v) => { const opts = { T: {} }; new Function('URLQ', 'opts', line)(new URLSearchParams(v == null ? '' : 'nav=' + v), opts); return opts.T; };
  const soft = { GUARD_NAV: true, HUNT_NAV: true, HUNT_NAV_MUL: 0.75 };
  assert.deepStrictEqual(nav(null), soft);
  assert.deepStrictEqual(nav('soft'), soft);
  assert.deepStrictEqual(nav('hunt'), { GUARD_NAV: true, HUNT_NAV: true, HUNT_NAV_MUL: 1 });
  assert.deepStrictEqual(nav('patrol'), { GUARD_NAV: true });
  assert.deepStrictEqual(nav('old'), {});
  assert.strictEqual(R.T.HUNT_NAV, false);
  const body = html.slice(html.indexOf('function a3Details('), html.indexOf('function a3Sky('));
  assert.ok(body.indexOf('if (!o.userData.house) continue;') > 0 && body.indexOf('if (!o.userData.house) continue;') < body.indexOf('for (const k of wk) put('), '開窗前要先認 house');
  assert.strictEqual((html.match(/userData\.house = true/g) || []).length, 2, '只有屋舍／倉庫和酒館');
});

test('拱廊石柱會擋路，柱子之間照樣進得去（使用者 12/23 選先改這 4 根）', () => {
  const posts = L.walls.filter((w) => w.post);
  assert.equal(posts.length, 4);
  const walk = (x) => {   // 從北邊往南走 3 公尺
    const g = mk(3, 1); let t = 2;
    for (const q of g.guards) { q.x = -60; q.z = -60; }
    g.player.x = x; g.player.z = 22; g.player.yaw = Math.PI;
    while (t < 6) { t += 1 / 60; g.step(t, { mz: 1, yaw: Math.PI }); }
    return g.player.z;
  };
  assert.ok(walk(24) < 22.75, '正對東北角柱子走不過去');
  assert.ok(walk(21) > 23.5, '從兩柱中間走得進拱廊');
});

test('追殺與搜索：?nav=soft 隔著障礙物也不會頂著牆走，直線追會（使用者 12/23 晚回報）', () => {
  const run = (extra) => {
    const rng = R.mulberry32(9); let n = 0, stuck = 0;
    for (let i = 0; i < 60; i++) {
      const zone = 4 + i % 3, g = mk(zone, i, extra), A = L.zones[zone].area, ids = g.guards.filter((o) => L.guards.some((d) => d.id === o.id && d.zone === zone)), q = ids[i % ids.length];
      const pick = () => { let p; do p = { x: A.x0 + rng() * (A.x1 - A.x0), z: 1 + rng() * 28 }; while (hits(p.x, p.z, 0.31)); return p; };
      const a = pick(); let p; do p = pick(); while (Math.hypot(p.x - a.x, p.z - a.z) > 10);
      q.x = a.x; q.z = a.z; g.player.x = p.x; g.player.z = p.z;
      if (!g.forceHunt(q.id)) continue;
      q.lastKnown = { x: p.x, z: p.z }; n++;
      let st = 0, mx = 0;
      for (let t = 3; t < 22 && q.state === 'hunted'; t += 1 / 30) {   // 開頭喊人的 0.8 秒不算
        away(g); const w = q.search ? !q.search.done && q.search.route[q.search.i] : q.lastKnown, go = w && t > g.huntStartUntil + 0.05 && Math.hypot(w.x - q.x, w.z - q.z) > 0.35 && !(q.search && q.search.pause < g.T.SEARCH_PAUSE);
        const x = q.x, z = q.z; g.step(t, {}); g.drain();
        st = go && Math.hypot(q.x - x, q.z - z) < 0.008 ? st + 1 / 30 : 0; mx = Math.max(mx, st);
      }
      if (mx > 0.5) stuck++;
    }
    return { n, stuck };
  };
  const soft = run({ HUNT_NAV: true, HUNT_NAV_MUL: 0.75 }), old = run({});
  assert.ok(soft.n > 40, '追殺情境太少：' + soft.n);
  assert.strictEqual(soft.stuck, 0);
  assert.ok(old.stuck > 3, '直線追應該抓得到頂牆的例子，不然這個測試沒有在測：' + old.stuck);
});
