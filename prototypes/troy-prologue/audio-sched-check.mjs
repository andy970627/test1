// 聲音排程比對（簡版，取代只在恩PC 的 radar/kill/audio-zone-check.mjs）。
// 用假的 AudioContext 在 Node 跑規則＋聲音層，把 opts.log 的排程紀錄（拍點、盲區、提示音、定格…）存下來，
// 拿兩份 audio.js 比對：同一局、同一串輸入，排程應該一拍不差。只比「什麼時候排了什麼」，不量實際聲音。
//
// 用法：
//   node audio-sched-check.mjs                     # 目前的 audio.js 跑一次，印各情境的事件數
//   node audio-sched-check.mjs 舊.js 新.js          # 兩份比對，有差就列出前幾筆並以 1 結束
//   git show <rev>:prototypes/troy-prologue/audio.js > /tmp/old-audio.js 再比
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const R = require(path.join(here, 'risset.js'));

// ---------- 假的 Web Audio ----------
function param(v = 0) {
  const p = { value: v, defaultValue: v, minValue: -3.4e38, maxValue: 3.4e38 };
  for (const k of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime', 'setValueCurveAtTime', 'cancelScheduledValues', 'cancelAndHoldAtTime'])
    p[k] = function (a) { if (k === 'setValueAtTime' || k.endsWith('RampToValueAtTime')) p.value = a; return p; };
  return p;
}
function node(ctx, extra = {}) {
  const n = {
    context: ctx, numberOfInputs: 1, numberOfOutputs: 1, channelCount: 2,
    connect(d) { return d; }, disconnect() {}, start() {}, stop() {}, addEventListener() {}, removeEventListener() {},
    gain: param(1), frequency: param(440), detune: param(0), Q: param(1), playbackRate: param(1), pan: param(0), delayTime: param(0),
    threshold: param(-24), knee: param(30), ratio: param(12), attack: param(0.003), release: param(0.25), offset: param(1),
    positionX: param(0), positionY: param(0), positionZ: param(0), orientationX: param(1), orientationY: param(0), orientationZ: param(0),
    setPosition() {}, setOrientation() {}, setPeriodicWave() {}, getFloatTimeDomainData() {}, getByteFrequencyData() {}, getFloatFrequencyData() {},
    ...extra,
  };
  return n;
}
function buffer(ch, len, sr) {
  const data = Array.from({ length: ch }, () => new Float32Array(len));
  return { numberOfChannels: ch, length: len, sampleRate: sr, duration: len / sr, getChannelData: (i) => data[i] };
}
function fakeCtx() {
  const ctx = { currentTime: 0, sampleRate: 8000, state: 'running', resume() { return Promise.resolve(); }, suspend() { return Promise.resolve(); }, close() { return Promise.resolve(); } };
  ctx.destination = node(ctx);
  ctx.listener = node(ctx, { forwardX: param(0), forwardY: param(0), forwardZ: param(-1), upX: param(0), upY: param(1), upZ: param(0) });
  ctx.createBuffer = (c, l, s) => buffer(c, l, s);
  for (const k of ['Gain', 'Oscillator', 'BufferSource', 'BiquadFilter', 'WaveShaper', 'Convolver', 'Delay', 'StereoPanner', 'Panner', 'DynamicsCompressor', 'Analyser', 'ConstantSource', 'ChannelMerger', 'ChannelSplitter'])
    ctx['create' + k] = () => node(ctx, { buffer: null, curve: null, type: '', loop: false, onended: null });
  ctx.createPeriodicWave = () => ({});
  ctx.decodeAudioData = () => Promise.reject(new Error('fake'));
  return ctx;
}

// ---------- 固定亂數（聲音層有 Math.random：噪音、號角間隔） ----------
function seedRandom(seed) { const m = R.mulberry32(seed); Math.random = m; }

// ---------- 情境 ----------
const DT = 1 / 60;
const SCEN = [
  { name: '第 0 區站著 40 秒', zone: 0, dur: 40, input: () => ({}) },
  { name: '從第 1 區一路往東走 90 秒', zone: 1, dur: 90, input: () => ({ mx: 1 }) },
  { name: '第 2 區來回走 40 秒', zone: 2, dur: 40, input: (g, t) => ({ mx: Math.floor(t / 4) % 2 ? -1 : 1 }) },
  { name: '城門區推門閂 30 秒', zone: -1, dur: 30, input: (g, t) => ({ mx: 1, push: t > 3, interact: t > 3 }) },
];

function run(audioPath, sc) {
  delete require.cache[require.resolve(audioPath)];
  seedRandom(12345);
  const realSI = globalThis.setInterval;
  globalThis.setInterval = () => 0;          // 不用真的計時器：每幀 update 已經會 scheduleTo
  const A = require(audioPath);
  const ctx = fakeCtx();
  const lv = R.createLevel({});
  const nZ = lv.level && lv.level.zones ? lv.level.zones.length : 5;
  const startZone = sc.zone < 0 ? nZ - 1 : sc.zone;
  const g = R.createLevel({ startZone, t0: 0 });
  if (process.env.DBG) console.error('create');
  const audio = A.createAudio(ctx, { t0: 0, log: true, T: g.T.CYCLE, blind: g.T.BLIND_LEN, timer: 'main' });
  globalThis.setInterval = realSI;
  const events = [];
  const errs = [];
  let t = 0;
  while (t < sc.dur) {
    t += DT;
    ctx.currentTime = t;
    try { g.step(t, sc.input(g, t)); } catch (e) { errs.push('規則 ' + e.message); break; }
    const out = g.out || [];
    for (const o of out) if (o && o.type === 'sfx') { try { audio.cue(o.a, o); } catch (e) { errs.push('cue ' + o.a + ' ' + e.message); } }
    if (process.env.DBG && Math.round(t * 60) % 60 === 0) console.error('t', t.toFixed(2), (audio.log || []).length);
    try { audio.update(g); } catch (e) { errs.push('update ' + e.message); break; }
  }
  const log = (audio.log || []).map((e) => JSON.stringify(e, (k, v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v)));
  try { audio.dispose(); } catch (e) { errs.push('dispose ' + e.message); }
  return { log, errs, zone: g.zone };
}

const [a, b] = process.argv.slice(2).map((p) => path.resolve(p));
let bad = 0;
for (const sc of SCEN) {
  const A1 = run(a || path.join(here, 'audio.js'), sc);
  const kinds = {};
  for (const s of A1.log) { const k = JSON.parse(s).type || '?'; kinds[k] = (kinds[k] || 0) + 1; }
  console.log(`\n■ ${sc.name}：${A1.log.length} 筆，最後在第 ${A1.zone} 區`, JSON.stringify(kinds));
  if (A1.errs.length) { bad++; console.log('  錯誤：', A1.errs.slice(0, 3)); }
  if (!b) continue;
  const B1 = run(b, sc);
  if (B1.errs.length) { bad++; console.log('  新版錯誤：', B1.errs.slice(0, 3)); }
  let diff = 0;
  const n = Math.max(A1.log.length, B1.log.length);
  for (let i = 0; i < n; i++) if (A1.log[i] !== B1.log[i]) { if (diff < 5) console.log(`  差 #${i}\n    舊 ${A1.log[i]}\n    新 ${B1.log[i]}`); diff++; }
  console.log(diff ? `  ✗ 有 ${diff} 筆不同（舊 ${A1.log.length}／新 ${B1.log.length}）` : '  ✓ 排程完全相同');
  if (diff) bad++;
}
process.exit(bad ? 1 : 0);
