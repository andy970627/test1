// 12/23 雙指雙層節拍「子 固定分工」試玩版（?keys=layer）：每根手指只認自己那層的拍；同拍一起按＝小衝，最響一擊＝衝刺；預設關。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const R = require('./risset.js');
const LV = require('./level-troy-final.js');
const { PAGE_T } = require('../../tools/telemetry/feet-player.js');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');

const DT = 1 / 60, FWD = { yaw: -Math.PI / 2 };   // yaw −π/2：正前方是 +x
/** 沒有衛兵的第 4 區；seen＝收集事件。 */
function make(T, keep) {
  const g = R.createLevel({ seed: 3, level: R.resolveLevel(LV), startZone: 4, T: Object.assign({}, PAGE_T, { REFLEX_MAX: 0, TWO_LAYER_MODE: true }, T) });
  g.step(0, {});
  for (const q of g.guards) if (q.id !== keep) { q.state = 'down'; q.active = false; }
  g.player.x = 38; g.player.z = 12;
  const evs = [];
  const step = (inp) => { g.step(g.time + DT, Object.assign({}, FWD, inp)); for (const e of g.drain ? g.drain() : g.out.splice(0)) if (e.type === 'sfx') evs.push(e); };
  const until = (t) => { while (g.time + DT < t) step({}); };
  const names = () => evs.map((e) => e.a).filter((a) => /^(step_|hop|dash)/.test(a));
  return { g, step, until, evs, names };
}
/** t 之後第 k 層第一個合條件的拍。 */
const beat = (g, k, from, ok) => R.layerBeatsIn(from, from + 14, g, k).find(ok || (() => true));
const odd = (b) => b.k === 1 && b.n % 2 === 1 && b.n < 9, plain = (b) => b.n > 0 && b.n < 5;

test('兩層的拍：快的是慢的兩倍，慢的每一拍都和快的重疊（key 相同）', () => {
  const { g } = make(), T = g.cycle.T;
  const a = R.layerBeatsIn(T, 2 * T, g, 0), b = R.layerBeatsIn(T, 2 * T, g, 1), half = R.layerBeatsIn(T, 2 * T, g, -1);
  assert.equal(a.length, 7); assert.equal(b.length, 14); assert.equal(half.length, 4);
  const keys = new Set(b.map((q) => q.key));
  assert.ok(a.every((q) => keys.has(q.key)));
});

test('拇指踩在慢的拍：往鏡頭前方一大步、不出聲；手指踩在快的拍：往按的方向一小步', () => {
  const m = make(), { g } = m;
  let b = beat(g, 0, 1, plain); m.until(b.t);
  let x = g.player.x; m.step({ slow: true, slowAt: b.t }); m.until(b.t + 0.3);
  assert.deepEqual(m.names(), ['step_masked']);
  assert.ok(Math.abs(g.player.x - x - g.T.TWO_LAYER_LEN.slow) < 0.02, (g.player.x - x).toFixed(2));
  b = beat(g, 1, g.time + 0.2, odd); m.until(b.t);
  const z = g.player.z; x = g.player.x; m.step({ fast: { mx: 0, mz: 1 }, fastAt: b.t }); m.until(b.t + 0.25);
  assert.deepEqual(m.names(), ['step_masked', 'step_masked']);
  assert.ok(Math.abs(g.player.z - z - g.T.TWO_LAYER_LEN.fast) < 0.02 && Math.abs(g.player.x - x) < 1e-6);
});

test('拇指踩到快的那層的拍＝歪（出聲、半步），現行走法在同一刻算準', () => {
  const m = make(), { g } = m, b = beat(g, 1, 1, odd); m.until(b.t);
  assert.ok(R.stepMasked(b.t, g), '那一刻鼓聲夠大，舊判定會過');
  const x = g.player.x; m.step({ slow: true, slowAt: b.t }); m.until(b.t + 0.3);
  assert.deepEqual(m.names(), ['step_loud']);
  assert.ok(g.player.x - x < g.T.TWO_LAYER_LEN.slow * 0.6);
});

