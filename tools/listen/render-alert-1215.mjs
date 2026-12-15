// 試聽短音檔（12/15）：警戒五層換層時機、補救拍提示音、轉搜索提示音。
// 這三樣遊戲裡還沒做（使用者要「實作前先試聽」），所以這裡不跑規則，改用照劇本排的示意：
//   - 樂器音色照抄 prototypes/troy-prologue/audio.js（低音拍 bassHit、四種打擊 lowDrum／frameDrum／clap／metal、
//     最響一擊 coverHit 一般版、起疑 alert 提示音），輸出經過同一條柔性限制器（膝點 0.6、天花板 OUT_CEIL_DB −1 dB），總音量 0.8。
//   - 低鼓固定 2.4 秒一下；最響一擊＝一圈結尾所有鼓同時落下。各層一圈幾下低鼓照 12/14 傾向：平常 5、靠近 4、起疑 3、被追 2（不打）、搜索 3。
//   - 「疊聲音」：越緊張疊越多層打擊、低鼓越響（docs/decisions/2026-12-15-設計方向確認六項.md 第 4 項）。
//     被追時這裡只用固定的快拍示意，真正的無限加速在另一條聲音串（PR 65），不在本檔。
// 在無頭 Chromium 用 OfflineAudioContext 算圖（不出聲），亂數固定種子，可重現；不正規化，同一題各版音量可直接比。
//
// 用法：node tools/listen/render-alert-1215.mjs <輸出資料夾>
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve(process.argv[2] || 'listen-out');
fs.mkdirSync(OUT, { recursive: true });

// 狀態：0 平常、1 靠近、2 起疑、3 被追、4 搜索
const STORY = [[0, 0], [9.7, 1], [18.9, 2], [22.4, 1], [31.5, 2], [36.0, 3], [41.6, 4]];   // 第 1 題的劇本：[秒, 想要的狀態]；搜索數完三下最響一擊自己回平常
const JOBS = [
  ['1A-換層時機-定案-緊張等下一下低鼓-放鬆等一圈', { story: STORY, mode: 'spec', dur: 74 }],
  ['1B-換層時機-對照-狀態一變馬上換', { story: STORY, mode: 'instant', dur: 74 }],
  ['1C-換層時機-對照-放鬆也只等下一下低鼓', { story: STORY, mode: 'beat', dur: 74 }],
  ['2A-補救拍-加重', { story: [[0, 2]], mode: 'spec', dur: 16, rescue: 'A', discover: 8.0 }],
  ['2B-補救拍-其他鼓讓開', { story: [[0, 2]], mode: 'spec', dur: 16, rescue: 'B', discover: 8.0 }],
  ['2C-補救拍-吸氣預告', { story: [[0, 2]], mode: 'spec', dur: 16, rescue: 'C', discover: 8.0 }],
  ['3A-轉搜索-最後一擊切斷', { story: [[0, 3], [9.9, 4]], mode: 'spec', dur: 42, search: 'A' }],
  ['3B-轉搜索-低沉下行兩音', { story: [[0, 3], [9.9, 4]], mode: 'spec', dur: 42, search: 'B' }],
  ['3C-轉搜索-衛兵遠去低吼', { story: [[0, 3], [9.9, 4]], mode: 'spec', dur: 42, search: 'C' }],
];

