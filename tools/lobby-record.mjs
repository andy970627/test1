#!/usr/bin/env node
/* 木馬之夜 大廳 1080p 錄影（支援帳號 12月17日寫，12/18 放進 repo；不接 CI，要 ffmpeg，在 Mac 上跑：node tools/lobby-record.mjs）
 *
 *   node lobby-record.mjs --repo ~/test1                     # 錄 45 秒，1920×1080，輸出 mp4
 *   node lobby-record.mjs --repo ~/test1 --seconds 60 --chrome
 *   node lobby-record.mjs --repo ~/test1 --tour              # 錄到一半自動 → → → ← ← ← 走一輪火把
 *   node lobby-record.mjs --repo ~/test1 --mode video         # 改用 Playwright 內建錄影（畫質較低，備用）
 *
 * 錄的頁：troy-prologue/index.html?map=final&art=3&lobby=1&nolock=1&mute=1
 *   大廳流程：首尾版運鏡影片（media/lobby/fly.mp4）播一次 → 停在最後一格 → 六張定格每 5 秒輪播；前景四支火把。
 *   無頭 Chromium 可能沒有 H.264，大廳會自動改放 fly.webm；要錄 mp4 原片請加 --chrome（用 Mac 上的 Google Chrome）。
 * 預設做法（--mode screencast）：用瀏覽器的畫面串流（CDP Page.startScreencast）抓每一格 JPEG（品質 95）＋時間戳，
 *   再用 ffmpeg 依實際時間組成 30 fps 的 H.264 mp4（CRF 16）。畫面多快錄多快，不會像內建錄影那樣糊。
 * 需要：npm install、npx playwright install chromium、brew install ffmpeg。
 * 輸出：<out>/lobby-1080p.mp4、frames/（原始格，確認好可刪）、log.txt。大廳本身沒有聲音，影片不含音軌。
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const flag = (k) => argv.includes('--' + k);
const expand = (p) => (p && p.startsWith('~') ? path.join(os.homedir(), p.slice(1)) : p);
const REPO = path.resolve(expand(opt('repo', '.')));
const ROOT = path.join(REPO, 'prototypes');
const GAME = 'troy-prologue/index.html';
const SECS = +opt('seconds', 45);
const MODE = opt('mode', 'screencast');
const W = 1920, H = 1080, FPS = 30;
const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
const OUT = path.resolve(expand(opt('out', path.join('out', 'lobby-' + stamp))));

if (!fs.existsSync(path.join(ROOT, GAME))) { console.error(`找不到 ${path.join(ROOT, GAME)}：--repo 要指到 test1 的資料夾`); process.exit(2); }
try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch (e) { console.error('找不到 ffmpeg：先跑 brew install ffmpeg'); process.exit(2); }
const req = createRequire(import.meta.url);
let pw; for (const t of ['playwright', 'playwright-core']) { try { pw = req(t); break; } catch (e) { /* 下一個 */ } }
if (!pw) { console.error('找不到 playwright：在這個資料夾跑 npm install，再跑 npx playwright install chromium'); process.exit(2); }
const { chromium } = pw;
const FR = path.join(OUT, 'frames');
fs.mkdirSync(FR, { recursive: true });
const log = []; const say = (s) => { console.log(s); log.push(s); };

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.webm': 'video/webm', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.glb': 'model/gltf-binary' };
const srv = http.createServer((rq, res) => {
  let p = decodeURIComponent(new URL(rq.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('404'); return; }
  const size = fs.statSync(f).size, type = TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream';
  const m = /bytes=(\d*)-(\d*)/.exec(rq.headers.range || '');
  if (m) { const a = m[1] ? +m[1] : 0, b = m[2] ? Math.min(+m[2], size - 1) : size - 1; res.writeHead(206, { 'content-type': type, 'accept-ranges': 'bytes', 'content-range': `bytes ${a}-${b}/${size}`, 'content-length': b - a + 1 }); fs.createReadStream(f, { start: a, end: b }).pipe(res); }
  else { res.writeHead(200, { 'content-type': type, 'accept-ranges': 'bytes', 'content-length': size }); fs.createReadStream(f).pipe(res); }
});
await new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok()));
const url = `http://127.0.0.1:${srv.address().port}/${GAME}?map=final&art=3&lobby=1&nolock=1&mute=1`;

