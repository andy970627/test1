// 衛兵位置聽不聽得出來（12/22 設計串「讓玩家判斷得出敵人在哪」）：離線算圖，不出聲、亂數固定可重現。
// 場景：期末地圖神殿廣場（?lab=listen 同一區），玩家站著不動面朝北；一名巡邏衛兵照固定路線走過：
//   在你左邊 3 公尺外走一直線：左前 10 公尺 → 正左 3 公尺 → 左後 8 公尺，全程 14 秒。衛兵狀態釘在巡邏（不起疑），量的是「還沒被發現前」聽不聽得出他在哪。
// 輸出：每版一個 48 kHz 立體聲 WAV＋ numbers.json（鼓、衛兵各自的音量與左右差）。
// 用法：node tools/listen/render-enemy-sense.mjs <輸出資料夾>
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const P = path.resolve(here, '../../prototypes/troy-prologue');
const OUT = path.resolve(process.argv[2] || 'enemy-sense-out');
fs.mkdirSync(OUT, { recursive: true });
const DUR = 14;
// 12/22 晚改版：聲音已正式加上 GUARD_HEAR 0～3 檔（audio.js），改成直接比四檔；設計串的六版原稿在 git 歷史（PR 108）。
// breath：[開始, 結束] 秒按住屏息；C：改的聲音常數；lat：走的直線離你幾公尺（預設 3）；state：衛兵狀態；最近那一段同時量會不會破音
const B = [4, 9.5], OFF = { GUARD_HEAR: 0, MOVES_VOICE_MUL: 0 }, NM = ['現行', '小', '中', '大'];
const LV = [0, 1, 2, 3], JOBS = [];
for (const n of LV) JOBS.push([`站著-${n}${NM[n]}`, { C: { GUARD_HEAR: n } }], [`屏息-${n}${NM[n]}`, { C: { GUARD_HEAR: n }, breath: B }]);
JOBS.push(['x-只有鼓', { C: OFF, hidden: true }]);
// 屏息時鼓退的量跟檔位走，所以每檔要有自己的「只有鼓」：voice 設 0（GUARD_HEAR_LEVELS 由頁面內改）
for (const n of LV) JOBS.push([`x-只有鼓-屏息${n}`, { C: n ? { GUARD_HEAR: n } : OFF, mute: n, breath: B, hidden: true }]);
// 破音檢查：衛兵貼著你走過去（0.8 公尺）、屏息；和追殺中貼身
for (const n of LV) JOBS.push([`y-貼身屏息-${n}`, { C: { GUARD_HEAR: n }, breath: B, lat: 0.8, hidden: true }], [`y-貼身追殺-${n}`, { C: { GUARD_HEAR: n }, lat: 0.8, state: 'hunted', hidden: true }]);
async function render(page, job) {
  return page.evaluate(async ({ job, DUR }) => {
    let s = 12345; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };   // 固定亂數：各版可以相減
    const SR = 48000, DT = 1 / 60, Rules = window.RissetRules, A = window.RissetAudio;
    const lv = job.mute ? A.CONST.GUARD_HEAR_LEVELS[job.mute] : null, v0 = lv && lv.voice; if (lv) lv.voice = 0;
    const C0 = {}; for (const k in job.C) { C0[k] = A.CONST[k]; A.CONST[k] = job.C[k]; }
    const ctx = new OfflineAudioContext(2, Math.ceil(SR * DUR), SR), t0 = 0.1;
    const g = Rules.createLevel({ t0, lab: 'listen', level: Rules.resolveLevel(window.TroyLevelFinal) });
    if (g.phase === 'intro' && g.start) g.start();
    const audio = A.createAudio(ctx, { T: g.T.CYCLE, t0, blind: Rules.blindLen ? Rules.blindLen() : undefined, autoStart: false });
    audio.setMaster(0.8);
    const pl = g.player, px = pl.x, pz = pl.z; pl.yaw = 0;   // 面朝 −z
    const first = g.guards.find((q) => q.active !== false);
    const log = [];
    function pin(t) {
      const u = Math.min(1, t / DUR);
      const gx = px - (job.lat || 3), gz = pz - 9.5 + 17 * u;   // 左邊 3 公尺外一直線：左前 → 正左（最近 3 公尺）→ 左後
      for (const q of g.guards) {
        if (q === first) { q.x = gx; q.z = gz; q.state = job.state || 'patrol'; q.susp = 0; q.search = null; q.check = null; }
        else q.active = false;
      }
      g.hunted = false; pl.x = px; pl.z = pz; pl.yaw = 0;
      return Math.hypot(gx - px, gz - pz);
    }
    function frame(t) {
      pin(t);
      if (g.phase === 'play') g.step(t, { breath: !!(job.breath && t >= job.breath[0] && t < job.breath[1]) });
      const d = pin(t);
      audio.setListener({ x: pl.x, z: pl.z, yaw: pl.yaw }); audio.update(g);
      const out = g.out ? g.out.splice(0) : [];
      for (const e of out) if (e && e.type === 'sfx') { if (!/^step/.test(String(e.a))) log.push([+t.toFixed(2), e.a]); }   // 不播規則事件音：只聽鼓和衛兵
      if (Math.abs(t * 2 - Math.round(t * 2)) < DT) log.push([+t.toFixed(1), 'd=' + d.toFixed(1), g.phase, first.state, pl.breathing ? '屏息' : '', 'T=' + (g.cycle && g.cycle.T ? g.cycle.T.toFixed(1) : '')]);
    }
    const frames = Math.floor((DUR - 0.02) / DT);
    (function sched(i) { if (i > frames) return; ctx.suspend(i * DT).then(() => { try { frame(ctx.currentTime); } catch (e) { log.push(['錯誤', String(e && e.stack || e)]); } sched(i + 1); ctx.resume(); }); })(1);
    frame(0);
    const buf = await ctx.startRendering();
    for (const k in C0) A.CONST[k] = C0[k];
    if (lv) lv.voice = v0;
    try { audio.dispose(); } catch (e) {}
    return { L: Array.from(buf.getChannelData(0)), R: Array.from(buf.getChannelData(1)), log };
  }, { job, DUR });
}
function wav(L, R, sr = 48000) {
  const pcm = Buffer.alloc(L.length * 4);
  for (let i = 0; i < L.length; i++) { pcm.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(L[i] * 32767))), 4 * i); pcm.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(R[i] * 32767))), 4 * i + 2); }
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
const dB = (x) => +(20 * Math.log10(Math.max(x, 1e-9))).toFixed(1);
const rms = (a, i0, i1) => { let s = 0; for (let i = i0; i < i1; i++) s += a[i] * a[i]; return Math.sqrt(s / Math.max(1, i1 - i0)); };
const peak = (a, i0, i1) => { let m = 0; for (let i = i0; i < i1; i++) { const v = Math.abs(a[i]); if (v > m) m = v; } return m; };