function pageMain(job) {
  // ---------- 固定種子亂數（mulberry32） ----------
  let rs = 12345; Math.random = function () { rs = rs + 0x6D2B79F5 | 0; let t = Math.imul(rs ^ rs >>> 15, 1 | rs); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const SR = 48000, BP = 2.4, T0 = 0.5;
  const NCYC = [5, 4, 3, 2, 3], RANK = [0, 1, 2, 4, 3];
  const BASSG = [0.3, 0.4, 0.5, 0.6, 0.5];
  const ctx = new OfflineAudioContext(2, Math.ceil(SR * job.dur), SR);
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  // ---------- 匯流排（照 audio.js 的形狀簡化） ----------
  function outCurve(knee, ceilDb, n) { n = n || 2048; const ceil = Math.pow(10, ceilDb / 20), k = Math.min(knee, ceil * 0.95), w = ceil - k, c = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1, ax = Math.abs(x); c[i] = ax <= k ? x : (x > 0 ? 1 : -1) * (k + w * Math.tanh((ax - k) / w)); } return c; }
  const comp = ctx.createWaveShaper(); comp.curve = outCurve(0.6, -1); comp.connect(ctx.destination);
  const master = ctx.createGain(); master.gain.value = 0.8; master.connect(comp);
  const noiseBuf = ctx.createBuffer(1, SR * 2, SR); { const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  function makeIR(sec, decay) { const len = Math.floor(SR * sec), b = ctx.createBuffer(2, len, SR);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let lp = 0; for (let i = 0; i < len; i++) { lp = lp * 0.6 + (Math.random() * 2 - 1) * 0.4; d[i] = lp * Math.pow(1 - i / len, decay); } } return b; }
  const rhythm = ctx.createGain(); rhythm.gain.value = 1;              // 疊上去的打擊（補救拍 B 版在這裡讓開）
  const rDry = ctx.createGain(); rDry.gain.value = 0.85; rhythm.connect(rDry); rDry.connect(master);
  const verb = ctx.createConvolver(); verb.buffer = makeIR(2.4, 3);
  const vSend = ctx.createGain(); vSend.gain.value = 0.28; rhythm.connect(vSend); vSend.connect(verb);
  const vOut = ctx.createGain(); vOut.gain.value = 0.6; verb.connect(vOut); vOut.connect(master);
  const bassBus = ctx.createGain(); bassBus.gain.value = 1;
  const bassGain = ctx.createGain(); bassGain.gain.value = BASSG[job.story[0][1]]; bassBus.connect(bassGain); bassGain.connect(master);
  const cueBus = ctx.createGain(); cueBus.gain.value = 1; cueBus.connect(master);
  const cueVerb = ctx.createConvolver(); cueVerb.buffer = makeIR(1.6, 2.5);
  const cueSend = ctx.createGain(); cueSend.gain.value = 0.35; cueBus.connect(cueSend); cueSend.connect(cueVerb);
  const cueVO = ctx.createGain(); cueVO.gain.value = 0.5; cueVerb.connect(cueVO); cueVO.connect(master);
  // ---------- 合成小工具（照抄 audio.js） ----------
  let jit = 1;
  function env(p, t, peak, att, dec) { p.setValueAtTime(0.0001, t); p.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + att); p.exponentialRampToValueAtTime(0.0001, t + att + dec); }
  function tone(dest, t, type, f1, f2, glide, peak, att, dec) { const o = ctx.createOscillator(), g = ctx.createGain(); g.gain.value = 0; o.type = type; o.frequency.setValueAtTime(f1 * jit, t);
    if (f2 && f2 !== f1) o.frequency.exponentialRampToValueAtTime(f2 * jit, t + glide); env(g.gain, t, peak, att, dec); o.connect(g); g.connect(dest); o.start(t); o.stop(t + att + dec + 0.05); return o; }
  function noise(dest, t, ftype, freq, q, peak, att, dec) { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noiseBuf; s.loop = true; g.gain.value = 0;
    f.type = ftype; f.frequency.setValueAtTime(freq * jit, t); f.Q.value = q; env(g.gain, t, peak, att, dec); s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random() * 1.5); s.stop(t + att + dec + 0.05); return f; }
  function panTo(p) { const n = ctx.createStereoPanner(); n.pan.value = p; n.connect(cueBus); return n; }
  const INST = [
    (d, t, g) => { tone(d, t, 'sine', 96, 48, 0.32, 0.9 * g, 0.003, 0.65); tone(d, t, 'sine', 152, 80, 0.18, 0.22 * g, 0.002, 0.22); noise(d, t, 'lowpass', 260, 0.7, 0.35 * g, 0.002, 0.07); },
    (d, t, g) => { tone(d, t, 'sine', 205, 150, 0.12, 0.55 * g, 0.002, 0.26); noise(d, t, 'bandpass', 900, 1.1, 0.55 * g, 0.001, 0.06); },
    (d, t, g) => { for (let i = 0; i < 3; i++) noise(d, t + i * 0.011, 'bandpass', 1250, 1.3, 0.5 * g, 0.001, 0.012); noise(d, t + 0.033, 'bandpass', 1150, 1, 0.35 * g, 0.002, 0.09); },
    (d, t, g) => { const base = 1180, parts = [1, 1.483, 1.932, 2.546, 2.63], amp = [1, 0.6, 0.45, 0.3, 0.25];
      for (let i = 0; i < parts.length; i++) tone(d, t, 'sine', base * parts[i], 0, 0, 0.09 * g * amp[i], 0.001, 0.32 - i * 0.04); noise(d, t, 'highpass', 5200, 0.7, 0.08 * g, 0.001, 0.008); },
  ];
  function hit(i, t, g) { jit = 1 + (Math.random() * 2 - 1) * 0.03; INST[i](rhythm, t, g); jit = 1; }
  function bassHit(t, k) {
    const d = ctx.createGain(); d.gain.value = k || 1; d.connect(bassBus);
    tone(d, t, 'sine', 64, 43, 0.45, 0.95, 0.004, 1.15); tone(d, t, 'sine', 128, 88, 0.3, 0.25, 0.004, 0.5); noise(d, t, 'lowpass', 140, 0.8, 0.4, 0.003, 0.12);
    tone(d, t, 'triangle', 330, 290, 0.06, 0.85 * 0.6, 0.002, 0.1); noise(d, t, 'bandpass', 430, 1.6, 0.85, 0.002, 0.06);
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = 55; f.type = 'lowpass'; f.frequency.value = 260; f.Q.value = 3;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.08); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1); o.connect(f); f.connect(g); g.connect(d); o.start(t); o.stop(t + 1.2);
  }
  function coverHit(t, k) {          // 最響一擊（audio.js coverHit 一般版）；k＝整體倍數
    const G = 0.9 * k; for (let i = 0; i < 4; i++) hit(i, t, 0.55 * k);
    tone(rhythm, t, 'triangle', 420, 260, 0.12, 0.32 * G, 0.002, 0.35); tone(rhythm, t, 'sine', 640, 520, 0.08, 0.18 * G, 0.002, 0.25);
    noise(rhythm, t, 'bandpass', 700, 0.9, 0.45 * G, 0.002, 0.18); noise(rhythm, t, 'bandpass', 1100, 1.2, 0.2 * G, 0.001, 0.06);
    tone(rhythm, t, 'sine', 95, 60, 0.15, 0.35 * G, 0.002, 0.4); noise(rhythm, t, 'bandpass', 850, 0.8, 0.35 * k, 0.003, 0.8);
  }
  function cueAlert(t) {             // 被發現的瞬間（audio.js 的 alert：青銅刮擦＋低鼓一擊）
    tone(cueBus, t, 'sine', 70, 45, 0.25, 0.6, 0.003, 0.4);
    const f = noise(cueBus, t, 'bandpass', 2400, 6, 0.35, 0.01, 0.35); f.frequency.exponentialRampToValueAtTime(3600, t + 0.3);
    tone(cueBus, t + 0.02, 'sine', 990, 1180, 0.3, 0.05, 0.01, 0.4); tone(cueBus, t + 0.02, 'sine', 1050, 1240, 0.3, 0.04, 0.01, 0.4);
  }
  // ---------- 疊聲音：每層在一個低鼓間隔（2.4 秒）裡的打擊 [樂器, 位置(秒), 音量] ----------
  const grid = (step, from, inst, g) => { const a = []; for (let x = from; x < BP - 1e-6; x += step) a.push([inst, +x.toFixed(3), g]); return a; };
  const LAYER = [
    [[1, 1.2, 0.22]],                                                            // 平常：低鼓＋一聲輕框鼓
    grid(0.6, 0.6, 1, 0.28),                                                     // 靠近：框鼓 0.6 秒一下
    grid(0.6, 0.6, 1, 0.3).concat(grid(0.6, 0.3, 2, 0.22)),                      // 起疑：＋手拍（反拍）
    grid(0.3, 0.3, 1, 0.32).concat(grid(0.6, 0.6, 2, 0.3), grid(0.15, 0.15, 3, 0.11)),   // 被追：密框鼓＋手拍＋金屬細碎（示意，真正的無限加速見 PR 65）
    grid(0.6, 0.6, 1, 0.26).concat([[2, 0.9, 0.2], [2, 2.1, 0.2], [3, 1.2, 0.12]]),       // 搜索：框鼓＋稀疏手拍＋一聲金屬
  ];
  // ---------- 照劇本模擬：逐下低鼓決定「聽到的層」何時換 ----------
  const req = job.story.slice(1).map(r => ({ t: r[0], s: r[1] }));
  let aud = job.story[0][1], want = aud, c = 0, searchHits = 0, cutUntil = -1;
  const segs = [[0, aud]], log = [], beats = [];
  function setAud(t, s, why) { if (s === aud) return; aud = s; segs.push([t, s]); bassGain.gain.setTargetAtTime(BASSG[s], t, 0.05); log.push([+t.toFixed(2), '聽到的層→' + ['平常', '靠近', '起疑', '被追', '搜索'][s] + (why ? '（' + why + '）' : '')]); }
  let rescueAt = null;
  for (let i = 0; ; i++) {
    const tb = T0 + i * BP; if (tb > job.dur - 0.2) break;
    while (req.length && req[0].t <= tb) {
      const r = req.shift(); want = r.s; log.push([r.t, '遊戲狀態變成 ' + ['平常', '靠近', '起疑', '被追', '搜索'][r.s]]);
      if (r.s === 3) cueAlert(r.t);
      if (job.mode === 'instant' && r.s !== aud) { setAud(r.t, r.s, '馬上換'); c = 0; }
    }
    if (job.discover != null && rescueAt == null && tb > job.discover) rescueAt = tb;
    c++;
    let end = false, k = 1;
    if (c >= NCYC[aud]) { end = true; c = 0; }
    if (end && aud === 4) searchHits++;
    // 最響一擊（被追時不打）；轉搜索 A 版：離開被追那一刻打最後一次
    let loud = end && aud !== 3;
    if (want !== aud && job.mode !== 'instant') {
      const tense = RANK[want] > RANK[aud];
      if (job.mode === 'beat' || tense) { setAud(tb, want, tense ? '等到下一下低鼓' : '下一下低鼓'); c = 0; loud = false; }
      else if (end) {
        const from = aud; setAud(tb, want, '這一圈結束');
        if (from === 3 && want === 4) {
          if (job.search === 'A') { loud = true; k = 1.25; cutUntil = tb + BP; log.push([+tb.toFixed(2), '轉搜索提示：最後一擊切斷']); }
          if (job.search === 'B') { cueDown(tb); log.push([+tb.toFixed(2), '轉搜索提示：低沉下行兩音']); }
          if (job.search === 'C') { cueGrowl(tb); log.push([+tb.toFixed(2), '轉搜索提示：衛兵遠去低吼']); }
        }
      }
    }
    if (aud === 4 && searchHits >= 3 && end) { log.push([+tb.toFixed(2), '搜索數完三下']); searchHits = 0; want = 0; setAud(tb, 0, '搜索倒數完'); }
    let bk = 1;
    if (rescueAt === tb) bk = rescue(tb);
    bassHit(tb, bk);
    if (loud) { coverHit(tb, k); log.push([+tb.toFixed(2), '最響一擊']); }
    beats.push(+tb.toFixed(2));
  }
  function audAt(t) { let s = segs[0][1]; for (const g of segs) if (g[0] <= t + 1e-6) s = g[1]; return s; }
  for (let i = 0; ; i++) {
    const tb = T0 + i * BP; if (tb > job.dur - 0.2) break;
    for (let s = 0; s < 5; s++) for (const e of LAYER[s]) {
      const t = tb + e[1]; if (t >= job.dur - 0.2) continue;
      if (audAt(t) !== s || t < cutUntil) continue;
      hit(e[0], t, e[2]);
    }
  }
  function rescue(tb) {              // 補救拍：被發現後的下一下低鼓
    const td = job.discover; cueAlert(td); log.push([td, '被發現（提示音）'], [+tb.toFixed(2), '補救拍（' + job.rescue + '）']);
    if (job.rescue === 'A') {        // 加重：低鼓 ×2（+6 dB）＋木框亮擊
      tone(cueBus, tb, 'triangle', 620, 560, 0.05, 0.22, 0.001, 0.12); noise(cueBus, tb, 'bandpass', 1500, 2, 0.3, 0.001, 0.04); return 2;
    }
    if (job.rescue === 'B') {        // 讓開：被發現後其他鼓退到 −14 dB，補救拍後 0.4 秒回來；低鼓 ×1.4
      rhythm.gain.setTargetAtTime(0.2, td + 0.15, 0.08); rhythm.gain.setTargetAtTime(1, tb + 0.4, 0.15); return 1.4;
    }
    // C 吸氣預告：補救拍前 0.7 秒一口漸強的吸氣聲，落在拍上收住；低鼓 ×1.4＋高一點的木框
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noiseBuf; s.loop = true;
    f.type = 'bandpass'; f.Q.value = 1.4; f.frequency.setValueAtTime(700, tb - 0.7); f.frequency.exponentialRampToValueAtTime(2200, tb);
    g.gain.setValueAtTime(0.0001, tb - 0.7); g.gain.exponentialRampToValueAtTime(0.22, tb - 0.02); g.gain.linearRampToValueAtTime(0, tb + 0.01);
    s.connect(f); f.connect(g); g.connect(cueBus); s.start(tb - 0.7); s.stop(tb + 0.05);
    tone(cueBus, tb, 'triangle', 780, 700, 0.05, 0.18, 0.001, 0.12); return 1.4;
  }
  function cueDown(t) {              // 低沉下行兩音（像 alert_over 低八度、陶管＋號角味）
    [[220, 207, 0], [165, 155, 0.32]].forEach(([a, b, d]) => { tone(cueBus, t + d, 'triangle', a, b, 0.2, 0.22, 0.02, 0.6); tone(cueBus, t + d, 'sawtooth', a / 2, b / 2, 0.2, 0.03, 0.04, 0.5); tone(cueBus, t + d, 'sine', a * 2, 0, 0, 0.04, 0.02, 0.3); });
    noise(cueBus, t + 0.05, 'bandpass', 500, 1.2, 0.08, 0.06, 0.6);
  }
  function cueGrowl(t) {             // 衛兵在右後方低吼一聲、青銅刮擦往遠處退（聲像右→更右、越來越小）
    const p = panTo(0.55);
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(92, t); o.frequency.linearRampToValueAtTime(74, t + 0.9);
    f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = 2; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.28, t + 0.12); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.0);
    o.connect(f); f.connect(g); g.connect(p); o.start(t); o.stop(t + 1.05);
    const p2 = panTo(0.8); const nf = noise(p2, t + 0.6, 'bandpass', 3200, 6, 0.16, 0.02, 0.7); nf.frequency.exponentialRampToValueAtTime(1800, t + 1.3);
  }
  return ctx.startRendering().then(buf => {   // 頁面裡先轉成 16-bit 交錯、base64，傳回 Node 才快
    const L = buf.getChannelData(0), R = buf.getChannelData(1), n = L.length, pcm = new Int16Array(n * 2);
    let pk = 0, ss = 0;
    for (let i = 0; i < n; i++) { const a = Math.max(Math.abs(L[i]), Math.abs(R[i])); if (a > pk) pk = a; ss += L[i] * L[i];
      pcm[2 * i] = Math.round(clamp(L[i], -1, 1) * 32767); pcm[2 * i + 1] = Math.round(clamp(R[i], -1, 1) * 32767); }
    const u8 = new Uint8Array(pcm.buffer); let bin = ''; for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return { b64: btoa(bin), n, pk, rms: ss / n, log: log.sort((a, b) => a[0] - b[0]) };
  });
}

function wav(pcm, n, sr) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + n * 4, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22);
  h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(n * 4, 40);
  return Buffer.concat([h, pcm]);
}

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent('<html><body></body></html>');
const report = [];
for (const [name, job] of JOBS) {
  const r = await page.evaluate(`(${pageMain.toString()})(${JSON.stringify(job)})`);
  fs.writeFileSync(path.join(OUT, name + '.wav'), wav(Buffer.from(r.b64, 'base64'), r.n, 48000));
  const line = `${name}｜峰值 ${(20 * Math.log10(r.pk)).toFixed(1)} dBFS｜RMS ${(10 * Math.log10(r.rms)).toFixed(1)} dB`;
  report.push(line, ...r.log.map(([t, s]) => `  ${Number(t).toFixed(1)} 秒　${s}`));
  console.log(line);
}
fs.writeFileSync(path.join(OUT, '時間軸.txt'), report.join('\n') + '\n');
await browser.close();
