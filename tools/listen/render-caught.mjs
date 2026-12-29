// 被抓那一聲四版（CAUGHT_MODE）試聽：離線算圖，不出聲、亂數固定，被抓前四版逐樣本相同。
// 每個檔 16 秒：0～8 秒「迎面撞上衛兵」（第 4 秒被抓）、8～16 秒「被追上」（第 12 秒被抓）。被抓後遊戲各層與總音量照 index.html 的退法。
// 用法：node tools/listen/render-caught.mjs <輸出資料夾>；輸出四個 WAV 與 numbers.json。
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const P = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../prototypes/troy-prologue');
const OUT = path.resolve(process.argv[2] || 'caught-out'); fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ args: ['--mute-audio'] });
async function render(mode, hunted) {
  const page = await b.newPage(); page.on('pageerror', (e) => console.log('頁面錯誤', e.message)); await page.goto('about:blank');
  for (const f of ['level-troy.js', 'level-troy-final.js', 'risset.js', 'audio.js']) await page.addScriptTag({ path: path.join(P, f) });
  const r = await page.evaluate(async ({ mode, hunted }) => {
    let q = 4321; Math.random = () => { q = (q * 1664525 + 1013904223) >>> 0; return q / 4294967296; };
    const SR = 48000, DUR = 8, DT = 1 / 60, AT = 4, Rules = RissetRules, A = RissetAudio, t0 = 0.1, errs = [];
    A.CONST.CAUGHT_MODE = mode;
    const ctx = new OfflineAudioContext(2, SR * DUR, SR), g = Rules.createLevel({ t0, lab: 'listen', level: Rules.resolveLevel(window.TroyLevelFinal) }); if (g.phase === 'intro' && g.start) g.start();
    const a = A.createAudio(ctx, { T: g.T.CYCLE, t0, blind: Rules.blindLen ? Rules.blindLen() : undefined, autoStart: false }); a.setMaster(0.8);
    const pl = g.player, px = pl.x, pz = pl.z; let failed = false;
    const pin = (t) => { const d = Math.max(0.75, 0.75 + (AT - t) * (hunted ? 1.6 : 1.3)); g.guards.forEach((e, i) => { e.active = i === 0; e.x = px; e.z = pz + (hunted ? d : -d); e.susp = 0; e.state = hunted ? 'hunted' : 'patrol'; e.search = null; }); g.hunted = hunted; pl.x = px; pl.z = pz; pl.yaw = 0; };
    const frame = (t) => {
      if (t < AT) { pin(t); if (g.phase === 'play') g.step(t, {}); g.phase = 'play'; pin(t); }
      else if (!failed) { failed = true; g.phase = 'fail'; a.cue('caught'); }
      if (g.out) g.out.splice(0);
      if (failed) a.setMaster(0.8 * (1 + (Math.pow(10, -24 / 20) - 1) * Math.min(1, Math.max(0, t - AT - 0.25))));
      a.setListener({ x: px, z: pz, yaw: 0 }); a.update(g);
    };
    (function sched(i) { if (i > (DUR - 0.02) / DT) return; ctx.suspend(i * DT).then(() => { try { frame(ctx.currentTime); } catch (e) { errs.push(String(e)); } sched(i + 1); ctx.resume(); }); })(1);
    const buf = await ctx.startRendering(), c = [buf.getChannelData(0), buf.getChannelData(1)];
    const pk = (x, y) => { let m = 0; for (const d of c) for (let i = Math.floor(x * SR); i < y * SR; i++) m = Math.max(m, Math.abs(d[i])); return 20 * Math.log10(m); };
    const loud = (x, y) => { let m = 0; const W = SR / 20; for (let i = Math.floor(x * SR); i + W <= y * SR; i += W / 2) { let e = 0; for (const d of c) for (let k = i; k < i + W; k++) e += d[k] * d[k]; m = Math.max(m, e / W / 2); } return 10 * Math.log10(m); };
    const pcm = new Int16Array(SR * DUR * 2); for (let i = 0; i < SR * DUR; i++) { pcm[2 * i] = c[0][i] * 32767; pcm[2 * i + 1] = c[1][i] * 32767; }
    let s = ''; const u = new Uint8Array(pcm.buffer); for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
    // 前 0.06 秒還疊著正在退的遊戲聲，另外量之後的
    return { 被抓前最響: pk(2, AT), 被抓後最響: pk(AT, DUR), 退音後最響: pk(AT + 0.08, DUR), 前最響50毫秒: loud(2, AT), 後最響50毫秒: loud(AT + 0.08, DUR), errs: errs.slice(0, 2), wav: btoa(s) };
  }, { mode, hunted });
  await page.close(); return r;
}
const M = ['bell', 'grab', 'drumstop', 'horn'], num = {};
await Promise.all(M.map(async (m) => {
  const x = await render(m, false), y = await render(m, true), d = Buffer.concat([x, y].map((r) => { const v = Buffer.from(r.wav, 'base64'); delete r.wav; for (const k in r) if (typeof r[k] === 'number') r[k] = +r[k].toFixed(1); return v; }));
  const h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + d.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(48000, 24); h.writeUInt32LE(192000, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(d.length, 40);
  fs.writeFileSync(path.join(OUT, `caught17-${m}.wav`), Buffer.concat([h, d])); num[m] = { 撞上: x, 被追上: y };
}));
await b.close(); fs.writeFileSync(path.join(OUT, 'numbers.json'), JSON.stringify(num, null, 1));
for (const m of M) for (const k in num[m]) console.log(m, k, JSON.stringify(num[m][k]));
