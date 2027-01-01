// 低沉鼓聲試玩版（DRUM_VOICE 0～4）與撥弦替代（LYRE_VOICE 0～2）對照：離線算圖，不出聲，亂數固定。
// 每版算三段：平常（第 2 區站著聽，約兩圈）、起疑（警戒，要跟低音拍）、被追；另算撥弦主題一次。
// 量：整段響度（LUFS）、峰值、筆電喇叭模擬（150 Hz 低切）後的響度、各頻段能量、拍點清楚度、拍點時間是否完全相同。
// 用法：node tools/listen/low-drum-compare.mjs <輸出資料夾> [短音 0|1]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
const P = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../prototypes/troy-prologue');
const OUT = path.resolve(process.argv[2] || 'low-drum-out'), BANK = +(process.argv[3] || 0);
fs.mkdirSync(OUT, { recursive: true });
const ONLY = process.env.ONLY ? new RegExp(process.env.ONLY) : null;   // 只算名稱符合的場景
const SCENES = [['平常', {}, 22], ['起疑', { alarm: 0.6 }, 14], ['被追', { hunted: true }, 14]].filter((s) => !ONLY || ONLY.test(s[0]));
const browser = await chromium.launch({ args: ['--mute-audio'] });
async function open() {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('頁面錯誤', e.message));
  await page.goto('about:blank');
  for (const f of ['level-troy.js', 'level-troy-final.js', 'risset.js', 'audio.js']) await page.addScriptTag({ path: path.join(P, f) });
  await page.evaluate(() => {
    window.pack = (buf) => {
      const L = buf.getChannelData(0), R = buf.getChannelData(1), pcm = new Int16Array(L.length * 2);
      for (let i = 0; i < L.length; i++) { pcm[i * 2] = Math.max(-1, Math.min(1, L[i])) * 32767; pcm[i * 2 + 1] = Math.max(-1, Math.min(1, R[i])) * 32767; }
      let b = ''; const u = new Uint8Array(pcm.buffer); for (let i = 0; i < u.length; i += 32768) b += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(b);
    };
  });
  return page;
}
async function render(voice, s, DUR) {
  const page = await open();
  const r = await page.evaluate(async ({ voice, s, DUR, BANK }) => {
    let q = 11; Math.random = () => { q = (q * 1664525 + 1013904223) >>> 0; return q / 4294967296; };
    const SR = 48000, DT = 1 / 60, Rules = window.RissetRules, A = window.RissetAudio, t0 = 0.1, errs = [];
    A.CONST.DRUM_VOICE = voice; A.CONST.DRUM_BANK = BANK;
    if (BANK) { const w = new OfflineAudioContext(1, 128, SR), b = A.createAudio(w, { autoStart: false }); await b.drumBankReady(); b.dispose(); }
    const ctx = new OfflineAudioContext(2, SR * DUR, SR);
    const g = Rules.createLevel({ t0, lab: 'listen', level: Rules.resolveLevel(window.TroyLevelFinal) }); if (g.phase === 'intro' && g.start) g.start();
    const a = A.createAudio(ctx, { T: g.T.CYCLE, t0, blind: Rules.blindLen ? Rules.blindLen() : undefined, autoStart: false, log: true }); a.setMaster(0.8);
    const pl = g.player, px = pl.x, pz = pl.z;
    const pin = () => { for (const e of g.guards) { e.x = px + 40; e.z = pz + 40; e.state = s.hunted ? 'hunted' : 'patrol'; e.susp = 0; e.search = null; } pl.x = px; pl.z = pz; };
    const frame = (t) => { pin(); if (g.phase === 'play') g.step(t, {}); pin(); g.hunted = !!s.hunted; g.alarm = s.alarm || 0; a.setListener({ x: px, z: pz, yaw: 0 }); a.update(g); if (g.out) g.out.splice(0); };
    (function sched(i) { if (i > (DUR - 0.02) / DT) return; ctx.suspend(i * DT).then(() => { try { frame(ctx.currentTime); } catch (e) { errs.push(String(e)); } sched(i + 1); ctx.resume(); }); })(1);
    const buf = await ctx.startRendering(), lg = (a.log || (a.getLog && a.getLog()) || []);
    const beats = lg.filter((v) => v.type === 'beat').map((v) => +v.t.toFixed(6)).sort((x, y) => x - y), bass = lg.filter((v) => v.type === 'bass').map((v) => v.t), types = [...new Set(lg.map((v) => v.type))];
    return { wav: window.pack(buf), beats, bass, types, errs: errs.slice(0, 2), name: a.drumVoiceNames[voice] };
  }, { voice, s, DUR, BANK });
  await page.close(); return r;
}
// 單獨打：一般位置三下、鼓邊三下、中央一下（x＝playHit 的速度位置）；量耳機與筆電模擬下的頻譜重心（愈低愈沉）
async function singles(v) {
  const page = await open();
  const r = await page.evaluate(async ({ v, BANK }) => {
    let q = 5; Math.random = () => { q = (q * 1664525 + 1013904223) >>> 0; return q / 4294967296; };
    const A = window.RissetAudio, SR = 48000; A.CONST.DRUM_VOICE = v; A.CONST.DRUM_BANK = BANK;
    if (BANK) { const w = new OfflineAudioContext(1, 128, SR), b = A.createAudio(w, { autoStart: false }); await b.drumBankReady(); b.dispose(); }
    const ctx = new OfflineAudioContext(2, SR * 6, SR), a = A.createAudio(ctx, { autoStart: false, mute: { rhythm: true, bass: true, ambient: true, music: true } });
    [0.375, 0.375, 0.375, 0.625, 0.625, 0.625, 0.125].forEach((x, i) => a._hit(x, 0.1 + i * 0.8, 0.6, ctx.destination));
    const buf = await ctx.startRendering(), d = buf.getChannelData(0), s = Math.floor(0.1 * SR), N = Math.floor(0.6 * SR), cen = (hp) => { let a = 0, b = 0; for (let f = 20; f < 3000; f += 5) { let re = 0, im = 0; const w = 2 * Math.PI * f / SR; for (let k = 0; k < N; k += 4) { re += d[s + k] * Math.cos(w * k); im -= d[s + k] * Math.sin(w * k); } const e = (re * re + im * im) / (1 + Math.pow(hp / f, 8)); a += e * f; b += e; } return Math.round(a / b); };
    return { wav: window.pack(buf), center: cen(0), centerLaptop: cen(150) };
  }, { v, BANK });
  await page.close(); return r;
}
async function lyres(v) {
  const page = await open();
  const r = await page.evaluate(async (v) => {
    let q = 5; Math.random = () => { q = (q * 1664525 + 1013904223) >>> 0; return q / 4294967296; };
    const A = window.RissetAudio, SR = 48000, ctx = new OfflineAudioContext(2, SR * 6, SR); A.CONST.LYRE_VOICE = v;
    const a = A.createAudio(ctx, { autoStart: false, mute: { rhythm: true, bass: true, ambient: true, music: true } });
    let t = 0.1; for (const n of A.THEME.notes) { a._lyre(n.midi, t, 0.3, ctx.destination); t += n.units * 0.38; }
    return { wav: window.pack(await ctx.startRendering()) };
  }, v);
  await page.close(); return r;
}
function save(name, b64) {
  const d = Buffer.from(b64, 'base64'), h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + d.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(48000, 24); h.writeUInt32LE(192000, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(d.length, 40);
  const f = path.join(OUT, name + '.wav'); fs.writeFileSync(f, Buffer.concat([h, d])); return f;
}
const ff = (f, af) => spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', f, '-af', af, '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
const lufs = (f, pre = '') => +/Summary:[\s\S]*?I:\s+(-?[\d.]+)/.exec(ff(f, pre + 'ebur128=framelog=quiet'))[1];
const vol = (f, pre = '') => { const e = ff(f, pre + 'astats=measure_perchannel=none'); return { rms: +/RMS level dB:\s+(-?[\d.inf]+)/.exec(e)[1], peak: +/Peak level dB:\s+(-?[\d.inf]+)/.exec(e)[1] }; };
// 拍點清楚度：每一拍前 40 毫秒與後 40 毫秒的能量差（dB）的中位數；只看前後 90 毫秒沒有別的拍的。lp＝先做筆電低切
function clarity(f, beats) {
  const raw = spawnSync('ffmpeg', ['-v', 'error', '-i', f, '-af', 'highpass=f=150,highpass=f=150', '-ac', '1', '-f', 'f32le', '-'], { maxBuffer: 1 << 28 }).stdout, x = new Float32Array(raw.buffer, raw.byteOffset, raw.length >> 2);
  const E = (a, b) => { let e = 1e-9; for (let i = Math.max(0, a * 48000 | 0); i < b * 48000 && i < x.length; i++) e += x[i] * x[i]; return e; };
  const u = [...new Set(beats.map((t) => +t.toFixed(3)))].filter((t, i, l) => t > 1.5 && (!i || t - l[i - 1] > 0.09)), d = u.map((t) => 10 * Math.log10(E(t, t + 0.04) / E(t - 0.045, t - 0.005))).sort((p, q) => p - q);
  return d.length ? +d[d.length >> 1].toFixed(1) : null;
}
const out = {}; let ref = {};
for (const [sn, s, dur] of SCENES) {
  const rs = await Promise.all([0, 1, 2, 3, 4].map((v) => render(v, s, dur)));
  rs.forEach((r, v) => {
    const f = save(`${sn}-${v}`, r.wav), a = vol(f), o = { name: r.name, lufs: lufs(f), laptop: lufs(f, 'highpass=f=150,highpass=f=150,'), peak: a.peak,
      low: vol(f, 'lowpass=f=120,').rms, mid: vol(f, 'highpass=f=120,lowpass=f=400,').rms, smack: vol(f, 'highpass=f=700,lowpass=f=1500,').rms, step: vol(f, 'highpass=f=1600,lowpass=f=2600,').rms, clear: clarity(f, r.beats),
      bassClear: r.bass.length ? clarity(f, r.bass) : null, beats: r.beats.length, same: JSON.stringify(r.beats) === JSON.stringify(rs[0].beats), errs: r.errs };
    if (!v) { ref[sn] = o; if (r.errs.length) console.log(r.errs, r.types); }
    out[`${sn}-${v}`] = o;
    console.log(sn, v, r.name, 'LUFS', o.lufs, '筆電', o.laptop, '峰值', o.peak.toFixed(1), '｜<120', o.low.toFixed(1), '120-400', o.mid.toFixed(1), '啪700-1500', o.smack.toFixed(1), '腳步帶', o.step.toFixed(1), '｜清楚度', o.clear, '低音拍', o.bassClear, '｜拍點', o.beats, o.same ? '相同' : '不同', r.errs.join());
  });
}
if (!ONLY || ONLY.test('單聲')) for (const v of [0, 1, 2, 3, 4]) { const r = await singles(v); save(`單聲-${v}`, r.wav); out[`單聲-${v}`] = { center: r.center, centerLaptop: r.centerLaptop }; console.log('單聲', v, '重心 Hz 耳機／筆電', r.center, r.centerLaptop); }
if (!ONLY || ONLY.test('撥弦')) for (const v of [0, 1, 2]) { const f = save(`撥弦-${v}`, (await lyres(v)).wav); out[`撥弦-${v}`] = { lufs: lufs(f), peak: vol(f).peak }; console.log('撥弦', v, out[`撥弦-${v}`]); }
fs.writeFileSync(path.join(OUT, `numbers${ONLY ? '-' + ONLY.source.replace(/\W/g, '') : ''}.json`), JSON.stringify(out, null, 1));
await browser.close();
