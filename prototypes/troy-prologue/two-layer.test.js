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
  assert.match(html, /const GEAR_Q = KEYS_Q === 'gear', LAYER_Q = KEYS_Q === 'layer' || GEAR_Q, GEAR_UP/);
  assert.match(html, /if \(LAYER_Q\) \{ opts\.T\.TWO_LAYER_MODE = true;/);
  assert.match(html, /<script src="feat-layer\.js"><\/script>/);
  const run = (T) => { const g = R.createLevel({ seed: 5, level: R.resolveLevel(LV), startZone: 3, T: Object.assign({}, PAGE_T, T) }); for (let i = 1; i < 900; i++) g.step(i * DT, { foot: i % 30 ? null : i % 60 ? 'L' : 'R', yaw: 0, slow: i % 25 === 0, fast: { mx: 1, mz: 0 } }); return [g.player.x, g.player.z, g.zone, g.phase]; };
  assert.deepEqual(run({}), run({ TWO_LAYER_MODE: false }), '關著時不讀手指輸入');
});

// ---------- 一鍵換檔（?keys=gear，TWO_LAYER_ONE） ----------
const HOLD = { mx: 0, mz: 1 };   // 按住往 +z
const press = (m, b, inp) => { m.until(b.t); m.step(Object.assign({ slow: true, slowAt: b.t }, inp)); };

test('一鍵換檔：慢的拍＝大步，中間只有快鼓的拍＝補一步；往按住的方向走，沒按才往鏡頭前方', () => {
  const m = make({ TWO_LAYER_ONE: true }), { g } = m;
  const a = beat(g, 0, 1, plain); let z = g.player.z; press(m, a, HOLD); m.until(a.t + 0.25);
  assert.ok(Math.abs(g.player.z - z - g.T.TWO_LAYER_LEN.slow) < 0.02, '大步 ' + (g.player.z - z).toFixed(2));
  assert.equal(g.fingers.slow.gear, 'slow');
  const b = beat(g, 1, g.time + 0.1, odd); let x = g.player.x; press(m, b); m.until(b.t + 0.25);
  assert.ok(Math.abs(g.player.x - x - g.T.TWO_LAYER_FILL) < 0.02, '補步 ' + (g.player.x - x).toFixed(2));
  assert.equal(g.fingers.slow.gear, 'fast');
  assert.deepEqual(m.names(), ['step_masked', 'step_masked']);
});

test('一鍵換檔：漏補一拍就回慢檔；踩在兩拍之間照樣算歪、出聲', () => {
  const m = make({ TWO_LAYER_ONE: true }), { g } = m;
  const f = beat(g, 1, 1, odd); press(m, f, HOLD); assert.equal(g.fingers.slow.gear, 'fast');
  const s = R.layerBeatsIn(f.t + 0.1, f.t + 6, g, 0); press(m, s[0], HOLD); assert.equal(g.fingers.slow.gear, 'fast', '接著的大步還在快檔');
  press(m, s[1], HOLD); assert.equal(g.fingers.slow.gear, 'slow');
  m.until((s[1].t + s[2].t) / 2 + (s[2].t - s[1].t) / 4); m.step({ slow: true, slowAt: g.time + DT });
  assert.equal(g.fingers.slow.ok, false); assert.equal(m.names().pop(), 'step_loud');
});

test('一鍵換檔：快檔按著方向踩中最響一擊＝衝刺；慢檔、沒按方向都不衝', () => {
  const run = (fill, dir) => {
    const m = make({ TWO_LAYER_ONE: true }), { g } = m, top = R.layerBeatsIn(5, 40, g, 0).find((q) => q.p < 1e-9);
    if (fill) press(m, R.layerBeatsIn(top.t - 1.2, top.t - 0.05, g, 1).pop(), HOLD);
    press(m, top, dir ? HOLD : {});
    return [g.fingers.dashes, m.names().includes('dash')];
  };
  assert.deepEqual(run(true, true), [1, true]);
  assert.deepEqual(run(false, true), [0, false]);
  assert.deepEqual(run(true, false), [0, false]);
});

