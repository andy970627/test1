// 踩拍影響過關試玩版（12/25）：合拍層 FLOW_MODE、踩歪傳遠 FAR_MODE。規格 docs/design/2026-12-24-踩拍影響過關.md 第 6 節。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const R = require('./risset.js');
const LV = require('./level-troy-final.js');
const B = require('./feat-beatflow.js');
const { PAGE_T } = require('../../tools/telemetry/feet-player.js');
const K = R.T, DT = 1 / 60;

/** 試驗場場景＋整關的開關；衛兵預設放倒，只看步子。 */
function lab(T, keepGuard) {
  const g = R.createLevel({ seed: 1, level: R.resolveLevel(LV), lab: 'flow', T: Object.assign({}, PAGE_T, { FLOW_MODE: false, FAR_MODE: false }, T) });
  g.step(0, {});
  if (!keepGuard) for (const q of g.guards) { q.state = 'down'; q.active = false; }
  g.t = 0; g.foot = 'R'; g.lastAt = -9; g.drain();
  return g;
}
/** 走到第一個符合的時刻踩一步，回傳那一步的事件。on = 要踩在拍上嗎；min = 離上一步至少幾秒；same = 同一隻腳。 */
function step(g, on, { min = 0.3, same = false } = {}) {
  for (let k = 0; k < 60 * 30; k++) {
    g.t += DT;
    const fire = g.t - g.lastAt >= min && !g.cycle.blind && R.stepMasked(g.t, g) === on;
    if (fire) { if (!same) g.foot = g.foot === 'L' ? 'R' : 'L'; g.lastAt = g.t; }
    g.step(g.t, fire ? { mx: 1, mz: 0, foot: g.foot, footAt: g.t } : {});
    const out = g.drain(), e = out.find((o) => o.a === 'step_masked' || o.a === 'step_loud');
    if (fire) { assert.ok(e, '踩了一步要有腳步事件'); e.events = out; return e; }
  }
  throw new Error('等不到可以踩的時刻');
}
const base = (g) => K.STRIDE_LEN * Math.min(K.FEET_LEN_MAX, Math.max(K.FEET_LEN_MIN, Math.sqrt((g.feet.gap == null ? K.FEET_REF_GAP : g.feet.gap) / K.FEET_REF_GAP)));
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m || ''} ${a} ≠ ${b}`);

test('甲：連踩準三步到 3 層、第四步停在 3；步長依層變大；層變才發 flow 事件', () => {
  const g = lab({ FLOW_MODE: true });
  for (const [lv, ev] of [[1, 1], [2, 1], [3, 1], [3, 0]]) {
    const e = step(g, true);
    assert.equal(g.flow, lv); assert.equal(e.flow, lv);
    near(e.len, base(g) * K.FLOW_LEN[lv], '步長');
    const f = e.events.filter((o) => o.a === 'flow');
    assert.equal(f.length, ev); if (ev) assert.deepEqual([f[0].level, f[0].prev, f[0].why], [lv, lv - 1, 'hit']);
  }
});

test('甲：踩歪掉一層而且那一步變短；同腳連踩、亂按歸零', () => {
  const g = lab({ FLOW_MODE: true });
  for (let i = 0; i < 3; i++) step(g, true);
  const e = step(g, false);
  assert.equal(g.flow, 2); near(e.len, base(g) * K.FLOW_LEN[2] * K.FLOW_MISS_LEN);
  step(g, true); assert.equal(g.flow, 3);
  step(g, true, { same: true }); assert.equal(g.flow, 0, '同腳連踩');
  for (let i = 0; i < 3; i++) step(g, true);
  const m = step(g, false, { min: 0.05 });
  assert.ok(m.mash); assert.equal(g.flow, 0, '亂按');
});

test('甲：站著、屏息不掉層；重來歸零', () => {
  const g = lab({ FLOW_MODE: true });
  for (let i = 0; i < 2; i++) step(g, true);
  for (let i = 0; i < 240; i++) { g.t += DT; g.step(g.t, i > 120 ? { breath: true } : {}); }
  assert.equal(g.flow, 2);
  g.retry(); assert.equal(g.flow, 0); assert.equal(g.missRun, 0);
});

test('甲乙：被追時凍結，步長和沒開一樣，也不帶聲音半徑', () => {
  const g = lab({ FLOW_MODE: true, FAR_MODE: true }, true);
  for (let i = 0; i < 2; i++) step(g, true);
  const id = g.guards.find((q) => q.active).id;
  g.forceHunt(id); assert.ok(g.hunted);
  for (const on of [false, true, false]) { const e = step(g, on); near(e.len, base(g)); assert.equal(e.r, undefined); }
  assert.equal(g.flow, 2); assert.equal(g.missRun, 0);
});

test('乙：連續踩歪傳 4、7、10、13、13 公尺；踩準一步或停 1.2 秒回到 4；亂按取下一級；步長不變', () => {
  const g = lab({ FAR_MODE: true });
  for (const r of [4, 7, 10, 13, 13]) { const e = step(g, false); assert.equal(e.r, r); near(e.len, base(g)); assert.equal(e.flow, undefined); }
  assert.equal(step(g, true).r, undefined); assert.equal(g.missRun, 0);
  assert.equal(step(g, false).r, 4);
  assert.equal(step(g, false).r, 7);
  assert.equal(step(g, false, { min: K.FEET_RESET + 0.05 }).r, 4, '停久了重算');
  const m = step(g, false, { min: 0.05 });
  assert.ok(m.mash); assert.equal(m.r, 10, '第二步踩歪又是亂按：7 的下一級');
});

test('乙：9 公尺外背對的衛兵，沒開聽不到亂踩，開了會起疑；照拍踩兩種都聽不到', () => {
  const run = (FAR_MODE, on) => {
    const g = lab({ FAR_MODE }, true), q = g.guards.find((o) => o.active), x0 = g.player.x, z0 = g.player.z; let top = 0;
    assert.ok(Math.abs(Math.hypot(q.x - x0, q.z - z0) - 9) < 1e-9);
    for (let i = 0; i < 10; i++) { g.player.x = x0; g.player.z = z0; g.player.slide = null; step(g, on); top = Math.max(top, q.susp, q.state === 'patrol' ? 0 : 1); }
    return top;
  };
  assert.equal(run(false, false), 0); assert.equal(run(true, true), 0);
  assert.ok(run(true, false) >= 1, '亂踩要引起衛兵注意');
});

test('狂按不會比照拍踩快：每秒 3～12 下都至少慢兩成（第 4 區直線、沒有衛兵）', () => {
  const raw = JSON.parse(JSON.stringify(LV)); raw.guards = [];
  const level = R.resolveLevel(raw), st = level.zones[4].start;
  const speed = (hz) => {
    const g = R.createLevel({ seed: 1, level, startZone: 4, T: Object.assign({}, PAGE_T, { FLOW_MODE: true }) });
    let t = 0, last = -9, foot = 'L', D = 0; g.step(0, {});
    while (t < 40) {
      t += DT; const hit = hz ? t - last >= 1 / hz : t - last >= 0.3 && !g.cycle.blind && R.stepMasked(t - 0.04, g) && R.stepMasked(t + 0.04, g);
      if (hit) { last = t; foot = foot === 'L' ? 'R' : 'L'; }
      g.step(t, hit ? { mx: 1, foot, footAt: t } : {});
      for (const e of g.drain()) if (e.len) D += e.len;
      g.player.x = st.x; g.player.z = st.z;
    }
    return D / 40;
  };
  const good = speed(0);
  for (const hz of [3, 4, 6, 8, 10, 12]) { const v = speed(hz); assert.ok(v < good * 0.8, `每秒 ${hz} 下 ${v.toFixed(2)}，照拍 ${good.toFixed(2)}`); }
});

test('按住自動走（不是左右腳）：合拍層固定在 1，步長照舊，不會累積', () => {
  const T = { FEET_MODE: false, STEP_MODE: 'stride', MANUAL_TRIGGER: 'circle' };
  const walk = (FLOW_MODE) => {
    const g = lab(Object.assign({ FLOW_MODE }, T)); let t = 0, seen = new Set();
    for (let i = 0; i < 60 * 5; i++) { t += DT; g.step(t, { mx: 1, mz: 0 }); if (i > 120) seen.add(g.flow); }
    return { x: g.player.x, seen: [...seen] };
  };
  const a = walk(false), b = walk(true);
  assert.deepEqual(b.seen, [1]);
  assert.ok(Math.abs(a.x - b.x) <= K.STRIDE_LEN * 0.4 + 1e-9, '只有起步那一步可能不同');
});

test('預設關：規則常數、頁面都不開；步長照舊，事件不多帶欄位', () => {
  assert.equal(K.FLOW_MODE, false); assert.equal(K.FAR_MODE, false);
  const g = lab({});
  for (const on of [true, true, false, false, false]) { const e = step(g, on); near(e.len, base(g)); assert.ok(!('flow' in e) && !('r' in e) && !('missRun' in e)); }
  assert.equal(g.flow, 0); assert.equal(g.missRun, 0);
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  assert.match(html, /const bq = URLQ\.get\('beat'\) \|\| \(LAB === 'flow' \? 'both' : ''\)/);
});

test('補畫的橘線：只在超過平常距離時出現，從平常的邊緣接到真的傳得到的地方', () => {
  const far = B._t.farRing, ev = (o) => Object.assign({ type: 'sfx', a: 'step_loud' }, o);
  assert.equal(far(ev({}), K), null); assert.equal(far(ev({ r: 4 }), K), null);
  assert.deepEqual(far(ev({ r: 10 }), K), { from: 4, to: 10 });
  assert.deepEqual(far(ev({ r: 13, mash: true }), K), { from: K.MANUAL_MASH_R, to: 13 });
});

test('較寬容版（?beat=soft）：踩歪那步 0.8 倍，前兩步照平常距離、第三步才傳遠；原來的數值沒動', () => {
  const { SOFT } = require('./feat-beatflow.js');
  assert.equal(K.FLOW_MISS_LEN, 0.6); assert.deepEqual(K.FAR_R, [4, 7, 10, 13]);
  assert.equal(SOFT.FLOW_MISS_LEN, 0.8); assert.deepEqual(SOFT.FAR_R, [K.MANUAL_STEP_R, K.MANUAL_STEP_R, 7, 10, 13]);
  assert.ok(SOFT.FLOW_MISS_LEN < 1, '踩歪仍比平常短');
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  assert.match(html, /if \(bq === 'soft' \|\| bq === 'road'\) Object\.assign\(opts\.T, TroyFeatures\.beatflow\.SOFT\)/);
});

/** 找一聲前後都空得夠開的鼓，在它前後 d1、d2 秒各踩一步，回傳兩步的事件。 */
function twoSteps(T, d1, d2) {
  const g = lab(T); let b = null, prev = null;
  for (let k = 0; k < 60 * 30 && !(prev && g.t >= b + d2); k++) {
    g.t += DT;
    if (b == null) {
      const bs = R.beatsBetween(g.t - 0.6, g.t + 1.2, g, { minGain: K.MASK_GAIN }).map((o) => o.t), c = bs.find((x) => x > g.t + 0.35);
      if (!g.cycle.blind && c != null && bs.every((x) => x === c || Math.abs(x - c) > 0.5)) b = c;
    }
    const at = b == null ? null : !prev ? b + d1 : b + d2, fire = at != null && g.t >= at;
    if (fire) g.foot = g.foot === 'L' ? 'R' : 'L';
    g.step(g.t, fire ? { mx: 1, mz: 0, foot: g.foot, footAt: at } : {});
    const e = g.drain().find((o) => o.a === 'step_masked' || o.a === 'step_loud');
    if (fire) { assert.ok(e); if (prev) return [prev, e, g]; prev = e; }
  }
  throw new Error('找不到空得夠開的鼓');
}
test('一聲鼓只算一步（?one=1）：同一聲的第二步當亂按；先踩歪再踩準不罰；沒開時照舊', () => {
  const T = { FLOW_MODE: true, FAR_MODE: true };
  let [a, b, g] = twoSteps(Object.assign({ ONE_MODE: true }, T), -0.06, 0.23);
  assert.equal(a.a, 'step_masked'); assert.equal(b.a, 'step_loud'); assert.ok(b.mash); assert.ok(g.feet.dup); assert.equal(g.flow, 0);
  [a, b] = twoSteps(T, -0.06, 0.23);
  assert.equal(b.a, 'step_loud'); assert.ok(!b.mash, '沒開：只是踩歪');
  [a, b, g] = twoSteps(Object.assign({ ONE_MODE: true }, T), -0.23, 0.06);
  assert.equal(a.a, 'step_loud'); assert.equal(b.a, 'step_masked'); assert.ok(!g.feet.dup, '那聲鼓還沒用掉');
  assert.equal(K.ONE_MODE, false);
  assert.match(fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8'), /if \(URLQ\.get\('one'\) === '1'\) opts\.T\.ONE_MODE = true;/);
});
