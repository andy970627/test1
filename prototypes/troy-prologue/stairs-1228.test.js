// 12/28 走不完的階梯試驗場（feat-stairs.js 上半的純邏輯；?stairs=1）。用整關的規則開關跑，只有踩步的時機是程式決定的。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const R = require('./risset.js');
const S = require('./feat-stairs.js');
const T = { TERRAIN_MODE: 'open', STEP_MODE: 'manual', MANUAL_TRIGGER: 'light', HUNT_MODE: 'mgs', HOP_MODE: true, HOP_HUNT_ONLY: true, MANUAL_MASH: true, GATE_MODE: 'hits',
  HUNT_NO_RUN: true, HUNT_HOLD_WALK: true, GUARD_NAV: true, CONTACT_MODE: 'mix', FEET_MODE: true, COVER_MODE: true };
const YAW = -Math.PI / 2, DT = 1 / 60;
const make = (opts, more) => { const g = R.createLevel({ seed: 3, level: R.resolveLevel(S.makeLevel()), startZone: 1, T: Object.assign({}, T, more) }); return { g, st: S.attach(g, opts) }; };
/** 跑到 secs 秒或走出去；plan(g, st, t) 回 'step'｜'dash'｜null。踩步左右輪流。 */
function run({ g, st }, secs, plan, watch) {
  let t = 0, foot = 'L', lastStep = -9;
  while (t < secs && !(st.out && !watch)) {
    t += DT; const inp = { yaw: YAW, mx: 0, mz: 0, actAt: t }, a = plan(g, st, t, t - lastStep);
    if (a === 'step') { inp.foot = foot; inp.footAt = t; foot = foot === 'L' ? 'R' : 'L'; lastStep = t; } else if (a === 'dash') inp.dash = true;
    g.step(t, inp); if (watch) watch(t); g.out.length = 0;
  }
  return t;
}
const toDoor = (g) => S.doorX(S.doorsPassed(g.player.x)) - g.player.x;
const march = (gap) => (g, st, t, since) => (since >= gap ? 'step' : null);
/** 走到門前站住，等最響的那一下再跨。 */
const waiter = (how) => (g, st, t, since) => (toDoor(g) > 0.95 ? (since >= 0.5 ? 'step' : null) : g.cycle.blind && since >= 0.3 ? how : null);

