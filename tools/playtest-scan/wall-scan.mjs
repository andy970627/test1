// 底層試玩 L1／L2 自動掃描（12/11 量測角色，決定卡路線 A）：貼牆走遍每區的邊界與角落，每個點朝 8 個方向截圖，
// 標出三種畫面問題：
//   1. 換燈跳亮：相鄰兩點（2.5 公尺內）用的代理火源不同，同一方向的畫面亮度差很多（陶瓶畫只用最近 3 盞火，index.html a3Proxy）。
//   2. 借燈：代理火源在別區、或玩家和火源之間隔著一道高牆（光會穿牆，點光源不投影）。
//   3. 牆整片全黑：正前方 2.5 公尺內有高牆，畫面中央卻幾乎全黑（看起來像空地，走不過去）。
// 只讀遊戲、不改遊戲：開頁後把規則的 step 換成空函式（衛兵不動、不會被抓），衛兵移到地圖外（只看場景的火），
//   直接改玩家位置與鏡頭方向，等代理光源淡入完成再從 three.js 畫布取圖（不含介面）。
// 用法：node tools/playtest-scan/wall-scan.mjs --out <輸出資料夾> [--zones 2,3] [--step 2] [--width 640]
// 輸出：results.json（每點每方向的數值與標記）、thumbs/<區>-<點>-<方向>.jpg、report.html（俯視圖＋問題清單＋縮圖）。
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const args = Object.fromEntries(process.argv.slice(2).reduce((a, s, i, all) => (s.startsWith('--') && a.push([s.slice(2), all[i + 1]]), a), []));
const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const OUT = path.resolve(args.out || 'scan-out');
const STEP = +(args.step || 2);                 // 取樣間距（公尺）
const W = +(args.width || 640), H = Math.round(W * 9 / 16);
const LEVEL = require(path.join(repo, 'prototypes/troy-prologue/level-troy-final.js'));
const ZONES = (args.zones ? args.zones.split(',').map(Number) : LEVEL.zones.filter(z => z.area).map(z => z.id));
const DIRS = ['北', '東北', '東', '東南', '南', '西南', '西', '西北'];
// 規則的前方是 (−sin yaw, −cos yaw)：yaw 0＝−z（地圖上方＝北）。往東（+x）要 yaw＝−π/2
const yawOf = k => -k * Math.PI / 4;
const fwdOf = yaw => ({ x: -Math.sin(yaw), z: -Math.cos(yaw) });

// ---------- 幾何 ----------
const walls = LEVEL.walls, high = walls.filter(w => !w.low);
const distRect = (x, z, r) => Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));
function segHits(ax, az, bx, bz, r, skipEnd = 0) {          // 線段 a→b 有沒有穿過矩形 r（slab 法）；skipEnd：b 端前這麼多公尺不算（牆上火把貼著牆）
  const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1e-9; let t0 = 0, t1 = 1 - skipEnd / L;
  for (const [p, d, lo, hi] of [[ax, dx, r.x0, r.x1], [az, dz, r.z0, r.z1]]) {
    if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) return false; continue; }
    let a = (lo - p) / d, b = (hi - p) / d; if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) return false;
  }
  return true;
}
function rayWall(x, z, yaw, max = 6) {                      // 朝 yaw 方向最近的高牆距離與名字
  const f = fwdOf(yaw); let best = null;
  for (const w of high) {
    for (let d = 0.05; d <= max; d += 0.05) {
      const px = x + f.x * d, pz = z + f.z * d;
      if (px >= w.x0 && px <= w.x1 && pz >= w.z0 && pz <= w.z1) { if (!best || d < best.d) best = { d: +d.toFixed(2), name: w.name }; break; }
    }
  }
  return best;
}
const zoneOfX = x => { const z = LEVEL.zones.find(q => q.area && x >= q.area.x0 - .01 && x <= q.area.x1 + .01); return z ? z.id : null; };
const fireName = (x, z) => {                                 // 代理光源位置對回關卡資料的火
  let best = null;
  for (const Z of LEVEL.zones) for (const f of Z.fires || []) { const d = Math.hypot(f.x - x, f.z - z); if (d < 1.2 && (!best || d < best.d)) best = { d, zone: Z.id, label: `${Z.name}${f.torch ? '牆上火把' : '火盆'}(${f.x},${f.z})` }; }
  if (!best) for (const Z of LEVEL.zones) { const b = Z.belly; if (b && x >= b.x0 - 1 && x <= b.x1 + 1 && z >= b.z0 - 1 && z <= b.z1 + 1) best = { zone: Z.id, label: `${Z.name}的燈(${x},${z})` }; }
  return best;
};

