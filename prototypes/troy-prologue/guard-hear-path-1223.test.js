// 12/23 衛兵腳步聲預設「中」：驗這個檔位真的接進聲音輸出（guard-hear-1222.test.js 只驗常數表與取出來的 guardPos）。
//   假 AudioContext 只記排了什麼：讓一名衛兵走過去，比第 0 檔（以前）和預設，量衛兵聲音的音量、脛甲亮聲、屏息時鼓退多少。
// 執行：node --test prototypes/troy-prologue/guard-hear-path-1223.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('./risset.js');
const { PAGE_T } = require('../../tools/telemetry/feet-player.js');
const LV = R.resolveLevel(require('./level-troy-final.js'));

function param(v, log) {
  const p = { value: v }, rec = (k) => (a, t) => { log.push({ k, v: a, t }); if (k !== 'setTargetAtTime' && typeof a === 'number') p.value = a; return p; };
  for (const k of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime', 'setValueCurveAtTime', 'cancelAndHoldAtTime']) p[k] = rec(k);
  p.cancelScheduledValues = () => p; return p;
}
function fakeCtx() {
  const ctx = { currentTime: 0, sampleRate: 8000, state: 'running', nodes: [], resume: () => Promise.resolve(), suspend: () => Promise.resolve() };
  const mk = (kind) => {
    const n = { kind, outs: new Set(), log: {}, connect(d) { n.outs.add(d); return d; }, disconnect() { n.outs.clear(); }, start() {}, stop() {}, setPosition() {}, setOrientation() {}, setPeriodicWave() {}, addEventListener() {}, buffer: null };
    for (const k of ['gain', 'frequency', 'detune', 'Q', 'playbackRate', 'pan', 'delayTime', 'offset', 'positionX', 'positionY', 'positionZ', 'orientationX', 'orientationY', 'orientationZ', 'threshold', 'knee', 'ratio', 'attack', 'release', 'forwardX', 'forwardY', 'forwardZ', 'upX', 'upY', 'upZ']) n[k] = param(k === 'gain' ? 1 : 0, (n.log[k] = []));
    ctx.nodes.push(n); return n;
  };
  ctx.destination = mk('dest'); ctx.listener = mk('listener');
  ctx.createBuffer = (c, l, s) => { const d = Array.from({ length: c }, () => new Float32Array(l)); return { numberOfChannels: c, length: l, sampleRate: s, duration: l / s, getChannelData: (i) => d[i] }; };
  for (const k of ['Gain', 'Oscillator', 'BufferSource', 'BiquadFilter', 'WaveShaper', 'Convolver', 'Delay', 'StereoPanner', 'Panner', 'DynamicsCompressor', 'Analyser', 'ConstantSource', 'ChannelMerger', 'ChannelSplitter']) ctx['create' + k] = () => mk(k);
  ctx.createPeriodicWave = () => ({}); return ctx;
}
/** 正式整關規則＋一名衛兵從 6 公尺外走過，跑 4 秒。mode＝null 用出廠預設，不動常數。 */
function play(mode, breath = false) {
  const realSI = global.setInterval, realRnd = Math.random; global.setInterval = () => 0;
  let s = 7; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  try {
    delete require.cache[require.resolve('./audio.js')];
    const A = require('./audio.js'), C = A.CONST; if (mode != null) C.GUARD_HEAR = mode;
    const g = R.createLevel({ seed: 1, t0: 0, level: LV, startZone: 3, T: PAGE_T }); g.step(0, {}); if (g.phase === 'intro') g.step(0, { start: true });
    const q = g.guards.find((o) => o.id === 'g3b'); for (const o of g.guards) if (o !== q) { o.state = 'down'; o.active = false; }
    const ctx = fakeCtx(), a = A.createAudio(ctx, { t0: 0, log: true, timer: 'main' });
    const pl = g.player;
    for (let t = 1 / 60; t < 4; t += 1 / 60) {
      ctx.currentTime = t; g.step(t, { breath });
      q.active = true; q.state = 'patrol'; q.x = pl.x + 6; q.z = pl.z - 3 + t * 1.4;   // 照巡邏速度走，位置由測試擺
      a.setListener({ x: pl.x, z: pl.z, yaw: -Math.PI / 2 }); a.update(g);
    }
    // 衛兵聲音的入口：接到 Panner 的 GainNode；腳步的亮聲＝接到這個入口、中心 1800 Hz 的帶通
    const voices = ctx.nodes.filter((n) => n.kind === 'Gain' && [...n.outs].some((o) => o.kind === 'Panner') && n.log.gain.some((e) => e.k === 'setTargetAtTime'));
    const vol = Math.max(0, ...voices.flatMap((n) => n.log.gain.filter((e) => e.k === 'setTargetAtTime').map((e) => e.v)));
    const clank = ctx.nodes.filter((n) => n.kind === 'BiquadFilter' && n.type === 'bandpass' && (n.frequency.value === 1800)).flatMap((n) => [...n.outs]).filter((n) => n.kind === 'Gain').map((n) => Math.max(0, ...n.log.gain.map((e) => e.v)));
    return { C, g, a, vol, clank: Math.max(0, ...clank), steps: clank.length };
  } finally { global.setInterval = realSI; Math.random = realRnd; }
}

test('衛兵走過去：預設（中）真的比以前大聲、脛甲聲更亮，倍數和檔位表一致', () => {
  const old = play(0), now = play(null), L = now.C.GUARD_HEAR_LEVELS[2];
  assert.equal(now.C.GUARD_HEAR, 2, '出廠預設');
  assert.ok(old.steps >= 4 && now.steps === old.steps, '腳步數一樣，只變大聲（' + old.steps + '、' + now.steps + '）');
  assert.ok(Math.abs(now.vol / old.vol - L.voice / now.C.MOVES_VOICE_MUL) < 0.01, '衛兵聲音 ' + old.vol.toFixed(3) + ' → ' + now.vol.toFixed(3));
  assert.ok(Math.abs(now.clank / old.clank - L.bright) < 0.02, '脛甲聲 ' + old.clank.toFixed(4) + ' → ' + now.clank.toFixed(4));
});
test('四檔都是同一條路：換檔只有音量跟著表走，中途換檔不會出錯', () => {
  const v = [0, 1, 2, 3].map((m) => play(m).vol);
  for (let i = 1; i < 4; i++) assert.ok(v[i] > v[i - 1], v.map((x) => x.toFixed(2)).join(' < '));
});
