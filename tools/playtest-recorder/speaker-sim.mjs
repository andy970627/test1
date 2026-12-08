#!/usr/bin/env node
/* 教室喇叭模擬（12/08，量測）：把錄好的有聲影片（record.mjs 的 playtest.mp4）或 wav 的聲音改成「教室喇叭聽起來的樣子」，
 * 畫面原樣複製，方便在耳機上預先聽 12/24 發表時觀眾會聽到什麼。只處理錄好的檔，不碰遊戲。
 *
 *   node tools/playtest-recorder/speaker-sim.mjs <輸入.mp4|.wav> [--out 輸出檔] [--hp 200] [--lp 7000]
 *        [--room 0.25] [--no-mono] [--peak -1.5]
 *
 * 處理順序（ffmpeg 一條濾鏡）：
 *   1. 單聲道：左右相加取平均（教室多半一顆或兩顆擺在一起的喇叭，左右方向聽不出來）。輸出仍是雙聲道，兩邊相同。
 *   2. 削低頻：兩級 200 Hz 高通（24 dB/oct），和 analyze.mjs 的「喇叭模擬」同一組，近似小喇叭出不來的低音。
 *   3. 削高頻：一級 7 kHz 低通（12 dB/oct），近似便宜喇叭與距離造成的高頻衰減。
 *   4. 房間殘響：aecho 四個反射（23～97 毫秒），量由 --room 控制（0＝不加，預設 0.25＝少量）。
 *   5. 峰值對齊：先量一次峰值，再把整段音量調到峰值 --peak dB（預設 −1.5），不用壓縮器，鼓的起音不變。
 * 結果另印兩組數字（原始、模擬）：平均音量、峰值、200 Hz 以下與 200～4000 Hz 的能量，寫進 <輸出>.json。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const FFMPEG = process.env.FFMPEG || 'ffmpeg';
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] != null ? argv[i + 1] : d; };
const has = k => argv.includes(k);
const flagsWithValue = new Set(['--out', '--hp', '--lp', '--room', '--peak']);
const input = argv.find((a, i) => !a.startsWith('--') && !flagsWithValue.has(argv[i - 1]));
if (!input || has('--help')) {
  console.log('用法：node tools/playtest-recorder/speaker-sim.mjs <輸入.mp4|.wav> [--out 檔] [--hp 200] [--lp 7000] [--room 0.25] [--no-mono] [--peak -1.5]');
  process.exit(input ? 0 : 2);
}
const HP = +opt('--hp', 200), LP = +opt('--lp', 7000), ROOM = +opt('--room', 0.25), PEAK = +opt('--peak', -1.5);
const MONO = !has('--no-mono');
for (const [k, v] of [['--hp', HP], ['--lp', LP], ['--room', ROOM], ['--peak', PEAK]]) if (!Number.isFinite(v)) { console.error(`[喇叭模擬] ${k} 要是數字`); process.exit(2); }
if (!fs.existsSync(input)) { console.error('[喇叭模擬] 找不到輸入檔', input); process.exit(2); }
const ext = path.extname(input).toLowerCase();
const isVideo = ext !== '.wav';
const out = path.resolve(opt('--out', input.replace(/(\.[^.]+)$/, '-教室喇叭$1')));

/** 組濾鏡：單聲道 → 高通 ×2 → 低通 → 殘響；最後一步的音量另外算 */
function chain() {
  const f = [];
  if (MONO) f.push('pan=stereo|c0=0.5*c0+0.5*c1|c1=0.5*c0+0.5*c1');
  if (HP > 0) f.push(`highpass=f=${HP}:poles=2`, `highpass=f=${HP}:poles=2`);
  if (LP > 0) f.push(`lowpass=f=${LP}:poles=2`);
  if (ROOM > 0) {
    const d = [23, 41, 67, 97], g = [1, .75, .55, .4].map(x => +(x * ROOM).toFixed(3));
    f.push(`aecho=1:1:${d.join('|')}:${g.join('|')}`);
  }
  return f;
}

function run(args) {
  const r = spawnSync(FFMPEG, args, { encoding: 'utf8', maxBuffer: 64 << 20 });
  if (r.status !== 0) { console.error('[喇叭模擬] ffmpeg 失敗：', (r.stderr || '').slice(-1500)); process.exit(1); }
  return r.stderr || '';
}
/** 量一段聲音（可帶前置濾鏡）的平均與峰值 dB */
function measure(file, pre = []) {
  const s = run(['-hide_banner', '-nostats', '-i', file, '-vn', '-af', [...pre, 'volumedetect'].join(','), '-f', 'null', '-']);
  const g = re => { const m = s.match(re); return m ? +m[1] : null; };
  return { meanDb: g(/mean_volume:\s*(-?[\d.]+) dB/), maxDb: g(/max_volume:\s*(-?[\d.]+) dB/) };
}
/** 頻帶能量：200 Hz 以下、200～4000 Hz 的平均音量（dB） */
function bands(file, pre = []) {
  return {
    lowDb: measure(file, [...pre, 'lowpass=f=200:poles=2', 'lowpass=f=200:poles=2']).meanDb,
    midDb: measure(file, [...pre, 'highpass=f=200:poles=2', 'lowpass=f=4000:poles=2']).meanDb,
  };
}

const f = chain();
const before = { ...measure(input), ...bands(input) };
const sim = measure(input, f);
const gain = sim.maxDb == null ? 0 : +(PEAK - sim.maxDb).toFixed(2);
const af = [...f, `volume=${gain}dB`].join(',');
const args = ['-y', '-hide_banner', '-loglevel', 'error', '-i', input, '-af', af];
if (isVideo) args.push('-map', '0:v:0?', '-map', '0:a:0', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart');
else args.push('-c:a', 'pcm_s16le');
run([...args, out]);
const after = { ...measure(out), ...bands(out) };

const res = {
  input: path.resolve(input), output: out,
  settings: { mono: MONO, highpassHz: HP, lowpassHz: LP, room: ROOM, peakDb: PEAK, gainDb: gain, filter: af },
  before, after,
};
fs.writeFileSync(out.replace(/\.[^.]+$/, '') + '.json', JSON.stringify(res, null, 2));
const row = (n, x) => `${n}｜平均 ${x.meanDb} dB｜峰值 ${x.maxDb} dB｜200 Hz 以下 ${x.lowDb} dB｜200～4000 Hz ${x.midDb} dB`;
console.log('[喇叭模擬] ' + row('原始', before));
console.log('[喇叭模擬] ' + row('模擬', after));
console.log(`[喇叭模擬] 輸出 ${out}（整體音量 ${gain >= 0 ? '+' : ''}${gain} dB 對齊峰值 ${PEAK} dB）`);