// ---------- 取樣點：貼牆（離牆 0.45～1.0 公尺）、角落優先、每 STEP 公尺一點 ----------
function samplePoints(Z) {
  const c = [];
  const x0 = Z.area.x0, x1 = Z.area.x1;
  for (let x = x0 + .5; x <= x1 - .5 + 1e-9; x += .25) for (let z = .5; z <= 29.5 + 1e-9; z += .25) {
    const ds = walls.map(w => distRect(x, z, w)); const m = Math.min(...ds);
    if (m < .45 || m > 1.0) continue;
    const near = ds.filter(d => d <= 1.2).length;
    c.push({ x: +x.toFixed(2), z: +z.toFixed(2), corner: near >= 2, m });
  }
  for (const Q of [Z, LEVEL.zones.find(q => q.exit && q.exit.to === Z.id)]) {   // 出口缺口（往下一區與從上一區進來的）
    const r = Q && Q.exit && Q.exit.rect; if (!r) continue;
    const cz = (r.z0 + r.z1) / 2, edge = Q === Z ? x1 - .6 : x0 + .6;
    c.push({ x: edge, z: cz, corner: true, gap: true, m: 0 });
  }
  c.sort((a, b) => (b.gap ? 2 : 0) + (b.corner ? 1 : 0) - (a.gap ? 2 : 0) - (a.corner ? 1 : 0) || a.m - b.m);
  const pts = [];
  for (const p of c) if (!pts.some(q => Math.hypot(q.x - p.x, q.z - p.z) < STEP - 1e-9)) pts.push(p);
  return pts.map((p, i) => ({ ...p, id: i }));
}

