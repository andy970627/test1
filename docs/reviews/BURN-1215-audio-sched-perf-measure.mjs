// BURN-1215 audio-sched-perf 量測腳本（只讀：不改 audio.js，量測用的插樁副本寫在系統暫存區）。
// 沿用 prototypes/troy-prologue/audio-sched-check.mjs 的假 AudioContext，加上計時。
//
//   node docs/reviews/BURN-1215-audio-sched-perf-measure.mjs [--ticks 0|1|2] [--dur 秒] [--zone 區號] [--profile [--slow 毫秒]] [--seed N]
//
//   --ticks 0  只有每幀 audio.update（忽略計時器）
//   --ticks 1  再加主執行緒 setInterval 25 毫秒的 tick（Worker 建不起來時的實況）
//   --ticks 2  Worker 與主執行緒計時器同時各送 tick（有 Worker 的瀏覽器實況，審查說的「每秒約 80 次」）
//   --profile  用插樁副本把 scheduleTo 的時間拆項（會讓每筆多幾十奈秒，總數偏高，只看比例）
// 情境：真規則、有衛兵、第 2 區起一路往東走，規則自己算的 DRIVE（跑起來是 1.0）。
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const proto = path.resolve(here, '../../prototypes/troy-prologue');
const R = require(path.join(proto, 'risset.js'));

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const TICKS = +opt('ticks', 2), DUR = +opt('dur', 60), ZONE = +opt('zone', 2), SEED = +opt('seed', 12345);
const PROFILE = argv.includes('--profile');
const SLOW = +opt('slow', 5);   // 慢幀門檻（毫秒），只在 --profile 用

