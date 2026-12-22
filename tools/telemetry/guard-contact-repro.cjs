// 12/22 貼身例外的重現腳本：每名衛兵 × 正面、側面、背後 × 走過、蹲過、大衝、貼著站，各 20 局，印出貼到 1 公尺內幾次、反應晚幾秒。
// 用法：node tools/telemetry/guard-contact-repro.cjs '{"CONTACT_MODE":"mix"}'（不帶參數＝現況）；在 tools/telemetry 底下跑。
const R = require(__dirname + '/../../prototypes/troy-prologue/risset.js');
const L = R.resolveLevel(require(__dirname + '/../../prototypes/troy-prologue/level-troy-final.js'));
const FULL = { COVER_MODE: true, GATE_MODE: 'hits', TERRAIN_MODE: 'open', STEP_MODE: 'manual', MANUAL_TRIGGER: 'light', HUNT_MODE: 'mgs', HOP_MODE: true, HOP_HUNT_ONLY: true, HUNT_NO_RUN: true, MANUAL_MASH: true, HUNT_HOLD_WALK: true };
const EXTRA = JSON.parse(process.argv[2] || '{}');
function run(gid, ang, mode, seed) {
  const gd = L.guards.find(q => q.id === gid);
  const g = R.createLevel({ t0: seed * 1.37 % 10, seed, level: L, startZone: gd.zone, T: Object.assign({}, FULL, EXTRA) });
  let t = 2; g.step(t, {}); 
  const q = g.guards.find(o => o.id === gid);
  const K = g.T;
  // 其他衛兵關掉，只看這一名
  for (const o of g.guards) if (o !== q) o.active = false;
  const place = (dist) => { const a = q.yaw + ang; g.player.x = q.x + Math.sin(a) * dist; g.player.z = q.z + Math.cos(a) * dist; };
  const D0 = mode === 'dash' ? 2.2 : mode === 'stand' ? 0.5 : 6;
  place(D0);
  const log = []; let minD = 9, firstTouch = null, firstReact = null, states = [q.state], dashed = false, passT = null;
  const tx = q.x - (g.player.x - q.x) / D0 * 4, tz = q.z - (g.player.z - q.z) / D0 * 4;  // 穿過去後 4 公尺
  const T0 = t;
  while (g.phase === 'play' && t - T0 < 20) {
    t += 1 / 60;
    const pl = g.player; const inp = { mx: 0, mz: 0 };
    let dx = tx - pl.x, dz = tz - pl.z; const l = Math.hypot(dx, dz);
    if (mode === 'walk' || mode === 'crouch') { if (l > 0.3) { inp.mx = dx / l; inp.mz = dz / l; } if (mode === 'crouch') inp.crouch = true; }
    if (mode === 'dash') { if (!dashed && g.cycle.blind) { inp.mx = dx / l; inp.mz = dz / l; inp.dash = true; dashed = true; passT = t; } else if (dashed && l > 0.3) { inp.mx = dx / l; inp.mz = dz / l; } else if (!dashed) { place(D0); inp.breath = true; } }
    if (mode === 'stand') { inp.breath = false; }
    g.step(t, inp);
    for (const e of g.drain()) if (e.type === 'sfx' && /alert|hunt|check|susp|panic|caught|reflex/.test(e.a)) log.push((t - T0).toFixed(1) + e.a);
    const d = Math.hypot(pl.x - q.x, pl.z - q.z); if (d < minD) minD = d;
    if (d < 1.0 && firstTouch == null) firstTouch = t - T0;
    if (q.state !== states[states.length - 1]) { states.push(q.state); if (firstReact == null) firstReact = t - T0; }
  }
  return { minD, firstTouch, firstReact, states, phase: g.phase, code: g.failCode, log };
}
const ANG = { 正面: 0, 側面: Math.PI / 2, 背後: Math.PI };
const out = [];
for (const gd of L.guards) for (const mode of ['walk', 'crouch', 'dash', 'stand']) for (const an of Object.keys(ANG)) {
  const agg = {}; let n = 0, touch = 0, lag = [], nothing = 0, fail = 0;
  for (let s = 1; s <= 20; s++) { const r = run(gd.id, ANG[an], mode, s); n++; if (r.firstTouch != null) { touch++; if (r.firstReact == null) nothing++; else lag.push(r.firstReact - r.firstTouch); } const k = r.states.join('>'); agg[k] = (agg[k] || 0) + 1; if (r.phase === 'fail') fail++; }
  const top = Object.entries(agg).sort((a, b) => b[1] - a[1]).slice(0, 2).map(e => e[0] + '×' + e[1]).join(' ; ');
  out.push({ g: gd.id, mode, an, touch, nothing, fail, lag: lag.length ? (lag.reduce((a, b) => a + b) / lag.length).toFixed(1) : '-', top });
}
if (process.argv[3] === 'json') console.log(JSON.stringify(out)); else for (const o of out) console.log([o.g, o.mode, o.an, 'touch' + o.touch, 'none' + o.nothing, 'fail' + o.fail, 'lag' + o.lag, o.top].join('\t'));
