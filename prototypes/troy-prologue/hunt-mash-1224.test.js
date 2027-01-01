// 12/24 被追時狂按跑得贏追兵（HUNT_MASH_CAP，頁面 ?huntcap=）。用正式整關的開關（PAGE_T）、正式地圖、左右腳輸入。
// 執行：node --test prototypes/troy-prologue/hunt-mash-1224.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('./risset.js');
const { PAGE_T } = require('../../tools/telemetry/feet-player.js');
const SRC = require('./level-troy-final.js');
const DT = 1 / 60, X = 38;

/** 沒有衛兵、一直當成被追，每幀把人放回原點（不會撞牆），量每秒走幾公尺。pat：feet＝D F 輪流、space＝連點空白鍵 */
function speed(pat, rate, T, hunt = true) {
  const g = R.createLevel({ seed: 1, t0: 0, level: R.resolveLevel(JSON.parse(JSON.stringify(SRC))), startZone: 4, T: Object.assign({}, PAGE_T, T) });
  g.step(0, {}); if (g.phase === 'intro') g.step(0, { start: true });
  for (const q of g.guards) q.active = false;
  const P = g.player, z0 = P.z, from = 8, secs = 24;
  let t = 0, n = 0, next = from, rel = 0, dist = 0;
  while (t < from + secs) {
    t += DT;
    if (hunt) { g.hunted = true; g.huntPhase = 'hunt'; }
    P.x = X; P.z = z0;
    const inp = { yaw: -Math.PI / 2 };
    if (rel && t >= rel) { inp.beatUp = true; rel = 0; }
    if (t >= next) {
      next += 1 / rate; n++;
      if (pat === 'feet') { inp.foot = n % 2 ? 'L' : 'R'; inp.footAt = t; }
      else { inp.beatTap = true; inp.beatTapAt = t; inp.breath = true; rel = t + 0.03; }
    }
    g.step(t, inp);
    if (t > from) dist += P.x - X;
  }
  return dist / secs;
}

test('規則預設關：HUNT_MASH_CAP 是 0；沒開時每秒 8 下仍比追兵快（漏洞還在，等使用者定案）', () => {
  assert.equal(R.T.HUNT_MASH_CAP, 0);
  assert.ok(speed('feet', 8, {}) > R.T.HUNT_SPEED);
});

test('上限 2.5：D、F 每秒 6～12 下、連點空白鍵每秒 6～8 下都跑不贏追兵', () => {
  for (const [pat, rates] of [['feet', [6, 8, 10, 12]], ['space', [6, 8]]]) for (const r of rates) {
    const v = speed(pat, r, { HUNT_MASH_CAP: 2.5 });
    assert.ok(v < R.T.HUNT_SPEED, `${pat} 每秒 ${r} 下 ${v.toFixed(2)}`);
  }
});

test('上限 2.5：正常踩（每秒 2～4 下）幾乎不變，差不到 0.06 公尺／秒', () => {
  for (const r of [2, 3, 4]) assert.ok(Math.abs(speed('feet', r, { HUNT_MASH_CAP: 2.5 }) - speed('feet', r, {})) < 0.06, '每秒 ' + r + ' 下');
});

test('上限只管被追時：沒被追，開和關完全一樣', () => {
  assert.equal(speed('feet', 8, { HUNT_MASH_CAP: 2.5 }, false), speed('feet', 8, {}, false));
});