// ---------- 假的 Web Audio（同 audio-sched-check.mjs） ----------
function param(v = 0) {
  const p = { value: v, defaultValue: v, minValue: -3.4e38, maxValue: 3.4e38 };
  for (const k of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime', 'setValueCurveAtTime', 'cancelScheduledValues', 'cancelAndHoldAtTime'])
    p[k] = function (a) { if (k === 'setValueAtTime' || k.endsWith('RampToValueAtTime')) p.value = a; return p; };
  return p;
}
function node(ctx, extra = {}) {
  return {
    context: ctx, numberOfInputs: 1, numberOfOutputs: 1, channelCount: 2,
    connect(d) { return d; }, disconnect() {}, start() {}, stop() {}, addEventListener() {}, removeEventListener() {},
    gain: param(1), frequency: param(440), detune: param(0), Q: param(1), playbackRate: param(1), pan: param(0), delayTime: param(0),
    threshold: param(-24), knee: param(30), ratio: param(12), attack: param(0.003), release: param(0.25), offset: param(1),
    positionX: param(0), positionY: param(0), positionZ: param(0), orientationX: param(1), orientationY: param(0), orientationZ: param(0),
    setPosition() {}, setOrientation() {}, setPeriodicWave() {}, getFloatTimeDomainData() {}, getByteFrequencyData() {}, getFloatFrequencyData() {},
    ...extra,
  };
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

// ---------- 插樁副本（只在 --profile） ----------
const ACC = {}, CNT = {};
globalThis.__acc = (n, ms) => { ACC[n] = (ACC[n] || 0) + ms; CNT[n] = (CNT[n] || 0) + 1; };
globalThis.__last = 0;
globalThis.__cnt = (n) => { CNT[n] = (CNT[n] || 0) + 1; };
function wrapFn(src, name, key = name, setLast = false) {
  const re = new RegExp('function ' + name + '\\(');
  if (!re.test(src)) throw new Error('找不到 function ' + name);
  const w = `function ${name}(){var __a=performance.now();try{return ${name}__o.apply(this,arguments)}finally{var __d=performance.now()-__a;__acc('${key}',__d);${setLast ? '__last=__d;' : ''}}}\n    `;
  return src.replace(re, w + `function ${name}__o(`);
}
function buildProfiled() {
  let s = fs.readFileSync(path.join(proto, 'audio.js'), 'utf8');
  for (const n of ['scheduleTo', 'scheduleBeatsNew', 'scheduleFakeTails', 'scheduleLinear', 'scheduleMusic', 'planShep', 'scheduleCoverHits', 'windowsBetween', 'drainCalib', 'driveTimbre', 'addEvent'])
    s = wrapFn(s, n);
  s = wrapFn(s, 'dnGain', 'dnGain', true);
  // 低於門檻而丟掉的拍 vs 真的排出去的拍：各自吃多少 dnGain
  const flt = 'if (g < C.DN_MIN_GAIN || (j >= nL + 2 && g < C.DRIVE_MIN_GAIN)) continue;';
  if (!s.includes(flt)) throw new Error('找不到門檻判斷');
  s = s.replace(flt, "{ var __s = (g < C.DN_MIN_GAIN || (j >= nL + 2 && g < C.DRIVE_MIN_GAIN)); __acc(__s ? 'dnGain:丟掉的拍' : 'dnGain:排出的拍', __last); if (__s && j >= nL + 2) __acc('  其中 DRIVE 疊上的三條', __last); if (__s) continue; }");
  // Gate.plan 合計
  const gp = 'Gate.prototype.force = function';
  if (!s.includes(gp)) throw new Error('找不到 Gate.force');
  s = s.replace(gp, "(function(){var o=Gate.prototype.plan;Gate.prototype.plan=function(){var a=performance.now();try{return o.apply(this,arguments)}finally{__acc('Gate.plan',performance.now()-a)}}})();\n    " + gp);
  const f = path.join(os.tmpdir(), 'burn1215-audio-profiled.js');
  fs.writeFileSync(f, s);
  return f;
}

// ---------- 跑 ----------
const DT = 1 / 60, TICK = 0.025;
function pct(a, q) { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; }
const stat = (a) => ({ n: a.length, mean: a.reduce((x, y) => x + y, 0) / a.length, p50: pct(a, 0.5), p99: pct(a, 0.99), p999: pct(a, 0.999), max: Math.max(...a) });
const f2 = (x) => x.toFixed(2);

function run(audioPath) {
  delete require.cache[require.resolve(audioPath)];
  Math.random = R.mulberry32(SEED);
  const realSI = globalThis.setInterval;
  let tickFn = null;
  globalThis.setInterval = (f) => { tickFn = f; return 0; };
  const A = require(audioPath);
  const ctx = fakeCtx();
  const g = R.createLevel({ startZone: ZONE, t0: 0 });
  const audio = A.createAudio(ctx, { t0: 0, log: false, T: g.T.CYCLE, blind: g.T.BLIND_LEN, timer: 'main' });
  globalThis.setInterval = realSI;
  const upd = [], tk = [], frameSum = [];
  const snap = () => Object.assign({}, ACC);
  globalThis.__slow = { n: 0, ms: 0, by: {} };
  let t = 0, nextTick = TICK, scheduled = 0, drive = [];
  while (t < DUR) {
    t += DT; ctx.currentTime = t;
    g.step(t, { mx: 1 });
    for (const o of g.out || []) if (o && o.type === 'sfx') { try { audio.cue(o.a, o); } catch (e) { /* 同 sched-check */ } }
    const s0 = PROFILE ? snap() : null;
    const a = performance.now(); audio.update(g); const du = performance.now() - a;
    upd.push(du);
    let fr = du;
    while (nextTick <= t) {             // 這一幀區間內到期的計時器 tick（Worker＋主執行緒各一次＝2）
      if (TICKS > 0 && tickFn) for (let i = 0; i < TICKS; i++) { const b = performance.now(); tickFn(); const dt = performance.now() - b; tk.push(dt); fr += dt; }
      nextTick += TICK;
    }
    frameSum.push(fr);
    if (PROFILE && fr > SLOW) {         // 慢幀（> SLOW 毫秒）各項各佔多少
      const sl = globalThis.__slow; sl.n++; sl.ms += fr;
      for (const k of Object.keys(ACC)) sl.by[k] = (sl.by[k] || 0) + (ACC[k] - (s0[k] || 0));
    }
    drive.push(g.drive || 0);
  }
  try { audio.dispose(); } catch (e) { /* ignore */ }
  return { upd, tk, frameSum, zone: g.zone, drive: drive.reduce((x, y) => x + y, 0) / drive.length };
}

const warm = run(path.join(proto, 'audio.js'));           // 暖機（JIT），結果丟掉
const file = PROFILE ? buildProfiled() : path.join(proto, 'audio.js');
for (const k of Object.keys(ACC)) { delete ACC[k]; delete CNT[k]; }
const r = run(file);
const u = stat(r.upd), k = r.tk.length ? stat(r.tk) : null, fs_ = stat(r.frameSum);
console.log(`情境：第 ${ZONE} 區起往東走 ${DUR} 秒（結束在第 ${r.zone} 區），平均 DRIVE ${f2(r.drive)}，ticks=${TICKS}，${PROFILE ? '插樁副本（數字偏高）' : '原版 audio.js'}`);
console.log(`audio.update   n=${u.n}  平均 ${f2(u.mean)}  p50 ${f2(u.p50)}  p99 ${f2(u.p99)}  p99.9 ${f2(u.p999)}  最差 ${f2(u.max)} 毫秒`);
if (k) console.log(`tick(scheduleTo) n=${k.n}  平均 ${f2(k.mean)}  p50 ${f2(k.p50)}  p99 ${f2(k.p99)}  p99.9 ${f2(k.p999)}  最差 ${f2(k.max)} 毫秒`);
console.log(`每幀合計(update+該幀 tick) 平均 ${f2(fs_.mean)}  p99 ${f2(fs_.p99)}  p99.9 ${f2(fs_.p999)}  最差 ${f2(fs_.max)} 毫秒（一幀預算 16.7）`);
console.log(`scheduleTo 每秒呼叫次數：${((u.n + (k ? k.n : 0)) / DUR).toFixed(1)}（update ${(u.n / DUR).toFixed(1)}＋tick ${(k ? k.n / DUR : 0).toFixed(1)}）`);
const sum = (a) => a.reduce((x, y) => x + y, 0);
console.log(`主執行緒花在排程的總時間：${f2((sum(r.upd) + sum(r.tk)) / DUR)} 毫秒／秒（update ${f2(sum(r.upd) / DUR)}＋tick ${f2(sum(r.tk) / DUR)}）`);
if (PROFILE) {
  const tot = ACC.scheduleTo || 1;
  console.log(`\n--- 插樁（含巢狀，inclusive；scheduleTo 共 ${CNT.scheduleTo} 次、${f2(tot)} 毫秒）---`);
  for (const key of Object.keys(ACC).sort((a, b) => ACC[b] - ACC[a])) console.log(`${key.padEnd(18)} ${String(CNT[key]).padStart(7)} 次  ${f2(ACC[key]).padStart(9)} 毫秒  佔 scheduleTo ${(ACC[key] / tot * 100).toFixed(1)}%`);
  const sl = globalThis.__slow;
  if (sl && sl.n) {
    console.log(`\n--- 慢幀（update＋該幀 tick > ${SLOW} 毫秒）共 ${sl.n} 幀、合計 ${f2(sl.ms)} 毫秒；各項（inclusive）---`);
    for (const key of Object.keys(sl.by).sort((a, b) => sl.by[b] - sl.by[a])) console.log(`${key.padEnd(18)} ${f2(sl.by[key]).padStart(9)} 毫秒  佔慢幀 ${(sl.by[key] / sl.by.scheduleTo * 100).toFixed(1)}%（以 scheduleTo 為 100）`);
  }
}
