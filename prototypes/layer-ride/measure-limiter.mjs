// 量 layer-ride 限幅器在門檻以下的實際增益（自動補償），用來校正 audio.js 的 LIMITER_MAKEUP_DB（12/08 #17 審查後）。
// 做法：無頭 Chrome（靜音）開 OfflineAudioContext，440 Hz 正弦分別直通與經過 DynamicsCompressor，比第 1～2 秒的 RMS。
// 參數直接讀 audio.js 的 LIMITER。不出聲、不開視窗，跑完關掉 Chrome。
// 執行：node prototypes/layer-ride/measure-limiter.mjs（Chrome 不在預設位置時設 CHROME=路徑）
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const { LIMITER } = createRequire(import.meta.url)('./audio.js');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const port = 9300 + Math.floor(Math.random() * 500);
const prof = mkdtempSync(join(tmpdir(), 'measure-limiter-'));
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--mute-audio', '--no-first-run', '--no-default-browser-check',
  '--user-data-dir=' + prof, '--remote-debugging-port=' + port, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const expr = `(async () => {
  const P = ${JSON.stringify(LIMITER)}, sr = 48000;
  async function rms(amp, comp) {
    const ctx = new OfflineAudioContext(1, sr * 2, sr);
    const osc = ctx.createOscillator(); osc.frequency.value = 440;
    const g = ctx.createGain(); g.gain.value = amp; osc.connect(g);
    if (comp) { const c = ctx.createDynamicsCompressor(); for (const k in P) c[k].value = P[k]; g.connect(c); c.connect(ctx.destination); }
    else g.connect(ctx.destination);
    osc.start(0);
    const d = (await ctx.startRendering()).getChannelData(0); let s = 0;
    for (let i = sr; i < d.length; i++) s += d[i] * d[i];
    return Math.sqrt(s / (d.length - sr));
  }
  const rows = [];
  for (const amp of [0.01, 0.05, 0.1, 0.2, 0.3, 0.5, 1]) rows.push([amp, +(20 * Math.log10((await rms(amp, true)) / (await rms(amp, false)))).toFixed(3)]);
  return JSON.stringify({ ua: navigator.userAgent, rows });
})()`;

try {
  let targets;
  for (let i = 0; i < 50 && !targets; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); } catch { await sleep(200); } }
  if (!targets) throw new Error('連不上 Chrome（CHROME=' + CHROME + '）');
  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j); });
  const res = await new Promise((r) => {
    ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id === 1) r(m); });
    ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: expr, awaitPromise: true, returnByValue: true } }));
  });
  ws.close();
  const out = JSON.parse(res.result.result.value);
  console.log(out.ua);
  console.log('參數', JSON.stringify(LIMITER));
  for (const [amp, db] of out.rows) console.log(`振幅 ${amp}\t增益 ${db >= 0 ? '+' : ''}${db} dB`);
} finally {
  chrome.kill(); await sleep(300); rmSync(prof, { recursive: true, force: true });
}