test('重疊拍兩指一起按＝往手指那邊小衝一次；誰先按都一樣', () => {
  for (const first of ['slow', 'fast']) {
    const m = make(), { g } = m, b = beat(g, 0, 1, plain); m.until(b.t - 0.02);
    const z = g.player.z, A = { slow: true, slowAt: b.t - 0.02 }, B = { fast: { mx: 0, mz: 1 }, fastAt: b.t + 0.03 };
    m.step(first === 'slow' ? A : { fast: B.fast, fastAt: b.t - 0.02 }); m.until(b.t + 0.03);
    m.step(first === 'slow' ? B : { slow: true, slowAt: b.t + 0.03 }); m.until(b.t + 0.4);
    assert.deepEqual(m.names(), ['step_masked', 'hop'], first);
    assert.equal(g.fingers.hops, 1);
    assert.ok(g.player.z - z > 1.4 && g.player.z - z < 2.0, first + ' ' + (g.player.z - z).toFixed(2));
  }
});

test('最響一擊兩指一起按＝往手指那邊衝刺；每圈一次', () => {
  const m = make(), { g } = m, b = beat(g, 0, 1, (q) => q.n === 0); m.until(b.t);
  const z = g.player.z;
  m.step({ slow: true, slowAt: b.t, fast: { mx: 0, mz: 1 }, fastAt: b.t + 0.01 }); m.until(b.t + 0.05);
  assert.ok(m.names().includes('dash') && !m.names().includes('hop'));
  assert.ok(g.player.z - z > g.T.DASH - 0.1);
  m.step({ slow: true, slowAt: b.t + 0.25, fast: { mx: 0, mz: 1 }, fastAt: b.t + 0.25 }); m.until(b.t + 0.5);
  assert.equal(g.fingers.dashes, 1);
});

test('同一拍按兩下：第二下算亂按；手指差一點點連按兩個方向鍵不罰', () => {
  const m = make(), { g } = m, b = beat(g, 0, 1, plain); m.until(b.t - 0.06);
  m.step({ slow: true, slowAt: b.t - 0.06 }); m.until(b.t + 0.06); m.step({ slow: true, slowAt: b.t + 0.06 });
  assert.deepEqual(m.names(), ['step_masked', 'step_loud']);
  assert.ok(m.evs.find((e) => e.a === 'step_loud').mash);
  const n = make(), q = beat(n.g, 1, 1, odd); n.until(q.t);
  n.step({ fast: { mx: 1, mz: 0 }, fastAt: q.t }); n.until(q.t + 0.04); n.step({ fast: { mx: 0, mz: 1 }, fastAt: q.t + 0.04 });
  assert.deepEqual(n.names(), ['step_masked']);
});

test('被追時三種對應：single 手指不用打拍、shift 都慢一倍、same 不變；single 拇指往按住的方向走', () => {
  const layers = (mode) => { const { g } = make({ TWO_LAYER_HUNT_MODE: mode }, 'g4a'); g.forceHunt('g4a'); return [R.fingerLayer(g, 'slow'), R.fingerLayer(g, 'fast')]; };
  assert.deepEqual(layers('single'), [0, null]); assert.deepEqual(layers('shift'), [-1, 0]); assert.deepEqual(layers('same'), [0, 1]);
  const m = make({}, 'g4a'), { g } = m; g.forceHunt('g4a'); m.step({});
  const b = beat(g, 0, g.time + 0.1), z = g.player.z; m.until(b.t);
  m.step({ mx: 0, mz: 1, slow: true, slowAt: b.t, fast: { mx: 0, mz: 1 }, fastAt: b.t }); m.until(b.t + 0.25);
  assert.equal(g.fingers.fast.n, 0, '手指那一下不判');
  assert.ok(g.player.z - z > 0.4, '往按住的方向 ' + (g.player.z - z).toFixed(2));
});