test('地圖通過規則的關卡檢查，起點離第一扇門幾步遠', () => {
  const { g } = make(); g.step(0, { yaw: YAW });
  assert.equal(g.phase, 'play'); assert.equal(g.zone, 1); assert.equal(g.level.zones[1].name, '走不完的階梯');
  assert.ok(toDoor(g) > 4 && toDoor(g) < S.G.P);
});
test('避開最響的那一下，走再久都出不去', () => {
  const G = make();
  run(G, 300, (g, st, t, since) => {      // 門前等最響一擊過了一會兒才跨
    if (toDoor(g) > 0.95) return since >= 0.5 ? 'step' : null;
    const lead = g.cycle.blind ? 0 : g.cycle.blindFrom - t; return lead > 2 && t - g.cycle.start > 1.2 && since >= 0.5 ? 'step' : null;
  });
  assert.equal(G.st.out, null); assert.ok(G.st.laps >= 15, '白走 ' + G.st.laps + ' 段');
});
for (const how of ['step', 'dash']) test('走到門前等最響的那一下再跨（' + how + '），第一次就走得出去', () => {
  const G = make(); run(G, 60, waiter(how));
  assert.ok(G.st.out, '沒走出去'); assert.equal(G.st.laps, 0); assert.ok(G.st.out.secs < 30, G.st.out.secs.toFixed(1)); assert.equal(G.st.last.by, how);
});
test('最響一擊的時間讀規則：一圈改成 6 秒或 20 秒，照樣走得出去', () => {
  for (const c of [6, 20]) { const G = make({}, { CYCLE_FAR: c, CYCLE: c }); run(G, 90, waiter('step')); assert.ok(G.st.out, '一圈 ' + c); }
  const src = fs.readFileSync(path.join(__dirname, 'feat-stairs.js'), 'utf8');
  assert.ok(!/CYCLE_FAR|BASS_PERIOD|BLIND_LEN/.test(src), '不直接用一圈長度的常數');
});
test('只認大衝：踩步時機對也不算，大衝才算', () => {
  const a = make({ dashOnly: true }); run(a, 60, waiter('step')); assert.equal(a.st.out, null); assert.ok(a.st.tries.some((q) => q.inWin && !q.ok));
  const b = make({ dashOnly: true }); run(b, 60, waiter('dash')); assert.ok(b.st.out);
});
test('沒有傳送：位置每一幀最多一次大衝的距離，鏡頭高度跟著坡走不跳', () => {
  const G = make(); let x = G.g.player.x, y = null, mx = 0, my = 0, back = 0;
  run(G, 120, march(0.5), () => { const p = G.g.player; const d = p.x - x; mx = Math.max(mx, Math.abs(d)); back = Math.min(back, d); if (y != null) my = Math.max(my, Math.abs(p.floorY - y)); x = p.x; y = p.floorY; });
  assert.ok(back > -1e-6 || G.st.out, '從不往回跳'); assert.ok(mx < 0.35, '一幀最多 ' + mx.toFixed(2)); assert.ok(my < 0.15, '高度一幀最多 ' + my.toFixed(3));
});
test('每一段都一樣：高度差剛好一段，形狀的週期接得起來', () => {
  for (let u = 0; u < S.G.P; u += 0.13) assert.ok(Math.abs(S.floorAt(41 * S.G.P + u) - S.floorAt(40 * S.G.P + u) - S.G.H) < 1e-9);
  assert.ok(Math.abs(S.floorAt(41 * S.G.P - 1e-7) - S.floorAt(41 * S.G.P)) < 1e-6);
});
test('鼓只升不降，走出去就放掉；關掉就照規則原本的', () => {
  const G = make(); let hi = 0; const plan = (g, st, t, since) => (st.laps < 4 ? (g.cycle.blind || g.cycle.blindFrom - t < 0.7 || t - g.cycle.start < 1.2) && toDoor(g) < 0.95 ? null : march(0.5)(g, st, t, since) : waiter('step')(g, st, t, since));
  run(G, 200, plan, () => { if (!G.st.out && G.st.laps) { assert.ok(G.g.drive >= hi - 1e-9, '降了'); hi = Math.max(hi, G.g.T.DRIVE_MIN + G.st.up); } });
  assert.ok(G.st.out && G.st.out.laps === 4); assert.ok(hi > 0.8, '最急 ' + hi); assert.ok(G.g.drive < 0.5, '出去後 ' + G.g.drive);
});
test('走出去之後停在露台上，回頭也退不過那扇門', () => {
  const G = make(); run(G, 120, (g, st, t, s) => (st.out ? march(0.5)(g, st, t, s) : waiter('step')(g, st, t, s)), () => {});
  const top = S.terraceX(G.st.out.door); assert.ok(G.g.player.x > top && G.g.player.x < top + S.TER.LEN, '在露台上');
  G.g.player.x = S.doorX(G.st.out.door) - 3; G.g.step(121, { yaw: YAW }); assert.ok(G.g.player.x >= S.doorX(G.st.out.door));
});
test('不聽鼓一路亂走：每跨一次門只有少數會碰巧走出去', () => {
  let pass = 0, n = 0;
  for (let k = 0; k < 40; k++) { const G = make(); const wait = k * 0.31, step = march(0.42 + 0.01 * (k % 17)); run(G, 120, (g, st, t, s) => (t < wait ? null : step(g, st, t, s))); n += G.st.tries.length; pass += G.st.out ? 1 : 0; }
  assert.ok(pass / n < 0.15, (pass / n * 100).toFixed(1) + '%');
  console.log('碰巧走出去：每跨一次門 ' + (pass / n * 100).toFixed(1) + '%（' + pass + '／' + n + '）');
});
test('沒帶 ?stairs=1 時頁面完全不動：不換地圖、不登記功能', () => {
  const vm = require('vm'), w = { TROY_Q: new URLSearchParams('map=final'), TroyLevelFinal: 'keep' }; w.window = w;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'feat-stairs.js'), 'utf8'), { window: w });
  assert.equal(w.TroyLevelFinal, 'keep'); assert.ok(!w.TroyFeatures || !w.TroyFeatures.stairs);
});
