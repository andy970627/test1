// 棚柱、火盆、木馬腿輪會擋路的試玩版（?solid=1，feat-solid.js，12/23）：預設不變、位置對得上畫面、衛兵與玩家都不會卡住。
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const R = require('./risset.js');
const S = require('./feat-solid.js');
const BASE = R.resolveLevel(require('./level-troy-final.js'));
const L = S.apply(BASE), PROPS = L.walls.filter((w) => w.slim);
const T = { COVER_MODE: true, GATE_MODE: 'hits', TERRAIN_MODE: 'open', HUNT_MODE: 'mgs', GUARD_NAV: true };
const mk = (zone, extra, level) => { const g = R.createLevel({ t0: 1, seed: 7, level: level || L, startZone: zone, T: Object.assign({}, T, extra) }); g.step(2, {}); g.drain(); return g; };
const hits = (x, z, r, walls) => walls.some((w) => (w.walkCore || [w]).some((q) => Math.hypot(x - Math.max(q.x0, Math.min(x, q.x1)), z - Math.max(q.z0, Math.min(z, q.z1))) < r));

test('預設關：頁面只在 ?solid=1 才套用；套用時不改到原本的關卡資料', () => {
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  assert.ok(html.includes("URLQ.get('solid') === '1' && window.TroySolid"));
  assert.ok(html.includes('<script src="feat-solid.js"></script>'));
  assert.ok(!BASE.walls.some((w) => w.slim), '原本的地圖不該有 slim');
  assert.strictEqual(L.walls.length, BASE.walls.length + PROPS.length);
  assert.deepStrictEqual(BASE.guards.find((q) => q.id === 'g3a').route[0], { x: 23, z: 12 });
});

test('每一種都算到：落地火盆、四條馬腿、四個輪子、每塊有布篷的影子四根柱子', () => {
  const n = (k) => PROPS.filter((w) => w.name === k).length;
  const fires = BASE.zones.flatMap((z) => z.fires || []).filter((f) => !f.torch).length;
  assert.strictEqual(n('火盆'), fires + 1, '各區的火盆，加後街出口外一個'); assert.strictEqual(n('馬腿'), 4); assert.strictEqual(n('馬輪'), 4);
  assert.ok(n('棚柱') >= 40 && n('棚柱') % 4 === 0, '棚柱 ' + n('棚柱'));
  assert.ok(PROPS.every((w) => w.post && w.slim && !w.low));
});

test('巡邏路線不碰到任何擋路物；起點、下馬落點、出口、門閂站得住', () => {
  for (const d of L.guards) d.route.forEach((a, i) => {
    const b = d.route[(i + 1) % d.route.length];
    for (let u = 0; u <= 1; u += 0.02) { const x = a.x + (b.x - a.x) * u, z = a.z + (b.z - a.z) * u; assert.ok(!hits(x, z, 0.3, L.walls), `${d.id} 的路線在 (${x.toFixed(1)}, ${z.toFixed(1)}) 被擋住`); }
  });
  for (const z of L.zones) if (z.id >= 2) assert.ok(!hits(z.start.x, z.start.z, 0.3, L.walls), z.name + ' 的起點');
  const need = R.T.CONTACT_R + 0.1;   // 和 contact-1222 同一條：影子不能貼著巡邏線
  const q = L.guards.find((o) => o.id === 'g3a').route;
  for (const s of L.shadows) for (let u = 0; u <= 1; u += 0.02) { const x = q[0].x + (q[1].x - q[0].x) * u; assert.ok(Math.hypot(x - Math.max(s.x0, Math.min(x, s.x1)), q[0].z - Math.max(s.z0, Math.min(q[0].z, s.z1))) >= need, s.name); }
  assert.ok(!hits(L.horse.drop.x, L.horse.drop.z, 0.3, L.walls), '下馬落點');
  assert.ok(!hits(L.gate.latch.x, L.gate.latch.z, 0.3, PROPS), '門閂');
});

test('擋身體：正對柱子、火盆走不會穿過去，也不會頂住，兩秒內滑到另一邊', () => {
  let n = 0;
  for (const w of PROPS.filter((o) => o.name === '火盆' || o.name === '棚柱')) {
    const cx = (w.x0 + w.x1) / 2, cz = (w.z0 + w.z1) / 2;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = { x: cx - dx, z: cz - dz };
      const lane = [0, 0.5, 1, 1.5, 2].every((u) => [-0.5, 0, 0.5].every((s) => !hits(a.x + dx * u + dz * s, a.z + dz * u + dx * s, 0.3, L.walls.filter((o) => o !== w))));
      if (!lane || a.x < 1 || a.z < 1 || a.x > 89 || a.z > 29) continue;
      const g = mk(3, { STEP_MODE: 'auto' }); for (const q of g.guards) { q.x = -50; q.z = -50; q.active = false; }
      const p = g.player; p.x = a.x; p.z = a.z;
      let t = 2, passed = false;
      for (; t < 4 && !passed; t += 1 / 60) { for (const q of g.guards) { q.x = -50; q.z = -50; } g.step(t, { mx: dx, mz: dz }); g.drain(); assert.ok(!hits(p.x, p.z, 0.299, [w]), '走進去了'); passed = (p.x - cx) * dx + (p.z - cz) * dz > 0.3; }
      n++;
      assert.ok(passed, `${w.name} (${cx.toFixed(1)}, ${cz.toFixed(1)}) 從 (${a.x.toFixed(1)}, ${a.z.toFixed(1)}) 走過去卡住，停在 (${p.x.toFixed(2)}, ${p.z.toFixed(2)})`);
    }
  }
  assert.ok(n > 60, '量到的走法太少：' + n);
});

test('走回崗位：衛兵從同一區任何走得到的地方，一分鐘內都回得去', () => {
  const rng = R.mulberry32(5), bad = [];
  for (const d of L.guards) for (let k = 0; k < 14; k++) {
    const A = L.zones[d.zone].area; let p;
    do p = { x: A.x0 + rng() * (A.x1 - A.x0), z: rng() * 30 }; while (hits(p.x, p.z, 0.31, L.walls));
    const g = mk(d.zone), q = g.guards.find((o) => o.id === d.id), w = q.route[q.wp];
    q.x = p.x; q.z = p.z; let ok = false;
    for (let t = 2; t < 62 && !ok; t += 1 / 30) { g.player.x = -50; g.player.z = -50; g.step(t, {}); g.drain(); ok = Math.hypot(q.x - w.x, q.z - w.z) < 0.1; }
    if (!ok) bad.push(`${d.id} 從 (${p.x.toFixed(1)}, ${p.z.toFixed(1)}) 卡在 (${q.x.toFixed(1)}, ${q.z.toFixed(1)})`);
  }
  assert.deepStrictEqual(bad, []);
});

test('細柱、火盆不擋視線，也不算蹲著能躲的矮掩體', () => {
  const src = fs.readFileSync(path.join(__dirname, 'risset.js'), 'utf8');
  assert.ok(src.includes('if (w.low || w.slim) continue;'));
  assert.ok(PROPS.every((w) => !w.low));
});
