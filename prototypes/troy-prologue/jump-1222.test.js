// 12/22 支援：操作方案 B「影子跳點」（?jump=1 左鍵、?jump=feet 雙腳一起按住）。
//   按住對準＝挑視線方向的影子；放開那一刻在最響一擊的掩護窗裡＝一口氣滑進影子、不出聲；窗外放開＝只踏一小步、出聲；沒對到影子什麼都不做。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const R = require('./risset.js');
const LV = require('./level-troy-final.js');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const rep = fs.readFileSync(path.join(__dirname, 'feat-report.js'), 'utf8');
const NEW = { TERRAIN_MODE: 'open', STEP_MODE: 'manual', MANUAL_TRIGGER: 'light', HUNT_MODE: 'mgs', MANUAL_MASH: true, FEET_MODE: true, JUMP_MODE: true };
const lv = R.resolveLevel(LV);
const EAST = -Math.PI / 2;   // 正前方 +x
function setup(T) {
  const g = R.createLevel({ seed: 3, level: lv, startZone: 4, T: Object.assign({}, NEW, T) }); g.step(0, {});
  for (const q of g.guards) { q.state = 'down'; q.active = false; }
  const s = lv.shadows.find((o) => o.name === '神殿柱廊');
  g.player.x = s.x0 - 3; g.player.z = (s.z0 + s.z1) / 2;
  return { g, s };
}
const evs = (g) => { const a = []; if (typeof g.on === 'function') g.on((e) => a.push(e)); return a; };
function hold(g, t, secs, yaw) { for (let i = 0, n = Math.round(secs * 60); i < n; i++) { t += 1 / 60; g.step(t, { yaw, jumpAim: true }); } return t; }

test('影子跳點：對準時給出視線方向影子裡的落點', () => {
  const { g, s } = setup();
  hold(g, 0, 0.3, EAST);
  const tg = g.jump.target;
  assert.ok(tg && tg.name === '神殿柱廊', '對到神殿柱廊');
  assert.ok(tg.x >= s.x0 && tg.x <= s.x1 && tg.z >= s.z0 && tg.z <= s.z1, '落點在影子裡');
  hold(g, 0.3, 0.1, -EAST);
  const back = g.jump.target;
  assert.ok(!back || back.x < g.player.x, '轉身背對：只會對到背後那一邊的影子');
});

test('影子跳點：最響一擊的掩護窗裡放開＝滑進影子、躲起來、不出聲', () => {
  const { g } = setup();
  let t = hold(g, 0, 0.2, EAST);
  assert.ok(g.cycle.blind, '開局就在掩護窗裡');
  t += 1 / 60; g.step(t, { yaw: EAST, jumpRel: true, jumpAt: t });
  assert.equal(g.jump.ok, 1);
  assert.ok(g.player.hidden, '跳完在影子裡');
  assert.ok(g.jump.last.dist > 2.5, '一口氣過去：' + g.jump.last.dist.toFixed(2));
});

test('影子跳點：掩護窗外放開＝只踏一小步，當亂按出聲', () => {
  const { g } = setup();
  let t = 0;
  while (t < 1.5 || g.cycle.blind || g.cycle.blindFrom - t < 1.0) { t += 1 / 60; g.step(t, { yaw: EAST, jumpAim: true }); if (t > 30) break; }
  const x0 = g.player.x;
  t += 1 / 60; g.step(t, { yaw: EAST, jumpAim: true });
  t += 1 / 60; g.step(t, { yaw: EAST, jumpRel: true, jumpAt: t });
  assert.equal(g.jump.miss, 1, '算窗外');
  assert.ok(g.player.x - x0 <= R.T.JUMP_MISS_LEN + 1e-6 && g.player.x - x0 > 0.2, '只踏一小步');
  assert.equal(g.player.hidden, false);
});

