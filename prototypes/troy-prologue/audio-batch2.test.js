// 聲音第 2 批（12/07）：腹中「只剩低鼓」與終章三層退聲。
// Web Audio 在 Node 跑不起來，這裡用記錄自動化事件的假 AudioContext，只驗「什麼時候把哪個旋鈕轉到多少」，不量實際聲音。
// 規格：docs/design/2026-11-27-opening-and-tutorial.md 第 5 節；docs/design/2026-11-15-final-gdd.md 第 6 節第 3 項。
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
// 腹中低通：初始截止頻率是 BELLY_LOWPASS_HZ 的兩級低通（建立順序固定，取前兩個）
const bellyFilters = (ctx, C) => ctx.nodes.filter((n) => n.kind === 'BiquadFilter' && n.type === 'lowpass' && n.frequency.value === C.BELLY_LOWPASS_HZ).slice(0, 2);
const last = (p, k) => p.ev.filter((e) => !k || e.k === k).slice(-1)[0];

test('常數：只剩低鼓的截止頻率比隔著木板低、放回時間大於 0', () => {
  const { C } = make();
  assert.ok(C.BELLY_DEEP_HZ > 0 && C.BELLY_DEEP_HZ < C.BELLY_LOWPASS_HZ);
  assert.ok(C.BELLY_DEEP_IN > 0 && C.BELLY_DEEP_RELAX > 0);
});

test('只剩低鼓：腹中第 1、2 步壓到 BELLY_DEEP_HZ，第 3 步放回 BELLY_LOWPASS_HZ', () => {
  const { C, ctx, a } = make();
  const [f1, f2] = bellyFilters(ctx, C);
  a.setBellyLowpass(true);                       // 進腹中（等同規則 inBelly）
  ctx.currentTime = 1; a.setIntroStep(1);
  for (const f of [f1, f2]) { const e = last(f.frequency, 'exponentialRampToValueAtTime'); assert.equal(e.v, C.BELLY_DEEP_HZ); assert.ok(Math.abs(e.t - (1 + C.BELLY_DEEP_IN)) < 1e-9); }
  assert.equal(a.horseInfo().lowpassHz, C.BELLY_DEEP_HZ);
  ctx.currentTime = 5; a.setIntroStep(2);         // 第 2 步：維持，不重排
  assert.equal(last(f1.frequency, 'exponentialRampToValueAtTime').t, 1 + C.BELLY_DEEP_IN);
  ctx.currentTime = 9; a.setIntroStep(3);
  const e = last(f1.frequency, 'exponentialRampToValueAtTime');
  assert.equal(e.v, C.BELLY_LOWPASS_HZ); assert.ok(Math.abs(e.t - (9 + C.BELLY_DEEP_RELAX)) < 1e-9);
  assert.equal(a.horseInfo().deep, false);
});

test('只剩低鼓：沒呼叫 setIntroStep 時腹中低通和以前一樣（1200 Hz）', () => {
  const { C, ctx, a } = make();
  const [f1] = bellyFilters(ctx, C);
  a.setBellyLowpass(true);
  assert.equal(last(f1.frequency, 'setValueAtTime').v, C.BELLY_LOWPASS_HZ);
  assert.ok(!a.log.some((e) => e.type === 'bellyDeep'));
});

test('只剩低鼓：第 1 步就打開暗門時，從 BELLY_DEEP_HZ 直接掃開到全頻', () => {
  const { C, ctx, a } = make();
  const [f1] = bellyFilters(ctx, C);
  a.setIntroStep(1);                              // 先設步驟、再進腹中：一進去就是只剩低鼓
  ctx.currentTime = 0.5; a.setBellyLowpass(true);
  assert.equal(last(f1.frequency, 'setValueAtTime').v, C.BELLY_DEEP_HZ);
  ctx.currentTime = 3; a.setBellyLowpass(false);  // 暗門打開
  const ev = f1.frequency.ev.slice(-3);
  assert.equal(ev[1].v, C.BELLY_DEEP_HZ);
  assert.equal(ev[2].k, 'exponentialRampToValueAtTime'); assert.ok(ev[2].v >= 18000); assert.ok(Math.abs(ev[2].t - (3 + C.BELLY_OPEN_SEC)) < 1e-9);
});

