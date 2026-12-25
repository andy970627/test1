// 12/25 低沉鼓聲試玩版（DRUM_VOICE，?drum=1～4）與撥弦替代（LYRE_VOICE，?lyre=1、2）：預設關、關著時和以前一樣、頻率真的比較低
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const A = require('./audio.js'), C = A.CONST;
const src = fs.readFileSync(path.join(__dirname, 'audio.js'), 'utf8');
const cut = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); assert.ok(i > 0 && j > i, a); return src.slice(i, j); };
// 取出鼓聲那一段，把 tone／noise 換成記錄器
function rig() {
  const log = [], ctx = {}, body = 'var drumBanks = {}, collect = null, syn = ctx, jit = 1;\nfunction tone(d,t,ty,f1,f2,gl,pk,att,dec){log.push({k:"tone",t:t,f1:f1,f2:f2,pk:pk,len:att+dec});}\nfunction noise(d,t,ty,f,q,pk,att,dec){log.push({k:"noise",t:t,f1:f,pk:pk,len:att+dec});}\n' + cut('    var INST = [', '    var bassPending');
  const api = new Function('ctx', 'C', 'clamp', 'sr', 'log', body + '\nreturn { playHit, DRUM_VOICES };')(ctx, C, (v, a, b) => Math.min(b, Math.max(a, v)), 48000, log);
  return { DV: api.DRUM_VOICES, hit(v, x, g) { const o = C.DRUM_VOICE; C.DRUM_VOICE = v; log.length = 0; try { api.playHit({}, x, 2.5, g == null ? 1 : g); } finally { C.DRUM_VOICE = o; } return log.slice(); } };
}
test('預設關：平常那一聲還是原本的框鼓（205→150 Hz）', () => {
  assert.equal(C.DRUM_VOICE, 0); assert.equal(C.LYRE_VOICE, 0);
  const h = rig().hit(0, 0.375);
  assert.equal(h.length, 2); assert.equal(h[0].f1, 205); assert.equal(h[0].f2, 150); assert.equal(h[1].f1, 900);
});
test('四版的基頻都在 60～120 Hz，比現在低；拍點時間不變、音量照規則等比', () => {
  const r = rig();
  for (let v = 1; v <= 4; v++) {
    const h = r.hit(v, 0.375), half = r.hit(v, 0.375, 0.5);
    assert.ok(h[0].f1 <= 120 && h[0].f2 >= 60 && h[0].f2 < h[0].f1, `第 ${v} 版`);
    for (const n of h) assert.equal(n.t, 2.5);
    h.forEach((n, i) => assert.ok(Math.abs(half[i].pk * 2 - n.pk) < 1e-9));
    assert.ok(!h.some((n) => n.f1 > 600), '一般位置沒有高頻的「啪」');
  }
});
test('不在表上的編號＝現在的鼓；金屬不換', () => {
  const r = rig();
  assert.equal(r.hit(9, 0.375)[0].f1, 205);
  assert.deepEqual(r.hit(1, 1).map((n) => n.f1), r.hit(0, 1).map((n) => n.f1));
});
test('錄成短音時每一格裝得下尾音', () => {
  rig().DV.slice(1).forEach((v) => v.hits.forEach((h, i) => {
    const need = h.att + Math.max(h.dec, ...h.partials.map((p) => p[2]), ...h.hit.map((n) => n[4])) + 0.02;
    assert.ok(v.sec[i] >= need, `${v.name} 第 ${i} 種要 ${need}`);
  }));
});
test('功能檔：沒帶參數不動；帶了只改兩個常數；名稱和聲音檔一致', () => {
  globalThis.window = globalThis.window || {}; globalThis.window.RissetAudio = { CONST: C };
  const F = require('./feat-lowdrum.js'), run = (q) => F.init({ query: new URLSearchParams(q) });
  try {
    for (const q of ['', '?drum=9', '?drum=x']) { assert.deepEqual(run(q), {}); assert.equal(C.DRUM_VOICE, 0); }
    run('?drum=2&lyre=1'); assert.equal(C.DRUM_VOICE, 2); assert.equal(C.LYRE_VOICE, 1);
  } finally { C.DRUM_VOICE = 0; C.LYRE_VOICE = 0; }
  assert.deepEqual(F.DRUMS.slice(1), rig().DV.slice(1).map((v) => v.name));
  assert.ok(fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8').includes('<script src="feat-lowdrum.js"></script>'));
});