test('一鍵換檔：有補拍比只踩慢的快三成以上，都踩準時不出聲', (t) => {
  const go = (all) => {
    const m = make({ TWO_LAYER_ONE: true }), { g } = m; let dist = 0; const seen = {};
    while (g.time < 40) {
      const b = R.nearestLayerBeat(g.time + DT, g, all ? 1 : 0, DT), inp = {};
      if (b && !seen[b.key]) { seen[b.key] = 1; Object.assign(inp, { slow: true, slowAt: b.t }); }
      const x = g.player.x; m.step(inp); dist += Math.abs(g.player.x - x); g.player.x = 38;
    }
    return { v: dist / 40, loud: m.names().filter((n) => /loud/.test(n)).length };
  };
  const slow = go(false), fast = go(true);
  t.diagnostic(`慢檔 ${slow.v.toFixed(2)}、快檔 ${fast.v.toFixed(2)} m/s`);
  assert.equal(slow.loud + fast.loud, 0); assert.ok(fast.v > slow.v * 1.3);
});

test('一鍵換檔：頁面只收空白鍵打拍，W A S D 只給方向；預設關', () => {
  assert.equal(R.T ? R.T.TWO_LAYER_ONE : false, false);
  assert.match(html, /opts\.T\.TWO_LAYER_ONE = GEAR_Q/);
  assert.match(html, /else if \(!GEAR_Q && LAYER_DIR\[e\.code\]/);
});

const UP = { TWO_LAYER_ONE: true, TWO_LAYER: R.T.TWO_LAYER_UP.TWO_LAYER, TWO_LAYER_FILL: R.T.TWO_LAYER_UP.TWO_LAYER_FILL, TWO_LAYER_LEN: Object.assign({}, R.T.TWO_LAYER_LEN, { slow: R.T.TWO_LAYER_UP.slowLen }) };

test('換檔提高一條（?gear=up）：附近沒衛兵時慢檔最久 1.2 秒一下，踩的都是夠大聲的鼓', (t) => {
  const { g } = make(UP), T = g.cycle.T, gaps = (k) => { const b = R.layerBeatsIn(T, 2 * T, g, k).map((q) => q.t); return b.slice(1).map((x, i) => x - b[i]); };
  const old = gaps(0), up = gaps(1), fill = gaps(2);
  t.diagnostic(`一圈 ${T.toFixed(1)} 秒：原本 ${Math.max(...old).toFixed(2)}～${Math.min(...old).toFixed(2)}、提高後 ${Math.max(...up).toFixed(2)}～${Math.min(...up).toFixed(2)}、補拍後 ${Math.max(...fill).toFixed(2)}～${Math.min(...fill).toFixed(2)}`);
  assert.ok(Math.max(...up) < 1.25);
  assert.match(html, /if \(GEAR_UP\)/);
});

test('換檔提高一條：補了拍才算快檔，漏補一次就回慢檔；都踩準時不出聲，也比原本快', (t) => {
  const m = make(UP), { g } = m, L2 = R.layerBeatsIn(1, 6, g, 2), i = L2.findIndex((q) => q.n % 2 === 1 && q.n > 1);
  press(m, L2[i], HOLD); assert.equal(g.fingers.slow.gear, 'fast');
  press(m, L2[i + 1], HOLD); assert.equal(g.fingers.slow.gear, 'fast');
  press(m, L2[i + 3], HOLD); assert.equal(g.fingers.slow.gear, 'slow', '中間那拍沒補');
  const go = (T, k) => {
    const q = make(T), w = q.g; let dist = 0; const seen = {};
    while (w.time < 40) { const b = R.nearestLayerBeat(w.time + DT, w, k, DT), inp = {}; if (b && !seen[b.key]) { seen[b.key] = 1; Object.assign(inp, { slow: true, slowAt: b.t }); } const x = w.player.x; q.step(inp); dist += Math.abs(w.player.x - x); w.player.x = 38; }
    assert.equal(q.names().filter((n) => /loud/.test(n)).length, 0); return dist / 40;
  };
  const a = go(UP, 1), b = go(UP, 2), old = go({ TWO_LAYER_ONE: true }, 0);
  t.diagnostic(`慢檔 ${a.toFixed(2)}（原本 ${old.toFixed(2)}）、快檔 ${b.toFixed(2)} m/s`);
  assert.ok(a > old && b > a * 1.3);
});

test('換檔提高一條：補了前一拍再踩中最響一擊＝衝刺，沒補不衝', () => {
  for (const fill of [true, false]) {
    const m = make(UP), { g } = m, top = R.layerBeatsIn(5, 40, g, 0).find((q) => q.p < 1e-9);
    if (fill) press(m, R.layerBeatsIn(top.t - 0.8, top.t - 0.05, g, 2).pop(), HOLD);
    press(m, top, HOLD); assert.equal(g.fingers.dashes, fill ? 1 : 0);
  }
});

// ---------- 被追時走路不看拍、只有小衝看拍（丙，TWO_LAYER_HUNT_MODE 'walk'） ----------
/** 追兵釘在 4 公尺外量你的速度（公尺／秒）。tap(g, t) 回傳這一幀空白鍵的按下時間或 null。 */
function chase(tap, phase = 'hunt') {
  const m = make({ TWO_LAYER_ONE: true, TWO_LAYER_HUNT_MODE: 'walk' }, 'g4a'), { g } = m; g.forceHunt('g4a');
  let dist = 0, from = null;
  while (g.time < 25) {
    const q = g.guards.find((o) => o.id === 'g4a'); q.x = 34; q.z = 12; q.knownAt = g.time; g.huntPhase = phase; g.huntKnownIdx = g.cycle.index - (phase === 'search' ? 4 : 0);
    const at = tap ? tap(g, g.time + DT) : null, x = g.player.x;
    m.step(Object.assign({ mx: 1, mz: 0 }, at == null ? {} : { slow: true, slowAt: at }));
    if (g.time > 6) { if (from == null) from = g.time; else dist += g.player.x - x; }
    g.player.x = 38;
  }
  assert.ok(g.hunted && g.phase === 'play', '量的時候要一直被追');
  return dist / (g.time - from);
}
const onLow = (off = 0) => { let last = null; return (g, t) => { const b = R.beatGrid(t - off, g, g.T.HOP_DIV).prev; if (b === last || t - off - b > 0.05) return null; last = b; return b + off; }; };
const mashAt = (hz) => { let next = 0; return (g, t) => { if (t < next) return null; next = t + 1 / hz; return t; }; };

test('丙：按住就走但比追兵慢；踩準低鼓才拉得開；怎麼亂按都不會比只走快', (t) => {
  const v = R.T.HUNT_SPEED, hold = chase(null), good = chase(onLow());
  const mash = [1, 2, 3, 4, 6, 8, 10].map((hz) => [hz, chase(mashAt(hz))]);
  t.diagnostic(`只走 ${hold.toFixed(2)}・踩準 ${good.toFixed(2)}・追兵 ${v}・亂按 ${mash.map(([h, x]) => h + ' 下 ' + x.toFixed(2)).join('、')}`);
  assert.ok(hold < v && good > v);
  for (const [hz, x] of mash) assert.ok(x < hold, hz + ' 下 ' + x.toFixed(2));
  for (const hz of [4, 8, 10]) assert.ok(chase(mashAt(hz), 'search') < v, '搜索時亂按 ' + hz);
});

test('丙：踩歪原地頓住、不前進；同一拍連按不罰；方向照按住的那邊', () => {
  const m = make({ TWO_LAYER_ONE: true, TWO_LAYER_HUNT_MODE: 'walk' }, 'g4a'), { g } = m; g.forceHunt('g4a'); m.step({});
  assert.ok(R.huntWalking(g));
  const b = R.beatGrid(g.time + 0.3, g, 1).next; m.until(b);
  const z = g.player.z; m.step({ slow: true, slowAt: b, mx: 0, mz: 1 }); m.step({}); m.step({ slow: true, slowAt: b + 0.05 }); m.until(b + 0.3);
  assert.ok(Math.abs(g.player.z - z - g.T.TWO_LAYER_HUNT_WALK.hop) < 0.05, (g.player.z - z).toFixed(2));
  assert.equal(g.fingers.hops, 1); assert.ok(g.player.chaseStallUntil < 0);
  m.until(b + 1); const x = g.player.x; m.step({ slow: true, slowAt: b + 1, mx: 1, mz: 0 });
  while (g.time + DT < b + 1.34) m.step({ mx: 1, mz: 0 });
  assert.ok(Math.abs(g.player.x - x) < 1e-6);
  while (g.time < b + 1.6) m.step({ mx: 1, mz: 0 });
  assert.ok(g.player.x > x + 0.3, '頓完繼續走');
});

test('丙：規則預設不變（single），試玩頁才用；?layerhunt=single 退回，?chase=1 開場就被追', () => {
  assert.equal(R.T.TWO_LAYER_HUNT_MODE, 'single');
  assert.match(html, /opts\.T\.TWO_LAYER_HUNT_MODE = lh === 'single'/);
  assert.match(html, /CHASE_Q = LAYER_Q && URLQ\.get\('chase'\) === '1'/);
});

// ---------- 屏息時按其他鍵也要能觸發（BREATH_ACT，12/23） ----------
const AIR = { breath: true, breathNow: true };
test('屏息中踩鼓照樣走、屏息不中斷；步子變小、氣用得更快；預設關著時照舊不動', (t) => {
  assert.equal(R.T.BREATH_ACT, null);
  const go = (act, air) => {
    const m = make(Object.assign({}, UP, { BREATH_ACT: act ? R.T.BREATH_ACT_TRY : null })), { g } = m, b = beat(g, 1, 1, plain); m.until(b.t - 0.3);
    while (g.time + DT < b.t) m.step(air);
    const x = g.player.x; m.step(Object.assign({ slow: true, slowAt: b.t, mx: 1, mz: 0 }, air)); while (g.time < b.t + 0.3) m.step(air);
    return { d: g.player.x - x, air: g.player.breathT, on: g.player.breathing, names: m.names() };
  };
  const old = go(false, AIR), now = go(true, AIR), free = go(true, {});
  t.diagnostic(`一步：不屏息 ${free.d.toFixed(2)}、屏息 ${now.d.toFixed(2)}、舊規則 ${old.d.toFixed(2)} 公尺；氣多用 ${(now.air - old.air).toFixed(2)} 秒`);
  assert.ok(Math.abs(old.d) < 1e-6 && old.on);
  assert.ok(now.on && Math.abs(now.d - free.d * R.T.BREATH_ACT_TRY.step) < 0.02);
  assert.deepEqual(now.names, ['step_masked']);
  assert.ok(Math.abs(now.air - old.air - R.T.BREATH_ACT_TRY.stepCost) < 1e-6);
});

test('屏息中：被追按住走、小衝、Shift 衝刺都能觸發；一直動約 3 秒就喘；跑起來會中斷屏息', () => {
  const ACT = { BREATH_ACT: R.T.BREATH_ACT_TRY };
  const m = make(Object.assign({ TWO_LAYER_HUNT_MODE: 'walk' }, UP, ACT), 'g4a'), { g } = m; g.forceHunt('g4a'); m.step({});
  const pin = () => { const q = g.guards.find((o) => o.id === 'g4a'); q.x = 30; q.z = 12; q.knownAt = g.time; };
  let x = g.player.x; const t0 = g.time; while (g.time < t0 + 1) { pin(); m.step(Object.assign({ mx: 1, mz: 0 }, AIR)); }
  assert.ok(g.player.breathing && Math.abs(g.player.x - x - 2.3 * 0.6) < 0.1, (g.player.x - x).toFixed(2));
  const b = R.beatGrid(g.time, g, 1).next; while (g.time + DT < b) { pin(); m.step(AIR); }
  m.step(Object.assign({ slow: true, slowAt: b, mx: 1, mz: 0 }, AIR)); assert.equal(g.fingers.hops, 1);
  while (g.player.breathing) { pin(); g.player.x = 38; m.step(Object.assign({ mx: 1, mz: 0 }, AIR)); assert.ok(g.time < t0 + 6, '氣要用得完'); }
  assert.ok(m.evs.some((e) => e.a === 'gasp'));

  const d = make(Object.assign({}, UP, ACT)), top = R.layerBeatsIn(5, 40, d.g, 0).find((q) => q.p < 1e-9); d.until(top.t - 0.1); x = d.g.player.x;
  d.step(AIR); d.until(top.t); d.step(Object.assign({ dash: true, actAt: top.t, mx: 1, mz: 0 }, AIR));
  assert.ok(Math.abs(d.g.player.x - x - d.g.T.DASH) < 0.05);

  const r = make(Object.assign({}, UP, ACT)); for (let i = 0; i < 40; i++) r.step(Object.assign({ run: true, mx: 1, mz: 0 }, AIR));
  assert.ok(r.g.player.running && !r.g.player.breathing);
});

test('屏息中按 E 一直都有反應（舊規則、新規則都是）；頁面只在雙指走法打開，?breathact=0 退回', () => {
  for (const act of [null, R.T.BREATH_ACT_TRY]) {
    const m = make(Object.assign({}, UP, { BREATH_ACT: act }), 'g4a'), { g } = m; m.until(1);
    const q = g.guards.find((o) => o.id === 'g4a'); q.x = 39; q.z = 12; q.yaw = -Math.PI / 2; m.step(AIR); m.evs.length = 0; q.x = g.player.x + 1.2; q.z = g.player.z;
    m.step(Object.assign({ takedown: true }, AIR)); assert.ok(m.evs.some((e) => /^takedown/.test(e.a)));
  }
  assert.match(html, /if \(LAYER_Q\) \{[^\n]*breathact'\) !== '0'\) opts\.T\.BREATH_ACT = /);
});
