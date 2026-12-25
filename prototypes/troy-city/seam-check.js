/*
 * 接縫檢查：把已經蓋好的區檔接進整座城，找出走不通或會卡住的地方。規則角色維護，只讀不改區檔。
 *
 *   node prototypes/troy-city/seam-check.js              檢查 districts/ 裡有的每一區
 *   node prototypes/troy-city/seam-check.js d07,d08      只檢查這幾區（其他有的區檔照樣接上）
 *   node prototypes/troy-city/seam-check.js d07 --play 20   另外讓程式玩家每區走 20 局主線
 *
 * 還沒蓋的鄰區用空地頂替，所以一區蓋好就能單獨檢查，接口都是開的。五項檢查：
 *   1 接口：開口裡外 3 公尺沒被東西擋窄（至少 0.7 公尺能過）
 *   2 走道：重來點、主線與岔路的每一點都站得住，兩點之間直線走得過去，頭尾接得到接口
 *   3 互通：同一區任兩個接口不必繞出去就走得到
 *   4 巡邏：每名衛兵走得完自己的路線，沒有卡住
 *   5 追人：衛兵從任一接口追到另一個接口，沒有停在半路
 * 看得見、聽得見、難不難，這裡不管。
 */
'use strict';
const fs = require('node:fs'), path = require('node:path');
const R = require('../troy-prologue/risset.js');
const GB = require('./city-greybox.js'), Loader = require('./city-loader.js'), MASTER = require('./city-master.js');
const { PAGE_T, makeFeetWorld } = require('../../tools/telemetry/feet-player.js');

// 總圖本來就這樣：城牆走道被城門塔切成南北兩段，南段只能從後街上去
const BY_DESIGN = (d, a, b) => d === 'd10' && (a === 'p08-10' || b === 'p08-10');
const BODY = 0.3, WIDE = 0.7, DIR = path.join(__dirname, 'districts');
const dist = (r, x, z) => Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));
const at = (p) => `（${(+p.x).toFixed(1)}, ${(+p.z).toFixed(1)}）`;

function loadDistricts(dir) {
  const out = {};
  for (const f of fs.readdirSync(dir || DIR).sort()) if (/^d\d\d\.js$/.test(f)) out[f.slice(0, 3)] = require(path.join(dir || DIR, f));
  return out;
}
/** 沒蓋的區頂一塊空地。 */
function withStubs(have) {
  const all = {};
  for (const M of MASTER.districts) all[M.id] = have[M.id] || { id: M.id, start: { x: (M.rect.x0 + M.rect.x1) / 2, z: (M.rect.z0 + M.rect.z1) / 2, yaw: 0 }, walls: [], shadows: [], guards: [], fires: [], botRoute: [] };
  return all;
}

