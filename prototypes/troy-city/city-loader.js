/*
 * 大城載入檔：把總圖（city-master.js）和各區檔（districts/dNN.js）合成 createLevel 讀得懂的關卡，並讓衛兵分區找路。
 * 規則角色維護。不碰畫面、不碰聲音；瀏覽器掛 window.TroyCityLoader，Node 用 module.exports。
 *
 * 用法：
 *   const city = TroyCityLoader.build(TroyCityMaster, TroyCityGreybox, { d04: 區檔, d05: 區檔 });
 *   const g = RissetRules.createLevel({ level: city.level, nav: city.nav, T: Object.assign({}, 頁面常數, city.T), startZone: city.zoneOf.d04 });
 *
 * 區檔格式（座標一律全城座標）：{ id, start: {x, z, yaw}, walls, shadows, guards, fires, botRoute }，欄位寫法同 level-troy-final.js。
 *   guards 不寫 zone（這裡補）；區界牆、接口開口、通道兩側的牆由這裡從灰模產生，區檔不寫。
 *   只給幾區也能跑：鄰區沒給的接口會封起來（牆名「未蓋好的門」），zones[i].goal 仍記著主線出口在哪，測試用它判斷有沒有走到。
 *
 * 分批啟用：每區只醒離玩家最近的 3 名（build 第四個參數 { maxAwake: 3 }，0＝整區都醒），其餘停在原地待命，不看也不聽。
 *   { idleWalk: true }＝待命的照樣走巡邏路線（還是不看不聽、沒有腳步聲），遠遠看不會像雕像；預設關。
 *   也可以只開幾區：{ idleWalk: ['d05'] }。難度靠「玩家進來時衛兵剛從起點出發」的區不要開，時機會變成隨機（d04 原本如此，version 2026-12-25-c 重調後可以開）。
 *   正在起疑、查看、追人的一律醒著，也占名額；放倒的不占。
 *
 * 分區找路：每區只用自己的牆建一張路口圖，第一次要用到那一區才建；跨區先選經過哪些接口，再把各區的路接起來。
 *   只能往下跳的接口（drop）衛兵不走；玩家跳下去就爬不回來（oneWay）。同一區裡走不到、但繞鄰區走得到的（例如城牆走道被城門塔切成兩段），會繞出去再回來。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TroyCityLoader = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const WALL_T = 0.6;       // 通道側牆、封門的厚度（同灰模的區界牆）
  const RISE_FREE = 1;      // 高差在這以內不影響看、聽、抓的距離
  const STEP_UP = 0.6;      // 一步跨得上去的高差（同灰模的 STEP_MAX）
  const LOW_H = 1.45;       // 區界牆高出地面不到這麼多＝矮牆，站著看得過去
  const AWAKE_R = 40;       // 別區的衛兵離玩家這麼近才醒著（公尺）；本區的不看距離
  const MAX_AWAKE = 3;      // 每區同時醒著的衛兵上限（分工約定第 7 條），離玩家近的先醒；build 的 opts.maxAwake 可改，0＝不限
  const AWAKE_KEEP = 3;     // 換人的緩衝：待命的要比醒著的近這麼多公尺才換，免得兩人一樣遠時每格輪流定住

  const inRect = (r, x, z) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;
  const rectDist = (r, x, z) => Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));
  const near = (a, b, m) => a.x0 <= b.x1 + m && a.x1 >= b.x0 - m && a.z0 <= b.z1 + m && a.z1 >= b.z0 - m;
  const copy = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));

  /** 區的順序：先照主線走到的先後，再接支線。區號只是編號，存檔點看「有沒有去過」，不看大小。 */
  function orderOf(master, have) {
    const ids = [];
    for (const p of master.mainRoute) if (have[p.d] && !ids.includes(p.d)) ids.push(p.d);
    for (const d of master.districts) if (have[d.id] && !ids.includes(d.id)) ids.push(d.id);
    return ids;
  }

  /** 灰模把斜坡旁的牆切成很多小段；規則只看平面，接得起來又一樣高矮的併成一道，路口才不會多出好幾倍。 */
  function mergeWalls(list) {
    const out = [], E = 0.02;
    for (const axis of ['x', 'z']) {   // axis＝牆的長邊方向
      const o = axis === 'x' ? 'z' : 'x', mine = list.filter((w) => (w.x1 - w.x0 >= w.z1 - w.z0) === (axis === 'x'));
      mine.sort((a, b) => a[o + '0'] - b[o + '0'] || a[axis + '0'] - b[axis + '0']);
      let last = null;
      for (const w of mine) {
        if (last && Math.abs(last[o + '0'] - w[o + '0']) < E && Math.abs(last[o + '1'] - w[o + '1']) < E && !!last.low === !!w.low && w[axis + '0'] <= last[axis + '1'] + E) last[axis + '1'] = Math.max(last[axis + '1'], w[axis + '1']);
        else out.push(last = Object.assign({}, w));
      }
    }
    return out;
  }

  /** 崖邊一段 0.5 公尺，同一條線上接起來的併成一道。 */
  function mergeLedge(list) {
    const out = [];
    for (const w of list) {
      const l = out[out.length - 1];
      if (l && l.x0 === w.x0 && l.x1 === w.x1 && Math.abs(l.z1 - w.z0) < 0.02) l.z1 = w.z1;
      else if (l && l.z0 === w.z0 && l.z1 === w.z1 && Math.abs(l.x1 - w.x0) < 0.02) l.x1 = w.x1;
      else out.push(Object.assign({}, w));
    }
    return out;
  }

  function build(master, greybox, districts, opts) {
    const maxAwake = opts && opts.maxAwake != null ? opts.maxAwake : MAX_AWAKE;
    const have = districts || {}, ids = orderOf(master, have);
    for (const k of Object.keys(have)) if (!ids.includes(k)) throw new Error('大城載入：總圖沒有 ' + k + ' 這一區');
    if (!ids.length) throw new Error('大城載入：一區都沒有給');
    const byId = {}, zoneOf = {};
    master.districts.forEach((d) => { byId[d.id] = d; });
    ids.forEach((id, i) => { zoneOf[id] = i + 1; });   // 第 0 區留給開場（createLevel 的 startZone 0＝字卡）
    const city = greybox.build(master, { size: 'l', fill: 0 });

    // ── 接口：穿越點 cross 放在兩區交界的正中間 ──
    const ports = city.ports.filter((p) => have[p.a] || have[p.b]).map((p) => {
      const c = p.inGap ? p.c + p.dir * p.len : p.c;
      return { id: p.id, a: p.a, b: p.b, from: p.from, to: p.to, kind: p.kind, axis: p.axis, w: p.w, lat: p.lat, c: p.c, corridor: p.inGap ? p.rect : null,
        dir: p.dir, open: !!(have[p.a] && have[p.b]), shut: have[p.from] ? p.c : c, cross: p.axis === 'x' ? { x: c, z: p.lat } : { x: p.lat, z: c } };
    });
    const openPorts = ports.filter((p) => p.open);
    // 每一區的範圍＝自己的矩形，加上從這區伸出去、不在任何區裡的通道
    const regions = ids.map((id) => ({ id, zone: zoneOf[id], rect: byId[id].rect, rects: [byId[id].rect].concat(openPorts.filter((p) => p.corridor && p.from === id).map((p) => p.corridor)) }));

    // ── 牆 ──
    const across = (p, at, half) => (p.axis === 'x' ? { x0: at - half, x1: at + half, z0: p.lat - p.w / 2, z1: p.lat + p.w / 2 } : { x0: p.lat - p.w / 2, x1: p.lat + p.w / 2, z0: at - half, z1: at + half });
    const walls = [], border = [];
    for (const b of city.blocks) if (b.kind === 'wall' && regions.some((r) => near(b, r.rect, -0.01))) {
      const w = { x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1, name: '區界牆' };
      if (b.h <= LOW_H) w.low = true;
      border.push(w);
    }
    walls.push(...mergeWalls(border));
    for (const p of ports) {
      if (!p.open) { walls.push(Object.assign(across(p, p.shut, WALL_T / 2), { name: '未蓋好的門', port: p.id })); continue; }
      if (!p.corridor) continue;
      const r = p.corridor;
      for (const s of [-1, 1]) {
        const e = p.lat + s * p.w / 2, lo = Math.min(e, e + s * WALL_T), hi = Math.max(e, e + s * WALL_T);
        walls.push(Object.assign(p.axis === 'x' ? { x0: r.x0, x1: r.x1, z0: lo, z1: hi } : { x0: lo, x1: hi, z0: r.z0, z1: r.z1 }, { name: '通道的牆', port: p.id }));
      }
    }
    // 總圖的大量體（神殿內殿、王宮、塔）和城門：站在地上碰得到的才算，區檔不用重寫
    for (const b of city.blocks) if ((b.kind === 'solid' || b.kind === 'citywall' || (b.kind === 'gate' && b.collide)) && b.collide && b.name && master.solids.concat([{ name: '斯開亞門門扇' }]).some((s) => s.name === b.name)) {
      const R = regions.find((r) => near(b, r.rect, -0.01));
      if (!R) continue;
      const gy = byId[R.id].platform && near(b, byId[R.id].platform, -0.01) ? byId[R.id].platform.y : byId[R.id].y;
      if (b.y < gy + 1.7 && b.y + b.h > gy + 0.3) walls.push({ x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1, name: b.name });
    }

    // 崖邊：台座與階梯的側面，兩邊高差超過一步就放一道矮的擋牆（看得過去、走不過去）。規則和找路只看平面，沒有這道就會從側面走上 3 公尺高的台座
    const steps = [].concat(...ids.map((id) => [byId[id].platform, byId[id].stairs])).filter(Boolean).concat(city.ports.filter((p) => p.kind === 'stairs' && !p.inGap && (have[p.a] || have[p.b])).map((p) => p.rect));
    const ledge = [];
    for (const r of steps) for (const axis of ['x', 'z']) for (const at of [r[axis + '0'], r[axis + '1']]) {
      const o = axis === 'x' ? 'z' : 'x', H = (d, k) => (axis === 'x' ? city.heightAt(at + d, k) : city.heightAt(k, at + d));
      for (let k = r[o + '0']; k < r[o + '1'] - 1e-6; k += 0.5) {
        const e = Math.min(k + 0.5, r[o + '1']);
        if (Math.abs(H(-0.05, (k + e) / 2) - H(0.05, (k + e) / 2)) > STEP_UP && !ports.some((p) => p.open && p.axis === axis && Math.abs(p.c - at) < 0.1 && Math.abs((k + e) / 2 - p.lat) < p.w / 2)) ledge.push({ [axis + '0']: at - WALL_T / 2, [axis + '1']: at + WALL_T / 2, [o + '0']: k, [o + '1']: e, name: '崖邊', low: true });
      }
    }
    walls.push(...mergeLedge(ledge));

    // ── 各區內容 ──
    const zones = [{ id: 0, name: '開場', tier: 0, driveSeg: 0, start: null }], shadows = [], guards = [], seen = new Set();
    ids.forEach((id, i) => {
      const D = have[id], M = byId[id], zone = i + 1;
      if (D.id && D.id !== id) throw new Error('大城載入：' + id + ' 的區檔寫成 ' + D.id);
      if (!D.start) throw new Error('大城載入：' + id + ' 缺 start（重來點）');
      walls.push(...copy(D.walls || [])); shadows.push(...copy(D.shadows || []));
      for (const q of copy(D.guards || [])) {
        if (seen.has(q.id)) throw new Error('大城載入：衛兵編號重複 ' + q.id);
        seen.add(q.id); q.zone = zone; guards.push(q);
      }
      // 主線出口：主線上離開這一區後的下一區；找直接相連的接口（沒蓋的鄰區也算，goal 用）
      const k = master.mainRoute.map((p) => p.d).lastIndexOf(id), nextId = k >= 0 && master.mainRoute[k + 1] ? master.mainRoute[k + 1].d : null;
      const out = nextId ? ports.find((p) => (p.a === id && p.b === nextId) || (p.b === id && p.a === nextId)) : null;
      const isGate = !!(master.gate && !nextId && k >= 0);
      const z = { id: zone, district: id, name: M.name, tier: Math.min(4, M.tier), driveSeg: D.driveSeg != null ? D.driveSeg : Math.min(7, M.tier + 1),
        area: copy(M.rect), start: Object.assign({ y: 0, yaw: 0 }, copy(D.start)), fires: copy(D.fires || []), botRoute: copy(D.botRoute || []) };
      for (const f of ['music', 'dark', 'teach']) if (D[f] != null) z[f] = D[f];
      if (out) z.goal = { port: out.id, x: out.cross.x, z: out.cross.z };
      if (isGate) z.exit = { kind: 'gate', to: null };
      else if (out && out.open) z.exit = { kind: 'rect', rect: across(out, out.axis === 'x' ? out.cross.x : out.cross.z, WALL_T / 2), to: zoneOf[nextId], axis: out.axis, dir: out.from === id ? out.dir : -out.dir, at: out.axis === 'x' ? out.cross.x : out.cross.z };   // axis、dir、at：程式玩家穿門用
      zones.push(z);
    });
    zones[0].start = copy(zones[1].start);
    const level = { size: copy(master.size), walls, shadows, zones, guards };
    if (have.d09 && master.gate) level.gate = copy(master.gate);
    for (const id of ids) if (have[id].horse) level.horse = copy(have[id].horse);

    const T = { TERRAIN_MODE: 'open', GUARD_NAV: true };
    if (!level.horse) T.HORSE_MODE = false;
    return { level, T, zoneOf, ports, regions, nav: makeNav(regions, openPorts, maxAwake, idleOf(opts && opts.idleWalk, zoneOf), riseOf(city)) };
  }

  /**
   * 剛好一個身體寬的縫（區檔常把石塊放在離牆 0.6 公尺處）：找路的檢查放寬一點點，會說走得過，真的走卻擠不進去，追人的衛兵就定在縫口。
   * 在縫的中段放一道只給找路看的橫線，路就會繞開；碰撞不變，玩家的走法不受影響。
   */
  function plugs(rects, width) {
    const out = [];
    for (let i = 0; i < rects.length; i++) for (let j = 0; j < i; j++) for (const [u, v] of [['x', 'z'], ['z', 'x']]) {
      const a = rects[i], b = rects[j], lo = Math.min(a[u + '1'], b[u + '1']), hi = Math.max(a[u + '0'], b[u + '0']), gap = hi - lo;
      const v0 = Math.max(a[v + '0'], b[v + '0']), v1 = Math.min(a[v + '1'], b[v + '1']);
      if (gap < width - 0.01 || gap > width + 0.06 || v1 <= v0) continue;
      const mid = (v0 + v1) / 2; out.push(u === 'x' ? { x0: lo, x1: hi, z0: mid, z1: mid } : { x0: mid, x1: mid, z0: lo, z1: hi });
    }
    return out;
  }

  /** 給 createLevel 的 opts.nav：收規則檔的幾何工具，回傳分區找路。每一局各有自己的快取。 */
  // 哪些區的待命衛兵照樣巡邏：true＝全部、['d05']＝只有這幾區、其他＝都不走（null）
  function idleOf(v, zoneOf) {
    if (!v) return null;
    if (v === true) return () => true;
    const on = new Set(v.map((id) => zoneOf[id]));
    return (q) => on.has(q.zone);
  }

  /** 兩人腳下的高差（公尺），給規則算看、聽、抓的距離。扣掉 1 公尺，斜坡和幾階樓梯上的手感不變。 */
  function riseOf(city) {
    const at = new WeakMap();   // 沒移動就不重算
    const h = (b) => {
      let m = at.get(b);
      if (!m) at.set(b, m = { x: NaN, z: NaN, h: 0 });
      if (m.x !== b.x || m.z !== b.z) { m.x = b.x; m.z = b.z; m.h = city.heightAt(b.x, b.z); }
      return m.h;
    };
    return (a, b) => Math.max(0, Math.abs(h(a) - h(b)) - RISE_FREE);
  }

  function makeNav(regions, openPorts, maxAwake, idleWalk, rise) {
    return function (tools) {
      const { makeGraph, pathIn, sweepClear, walls, BODY_R } = tools;
      const links = openPorts.filter((p) => p.kind !== 'drop'), drops = openPorts.filter((p) => p.kind === 'drop'), stats = { graphs: 0, buildMs: 0 };
      const lineOf = (p) => (p.axis === 'x' ? { x0: p.cross.x, x1: p.cross.x, z0: p.lat - p.w / 2, z1: p.lat + p.w / 2 } : { x0: p.lat - p.w / 2, x1: p.lat + p.w / 2, z0: p.cross.z, z1: p.cross.z });
      const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
      const R = regions.map((r) => {
        const mine = walls.filter((w) => r.rects.some((q) => near(w, q, 0.7))).flatMap((w) => w.walkCore || [w]);
        mine.push(...plugs(mine, 2 * BODY_R));
        for (const p of drops) { const q = lineOf(p); if (r.rects.some((o) => near(q, o, 0.7))) mine.push(q); }   // 落差：衛兵找路時當成牆
        return { zone: r.zone, rect: r.rect, rects: r.rects, walls: mine, graph: null, legs: new Map(), links: links.filter((p) => p.a === r.id || p.b === r.id) };
      });
      const ends = new Map(links.map((p) => [p.id, R.filter((r) => r.links.includes(p))]));

      function regionAt(x, z) {
        for (const r of R) if (x >= r.rect.x0 && x < r.rect.x1 && z >= r.rect.z0 && z < r.rect.z1) return r;
        let best = R[0], bd = Infinity;   // 通道裡、剛好踩在最外緣：取最近的
        for (const r of R) for (const q of r.rects) { const d = rectDist(q, x, z); if (d < bd) { bd = d; best = r; } }
        return best;
      }
      function graphOf(r) {
        if (!r.graph) {
          const t = now();
          r.graph = makeGraph(r.walls, (x, z) => r.rects.some((q) => inRect(q, x, z)));
          stats.graphs++; stats.buildMs += now() - t;
        }
        return r.graph;
      }
      /** 同一區裡兩個接口之間的路：牆不會變，算一次就記著。 */
      function leg(r, p, q) {
        const k = p.id < q.id ? p.id + '|' + q.id : q.id + '|' + p.id;
        if (!r.legs.has(k)) { const [a, b] = p.id < q.id ? [p, q] : [q, p]; r.legs.set(k, pathIn(graphOf(r), a.cross, b.cross) && { a, P: pathIn(graphOf(r), a.cross, b.cross) }); }
        const L = r.legs.get(k);
        if (!L) return null;
        return L.a === p ? L.P : { len: L.P.len, pts: L.P.pts.slice(0, -1).reverse().concat([q.cross]) };
      }
      /**
       * 跨區：先用直線距離估每一段，找出最短的接口順序，再把這條路上還沒量過的段換成真的路長重找，直到整條都是真的。
       * 直線一定不比真的路長，所以結果仍是最短，而且只會去建路過那幾區的路口圖。
       */
      function across(a, b, ra, rb) {
        const real = new Map(), len = (u, v) => Math.hypot(u.x - v.x, u.z - v.z);
        const edges = [];
        const add = (r, u, v) => edges.push({ r, u, v, w: len(u === 'a' ? a : u.cross, v === 'b' ? b : v.cross) });
        for (const p of ra.links) add(ra, 'a', p);
        for (const p of rb.links) add(rb, p, 'b');
        for (const r of R) for (const p of r.links) for (const q of r.links) if (p !== q) add(r, p, q);
        for (;;) {
          const D = new Map([['a', 0]]), via = new Map(), done = new Set();
          for (;;) {
            let u = null; for (const [k, d] of D) if (!done.has(k) && (u === null || d < D.get(u))) u = k;
            if (u === null || u === 'b') break;
            done.add(u);
            for (const e of edges) if (e.u === u && e.w < Infinity && D.get(u) + e.w < (D.has(e.v) ? D.get(e.v) : Infinity)) { D.set(e.v, D.get(u) + e.w); via.set(e.v, e); }
          }
          if (!D.has('b')) return null;
          const route = []; for (let v = 'b'; v !== 'a'; v = via.get(v).u) route.unshift(via.get(v));
          const guess = route.filter((e) => !real.has(e));
          if (!guess.length) return route.map((e) => ({ r: e.r, P: real.get(e) }));
          for (const e of guess) {
            const P = e.u === 'a' ? pathIn(graphOf(e.r), a, e.v === 'b' ? b : e.v.cross) : e.v === 'b' ? pathIn(graphOf(e.r), e.u.cross, b) : leg(e.r, e.u, e.v);
            real.set(e, P); e.w = P ? P.len : Infinity;
          }
        }
      }
      const both = (r, s) => (r === s ? r.walls : r.walls.concat(s.walls));
      /** 從 a 到 b 的路 { pts, len }；走不到回 null。 */
      function path(a, b) {
        const ra = regionAt(a.x, a.z), rb = regionAt(b.x, b.z);
        if (ra === rb) { const P = pathIn(graphOf(ra), a, b); if (P) return P; }
        else if (sweepClear(a.x, a.z, b.x, b.z, both(ra, rb)) && links.some((p) => ends.get(p.id).includes(ra) && ends.get(p.id).includes(rb))) return { pts: [b], len: Math.hypot(b.x - a.x, b.z - a.z) };
        const legs = across(a, b, ra, rb);
        if (!legs) return null;
        // 接起來；穿越點在門的正中間，前後直接走得過去就不必特地走到中間
        const pts = legs[0].P.pts.slice();
        for (let i = 1; i < legs.length; i++) {
          const next = legs[i].P.pts, c = pts[pts.length - 1], prev = pts.length > 1 ? pts[pts.length - 2] : a;
          if (sweepClear(prev.x, prev.z, next[0].x, next[0].z, both(legs[i - 1].r, legs[i].r))) pts.pop();
          pts.push(...next);
        }
        let L = 0, u = a; for (const p of pts) { L += Math.hypot(p.x - u.x, p.z - u.z); u = p; }
        return { pts, len: L };
      }
      return {
        path, stats, idleWalk, rise,
        zoneAt: (x, z) => regionAt(x, z).zone,
        /** 落差接口：b 從 (x0, z0) 移到現在的位置，如果跨過崖邊就擋回去。玩家可以往下跳、不能往上；衛兵兩邊都不過。 */
        oneWay(b, x0, z0, isPlayer) {
          for (const p of drops) {
            const u = p.axis, c = p.cross[u], from = (u === 'x' ? x0 : z0), v = u === 'x' ? b.z : b.x;
            if (Math.abs(v - p.lat) > p.w / 2) continue;
            const was = (from - c) * p.dir >= 0, is = (b[u] - c) * p.dir >= 0;   // true＝在底下那一側
            if (was && !is) b[u] = c; else if (!was && is && !isPlayer) b[u] = from;
          }
        },
        crosses: (a, b) => regionAt(a.x, a.z) !== regionAt(b.x, b.z),
        rects: (a, b) => both(regionAt(a.x, a.z), regionAt(b.x, b.z)),
        /** 這一刻該醒著的衛兵（Set）。busy(q)＝正在起疑、查看、追人：一律醒著，並占掉自己那區的名額。 */
        awake(guards, pl, zone, busy) {
          const out = new Set(), wait = new Map(), used = new Map();
          for (const q of guards) {
            if (q.state === 'down') continue;
            if (busy(q)) { out.add(q); used.set(q.zone, (used.get(q.zone) || 0) + 1); continue; }
            const d = Math.hypot(q.x - pl.x, q.z - pl.z) - (q.active ? AWAKE_KEEP : 0);
            if (q.zone !== zone && d > AWAKE_R) continue;
            if (!wait.has(q.zone)) wait.set(q.zone, []);
            wait.get(q.zone).push({ q, d });
          }
          for (const [z, list] of wait) {
            const left = maxAwake > 0 ? Math.max(0, maxAwake - (used.get(z) || 0)) : list.length;
            if (left < list.length) list.sort((a, b) => a.d - b.d);
            for (const o of list.slice(0, left)) out.add(o.q);
          }
          return out;
        },
        /** 先把某一區的路口圖建好（畫面可以在換區前、載入時叫，免得第一次繞路時頓一下）。 */
        warm: (zone) => { const r = R.find((o) => o.zone === zone); if (r) graphOf(r); }
      };
    };
  }

  return { build, orderOf, AWAKE_R, MAX_AWAKE };
});