// ---------- 開頁 ----------
const REPORT_ONLY = 'report-only' in args;   // --report-only：讀既有 results.json 只重做報告頁
let results, flags;
if (REPORT_ONLY) { results = JSON.parse(fs.readFileSync(path.join(OUT, 'results.json'), 'utf8')); flags = results.summary; } else {
fs.mkdirSync(path.join(OUT, 'thumbs'), { recursive: true });
const browser = await chromium.launch({ args: ['--mute-audio'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errs = []; page.on('pageerror', e => errs.push(String(e)));
const url = 'file://' + path.join(repo, 'prototypes/troy-prologue/index.html') + '?map=final&art=3&mute=1&nolock=1&clean=1&startZone=2';
await page.goto(url);
await page.waitForFunction(() => window.TroyDebug, null, { timeout: 60000 });
await page.click('#btnStart');
await page.waitForFunction(() => TroyDebug.game && TroyDebug.game.phase === 'play', null, { timeout: 30000 });
await page.waitForTimeout(1500);
await page.evaluate(() => {
  const g = TroyDebug.game; g.step = () => {};               // 凍結規則：衛兵不動、不會被抓、不會換區
  for (const G of g.guards || []) { G.x = -60; G.z = -60; }  // 衛兵移出地圖：只看場景的火
  window.__scan = {
    frames: n => new Promise(res => { let k = 0; const f = () => (++k >= n ? res() : requestAnimationFrame(f)); requestAnimationFrame(f); }),
    async place(x, z) {
      const g = TroyDebug.game, V = TroyDebug.V, A3 = TroyDebug.a3; g.player.x = x; g.player.z = z; V.snap = true;
      const t = performance.now(); await this.frames(3);
      while (performance.now() - t < 4000) {                  // 等代理光源淡入淡出做完（FADE 0.9 秒）＋火光抹平（FIRE_K）
        await this.frames(4);
        const busy = A3.pool.some(q => q.src && (q.out || q.w < 1));
        if (!busy && performance.now() - t > 1600) break;
      }
      return A3.pool.filter(q => q.src && !q.out).map(q => ({ x: +q.l.position.x.toFixed(2), z: +q.l.position.z.toFixed(2), i: +q.l.intensity.toFixed(2) }));
    },
    async look(yaw) {                                         // 轉向後等兩幀，在下一幀遊戲畫完之後從畫布取圖
      const V = TroyDebug.V; V.yaw = yaw; V.pitch = -.1; await this.frames(3);
      return new Promise(res => requestAnimationFrame(() => requestAnimationFrame(() => {
        const src = TroyDebug.renderer.domElement;
        const c = document.createElement('canvas'); c.width = 320; c.height = 180; c.getContext('2d').drawImage(src, 0, 0, 320, 180);
        const s = document.createElement('canvas'); s.width = 80; s.height = 45; const sx = s.getContext('2d'); sx.drawImage(src, 0, 0, 80, 45);
        const d = sx.getImageData(0, 0, 80, 45).data; let sum = 0, n = 0, blk = 0, full = 0, cBlk = 0, cN = 0;
        for (let y = 0; y < 45; y++) for (let x = 0; x < 80; x++) {
          const i = (y * 80 + x) * 4, L = .299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2];
          sum += L; n++; if (L < 20) blk++; if (L > 40) full++;
          if (x >= 20 && x < 60 && y >= 11 && y < 29) { cN++; if (L < 20) cBlk++; }   // 畫面中央（寬一半、高 25%～65%）
        }
        res({ mean: +(sum / n).toFixed(1), black: +(blk / n).toFixed(3), full: +(full / n).toFixed(3), cBlack: +(cBlk / cN).toFixed(3), jpg: c.toDataURL('image/jpeg', .72) });
      })));
    },
  };
});

results = { url, when: new Date().toISOString(), step: STEP, size: [W, H], zones: [] };
for (const zid of ZONES) {
  const Z = LEVEL.zones.find(q => q.id === zid); const pts = samplePoints(Z);
  console.log(`第 ${zid} 區 ${Z.name}：${pts.length} 點`);
  for (const p of pts) {
    const lights = await page.evaluate(([x, z]) => __scan.place(x, z), [p.x, p.z]);
    p.lights = lights.map(L => {
      const f = fireName(L.x, L.z), lz = f ? f.zone : zoneOfX(L.x);
      const through = high.filter(w => segHits(p.x, p.z, L.x, L.z, w, .5)).map(w => w.name);
      return { ...L, label: f ? f.label : `(${L.x},${L.z})`, zone: lz, other: lz !== zid, through };
    });
    p.views = [];
    for (let k = 0; k < 8; k++) {
      const yaw = yawOf(k), v = await page.evaluate(y => __scan.look(y), yaw);
      const file = `thumbs/${zid}-${p.id}-${k}.jpg`;
      fs.writeFileSync(path.join(OUT, file), Buffer.from(v.jpg.split(',')[1], 'base64'));
      delete v.jpg; p.views.push({ k, dir: DIRS[k], ...v, wall: rayWall(p.x, p.z, yaw), file });
    }
    process.stdout.write('.');
  }
  process.stdout.write('\n');
  results.zones.push({ id: zid, name: Z.name, area: Z.area, points: pts });
}
await browser.close();

// ---------- 判定 ----------
var JUMP_MEAN = 18, JUMP_FULL = .3, NEAR = STEP * 1.3;
flags = [];
for (const Z of results.zones) {
  for (const p of Z.points) {
    p.flags = [];
    const bad = p.lights.filter(L => L.other || L.through.length);
    if (bad.length) p.flags.push({ kind: 'borrow', text: bad.map(L => `${L.label}${L.other ? '（別區）' : ''}${L.through.length ? '，隔著' + L.through.join('、') : ''}`).join('；') });
    const dark = p.views.filter(v => v.wall && v.wall.d <= 2.5 && v.cBlack >= .9);
    if (dark.length) p.flags.push({ kind: 'black', text: dark.map(v => `朝${v.dir}（${v.wall.name} ${v.wall.d} 公尺）中央 ${Math.round(v.cBlack * 100)}% 全黑`).join('；'), dirs: dark.map(v => v.k) });
  }
  for (const p of Z.points) for (const q of Z.points) {
    if (q.id <= p.id || Math.hypot(p.x - q.x, p.z - q.z) > NEAR) continue;
    const key = a => a.lights.map(L => L.label).sort().join('|');
    if (key(p) === key(q)) continue;
    const jumps = p.views.map((v, k) => ({ k, dm: q.views[k].mean - v.mean, df: q.views[k].full - v.full })).filter(j => Math.abs(j.dm) >= JUMP_MEAN || Math.abs(j.df) >= JUMP_FULL);
    if (!jumps.length) continue;
    const worst = jumps.sort((a, b) => Math.abs(b.dm) - Math.abs(a.dm))[0];
    const added = q.lights.filter(L => !p.lights.some(M => M.label === L.label)).map(L => L.label), gone = p.lights.filter(L => !q.lights.some(M => M.label === L.label)).map(L => L.label);
    const f = { kind: 'jump', a: p.id, b: q.id, text: `點 ${p.id}→${q.id}（${Math.hypot(p.x - q.x, p.z - q.z).toFixed(1)} 公尺）換燈：少了 ${gone.join('、') || '—'}，多了 ${added.join('、') || '—'}；朝${DIRS[worst.k]}平均亮度 ${p.views[worst.k].mean}→${q.views[worst.k].mean}、被照亮比例 ${Math.round(p.views[worst.k].full * 100)}%→${Math.round(q.views[worst.k].full * 100)}%`, k: worst.k, nDirs: jumps.length };
    (p.jumps = p.jumps || []).push(f); (Z.jumps = Z.jumps || []).push(f);
  }
  const s = { zone: Z.id, name: Z.name, points: Z.points.length, borrow: Z.points.filter(p => p.flags.some(f => f.kind === 'borrow')).length, black: Z.points.filter(p => p.flags.some(f => f.kind === 'black')).length, blackViews: Z.points.reduce((n, p) => n + p.views.filter(v => v.wall && v.wall.d <= 2.5 && v.cBlack >= .9).length, 0), jump: (Z.jumps || []).length };
  flags.push(s);
}
results.summary = flags; results.pageErrors = errs;
fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 1));
}