let browser;
try {
  browser = await chromium.launch({
    headless: !flag('headed'), channel: flag('chrome') ? 'chrome' : undefined,
    args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', `--window-size=${W},${H}`],
  });
} catch (e) { srv.close(); console.error('瀏覽器開不起來：先在這個資料夾跑 npx playwright install chromium（用 --chrome 則要先裝 Google Chrome）。\n' + String(e.message).split('\n')[0]); process.exit(2); }
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, ...(MODE === 'video' ? { recordVideo: { dir: OUT, size: { width: W, height: H } } } : {}) });
const page = await ctx.newPage();
page.on('pageerror', (e) => say('頁面錯誤：' + e.message));

const frames = [];
let cdp = null;
if (MODE === 'screencast') {
  cdp = await ctx.newCDPSession(page);
  cdp.on('Page.screencastFrame', async (f) => {
    const i = frames.length, file = path.join(FR, String(i).padStart(6, '0') + '.jpg');
    fs.writeFileSync(file, Buffer.from(f.data, 'base64'));
    frames.push({ file, t: f.metadata.timestamp });
    try { await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }); } catch (e) { /* 已結束 */ }
  });
}

await page.goto(url);
const ok = await page.waitForFunction(() => document.querySelectorAll('.lbTorches .torch').length === 4, null, { timeout: 30000 }).then(() => true, () => false);
if (!ok) { say('30 秒內大廳沒出現（四支火把），停下。'); await browser.close(); srv.close(); process.exit(1); }
const src = await page.evaluate(() => { const v = document.querySelector('.lbFly'); return v ? v.currentSrc || v.src : ''; });
say(`大廳出現；運鏡影片來源：${src.split('/').pop() || '（還沒載入）'}；瀏覽器：${flag('chrome') ? 'Google Chrome' : 'Playwright Chromium'}；模式：${MODE}`);
if (MODE === 'screencast') await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 95, maxWidth: W, maxHeight: H, everyNthFrame: 1 });

const t0 = Date.now();
if (flag('tour')) {
  await page.waitForTimeout(Math.max(0, SECS * 500 - 3000));
  for (const k of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft']) { await page.keyboard.press(k); await page.waitForTimeout(1000); }
}
await page.waitForTimeout(Math.max(0, SECS * 1000 - (Date.now() - t0)));
if (MODE === 'screencast') await cdp.send('Page.stopScreencast');
const vid = page.video();
await ctx.close(); await browser.close(); srv.close();

const out = path.join(OUT, 'lobby-1080p.mp4');
if (MODE === 'video') {
  const webm = await vid.path();
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', webm, '-vf', `fps=${FPS},scale=${W}:${H}`, '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out]);
} else {
  if (frames.length < 2) { say('沒抓到畫面格，停下。'); process.exit(1); }
  // 依實際時間戳排每格停留多久，ffmpeg 再補成固定 30 fps
  const list = [];
  for (let i = 0; i < frames.length; i++) {
    const dur = i + 1 < frames.length ? Math.max(0.001, frames[i + 1].t - frames[i].t) : 1 / FPS;
    list.push(`file '${frames[i].file.replace(/'/g, "'\\''")}'`, `duration ${dur.toFixed(4)}`);
  }
  list.push(`file '${frames[frames.length - 1].file.replace(/'/g, "'\\''")}'`);
  const lf = path.join(OUT, 'frames.txt'); fs.writeFileSync(lf, list.join('\n'));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', lf, '-vf', `fps=${FPS},scale=${W}:${H}:flags=lanczos`, '-c:v', 'libx264', '-crf', '16', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out]);
  const span = frames[frames.length - 1].t - frames[0].t;
  say(`抓到 ${frames.length} 格、${span.toFixed(1)} 秒，平均 ${(frames.length / span).toFixed(1)} 格／秒（低於 20 代表這台機器算圖跟不上，影片會有停格感）`);
}
say(`完成：${out}`);
fs.writeFileSync(path.join(OUT, 'log.txt'), log.join('\n'));
