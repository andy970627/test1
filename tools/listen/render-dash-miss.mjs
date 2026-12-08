// 試聽短音檔（12/08）：衝刺沒成立的悶腳步 dash_miss 三種音量，加上「重來時聲音演一次」被聽到、被看到各一段。
// 在無頭 Chromium 用 OfflineAudioContext 離線算圖（不出聲、可重現），場景是衛兵全倒的街上（?lab=drive，鼓照規則響），
// 每 1/60 秒推一步規則，照遊戲順序 setListener → update → 規則事件 sfx → cue。不正規化，各版本音量可以直接比。
//
// 用法：node tools/listen/render-dash-miss.mjs <輸出資料夾>
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const P = path.resolve(here, '../../prototypes/troy-prologue');
const OUT = path.resolve(process.argv[2] || 'listen-out');
fs.mkdirSync(OUT, { recursive: true });

// 衝刺版：2 秒一聲 step_loud（離拍腳步，對照用），之後 4、6.5、9 秒各一聲 dash_miss
const DASH_AT = [{ t: 2, cue: 'step_loud' }, { t: 4, cue: 'dash_miss' }, { t: 6.5, cue: 'dash_miss' }, { t: 9, cue: 'dash_miss' }];
// 演一次：3 秒被抓（caught），5.5 秒按 R 重來，重來後 REPLAY_DELAY 秒演
const REPLAY_AT = (cause) => [{ t: 3, do: 'fail', cause }, { t: 5.5, do: 'retry' }];
const JOBS = [
  ['01-衝刺沒踩拍-A小-0.12-預設', { dur: 11, C: { DASH_MISS_GAIN: 0.12 }, at: DASH_AT }],
  ['01-衝刺沒踩拍-B中-0.25', { dur: 11, C: { DASH_MISS_GAIN: 0.25 }, at: DASH_AT }],
  ['01-衝刺沒踩拍-C大-0.5', { dur: 11, C: { DASH_MISS_GAIN: 0.5 }, at: DASH_AT }],
  ['02-重來演一次-被聽到', { dur: 9, C: {}, at: REPLAY_AT('step') }],
  ['02-重來演一次-被看到', { dur: 9, C: {}, at: REPLAY_AT('seen') }],
];

async function render(page, job) {
  return page.evaluate(async (job) => {
    const SR = 48000, DT = 1 / 60;
    const Rules = window.RissetRules, A = window.RissetAudio;
    const C0 = {}; for (const k in job.C) { C0[k] = A.CONST[k]; A.CONST[k] = job.C[k]; }
    const ctx = new OfflineAudioContext(2, Math.ceil(SR * job.dur), SR);
    const t0 = 0.1;
    const g = Rules.createLevel({ t0, lab: 'drive' });
    if (g.phase === 'intro' && g.start) g.start();
    const blind = typeof Rules.blindLen === 'function' ? Rules.blindLen() : undefined;
    const audio = A.createAudio(ctx, { T: g.T.CYCLE, t0, blind, autoStart: false, log: true });
    audio.setMaster(0.8);
    let wasBlind = false; const ev = [];
    function frame(t) {
      for (const a of job.at) if (!a.done && t >= a.t) {
        a.done = true;
        if (a.cue) { audio.cue(a.cue, { x: g.player.x, z: g.player.z }); ev.push([+t.toFixed(2), a.cue]); }
        else if (a.do === 'fail') { g.phase = 'fail'; g.failCause = a.cause; audio.cue('caught'); ev.push([+t.toFixed(2), 'caught ' + a.cause]); }
        else if (a.do === 'retry') { g.failCause = null; g.phase = 'play'; ev.push([+t.toFixed(2), 'retry']); }
      }
      if (g.phase === 'play') g.step(t, {});
      const Pl = g.player; if (Pl) audio.setListener({ x: Pl.x, z: Pl.z, yaw: Pl.yaw });
      audio.update(g);
      const bn = !!(g.cycle && g.cycle.blind);
      if (bn && !wasBlind && g.phase === 'play') audio.cue('blind');
      wasBlind = bn;
      for (const e of (g.out ? g.out.splice(0) : [])) if (e && e.type === 'sfx') audio.cue(e.a, e);
    }
    const frames = Math.floor((job.dur - 0.02) / DT);
    function sched(i) {
      if (i > frames) return;
      ctx.suspend(i * DT).then(() => { try { frame(ctx.currentTime); } catch (e) { ev.push(['錯誤', String(e && e.stack || e)]); } sched(i + 1); ctx.resume(); });
    }
    sched(1); frame(0);
    const buf = await ctx.startRendering();
    for (const k in C0) A.CONST[k] = C0[k];
    for (const e of audio.log) if (e.type === 'replay') ev.push([+e.t.toFixed(2), 'replay ' + e.kind]);
    try { audio.dispose(); } catch (e) {}
    const L = buf.getChannelData(0), R = buf.getChannelData(1);
    // 每個事件後 0.25 秒的峰值（dB），看 dash_miss 和 step_loud 差多少
    const near = job.at.filter((a) => a.cue).map((a) => {
      let pk = 0; const i0 = Math.floor(a.t * SR), i1 = Math.floor((a.t + 0.25) * SR);
      for (let i = i0; i < i1 && i < L.length; i++) pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i]));
      return [a.cue, +(20 * Math.log10(pk || 1e-9)).toFixed(1)];
    });
    const i16 = new Int16Array(L.length * 2); let pk = 0;
    for (let i = 0; i < L.length; i++) {
      pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i]));
      i16[2 * i] = Math.max(-32768, Math.min(32767, Math.round(L[i] * 32767)));
      i16[2 * i + 1] = Math.max(-32768, Math.min(32767, Math.round(R[i] * 32767)));
    }
    const u8 = new Uint8Array(i16.buffer); let s = ''; const CH = 0x8000;
    for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
    return { b64: btoa(s), peak: pk, near, ev };
  }, job);
}

function wav(pcm, sr = 48000) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

const b = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
const page = await b.newPage();
page.on('pageerror', (e) => console.log('頁面錯誤', String(e)));
await page.goto('about:blank');
for (const f of ['level-troy.js', 'risset.js', 'audio.js']) await page.addScriptTag({ content: fs.readFileSync(path.join(P, f), 'utf8') });
for (const [name, job] of JOBS) {
  const r = await render(page, job);
  fs.writeFileSync(path.join(OUT, name + '.wav'), wav(Buffer.from(r.b64, 'base64')));
  console.log(name, JSON.stringify({ 峰值dB: +(20 * Math.log10(r.peak || 1e-9)).toFixed(1), 事件後峰值: r.near, 事件: r.ev }));
}
await b.close();
