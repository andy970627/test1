#!/usr/bin/env node
/*
 * 大城各區資料檔的自動檢查（量測角色）。標準見 docs/process/2026-12-25-大城分工約定.md 第 2、3 節。
 * 用法：
 *   node tools/telemetry/city-district-check.js            檢查 prototypes/troy-city/districts/ 裡全部的區
 *   node tools/telemetry/city-district-check.js d04        只檢查一區（也可以給檔案路徑）
 *   加 --json 印機器可讀的結果。有不合格時結束碼是 1。
 *
 * 區檔格式：Node 用 module.exports；瀏覽器掛 window.TroyDistricts.dNN；欄位 id、start、walls、shadows、guards、fires、botRoute，
 *   寫法同 level-troy-final.js，座標用全城座標。區界的牆和接口通道由 city-loader.js 產生，區檔不寫，也不算進牆的數量。
 *   選填：entries（從各接口進來的落點 { port, x, z }，和 start 同標準）、sideRoutes（其他走法 { id, route }，和 botRoute 同標準）。
 *   fires、botRoute 放最外層或放在 zones[] 裡都讀得到。
 * 結果：errors＝不合格（要改），warnings＝提醒（不擋）。每一筆有 code（哪一條檢查）、msg（白話）、at（位置）。
 *
 * 量不到的：過關率、起點 90 秒安不安全、鼓有沒有用、好不好玩、畫面效能。這裡只看靜態資料。
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const CITY = path.join(__dirname, '../../prototypes/troy-city');
const DISTRICT_DIR = path.join(CITY, 'districts');
const GB = require(path.join(CITY, 'city-greybox.js'));

const RULES = {
  bodyR: 0.3,          // 身體半徑，照 risset.js 的 BODY_R
  grid: 0.5,           // 可走範圍的格子邊長（公尺）
  sample: 0.5,         // botRoute 取樣間距
  portClear: 3,        // 接口前後淨空
  wallSlack: 1.1,      // 約定寫「約 40 道」：超過 40 提醒，超過 44 不合格
  coverDist: 20,       // 可走的點到最近影子或矮掩體的直線距離上限
  shadowsPer1000: 6, coversPer1000: 4, guardsPer1000: [2, 5],
  activeGuards: 3,     // 每區同時啟用的衛兵上限（靜態資料看不出同時，只提醒）
  sightHeight: 9,      // 高過這個可能擋住遠景地標
  stepMax: 0.9         // 各區能加的台階高度上限
};
// 總圖明寫的例外：不套用衛兵密度下限。要加例外先在總圖寫明，再加到這裡，不由區檔自己宣告。
const NO_GUARD_MIN = { d04: '總圖寫明「坡道本身短、只有一名來回的衛兵」' };

const EPS = 1e-6;
const f1 = (v) => Math.round(v * 10) / 10;
const pt = (p) => `(${f1(p.x)}, ${f1(p.z)})`;
const nameOf = (o, i, kind) => `${kind}「${o.name || o.id || '第 ' + (i + 1) + ' 個'}」`;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isPt = (p) => !!p && isNum(p.x) && isNum(p.z);
const isRect = (r) => !!r && ['x0', 'x1', 'z0', 'z1'].every((k) => isNum(r[k])) && r.x0 < r.x1 && r.z0 < r.z1;
const hits = (a, b) => a.x0 < b.x1 - EPS && a.x1 > b.x0 + EPS && a.z0 < b.z1 - EPS && a.z1 > b.z0 + EPS;
const inRect = (r, x, z) => x >= r.x0 - EPS && x <= r.x1 + EPS && z >= r.z0 - EPS && z <= r.z1 + EPS;
const distTo = (r, x, z) => Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));
const inside = (r, R) => r.x0 >= R.x0 - EPS && r.x1 <= R.x1 + EPS && r.z0 >= R.z0 - EPS && r.z1 <= R.z1 + EPS;

function parts(file) {
  const zones = Array.isArray(file.zones) ? file.zones : [];
  const pick = (k) => (Array.isArray(file[k]) ? file[k] : zones.flatMap((z) => (Array.isArray(z[k]) ? z[k] : [])));
  return { walls: file.walls, shadows: file.shadows, guards: file.guards, fires: pick('fires'), route: pick('botRoute') };
}

/** 這一區這一側的接口：clear＝要淨空的矩形，seed＝剛進區內 3 公尺的矩形。 */
function portSides(city, id, R) {
  return city.ports.filter((p) => p.a === id || p.b === id).map((p) => {
    const own = p.from === id, edge = own ? p.c : p.c + p.dir * p.len, inward = own ? -p.dir : p.dir;
    const rect = (a, b) => (p.axis === 'x'
      ? { x0: Math.min(a, b), x1: Math.max(a, b), z0: p.lat - p.w / 2, z1: p.lat + p.w / 2 }
      : { x0: p.lat - p.w / 2, x1: p.lat + p.w / 2, z0: Math.min(a, b), z1: Math.max(a, b) });
    return { id: p.id, clear: rect(p.c0 - RULES.portClear, p.c1 + RULES.portClear), seed: rect(edge, edge + inward * RULES.portClear) };
  });
}

