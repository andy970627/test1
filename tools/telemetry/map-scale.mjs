#!/usr/bin/env node
/* 地圖變大時，規則運算會不會變慢（只量，不改規則）。把正式關卡照 90×30 公尺一份一份複製，量三件事：
 *   1. 每一格的規則運算（衛兵看、聽、走）  2. 衛兵繞路用的路口圖要建多久  3. 找一條路要多久
 *   node tools/telemetry/map-scale.mjs [最多幾秒，預設 60]
 * 路口圖是規則檔裡的內部函式，這裡讀檔後在記憶體加一行把它接出來，不寫回檔案。
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../prototypes/troy-prologue');
const require = createRequire(path.join(dir, 'risset.js'));
const HOOK = '    const navGraphs = {};';
const src = fs.readFileSync(path.join(dir, 'risset.js'), 'utf8');
if (!src.includes(HOOK)) throw new Error('規則檔的路口圖寫法變了，要更新這支工具');
const m = { exports: {} };
vm.runInThisContext('(function (module, exports, require) {' + src.replace(HOOK, HOOK + ' g.__nav = () => navGraph(); g.__path = (a, b) => findPath(a, b);') + '\n})')(m, m.exports, require);
const R = m.exports, base = require('./level-troy-final.js'), clone = (x) => JSON.parse(JSON.stringify(x));
function shift(o, dx, dz) { for (const k in o) { if (/^x\d?$/.test(k) && typeof o[k] === 'number') o[k] += dx; else if (/^z\d?$/.test(k) && typeof o[k] === 'number') o[k] += dz; else if (o[k] && typeof o[k] === 'object') shift(o[k], dx, dz); } return o; }
const med = (a) => a.sort((x, y) => x - y)[a.length >> 1], limit = (+process.argv[2] || 60) * 1000, t0 = Date.now();
console.log('| 地圖（公尺） | 面積倍數 | 牆 | 衛兵 | 一格規則（毫秒，中位） | 路口 | 建路口圖（毫秒） | 找一條路（毫秒，中位） |\n|---|---|---|---|---|---|---|---|');
let last = 0;
for (const [kx, kz] of [[1, 1], [1, 2], [1, 4], [2, 4], [2, 6]]) {
  if (Date.now() - t0 + last * 4 > limit) { console.log('時間到，更大的沒量'); break; }
  const s = clone(base); s.size = { w: 90 * kx, h: 30 * kz };
  for (let i = 0; i < kx; i++) for (let j = 0; j < kz; j++) if (i || j) {
    s.walls.push(...base.walls.map((w) => shift(clone(w), i * 90, j * 30)));
    s.guards.push(...base.guards.map((q) => Object.assign(shift(clone(q), i * 90, j * 30), { id: q.id + '_' + i + '_' + j })));
  }
  const g = R.createLevel({ t0: 0, seed: 1, level: R.resolveLevel(s), T: { TERRAIN_MODE: 'open', CATCH_R: 0, CONTACT_MODE: null }, startZone: 5 });
  let t = 2; g.step(t, {}); if (g.phase === 'intro') g.step(t, { start: true });
  const T = []; for (let i = 0; i < 400; i++) { t += 1 / 60; g.player.y = 50; const a = performance.now(); g.step(t, { yaw: 0, mx: 0, mz: 0 }); T.push(performance.now() - a); g.drain(); }
  const a = performance.now(), G = g.__nav(), b = performance.now(); last = b - a;
  const P = []; for (let i = 0; i < 9; i++) { const p = performance.now(); g.__path({ x: 23 + i, z: 12 }, { x: 70 + i * .5, z: 26 }); P.push(performance.now() - p); }
  console.log(`| ${90 * kx}×${30 * kz} | ${kx * kz} | ${s.walls.length} | ${s.guards.length} | ${med(T).toFixed(2)} | ${G.nodes.length} | ${Math.round(b - a)} | ${med(P).toFixed(1)} |`);
}
