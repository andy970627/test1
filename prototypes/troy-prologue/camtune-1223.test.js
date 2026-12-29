'use strict';
// 12/23 鏡頭調整面板（?camtune=1）與轉頭跟隨（?turnlag=）：預設關、預設手感不變、數值範圍、即時調整
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const src = html.slice(html.indexOf('const CHASE = {'), html.indexOf('function bsFovBack()'));
global.window = global.window || {};
const T = require('./feat-camtune.js')._t;

function setup(search) {
  const camera = { fov: 72, n: 0, rotation: { x: -.1, y: 0 }, updateProjectionMatrix() { this.n++; } }, BS = { fov0: null }, V = { yaw: 0, pitch: -.1 };
  const api = Function('camera', 'BS', 'URLQ', 'REDUCED_MOTION', 'V', src + '; return { CHASE, TURN, LENS, chaseFov, turnLag };')(camera, BS, new URLSearchParams(search), false, V);
  const frame = (g, dt = 1 / 60) => { camera.rotation.x = V.pitch; camera.rotation.y = V.yaw; api.turnLag(g, dt); api.chaseFov(g, dt); };
  return { camera, BS, V, frame, ...api };
}

test('沒帶參數、0、負數或亂打：畫面和滑鼠完全同步，視野不動', () => {
  for (const q of ['', '?turnlag=0', '?turnlag=-5', '?turnlag=abc', '?camtune=1']) {
    const s = setup(q), g = { phase: 'play', hunted: true };
    for (let i = 0; i < 60; i++) { s.V.yaw += .05; s.V.pitch -= .01; s.frame(g); assert.equal(s.camera.rotation.y, s.V.yaw, q); assert.equal(s.camera.rotation.x, s.V.pitch, q); }
    assert.equal(s.camera.n, 0, q);
  }
});
test('跟隨 100 毫秒：100 毫秒追上約 63%，最後對齊，不超過頭；和每秒幀數無關', () => {
  for (const hz of [30, 60, 120]) {
    const s = setup('?turnlag=100'), g = { phase: 'play' }; s.frame(g);
    s.V.yaw = .5; for (let i = 0; i < hz / 10; i++) s.frame(g, 1 / hz);
    assert.ok(Math.abs(s.camera.rotation.y / .5 - .632) < .01, hz + ' 幀：' + s.camera.rotation.y);
    for (let i = 0; i < hz * 2; i++) { s.frame(g, 1 / hz); assert.ok(s.camera.rotation.y <= .5); }
    assert.ok(Math.abs(s.camera.rotation.y - .5) < 1e-6);
  }
});
test('換局、重來的大跳直接對齊，不會整個畫面慢慢轉過去', () => {
  const s = setup('?turnlag=200'), g = { phase: 'play' }; s.frame(g);
  s.V.yaw = 3; s.frame(g); assert.equal(s.camera.rotation.y, 3);
  s.V.yaw = 3.5; s.frame({ phase: 'play' }); assert.equal(s.camera.rotation.y, 3.5);
});
test('面板即時調：拉寬、先看拉寬、回到現行馬上還原', () => {
  const s = setup('?camtune=1'), g = { phase: 'play', hunted: false };
  s.LENS.set({ chasefov: 88 }); for (let i = 0; i < 60; i++) s.frame(g); assert.equal(s.camera.fov, 72, '沒被追不拉寬');
  s.LENS.set({ peek: true }); for (let i = 0; i < 60; i++) s.frame(g); assert.equal(s.camera.fov, 88);
  s.LENS.set({ ...T.NOW, peek: false }); assert.equal(s.camera.fov, 72);
  assert.deepEqual(s.LENS.get(), { turnlag: 0, chasefov: 72, peek: false, base: 72 });
  s.BS.fov0 = 88; s.camera.fov = 60; s.LENS.set({ chasefov: 72 }); assert.equal(s.BS.fov0, 72); assert.equal(s.camera.fov, 60, '背刺定格中不搶鏡頭');
});
test('範圍 0～200 毫秒、72～90 度；複製出來的字就是網址參數', () => {
  assert.equal(T.clampTo('turnlag', -20), 0); assert.equal(T.clampTo('turnlag', 999), 200);
  assert.equal(T.clampTo('chasefov', 60), 72); assert.equal(T.clampTo('chasefov', 99), 90);
  const s = setup('?' + T.text({ turnlag: 40, chasefov: 86 }));
  assert.equal(s.LENS.get().turnlag, 40); assert.equal(s.LENS.get().chasefov, 86);
});
test('沒帶 ?camtune=1 時面板拿不到接點，什麼都不做', () => {
  assert.match(html, /lens: URLQ\.get\('camtune'\) === '1' \? LENS : null/);
  assert.deepEqual(window.TroyFeatures.camtune.init({ lens: null }), {});
});
