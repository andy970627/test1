#!/usr/bin/env node
/* 木馬之夜流程冒煙測試（支援帳號 12月17日寫、12月18日放進 repo 並接到 CI）
 *
 *   node tools/flow-smoke.mjs                          # 在 repo 根目錄跑：全部 8 項，無頭
 *   node tools/flow-smoke.mjs --headed                 # 開視窗看它跑
 *   node tools/flow-smoke.mjs --only lobby,fail
 *   node tools/flow-smoke.mjs --only full --pack safe   # 報告候選版（feat-pack.js）：safe、low、all 各跑一遍
 *   node tools/flow-smoke.mjs --only full --pack all --query read=1   # full 項再補網址參數（12/25）
 *   node tools/flow-smoke.mjs --only full --overlap --size 1920x1080   # full 項順便查畫面文字有沒有疊在一起（12/25，overlap-scan.js；沒寫 --size＝1280x720）
 *   node tools/flow-smoke.mjs --strict                 # 已知問題也算失敗（12/18 兩個舊 bug 與每人重校已修，CI 用這個）
 *   node tools/flow-smoke.mjs --chrome                 # 用裝好的 Google Chrome（有 H.264）
 *   node tools/flow-smoke.mjs --repo ~/test1           # 從別的資料夾跑
 *   node tools/flow-smoke.mjs --only full --site dist/trojan-offline/game   # 測離線版：直接開檔案（file://）、斷網，有任何對外連線就算失敗
 *
 * 12/23：雲端容器用真的瀏覽器跑過，--strict 全過。CI 目前設成「失敗不擋」（continue-on-error）。
 *
 * 測的流程（每項一個新分頁，互不影響；lobby 與 belly 同一頁接著跑）：
 *   lobby  大廳：三支火把（12/23 展示路線沒有工坊）、←→ 換、Enter 開始後大廳收掉、序字卡出現（?lobby=1，自動化瀏覽器預設不開大廳）
 *   belly  開場到腹中：略過序 → 腹中「聽。」→ 校準面板 → Esc 跳過校準 → 第 3 步「踩著它走到暗門」→ 按住前進有位移
 *   pause  腹中暫停（已知問題 3）：「聽。」那 4 秒內切走視窗暫停，等 6 秒看校準面板有沒有在暫停畫面底下打開
 *   fail   失敗畫面：?lab=hunt 站著不動讓追兵抓到 → 失敗畫面與原因文字 → 按 R 重來
 *   tap    踩拍／連按（量數字，不判對錯）：?lab=walk&step=manual，按住前進 1 秒 vs 1 秒內連按 10 下的位移
 *   keys   每套按鍵（12/23）：預設、?keys=left｜mouse｜kbd｜fj｜fit｜sd｜dfas、亂填，各自按一遍腳步、衝刺、屏息、轉頭，別套的鍵不能動
 *   full   整關（12/23，tools/flow-full.mjs）：大廳 → 序 → 腹中 → 真的按 D、F 走完七區 → 城門 → 過關畫面 → 再玩一次；用虛擬時鐘加速
 *   demo   短展示換人：第一位觀眾 → 暫停「從頭開始」換人 → 回到開場字卡 → 看第二位還有沒有校準（CAL.done 沒清）
 *
 * 聲音：不帶 mute=1（帶了會跳過校準），改用瀏覽器 --mute-audio，喇叭不會出聲。
 * 伺服器：腳本自己在 127.0.0.1 隨機埠開，服務 <repo>/prototypes，結束就關。
 * 輸出：<out>/report.md、results.json、每個關鍵畫面的截圖。退出碼：有「失敗」為 1；--strict 時「已知問題仍在」也算 1。
 * 只讀遊戲狀態（window.TroyDebug），不改任何遊戲檔。
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { runFull, runKeys } from './flow-full.mjs';

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const flag = (k) => argv.includes('--' + k);
const expand = (p) => (p && p.startsWith('~') ? path.join(os.homedir(), p.slice(1)) : p);
const REPO = path.resolve(expand(opt('repo', '.')));
const SITE = opt('site', '') && path.resolve(expand(opt('site', '')));   // 離線版資料夾（裡面有 troy-prologue/）
const ROOT = SITE || path.join(REPO, 'prototypes');
const GAME = 'troy-prologue/index.html';
const ALL = ['lobby', 'belly', 'pause', 'fail', 'tap', 'demo', 'keys', 'full'];
const [W, H] = opt('size', '1280x720').split('x').map(Number), SIZE = { width: W, height: H };
const ONLY = (opt('only', '') || '').split(',').map((s) => s.trim()).filter(Boolean);
const RUN = ONLY.length ? ALL.filter((k) => ONLY.includes(k)) : ALL;
const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
const OUT = path.resolve(expand(opt('out', path.join('out', 'flow-' + stamp))));

if (!fs.existsSync(path.join(ROOT, GAME))) { console.error(`找不到 ${path.join(ROOT, GAME)}：--repo 要指到 test1 的資料夾`); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });

function loadPlaywright() {
  const req = createRequire(import.meta.url);
  const tries = ['playwright', 'playwright-core', ...(process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean).map((p) => path.join(p, 'playwright'))];   // CI：NODE_PATH 指到暫存的 playwright（和 smoke-full.mjs 一樣）
  for (const t of tries) { try { return req(t); } catch (e) { /* 下一個 */ } }
  console.error('找不到 playwright：在這個資料夾跑 npm install，再跑 npx playwright install chromium'); process.exit(2);
}
const { chromium } = loadPlaywright();

