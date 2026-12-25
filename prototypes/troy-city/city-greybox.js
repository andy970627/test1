/*
 * 大城灰模：把 city-master.js 的總圖資料變成「方塊清單」與「高度查詢、擋路查詢」的純函式。
 * 不碰畫面、不碰聲音；瀏覽器掛 window.TroyCityGreybox，Node 用 module.exports。
 * 用法：var city = TroyCityGreybox.build(TroyCityMaster, { size: 'l', fill: 1 });
 *   city.blocks       方塊清單（x0,z0,x1,z1,y,h；wedge＝頂面是斜的；c＝顏色代號；g＝所屬群組）
 *   city.heightAt     某一點的地面高度
 *   city.blocked      某一點（含玩家半徑）是不是被量體擋住
 *   city.canMove      從一點走到很近的另一點行不行（含高差規則與只能往下的 drop 接口）
 * 所有亂數都用固定種子，同樣的參數每次產生同樣的城。
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TroyCityGreybox = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var PLAYER_R = 0.35;   // 玩家半徑（公尺）
  var STEP_MAX = 0.6;    // 一步能跨的最大高差
  var BODY_LO = 0.3;     // 身體佔的高度範圍：腳上 0.3 到 1.7 公尺
  var BODY_HI = 1.7;
  var WALL_T = 0.6;      // 分區邊界牆的厚度
  var COVER_R = 5;       // 主線旁幾公尺內有量體就算「有掩體」

  // 顏色代號。量體四階灰（g1 最暗～g4 最亮），每區地面一個略不同的暗色調。
  var PALETTE = {
    outside: '#0A0E19', ground: '#161C2B', terrace: '#1C2233', alley: '#1A1F2C',
    g1: '#2B3142', g2: '#3C4356', g3: '#4F576B', g4: '#646C80',
    dark: '#12151F', water: '#12283A', fire: '#E0865A',
    d01: '#1E2536', d02: '#252A3B', d03: '#28273A', d04: '#1D2835', d05: '#2B2632', d06: '#222A30',
    d07: '#1F2336', d08: '#161A25', d09: '#2A2835', d10: '#272C3A', d11: '#182936', d12: '#25272D'
  };

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function inRect(r, x, z) { return x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1; }
  function rectsHit(a, b, m) { m = m || 0; return a.x0 < b.x1 + m && a.x1 > b.x0 - m && a.z0 < b.z1 + m && a.z1 > b.z0 - m; }
  function rectDist(r, x, z) {
    var dx = Math.max(r.x0 - x, 0, x - r.x1), dz = Math.max(r.z0 - z, 0, z - r.z1);
    return Math.sqrt(dx * dx + dz * dz);
  }
  // 固定種子亂數（mulberry32）
  function rngFrom(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    var a = h >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // 接口落在分區哪一條邊上；回傳穿越方向（axis）與往外的正負號（dir）。容差 0.01 公尺。
  function edgeOf(r, p) {
    var t = 0.01;
    if (Math.abs(p.x - r.x1) < t && p.z >= r.z0 - t && p.z <= r.z1 + t) return { axis: 'x', dir: 1 };
    if (Math.abs(p.x - r.x0) < t && p.z >= r.z0 - t && p.z <= r.z1 + t) return { axis: 'x', dir: -1 };
    if (Math.abs(p.z - r.z1) < t && p.x >= r.x0 - t && p.x <= r.x1 + t) return { axis: 'z', dir: 1 };
    if (Math.abs(p.z - r.z0) < t && p.x >= r.x0 - t && p.x <= r.x1 + t) return { axis: 'z', dir: -1 };
    return null;
  }

  function build(master, o) {
    o = o || {};
    var size = o.size === 'm' ? 'm' : 'l';
    var fill = clamp(o.fill == null ? master.scale.fillerDensity : +o.fill, 0, 1);
    var seed = o.seed || 'troy';
    var T = master.terrace, W = master.size.w, H = master.size.h;
    var byId = {}, built = {};
    master.districts.forEach(function (d) { byId[d.id] = d; built[d.id] = size === 'l' || d.size === 'm'; });
    var builtList = master.districts.filter(function (d) { return built[d.id]; });
    var walkTops = master.solids.filter(function (s) { return s.walkTop; });

    // ── 地面高度 ──────────────────────────────────────────────
    // 單一分區自己的地面高度（不看接口與城牆）
    function distHeight(d, x, z) {
      if (d.ramp) {
        var r = d.ramp, c = r.axis === 'x' ? x : z, a0 = r.axis === 'x' ? r.x0 : r.z0, a1 = r.axis === 'x' ? r.x1 : r.z1;
        return r.y0 + (r.y1 - r.y0) * clamp((c - a0) / (a1 - a0), 0, 1);
      }
      if (d.stairs && inRect(d.stairs, x, z)) {
        var s = d.stairs, cs = s.axis === 'x' ? x : z, s0 = s.axis === 'x' ? s.x0 : s.z0, s1 = s.axis === 'x' ? s.x1 : s.z1;
        return s.y0 + (s.y1 - s.y0) * clamp((cs - s0) / (s1 - s0), 0, 1);
      }
      if (d.platform && inRect(d.platform, x, z)) return d.platform.y;
      return d.y;
    }
    function districtAllAt(x, z) {
      for (var i = 0; i < master.districts.length; i++) {
        var r = master.districts[i].rect;
        if (x >= r.x0 && x < r.x1 && z >= r.z0 && z < r.z1) return master.districts[i];
      }
      return null;
    }
    function districtAt(x, z) { var d = districtAllAt(x, z); return d && built[d.id] ? d : null; }

    // ── 接口：算出穿越方向、通道範圍、兩端高度 ───────────────────
    var ports = master.ports.map(function (p) {
      var A = byId[p.a], B = byId[p.b], from = A, to = B, e = edgeOf(A.rect, p);
      if (!e) { e = edgeOf(B.rect, p); from = B; to = A; }
      if (!e) e = { axis: 'x', dir: 1 }; // 資料錯：不在任何一邊上（測試會抓）
      var c = e.axis === 'x' ? p.x : p.z, lat = e.axis === 'x' ? p.z : p.x;
      var gap = e.dir > 0 ? to.rect[e.axis + '0'] - c : c - to.rect[e.axis + '1'];
      var len = p.len != null ? p.len : Math.max(0, gap);
      var q = { id: p.id, a: p.a, b: p.b, kind: p.kind, w: p.w, x: p.x, z: p.z, axis: e.axis, dir: e.dir, c: c, lat: lat, len: len,
        c0: Math.min(c, c + e.dir * len), c1: Math.max(c, c + e.dir * len), from: from.id, to: to.id,
        open: !!(built[p.a] && built[p.b]), autoLen: p.len == null && len > 0 };
      var ex = e.axis === 'x' ? c + e.dir * (len + 0.01) : lat, ez = e.axis === 'x' ? lat : c + e.dir * (len + 0.01);
      var sx = e.axis === 'x' ? c - e.dir * 0.01 : lat, sz = e.axis === 'x' ? lat : c - e.dir * 0.01;
      q.ya = p.kind === 'stairs' ? p.y0 : distHeight(from, sx, sz);
      q.yb = p.kind === 'stairs' ? p.y1 : distHeight(to, ex, ez);
      q.rect = e.axis === 'x' ? { x0: q.c0, x1: q.c1, z0: lat - p.w / 2, z1: lat + p.w / 2 } : { x0: lat - p.w / 2, x1: lat + p.w / 2, z0: q.c0, z1: q.c1 };
      // 通道有沒有一段在兩區之外（穿過填充屋舍的巷子、爬上城牆的階梯）
      var mx = (q.rect.x0 + q.rect.x1) / 2, mz = (q.rect.z0 + q.rect.z1) / 2;
      q.inGap = len > 0 && !districtAllAt(mx, mz);
      return q;
    });
    var corridors = ports.filter(function (p) { return p.open && p.len > 0 && p.kind !== 'drop'; });
    function corridorHeight(p, x, z) {
      var c = p.axis === 'x' ? x : z;
      return p.ya + (p.yb - p.ya) * clamp((c - p.c) / (p.dir * p.len), 0, 1);
    }

    function heightAt(x, z) {
      var i, p;
      for (i = 0; i < corridors.length; i++) { p = corridors[i]; if (p.kind === 'stairs' && inRect(p.rect, x, z)) return corridorHeight(p, x, z); }
      for (i = 0; i < walkTops.length; i++) if (inRect(walkTops[i], x, z)) return walkTops[i].y + walkTops[i].h;
      for (i = 0; i < corridors.length; i++) { p = corridors[i]; if (p.kind !== 'stairs' && p.inGap && inRect(p.rect, x, z)) return corridorHeight(p, x, z); }
      var d = districtAllAt(x, z);
      if (d) return distHeight(d, x, z);
      if (inRect(T, x, z)) return T.y;
      return 0;
    }

    // ── 方塊清單 ──────────────────────────────────────────────
    var blocks = [], fires = [];
    function nearestBuilt(x, z) {
      var best = null, bd = 1e9;
      builtList.forEach(function (d) { var k = rectDist(d.rect, x, z); if (k < bd) { bd = k; best = d.id; } });
      return best;
    }
    function minCornerH(b) {
      var e = 0.01;
      return Math.min(heightAt(b.x0 + e, b.z0 + e), heightAt(b.x1 - e, b.z0 + e), heightAt(b.x0 + e, b.z1 - e), heightAt(b.x1 - e, b.z1 - e), heightAt((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2));
    }
    // 加一個方塊（不檢查）。沒給 y 就放在地面上。
    function add(b) {
      if (b.y == null) b.y = minCornerH(b);
      if (b.collide == null) b.collide = true;
      if (b.cover == null) b.cover = b.collide;
      if (!b.c) b.c = 'g2';
      if (!b.g) b.g = 'global';
      blocks.push(b);
      return b;
    }

    // 不能擺東西的地方：接口前後、主線、起點、門閂前
    // 區檔（districts/dNN.js）：有區檔的區不放隨機填充，改放區檔的牆與火；主線在這一區改走區檔的 botRoute。
    var files = (o && o.districts) || {};
    function hasFile(id) { return !!(files[id] && built[id]); }
    var route = (function () {
      var R = master.mainRoute.slice(), out = [], used = {};
      for (var i = 0; i < R.length; i++) {
        var p = R[i], f = p.d && hasFile(p.d) && files[p.d].botRoute;
        if (f && used[p.d]) continue;            // 這一區其餘的總圖點由區檔路線取代
        out.push(p);
        if (f) { used[p.d] = true; f.forEach(function (q) { out.push({ x: q.x, z: q.z, d: p.d, file: true }); }); }
      }
      return out;
    })();
    var overlays = { shadows: [], guardRoutes: [] };
    var clear = [], routePts = [];
    ports.forEach(function (p) {
      if (!p.open) return;
      var hw = p.w / 2 + 0.5, a0 = p.c0 - 5, a1 = p.c1 + 5;
      clear.push(p.axis === 'x' ? { x0: a0, x1: a1, z0: p.lat - hw, z1: p.lat + hw } : { x0: p.lat - hw, x1: p.lat + hw, z0: a0, z1: a1 });
    });
    clear.push({ x0: master.start.x - 1.5, x1: master.start.x + 1.5, z0: master.start.z - 1.5, z1: master.start.z + 1.5 });
    var latch = master.gate.latch;
    clear.push({ x0: latch.x - 2.5, x1: latch.x + 1.4, z0: latch.z - 3, z1: latch.z + 3 });
    clear.push({ x0: 109, x1: 130, z0: 77.5, z1: 82.5 }); // 神殿平台東側到王宮接口的通道
    (function () {
      var R = route;
      for (var i = 0; i + 1 < R.length; i++) {
        var a = R[i], b = R[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(L / 0.5));
        for (var k = 0; k <= n; k++) routePts.push({ x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n, seg: i });
      }
    })();
    function inClear(b) {
      var i;
      for (i = 0; i < clear.length; i++) if (rectsHit(b, clear[i])) return true;
      for (i = 0; i < routePts.length; i++) if (rectDist(b, routePts[i].x, routePts[i].z) < 1.6) return true;
      return false;
    }
    function hitsBlock(b, gap, from) {
      for (var i = from || 0; i < blocks.length; i++) {
        var k = blocks[i];
        if (k.collide && rectsHit(b, k, gap)) return true;
      }
      return false;
    }
    // 檢查後才加：要在分區內、不擋接口與主線；gap 有給就和已有的量體保持這個距離
    function putIn(d, b, gap) {
      var r = d.rect, m = 0.4;
      if (b.x0 < r.x0 + m || b.x1 > r.x1 - m || b.z0 < r.z0 + m || b.z1 > r.z1 - m) return null;
      if (inClear(b)) return null;
      if (gap != null && hitsBlock(b, gap)) return null;
      b.g = d.id;
      return add(b);
    }
    // 放不下就切一半再試（讓屋舍貼著斜的主線巷子，不會整棟消失）
    function putSplit(d, b, depth) {
      if (putIn(d, b)) return;
      if (depth <= 0) return;
      var w = b.x1 - b.x0, l = b.z1 - b.z0;
      if (w >= l && w > 4.4) {
        var mx = (b.x0 + b.x1) / 2;
        putSplit(d, Object.assign({}, b, { x1: mx - 0.01 }), depth - 1); putSplit(d, Object.assign({}, b, { x0: mx + 0.01 }), depth - 1);
      } else if (l > 4.4) {
        var mz = (b.z0 + b.z1) / 2;
        putSplit(d, Object.assign({}, b, { z1: mz - 0.01 }), depth - 1); putSplit(d, Object.assign({}, b, { z0: mz + 0.01 }), depth - 1);
      }
    }
    // 火盆：一根矮柱加一團火。火的亮點由頁面畫。
    function fireAt(d, x, z, stand, gap) {
      stand = stand == null ? 1.0 : stand;
      var b = putIn(d, { x0: x - 0.3, x1: x + 0.3, z0: z - 0.3, z1: z + 0.3, h: stand, c: 'g3', kind: 'brazier', cover: false }, gap == null ? 0.2 : gap);
      if (!b) return false;
      fires.push({ x: x, y: b.y + stand + 0.3, z: z, s: 0.6, g: d.id });
      return true;
    }
    function pick(rng, a, b) { return a + rng() * (b - a); }
    function grey(rng) { var v = rng(); return v < 0.34 ? 'g2' : (v < 0.8 ? 'g3' : 'g1'); }

    // 城外的地、城內的地、衛城台地
    add({ x0: -500, z0: -500, x1: W + 700, z1: H + 500, y: -0.3, h: 0.2, c: 'outside', collide: false, kind: 'ground' });
    add({ x0: 0, z0: 0, x1: W, z1: H, y: -0.1, h: 0.1, c: 'ground', collide: false, kind: 'ground' });
    (function () {
      var xs = [T.x0, T.x1], zs = [T.z0, T.z1];
      master.districts.forEach(function (d) {
        [d.rect.x0, d.rect.x1].forEach(function (v) { if (v > T.x0 && v < T.x1) xs.push(v); });
        [d.rect.z0, d.rect.z1].forEach(function (v) { if (v > T.z0 && v < T.z1) zs.push(v); });
      });
      xs = xs.filter(function (v, i) { return xs.indexOf(v) === i; }).sort(function (a, b) { return a - b; });
      zs = zs.filter(function (v, i) { return zs.indexOf(v) === i; }).sort(function (a, b) { return a - b; });
      for (var i = 0; i + 1 < xs.length; i++) for (var j = 0; j + 1 < zs.length; j++) {
        var d = districtAllAt((xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2);
        if (d && (d.ramp || d.y < T.y)) continue; // 坡道與大街西段不在台地上
        add({ x0: xs[i], x1: xs[i + 1], z0: zs[j], z1: zs[j + 1], y: 0, h: T.y, c: 'terrace', collide: false, kind: 'ground', name: T.name });
      }
    })();

    // 總圖的大量體：城牆、塔、神殿內殿、王宮、木馬
    master.solids.forEach(function (s) {
      var wall = /城牆/.test(s.name), d = districtAllAt((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2);
      var ground = heightAt((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2);
      add({ x0: s.x0, z0: s.z0, x1: s.x1, z1: s.z1, y: s.y, h: s.h, name: s.name, kind: wall ? 'citywall' : 'solid', cover: !wall,
        c: wall ? 'g1' : (/神殿|木馬/.test(s.name) ? 'g4' : (/王宮/.test(s.name) ? 'g3' : 'g2')),
        float: !s.walkTop && s.y > ground + 0.1 && !/神殿|王宮/.test(s.name), g: d && built[d.id] && !wall && !/塔/.test(s.name) ? d.id : 'global' });
    });
    // 城門：門扇、門楣、兩支火把（火把是全城都要看得到的遠地標）
    var G = master.gate;
    add({ x0: G.x0 + 1, x1: G.x0 + 3, z0: G.z0, z1: G.z1, y: 0, h: 6, c: 'dark', kind: 'gate', name: '斯開亞門門扇', cover: false });
    add({ x0: G.x0, x1: G.x1, z0: G.z0, z1: G.z1, y: 6, h: 2, c: 'g1', kind: 'gate', name: '門楣', collide: false, float: true });
    add({ x0: 408, x1: 412, z0: 28, z1: 32, y: 22, h: 1.5, c: 'dark', kind: 'solid', name: '烽火盆（未點）', collide: false });

    // 地標的火
    master.landmarks.forEach(function (m) {
      if (!m.fire) return;
      if (m.id === 'lm-gate') {
        [G.z0 + 0.6, G.z1 - 0.6].forEach(function (z) {
          add({ x0: 405.4, x1: 406, z0: z - 0.3, z1: z + 0.3, y: m.y - 1, h: 0.7, c: 'g3', collide: false, float: true, kind: 'torch' });
          fires.push({ x: 405.6, y: m.y, z: z, s: 1.0, g: 'global', far: true, id: m.id });
        });
      } else if (m.id === 'lm-sea') {
        for (var i = 0; i < 5; i++) fires.push({ x: m.x + (i % 2) * 30, y: m.y + 1, z: m.z - 50 + i * 25, s: 1.2, g: 'global', far: true, id: m.id });
      } else if (m.tier === 'far' || m.id === 'lm-palace') {
        var dd = districtAllAt(m.x, m.z);
        if (m.tier !== 'far' && !(dd && built[dd.id])) return;
        fires.push({ x: m.x, y: m.y + (m.h || 1.5) + 0.5, z: m.z, s: 1.0, g: dd && built[dd.id] ? dd.id : 'global', far: m.tier === 'far', id: m.id });
      }
      // lm-feast、lm-barracks 由各區自己放（一整排火盆、營火）
    });

    // ── 接口的通道：巷子地面、階梯、兩側的夾牆 ───────────────────
    corridors.forEach(function (p) {
      var r = p.rect, rng = rngFrom(seed + p.id), g = built[p.from] ? p.from : p.to, i;
      if (p.kind === 'stairs') {
        var n = Math.max(2, Math.round(Math.abs(p.yb - p.ya) / 0.5)), base = Math.min(p.ya, p.yb);
        for (i = 0; i < n; i++) {
          var u0 = p.c0 + (p.c1 - p.c0) * i / n, u1 = p.c0 + (p.c1 - p.c0) * (i + 1) / n, um = (u0 + u1) / 2;
          var top = p.axis === 'x' ? heightAt(um, p.lat) : heightAt(p.lat, um);
          if (top - base < 0.02) continue;
          add(p.axis === 'x' ? { x0: u0, x1: u1, z0: r.z0, z1: r.z1, y: base, h: top - base, c: 'g3', collide: false, kind: 'step', g: g }
            : { x0: r.x0, x1: r.x1, z0: u0, z1: u1, y: base, h: top - base, c: 'g3', collide: false, kind: 'step', g: g });
        }
      } else if (p.inGap) {
        if (Math.abs(p.ya - p.yb) > 0.01) {
          var lo = p.dir > 0 ? p.ya : p.yb, hi = p.dir > 0 ? p.yb : p.ya; // lo＝座標小的那端的高度
          add({ x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1, y: Math.min(p.ya, p.yb) - 0.05, h: 0.05, wedge: { axis: p.axis, ya: lo, yb: hi }, c: 'alley', collide: false, kind: 'ground', g: g });
        } else add({ x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1, y: p.ya, h: 0.04, c: 'alley', collide: false, kind: 'ground', g: g });
      }
      if (!p.inGap) return;
      // 夾在通道兩側的量體：巷子兩邊是屋舍，階梯兩邊是扶壁。讓人不會從通道走進填充區。
      var depth = p.kind === 'stairs' ? 4 : 6, parts = p.kind === 'stairs' ? 1 : 2;
      [-1, 1].forEach(function (side) {
        for (i = 0; i < parts; i++) {
          var a0 = p.c0 + 0.31 + (p.c1 - p.c0 - 0.62) * i / parts, a1 = p.c0 + 0.31 + (p.c1 - p.c0 - 0.62) * (i + 1) / parts;
          var l0 = side < 0 ? p.lat - p.w / 2 - depth : p.lat + p.w / 2, l1 = l0 + depth;
          var b = p.axis === 'x' ? { x0: a0, x1: a1, z0: l0, z1: l1 } : { x0: l0, x1: l1, z0: a0, z1: a1 };
          b.kind = p.kind === 'stairs' ? 'buttress' : 'house'; b.c = p.kind === 'stairs' ? 'g1' : grey(rng); b.g = g;
          b.y = minCornerH({ x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1 });
          b.h = p.kind === 'stairs' ? Math.max(p.ya, p.yb) - b.y : pick(rng, 4, 7) + (Math.max(p.ya, p.yb) - b.y);
          add(b);
        }
      });
    });

    // ── 各區內部的填充量體 ─────────────────────────────────────
    // 區檔的東西直接放，不套主線與接口的清空範圍（由各區的驗收檢查把關）。
    // 方塊底部落到範圍內最低的地面，頂面＝範圍內最高的地面加 h，斜坡上才不會懸空。
    function cornerHs(b) {
      var e = 0.01;
      return [heightAt(b.x0 + e, b.z0 + e), heightAt(b.x1 - e, b.z0 + e), heightAt(b.x0 + e, b.z1 - e), heightAt(b.x1 - e, b.z1 - e), heightAt((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2)];
    }
    function addDistrictFile(d, f) {
      (f.walls || []).forEach(function (w) {
        var hs = cornerHs(w), lo = Math.min.apply(null, hs), hi = Math.max.apply(null, hs), h = w.h != null ? w.h : (w.low ? 1.1 : 3);
        var c = w.low ? 'g4' : (w.kit === 'terrace' || w.kit === 'house' ? 'g1' : 'g2');
        add({ x0: w.x0, x1: w.x1, z0: w.z0, z1: w.z1, y: lo, h: hi + h - lo, c: c, g: d.id, kind: w.low ? 'cover' : (w.kit || 'wall'), name: w.name, low: !!w.low, fromFile: true });
      });
      (f.fires || []).forEach(function (q) {
        var gy = heightAt(q.x, q.z), stand = q.torch ? 2.2 : 1.0;
        add({ x0: q.x - 0.2, x1: q.x + 0.2, z0: q.z - 0.2, z1: q.z + 0.2, y: gy, h: stand, c: 'g3', g: d.id, kind: 'brazier', collide: false, cover: false, fromFile: true });
        fires.push({ x: q.x, y: gy + stand + 0.3, z: q.z, s: q.torch ? 0.45 : 0.6, g: d.id });
      });
      (f.shadows || []).forEach(function (q) { overlays.shadows.push({ x0: q.x0, z0: q.z0, x1: q.x1, z1: q.z1, name: q.name, g: d.id }); });
      (f.guards || []).forEach(function (q) { overlays.guardRoutes.push({ id: q.id, route: q.route, g: d.id }); });
    }
    // 木馬的頸和頭：只是看的、不擋路；不管有沒有區檔都畫（區檔只寫四條腿，身體由總圖產生）
    function horseHead(d) {
      var hs = master.solids.filter(function (s) { return s.name === '木馬'; })[0];
      if (!hs) return;
      var mz = (hs.z0 + hs.z1) / 2;
      add({ x0: hs.x1 - 2, x1: hs.x1 + 0.6, z0: mz - 1.3, z1: mz + 1.3, y: hs.y + hs.h, h: 3, c: 'g4', g: d.id, collide: false, name: '木馬的頸' });
      add({ x0: hs.x1 - 0.6, x1: hs.x1 + 3, z0: mz - 1, z1: mz + 1, y: hs.y + hs.h + 2, h: 2, c: 'g4', g: d.id, collide: false, float: true, name: '木馬的頭' });
    }
    var FILL = {
      // 木馬廣場：木馬架高 2.5 公尺可從下面走過；西、南兩側屋舍，東邊留空看得到城門
      d01: function (d, rng) {
        var hs = master.solids.filter(function (s) { return s.name === '木馬'; })[0];
        if (hs) {
          [[hs.x0, hs.z0], [hs.x1 - 1.2, hs.z0], [hs.x0, hs.z1 - 1.2], [hs.x1 - 1.2, hs.z1 - 1.2]].forEach(function (q) {
            add({ x0: q[0], x1: q[0] + 1.2, z0: q[1], z1: q[1] + 1.2, y: d.y, h: hs.y - d.y, c: 'g4', g: d.id, kind: 'solid', name: '木馬的腿' });
          });
        }
        var z, x, l;
        for (z = 122; z < 176;) { l = pick(rng, 7, 10); putIn(d, { x0: 40.6, x1: pick(rng, 46, 49), z0: z, z1: Math.min(z + l, 179), h: pick(rng, 4, 6), c: grey(rng), kind: 'house' }); z += l + 1.5; }
        for (x = 52; x < 100;) { l = pick(rng, 7, 11); putIn(d, { x0: x, x1: Math.min(x + l, 104), z0: pick(rng, 172, 174), z1: 179.4, h: pick(rng, 4, 5.5), c: grey(rng), kind: 'house' }); x += l + 1.5; }
        for (var i = 0; i < 16; i++) { var s = pick(rng, 1, 1.8); x = pick(rng, 52, 106); z = pick(rng, 124, 168); putIn(d, { x0: x, x1: x + s, z0: z, z1: z + s, h: pick(rng, 0.9, 1.3), c: 'g3', kind: 'cover' }, 2.5); }
        fireAt(d, 66, 160); fireAt(d, 84, 142);
      },
      // 神殿：16 階階梯、平台、6 根柱（高 10.4、間距 4.6）、內殿；階梯上堆戰利品當掩體
      d02: function (d, rng) {
        var P = d.platform, S = d.stairs, i, x, z, l;
        add({ x0: P.x0, x1: P.x1, z0: P.z0, z1: P.z1, y: d.y, h: P.y - d.y, c: 'g3', g: d.id, collide: false, kind: 'ground', name: '神殿平台' });
        for (i = 0; i < S.steps; i++) {
          var z0 = S.z0 + (S.z1 - S.z0) * i / S.steps, z1 = S.z0 + (S.z1 - S.z0) * (i + 1) / S.steps, top = distHeight(d, (S.x0 + S.x1) / 2, (z0 + z1) / 2);
          add({ x0: S.x0, x1: S.x1, z0: z0, z1: z1, y: d.y, h: top - d.y, c: i % 2 ? 'g3' : 'g4', g: d.id, collide: false, kind: 'step' });
        }
        var cx = (S.x0 + S.x1) / 2, x0c = cx - (P.columns - 1) / 2 * P.columnPitch;
        for (i = 0; i < P.columns; i++) add({ x0: x0c + i * P.columnPitch - 0.6, x1: x0c + i * P.columnPitch + 0.6, z0: P.z1 - 3.6, z1: P.z1 - 2.4, y: P.y, h: P.columnHeight, c: 'g4', g: d.id, kind: 'column' });
        add({ x0: x0c - 1.4, x1: x0c + (P.columns - 1) * P.columnPitch + 1.4, z0: P.z1 - 10, z1: P.z1 - 2, y: P.y + P.columnHeight, h: 1.4, c: 'g3', g: d.id, collide: false, float: true, name: '柱頂橫樑' });
        for (i = 0; i < 40; i++) { // 戰利品
          var s = pick(rng, 0.9, 1.5); x = pick(rng, S.x0 + 0.5, S.x1 - 2); z = pick(rng, S.z0 + 0.5, S.z1 + 4);
          putIn(d, { x0: x, x1: x + s, z0: z, z1: z + s, y: distHeight(d, x + s / 2, z + s) - 0.02, h: pick(rng, 0.9, 1.3), c: 'g2', kind: 'cover' }, 1.8);
        }
        for (z = 42; z < 114;) { l = pick(rng, 7, 10); putIn(d, { x0: 40.6, x1: pick(rng, 46, 49), z0: z, z1: z + l, h: pick(rng, 4, 6), c: grey(rng), kind: 'house' }); z += l + 2; }
        for (z = 42; z < 114;) { l = pick(rng, 7, 10); putIn(d, { x0: 114, x1: 120, z0: z, z1: z + l, h: pick(rng, 4, 6), c: grey(rng), kind: 'house' }); putIn(d, { x0: 123, x1: 129.5, z0: z, z1: z + l, h: pick(rng, 4, 6.5), c: grey(rng), kind: 'house' }); z += l + 3; }
        for (x = 58; x <= 106; x += 8) { putIn(d, { x0: x - 0.5, x1: x + 0.5, z0: 104, z1: 105, h: 1.4, c: 'g3', kind: 'cover' }, 0.5); putIn(d, { x0: x + 3.5, x1: x + 4.5, z0: 112, z1: 113, h: 1.4, c: 'g3', kind: 'cover' }, 0.5); }
        fireAt(d, 59.5, 98.5); fireAt(d, 104.5, 98.5);
      },
      // 王宮前庭：兩排高柱夾出一條東西向的柱廊
      d03: function (d, rng) {
        var x, z, l, i;
        for (x = 138; x <= 194; x += 7) [75, 85].forEach(function (zz) { putIn(d, { x0: x - 0.7, x1: x + 0.7, z0: zz - 0.7, z1: zz + 0.7, h: 9, c: 'g4', kind: 'column' }); });
        for (x = 133; x < 192;) { l = pick(rng, 8, 12); putIn(d, { x0: x, x1: Math.min(x + l, 199), z0: pick(rng, 95, 98), z1: 109.4, h: pick(rng, 4, 6), c: grey(rng), kind: 'house' }); x += l + 3; }
        for (z = 33; z < 62;) { l = pick(rng, 7, 10); putIn(d, { x0: 131, x1: 140.5, z0: z, z1: z + l, h: pick(rng, 4, 6), c: grey(rng), kind: 'house' }); z += l + 2.5; }
        for (i = 0; i < 14; i++) { var s = pick(rng, 1, 1.6); x = pick(rng, 134, 196); z = pick(rng, 71, 92); putIn(d, { x0: x, x1: x + s, z0: z, z1: z + s, h: pick(rng, 0.9, 1.3), c: 'g2', kind: 'cover' }, 2.5); }
        fireAt(d, 136, 72.5); fireAt(d, 136, 87.5); fireAt(d, 196, 72.5); fireAt(d, 196, 87.5); fireAt(d, 166, 72.5);
      },
      // 衛城坡道：斜坡本身，加上交錯的矮牆代表之字（主線是直線，所以矮牆不橫過中線）
      d04: function (d, rng) {
        var R = d.ramp;
        add({ x0: d.rect.x0, x1: d.rect.x1, z0: d.rect.z0, z1: d.rect.z1, y: 0, h: 0, wedge: { axis: R.axis, ya: R.y0, yb: R.y1 }, c: 'd04', g: d.id, collide: false, kind: 'ground', name: '坡道' });
        [[124, 123, 146.5], [139, 153.5, 177], [154, 123, 146.5]].forEach(function (q) {
          putIn(d, { x0: q[0], x1: q[0] + 0.8, z0: q[1], z1: q[2], h: 1.4, c: 'g3', kind: 'cover' });
        });
        for (var i = 0; i < 12; i++) { var s = pick(rng, 1, 1.6), x = pick(rng, 113, 166), z = pick(rng, 123, 176); putIn(d, { x0: x, x1: x + s, z0: z, z1: z + s, h: pick(rng, 1, 1.4), c: 'g2', kind: 'cover' }, 2.5); }
        fireAt(d, 113.5, 143.5);
      },
      // 慶宴大街：兩側屋舍、中間兩列長桌、一整排火盆
      d05: function (d, rng) {
        var x, w, i;
        for (x = 178, i = 0; x < 326; x += 20, i++) fireAt(d, x, i % 2 ? 159.5 : 140.5);
        for (x = 171; x < 329;) { w = pick(rng, 8, 13); putSplit(d, { x0: x, x1: Math.min(x + w, 329.5), z0: 130.5, z1: pick(rng, 136, 138), h: pick(rng, 4, 7), c: grey(rng), kind: 'house' }, 1); x += w + (rng() < 0.3 ? 1.5 : 0.05); }
        for (x = 171; x < 329;) { w = pick(rng, 8, 13); putSplit(d, { x0: x, x1: Math.min(x + w, 329.5), z0: pick(rng, 162, 164), z1: 169.5, h: pick(rng, 4, 7), c: grey(rng), kind: 'house' }, 1); x += w + (rng() < 0.3 ? 1.5 : 0.05); }
        for (x = 180, i = 0; x < 322; x += 12, i++) putIn(d, { x0: x, x1: x + 6, z0: i % 2 ? 154.4 : 144.4, z1: i % 2 ? 155.6 : 145.6, h: 0.9, c: 'g3', kind: 'cover', name: '長桌' });
        for (i = 0; i < 14; i++) { x = pick(rng, 174, 322); var z = pick(rng, 139, 158); putIn(d, { x0: x, x1: x + 3.2, z0: z, z1: z + 2.2, h: 1.4, c: 'g2', kind: 'cover', name: '翻倒的車' }, 1.6); }
      },
      // 市集廣場：格子狀的矮攤棚（高 1 公尺），中央旗杆
      d06: function (d, rng) {
        var r = d.rect, cx = 245, cz = 210, gx, gz;
        add({ x0: cx - 0.2, x1: cx + 0.2, z0: cz - 0.2, z1: cz + 0.2, y: d.y, h: 9, c: 'g4', g: d.id, kind: 'solid', cover: false, name: '旗杆' });
        add({ x0: cx - 0.9, x1: cx + 0.9, z0: cz - 0.9, z1: cz + 0.9, y: d.y, h: 0.5, c: 'g3', g: d.id, kind: 'cover' });
        fireAt(d, 222, 189.7); fireAt(d, 268, 189.7); fireAt(d, 222, 232.9); fireAt(d, 268, 232.9);
        for (gx = r.x0 + 4; gx + 3 <= r.x1 - 3; gx += 6) for (gz = r.z0 + 4; gz + 2.4 <= r.z1 - 3; gz += 5.4) {
          var keep = rng() >= 0.1;
          if (!keep || Math.hypot(gx + 1.5 - cx, gz + 1.2 - cz) < 4.5) continue;
          putIn(d, { x0: gx, x1: gx + 3, z0: gz, z1: gz + 2.4, h: 1.0, c: rng() < 0.5 ? 'g3' : 'g2', kind: 'cover', name: '攤棚' }, 0.5);
        }
      },
      // 窄巷坊：密集屋塊，巷子 3～4 公尺；每排錯開讓巷子彎，主線沿斜向切過去
      d07: function (d, rng) {
        var r = d.rect, z = r.z0 + 2.5, x, w, dep, i;
        while (z + 6 <= r.z1 - 2.4) {
          dep = Math.min(pick(rng, 7, 8.5), r.z1 - 2.4 - z);
          for (x = r.x0 + 2.5 + rng() * 3; x + 5 <= r.x1 - 2.5;) {
            w = Math.min(pick(rng, 6, 11), r.x1 - 2.5 - x);
            putSplit(d, { x0: x, x1: x + w, z0: z, z1: z + dep, h: pick(rng, 4, 7), c: grey(rng), kind: 'house' }, 3);
            x += w + pick(rng, 3, 4);
          }
          z += dep + pick(rng, 3.2, 4);
        }
        for (i = 0, w = 0; i < 30 && w < 4; i++) if (fireAt(d, pick(rng, 296, 394), pick(rng, 44, 106), 1.0, 0.3)) w++;
      },
      // 沒有火的後街：稀疏的破屋與瓦礫，陶匠的窯
      d08: function (d, rng) {
        var i, x, z, w, l;
        putIn(d, { x0: 343, x1: 347, z0: 223, z1: 227, h: 3, c: 'g3', kind: 'solid', name: '陶匠的窯' });
        add({ x0: 344.2, x1: 345.8, z0: 224.2, z1: 225.8, y: d.y + 3, h: 2, c: 'g2', g: d.id, collide: false, name: '窯的煙囪' });
        for (i = 0; i < 40; i++) { w = pick(rng, 5, 9); l = pick(rng, 5, 9); x = pick(rng, 292, 390); z = pick(rng, 192, 251); putIn(d, { x0: x, x1: x + w, z0: z, z1: z + l, h: pick(rng, 2, 4.5), c: rng() < 0.6 ? 'g1' : 'g2', kind: 'house', name: '破屋' }, 5); }
        for (i = 0; i < 70; i++) { w = pick(rng, 0.9, 2.2); x = pick(rng, 292, 397); z = pick(rng, 192, 257); putIn(d, { x0: x, x1: x + w, z0: z, z1: z + pick(rng, 0.9, 2.2), h: pick(rng, 0.9, 1.3), c: 'g2', kind: 'cover', name: '瓦礫' }, 2.2); }
      },
      // 斯開亞門廣場：西邊亮的哨卡、南北兩側屋舍、門閂
      d09: function (d, rng) {
        var x, w, i;
        add({ x0: latch.x + 1.6, x1: latch.x + 2.4, z0: latch.z - 0.6, z1: latch.z + 0.6, y: d.y, h: 1.4, c: 'g4', g: d.id, kind: 'latch', name: '門閂' });
        putIn(d, { x0: 332, x1: 337, z0: 140.5, z1: 145, h: 3.5, c: 'g3', kind: 'house', name: '哨卡' });
        putIn(d, { x0: 332, x1: 337, z0: 155, z1: 159.5, h: 3.5, c: 'g3', kind: 'house', name: '哨卡' });
        fireAt(d, 338.5, 144.5); fireAt(d, 338.5, 155.5); fireAt(d, 346, 139); fireAt(d, 346, 161);
        putIn(d, { x0: 344, x1: 345, z0: 145.5, z1: 149.5, h: 1.1, c: 'g2', kind: 'cover', name: '拒馬' });
        putIn(d, { x0: 351, x1: 352, z0: 150.5, z1: 154.5, h: 1.1, c: 'g2', kind: 'cover', name: '拒馬' });
        for (x = 333; x < 398;) { w = pick(rng, 8, 12); putSplit(d, { x0: x, x1: Math.min(x + w, 399), z0: 110.5, z1: pick(rng, 116, 117.4), h: pick(rng, 4, 6), c: grey(rng), kind: 'house' }, 1); x += w + 2; }
        for (x = 333; x < 398;) { w = pick(rng, 8, 12); putSplit(d, { x0: x, x1: Math.min(x + w, 405), z0: pick(rng, 182.6, 184), z1: 189.5, h: pick(rng, 4, 6), c: grey(rng), kind: 'house' }, 1); x += w + 2; }
        for (i = 0; i < 40; i++) { w = pick(rng, 1.2, 2.6); x = pick(rng, 340, 404); var z = pick(rng, 120, 180); putIn(d, { x0: x, x1: x + w, z0: z, z1: z + pick(rng, 1.2, 2.6), h: pick(rng, 1, 1.4), c: 'g2', kind: 'cover' }, 4); }
      },
      // 城牆走道：只有城垛。走道兩側的矮牆由邊界牆產生，這裡加垛子。
      d10: function (d) {
        var r = d.rect, towers = master.solids.filter(function (s) { return /塔/.test(s.name); });
        for (var z = r.z0 + 0.6; z + 1.2 <= r.z1; z += 2.4) [r.x0, r.x1].forEach(function (x) {
          var b = { x0: x - WALL_T / 2, x1: x + WALL_T / 2, z0: z, z1: z + 1.2, y: d.y + 1, h: 0.8, c: 'g2', g: d.id, collide: false, kind: 'merlon' }, i;
          for (i = 0; i < towers.length; i++) if (rectsHit(b, towers[i], 0.2)) return;
          if (rectsHit(b, { x0: G.x0 - 1, x1: G.x1 + 1, z0: G.z0, z1: G.z1 })) return;
          for (i = 0; i < corridors.length; i++) if (rectsHit(b, corridors[i].rect, 0.3)) return;
          add(b);
        });
      },
      // 水井與蓄水池：圓池用一條條低方塊近似，井邊有轆轤架
      d11: function (d, rng) {
        var cx = 226, cz = 93, R = 13, dz, i, x, z, w, l;
        for (dz = -R; dz < R; dz += 2) {
          var half = Math.sqrt(Math.max(0, R * R - (dz + 1) * (dz + 1)));
          if (half < 1) continue;
          add({ x0: cx - half, x1: cx + half, z0: cz + dz, z1: cz + dz + 2, y: d.y, h: 0.45, c: 'water', g: d.id, kind: 'water', cover: false, name: '蓄水池' });
        }
        for (i = 0; i < 12; i++) { var a = i / 12 * Math.PI * 2; x = cx + Math.cos(a) * (R + 1.3); z = cz + Math.sin(a) * (R + 1.3); putIn(d, { x0: x - 0.4, x1: x + 0.4, z0: z - 0.4, z1: z + 0.4, h: 1.0, c: 'g3', kind: 'cover', name: '池邊石樁' }, 0.2); }
        var wx = 245, wz = 90; // 水井（地標 lm-well）
        [[wx - 1.6, wz - 1.6, wx + 1.6, wz - 1.1], [wx - 1.6, wz + 1.1, wx + 1.6, wz + 1.6], [wx - 1.6, wz - 1.1, wx - 1.1, wz + 1.1], [wx + 1.1, wz - 1.1, wx + 1.6, wz + 1.1]].forEach(function (q) {
          add({ x0: q[0], z0: q[1], x1: q[2], z1: q[3], y: d.y, h: 0.9, c: 'g3', g: d.id, kind: 'cover', name: '水井' });
        });
        add({ x0: wx - 1.1, x1: wx + 1.1, z0: wz - 1.1, z1: wz + 1.1, y: d.y, h: 0.3, c: 'water', g: d.id, kind: 'water', cover: false });
        add({ x0: wx - 2, x1: wx - 1.7, z0: wz - 0.15, z1: wz + 0.15, y: d.y, h: 5, c: 'g4', g: d.id, cover: false, name: '轆轤架' });
        add({ x0: wx + 1.7, x1: wx + 2, z0: wz - 0.15, z1: wz + 0.15, y: d.y, h: 5, c: 'g4', g: d.id, cover: false, name: '轆轤架' });
        add({ x0: wx - 2, x1: wx + 2, z0: wz - 0.15, z1: wz + 0.15, y: d.y + 4.7, h: 0.3, c: 'g4', g: d.id, collide: false, float: true, name: '轆轤橫桿' });
        for (x = 203; x < 286;) { w = pick(rng, 8, 12); putIn(d, { x0: x, x1: Math.min(x + w, 289), z0: 50.5, z1: pick(rng, 56, 58), h: pick(rng, 4, 6), c: grey(rng), kind: 'house' }); x += w + 2.5; }
        for (z = 61; z < 122;) { l = pick(rng, 7, 10); putIn(d, { x0: pick(rng, 280, 282), x1: 289.5, z0: z, z1: z + l, h: pick(rng, 4, 6), c: grey(rng), kind: 'house' }); z += l + 2.5; }
        for (i = 0; i < 40; i++) { x = pick(rng, 204, 274); z = pick(rng, 60, 126); var hor = rng() < 0.5; putIn(d, { x0: x, x1: x + (hor ? 4 : 1.2), z0: z, z1: z + (hor ? 1.2 : 4), h: 0.9, c: 'g2', kind: 'cover', name: '石水槽' }, 3); }
        fireAt(d, 249.5, 93.5);
      },
      // 兵營與南門：成排營帳、馬廄、營火、南門
      d12: function (d, rng) {
        var x, z, i;
        fireAt(d, 130, 240, 0.4);
        [[158, 196.5, 194, 202], [158, 236, 194, 242], [158, 250, 194, 256]].forEach(function (q) { putIn(d, { x0: q[0], z0: q[1], x1: q[2], z1: q[3], h: 3.5, c: 'g3', kind: 'house', name: '馬廄' }); });
        putIn(d, { x0: 70, x1: 84, z0: 272, z1: 284, h: 4.5, c: 'g3', kind: 'house', name: '營官的屋子' });
        add({ x0: 124, x1: 136, z0: 288.6, z1: 289.7, y: d.y, h: 5, c: 'dark', g: d.id, kind: 'gate', name: '南門', cover: false });
        fireAt(d, 122.5, 288.4, 1.6); fireAt(d, 137.5, 288.4, 1.6);
        for (x = 66; x + 4 <= 152; x += 7) for (z = 197; z + 5 <= 268; z += 9) {
          if (Math.hypot(x + 2 - 130, z + 2.5 - 240) < 8) continue;
          putIn(d, { x0: x, x1: x + 4, z0: z, z1: z + 5, h: 2.2, c: rng() < 0.5 ? 'g2' : 'g3', kind: 'cover', name: '營帳' }, 0.5);
        }
        for (i = 0; i < 30; i++) { var s = pick(rng, 1, 2); x = pick(rng, 90, 196); z = pick(rng, 206, 286); putIn(d, { x0: x, x1: x + s, z0: z, z1: z + s, h: pick(rng, 0.9, 1.3), c: 'g2', kind: 'cover', name: '兵器架' }, 2.5); }
      }
    };
    builtList.forEach(function (d) {
      // 每區一塊薄薄的地面色塊，方便分辨走到哪一區（坡道的色塊就是坡面本身）
      if (!d.ramp) add({ x0: d.rect.x0, x1: d.rect.x1, z0: d.rect.z0, z1: d.rect.z1, y: d.y, h: 0.03, c: d.id, g: d.id, collide: false, kind: 'ground' });
      if (d.id === 'd01') horseHead(d);
      if (hasFile(d.id)) addDistrictFile(d, files[d.id]);
      else if (FILL[d.id]) FILL[d.id](d, rngFrom(seed + d.id));
    });

    // ── 分區邊界牆：同一條線上的邊先合併，再扣掉接口的開口 ──────────
    var wallBlocks = [];
    (function () {
      var lines = {};
      function seg(axis, c, s0, s1) { var k = axis + c; (lines[k] = lines[k] || { axis: axis, c: c, iv: [] }).iv.push([s0, s1]); }
      builtList.forEach(function (d) {
        var r = d.rect;
        seg('x', r.x0, r.z0, r.z1); seg('x', r.x1, r.z0, r.z1); seg('z', r.z0, r.x0, r.x1); seg('z', r.z1, r.x0, r.x1);
      });
      // 沿線的切點：所有分區、台地、通道的邊，牆高在兩個切點之間才會是固定或等斜率
      var cuts = { x: [], z: [] };
      master.districts.forEach(function (d) { cuts.z.push(d.rect.z0, d.rect.z1); cuts.x.push(d.rect.x0, d.rect.x1); });
      cuts.x.push(T.x0, T.x1); cuts.z.push(T.z0, T.z1);
      ports.forEach(function (p) { cuts.x.push(p.rect.x0, p.rect.x1); cuts.z.push(p.rect.z0, p.rect.z1); });
      master.solids.forEach(function (s) { cuts.x.push(s.x0, s.x1); cuts.z.push(s.z0, s.z1); });
      Object.keys(lines).forEach(function (k) {
        var L = lines[k], iv = L.iv.sort(function (a, b) { return a[0] - b[0]; }), merged = [], i;
        iv.forEach(function (s) { var m = merged[merged.length - 1]; if (m && s[0] <= m[1] + 1e-6) m[1] = Math.max(m[1], s[1]); else merged.push([s[0], s[1]]); });
        var holes = [];
        ports.forEach(function (p) {
          if (!p.open || p.axis !== L.axis) return;
          if (L.c >= p.c0 - 0.01 && L.c <= p.c1 + 0.01) holes.push([p.lat - p.w / 2, p.lat + p.w / 2]);
        });
        if (L.axis === 'x' && Math.abs(L.c - G.x0) < 0.01) holes.push([G.z0, G.z1]); // 城門本身由門扇擋
        holes.forEach(function (h) {
          var out = [];
          merged.forEach(function (m) {
            if (h[1] <= m[0] || h[0] >= m[1]) { out.push(m); return; }
            if (h[0] > m[0]) out.push([m[0], h[0]]);
            if (h[1] < m[1]) out.push([h[1], m[1]]);
          });
          merged = out;
        });
        var along = L.axis === 'x' ? 'z' : 'x';
        merged.forEach(function (m) {
          var cs = [m[0], m[1]];
          cuts[along].forEach(function (v) { if (v > m[0] + 0.01 && v < m[1] - 0.01) cs.push(v); });
          cs.sort(function (a, b) { return a - b; });
          for (i = 0; i + 1 < cs.length; i++) {
            if (cs[i + 1] - cs[i] < 0.02) continue;
            wallPiece(L, cs[i], cs[i + 1]);
          }
        });
      });
      function sample(L, s, side) { return L.axis === 'x' ? heightAt(L.c + side * 0.5, s) : heightAt(s, L.c + side * 0.5); }
      function wallPiece(L, s0, s1) {
        var e = 0.03, hs = [sample(L, s0 + e, -1), sample(L, s1 - e, -1), sample(L, s0 + e, 1), sample(L, s1 - e, 1)];
        var slope = Math.abs(hs[0] - hs[1]) > 0.3 || Math.abs(hs[2] - hs[3]) > 0.3;
        if (slope && s1 - s0 > 5.5) { var n = Math.ceil((s1 - s0) / 5); for (var k = 0; k < n; k++) wallPiece(L, s0 + (s1 - s0) * k / n, s0 + (s1 - s0) * (k + 1) / n); return; }
        var mid = (s0 + s1) / 2, lo = Math.min.apply(null, hs), hi = Math.max.apply(null, hs);
        var da = L.axis === 'x' ? districtAt(L.c - 0.5, mid) : districtAt(mid, L.c - 0.5), db = L.axis === 'x' ? districtAt(L.c + 0.5, mid) : districtAt(mid, L.c + 0.5);
        // 高處的觀景邊（木馬廣場、坡道）與城牆走道只做 1 公尺矮牆，才看得出去；其餘 3 公尺
        var low = [da, db].some(function (d) { return d && (d.id === 'd01' || d.id === 'd04' || d.id === 'd10'); });
        var b = L.axis === 'x' ? { x0: L.c - WALL_T / 2, x1: L.c + WALL_T / 2, z0: s0, z1: s1 } : { x0: s0, x1: s1, z0: L.c - WALL_T / 2, z1: L.c + WALL_T / 2 };
        b.y = lo; b.h = hi - lo + (low ? 1.0 : 3.0); b.c = 'g1'; b.kind = 'wall'; b.cover = false;
        b.g = (da || db || {}).id || 'global';
        wallBlocks.push(add(b));
      }
    })();

    // ── 分區以外、城牆以內的空地：填充屋舍（高 4～7 公尺）──────────
    (function () {
      var rng = rngFrom(seed + 'filler'), pitch = 11, gx, gz;
      for (gx = 11; gx + pitch <= W - 10; gx += pitch) for (gz = 11; gz + pitch <= H - 10; gz += pitch) {
        var w = pick(rng, 6, 9.5), l = pick(rng, 6, 9.5), ox = rng() * (pitch - 1 - w), oz = rng() * (pitch - 1 - l), h = pick(rng, 4, 7), keep = rng() < fill, c = grey(rng);
        if (!keep) continue;
        var b = { x0: gx + ox, x1: gx + ox + w, z0: gz + oz, z1: gz + oz + l }, bad = false, i;
        for (i = 0; i < master.districts.length && !bad; i++) if (rectsHit(b, master.districts[i].rect, 0.6)) bad = true;
        for (i = 0; i < ports.length && !bad; i++) if (ports[i].len > 0 && rectsHit(b, ports[i].rect, 0.5)) bad = true;
        if (bad || hitsBlock(b, 0.3)) continue;
        var e = 0.01, h0 = heightAt(b.x0 + e, b.z0 + e);
        if (heightAt(b.x1 - e, b.z0 + e) !== h0 || heightAt(b.x0 + e, b.z1 - e) !== h0 || heightAt(b.x1 - e, b.z1 - e) !== h0) continue;
        b.y = h0; b.h = h; b.c = c; b.kind = 'filler'; b.g = nearestBuilt((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
        add(b);
      }
    })();

    // ── 主線旁補掩體：連續 10 公尺旁邊沒有量體就補一個矮塊 ──────────
    function coverNear(x, z) {
      var gy = heightAt(x, z);
      for (var i = 0; i < blocks.length; i++) {
        var b = blocks[i];
        if (!b.cover || b.y > gy + BODY_HI || b.y + b.h < gy + 0.8) continue;
        if (rectDist(b, x, z) <= COVER_R) return true;
      }
      return false;
    }
    (function () {
      var since = 0, side = 1, R = route;
      for (var i = 1; i < routePts.length; i++) {
        var p = routePts[i], q = routePts[i - 1];
        since += Math.hypot(p.x - q.x, p.z - q.z);
        var d = districtAt(p.x, p.z);
        if (coverNear(p.x, p.z)) { since = 0; continue; }
        if (since < 10 || !d || d.id === 'd10' || hasFile(d.id)) continue;   // 有區檔的區不自動補掩體，由區檔自己負責
        var a = R[p.seg], b = R[p.seg + 1], L = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / L, nz = (b.x - a.x) / L;
        for (var t = 0; t < 2; t++) {
          var cx = p.x + nx * 2.6 * side, cz = p.z + nz * 2.6 * side; side = -side;
          if (districtAt(cx, cz) !== d) continue;
          if (putIn(d, { x0: cx - 0.6, x1: cx + 0.6, z0: cz - 0.6, z1: cz + 0.6, h: 1.1, c: 'g3', kind: 'cover', name: '主線補的掩體' }, 0.5)) { since = 0; break; }
        }
      }
    })();

    // ── 擋路查詢：用 8 公尺格子把會擋路的方塊分桶 ─────────────────
    var CELL = 8, GW = Math.ceil(W / CELL) + 1, hash = {};
    var colliders = blocks.filter(function (b) { return b.collide; });
    colliders.forEach(function (b, idx) {
      for (var ix = Math.floor((b.x0 - 1) / CELL); ix <= Math.floor((b.x1 + 1) / CELL); ix++)
        for (var iz = Math.floor((b.z0 - 1) / CELL); iz <= Math.floor((b.z1 + 1) / CELL); iz++) {
          var k = ix + iz * GW; (hash[k] = hash[k] || []).push(idx);
        }
    });
    function blocked(x, z, r) {
      if (r == null) r = PLAYER_R;
      if (!(x > 0 && x < W && z > 0 && z < H)) return true;
      var list = hash[Math.floor(x / CELL) + Math.floor(z / CELL) * GW];
      if (!list) return false;
      var gy = heightAt(x, z);
      for (var i = 0; i < list.length; i++) {
        var b = colliders[list[i]];
        if (x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r && rectDist(b, x, z) < r && gy + BODY_HI > b.y && gy + BODY_LO < b.y + b.h) return true;   // 轉角用圓形算，貼著牆角繞得過去
      }
      return false;
    }
    var drops = ports.filter(function (p) { return p.open && p.kind === 'drop'; });
    function inDrop(ax, az, bx, bz) {
      for (var i = 0; i < drops.length; i++) {
        var p = drops[i], ca = p.axis === 'x' ? ax : az, cb = p.axis === 'x' ? bx : bz, lb = p.axis === 'x' ? bz : bx;
        if (Math.abs(lb - p.lat) <= p.w / 2 && (cb - ca) * p.dir > 0 && Math.abs(cb - p.c) < 3) return true;
      }
      return false;
    }
    // 走一小步（建議 ≤ 0.25 公尺）行不行：終點沒被擋、往上不超過一步高、往下太多只有 drop 接口可以
    function canMove(ax, az, bx, bz, r) {
      if (blocked(bx, bz, r)) return false;
      var dh = heightAt(bx, bz) - heightAt(ax, az);
      if (dh > STEP_MAX) return false;
      if (dh < -STEP_MAX && !inDrop(ax, az, bx, bz)) return false;
      return true;
    }
    // 走一段直線：切成每步 ≤ 0.25 公尺逐步檢查
    function canWalk(ax, az, bx, bz, r) {
      var L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 0.25)), px = ax, pz = az;
      for (var k = 1; k <= n; k++) {
        var qx = ax + (bx - ax) * k / n, qz = az + (bz - az) * k / n;
        if (!canMove(px, pz, qx, qz, r)) return false;
        px = qx; pz = qz;
      }
      return true;
    }
    // 離某一點最近、站得住的位置（瞬移用）
    function nearestFree(x, z, maxR) {
      if (!blocked(x, z)) return { x: x, z: z };
      for (var r = 0.5; r <= (maxR || 20); r += 0.5) for (var k = 0, n = Math.ceil(r * 8); k < n; k++) {
        var a = k / n * Math.PI * 2, qx = x + Math.cos(a) * r, qz = z + Math.sin(a) * r;
        if (!blocked(qx, qz)) return { x: qx, z: qz };
      }
      return null;
    }
    // 格子搜尋：從一點出發走得到哪些格子（step 公尺一格，四方向）
    function flood(x, z, step) {
      step = step || 1;
      var seen = {}, q = [[Math.round(x / step), Math.round(z / step)]], head = 0, cells = [];
      seen[q[0][0] + ',' + q[0][1]] = 1;
      while (head < q.length) {
        var c = q[head++]; cells.push(c);
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (dd) {
          var nx = c[0] + dd[0], nz = c[1] + dd[1], k = nx + ',' + nz;
          if (seen[k]) return;
          if (!canWalk(c[0] * step, c[1] * step, nx * step, nz * step)) return;
          seen[k] = 1; q.push([nx, nz]);
        });
      }
      return {
        count: cells.length,
        has: function (px, pz) { return !!seen[Math.round(px / step) + ',' + Math.round(pz / step)]; },
        near: function (px, pz, r) {
          var n = Math.ceil(r / step), cx = Math.round(px / step), cz = Math.round(pz / step);
          for (var i = -n; i <= n; i++) for (var j = -n; j <= n; j++) if (i * i + j * j <= n * n && seen[(cx + i) + ',' + (cz + j)]) return true;
          return false;
        }
      };
    }
    // 主線上連續沒有掩體的路段（超過 limit 公尺才列出）
    function coverGaps(limit) {
      limit = limit == null ? master.scale.beatGapMeters : limit;
      var out = [], run = 0, pts = [];
      function close() {
        if (pts.length && run > limit) {
          var mid = pts[pts.length >> 1];
          out.push({ from: { x: pts[0].x, z: pts[0].z }, to: { x: pts[pts.length - 1].x, z: pts[pts.length - 1].z }, len: Math.round(run * 10) / 10, district: (districtAllAt(mid.x, mid.z) || {}).id || null });
        }
        run = 0; pts = [];
      }
      for (var i = 0; i < routePts.length; i++) {
        var p = routePts[i];
        if (coverNear(p.x, p.z)) { close(); continue; }
        if (pts.length) run += Math.hypot(p.x - pts[pts.length - 1].x, p.z - pts[pts.length - 1].z);
        pts.push(p);
      }
      close();
      return out;
    }
    // 所在的接口（走進開口附近就算），給「→ 分區名」提示用
    function portAt(x, z) {
      for (var i = 0; i < ports.length; i++) {
        var p = ports[i];
        if (!p.open) continue;
        var c = p.axis === 'x' ? x : z, l = p.axis === 'x' ? z : x;
        if (Math.abs(l - p.lat) <= p.w / 2 && c >= p.c0 - 1.2 && c <= p.c1 + 1.2) return p;
      }
      return null;
    }
    var adjacency = {};
    builtList.forEach(function (d) { adjacency[d.id] = {}; adjacency[d.id][d.id] = true; });
    ports.forEach(function (p) { if (p.open) { adjacency[p.a][p.b] = true; adjacency[p.b][p.a] = true; } });

    return {
      master: master, size: size, fill: fill, built: built, districts: builtList, ports: ports, blocks: blocks, fires: fires,
      adjacency: adjacency, routePts: routePts, mainRoute: route, overlays: overlays, files: files, palette: PALETTE,
      heightAt: heightAt, blocked: blocked, canMove: canMove, canWalk: canWalk, districtAt: districtAt, districtAllAt: districtAllAt,
      portAt: portAt, nearestFree: nearestFree, flood: flood, coverGaps: coverGaps, coverNear: coverNear
    };
  }

  // ── 把方塊清單合併成一組頂點陣列（位置、法線、頂點色），給頁面做成一個 BufferGeometry ──
  function hexRgb(h) { var n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; }
  function mergeBlocks(list, palette) {
    palette = palette || PALETTE;
    var pos = [], nor = [], col = [];
    function quad(a, b, c, d, rgb) {
      var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, L = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (L < 1e-9) { // 第一個三角形是扁的（斜面的側邊），改用另一半算法線
        ux = c[0] - a[0]; uy = c[1] - a[1]; uz = c[2] - a[2]; vx = d[0] - a[0]; vy = d[1] - a[1]; vz = d[2] - a[2];
        nx = uy * vz - uz * vy; ny = uz * vx - ux * vz; nz = ux * vy - uy * vx; L = Math.sqrt(nx * nx + ny * ny + nz * nz);
        if (L < 1e-9) return;
      }
      nx /= L; ny /= L; nz /= L;
      [a, b, c, a, c, d].forEach(function (p) { pos.push(p[0], p[1], p[2]); nor.push(nx, ny, nz); col.push(rgb[0], rgb[1], rgb[2]); });
    }
    list.forEach(function (b) {
      var rgb = hexRgb(palette[b.c] || palette.g2), y = b.y, t00, t10, t01, t11; // t＝頂面四角高度（x0z0、x1z0、x0z1、x1z1）
      if (b.wedge) {
        var w = b.wedge;
        if (w.axis === 'x') { t00 = t01 = w.ya; t10 = t11 = w.yb; } else { t00 = t10 = w.ya; t01 = t11 = w.yb; }
      } else t00 = t10 = t01 = t11 = b.y + b.h;
      var x0 = b.x0, x1 = b.x1, z0 = b.z0, z1 = b.z1;
      quad([x0, t00, z0], [x0, t01, z1], [x1, t11, z1], [x1, t10, z0], rgb);                      // 頂
      if (b.float) quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], rgb);                // 底（只有懸空的才畫）
      quad([x0, y, z0], [x0, t00, z0], [x1, t10, z0], [x1, y, z0], rgb);                         // 北面
      quad([x1, y, z1], [x1, t11, z1], [x0, t01, z1], [x0, y, z1], rgb);                         // 南面
      quad([x0, y, z1], [x0, t01, z1], [x0, t00, z0], [x0, y, z0], rgb);                         // 西面
      quad([x1, y, z0], [x1, t10, z0], [x1, t11, z1], [x1, y, z1], rgb);                         // 東面
    });
    return { position: new Float32Array(pos), normal: new Float32Array(nor), color: new Float32Array(col), triangles: pos.length / 9 };
  }

  return { build: build, mergeBlocks: mergeBlocks, PALETTE: PALETTE, PLAYER_R: PLAYER_R, STEP_MAX: STEP_MAX, COVER_R: COVER_R };
});
