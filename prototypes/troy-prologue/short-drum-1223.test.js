// 12/23 鼓聲短音（DRUM_BANK，?shortdrum=1）：預設關、離線錄好才用、一聲 2 個節點、音量與拍點不變、換檔即時生效
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const A = require('./audio.js'), C = A.CONST;
const src = fs.readFileSync(path.join(__dirname, 'audio.js'), 'utf8');
const cut = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); assert.ok(i > 0 && j > i, a); return src.slice(i, j); };

// 取出鼓聲那一段，配上會數節點的假聲音環境
function rig() {
  const made = [], offs = [];
  function mk(where) {
    const param = () => ({ value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
    const node = (type) => { const n = { type, where, gain: param(), frequency: param(), Q: param(), playbackRate: param(), connect() {}, start(...a) { n.started = a; }, stop() {} }; made.push(n); return n; };
    return { createGain: () => node('gain'), createOscillator: () => node('osc'), createBufferSource: () => node('src'), createBiquadFilter: () => node('filter') };
  }
  class Off { constructor(ch, len, sr) { Object.assign(this, mk('off'), { len, sr, destination: {} }); offs.push(this); } startRendering() { return Promise.resolve({ from: this }); } }
  const body = 'var drumBanks = {}, noiseBuf = {}, collect = null, syn = ctx, jit = 1;\n' + cut('    function env(param', '    // ---------- 四種打擊') + cut('    var INST = [', '    var bassPending');
  const api = new Function('ctx', 'C', 'clamp', 'sr', 'OfflineAudioContext', body + '\nreturn { playHit, drumBank, collectInto(f) { collect = []; f(); var c = collect; collect = null; return c; }, get jit() { return jit; }, get live() { return syn === ctx; } };')(mk('live'), C, (v, a, b) => Math.min(b, Math.max(a, v)), 48000, Off);
  return { api, made, offs, live: (f) => { const n = made.length; f(); return made.slice(n).filter((m) => m.where === 'live'); } };
}
const withBank = async (f) => { const v = C.DRUM_BANK; C.DRUM_BANK = 1; try { await f(); } finally { C.DRUM_BANK = v; } };

test('預設關：每聲照舊現場合成，不錄短音', () => {
  assert.equal(C.DRUM_BANK, 0);
  const r = rig();
  assert.equal(r.live(() => r.api.playHit({}, 0.625, 1, 0.5)).length, 12, '手拍一聲 12 個節點');
  assert.equal(r.offs.length, 0);
});
test('打開後：還沒錄好先現場合成；錄好後一聲 2 個節點，拍點時間原樣交給音源', () => withBank(async () => {
  const r = rig();
  assert.equal(r.live(() => r.api.playHit({}, 0.625, 1, 0.5)).length, 12);
  assert.ok(r.api.live && r.api.jit === 1, '錄完要換回遊戲的聲音環境');
  assert.equal(await r.api.drumBank().ready, true);
  assert.equal(r.offs.length, C.DRUM_BANK_VARIANTS);
  for (const x of [0, 0.375, 0.625, 1]) {
    const n = r.live(() => r.api.playHit({}, x, 3.21, 0.5));
    assert.deepEqual(n.map((m) => m.type), ['src', 'gain']); assert.equal(n[0].started[0], 3.21);
  }
  assert.equal(r.live(() => r.api.playHit({}, 0.5, 1, 0.5)).length, 4, '兩種鼓混合＝兩聲');
  assert.equal(r.api.collectInto(() => r.api.playHit({}, 0.375, 1, 0.5)).length, 1, '取消預排的拍時要停得掉');
}));
test('音量：選到的那一級乘上補的倍數＝要的音量；同一份不連著播', () => withBank(async () => {
  const r = rig(), b = r.api.drumBank(); await b.ready;
  let last = null;
  for (const g of [1, 0.7, 0.5, 0.2, 0.06, 0.02, 0.004]) {
    const [s, a] = r.live(() => r.api.playHit({}, 0.375, 1, g));
    const lv = b.at[1].findIndex((k) => Math.abs(k / 48000 - s.started[1]) < 1e-9);
    assert.ok(Math.abs(Math.pow(2, -lv) * a.gain.value - g) < 1e-9);
    assert.notEqual(s.buffer, last); last = s.buffer;
  }
}));
test('有指定音高倍數時照舊現場合成（試聽版的音高階梯不失真）', () => withBank(async () => {
  const r = rig(); await r.api.drumBank().ready;
  assert.ok(r.live(() => r.api.playHit({}, 0.375, 1, 0.5, 1.5)).length > 2);
}));
test('每一格都裝得下尾音，不會被切掉', () => {
  const sec = /BANK_SEC = \[([^\]]+)\]/.exec(src)[1].split(',').map(Number);
  [0.703, 0.312, 0.175, 0.371].forEach((need, i) => assert.ok(sec[i] > need));
});
test('?shortdrum 只認 1；開了只動 DRUM_BANK', () => {
  globalThis.window = globalThis.window || {}; globalThis.window.RissetAudio = { CONST: C };
  const F = require('./feat-shortdrum.js');
  for (const q of ['', '?shortdrum=0', '?shortdrum=x']) { assert.deepEqual(F.init({ query: new URLSearchParams(q) }), {}); assert.equal(C.DRUM_BANK, 0); }
  F.init({ query: new URLSearchParams('?shortdrum=1') }); assert.equal(C.DRUM_BANK, 1); C.DRUM_BANK = 0;
  assert.ok(fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8').includes('<script src="feat-shortdrum.js"></script>'));
});