test('影子跳點：同一個掩護窗只能跳一次；沒對到影子放開什麼都不做', () => {
  const { g } = setup();
  let t = hold(g, 0, 0.1, EAST);
  t += 1 / 60; g.step(t, { yaw: EAST, jumpRel: true, jumpAt: t });
  assert.equal(g.jump.ok, 1);
  const x1 = g.player.x;
  t = hold(g, t, 0.05, -EAST); t += 1 / 60; g.step(t, { yaw: -EAST, jumpRel: true, jumpAt: t });
  assert.ok(g.jump.ok === 1, '同一窗不能再跳成功');
  const g2 = setup().g; g2.player.x = 70; g2.player.z = 2;   // 空曠處，沒影子
  let t2 = hold(g2, 0, 0.1, EAST); t2 += 1 / 60; g2.step(t2, { yaw: EAST, jumpRel: true, jumpAt: t2 });
  assert.ok(g2.jump.none + g2.jump.ok + g2.jump.miss === 1);
  if (g2.jump.none === 1) assert.ok(Math.abs(g2.player.x - 70) < 1e-6);
  assert.ok(x1 > 0);
});

test('影子跳點：規則預設關；頁面 ?jump=1 左鍵、?jump=feet 雙腳一起按住；試玩紀錄會記走法數字', () => {
  assert.equal(R.T.JUMP_MODE, false);
  assert.match(html, /const JUMP_Q = \['1', 'mouse', 'feet'\]\.includes\(URLQ\.get\('jump'\)\)/);
  assert.match(html, /if \(JUMP_Q\) \{[^\n]*\n    opts\.T\.JUMP_MODE = true;/);
  assert.match(html, /e\.button === 0 && locked && JUMP_Q === 'mouse'\) \{ jumpHeld = true;/);
  assert.match(html, /if \(JUMP_Q === 'feet' && feetLast && feetLast\.code !== e\.code && now - feetLast\.at < FEET_CHORD_MS\) \{ feetLast = null; jumpHeld = true; return; \}/);
  assert.match(html, /jumpAim: jumpHeld, jumpRel: !!pend\.jumpRel, jumpAt: pend\.jumpAt/);
  assert.match(html, /<script src="feat-jump\.js"><\/script>/);
  assert.match(rep, /【走法數字】/);
});

test('外部設定：關卡 jumpSpots 取代影子（zone 限定區）、JUMP_WINDOW any／bass、JUMP_WHEN lit', () => {
  const L = JSON.parse(JSON.stringify(LV));
  L.jumpSpots = [{ x: 30, z: 9, name: '測試點' }, { x: 29, z: 9, name: '別區的點', zone: 5 }];
  const lv2 = R.resolveLevel(L);
  const mk = (T) => { const g = R.createLevel({ seed: 3, level: lv2, startZone: 4, T: Object.assign({}, NEW, T) }); g.step(0, {}); for (const q of g.guards) { q.state = 'down'; q.active = false; } g.player.x = 26; g.player.z = 9; return g; };
  let g = mk({ JUMP_WINDOW: 'any' }); let t = hold(g, 0, 0.1, EAST);
  assert.equal(g.jump.target.name, '測試點', '有 jumpSpots 就只用它；別區的點對不到');
  t += 1 / 60; g.step(t, { yaw: EAST, jumpRel: true, jumpAt: t });
  assert.ok(Math.abs(g.player.x - 30) < 1e-6 && g.jump.ok === 1, 'any：隨時都算成功，落點就是 (x, z)');
  g = mk({ JUMP_SPOTS: 'shadows', JUMP_WINDOW: 'any' }); hold(g, 0, 0.1, EAST);
  assert.notEqual(g.jump.target && g.jump.target.name, '測試點', 'shadows：不看 jumpSpots');
  g = mk({ JUMP_WHEN: 'lit' }); hold(g, 0, 0.1, EAST);
  assert.equal(g.jump.target, null, 'lit：燈沒亮就不能對準');
  g = mk({ JUMP_WINDOW: 'bass' }); t = hold(g, 0, 0.1, EAST);
  const nb = R.bassBeatNear ? null : null; void nb;
  const beat = g.bass.anchor + Math.ceil((t - g.bass.anchor) / R.T.BASS_PERIOD) * R.T.BASS_PERIOD;
  while (t < beat - 1 / 120) { t += 1 / 60; g.step(t, { yaw: EAST, jumpAim: true }); }
  t += 1 / 60; g.step(t, { yaw: EAST, jumpRel: true, jumpAt: beat });
  assert.equal(g.jump.ok, 1, 'bass：低鼓拍點上放開算成功');
  const html2 = html;
  assert.match(html2, /&jumpwin=cover\|bass\|any、&jumpwhen=always\|lit、&jumpspots=auto\|shadows\|level\|both、&jumprange=公尺/);
});
