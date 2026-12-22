// 12/22 讓衛兵腳步聽得出方向（GUARD_HEAR，?hear=1～3）：預設中、檔位遞增、屏息只放大角度不改距離、只在帶參數時開
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const { CONST: C } = require('./audio.js');
const src = fs.readFileSync(path.join(__dirname, 'audio.js'), 'utf8');

test('預設是 2 中（使用者 12/23 選定），第 0 檔沒有任何改動', () => {
  assert.equal(C.GUARD_HEAR, 2);
  assert.equal(C.GUARD_HEAR_LEVELS[0], null);
});
test('三檔一檔比一檔大，而且都比現行大；巡邏的整條聲音乘上腳步倍數仍小於查看、追殺', () => {
  let p = { bright: 1, voice: C.MOVES_VOICE_MUL, duck: C.LISTEN_DUCK_DB };
  for (const L of C.GUARD_HEAR_LEVELS.slice(1)) {
    for (const k of ['bright', 'voice', 'duck']) assert.ok(L[k] > p[k], k + ' 要比前一檔大');
    assert.ok(L.voice * C.MOVES_GUARD_STEP_MUL < C.MOVES_VOICE_ALERT_MUL * C.MOVES_GUARD_STEP_ALERT_MUL);
    p = L;
  }
});
// 從原始碼取出 guardPos，給假的聽者狀態
function pos(mode, yaw, x, z) {
  const body = /function guardPos\(x, z\) \{[\s\S]*?\n    \}/.exec(src)[0];
  return new Function('C', 'lis', 'listen', 'guardHear', body + '; return guardPos;')(C, { x: 2, z: -1, yaw }, { amt: 1 }, () => (mode ? C.GUARD_HEAR_LEVELS[mode] : null))(x, z);
}
test('屏息時：開了檔位距離不變、左右角度變大；現行照舊會把旁邊的衛兵推遠', () => {
  for (const yaw of [0, 0.7, 2.5]) for (const [dx, dz] of [[-3, -4], [3, 0], [1, 5]]) {
    const d0 = Math.hypot(dx, dz), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const side = (p) => ((p[0] - 2) * rx + (p[1] + 1) * rz) / Math.hypot(p[0] - 2, p[1] + 1), s0 = (dx * rx + dz * rz) / d0;
    const p = pos(2, yaw, 2 + dx, -1 + dz), old = pos(0, yaw, 2 + dx, -1 + dz);
    assert.ok(Math.abs(Math.hypot(p[0] - 2, p[1] + 1) - d0) < 1e-9);
    assert.ok(Math.abs(side(p)) >= Math.abs(s0) - 1e-9 && Math.sign(side(p)) === Math.sign(s0));
    assert.ok(Math.hypot(old[0] - 2, old[1] + 1) >= d0 - 1e-9);
  }
  assert.ok(Math.hypot(pos(0, 0, 5, -1)[0] - 2, 0) > 5.9, '現行：正右 3 公尺被推到 6 公尺');
});
test('?hear 只認 1～3；沒帶就不開、不動常數', () => {
  globalThis.window = globalThis.window || {}; globalThis.window.RissetAudio = { CONST: C };
  const F = require('./feat-hear.js');
  for (const q of ['', '?hear=0', '?hear=9', '?hear=x']) assert.deepEqual(F.init({ query: new URLSearchParams(q) }), {});
  assert.equal(C.GUARD_HEAR, 2);
  assert.ok(fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8').includes('<script src="feat-hear.js"></script>'));
});