const b = await chromium.launch({ args: ['--mute-audio'] });
const page = await b.newPage();
page.on('pageerror', (e) => console.log('頁面錯誤', String(e)));
await page.goto('about:blank');
for (const f of ['level-troy.js', 'level-troy-final.js', 'risset.js']) await page.addScriptTag({ content: fs.readFileSync(path.join(P, f), 'utf8') });
await page.addScriptTag({ content: fs.readFileSync(process.env.AUDIO_JS || path.join(P, 'audio.js'), 'utf8') });   // AUDIO_JS：換另一份 audio.js 來比（例如改之前的）
// ONLY＝正規式：只算名字符合的那幾段、印破音數字就結束（全部算完約 8 分鐘，分批可同時跑）
const ONLY = process.env.ONLY ? new RegExp(process.env.ONLY) : null;
const R = {};
for (const [name, job] of JOBS) {
  if (ONLY && !ONLY.test(name)) continue;
  R[name] = await render(page, job); if (!job.hidden) fs.writeFileSync(path.join(OUT, name + '.wav'), wav(R[name].L, R[name].R)); }
await b.close();
// 破音：輸出限制器膝點 0.6 以內是線性的，超過的樣本才會被壓；和現行比多了多少
const clip = Object.fromEntries(Object.entries(R).map(([k, v]) => { let m = 0, o = 0; for (const a of [v.L, v.R]) for (const x of a) { const y = Math.abs(x); if (y > m) m = y; if (y > 0.6) o++; } return [k, { 峰值dB: dB(m), 被壓樣本百分比: +(100 * o / (2 * v.L.length)).toFixed(3) }]; }));
if (ONLY) { console.log(JSON.stringify(clip)); process.exit(0); }
// 每 2 秒一窗：鼓（只有鼓那版）對衛兵（整體減掉鼓）的峰值與 RMS、衛兵聲的左右差
const pairs = LV.flatMap((n) => [[`站著-${n}${NM[n]}`, 'x-只有鼓'], [`屏息-${n}${NM[n]}`, `x-只有鼓-屏息${n}`]]);
const numbers = { 說明: '每 2 秒一窗。鼓＝衛兵靜音那版；衛兵＝整體減鼓。單位 dBFS；左右差＝衛兵聲左聲道減右聲道（正＝偏左）。', 路線: R['站著-0現行'].log.filter((x) => String(x[1]).startsWith('d=')), 各版: {} };
for (const [full, drums] of pairs) {
  const F = R[full], D = R[drums], rows = [];
  for (let w = 0; w < DUR / 2; w++) {
    const i0 = w * 2 * 48000, i1 = Math.min(F.L.length, i0 + 2 * 48000);
    const gL = new Float32Array(i1 - i0), gR = new Float32Array(i1 - i0), dM = new Float32Array(i1 - i0);
    for (let i = i0; i < i1; i++) { gL[i - i0] = F.L[i] - D.L[i]; gR[i - i0] = F.R[i] - D.R[i]; dM[i - i0] = Math.max(Math.abs(D.L[i]), Math.abs(D.R[i])); }
    const gp = Math.max(peak(gL, 0, gL.length), peak(gR, 0, gR.length));
    rows.push({ 秒: w * 2 + '～' + (w * 2 + 2), 鼓峰值: dB(peak(dM, 0, dM.length)), 鼓RMS: dB(rms(dM, 0, dM.length)), 衛兵峰值: dB(gp), 衛兵RMS: dB(Math.hypot(rms(gL, 0, gL.length), rms(gR, 0, gR.length)) / Math.SQRT2), 衛兵比鼓峰值: +(dB(gp) - dB(peak(dM, 0, dM.length))).toFixed(1), 左右差: +(dB(rms(gL, 0, gL.length)) - dB(rms(gR, 0, gR.length))).toFixed(1) });
  }
  numbers.各版[full] = rows;
}
numbers.破音 = clip;
numbers.事件 = Object.fromEntries(Object.entries(R).map(([k, v]) => [k, v.log.filter((x) => !String(x[1]).startsWith('d='))]));
fs.writeFileSync(path.join(OUT, 'numbers.json'), JSON.stringify(numbers, null, 1));
for (const [k, rows] of Object.entries(numbers.各版)) console.log(k, rows.map((x) => x.衛兵比鼓峰值 + '（左右' + x.左右差 + '）').join(' '));
console.log(JSON.stringify(numbers.破音, null, 1));
