// 看得到卻穿得過（或反過來：看不到卻擋路）的東西掃描（12/23 審查）。
// 為什麼要有這支：規則的碰撞只讀關卡資料的 walls；棚架柱、拱廊石柱、火盆、木馬的腿是畫面自己加的，不在 walls 裡。
//   「隨機走撞」那種測試拿 walls 檢查 walls，永遠不會發現這些東西能穿。這支改成拿「畫面上真的有的幾何體」對照碰撞。
// 做法：開正式地圖（?a3=nomerge 讓零件不合併），把每個實心零件在身體高度（0.35～1.6 公尺）的頂點壓到地面，
//   每 0.1 公尺取一點：零件蓋到、碰撞沒擋＝看得到卻穿得過；碰撞擋、沒有任何零件蓋到＝看不到卻擋路。
// 用法：NODE_PATH=$(npm root -g) node tools/playtest-scan/ghost-scan.mjs [--json 輸出.json] [--solid]
//   KNOWN 是已知、列管中的項目；出現清單外的新東西就以結束碼 1 失敗。
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const SOLID = process.argv.includes('--solid');   // 試玩版 ?solid=1：棚柱、火盆、木馬腿輪會擋路（feat-solid.js）
const RAW = require(path.join(repo, 'prototypes/troy-prologue/level-troy-final.js'));
const L = SOLID ? require(path.join(repo, 'prototypes/troy-prologue/feat-solid.js')).apply(RAW) : RAW;
const jsonOut = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null;
// 列管清單：12/23 使用者選先改拱廊石柱，其餘 12/24 後再改（docs/process/collision-audit-2026-12-23.md）
const KNOWN = [...(SOLID ? [/^木馬/] : [/^火盆/, /^木馬/, /^影子「(?!南側拱廊).*」的柱子/]), /^暗門繩子/, /^倒塌的屋子/, /^水缸/, /^貨堆/, /^城門/, /^神殿/];

const browser = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
await page.goto('file://' + path.join(repo, 'prototypes/troy-prologue/index.html') + '?map=final&art=3&a3=nomerge&mute=1&nolock=1&clean=1&lobby=0&startZone=2' + (SOLID ? '&solid=1' : ''));
await page.waitForFunction(() => window.TroyDebug, null, { timeout: 60000 });
await page.evaluate(() => document.getElementById('btnStart').click());
await page.waitForFunction(() => TroyDebug.game && TroyDebug.game.phase === 'play', null, { timeout: 30000 });
await page.evaluate(() => { const g = TroyDebug.game; g.step = () => {}; for (const q of g.guards) { q.x = -60; q.z = -60; } });   // 衛兵移到地圖外，只看場景
await page.waitForTimeout(1500);
const parts = await page.evaluate(() => {
  const skip = new Set(); for (const F of TroyDebug.sg().values()) if (F.g) skip.add(F.g);
  const cam = TroyDebug.scene.children.filter(o => o.isCamera); for (const c of cam) skip.add(c);
  const out = []; TroyDebug.scene.updateMatrixWorld(true);
  TroyDebug.scene.traverse(o => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position || (o.userData && o.userData.a3hull)) return;
    for (let p = o; p; p = p.parent) if (skip.has(p) || !p.visible) return;
    const m = o.material; if (!m || Array.isArray(m) || m.transparent) return;
    const P = o.geometry.attributes.position, v = o.position.clone(), pts = []; let y0 = 1e9, y1 = -1e9;
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); pts.push([+v.x.toFixed(3), +v.z.toFixed(3), +v.y.toFixed(3)]); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
    if (y1 < .35 || y0 > 1.6) return;
    out.push({ y0, y1, pts, type: o.geometry.type });
  });
  return out;
});
await browser.close();

