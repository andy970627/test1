// 試聽短音檔（12/08）：城門三擊落閂 latch_hit 三種音量。期末地圖 ?lab=gate（GATE_MODE 'hits'），玩家站在門閂旁，
// 每次盲區（掩護窗）一開就按一下 E，三擊後城門打開，再留 6 秒聽城門與號角。真規則每 1/60 秒推一步，
// 照遊戲順序 setListener → update → 盲區提示 → 規則事件 sfx → cue；OfflineAudioContext 離線算圖，不正規化，各版本音量可直接比。
//
// 用法：node tools/listen/render-gate-hits.mjs <輸出資料夾>
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const P = path.resolve(here, '../../prototypes/troy-prologue');
const OUT = path.resolve(process.argv[2] || 'listen-out');
fs.mkdirSync(OUT, { recursive: true });

const JOBS0 = [
  ['03-城門三擊-A小-1倍', { C: { LATCH_HIT_GAIN: 1 } }],
  ['03-城門三擊-B中-2倍-預設', { C: { LATCH_HIT_GAIN: 2 } }],
  ['03-城門三擊-C大-3倍', { C: { LATCH_HIT_GAIN: 3 } }],
];
const JOBS = process.env.GATE_JOBS ? JSON.parse(process.env.GATE_JOBS) : JOBS0;

async function render(page, job) {
  return page.evaluate(async (job) => {
    const SR = 48000, DT = 1 / 60, MAX = 40;
    const Rules = window.RissetRules, A = window.RissetAudio;
    const C0 = {}; for (const k in job.C) { C0[k] = A.CONST[k]; A.CONST[k] = job.C[k]; }
    const t0 = 4;   // 第一個掩護窗在 4 秒，前面先聽 4 秒城門區的音樂
    // 先用規則單獨跑一次，找出城門打開的時間，決定音檔長度（同樣輸入、同樣結果）
    function plan() {
      const g = Rules.createLevel({ t0, lab: 'gate', level: Rules.resolveLevel(window.TroyLevelFinal), T: { COVER_MODE: true } });
      g.step(0, {}); g.step(0, { start: true });
      let wasB = false, lastHit = -9, openAt = null;
      for (let i = 1; i < MAX / DT; i++) {
        const t = i * DT, b = !!(g.cycle && g.cycle.blind);
        const press = b && !wasB && t - lastHit > 1.05; if (press) lastHit = t;
        wasB = b;
        g.step(t, press ? { takedown: true } : {});
        for (const e of g.out.splice(0)) if (e && e.type === 'sfx' && /gate_open/.test(e.a)) openAt = t;
        if (openAt != null || g.phase !== 'play') break;
      }
      return { openAt, phase: g.phase };
    }
    const pl = plan();
    const dur = Math.min(MAX, (pl.openAt != null ? pl.openAt : MAX - 6) + 6);
    const ctx = new OfflineAudioContext(2, Math.ceil(SR * dur), SR);
    const g = Rules.createLevel({ t0, lab: 'gate', level: Rules.resolveLevel(window.TroyLevelFinal), T: { COVER_MODE: true } });
    g.step(0, {}); g.step(0, { start: true }); g.out.splice(0);
    const blind = typeof Rules.blindLen === 'function' ? Rules.blindLen() : undefined;
    const audio = A.createAudio(ctx, { T: g.T.CYCLE, t0, blind, autoStart: false });
    audio.setMaster(0.8);
    let wasBlind = false, pressB = false, lastHit = -9; const ev = [];
    function frame(t) {
      if (g.phase === 'play') {
        const b = !!(g.cycle && g.cycle.blind);
        const press = b && !pressB && t - lastHit > 1.05; if (press) lastHit = t;   // 上一幀已進盲區（掩護窗）：按一下 E
        pressB = b;
        g.step(t, press ? { takedown: true } : {});
      }
      const Pl = g.player; if (Pl) audio.setListener({ x: Pl.x, z: Pl.z, yaw: Pl.yaw });
      audio.update(g);
      const bn = !!(g.cycle && g.cycle.blind);
      if (bn && !wasBlind && g.phase === 'play') audio.cue('blind');
      wasBlind = bn;
      for (const e of (g.out ? g.out.splice(0) : [])) if (e && e.type === 'sfx') {
        audio.cue(e.a, e);
        if (/latch|gate|caught|hunt|alert$/.test(String(e.a))) ev.push([+t.toFixed(2), e.a + (e.index != null ? ' ' + e.index : '')]);
      }
    }
    const frames = Math.floor((dur - 0.02) / DT);
    function sched(i) {
      if (i > frames) return;
      ctx.suspend(i * DT).then(() => { try { frame(ctx.currentTime); } catch (e) { ev.push(['錯誤', String(e && e.stack || e)]); } sched(i + 1); ctx.resume(); });
    }
    sched(1); frame(0);
    const buf = await ctx.startRendering();
    for (const k in C0) A.CONST[k] = C0[k];
    try { audio.dispose(); } catch (e) {}
    const L = buf.getChannelData(0), R = buf.getChannelData(1);
    const peakIn = (a, b) => { let pk = 0; for (let i = Math.floor(a * SR); i < Math.floor(b * SR) && i < L.length; i++) pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i])); return +(20 * Math.log10(pk || 1e-9)).toFixed(1); };
    const rmsIn = (a, b) => { let s2 = 0, n = 0; for (let i = Math.floor(a * SR); i < Math.floor(b * SR) && i < L.length; i++) { s2 += L[i] * L[i] + R[i] * R[i]; n += 2; } return +(10 * Math.log10(s2 / Math.max(1, n) || 1e-18)).toFixed(1); };
    // 每擊之後 0.05～0.9 秒（那一句）的平均音量，和前一個循環同一相位（窗開頭的重擊也在）比，差值≈這一擊多出來的響度
    const near = ev.filter((e) => /latch_hit/.test(e[1])).map((e) => ({ 擊: e[1], 峰值: peakIn(e[0], e[0] + 1), 句RMS: rmsIn(e[0] + 0.05, e[0] + 0.9), 句後段RMS: rmsIn(e[0] + 0.35, e[0] + 1.2), 上一循環同相位RMS: e[0] > 10 ? rmsIn(e[0] - 9.95, e[0] - 9.1) : null }));
    const i16 = new Int16Array(L.length * 2); let pk = 0;
    for (let i = 0; i < L.length; i++) {
      pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i]));
      i16[2 * i] = Math.max(-32768, Math.min(32767, Math.round(L[i] * 32767)));
      i16[2 * i + 1] = Math.max(-32768, Math.min(32767, Math.round(R[i] * 32767)));
    }
    const u8 = new Uint8Array(i16.buffer); let s = ''; const CH = 0x8000;
    for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
    return { b64: btoa(s), peak: pk, near, ev, dur, plan: pl };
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
for (const f of ['level-troy.js', 'level-troy-final.js', 'risset.js', 'audio.js']) await page.addScriptTag({ content: fs.readFileSync(path.join(P, f), 'utf8') });
for (const [name, job] of JOBS) {
  const r = await render(page, job);
  fs.writeFileSync(path.join(OUT, name + '.wav'), wav(Buffer.from(r.b64, 'base64')));
  console.log(name, JSON.stringify({ 秒: +r.dur.toFixed(1), 峰值dB: +(20 * Math.log10(r.peak || 1e-9)).toFixed(1), 每擊後一秒峰值: r.near, 事件: r.ev, 預跑: r.plan }));
}
await b.close();
