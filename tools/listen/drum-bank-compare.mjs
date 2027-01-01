// 鼓聲短音（DRUM_BANK）新舊對照：離線算圖，不出聲。
// 一、單聲：四種鼓＋一個混合位置 × 六種音量，各打 24 聲，比峰值、總能量、前段與尾段音量、起音時間、各頻段。
// 二、整段：期末地圖同一段節拍，平常／屏息／被追／被追時躲進影子各 14 秒，比整段音量、每 50 毫秒音量曲線、拍點時間。
// 用法：node tools/listen/drum-bank-compare.mjs <輸出資料夾>；輸出 numbers.json 與 新舊 WAV。
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const P = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../prototypes/troy-prologue');
const OUT = path.resolve(process.argv[2] || 'drum-bank-out');
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--mute-audio'] });
async function open() {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('頁面錯誤', e.message));
  page.on('console', (m) => { if (m.type() === 'warning' || m.type() === 'error') console.log(m.text()); });
  await page.goto('about:blank');
  for (const f of ['level-troy.js', 'level-troy-final.js', 'risset.js', 'audio.js']) if (fs.existsSync(path.join(P, f))) await page.addScriptTag({ path: path.join(P, f) });
  await page.evaluate(() => {
    window.HOLD = async (A, SR) => { const w = new OfflineAudioContext(1, 128, SR), b = A.createAudio(w, { autoStart: false }); const ok = await b.drumBankReady(); b.dispose(); return ok; };
  });
  return page;
}
async function singles() {
  const page = await open();
  const r = await page.evaluate(async () => {
    const A = window.RissetAudio, SR = 48000, N = 24, GAP = 0.8, rows = [];
    await HOLD(A, SR);
    const db = (v) => 20 * Math.log10(Math.max(v, 1e-9));
    async function shoot(bank, x, g) {
      A.CONST.DRUM_BANK = bank;
      const ctx = new OfflineAudioContext(1, Math.ceil(SR * GAP * N + SR * 0.1), SR), a = A.createAudio(ctx, { autoStart: false, mute: { rhythm: true, bass: true, ambient: true, music: true } });
      for (let i = 0; i < N; i++) a._hit(x, 0.05 + i * GAP + i * 0.00037, g, ctx.destination);   // 刻意不落在整數樣本上
      const d = (await ctx.startRendering()).getChannelData(0); a.dispose();
      const o = { peak: [], e: [], head: [], tail: [], on: [], bands: [] };
      for (let i = 0; i < N; i++) {
        const t0 = 0.05 + i * GAP + i * 0.00037, s = Math.floor(t0 * SR), q = d.subarray(s - 100, s + Math.floor(0.72 * SR));
        let pk = 0; for (const v of q) pk = Math.max(pk, Math.abs(v));
        const E = (a, b) => { let e = 0; for (let k = Math.floor(a * SR) + 100; k < Math.floor(b * SR) + 100; k++) e += q[k] * q[k]; return e; };
        let on = 0; while (on < q.length && Math.abs(q[on]) < pk * 0.1) on++;
        o.peak.push(pk); o.e.push(E(0, 0.7)); o.head.push(E(0, 0.03)); o.tail.push(E(0.08, 0.3)); o.on.push((on - 100 - (t0 * SR - s)) / SR * 1000);
        const c = [];   // 粗頻段：一階差分前後能量比，代表亮度
        let e0 = 0, e1 = 0; for (let k = 1; k < q.length; k++) { e0 += q[k] * q[k]; e1 += (q[k] - q[k - 1]) ** 2; } o.bands.push(Math.sqrt(e1 / e0) * SR / 2 / Math.PI);
      }
      const m = (l) => l.reduce((p, v) => p + v, 0) / l.length;
      return { peak: db(m(o.peak)), rms: 10 * Math.log10(m(o.e)), head: 10 * Math.log10(m(o.head)), tail: 10 * Math.log10(m(o.tail) + 1e-18), on: m(o.on), bright: m(o.bands), spread: db(Math.max(...o.peak) / Math.min(...o.peak)), wave: Array.from(d.subarray(Math.floor(0.049 * SR), Math.floor(0.35 * SR))) };
    }
    for (const [n, x] of [['低鼓', 0], ['框鼓', 0.375], ['手拍', 0.625], ['金屬', 1], ['混合', 0.5]]) for (const g of [1, 0.7, 0.35, 0.12, 0.05, 0.015]) {
      const a = await shoot(0, x, g), b = await shoot(1, x, g); rows.push({ n, g, a, b });
    }
    return rows;
  });
  await page.close(); return r;
}
async function scene(name, s) {
  const page = await open();
  const r = await page.evaluate(async ({ s }) => {
    const SR = 48000, DUR = 14, DT = 1 / 60, Rules = window.RissetRules, A = window.RissetAudio;
    await HOLD(A, SR);
    async function run(bank, seed) {
      let q = seed; Math.random = () => { q = (q * 1664525 + 1013904223) >>> 0; return q / 4294967296; };
      A.CONST.DRUM_BANK = bank;
      const ctx = new OfflineAudioContext(2, SR * DUR, SR), t0 = 0.1; let nodes = 0;
      for (const k of ['createOscillator', 'createBufferSource', 'createGain', 'createBiquadFilter']) { const f = ctx[k].bind(ctx); ctx[k] = () => { nodes++; return f(); }; }
      const g = Rules.createLevel({ t0, lab: 'listen', level: Rules.resolveLevel(window.TroyLevelFinal) }); if (g.phase === 'intro' && g.start) g.start();
      const a = A.createAudio(ctx, { T: g.T.CYCLE, t0, blind: Rules.blindLen ? Rules.blindLen() : undefined, autoStart: false, log: true }); a.setMaster(0.8);
      const pl = g.player, px = pl.x, pz = pl.z, errs = [];
      const frame = (t) => {
        for (const e of g.guards) { e.x = px + 40; e.z = pz + 40; e.state = s.hunted ? 'hunted' : 'patrol'; e.susp = 0; if (s.hidden) e.search = null; }
        pl.x = px; pl.z = pz; if (g.phase === 'play') g.step(t, { breath: !!s.breath && t > 4 && t < 9.5 }); g.hunted = !!s.hunted; if (s.hidden) { pl.hidden = true; for (const e of g.guards) { e.active = true; e.search = { done: false }; }   // 規則這一步走完才蓋上「正在搜」，下一步前拿掉
         } else if (s.hunted) for (const e of g.guards) e.search = null;
        a.setListener({ x: px, z: pz, yaw: 0 }); a.update(g); if (g.out) g.out.splice(0);
      };
      (function sched(i) { if (i > (DUR - 0.02) / DT) return; ctx.suspend(i * DT).then(() => { try { frame(ctx.currentTime); } catch (e) { errs.push(String(e)); } sched(i + 1); ctx.resume(); }); })(1);
      const buf = await ctx.startRendering(), L = buf.getChannelData(0), R = buf.getChannelData(1), env = [], W = SR / 20; let e = 0, pk = 0;
      for (let i = 0; i < L.length; i += W) { let w = 0; for (let k = i; k < i + W; k++) { w += L[k] * L[k] + R[k] * R[k]; pk = Math.max(pk, Math.abs(L[k]), Math.abs(R[k])); } e += w; env.push(10 * Math.log10(w / W / 2 + 1e-10)); }
      const lg = (a.log || (a.getLog && a.getLog()) || []).filter((v) => v.type === 'beat').map((v) => +v.t.toFixed(6)).sort((x, y) => x - y);
      a.dispose();
      const pcm = new Int16Array(L.length * 2); for (let i = 0; i < L.length; i++) { pcm[i * 2] = L[i] * 32767; pcm[i * 2 + 1] = R[i] * 32767; }
      let b = ''; const u = new Uint8Array(pcm.buffer); for (let i = 0; i < u.length; i += 32768) b += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
      return { rms: 10 * Math.log10(e / L.length / 2), pk: 20 * Math.log10(pk), env, beats: lg, nodes, errs: errs.slice(0, 2), wav: btoa(b) };
    }
    const o = await run(0, 11), o2 = await run(0, 77), n = await run(1, 11);
    const diff = (x, y) => { const d = x.env.map((v, i) => Math.abs(v - y.env[i])).slice(4).sort((p, q) => p - q); return { med: d[d.length >> 1], p95: d[Math.floor(d.length * 0.95)] }; };
    const same = o.beats.length === n.beats.length && o.beats.every((v, i) => Math.abs(v - n.beats[i]) < 1e-6);
    return { old: o, neu: n, oldAgainRms: o2.rms, newVsOld: diff(o, n), oldVsOld: diff(o, o2), beatsSame: same, beats: [o.beats.length, n.beats.length] };
  }, { s });
  await page.close();
  for (const [k, v] of [['舊', r.old], ['新', r.neu]]) {
    const d = Buffer.from(v.wav, 'base64'), h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + d.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(48000, 24); h.writeUInt32LE(192000, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(d.length, 40);
    fs.writeFileSync(path.join(OUT, `${name}-${k}.wav`), Buffer.concat([h, d])); delete v.wav;
  }
  return r;
}
const f = (v, n = 1) => (v >= 0 ? '+' : '') + v.toFixed(n);
const out = {};
const [si, a, b, c, d] = await Promise.all([singles(), scene('平常', {}), scene('屏息', { breath: true }), scene('被追', { hunted: true }), scene('被追躲影子', { hunted: true, hidden: true })]);
out.singles = si; out.scenes = { 平常: a, 屏息: b, 被追: c, 被追躲影子: d };
for (const r of si) console.log(r.n, 'g=' + r.g, '峰值', f(r.b.peak - r.a.peak), '整聲', f(r.b.rms - r.a.rms), '開頭', f(r.b.head - r.a.head), '尾音', f(r.b.tail - r.a.tail), 'dB｜起音', f(r.b.on - r.a.on, 3), 'ms｜亮度', (r.b.bright / r.a.bright).toFixed(3), '｜各聲峰值散布 舊', r.a.spread.toFixed(1), '新', r.b.spread.toFixed(1));
for (const [k, r] of Object.entries(out.scenes)) console.log(k, '整段', f(r.neu.rms - r.old.rms, 2), 'dB（舊做法換亂數', f(r.oldAgainRms - r.old.rms, 2), '）峰值', r.old.pk.toFixed(2), r.neu.pk.toFixed(2), '曲線差 中位/95%', r.newVsOld.med.toFixed(2), r.newVsOld.p95.toFixed(2), '（舊比舊', r.oldVsOld.med.toFixed(2), r.oldVsOld.p95.toFixed(2), '）拍點相同', r.beatsSame, r.beats.join('/'), '節點', r.old.nodes, r.neu.nodes, r.old.errs.concat(r.neu.errs).join());
fs.writeFileSync(path.join(OUT, 'numbers.json'), JSON.stringify(out));
await browser.close();
