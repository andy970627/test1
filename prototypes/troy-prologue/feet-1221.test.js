// 12/21 支援：操作方案 A「左右腳」（?ctl=feet）與「被衛兵發現後不能動」修正（HUNT_HOLD_WALK）。
//   左右腳：F 左、J 右輪流按一下＝一步；同一腳連踩＝踩錯腳（亂按，出聲、步子短）；步長看離上一步多久；方向鍵只管方向。
//   不能動：燈號自己踩＋被追不能跑疊在一起，被追時按住 W 兩秒只走 0.9 公尺；修後按住照拍子走，仍跑不贏追兵。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const R = require('./risset.js');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const nav = fs.readFileSync(path.join(__dirname, '..', 'nav.js'), 'utf8');
// 12/23 擋路衛兵：這份測試的場景照衛兵原本的位置寫（g4a 在北邊 (38～46, 6)），所以套回關卡檔的 guardsOld
const LV = JSON.parse(JSON.stringify(require('./level-troy-final.js')));
for (const q of LV.guards) if (LV.guardsOld && LV.guardsOld[q.id]) { delete q.yaw; Object.assign(q, LV.guardsOld[q.id]); }
const NEW = { TERRAIN_MODE: 'open', STEP_MODE: 'manual', MANUAL_TRIGGER: 'light', HUNT_MODE: 'mgs', HOP_MODE: true, HOP_HUNT_ONLY: true, MANUAL_MASH: true, GATE_MODE: 'hits', HUNT_NO_RUN: true };
const lone = (T, keep) => {
  const g = R.createLevel({ seed: 1, level: R.resolveLevel(LV), startZone: 4, T: Object.assign({}, NEW, { REFLEX_MAX: 0 }, T) }); g.step(0, {});
  for (const q of g.guards) if (q.id !== keep) { q.state = 'down'; q.active = false; }
  g.player.x = 38; g.player.z = 12; return g;
};
const run = (g, t0, secs, inp) => { let t = t0; for (let i = 0, n = Math.round(secs * 60); i < n; i++) { t += 1 / 60; g.step(t, typeof inp === 'function' ? inp(t, i) : inp); } return t; };

test('不能動：被追時按住 W，修前兩秒只走一步（0.9 公尺），修後照拍子走', () => {
  const moved = (hold) => { const g = lone({ HUNT_HOLD_WALK: hold }, 'g4a'); g.forceHunt('g4a'); const x0 = g.player.x; run(g, 0, 2, { mx: 1, mz: 0 }); return g.player.x - x0; };
  const before = moved(false), after = moved(true);
  assert.ok(before < 1.0, '修前 ' + before.toFixed(2));
  assert.ok(after > 3, '修後 ' + after.toFixed(2));
  assert.match(html, /if \(URLQ\.get\('huntwalk'\) !== 'old'\) opts\.T\.HUNT_HOLD_WALK = true;/, '整關預設開，?huntwalk=old 退回');
});

test('不能動：修後仍跑不贏追兵（空曠街上追兵在背後 2 公尺，按住 W 一路走會被抓）', () => {
  const L = JSON.parse(JSON.stringify(LV));
  L.walls = L.walls.filter((w) => /界|城門牆/.test(w.name)); L.shadows = []; L.guards = L.guards.filter((q) => q.id === 'g4a');
  const g = R.createLevel({ seed: 1, level: R.resolveLevel(L), startZone: 4, T: Object.assign({}, NEW, { REFLEX_MAX: 0, HUNT_HOLD_WALK: true }) }); g.step(0, {});
  const q = g.guards[0]; g.player.x = 20; g.player.z = 15; q.x = 18; q.z = 15; q.route = [{ x: 18, z: 15 }];
  g.forceHunt('g4a');
  let t = 0; while (t < 12 && g.phase === 'play') { t += 1 / 60; g.step(t, { mx: 1, mz: 0 }); }
  assert.equal(g.phase, 'fail', '走路追得上');
});

test('不能動：沒被追時，自己踩的範圍裡照舊一步一步踩（按住不會自己走）', () => {
  const g = lone({ HUNT_HOLD_WALK: true, MANUAL_TRIGGER: 'circle' }, 'g4a'); const q = g.guards.find((o) => o.id === 'g4a');
  q.x = g.player.x - 2; q.z = g.player.z; q.yaw = Math.PI / 2; q.route = [{ x: q.x, z: q.z }];   // 背對你站在 2 公尺外：在「自己踩」的圈裡，但沒發現你
  const x0 = g.player.x; run(g, 0, 2, { mx: 1, mz: 0 });
  assert.ok(!g.hunted && g.player.x - x0 < 1.0, '按住只走一步：' + (g.player.x - x0).toFixed(2));
});

