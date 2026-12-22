// 12/22 貼身例外（CONTACT_MODE）：碰到圈、貼臉圈、大衝穿不過人。規則預設關，整關由頁面用 ?contact= 打開。
// 執行：node --test prototypes/troy-prologue/contact-1222.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const R = require('./risset.js');
const LV = () => R.resolveLevel(require('./level-troy-final.js'));
const FULL = { TERRAIN_MODE: 'open', STEP_MODE: 'manual', MANUAL_TRIGGER: 'light', HUNT_MODE: 'mgs' };
// 窄巷（第 5 區）站崗的 g5a：站在 (58, 23)、面朝東；另一名先放倒，只看他
function mk(T) {
  const g = R.createLevel({ level: LV(), startZone: 5, T: Object.assign({}, FULL, T) }); g.step(0, {});
  for (const q of g.guards) if (q.id !== 'g5a') { q.state = 'down'; q.active = false; }
  return g;
}
const G = (g) => g.guards.find((q) => q.id === 'g5a');
function run(g, t0, secs, inp) { let t = t0; const n = Math.round(secs * 60); for (let i = 0; i < n && g.phase === 'play'; i++) { t += 1 / 60; g.step(t, typeof inp === 'function' ? inp(t) : inp); } return t; }
function untilBlind(g, t0) { let t = t0; for (let i = 0; i < 60 * 30 && !g.cycle.blind; i++) { t += 1 / 60; g.step(t, { breath: true }); } assert.ok(g.cycle.blind, '等到最響的一擊'); return t; }

test('預設關：貼著衛兵正面站 1 秒，照舊沒有被抓也沒有被追', () => {
  const g = mk({}); g.player.x = 58.5; g.player.z = 23;
  run(g, 0, 1, { breath: true });
  assert.strictEqual(g.phase, 'play'); assert.notStrictEqual(G(g).state, 'hunted');
});

test('mix：正面碰到當場被抓，原因是撞上衛兵', () => {
  const g = mk({ CONTACT_MODE: 'mix' }); g.player.x = 58.5; g.player.z = 23;
  run(g, 0, 0.1, { breath: true });
  assert.strictEqual(g.phase, 'fail'); assert.strictEqual(g.failCode, 'caught_bump');
  assert.strictEqual(g.failCause, 'bump'); assert.match(g.failLine, /撞上了衛兵/);
});

test('mix：背後碰到，他立刻轉身追，沒有補救拍', () => {
  const g = mk({ CONTACT_MODE: 'mix' }); g.player.x = 57.4; g.player.z = 23;
  run(g, 0, 0.05, { breath: true });
  assert.strictEqual(g.phase, 'play'); assert.strictEqual(G(g).state, 'hunted'); assert.ok(g.hunted);
  assert.ok(!g.reflex, '沒有補救拍');
});

test('fail：背後碰到也當場被抓；hunt：正面碰到是立刻追', () => {
  const a = mk({ CONTACT_MODE: 'fail' }); a.player.x = 57.4; a.player.z = 23; run(a, 0, 0.05, {});
  assert.strictEqual(a.phase, 'fail');
  const b = mk({ CONTACT_MODE: 'hunt' }); b.player.x = 58.5; b.player.z = 23; run(b, 0, 0.05, {});
  assert.strictEqual(b.phase, 'play'); assert.strictEqual(G(b).state, 'hunted');
});

test('碰到圈在最響的一擊、影子裡也照算', () => {
  const g = mk({ CONTACT_MODE: 'mix' }); g.player.x = 54; g.player.z = 26;
  const t = untilBlind(g, 0);
  g.player.x = 58.5; g.player.z = 23; g.step(t + 1 / 60, { breath: true });
  assert.strictEqual(g.phase, 'fail');
});

test('貼臉圈：正面 1.8 公尺被看到，跳過查看直接追；關掉（0）就照舊慢慢起疑', () => {
  const g = mk({ CONTACT_MODE: 'mix' }); g.player.x = 59.8; g.player.z = 23;
  run(g, 0, 1.2, { breath: true });   // 最響的一擊最長 0.6 秒，過了就該看到
  assert.strictEqual(G(g).state, 'hunted'); assert.strictEqual(g.phase, 'play');
  const h = mk({ CONTACT_MODE: 'mix', CONTACT_FACE_R: 0 }); h.player.x = 59.8; h.player.z = 23;
  run(h, 0, 0.3, { breath: true });
  assert.notStrictEqual(G(h).state, 'hunted');
});

test('貼臉圈不看背後：背後 1.2 公尺屏息站著不會被追，最響的一擊照樣能暗殺', () => {
  const g = mk({ CONTACT_MODE: 'mix' }); g.player.x = 56.8; g.player.z = 23;
  let t = run(g, 0, 0.5, { breath: true, crouch: true });
  assert.strictEqual(G(g).state, 'patrol');
  t = untilBlind(g, t);
  g.step(t + 1 / 60, { takedown: true, breath: true });
  assert.strictEqual(G(g).state, 'down', '暗殺成功'); assert.strictEqual(g.phase, 'play'); assert.ok(!g.hunted);
});

test('大衝穿不過人：關著會穿到他前面，開著停在背後的碰到圈', () => {
  for (const mode of ['off', 'mix']) {
    const g = mk({ CONTACT_MODE: mode }); g.player.x = 54; g.player.z = 26;
    const t = untilBlind(g, 0);
    g.player.x = 56.4; g.player.z = 23;
    g.step(t + 1 / 60, { mx: 1, mz: 0, dash: true });
    if (mode === 'off') assert.ok(g.player.x > 58.5, '現況：穿過去了，x ' + g.player.x.toFixed(2));
    else { assert.ok(g.player.x < 58, '停在背後，x ' + g.player.x.toFixed(2)); assert.strictEqual(G(g).state, 'hunted'); }
  }
});