function endRun() {
  const m = make();
  const s = { story: 'outro' };
  m.ctx.currentTime = 10;
  m.a.update(s);
  return m;
}
test('終章三層退聲：依序退快鼓、低鼓、其餘，三層開始時間遞增，最後一層結束約 3 秒內', () => {
  const { C, a } = endRun();
  const e = a.log.find((x) => x.type === 'endLayers');
  assert.ok(e, '要有 endLayers 紀錄');
  assert.ok(e.fast[0] < e.bass[0] && e.bass[0] < e.rest[0], '開始時間要遞增');
  assert.ok(e.fast[0] + e.fast[1] <= e.bass[0] + e.bass[1] && e.bass[0] + e.bass[1] <= e.rest[0] + e.rest[1], '結束時間也要遞增');
  assert.ok(e.rest[0] + e.rest[1] <= 3.0 + 1e-9, '3 秒內全靜（企劃：3 秒內不出字卡，聲音也在 3 秒內退完）');
  assert.deepEqual(e.fast, C.END_FAST); assert.deepEqual(e.bass, C.END_BASS); assert.deepEqual(e.rest, C.END_REST);
});

test('終章三層退聲：快鼓的總增益在 END_FAST 退到 0；低鼓插了專用節點並在 END_BASS 退到 0', () => {
  const { C, ctx } = endRun();
  const zeroAt = (n) => n.gain.ev.filter((x) => x.k === 'linearRampToValueAtTime' && x.v === 0).map((x) => x.t);
  const gains = ctx.nodes.filter((n) => n.kind === 'Gain');
  const fast = gains.find((n) => zeroAt(n).some((t) => Math.abs(t - (10 + C.END_FAST[0] + C.END_FAST[1])) < 1e-9));
  const bass = gains.find((n) => zeroAt(n).some((t) => Math.abs(t - (10 + C.END_BASS[0] + C.END_BASS[1])) < 1e-9));
  assert.ok(fast, '快鼓要在 END_FAST 結束時歸零');
  assert.ok(bass, '低鼓要在 END_BASS 結束時歸零');
  assert.notEqual(fast, bass);
});

test('終章三層退聲：字卡關掉（重來）後快鼓、低鼓放回原音量', () => {
  const { C, ctx, a } = endRun();
  ctx.currentTime = 20; a.update({ story: null });
  const gains = ctx.nodes.filter((n) => n.kind === 'Gain');
  const back = gains.filter((n) => n.gain.ev.some((x) => x.k === 'linearRampToValueAtTime' && x.t > 20 && (x.v === C.RHYTHM_GAIN || x.v === 1)));
  assert.ok(back.length >= 2, '至少快鼓、低鼓兩個節點要回原值');
});

// 總輸出柔性限制器（12/07 使用者選加）
test('限制器：膝點以內和舊曲線逐點相同，輸出絕不超過天花板，單調遞增', () => {
  const { A, C } = make();
  const n = 2048, c = A.outCurve(C.OUT_KNEE, C.OUT_CEIL_DB, n), ceil = Math.pow(10, C.OUT_CEIL_DB / 20);
  let prev = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1) * 2 - 1;
    if (Math.abs(x) <= C.OUT_KNEE) assert.ok(Math.abs(c[i] - x) < 1e-6, `x=${x}`);
    assert.ok(Math.abs(c[i]) <= ceil + 1e-6, `x=${x} 超過天花板`);
    assert.ok(c[i] >= prev - 1e-7, '要單調'); prev = c[i];
  }
  assert.ok(C.OUT_CEIL_DB < 0, '天花板要低於 0 dBFS');
});

// ---- 12/08 #13：被抓時屏息聆聽要關掉。規則被抓設的是 phase 'fail'（risset.js 從沒設過 'over'），以前比的是 'over'，永遠關不掉 ----
test('12/08 #13 屏息聆聽：遊戲中屏息打開；被抓（phase fail）即使還按著屏息也關掉', () => {
  const { ctx, a } = make();
  const st = (phase) => ({ phase, T: { MOVES_MODE: true }, player: { x: 0, z: 0, breathing: true }, guards: [] });
  ctx.currentTime = 1; a.update(st('play'));
  const ls = () => a.log.filter((e) => e.type === 'listen');
  assert.deepEqual(ls().map((e) => e.on), [true], '遊戲中屏息 → 聆聽打開');
  ctx.currentTime = 2; a.update(st('fail'));
  assert.deepEqual(ls().map((e) => e.on), [true, false], '被抓 → 聆聽關掉');
  // 規則實際用的失敗狀態就是 'fail'
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, 'risset.js'), 'utf8');
  assert.match(src, /g\.phase = 'fail'/);
  assert.doesNotMatch(src, /phase = 'over'/);
});