// 左右腳：不放衛兵，只看步子
const feetLevel = () => { const g = R.createLevel({ seed: 2, level: R.resolveLevel(LV), startZone: 4, T: Object.assign({}, NEW, { FEET_MODE: true }) }); g.step(0, {}); for (const q of g.guards) { q.state = 'down'; q.active = false; } g.player.x = 38; g.player.z = 12; return g; };
const press = (g, t, foot, extra) => g.step(t, Object.assign({ foot, footAt: t, yaw: -Math.PI / 2 }, extra));   // yaw −π/2：正前方是 +x

test('左右腳：按住方向鍵不會自己走，只有腳鍵出步', () => {
  const g = feetLevel(), x0 = g.player.x;
  run(g, 0, 1.5, { mx: 1, mz: 0 });
  assert.ok(Math.abs(g.player.x - x0) < 1e-6, '只按方向鍵不動');
  let t = 1.5; press(g, t += 1 / 60, 'L', { mx: 1, mz: 0 }); t = run(g, t, 0.4, { mx: 1, mz: 0 });
  assert.ok(g.player.x - x0 > 0.5, '踩一下就走一步');
  assert.equal(g.feet.n, 1);
});

test('左右腳：沒按方向鍵就朝鏡頭正前方走', () => {
  const g = feetLevel(), x0 = g.player.x, z0 = g.player.z;
  press(g, 1 / 60, 'L'); run(g, 1 / 60, 0.4, { yaw: -Math.PI / 2 });
  assert.ok(g.player.x - x0 > 0.5 && Math.abs(g.player.z - z0) < 0.05, '往 +x：' + (g.player.x - x0).toFixed(2));
});

test('左右腳：同一腳連踩＝踩錯腳（亂按、出聲、步子短）；左右輪流不會', () => {
  const evs = [];
  const g = feetLevel(); g.on && g.on((e) => evs.push(e));
  let t = 0;
  press(g, t += 0.05, 'L'); t = run(g, t, 0.5, {});
  press(g, t += 1 / 60, 'L'); t = run(g, t, 0.5, {});
  assert.equal(g.feet.stumble, 1, '同腳連踩算踩錯');
  press(g, t += 1 / 60, 'R'); run(g, t, 0.5, {});
  assert.equal(g.feet.stumble, 1, '換腳不算');
  assert.equal(g.feet.n, 3);
});

test('左右腳：踩得越密步子越碎、隔久一點步子越大；停太久重新起步回到正常步長', () => {
  const lenAt = (gap) => { const g = feetLevel(); let t = 0.05; press(g, t, 'L'); t = run(g, t, gap - 1 / 60, {}); press(g, t += 1 / 60, 'R'); return g.feet.len; };
  const K = R.T, a = lenAt(0.25), b = lenAt(0.5), c = lenAt(1.0), d = lenAt(2.0);
  assert.ok(a < b && b < c, '碎步 ' + a.toFixed(2) + ' < ' + b.toFixed(2) + ' < 大步 ' + c.toFixed(2));
  assert.ok(Math.abs(d - K.STRIDE_LEN) < 1e-9, '停太久重新起步');
  assert.ok(c <= K.STRIDE_LEN * K.FEET_LEN_MAX + 1e-9 && a >= K.STRIDE_LEN * K.FEET_LEN_MIN * K.MANUAL_MASH_LEN_MUL - 1e-9);
});

test('左右腳：規則預設關、頁面整關預設開（12/22，?ctl=old 退回）；F 左 J 右、兩鍵一起＝衝刺', () => {
  assert.equal(R.T.FEET_MODE, false);
  assert.equal(R.T.HUNT_HOLD_WALK, false);
  assert.match(html, /const FEET_Q = URLQ\.get\('ctl'\) === 'feet' \|\| \(URLQ\.get\('ctl'\) !== 'old' && !URLQ\.get\('lab'\)/);
  assert.match(html, /const FEET_KEYS = .* : \{ KeyF: 'L', KeyJ: 'R' \}, FEET_CHORD_MS = 70;/, '沒帶 ?keys 時仍是 F、J（12/22 按鍵試玩版）');
  assert.match(html, /now - feetLast\.at < FEET_CHORD_MS\) \{ pend\.dash = true;/);
  assert.match(html, /foot: pend\.foot \|\| null, footAt: pend\.footAt/);
});

test('回總入口：nav.js 有總入口就加左下角按鈕和反斜線鍵（最先收，遊戲擋不到）；總入口自己不加', () => {
  assert.match(nav, /var QUICK_KEY = 'Backslash';/);
  assert.match(nav, /if \(!hub \|\| samePage\(hub, location\.href\)\) return;/);
  assert.match(nav, /\n  if \(g\.addEventListener\) g\.addEventListener\('keydown'[\s\S]*?go\(hub\);\n  \}, true\);/, '載入時就掛、事件最前面先收');
  assert.match(nav, /if \(g\.ODY_HUB\) \{ try \{ return \{ url: new URL\(g\.ODY_HUB, location\.href\)\.href,/, '打包進總入口時用 ODY_HUB');
  assert.match(html, /body\.demoMode \.odnav-hub/, '展示模式藏起來');
});
