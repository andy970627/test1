// 12/17 警戒與逃脫的聲音（ALERT_SND_MODE 'mgs'，路線 C1 A1 B1）：假 AudioContext，不出聲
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
    global.setInterval = realSI;
  return { A, C: A.CONST, ctx, a };
}

// 跑規則（HUNT_MODE 'mgs'）＋聲音（假 AudioContext，不出聲）：fn(t, g) 決定玩家輸入、可搬衛兵
function run(mode, opts, dur, fn) {
  const { A, C, ctx, a } = make();
  const R = require('./risset.js');
  C.ALERT_SND_MODE = mode;
  const g = R.createLevel(Object.assign({ t0: 0.1, T: { HUNT_MODE: 'mgs' } }, opts));
  const ev = [], snap = [];
  for (let i = 0; i * (1 / 60) < dur; i++) {
    const t = i / 60; ctx.currentTime = t;
    g.step(t, fn(t, g) || {});
    a.update(g);
    for (const e of g.out.splice(0)) if (e && e.type === 'sfx') { a.cue(e.a, e); ev.push([t, e.a]); }
    if (i % 30 === 0) snap.push({ t, phase: g.huntPhase, hunted: g.hunted, drive: a.getDrive(), s: a.getAlertSnd() });
  }
  const L = a.log || [];
  C.ALERT_SND_MODE = 'mgs';
  return { ev, snap, cov: L.filter((e) => e.type === 'coverHit').map((e) => e.t), cut: L.filter((e) => e.type === 'searchCut').map((e) => e.t) };
}
// 追殺試驗場：前 10 秒追兵擋在 4 公尺外，之後搬到 30 公尺外（跟丟 → 搜索 → 解除）
function huntScene(mode) {
  return run(mode, { lab: 'hunt' }, 64, (t, g) => {
    const Rr = t < 10 ? 4 : 30;
    for (const q of g.guards) { if (q.active === false) continue; const dx = q.x - g.player.x, dz = q.z - g.player.z, d = Math.hypot(dx, dz) || 1; if (d < Rr) { q.x = g.player.x + dx / d * Rr; q.z = g.player.z + dz / d * Rr; } }
    return t < 10 ? { mx: Math.floor(t / 5) % 2 ? 1 : -1, run: true } : {};
  });
}
test('警戒與逃脫（mgs）：跟丟那一刻一刀切斷＋最後一擊；追殺中不打最響一擊，搜索期間一圈一下回來，解除後照常', () => {
  const r = huntScene('mgs'), at = (n) => (r.ev.find((e) => e[1] === n) || [])[0];
  const tS = at('hunt_search'), tE = at('escape');
  assert.ok(tS > 0 && tE > tS, `事件 ${JSON.stringify(r.ev.filter((e) => /hunt|escape|reflex/.test(e[1])))}`);
  assert.equal(r.cut.length, 1);
  assert.ok(Math.abs(r.cut[0] - tS) < 0.1, `切斷 ${r.cut[0]} 轉搜索 ${tS}`);
  const inHunt = r.cov.filter((t) => t > 3 && t < tS - 0.05), inSearch = r.cov.filter((t) => t > tS + 0.5 && t < tE - 0.05);
  assert.deepEqual(inHunt, [], '追殺中不該有最響一擊');
  assert.ok(inSearch.length >= 2, `搜索期間最響一擊 ${inSearch}`);
  const hs = r.snap.filter((x) => x.t > 6 && x.t < tS), ss = r.snap.filter((x) => x.t > tS + 1 && x.t < tE);
  assert.ok(hs.some((x) => x.drive > 0.3), '追殺中催促要往上');
  assert.ok(ss.every((x) => x.drive === 0), '搜索期間追兵在 30 公尺外，加速感要收掉：' + ss.map((x) => x.drive));
});
test('警戒與逃脫（old）：照 12/17 以前，搜索期間仍算被追，不切斷、不打最響一擊', () => {
  const r = huntScene('old'), tS = (r.ev.find((e) => e[1] === 'hunt_search') || [])[0], tE = (r.ev.find((e) => e[1] === 'escape') || [])[0];
  assert.equal(r.cut.length, 0);
  assert.deepEqual(r.cov.filter((t) => t > 3 && t < tE - 0.05), []);
  assert.ok(tS > 0);
});
test('平常的加速感（C1）：衛兵遠、沒人起疑＝0，走近到 1.5 公尺升到規則的 DRIVE；old 一直是規則的 DRIVE', () => {
  const scene = (mode) => run(mode, { startZone: 2 }, 12, (t, g) => {
    const qi = g.guards.findIndex((o) => o.active !== false), Rr = t < 3 ? 12 : t < 11 ? 12 - (t - 3) / 8 * 10.5 : 1.5;
    g.guards.forEach((q, i) => { if (q.active === false) return; if (i !== qi) { q.x = g.player.x + 60; q.z = g.player.z + 60; return; }
      q.yaw = 0; const dx = q.x - g.player.x, dz = q.z - g.player.z, d = Math.hypot(dx, dz) || 1; q.x = g.player.x + dx / d * Rr; q.z = g.player.z + dz / d * Rr; });
  });
  const m = scene('mgs'), o = scene('old');
  assert.ok(m.snap.every((x) => !x.hunted), '這段不該被發現');
  const far = m.snap.filter((x) => x.t > 0.5 && x.t < 3), near = m.snap.filter((x) => x.t > 11.5);
  assert.ok(far.every((x) => x.drive === 0), '遠：' + far.map((x) => x.drive));
  assert.ok(near.every((x) => x.drive > 0.2), '近：' + near.map((x) => x.drive));
  assert.ok(o.snap.filter((x) => x.t > 0.5).every((x) => x.drive > 0.2), 'old：' + o.snap.map((x) => x.drive));
});
test('被發現的提示音（reflex_open、hunt_resume）有接；old 時不出聲', () => {
  const { C, ctx, a } = make();
  for (const n of ['reflex_open', 'hunt_resume']) {   // hunt_search 要在搭配動作版才響，上面的整段測試已驗
    C.ALERT_SND_MODE = 'old'; let n0 = ctx.nodes.length; a.cue(n, {}); assert.equal(ctx.nodes.length, n0, n + ' old 應該不出聲');
    C.ALERT_SND_MODE = 'mgs'; n0 = ctx.nodes.length; a.cue(n, {}); assert.ok(ctx.nodes.length > n0, n + ' mgs 要出聲');
  }
});
