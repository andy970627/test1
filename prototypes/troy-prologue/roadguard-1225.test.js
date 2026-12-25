// 「暫選」試玩版：第 2、4 區出口前有衛兵來回走（?beat=road 或 ?road=1，feat-roadguard.js，12/25）。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const R = require('./risset.js');
const F = require('./feat-roadguard.js');
const { SOFT } = require('./feat-beatflow.js');
const { makeFeetWorld, PAGE_T } = require('../../tools/telemetry/feet-player.js');
const { makeHumanWorld } = require('../../tools/telemetry/human-player.js');
const Bots = require('../../tools/telemetry/troy-bots.js');
const BASE = R.resolveLevel(require('./level-troy-final.js')), KEEP = JSON.stringify(BASE), L = F.apply(BASE);
const rectDist = (x, z, r) => Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));

/** 沿巡邏線（含最後一點走回第一點）每 0.05 公尺一點。 */
function* along(route) {
  for (let i = 0; i < route.length; i++) {
    const a = route[i], b = route[(i + 1) % route.length], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.05));
    for (let k = 0; k <= n; k++) yield [a.x + (b.x - a.x) * k / n, a.z + (b.z - a.z) * k / n];
  }
}

test('預設關：只有 ?beat=road 或 ?road=1 才套用，原本的關卡資料不會被改到', () => {
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  assert.ok(html.includes('<script src="feat-roadguard.js"></script>'));
  assert.ok(html.includes('window.TroyRoadGuard.wants(URLQ)'));
  for (const [q, want] of [['', false], ['beat=soft', false], ['road=0', false], ['beat=road', true], ['road=1', true]]) assert.equal(F.wants(new URLSearchParams(q)), want, q || '沒帶');
  assert.equal(JSON.stringify(BASE), KEEP);
});

test('只動 g2、g4b 兩名衛兵和兩塊影子', () => {
  const diff = (k, id) => L[k].filter((q, i) => JSON.stringify(q) !== JSON.stringify(BASE[k][i])).map((q) => q[id]).sort();
  assert.deepEqual(diff('guards', 'id'), ['g2', 'g4b']);
  assert.deepEqual(diff('shadows', 'name'), Object.keys(F.SHADOWS).sort());
  for (const k of Object.keys(BASE)) if (k !== 'guards' && k !== 'shadows') assert.equal(L[k], BASE[k], k);
});

test('新路線不碰牆和擋路物，也不會撞到躲在影子裡的人', () => {
  const walls = L.walls.flatMap((w) => [w, ...(w.walkCore || [])]);
  for (const id of Object.keys(F.ROUTES)) for (const [x, z] of along(L.guards.find((q) => q.id === id).route)) {
    for (const w of walls) assert.ok(rectDist(x, z, w) >= R.T.BODY_R, `${id} 在 (${x.toFixed(1)}, ${z.toFixed(1)}) 碰到 ${w.name}`);
    for (const s of L.shadows) assert.ok(rectDist(x, z, s) >= R.T.CONTACT_R + 0.1, `${id} 在 (${x.toFixed(1)}, ${z.toFixed(1)}) 太靠近 ${s.name}`);
  }
});

test('衛兵真的走完整條路線，不會卡住', () => {
  for (const [id, zone] of [['g2', 2], ['g4b', 4]]) {
    const g = R.createLevel({ level: L, startZone: zone, T: PAGE_T, seed: 1 }), q = g.guards.find((o) => o.id === id), k = zone === 2 ? 'x' : 'z';
    g.player.x = L.zones[zone].start.x; let lo = 1e9, hi = -1e9, t = 0; g.step(t, {}); if (g.phase === 'intro') g.step(t, { start: true });
    for (let i = 0; i < 60 * 60 && g.phase === 'play'; i++) { t += 1 / 60; g.player.x = zone === 2 ? 2 : 36.5; g.player.z = zone === 2 ? 28 : 28; g.step(t, { breath: false }); g.drain(); lo = Math.min(lo, q[k]); hi = Math.max(hi, q[k]); }
    const v = F.ROUTES[id].map((p) => p[k]);
    assert.ok(lo < Math.min(...v) + 0.5 && hi > Math.max(...v) - 0.5, `${id} 走到 ${lo.toFixed(1)}～${hi.toFixed(1)}`);
  }
});

/** 像真人的程式玩家從區起點走，回傳 n 局裡過了幾局。 */
function passes(level, zone, P, n) {
  const make = makeHumanWorld(R, level, makeFeetWorld(R, Bots.makeBot, level, Bots.forBotLevel(level))); let ok = 0;
  for (let seed = 1; seed <= n; seed++) {
    const g = R.createLevel({ t0: (seed * 1.37) % 10, seed, level, T: Object.assign({}, PAGE_T, { FLOW_MODE: true, FAR_MODE: true }, SOFT), startZone: zone }), play = make(seed, P);
    let t = 2; g.step(t, {}); if (g.phase === 'intro') g.step(t, { start: true });
    while (g.phase === 'play' && t < 182 && g.zone <= zone) { t += 1 / 60; g.step(t, play(g)); g.drain(); }
    if (g.phase === 'play' && g.zone > zone) ok++;
  }
  return ok;
}
const MASH = { sigma: 0.12, hz: 3, human: true }, SKILLED = { sigma: 0.05, avoid: true, kill: true, waitP: 0.6, human: true };
for (const zone of [2, 4]) test(`第 ${zone} 區：一開始就慢慢亂按大多過不了，照鼓聲走大多過得去`, () => {
  const n = 24, mash = passes(L, zone, MASH, n), beat = passes(L, zone, SKILLED, n), before = passes(BASE, zone, MASH, n);
  assert.ok(mash <= n * 0.55, `亂按 ${mash}／${n}`);
  assert.ok(beat >= n * 0.7, `照鼓聲 ${beat}／${n}`);
  assert.ok(before >= n * 0.8, `沒換衛兵時亂按 ${before}／${n}`);
});
