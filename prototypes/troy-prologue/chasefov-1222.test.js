'use strict';
// 12/22 鏡頭 A1：被追時視野平滑拉寬（?chasefov=88），預設關
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const src = html.slice(html.indexOf('const CHASE = {'), html.indexOf('function bsFovBack()'));

function setup(search, reduced = false) {
  const camera = { fov: 72, n: 0, updateProjectionMatrix() { this.n++; } }, BS = { fov0: null };
  const api = Function('camera', 'BS', 'URLQ', 'REDUCED_MOTION', src + '; return { CHASE, chaseFov };')(camera, BS, new URLSearchParams(search), reduced);
  return { camera, BS, ...api };
}
const run = (s, g, sec) => { const out = []; for (let t = 0; t < sec; t += 1 / 60) { s.chaseFov(g, 1 / 60); out.push(s.camera.fov); } return out; };

test('沒帶參數、0、比平常窄或亂打都＝關，鏡頭完全不動', () => {
  for (const q of ['', '?chasefov=0', '?chasefov=60', '?chasefov=abc']) {
    const s = setup(q); run(s, { phase: 'play', hunted: true }, 2);
    assert.equal(s.camera.fov, 72, q); assert.equal(s.camera.n, 0, q);
  }
});
test('被追約 0.7 秒拉到設定值，甩掉約 1.4 秒收回；每幀變化小，不跳', () => {
  const s = setup('?chasefov=88'), g = { phase: 'play', hunted: false };
  run(s, g, 1); assert.equal(s.camera.fov, 72);
  g.hunted = true; const up = run(s, g, .8); assert.equal(up.at(-1), 88);
  g.hunted = false; const down = run(s, g, 1.5); assert.equal(down.at(-1), 72);
  const all = [72, ...up, ...down];
  for (let i = 1; i < all.length; i++) assert.ok(Math.abs(all[i] - all[i - 1]) < .8, '第 ' + i + ' 幀跳太大');
});
test('數字太大壓到 100；減少動態開著不拉寬；新的一局從 72 開始', () => {
  const g = { phase: 'play', hunted: true };
  const a = setup('?chasefov=170'); run(a, g, 1); assert.equal(a.camera.fov, 100);
  const b = setup('?chasefov=88', true); run(b, g, 1); assert.equal(b.camera.fov, 72);
  a.chaseFov({ phase: 'play', hunted: false }, 1 / 60); assert.equal(a.camera.fov, 72);
});
test('背刺定格中只改它記著的原值，不搶鏡頭', () => {
  const s = setup('?chasefov=88'), g = { phase: 'play', hunted: true };
  s.BS.fov0 = 72; s.camera.fov = 60; run(s, g, 1);
  assert.equal(s.camera.fov, 60); assert.equal(s.BS.fov0, 88);
});
test('先算被追視野，再算背刺鏡頭', () => assert.match(html, /chaseFov\(g, dt\);[^\n]*\n\s*bsCamera\(g\);/));