function check(file, master) {
  const errors = [], warnings = [], stats = {};
  const err = (code, msg, at) => errors.push(at ? { code, msg, at } : { code, msg });
  const warn = (code, msg, at) => warnings.push(at ? { code, msg, at } : { code, msg });
  const done = () => ({ id: file && file.id, ok: errors.length === 0, errors, warnings, stats });

  // ── 格式：欄位壞掉時後面都不能信，先停 ──
  if (!file || typeof file !== 'object') { err('format', '區檔不是物件'); return done(); }
  const D = master.districts.find((d) => d.id === file.id);
  if (!D) { err('format', `總圖沒有「${file.id}」這一區`); return done(); }
  const R = D.rect, { walls, shadows, guards, fires, route } = parts(file);
  for (const [k, v] of Object.entries({ walls, shadows, guards })) if (!Array.isArray(v)) err('format', `${k} 要是陣列`);
  if (errors.length) return done();
  walls.forEach((w, i) => {
    if (!isRect(w)) err('format', `${nameOf(w || {}, i, '牆')} 的範圍不完整或顛倒`);
    else for (const k of ['walkCore', 'walkSteps']) if (w[k] && !(Array.isArray(w[k]) && w[k].every(isRect))) err('format', `${nameOf(w, i, '牆')} 的 ${k} 範圍不完整或顛倒`);
  });
  shadows.forEach((s, i) => { if (!isRect(s)) err('format', `${nameOf(s || {}, i, '影子')} 的範圍不完整或顛倒`); });
  guards.forEach((g, i) => { if (!g || !Array.isArray(g.route) || !g.route.length || !g.route.every(isPt)) err('format', `${nameOf(g || {}, i, '衛兵')} 的 route 至少要一點，每點有 x、z`); });
  fires.forEach((q, i) => { if (!isPt(q)) err('format', `第 ${i + 1} 個火沒有 x、z`); });
  if (route.length < 2 || !route.every(isPt)) err('format', 'botRoute 至少要兩點，每點有 x、z');
  const entries = file.entries || [], sideRoutes = file.sideRoutes || [];
  if (!Array.isArray(entries) || !entries.every(isPt)) err('format', 'entries 要是陣列，每個有 x、z');
  if (!Array.isArray(sideRoutes) || !sideRoutes.every((q) => q && Array.isArray(q.route) && q.route.length > 1 && q.route.every(isPt))) err('format', 'sideRoutes 要是陣列，每條的 route 至少兩點、有 x、z');
  if (errors.length) return done();
  const ids = new Set();
  for (const g of guards) {
    if (typeof g.id !== 'string' || !g.id.startsWith(file.id + '-')) err('format', `衛兵編號「${g.id}」要用 ${file.id}- 開頭`);
    if (ids.has(g.id)) err('format', `衛兵編號「${g.id}」重複`);
    ids.add(g.id);
  }

  const city = GB.build(master, { size: 'l', fill: 0 });
  const sides = portSides(city, file.id, R);
  const rects = walls.flatMap((w, i) => (w.walkCore || [w]).map((r) => ({ x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1, label: nameOf(w, i, '牆') })));
  const lows = walls.filter((w) => w.low);
  const cover = shadows.concat(lows);

  // ── 範圍 ──
  walls.forEach((w, i) => { for (const r of [w, ...(w.walkCore || []), ...(w.walkSteps || [])]) if (!inside(r, R)) { err('range', `${nameOf(w, i, '牆')} 超出 ${file.id} 的範圍`, { x: r.x0, z: r.z0 }); break; } });
  shadows.forEach((s, i) => { if (!inside(s, R)) err('range', `${nameOf(s, i, '影子')} 超出 ${file.id} 的範圍`, { x: s.x0, z: s.z0 }); });
  for (const g of guards) for (const p of g.route) if (!inRect(R, p.x, p.z)) err('range', `衛兵 ${g.id} 的路線點 ${pt(p)} 超出 ${file.id} 的範圍`, p);
  fires.forEach((q, i) => { if (!inRect(R, q.x, q.z)) err('range', `第 ${i + 1} 個火 ${pt(q)} 超出 ${file.id} 的範圍`, q); });
  // 路線可以從接口走出去一小段（和現有七區的寫法一樣），其他地方不行
  const routes = [{ name: 'botRoute', pts: route }, ...sideRoutes.map((q, i) => ({ name: `sideRoutes「${q.name || q.id || i + 1}」`, pts: q.route }))];
  for (const { name, pts } of routes) for (const p of pts) if (!inRect(R, p.x, p.z) && !sides.some((s) => inRect(s.clear, p.x, p.z))) err('range', `${name} 的點 ${pt(p)} 在區外，也不在接口裡`, p);

  // ── 擋路判定：區內的牆加總圖的大量體（高度規則照灰模） ──
  const solids = master.solids.filter((s) => hits(s, R));
  const boxHit = (r, x, z, rad) => Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1)) < rad - EPS;
  function wallAt(x, z) { return rects.find((r) => boxHit(r, x, z, RULES.bodyR)) || null; }
  function solidAt(x, z) {
    const y = city.heightAt(x, z);
    return solids.find((s) => boxHit(s, x, z, RULES.bodyR) && y + 1.7 > s.y && y + 0.3 < s.y + s.h) || null;
  }
  const blockName = (x, z) => { const w = wallAt(x, z); if (w) return w.label; const s = solidAt(x, z); return s ? `總圖的「${s.name}」` : null; };

  // ── 牆的數量（walkCore 拆開算，和 risset.js 的 navGraph 一樣） ──
  const limit = master.scale.wallsPerDistrict;
  stats.walls = rects.length;
  if (rects.length > limit * RULES.wallSlack + EPS) err('walls', `擋路矩形 ${rects.length} 個，上限約 ${limit} 個（矮掩體也算、walkCore 拆開算）`);
  else if (rects.length > limit) warn('walls', `擋路矩形 ${rects.length} 個，略超過約定的 ${limit} 個`);

  // ── 接口淨空 ──
  for (const s of sides) {
    for (const r of rects) if (hits(r, s.clear)) err('port', `${r.label} 擋在接口 ${s.id} 前後 ${RULES.portClear} 公尺的淨空範圍`, { x: r.x0, z: r.z0 });
    for (const g of guards) for (const p of g.route) if (inRect(s.clear, p.x, p.z)) err('port', `衛兵 ${g.id} 的路線點 ${pt(p)} 在接口 ${s.id} 前後 ${RULES.portClear} 公尺內`, p);
  }

  // ── 可走範圍：半公尺格子，從每個接口往區內搜尋 ──
  const G = RULES.grid, nx = Math.round((R.x1 - R.x0) / G), nz = Math.round((R.z1 - R.z0) / G);
  const X = (i) => R.x0 + (i + 0.5) * G, Z = (j) => R.z0 + (j + 0.5) * G;
  const height = new Float64Array(nx * nz), openBase = new Uint8Array(nx * nz), open = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = i + j * nx;
    height[k] = city.heightAt(X(i), Z(j));
    openBase[k] = solidAt(X(i), Z(j)) ? 0 : 1;
    open[k] = openBase[k] && !wallAt(X(i), Z(j)) ? 1 : 0;
  }
  function seedsOf(rect, free) {
    const out = [];
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (free[i + j * nx] && inRect(rect, X(i), Z(j))) out.push(i + j * nx);
    return out;
  }
  function flood(seeds, free) {
    const seen = new Uint8Array(nx * nz), q = seeds.slice();
    q.forEach((k) => { seen[k] = 1; });
    for (let h = 0; h < q.length; h++) {
      const k = q[h], i = k % nx, j = (k - i) / nx;
      for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
        if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
        const n = a + b * nx;
        if (seen[n] || !free[n] || Math.abs(height[n] - height[k]) > GB.STEP_MAX) continue;
        seen[n] = 1; q.push(n);
      }
    }
    return seen;
  }
  const walk = new Uint8Array(nx * nz);
  const bases = sides.map((s) => seedsOf(s.seed, openBase)), nows = sides.map((s) => seedsOf(s.seed, open));
  const reachBase = bases.map((s) => flood(s, openBase)), reachNow = nows.map((s) => flood(s, open));
  reachNow.forEach((seen) => { for (let k = 0; k < seen.length; k++) if (seen[k]) walk[k] = 1; });
  // 只要求「空的區本來就通」的接口彼此仍然通：城牆走道本來就被城門切成兩段，不算錯
  for (let a = 0; a < sides.length; a++) for (let b = a + 1; b < sides.length; b++) {
    if (bases[b].some((k) => reachBase[a][k]) && !nows[b].some((k) => reachNow[a][k])) err('reach', `從接口 ${sides[a].id} 走不到接口 ${sides[b].id}`);
  }
  let cells = 0; for (let k = 0; k < walk.length; k++) cells += walk[k];
  const area = cells * G * G;
  stats.walkable = Math.round(area);
  if (!cells) { err('reach', '從接口進不來，區內沒有可走的地方'); return done(); }

  // ── 20 公尺內有掩體 ──
  let worst = { d: -1 }, bare = 0;
  for (let k = 0; k < walk.length; k++) {
    if (!walk[k]) continue;
    const i = k % nx, x = X(i), z = Z((k - i) / nx);
    let d = Infinity;
    for (const c of cover) { const e = distTo(c, x, z); if (e < d) d = e; if (d === 0) break; }
    if (d > RULES.coverDist) bare++;
    if (d > worst.d) worst = { d, x, z };
  }
  stats.farthestCover = Number.isFinite(worst.d) ? f1(worst.d) : null;
  if (bare) err('cover', `${Math.round(bare * G * G)} 平方公尺可走的地方，${RULES.coverDist} 公尺內沒有影子或矮掩體；最遠的點 ${pt(worst)}` + (Number.isFinite(worst.d) ? ` 離最近的掩體 ${f1(worst.d)} 公尺` : ''), { x: worst.x, z: worst.z });

  // ── 密度（每 1,000 平方公尺可走面積） ──
  const per = (n) => n / area * 1000, need = (d) => Math.ceil(d * area / 1000 - EPS);
  Object.assign(stats, { shadows: shadows.length, covers: lows.length, guards: guards.length, shadowsPer1000: f1(per(shadows.length)), coversPer1000: f1(per(lows.length)), guardsPer1000: f1(per(guards.length)) });
  const dens = (label, n, min) => { if (per(n) < min - EPS) err('density', `${label} ${n} 個，可走 ${stats.walkable} 平方公尺至少要 ${need(min)} 個（每 1,000 平方公尺 ${min} 個）`); };
  dens('影子', shadows.length, RULES.shadowsPer1000);
  dens('矮掩體', lows.length, RULES.coversPer1000);
  const [gMin, gMax] = RULES.guardsPer1000;
  if (!NO_GUARD_MIN[file.id]) dens('衛兵', guards.length, gMin);
  // 上限只提醒：現有七區用同一種算法是每 1,000 平方公尺 5.9 名，已經超過約定的 5，不能拿來擋
  if (guards.length > 1 && per(guards.length) > gMax + EPS) warn('density', `衛兵 ${guards.length} 名偏多，每 1,000 平方公尺 ${f1(per(guards.length))} 名（約定 ${gMax} 名，現有七區 5.9 名）`);
  if (guards.length > RULES.activeGuards) warn('density', `衛兵 ${guards.length} 名，超過每區同時啟用 ${RULES.activeGuards} 名的上限，要確認載入器會分批啟用`);

  // ── 程式玩家路線、主線空檔 ──
  const gaps = [];
  for (const { name, pts } of routes) {
    let run = 0, runFrom = null, prev = null, hitWall = null;
    const closeRun = () => { if (runFrom && run > RULES.coverDist) gaps.push({ name, from: runFrom, len: run }); run = 0; runFrom = null; };
    for (let s = 0; s + 1 < pts.length; s++) {
      const a = pts[s], b = pts[s + 1], L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(L / RULES.sample));
      for (let k = s ? 1 : 0; k <= n; k++) {
        const p = { x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n };
        if (!inRect(R, p.x, p.z)) { prev = null; continue; }
        const by = blockName(p.x, p.z), y = city.heightAt(p.x, p.z);
        if (by && by !== hitWall) err('route', `${name} 第 ${s + 1} 段在 ${pt(p)} 撞到${by}`, p);
        else if (!by && prev && Math.abs(y - prev.y) > GB.STEP_MAX) err('route', `${name} 第 ${s + 1} 段在 ${pt(p)} 高差 ${f1(Math.abs(y - prev.y))} 公尺，跨不過去`, p);
        hitWall = by;
        if (cover.some((c) => distTo(c, p.x, p.z) <= GB.COVER_R)) closeRun();
        else { if (runFrom && prev) run += Math.hypot(p.x - prev.x, p.z - prev.z); else if (!runFrom) runFrom = p; }
        prev = { x: p.x, z: p.z, y };
      }
    }
    closeRun();
  }
  for (const q of gaps) warn('beat', `${q.name} 從 ${pt(q.from)} 起連續 ${f1(q.len)} 公尺旁邊 ${GB.COVER_R} 公尺內沒有影子或矮掩體，可能只是在走路`, q.from);
  const nearPort = (p) => sides.some((s) => distTo(s.clear, p.x, p.z) <= 1);
  const ends = [route[0], route[route.length - 1]].filter((p) => !nearPort(p));
  if (ends.length) warn('route', `botRoute 有一端不在接口旁：${ends.map(pt).join('、')}（起點區和終點區可以忽略）`);

  // ── 衛兵路線：點不能在牆裡；兩點之間直線會撞牆只提醒（規則會繞路，但巡邏會走樣） ──
  for (const g of guards) {
    const bad = g.route.find((p) => inRect(R, p.x, p.z) && blockName(p.x, p.z));
    if (bad) { err('guard', `衛兵 ${g.id} 的路線點 ${pt(bad)} 卡在${blockName(bad.x, bad.z)}`, bad); continue; }
    for (let s = 0; s < g.route.length && g.route.length > 1; s++) {
      const a = g.route[s], b = g.route[(s + 1) % g.route.length], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.25));
      let by = null; for (let k = 0; k <= n && !by; k++) by = blockName(a.x + (b.x - a.x) * k / n, a.z + (b.z - a.z) * k / n);
      if (by) { warn('guard', `衛兵 ${g.id} 從 ${pt(a)} 直走到 ${pt(b)} 會撞到${by}`, a); break; }
    }
  }

  // ── 起點：在區內、不卡牆、站在影子裡 ──
  if (!isPt(file.start)) err('start', '缺 start（進這區的落點，要有 x、z）');
  for (const q of [file.start && { name: 'start', p: file.start }, ...entries.map((e) => ({ name: `從 ${e.port || '？'} 進來的落點`, p: e }))]) {
    if (!q || !isPt(q.p)) continue;
    if (!inRect(R, q.p.x, q.p.z)) { err('start', `${q.name} ${pt(q.p)} 在區外`, q.p); continue; }
    const by = blockName(q.p.x, q.p.z);
    if (by) err('start', `${q.name} ${pt(q.p)} 卡在${by}`, q.p);
    if (!shadows.some((h) => inRect(h, q.p.x, q.p.z))) err('start', `${q.name} ${pt(q.p)} 不在影子裡`, q.p);
  }
  for (const e of entries) if (!sides.some((s) => s.id === e.port)) err('start', `entries 的接口「${e.port}」不是這一區的`);

  // ── 其他約定 ──
  walls.forEach((w, i) => {
    if (w.h > RULES.sightHeight) warn('sight', `${nameOf(w, i, '牆')} 高 ${w.h} 公尺，要確認沒擋住主線看遠景地標的視線`, { x: w.x0, z: w.z0 });
    for (const st of w.walkSteps || []) if (st.y > RULES.stepMax + EPS) { err('step', `${nameOf(w, i, '牆')} 的台階高 ${st.y} 公尺，上限 ${RULES.stepMax}`, { x: st.x0, z: st.z0 }); break; }
  });
  for (const s of sides) if (!shadows.some((q) => distTo(q, (s.seed.x0 + s.seed.x1) / 2, (s.seed.z0 + s.seed.z1) / 2) <= 5)) warn('start', `接口 ${s.id} 進來 5 公尺內沒有影子，起點可能站不住`);
  return done();
}