// ---------- 本機伺服器（支援 Range，大廳影片才能正常播） ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.mp4': 'video/mp4', '.webm': 'video/webm', '.wasm': 'application/wasm', '.ico': 'image/x-icon', '.glb': 'model/gltf-binary' };
function serve(root) {
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = path.join(root, p);
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('404'); return; }
    const size = fs.statSync(f).size, type = TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream';
    const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
    if (m) {
      const a = m[1] ? +m[1] : 0, b = m[2] ? Math.min(+m[2], size - 1) : size - 1;
      res.writeHead(206, { 'content-type': type, 'accept-ranges': 'bytes', 'content-range': `bytes ${a}-${b}/${size}`, 'content-length': b - a + 1 });
      fs.createReadStream(f, { start: a, end: b }).pipe(res);
    } else {
      res.writeHead(200, { 'content-type': type, 'accept-ranges': 'bytes', 'content-length': size });
      fs.createReadStream(f).pipe(res);
    }
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok(srv)));
}

// ---------- 結果 ----------
const results = [];
const LABEL = { pass: '通過', fail: '失敗', known: '已知問題仍在', fixed: '已知問題已修好', info: '量測' };
function rec(test, name, status, detail = '') {
  results.push({ test, name, status, detail });
  console.log(`${status === 'fail' ? '✗' : status === 'pass' || status === 'fixed' ? '✓' : '•'} [${test}] ${name}：${LABEL[status]}${detail ? '｜' + detail : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let browser, base;
async function open(test, query, { init, viewport } = {}) {
  const ctx = await browser.newContext({ viewport: viewport || { width: 1280, height: 720 } });
  if (SITE) await ctx.setOffline(true);
  const page = await ctx.newPage();
  if (init) await page.addInitScript(init);
  page.__errors = [];
  page.on('pageerror', (e) => page.__errors.push(String(e && e.message || e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) page.__errors.push(m.text()); });
  if (SITE) {   // 離線版：不准連網，也不准少檔案（播到一半換頁而中斷的影片 ERR_ABORTED 不算）
    page.on('request', (q) => { if (/^(https?|wss?):/.test(q.url())) page.__errors.push('離線版想連網：' + q.url()); });
    page.on('requestfailed', (q) => { const e = (q.failure() || {}).errorText || ''; if (!/ERR_ABORTED/.test(e)) page.__errors.push('讀不到：' + q.url() + ' ' + e); });
  }
  // 模擬「切走視窗」：遊戲在 visibilitychange 時會暫停（和玩家按 Esc 放開滑鼠走同一個 pause()）
  await page.addInitScript(() => {
    let fake = null; const d = Object.getOwnPropertyDescriptor(Document.prototype, 'hidden');
    Object.defineProperty(document, 'hidden', { configurable: true, get() { return fake == null ? d.get.call(document) : fake; } });
    window.__fakeHidden = (v) => { fake = v; document.dispatchEvent(new Event('visibilitychange')); };
  });
  await page.goto(`${base}/${GAME}?${query}`);
  await page.waitForFunction(() => !!window.TroyDebug, null, { timeout: 60000 });
  return page;
}
const until = (page, fn, arg, ms = 10000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
const shot = (page, name) => page.screenshot({ path: path.join(OUT, name + '.png') }).catch(() => {});
const pos = (page) => page.evaluate(() => { const P = window.TroyDebug.game && window.TroyDebug.game.player; return P ? { x: +P.x, z: +P.z, inCircle: !!P.inCircle } : null; });
const dist = (a, b) => (a && b ? Math.hypot(b.x - a.x, b.z - a.z) : NaN);
async function close(test, page) {
  const errs = [...new Set(page.__errors)];
  rec(test, '頁面錯誤', errs.length ? 'fail' : 'pass', errs.length ? errs.slice(0, 3).join(' / ') : '沒有例外');
  await page.context().close();
}
async function skipStory(page) { await page.evaluate(() => { const b = document.getElementById('storySkip'); if (b) b.click(); }); }
const visible = (sel) => { const el = document.querySelector(sel); return !!el && !el.hidden && el.offsetParent !== null; };

// ---------- 各項 ----------
async function tLobby() {
  const T = 'lobby';
  const page = await open(T, 'map=final&art=3&lobby=1&nolock=1');
  const ok = await until(page, () => document.querySelectorAll('.lbTorches .torch').length === 3 && document.querySelector('.lbTorches').offsetParent !== null, null, 15000);
  rec(T, '大廳出現三支火把', ok ? 'pass' : 'fail');
  await shot(page, '01-大廳');
  if (!ok) return page;
  const onIdx = () => page.evaluate(() => [...document.querySelectorAll('.lbTorches .torch')].findIndex((t) => t.classList.contains('on')));
  await page.keyboard.press('ArrowRight'); await sleep(200); const a = await onIdx();
  await page.keyboard.press('ArrowLeft'); await sleep(200); const b = await onIdx();
  rec(T, '←→ 換火把', a === 1 && b === 0 ? 'pass' : 'fail', `按 → 後第 ${a + 1} 支亮、按 ← 後第 ${b + 1} 支亮`);
  const t0 = Date.now();
  await page.keyboard.press('Enter');
  const gone = await until(page, () => { const t = document.querySelector('.lbTorches'); return !t || t.offsetParent === null; }, null, 8000);
  const story = await until(page, () => window.TroyDebug.story.kind === 'prologue' || !!window.TroyDebug.game, null, 8000);
  rec(T, 'Enter 開始：大廳收掉、進序字卡', gone && story ? 'pass' : 'fail', `${((Date.now() - t0) / 1000).toFixed(1)} 秒`);
  await shot(page, '02-序字卡');
  return page;   // 交給 belly 接著跑
}

async function tBelly(page) {
  const T = 'belly';
  if (!page) page = await open(T, 'map=final&art=3&nolock=1&go=1');
  await until(page, () => window.TroyDebug.story.kind === 'prologue', null, 10000);
  await skipStory(page);
  const t0 = Date.now();
  const listen = await until(page, () => window.TroyDebug.intro.step === 1 && window.TroyDebug.game && window.TroyDebug.game.player.inBelly, null, 15000);
  const hint = await page.evaluate(() => (document.getElementById('hint') || {}).textContent || '');
  rec(T, '略過序後進腹中第 1 步「聽。」', listen ? 'pass' : 'fail', `提示列：「${hint.trim()}」`);
  await shot(page, '03-腹中-聽');
  const cal = await until(page, () => window.TroyDebug.calib.open || window.TroyDebug.intro.step === 3, null, 12000);
  const calOpen = await page.evaluate(() => window.TroyDebug.calib.open);
  rec(T, '「聽。」之後打開腹中校準', cal && calOpen ? 'pass' : 'fail', `${((Date.now() - t0) / 1000).toFixed(1)} 秒（設計值：聽 4 秒＋淡出）`);
  await shot(page, '04-腹中-校準');
  if (calOpen) await page.keyboard.press('Escape');
  const walk = await until(page, () => window.TroyDebug.intro.step === 3, null, 6000);
  rec(T, 'Esc 跳過校準 → 第 3 步「踩著它走到暗門」', walk ? 'pass' : 'fail');
  await sleep(600);
  const p0 = await pos(page);
  for (let i = 0; i < 6; i++) { await page.keyboard.press(i % 2 ? 'KeyF' : 'KeyD', { delay: 60 }); await sleep(340); }   // 12/23 起預設甲：D、F 輪流按才會走，按住方向鍵不走
  const p1 = await pos(page), d = dist(p0, p1);
  rec(T, '腹中 D、F 輪流踩 6 下有位移', d > 0.3 ? 'pass' : 'fail', `位移 ${d.toFixed(2)} 公尺`);
  await shot(page, '05-腹中-走');
  await close(T, page);
}

async function tPause() {
  const T = 'pause';
  const page = await open(T, 'map=final&art=3&nolock=1&go=1');
  await until(page, () => window.TroyDebug.story.kind === 'prologue', null, 10000);
  await skipStory(page);
  const listen = await until(page, () => window.TroyDebug.intro.step === 1, null, 15000);
  if (!listen) { rec(T, '進腹中第 1 步', 'fail', '15 秒內沒進「聽。」'); await close(T, page); return; }
  await sleep(500);
  await page.evaluate(() => { window.__fakeHidden(true); window.__fakeHidden(false); });
  const paused = await page.evaluate(() => window.TroyDebug.lockState().paused && !document.getElementById('pause').hidden);
  rec(T, '「聽。」時切走視窗會暫停', paused ? 'pass' : 'fail');
  await sleep(6000);
  const s = await page.evaluate(() => ({ cal: window.TroyDebug.calib.open, step: window.TroyDebug.intro.step, pause: !document.getElementById('pause').hidden }));
  await shot(page, '06-腹中暫停6秒後');
  rec(T, '暫停 6 秒後校準不該打開（已知問題 3：腹中計時暫停時照跑）', s.cal ? 'known' : 'fixed', `校準面板 ${s.cal ? '已打開' : '沒打開'}、腹中第 ${s.step} 步、暫停畫面 ${s.pause ? '還在' : '不見了'}`);
  await close(T, page);
}

async function tFail() {
  const T = 'fail';
  const page = await open(T, 'lab=hunt&mute=1&nolock=1&go=1');
  const play = await until(page, () => window.TroyDebug.game && window.TroyDebug.game.phase === 'play', null, 15000);
  rec(T, '追殺試驗場開局', play ? 'pass' : 'fail');
  const t0 = Date.now();
  const caught = await until(page, () => window.TroyDebug.game && window.TroyDebug.game.phase === 'fail', null, 60000);
  const shown = caught && await until(page, () => !document.getElementById('fail').hidden, null, 4000);
  const g = await page.evaluate(() => { const G = window.TroyDebug.game || {}; return { why: (document.getElementById('failWhy') || {}).textContent || '', where: (document.getElementById('failWhere') || {}).textContent || '', cause: G.failCause || null, code: G.failCode || null }; });
  rec(T, '站著不動被追兵抓到，出現失敗畫面', shown && g.why.trim() ? 'pass' : 'fail', caught ? `${((Date.now() - t0) / 1000).toFixed(1)} 秒；畫面寫「${g.why.trim()} ${g.where.trim()}」；規則記 failCause=${g.cause}、failCode=${g.code}` : '60 秒內沒被抓');
  await shot(page, '07-失敗畫面');
  if (shown) {
    await page.keyboard.press('KeyR');
    const back = await until(page, () => window.TroyDebug.game.phase === 'play' && document.getElementById('fail').hidden, null, 6000);
    rec(T, '按 R 從這一區重來', back ? 'pass' : 'fail');
  }
  await close(T, page);
}

async function tTap() {
  const T = 'tap';
  const page = await open(T, 'lab=walk&step=manual&mute=1&nolock=1&go=1');
  const play = await until(page, () => window.TroyDebug.game && window.TroyDebug.game.phase === 'play', null, 15000);
  if (!play) { rec(T, '走法試驗場開局', 'fail'); await close(T, page); return; }
  await sleep(800);
  const a0 = await pos(page);
  await page.keyboard.down('ArrowUp'); await sleep(1000); await page.keyboard.up('ArrowUp');
  const a1 = await pos(page);
  await sleep(800);
  const b0 = await pos(page);
  for (let i = 0; i < 10; i++) { await page.keyboard.down('ArrowUp'); await sleep(40); await page.keyboard.up('ArrowUp'); await sleep(60); }
  await sleep(300);   // 讓最後一步滑完
  const b1 = await pos(page);
  const dh = dist(a0, a1), dt = dist(b0, b1);
  rec(T, '按住前進 1 秒', 'info', `位移 ${dh.toFixed(2)} 公尺；${a0 && a0.inCircle ? '在' : '不在'}衛兵圈內`);
  rec(T, '1 秒內連按 10 下', 'info', `位移 ${dt.toFixed(2)} 公尺（含最後 0.3 秒滑步）；${b0 && b0.inCircle ? '在' : '不在'}衛兵圈內；連按／按住 = ${(dt / (dh || NaN)).toFixed(2)} 倍`);
  await shot(page, '08-連按');
  await close(T, page);
}

async function tDemo() {
  const T = 'demo';
  const page = await open(T, 'map=demo&nolock=1');
  const card = await until(page, () => window.TroyDebug.story.kind === 'demo', null, 15000);
  rec(T, '短展示開場字卡', card ? 'pass' : 'fail');
  await shot(page, '09-短展示字卡');
  await skipStory(page);
  await until(page, () => window.TroyDebug.calib.open || (window.TroyDebug.game && window.TroyDebug.game.phase === 'play'), null, 10000);
  const cal1 = await page.evaluate(() => window.TroyDebug.calib.open);
  rec(T, '第一位觀眾看到校準', cal1 ? 'pass' : 'fail');
  if (cal1) await page.keyboard.press('Escape');
  const play = await until(page, () => window.TroyDebug.game && window.TroyDebug.game.phase === 'play' && !window.TroyDebug.calib.open, null, 8000);
  rec(T, '跳過校準後開局', play ? 'pass' : 'fail');
  await sleep(3000);
  await page.evaluate(() => { window.__fakeHidden(true); window.__fakeHidden(false); });
  const paused = await until(page, () => !document.getElementById('pause').hidden, null, 3000);
  if (paused) await page.click('#btnFromTop');
  const back = await until(page, () => window.TroyDebug.story.kind === 'demo' && !window.TroyDebug.game, null, 8000);
  rec(T, '暫停「從頭開始」換人 → 回到開場字卡', back ? 'pass' : 'fail', paused ? '' : '暫停畫面沒出現');
  await shot(page, '10-換人後字卡');
  await skipStory(page);
  await until(page, () => window.TroyDebug.calib.open || (window.TroyDebug.game && window.TroyDebug.game.phase === 'play'), null, 10000);
  const cal2 = await page.evaluate(() => window.TroyDebug.calib.open);
  rec(T, '第二位觀眾還有校準（12/18 起每人重校）', cal2 ? 'fixed' : 'known', cal2 ? '第二位有校準' : '第二位直接開局，沿用第一位的延遲');
  const trimSeen = await page.evaluate(() => (window.TroyDebug.trim ? Object.keys(window.TroyDebug.trim.seen || {}).length : null));
  rec(T, '提示「第一次出長句」換人有沒有重來（TRIM.seen）', trimSeen == null ? 'info' : trimSeen === 0 ? 'pass' : 'fail', trimSeen == null ? 'TroyDebug 沒有 trim（舊版遊戲）' : `換人後已看過的提示 ${trimSeen} 則`);
  await close(T, page);
}

// ---------- 主程式 ----------
const srv = SITE ? null : await serve(ROOT);
base = SITE ? pathToFileURL(SITE).href : `http://127.0.0.1:${srv.address().port}`;
try {
  browser = await chromium.launch({
    headless: !flag('headed'),
    channel: flag('chrome') ? 'chrome' : undefined,
    args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'],
  });
} catch (e) { if (srv) srv.close(); console.error('瀏覽器開不起來：先在這個資料夾跑 npx playwright install chromium（用 --chrome 則要先裝 Google Chrome）。\n' + String(e.message).split('\n')[0]); process.exit(2); }
const started = Date.now();
console.log(`木馬之夜流程冒煙｜repo：${REPO}｜輸出：${OUT}`);
let lobbyPage = null;
for (const k of RUN) {
  try {
    if (k === 'lobby') lobbyPage = await tLobby();
    else if (k === 'belly') { await tBelly(lobbyPage); lobbyPage = null; }
    else if (k === 'pause') await tPause();
    else if (k === 'fail') await tFail();
    else if (k === 'tap') await tTap();
    else if (k === 'demo') await tDemo();
    else if (k === 'keys') await runKeys({ open, rec, shot, close });
    else if (k === 'full') await runFull({ open, rec, shot, close, pack: opt('pack', ''), query: opt('query', ''), overlap: flag('overlap') && SIZE });
  } catch (e) { rec(k, '腳本例外', 'fail', String(e && e.message || e).split('\n')[0]); }
}
if (lobbyPage) await lobbyPage.context().close();
await browser.close(); if (srv) srv.close();

let head = '';
try { head = fs.readFileSync(path.join(REPO, '.git', 'HEAD'), 'utf8').trim(); } catch (e) { /* 沒有 .git */ }
const secs = ((Date.now() - started) / 1000).toFixed(0);
const n = (s) => results.filter((r) => r.status === s).length;
const md = [
  `# 木馬之夜流程冒煙（${new Date().toLocaleString('zh-TW')}）`, '',
  `repo：${REPO}（${head}）｜瀏覽器：${flag('chrome') ? 'Google Chrome' : 'Playwright Chromium'}｜共 ${secs} 秒`, '',
  `通過 ${n('pass')}、失敗 ${n('fail')}、已知問題仍在 ${n('known')}、已知問題已修好 ${n('fixed')}、量測 ${n('info')}`, '',
  '| 項目 | 檢查 | 結果 | 說明 |', '|---|---|---|---|',
  ...results.map((r) => `| ${r.test} | ${r.name} | ${LABEL[r.status]} | ${String(r.detail).replace(/\|/g, '／')} |`), '',
  '截圖在同一個資料夾。',
].join('\n');
fs.writeFileSync(path.join(OUT, 'report.md'), md);
fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ repo: REPO, head, secs: +secs, results }, null, 2));
console.log(`\n報告：${path.join(OUT, 'report.md')}`);
process.exit(n('fail') || (flag('strict') && n('known')) ? 1 : 0);
