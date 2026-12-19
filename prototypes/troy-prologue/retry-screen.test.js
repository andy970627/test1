// 12/19 支援（交接總表第 7 項丙，待 Andy 勾）：重來和開新局清同一份畫面暫存。index.html 沒有 node 能跑的畫面，這裡只做靜態檢查。
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const body = (name) => {
  const i = html.indexOf('function ' + name + '(');
  assert.ok(i >= 0, '找不到 ' + name);
  let d = 0, j = html.indexOf('{', i);
  for (let k = j; k < html.length; k++) { if (html[k] === '{') d++; else if (html[k] === '}' && --d === 0) return html.slice(j, k + 1); }
  throw new Error(name + ' 沒有結尾');
};
test('重來畫面歸零：newGame 和 retryZone 都呼叫 resetScreenState，而且重來也叫新功能檔的開局鉤子', () => {
  assert.match(body('newGame'), /resetScreenState\(\)/);
  const r = body('retryZone');
  assert.match(r, /resetScreenState\(\)/);
  assert.match(r, /FEAT\.call\('start', game\)/);
  assert.ok(r.indexOf('game.retry()') < r.indexOf('resetScreenState()'), '先讓規則重來，再清畫面');
});
test('重來畫面歸零：resetScreenState 清第 6 段閃光、特效、腳印、演出鏡頭', () => {
  const s = body('resetScreenState');
  for (const k of ['A3.flashT = 0', 'A3.wasBlind = false', 'resetActionFx()', 'cinReset()', 'S.prints', 'VIS.shock = 0', 'GV.kick = 0', 'HW.susp = {}', 'HW.nowN = 0', 'playEpoch++']) assert.ok(s.includes(k), '少了 ' + k);
});
test('重來畫面歸零：延遲提示 lag() 也看 playEpoch，重來前排的提示不會在重來後跳出', () => {
  assert.match(body('lag'), /playEpoch === e0/);
});
test('重來聲音歸零：聲音層有 resetHunt，retryZone 在規則重來後呼叫（Web Audio 在 node 跑不起來，要在瀏覽器聽）', () => {
  const a = fs.readFileSync(path.join(__dirname, 'audio.js'), 'utf8');
  assert.match(a, /resetHunt: function \(\)/);
  const r = body('retryZone');
  assert.ok(r.indexOf('game.retry()') < r.indexOf('audio.resetHunt()'));
  const A = require('./audio.js');
  assert.strictEqual(typeof A.createAudio, 'function', 'audio.js 照樣載得進來');
});
