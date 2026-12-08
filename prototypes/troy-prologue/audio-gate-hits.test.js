// 城門三擊落閂聲音（12/08）：latch_hit 分句與音量，假 AudioContext 只驗排了哪些音、何時、多大。
const test = require('node:test');
const assert = require('node:assert/strict');

function param(v, tag) {
  const p = { value: v, tag, ev: [] };
  const rec = (k) => function (a, b, c) { p.ev.push({ k, v: a, t: b, c }); if (k === 'setValueAtTime' || k.endsWith('RampToValueAtTime')) p.value = a; return p; };
  for (const k of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime', 'setValueCurveAtTime', 'cancelAndHoldAtTime'])
    p[k] = rec(k);
  p.cancelScheduledValues = function (t) { p.ev.push({ k: 'cancel', t }); return p; };
  return p;
}
function fakeCtx() {
  const ctx = { currentTime: 0, sampleRate: 8000, state: 'running', nodes: [], resume() { return Promise.resolve(); }, suspend() { return Promise.resolve(); } };
  const mk = (kind) => {
    const n = { kind, outs: new Set(), connect(d) { n.outs.add(d); return d; }, disconnect(d) { if (d) n.outs.delete(d); else n.outs.clear(); }, start() {}, stop() {},
      setPosition() {}, setOrientation() {}, setPeriodicWave() {}, addEventListener() {}, buffer: null, curve: null, type: '', loop: false };
    for (const k of ['gain', 'frequency', 'detune', 'Q', 'playbackRate', 'pan', 'delayTime', 'offset', 'positionX', 'positionY', 'positionZ', 'orientationX', 'orientationY', 'orientationZ', 'threshold', 'knee', 'ratio', 'attack', 'release'])
      n[k] = param(k === 'gain' ? 1 : 0, k);
    ctx.nodes.push(n);
    return n;
  };
  ctx.destination = mk('dest');
  ctx.listener = mk('listener');
  for (const k of ['forwardX', 'forwardY', 'forwardZ', 'upX', 'upY', 'upZ']) ctx.listener[k] = param(0, k);
  ctx.createBuffer = (c, l, s) => { const d = Array.from({ length: c }, () => new Float32Array(l)); return { numberOfChannels: c, length: l, sampleRate: s, duration: l / s, getChannelData: (i) => d[i] }; };
  for (const k of ['Gain', 'Oscillator', 'BufferSource', 'BiquadFilter', 'WaveShaper', 'Convolver', 'Delay', 'StereoPanner', 'Panner', 'DynamicsCompressor', 'Analyser', 'ConstantSource', 'ChannelMerger', 'ChannelSplitter'])
    ctx['create' + k] = () => mk(k);
  ctx.createPeriodicWave = () => ({});
  return ctx;
}
function make() {
  const realSI = global.setInterval;
  global.setInterval = () => 0;
  delete require.cache[require.resolve('./audio.js')];
  const A = require('./audio.js');
  const ctx = fakeCtx();
  const a = A.createAudio(ctx, { t0: 0, log: true, timer: 'main' });
  a.update({});                                   // 先有一份 state，setBellyLowpass 才會立刻套用
  global.setInterval = realSI;
  return { A, C: A.CONST, ctx, a };
}
// lyre 的音高：振盪器頻率 setValueAtTime／value；這裡只數「建立了幾個振盪器、cue 有沒有接到」，分句用純函式驗
test('latchHitSteps：3 擊照 3、3、2 分句，涵蓋 8 步不重疊，最後一擊標 last', () => {
  const { A } = make();
  const r = [0, 1, 2].map((i) => A.latchHitSteps(i, 3));
  assert.deepEqual(r.map((x) => [x.from, x.to]), [[0, 3], [3, 6], [6, 8]]);
  assert.deepEqual(r.map((x) => x.last), [false, false, true]);
});
test('latchHitSteps：擊數改成 2、4 時平均分，仍涵蓋 8 步；index 超界夾住', () => {
  const { A } = make();
  for (const of of [1, 2, 4, 8]) {
    const r = Array.from({ length: of }, (_, i) => A.latchHitSteps(i, of));
    assert.equal(r[0].from, 0); assert.equal(r[of - 1].to, 8);
    for (let i = 1; i < of; i++) assert.equal(r[i].from, r[i - 1].to);
  }
  assert.deepEqual(A.latchHitSteps(9, 3), A.latchHitSteps(2, 3));
  assert.deepEqual(A.latchHitSteps(-1, 3), A.latchHitSteps(0, 3));
});
test('latch_hit 接得到、沒帶 index 也不丟錯；音量跟 LATCH_HIT_GAIN 成正比', () => {
  const peaks = (gain) => {
    const { C, ctx, a } = make();
    C.LATCH_HIT_GAIN = gain;
    const n0 = ctx.nodes.length;
    assert.equal(a.cue('latch_hit', { index: 2, of: 3 }), true);
    const gs = ctx.nodes.slice(n0).filter((n) => n.kind === 'Gain').map((n) => Math.max(n.gain.value === 1 ? 0 : n.gain.value, ...n.gain.ev.map((e) => +e.v || 0)));
    C.LATCH_HIT_GAIN = 2;
    return gs;
  };
  const g1 = peaks(1), g2 = peaks(2);
  assert.equal(g1.length, g2.length);
  const s1 = g1.reduce((x, y) => x + y, 0), s2 = g2.reduce((x, y) => x + y, 0);
  assert.ok(s1 > 0 && Math.abs(s2 / s1 - 2) < 0.05, `比例 ${s2 / s1}`);
  const { a } = make();
  assert.equal(a.cue('latch_hit'), true);
  assert.equal(a.cue({ type: 'sfx', a: 'latch_hit', index: 1, of: 3 }), true);
});
test('三擊模式推門閂不再疊木頭摩擦（creak）；hold 模式照舊', () => {
  const count = (mode) => {
    const { ctx, a } = make();
    const n0 = ctx.nodes.length;
    ctx.currentTime = 2;
    a.update({ phase: 'play', zone: 4, gate: { pushing: true, open: false, progress: 1, need: 3, mode } });
    return ctx.nodes.length - n0;
  };
  assert.ok(count('hits') < count(undefined), '三擊模式不該多排 creak');
});