function check(have, only, opt) {
  const ids = (only || Object.keys(have)).filter((id) => have[id]), found = [], stats = {};
  const c = Loader.build(MASTER, GB, withStubs(have), { maxAwake: 0, idleWalk: true }), rects = c.level.walls.flatMap((w) => (w.walkCore || [w]).map((r) => ({ x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1, name: w.name })));
  const add = (d, kind, where, text) => found.push({ d, kind, x: where && +(+where.x).toFixed(1), z: where && +(+where.z).toFixed(1), text });
  const hit = (x, z, r) => rects.find((w) => dist(w, x, z) < r - 0.01);
  const newGame = (zone, T, seed) => { const g = R.createLevel({ t0: 0, seed: seed || 1, level: c.level, nav: c.nav, startZone: zone, T: Object.assign({}, PAGE_T, { HUNT_NAV: true }, c.T, T) }); g.step(2, {}); g.drain(); return g; };
  const nav = newGame(1).nav;
  /** 接口靠某一區那一側、離開口 m 公尺的點；有東西擋著就左右找空位。 */
  const beside = (p, id, m) => {
    const s = (p.from === id ? -1 : 1) * p.dir, half = p.corridor ? (p.axis === 'x' ? p.corridor.x1 - p.corridor.x0 : p.corridor.z1 - p.corridor.z0) : 0;
    for (const deep of [half + m, half + m + 0.5, half + m - 0.5]) for (const k of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6]) {
      if (Math.abs(k) > p.w / 2 - BODY) continue;
      // 通道可能整段都在其中一側：從開口往這一區推，直到離開通道
      const base = p.axis === 'x' ? p.cross.x : p.cross.z, u = base + s * (inArea(id, p, base + s * m, p.lat + k) ? m : deep), q = p.axis === 'x' ? { x: u, z: p.lat + k } : { x: p.lat + k, z: u };
      if (!hit(q.x, q.z, BODY + 0.05)) return q;
    }
    return null;
  };
  const inArea = (id, p, u, v) => { const r = MASTER.districts.find((d) => d.id === id).rect, x = p.axis === 'x' ? u : v, z = p.axis === 'x' ? v : u; return x > r.x0 + 0.4 && x < r.x1 - 0.4 && z > r.z0 + 0.4 && z < r.z1 - 0.4; };

  for (const id of ids) {
    const D = have[id], zone = c.zoneOf[id], mine = c.ports.filter((p) => p.a === id || p.b === id), t0 = Date.now();
    // 1 接口
    for (const p of mine) {
      let worst = Infinity, wu = 0;
      const s = (p.from === id ? -1 : 1) * p.dir;
      for (let m = 0; m <= 3; m += 0.1) {
        const u = (p.from === id ? p.c : p.axis === 'x' ? p.cross.x : p.cross.z) + s * m; let run = 0, best = 0;
        for (let v = p.lat - p.w / 2; v <= p.lat + p.w / 2 + 1e-9; v += 0.05) { const x = p.axis === 'x' ? u : v, z = p.axis === 'x' ? v : u; if (hit(x, z, 0.02)) run = 0; else best = Math.max(best, run += 0.05); }
        if (best < worst) { worst = best; wu = u; }
      }
      if (worst < WIDE) add(id, '接口', p.axis === 'x' ? { x: wu, z: p.lat } : { x: p.lat, z: wu }, `${p.id} 開口旁最窄只剩 ${worst.toFixed(1)} 公尺`);
    }
    // 2 走道
    if (hit(D.start.x, D.start.z, BODY)) add(id, '走道', D.start, `重來點卡在「${hit(D.start.x, D.start.z, BODY).name}」裡`);
    const roads = [{ name: '主線', route: D.botRoute || [] }].concat((D.sideRoutes || []).map((s) => ({ name: '岔路 ' + s.id, route: s.route })));
    if (!(D.botRoute || []).length && MASTER.mainRoute.some((p) => p.d === id)) add(id, '走道', D.start, '主線區沒有 botRoute');
    for (const r of roads) for (let i = 0; i < r.route.length; i++) {
      const b = r.route[i], a = r.route[i - 1], w = hit(b.x, b.z, BODY);
      if (w) { add(id, '走道', b, `${r.name}第 ${i + 1} 點離「${w.name}」不到一個身體`); continue; }
      if (!a) continue;
      const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.05);
      for (let k = 1; k < n; k++) { const x = a.x + (b.x - a.x) * k / n, z = a.z + (b.z - a.z) * k / n, h = hit(x, z, BODY); if (h) { add(id, '走道', { x, z }, `${r.name}第 ${i}～${i + 1} 點之間撞到「${h.name}」`); break; } }
    }
    const last = (D.botRoute || [])[D.botRoute ? D.botRoute.length - 1 : 0], goal = c.level.zones[zone].goal;
    if (last && goal) { const P = nav.path(last, { x: goal.x, z: goal.z }); if (!P || P.len > Math.hypot(last.x - goal.x, last.z - goal.z) + 3) add(id, '走道', last, `主線終點走不到出口 ${goal.port}`); }
    // 3 互通、5 追人
    const foot = mine.filter((p) => p.kind !== 'drop').map((p) => ({ p, q: beside(p, id, 2) }));
    for (const f of foot) if (!f.q) add(id, '接口', p2(f.p), `${f.p.id} 裡面 2 公尺內沒有站得下的地方`);
    let pairs = 0;
    for (const A of foot) for (const B of foot) {
      if (A === B || !A.q || !B.q) continue;
      const P = nav.path(A.q, B.q), straight = Math.hypot(A.q.x - B.q.x, A.q.z - B.q.z), out = P && leaves(P.pts, A.q, zone);
      if (!P || out) { if (A.p.id < B.p.id && !BY_DESIGN(id, A.p.id, B.p.id)) add(id, '互通', A.q, `${A.p.id} 到 ${B.p.id} ${P ? '在區內走不到，要繞別區' : '走不到'}（直線 ${straight.toFixed(0)} 公尺${P ? `，繞 ${P.len.toFixed(0)}` : ''}）`); continue; }
      pairs++;
      const stop = chase(A.q, B.q, P.len, zone);
      if (stop) add(id, '追人', stop, `衛兵從 ${A.p.id} 追到 ${B.p.id}，停在半路`);
    }
    // 4 巡邏
    for (const q of D.guards || []) q.route.forEach((b, i) => { const w = hit(b.x, b.z, BODY); if (w) add(id, '巡邏', b, `${q.id} 路線第 ${i + 1} 點離「${w.name}」不到一個身體`); });
    patrol(id, D, zone);
    stats[id] = { ports: mine.length, pairs, guards: (D.guards || []).length, ms: Date.now() - t0 };
    if (opt && opt.play) play(id, zone, opt.play);
  }

  function p2(p) { return { x: p.cross.x, z: p.cross.z }; }
  function leaves(pts, a, zone) {
    let u = a;
    for (const p of pts) { const n = Math.max(1, Math.ceil(Math.hypot(p.x - u.x, p.z - u.z))); for (let k = 0; k <= n; k++) if (nav.zoneAt(u.x + (p.x - u.x) * k / n, u.z + (p.z - u.z) * k / n) !== zone) return true; u = p; }
    return false;
  }
  /** 讓一名衛兵從 a 追到 b（玩家放在碰不到的高處），回傳停下來的地方。 */
  function chase(a, b, len, zone) {
    const lv = game1(zone), g = lv.g, q = lv.q; let t = lv.t;
    Object.assign(g.player, { x: b.x, z: b.z, y: 50 }); Object.assign(q, { x: a.x, z: a.z, active: true, state: 'hunted', knownAt: t }); g.hunted = true;
    const limit = 10 + len / 1.2;
    for (let s = 0; s < limit; s += 1 / 30) {
      Object.assign(g.player, { x: b.x, z: b.z, y: 50 }); g.hunted = true; g.huntPhase = 'hunt'; g.huntCount = { phase: 'hunt', n: 0, lose: 9, search: 9 }; g.huntKnownIdx = g.cycle.index; g.huntKnownAt = t;
      q.state = 'hunted'; q.lastKnown = { x: b.x, z: b.z }; q.knownAt = t;
      g.step(t += 1 / 30, {}); g.drain();
      if (Math.hypot(q.x - b.x, q.z - b.z) < 1) { lv.t = t; return null; }
      if (g.phase !== 'play') throw new Error('接縫檢查：追人時遊戲停了，' + g.phase);
    }
    lv.t = t; return { x: q.x, z: q.z };
  }
  function game1(zone) {
    if (!game1.lv) {
      const level = Object.assign({}, c.level, { guards: [{ id: 'seam', zone, route: [Object.assign({}, c.level.zones[zone].start)] }] });
      const g = R.createLevel({ t0: 0, seed: 1, level, nav: c.nav, startZone: zone, T: Object.assign({}, PAGE_T, { HUNT_NAV: true }, c.T, { CATCH_R: 0, CONTACT_MODE: null, REFLEX_MAX: 0 }) });
      g.step(2, {}); g.drain(); game1.lv = { g, q: g.guards[0], t: 2 };
    }
    return game1.lv;
  }
  function patrol(id, D, zone) {
    const walkers = (D.guards || []).filter((q) => q.route.length > 1); if (!walkers.length) return;
    const g = newGame(zone, { CATCH_R: 0, CONTACT_MODE: null }), left = new Map(walkers.map((q) => [q.id, new Set(q.route.map((_, i) => i))])); let t = 2;
    const longest = Math.max(...walkers.map((q) => q.route.reduce((s, p, i) => s + Math.hypot(p.x - q.route[(i + 1) % q.route.length].x, p.z - q.route[(i + 1) % q.route.length].z), 0)));
    const speed = g.T && g.T.PATROL_SPEED || 1.2;
    for (let s = 0; s < 30 + longest / speed * 2.5 && left.size; s += 1 / 30) {
      Object.assign(g.player, { x: c.level.zones[zone].start.x, z: c.level.zones[zone].start.z, y: 50 }); g.step(t += 1 / 30, {}); g.drain();
      for (const [gid, set] of left) { const q = g.guards.find((o) => o.id === gid), route = D.guards.find((o) => o.id === gid).route; for (const i of set) if (Math.hypot(q.x - route[i].x, q.z - route[i].z) < 0.6) set.delete(i); if (!set.size) left.delete(gid); }
    }
    for (const [gid, set] of left) { const q = g.guards.find((o) => o.id === gid); add(id, '巡邏', q, `${gid} 走不到路線第 ${[...set].map((i) => i + 1).join('、')} 點，現在停在這裡（${q.state}）`); }
  }
  /** 程式玩家從這一區的重來點走主線，走進下一區（或過關）就算到；被抓就重來。 */
  function play(id, zone, n) {
    if (!c.level.zones[zone].exit) return;
    const Bot = require('../troy-prologue/bot.js'), level = R.resolveLevel(c.level), make = makeFeetWorld(R, Bot.makeBot, level, Bot.forBotLevel(level)), P = { sigma: 0.12, avoid: true, kill: true, waitP: 0.6 };
    const live = Loader.build(MASTER, GB, withStubs(have)); let ok = 0, caught = 0; const stuck = [];
    for (let s = 1; s <= n; s++) {
      const g = R.createLevel({ t0: s * 1.37, seed: s, level, nav: live.nav, startZone: zone, T: Object.assign({}, PAGE_T, { HUNT_NAV: true }, c.T) }); let t = 2, me = make(s, P), done = false; g.step(t, {});
      for (; t < 600 && !done;) {
        g.step(t += 1 / 60, me(g)); g.drain();
        if (g.phase === 'win' || (g.zone !== zone && g.zone === c.level.zones[zone].exit.to)) done = true;
        else if (g.phase !== 'play') { caught++; if (g.retries >= 20) break; g.retry(); me = make(s * 100 + g.retries, P); }
      }
      if (done) ok++; else stuck.push({ x: g.player.x, z: g.player.z, s });
    }
    stats[id].play = { n, ok, caught };
    for (const q of stuck.slice(0, 3)) add(id, '試走', q, `程式玩家第 ${q.s} 局沒走到出口，停在這裡`);
  }
  return { found, stats };
}

module.exports = { check, loadDistricts, withStubs };

if (require.main === module) {
  const A = process.argv.slice(2), k = A.indexOf('--play'), n = k >= 0 ? +A.splice(k, 2)[1] || 10 : 0;
  const have = loadDistricts(), { found, stats } = check(have, A[0] ? A[0].split(',') : null, { play: n });
  for (const id of Object.keys(stats)) {
    const s = stats[id], f = found.filter((o) => o.d === id);
    console.log(`${id}：接口 ${s.ports}、互通 ${s.pairs} 條、衛兵 ${s.guards} 名${s.play ? `、試走 ${s.play.ok}/${s.play.n} 局到（被抓 ${s.play.caught} 次）` : ''}，${f.length ? f.length + ' 個問題' : '沒有問題'}（${(s.ms / 1000).toFixed(1)} 秒）`);
    for (const o of f) console.log(`  [${o.kind}] ${at(o)} ${o.text}`);
  }
  process.exitCode = found.length ? 1 : 0;
}