// ---------- 報告頁 ----------
const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const SC = 12;   // 俯視圖每公尺幾像素
let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${90 * SC + 20}" height="${30 * SC + 20}" viewBox="-10 -10 ${90 * SC + 20} ${30 * SC + 20}" style="background:#1a1210">`;
for (const w of walls) svg += `<rect x="${w.x0 * SC}" y="${w.z0 * SC}" width="${(w.x1 - w.x0) * SC}" height="${(w.z1 - w.z0) * SC}" fill="${w.low ? '#5a4030' : '#8a7060'}"><title>${esc(w.name)}</title></rect>`;
for (const Z of LEVEL.zones) for (const f of Z.fires || []) svg += `<circle cx="${f.x * SC}" cy="${f.z * SC}" r="4" fill="#ffb040"/>`;
for (const Z of results.zones) for (const p of Z.points) {
  const k = p.flags.map(f => f.kind), j = (p.jumps || []).length;
  const col = k.includes('borrow') && k.includes('black') ? '#ff3060' : k.includes('borrow') ? '#ff8030' : k.includes('black') ? '#6090ff' : j ? '#ffe040' : '#50c070';
  svg += `<a href="#z${Z.id}p${p.id}"><circle cx="${p.x * SC}" cy="${p.z * SC}" r="${p.corner ? 4.5 : 3}" fill="${col}" stroke="#000"><title>第${Z.id}區 點${p.id} (${p.x},${p.z})</title></circle></a>`;
  for (const f of p.jumps || []) { const q = Z.points[f.b]; svg += `<line x1="${p.x * SC}" y1="${p.z * SC}" x2="${q.x * SC}" y2="${q.z * SC}" stroke="#ffe040" stroke-width="2"/>`; }
}
svg += '</svg>';
let html = `<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><title>貼牆掃描報告</title><style>body{background:#120c0a;color:#e6dcc4;font:14px/1.6 sans-serif;margin:20px}table{border-collapse:collapse}td,th{border:1px solid #4a3a30;padding:3px 8px}img{width:160px;height:90px;display:block}.strip{display:flex;gap:4px;flex-wrap:wrap}.strip figure{margin:0}.strip figcaption{font-size:11px;color:#b8a890}.bad{outline:2px solid #ff3060}h3{margin:18px 0 4px}</style>
<h1>貼牆掃描報告（陶瓶畫 map=final&amp;art=3）</h1><p>${esc(results.when)}　取樣間距 ${STEP} 公尺、每點 8 方向、畫面 ${W}×${H}。衛兵已移出地圖、規則凍結，只看場景火光。</p>
<p>俯視圖：<span style="color:#ff8030">● 借燈（別區或隔牆）</span>　<span style="color:#6090ff">● 牆整片全黑</span>　<span style="color:#ff3060">● 兩者都有</span>　<span style="color:#ffe040">— 換燈跳亮的相鄰兩點</span>　<span style="color:#50c070">● 沒問題</span>　大點＝角落。點一下跳到該點。</p>${svg}
<h2>各區統計</h2><table><tr><th>區</th><th>點數</th><th>借燈點</th><th>有全黑牆的點</th><th>全黑的方向數</th><th>換燈跳亮</th></tr>${flags.map(s => `<tr><td>${s.zone} ${esc(s.name)}</td><td>${s.points}</td><td>${s.borrow}</td><td>${s.black}</td><td>${s.blackViews}</td><td>${s.jump}</td></tr>`).join('')}</table>`;
// 重點：最嚴重的換燈跳亮（同方向亮度差前 6）、每區一張牆全黑的例子
const top = [];
for (const Z of results.zones) for (const j of Z.jumps || []) { const a = Z.points[j.a], b = Z.points[j.b]; top.push({ Z, j, a, b, d: Math.abs(a.views[j.k].mean - b.views[j.k].mean) }); }
top.sort((x, y) => y.d - x.d);
const fig = (v, cap) => `<figure><img src="${v.file}"><figcaption>${cap}</figcaption></figure>`;
html += `<h2>重點一：走兩公尺，整面牆從黑跳到全亮（換燈跳亮，最嚴重 6 組）</h2><p>每組左右兩張是相鄰兩點、同一個方向；中間只走了約 2 公尺，代理火源換了一盞。</p>`;
for (const t of top.slice(0, 6)) html += `<h3>第 ${t.Z.id} 區 ${esc(t.Z.name)}：朝${DIRS[t.j.k]}</h3><div class="strip">${fig(t.a.views[t.j.k], `(${t.a.x}, ${t.a.z}) 亮 ${t.a.views[t.j.k].mean}`)}${fig(t.b.views[t.j.k], `(${t.b.x}, ${t.b.z}) 亮 ${t.b.views[t.j.k].mean}`)}</div><p style="font-size:12px;color:#b8a890">${esc(t.j.text)}</p>`;
html += `<h2>重點二：牆就在眼前 1 公尺內，畫面卻全黑（每區一例）</h2><div class="strip">`;
for (const Z of results.zones) { let best = null; for (const p of Z.points) for (const v of p.views) if (v.wall && v.wall.d <= 1 && v.cBlack >= .98 && (!best || v.cBlack > best.v.cBlack)) best = { p, v }; if (best) html += fig(best.v, `第 ${Z.id} 區 (${best.p.x}, ${best.p.z}) 朝${best.v.dir}：${esc(best.v.wall.name)} ${best.v.wall.d} 公尺`); }
html += `</div>`;
for (const Z of results.zones) {
  html += `<h2 id="z${Z.id}">第 ${Z.id} 區 ${esc(Z.name)}</h2>`;
  for (const p of Z.points) {
    if (!p.flags.length && !(p.jumps || []).length) continue;
    const badK = new Set([...(p.flags.find(f => f.kind === 'black') || { dirs: [] }).dirs, ...(p.jumps || []).map(f => f.k)]);
    html += `<h3 id="z${Z.id}p${p.id}">點 ${p.id}（${p.x}, ${p.z}）${p.gap ? '出口缺口' : p.corner ? '角落' : '牆邊'}</h3><ul>${p.flags.map(f => `<li>${f.kind === 'borrow' ? '借燈' : '全黑'}：${esc(f.text)}</li>`).join('')}${(p.jumps || []).map(f => `<li>跳亮：${esc(f.text)}</li>`).join('')}</ul>`;
    html += `<div class="strip">${p.views.map(v => `<figure><img loading="lazy" src="${v.file}" class="${badK.has(v.k) ? 'bad' : ''}"><figcaption>${v.dir}　亮${v.mean}　中黑${Math.round(v.cBlack * 100)}%${v.wall ? `　牆${v.wall.d}m` : ''}</figcaption></figure>`).join('')}</div>`;
  }
}
fs.writeFileSync(path.join(OUT, 'report.html'), html + '</html>\n');
const nErr = (results.pageErrors || []).length; console.log(JSON.stringify(flags), `頁面錯誤 ${nErr}`);