function format(r) {
  const s = r.stats, out = [`${r.ok ? '合格' : '不合格'}　${r.id}：不合格 ${r.errors.length} 項、提醒 ${r.warnings.length} 項`];
  if (s.walkable != null) out.push(`  可走 ${s.walkable} 平方公尺，擋路矩形 ${s.walls}` + (s.shadows == null ? '' : `，影子 ${s.shadows}（每千平方公尺 ${s.shadowsPer1000}）、矮掩體 ${s.covers}（${s.coversPer1000}）、衛兵 ${s.guards}（${s.guardsPer1000}），離掩體最遠 ${s.farthestCover} 公尺`));
  for (const e of r.errors) out.push(`  ✗ [${e.code}] ${e.msg}`);
  for (const w of r.warnings) out.push(`  ! [${w.code}] ${w.msg}`);
  return out.join('\n');
}

/** 已經有的區檔路徑（檔名要是 dNN.js）。資料夾還沒建時回空陣列。 */
function districtFiles(dir = DISTRICT_DIR) {
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^d\d\d\.js$/.test(f)).sort().map((f) => path.join(dir, f)) : [];
}
function checkFile(p, master) {
  const r = check(require(path.resolve(p)), master), want = path.basename(p, '.js');
  if (/^d\d\d$/.test(want) && r.id !== want) { r.errors.push({ code: 'format', msg: `檔名是 ${want}，裡面的 id 是 ${r.id}` }); r.ok = false; }
  return r;
}

module.exports = { check, checkFile, districtFiles, format, RULES };

if (require.main === module) {
  const args = process.argv.slice(2), json = args.includes('--json'), names = args.filter((a) => !a.startsWith('--'));
  const master = require(path.join(CITY, 'city-master.js'));
  const files = names.length ? names.map((n) => (/^d\d\d$/.test(n) ? path.join(DISTRICT_DIR, n + '.js') : n)) : districtFiles();
  if (!files.length) console.log('還沒有任何區檔（prototypes/troy-city/districts/ 是空的）');
  const res = files.map((p) => checkFile(p, master));
  if (json) console.log(JSON.stringify(res, null, 2)); else for (const r of res) console.log(format(r));
  process.exitCode = res.every((r) => r.ok) ? 0 : 1;
}
