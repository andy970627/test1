// 不開瀏覽器，直接跑規則看走位結果：node sim.cjs n1 n2 …（幾秒內跑完；正式錄影仍以 rec.cjs 的紀錄為準）
const path = require('path'), P = path.resolve(__dirname, '../../prototypes/troy-prologue');
const R = require(P + '/risset.js'), level = R.resolveLevel(require(P + '/level-troy-final.js'));
const { H, shots } = require('./shots.cjs'), PH = require('../promo-v1/shots.cjs').H;
const T = { CYCLE: 10, COVER_MODE: true, GATE_MODE: 'hits', TERRAIN_MODE: 'open', HUNT_MODE: 'mgs', HOP_MODE: true, HOP_HUNT_ONLY: true, MANUAL_MASH: true, HUNT_HOLD_WALK: true, GUARD_NAV: true, CONTACT_MODE: 'mix', HORSE_MODE: true, STEP_MODE: 'manual', MANUAL_TRIGGER: 'light', HUNT_NO_RUN: true, FEET_MODE: true };
global.window = global; global.RissetRules = R;
window.go = (g, x, z) => { x -= g.player.x; z -= g.player.z; const l = Math.hypot(x, z) || 1; return { mx: x / l, mz: z / l, d: l }; };
window.lookAt = (g, x, z) => Math.atan2(-(x - g.player.x), -(z - g.player.z));
window.turn = (y, k) => { const V = TroyDebug.V; V.yaw += Math.atan2(Math.sin(y - V.yaw), Math.cos(y - V.yaw)) * (k || .06); };
(0, eval)(PH); (0, eval)(H);
for (const n of process.argv.slice(2)) {
  const s = { ...shots[n] }; if (typeof s.until === 'string') s.until = (0, eval)(s.until);
  const g = R.createLevel({ t0: 0, startZone: +(/startZone=(\d)/.exec(s.q) || [0, 1])[1], level, visualAid: 'on', T }); if (g.phase === 'intro') g.start();
  global.S = {}; global.__rec = false; global.TroyDebug = { game: g, V: { yaw: 0, pitch: 0 } };
  let t = .1, k = 0; const tick = () => { const r = Object.assign({ mx: 0, mz: 0, breath: false, dash: false, takedown: false, run: false, crouch: false }, s.drive ? s.drive(g, TroyDebug, k / 60) : {}); r.yaw = TroyDebug.V.yaw; k++; g.out.length = 0; g.step(t += 1 / 60, r); };
  if (s.setup) s.setup(g, TroyDebug);
  if (s.until) { let i = 0; do tick(); while (!s.until(g) && ++i < 7200); if (i >= 7200) console.log(n, '等不到'); } else for (let i = 0; i < (s.pre || 0) * 60; i++) tick();
  __rec = true; const t0 = g.time; console.log('==', n, 'p', g.cycle.p.toFixed(2)); const seen = {};
  for (let i = 0; i < s.len * 60 && g.phase === 'play'; i++) { tick(); const ev = g.out.filter(e => e.type === 'sfx' && !/^(breath|manual)/.test(e.a)).map(e => e.a);
    for (const q of g.guards) if (q.state !== (seen[q.id] || 'patrol')) { ev.push(q.id + '→' + q.state); seen[q.id] = q.state; }
    if (ev.length) console.log(' ', (g.time - t0).toFixed(2), 'p' + g.cycle.p.toFixed(2), '玩家', g.player.x.toFixed(1), g.player.z.toFixed(1), ev.join(' '), g.guards.filter(q => q.active && Math.hypot(q.x - g.player.x, q.z - g.player.z) < 12).map(q => q.id + ':' + Math.hypot(q.x - g.player.x, q.z - g.player.z).toFixed(1) + '/' + q.susp.toFixed(2)).join(' ')); }
  console.log('  結束', g.phase, g.failKind || '');
}
