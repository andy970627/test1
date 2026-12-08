// 衝刺沒成立的悶腳步（dash_miss）與重來時聲音演一次（12/08；審查建議第 2 項、使用者 12/07 選最小版）。
// Web Audio 在 Node 跑不起來，這裡沿用 audio-batch2.test.js 的假 AudioContext，只驗接線、音量與排程時間，不量實際聲音。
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

// 某個時間點之後建立、音量包絡峰值（linearRamp 到的最大值）
const peakOf = (n) => Math.max(0, ...n.gain.ev.filter((e) => e.k === 'linearRampToValueAtTime' || e.k === 'setValueAtTime').map((e) => e.v));

test('failKindOf：規則給 failKind 就照用，否則 seen／radius＝被看到、其他＝被聽到、沒有原因不演', () => {
  const { A } = make();
  assert.equal(A.failKindOf('step', 'seen'), 'seen');
  assert.equal(A.failKindOf('seen', 'heard'), 'heard');
  assert.equal(A.failKindOf('seen'), 'seen');
  assert.equal(A.failKindOf('radius'), 'seen');
  for (const c of ['step', 'move_high', 'breath', 'gasp', 'latch', 'loud', 'run', 'takedown', 'noise']) assert.equal(A.failKindOf(c), 'heard', c);
  assert.equal(A.failKindOf(null), null);
  assert.equal(A.failKindOf(''), null);
  assert.equal(A.failKindOf(null, 'bogus'), null);
});

test('dash_miss：接得到，比 step_loud 小、沒有 1 kHz 以上的碎石聲', () => {
  const { C, ctx, a } = make();
  assert.ok(C.DASH_MISS_GAIN > 0 && C.DASH_MISS_GAIN < C.STEP_LOUD_GAIN);
  assert.ok(a.cueNames.includes('dashMiss'));
  const n0 = ctx.nodes.length;
  ctx.currentTime = 2;
  assert.equal(a.cue('dash_miss', { type: 'sfx', a: 'dash_miss' }), true);
  const made = ctx.nodes.slice(n0);
  assert.ok(made.length > 0, '沒有建立任何聲音');
  for (const n of made) if (n.kind === 'BiquadFilter') assert.ok(n.frequency.value <= 1000, '有高頻濾波 ' + n.frequency.value);
  for (const n of made) if (n.kind === 'Oscillator') assert.ok(n.frequency.value <= 200, '有高音 ' + n.frequency.value);
  const peak = Math.max(...made.filter((n) => n.kind === 'Gain').map(peakOf));
  assert.ok(peak > 0 && peak <= C.DASH_MISS_GAIN + 1e-9, '峰值 ' + peak);
});

function failThenRetry(a, ctx, game, tFail, tRetry) {
  ctx.currentTime = tFail; game.phase = 'fail'; a.update(game);
  ctx.currentTime = tRetry; game.failCause = null; game.failKind = undefined; game.phase = 'play'; a.update(game);   // 規則 retry() 先清原因再回 play
}

test('重來演一次：被聽到（step）在重來後 REPLAY_DELAY 秒演一次', () => {
  const { C, ctx, a } = make();
  const game = { phase: 'play' }; a.update(game);
  game.failCause = 'step';
  failThenRetry(a, ctx, game, 3, 6);
  const r = a.log.filter((e) => e.type === 'replay');
  assert.equal(r.length, 1);
  assert.equal(r[0].kind, 'heard');
  assert.ok(Math.abs(r[0].t - (6 + C.REPLAY_DELAY)) < 1e-9);
  ctx.currentTime = 7; a.update(game);              // 之後幾幀不再演
  assert.equal(a.log.filter((e) => e.type === 'replay').length, 1);
});

test('重來演一次：被看到；規則給的 failKind 優先', () => {
  const { ctx, a } = make();
  const game = { phase: 'play' }; a.update(game);
  game.failCause = 'seen'; failThenRetry(a, ctx, game, 1, 2);
  game.failCause = 'step'; ctx.currentTime = 3; game.phase = 'fail'; game.failKind = 'seen'; a.update(game);
  ctx.currentTime = 4; game.failCause = null; game.failKind = null; game.phase = 'play'; a.update(game);
  assert.deepEqual(a.log.filter((e) => e.type === 'replay').map((e) => e.kind), ['seen', 'seen']);
});

test('重來演一次：沒有原因、或失敗後不是回到 play（例如過關、離開）就不演', () => {
  const { ctx, a } = make();
  const game = { phase: 'play' }; a.update(game);
  failThenRetry(a, ctx, game, 1, 2);                 // 沒有 failCause
  game.failCause = 'step'; ctx.currentTime = 3; game.phase = 'fail'; a.update(game);
  ctx.currentTime = 4; game.phase = 'over'; a.update(game);
  assert.equal(a.log.filter((e) => e.type === 'replay').length, 0);
});

test('重來演一次：走自己的匯流排直接到輸出，音量是 REPLAY_GAIN', () => {
  const { C, ctx, a } = make();
  const game = { phase: 'play', failCause: 'loud' }; a.update(game);
  const n0 = ctx.nodes.length;
  failThenRetry(a, ctx, game, 1, 2);
  const bus = ctx.nodes.slice(n0).find((n) => n.kind === 'Gain' && n.gain.value === C.REPLAY_GAIN);
  assert.ok(bus, '找不到演一次的匯流排');
  const outTo = [...bus.outs][0];
  assert.equal(outTo.kind, 'WaveShaper', '應該直接接到輸出的柔性限制器');
});