// ---------- 對照 ----------
const inRect = (x, z, r, m = 0) => x >= r.x0 - m && x <= r.x1 + m && z >= r.z0 - m && z <= r.z1 + m;
const solid = L.walls.flatMap(w => (w.walkCore || [w]));
const hull = pts => {                                    // 俯視的凸包
  const p = [...new Map(pts.map(q => [q[0] + ',' + q[1], q])).values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = q => { const h = []; for (const x of q) { while (h.length > 1 && cr(h[h.length - 2], h[h.length - 1], x) <= 0) h.pop(); h.push(x); } h.pop(); return h; };
  return half(p).concat(half(p.slice().reverse()));
};
const inHull = (x, z, h) => { let s = 0; for (let i = 0; i < h.length; i++) { const a = h[i], b = h[(i + 1) % h.length], c = (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]); if (Math.abs(c) < 1e-9) continue; if (s && Math.sign(c) !== s) return false; s = Math.sign(c); } return true; };
const fires = L.zones.flatMap(z => z.fires || []);
const nameOf = (x, z) => {
  const s = L.shadows.find(q => [[q.x0, q.z0], [q.x1, q.z0], [q.x0, q.z1], [q.x1, q.z1]].some(c => Math.hypot(c[0] - x, c[1] - z) < .4));
  if (s) return `影子「${s.name}」的柱子`;
  if (fires.some(f => !f.torch && Math.hypot(f.x - x, f.z - z) < .8) || (x > 77.5 && x < 82.5 && z > 1.5 && z < 3)) return '火盆';
  const H = L.horse; if (inRect(x, z, H, 1)) return Math.hypot(x - H.trapdoor.x, z - H.trapdoor.z) < .5 ? '暗門繩子' : '木馬（腿、輪子、底樑）';
  if (x > 88.5) return '城門（門閂、托架）';
  const w = L.walls.filter(q => inRect(x, z, q, 1.2)).sort((a, b) => Math.hypot((a.x0 + a.x1) / 2 - x, (a.z0 + a.z1) / 2 - z) - Math.hypot((b.x0 + b.x1) / 2 - x, (b.z0 + b.z1) / 2 - z))[0];
  return w ? w.name + '（凸出碰撞外的部分）' : `不明（${x.toFixed(1)}, ${z.toFixed(1)}）`;
};
const G = .1, cover = new Uint8Array(901 * 301), ghosts = new Map();
for (const o of parts) {
  const h = hull(o.pts); if (h.length < 3) continue;
  const xs = h.map(p => p[0]), zs = h.map(p => p[1]); let n = 0, sx = 0, sz = 0, deep = 0;
  for (let i = Math.max(0, Math.ceil(Math.min(...xs) / G)); i <= Math.min(900, Math.max(...xs) / G); i++) for (let j = Math.max(0, Math.ceil(Math.min(...zs) / G)); j <= Math.min(300, Math.max(...zs) / G); j++) {
    const x = i * G, z = j * G; if (!inHull(x, z, h)) continue;
    cover[i * 301 + j] = 1;
    if (!solid.some(r => inRect(x, z, r, .15))) { n++; sx += x; sz += z; }        // 凸出 15 公分內不算（描邊、裝飾線）
  }
  if (!n && Math.max(...xs) - Math.min(...xs) < .15) { const x = (Math.min(...xs) + Math.max(...xs)) / 2, z = (Math.min(...zs) + Math.max(...zs)) / 2; if (inRect(x, z, { x0: 0, z0: 0, x1: 90, z1: 30 }) && !solid.some(r => inRect(x, z, r, .15))) { n = 1; sx = x; sz = z; } }   // 比取樣間距細的柱子
  if (!n) continue;
  const x = sx / n, z = sz / n, k = nameOf(x, z), g = ghosts.get(k) || { name: k, parts: 0, area: 0, at: [] };
  g.parts++; g.area += n * G * G; g.at.push([+x.toFixed(1), +z.toFixed(1)]); ghosts.set(k, g);
}
const invisible = [];
for (const w of L.walls) for (const r of (w.walkCore || [w])) {
  let n = 0, all = 0;
  for (let i = Math.ceil((r.x0 + .05) / G); i <= (r.x1 - .05) / G; i++) for (let j = Math.ceil((r.z0 + .05) / G); j <= (r.z1 - .05) / G; j++) { if (i < 0 || i > 900 || j < 0 || j > 300) continue; all++; if (!cover[i * 301 + j]) n++; }
  if (all && n / all > .6) invisible.push({ name: w.name, percent: Math.round(100 * n / all) });
}
const list = [...ghosts.values()].sort((a, b) => b.area - a.area);
console.log('看得到卻穿得過：'); for (const g of list) console.log(`  ${g.name}：${g.parts} 個零件，約 ${g.area.toFixed(1)} 平方公尺，例 ${g.at.slice(0, 4).map(a => '(' + a + ')').join(' ')}`);
console.log('看不到卻擋路（超過六成沒畫東西；水缸之間的縫不算）：' + (invisible.map(v => `${v.name} ${v.percent}%`).join('、') || '無'));
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ ghosts: list, invisible }, null, 1));
const fresh = list.filter(g => !KNOWN.some(k => k.test(g.name)));
if (fresh.length || invisible.length) { console.log('✗ 有清單外的項目：' + fresh.map(g => g.name).concat(invisible.map(v => v.name)).join('、')); process.exit(1); }
console.log('✓ 沒有清單外的新項目');
