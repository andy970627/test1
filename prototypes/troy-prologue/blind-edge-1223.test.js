// 執行：node --test prototypes/troy-prologue/blind-edge-1223.test.js
// 12/23：最響一擊前一點點按下的鍵（按鍵時間在空檔開始前、同一下按鍵到空檔開始後那一幀才處理）原本不算數。
//   按鍵時間＝音訊時間扣輸出延遲與校準偏差，一定比處理它的那一幀早；延遲越大（例如藍牙耳機）這段「死角」越長。
//   規則本來就說空檔前 BLIND_LEAD_GRACE 秒內按的照空檔算，只是換到新一圈的那一幀漏判。門閂、衝刺、從背後下手都用同一個判定。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('./risset.js');
const LV = require('./level-troy-final.js');
const T = { COVER_MODE: true, GATE_MODE: 'hits', TERRAIN_MODE: 'open', STEP_MODE: 'manual', MANUAL_TRIGGER: 'light', HUNT_MODE: 'mgs', HOP_MODE: true, HOP_HUNT_ONLY: true,
  HUNT_NO_RUN: true, MANUAL_MASH: true, HUNT_HOLD_WALK: true, CONTACT_MODE: 'mix', FEET_MODE: true, HORSE_MODE: true };

/** 站在門閂旁、衛兵全關掉，走到「剛換到新一圈」的那一幀，回傳 {g, t, dt}：下一步用 t + dt。 */
function atCycleStart() {
  const level = R.resolveLevel(JSON.parse(JSON.stringify(LV)));
  const g = R.createLevel({ seed: 3, level, T, startZone: level.zones.length - 1 });
  let t = 2; g.step(t, {}); if (g.phase === 'intro') g.step(t, { start: true });
  for (const q of g.guards) { q.state = 'down'; q.active = false; }
  g.player.x = level.gate.latch.x - 0.9; g.player.z = level.gate.latch.z;
  const dt = 1 / 60; let i0 = g.cycle.index;
  for (let n = 0; n < 60 * 30; n++) { t += dt; g.step(t, {}); g.drain(); if (g.cycle.index !== i0 && g.cycle.blind) return { g, t, dt }; i0 = g.cycle.index; }
  throw new Error('30 秒內沒等到新的一圈');
}

test('門閂：最響一擊前一點點按 E（按鍵時間早於空檔開始、空檔開始後那一幀才處理）也算一擊', () => {
  for (const early of [0.005, 0.03, 0.1]) {
    const { g, t, dt } = atCycleStart();
    assert.equal(g.gate.hits, 0);
    g.step(t + dt, { takedown: true, actAt: t - dt - early });   // 前一幀還沒換圈，所以 t − dt − early 一定在空檔開始之前
    assert.equal(g.gate.hits, 1, '早 ' + early + ' 秒');
  }
});

test('門閂：早太多（超過 BLIND_LEAD_GRACE）仍然不算', () => {
  const { g, t, dt } = atCycleStart();
  g.step(t + dt, { takedown: true, actAt: t - dt - R.T.BLIND_LEAD_GRACE - 0.05 });
  assert.equal(g.gate.hits, 0);
});