test('被追時三種對應踩得全準，都跑不贏追兵（每秒 3 公尺）', (t) => {
  for (const mode of ['single', 'shift', 'same']) {
    const m = make({ TWO_LAYER_HUNT_MODE: mode }, 'g4a'), { g } = m, seen = {}; g.forceHunt('g4a'); m.step({});
    while (g.cycle.T > 3.01) { g.guards.find((q) => q.id === 'g4a').x = 34; g.player.x = 38; m.step({}); }
    const t0 = g.time; let dist = 0;
    while (g.time < t0 + 12) {
      const q = g.guards.find((o) => o.id === 'g4a'); q.x = 34; q.z = 12; q.knownAt = g.time;   // 追兵釘在 4 公尺外，只量你的速度
      const inp = { mx: 1, mz: 0 };
      for (const f of ['slow', 'fast']) { const k = R.fingerLayer(g, f); if (k == null) continue; const b = R.nearestLayerBeat(g.time + DT, g, k, DT); if (b && seen[f] !== b.key) { seen[f] = b.key; inp[f] = f === 'slow' ? true : { mx: 1, mz: 0 }; inp[f + 'At'] = b.t; } }
      const x = g.player.x; m.step(inp); dist += Math.abs(g.player.x - x); g.player.x = 38;
    }
    assert.ok(g.hunted, mode + ' 量的時候要一直被追');
    t.diagnostic(`${mode} ${(dist / 12).toFixed(2)} m/s`);
    assert.ok(dist / 12 > 1.5 && dist / 12 < g.T.HUNT_SPEED, mode + ' ' + (dist / 12).toFixed(2));
  }
});

/** 走 40 秒：thumb 拇指打不打、finger 手指打不打、sigma 誤差秒數。回傳公尺／秒與踩準比例。 */
function walk(thumb, finger, sigma) {
  const m = make(), { g } = m, rng = R.mulberry32(9), gauss = () => Math.sqrt(-2 * Math.log(Math.max(1e-12, rng()))) * Math.cos(2 * Math.PI * rng());
  let dist = 0; const next = { slow: null, fast: null }, seen = { slow: '', fast: '' };
  while (g.time < 40) {
    const inp = {};
    for (const [f, on] of [['slow', thumb], ['fast', finger]]) {
      if (!on) continue;
      if (!next[f]) { const b = R.layerBeatsIn(g.time + 0.05, g.time + 4, g, R.fingerLayer(g, f)).find((q) => q.key !== seen[f]); if (b) { seen[f] = b.key; next[f] = b.t + gauss() * sigma; } }
      if (next[f] != null && g.time + DT >= next[f]) { inp[f] = f === 'slow' ? true : { mx: 1, mz: 0 }; inp[f + 'At'] = next[f]; next[f] = null; }
    }
    const x = g.player.x; m.step(inp); dist += Math.abs(g.player.x - x); g.player.x = 38;   // 拉回原地，不撞牆、不換區
  }
  const F = g.fingers; return { v: dist / 40, ok: (F.slow.hit + F.fast.hit) / Math.max(1, F.slow.n + F.fast.n) };
}
test('量數字：只跟拇指是慢走，兩指都跟才快；誤差越大踩準越少', (t) => {
  const a = walk(true, false, 0), b = walk(true, true, 0), c = walk(true, true, 0.04), d = walk(true, true, 0.08);
  t.diagnostic(`只拇指 ${a.v.toFixed(2)} m/s・兩指 ${b.v.toFixed(2)} m/s・誤差 0.04 秒 ${c.v.toFixed(2)} m/s 踩準 ${(c.ok * 100).toFixed(0)}%・誤差 0.08 秒 ${d.v.toFixed(2)} m/s 踩準 ${(d.ok * 100).toFixed(0)}%`);
  assert.ok(a.ok > 0.99 && b.ok > 0.95, a.ok + ' ' + b.ok);
  assert.ok(b.v > a.v * 1.3);
  assert.ok(d.ok < c.ok && d.ok < 0.8);
});

test('預設不變：規則預設關，頁面只有 ?keys=layer 才開', () => {
  assert.equal(R.T.TWO_LAYER_MODE, false);
  assert.match(html, /const LAYER_Q = KEYS_Q === 'layer';/);
  assert.match(html, /if \(LAYER_Q\) \{ opts\.T\.TWO_LAYER_MODE = true;/);
  assert.match(html, /<script src="feat-layer\.js"><\/script>/);
  const run = (T) => { const g = R.createLevel({ seed: 5, level: R.resolveLevel(LV), startZone: 3, T: Object.assign({}, PAGE_T, T) }); for (let i = 1; i < 900; i++) g.step(i * DT, { foot: i % 30 ? null : i % 60 ? 'L' : 'R', yaw: 0, slow: i % 25 === 0, fast: { mx: 1, mz: 0 } }); return [g.player.x, g.player.z, g.zone, g.phase]; };
  assert.deepEqual(run({}), run({ TWO_LAYER_MODE: false }), '關著時不讀手指輸入');
});
