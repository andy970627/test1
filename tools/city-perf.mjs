/* 大城順暢度測試：把 troy-city/play.html 加上 city-perf.js，在無頭瀏覽器跑一輪，或輸出成可以發布的資料夾。
 *
 *   node tools/city-perf.mjs [--w 1280 --h 720] [--q "only=d01,d05"] [--json 檔案] [--shot 檔案.png]
 *   node tools/city-perf.mjs --build 資料夾　　只輸出網頁（index.html 加它用到的程式），不跑
 * 雲端沒有顯示卡，畫面時間只能拿來比區和區的輕重，不能當成使用者電腦順不順的結論。
 */
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'prototypes'), CITY = path.join(ROOT, 'troy-city');
const TAG = '<script src="city-play.js"></script>', src = fs.readFileSync(path.join(CITY, 'play.html'), 'utf8');
if (!src.includes(TAG)) throw new Error('play.html 裡找不到 city-play.js，要改插入的位置');
const html = src.replace(TAG, '<script src="city-perf.js"></script>\n' + TAG).replace(/<title>.*?<\/title>/, '<title>大城順暢度測試</title>')
  .replace(/<meta name="claude:search"[^>]*>/, '<meta name="claude:search" content="木馬之夜大城的順暢度自動測試頁。按一次開始，畫面自己走過十二區、被衛兵追兩段，最後列出每一區每秒幾格、最久一格與卡住次數，可一鍵複製結果。灰色方塊的夜晚城市，沒有聲音。效能測試、benchmark。">');

if (arg('build')) {
  const out = path.resolve(arg('build')); fs.mkdirSync(out, { recursive: true }); const files = [];
  const page = html.replace(/<script src="([^"]+)"><\/script>/g, (_, s) => { const to = s.replace(/^\.\.\//, 'lib/'); fs.mkdirSync(path.dirname(path.join(out, to)), { recursive: true }); fs.copyFileSync(path.join(CITY, s), path.join(out, to)); files.push(to); return `<script src="${to}"></script>`; });
  fs.writeFileSync(path.join(out, 'index.html'), page); console.log(JSON.stringify(['index.html', ...files])); process.exit(0);
}
const { chromium } = createRequire(import.meta.url)('playwright');
const srv = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]); if (u === '/troy-city/perf') { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return r.end(html); }
  const f = path.join(ROOT, path.normalize(u)); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8' }); fs.createReadStream(f).pipe(r); });
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
const b = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] }), page = await b.newPage({ viewport: { width: +arg('w', 1280), height: +arg('h', 720) } }), errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(`http://127.0.0.1:${srv.address().port}/troy-city/perf?auto=1&${arg('q', '')}`);
await page.waitForFunction(() => window.CITY_PERF && window.CITY_PERF.done && window.CITY_PERF.zones.length, null, { timeout: 1500000, polling: 1000 });
const R = await page.evaluate(() => window.CITY_PERF);
if (arg('shot')) await page.screenshot({ path: arg('shot') });
if (arg('json')) fs.writeFileSync(arg('json'), JSON.stringify(R));
console.log(R.env.gpu, '載入', R.load, '總秒數', R.sec, '被抓', R.caught, '錯誤', errors.concat(R.errors)); console.table(R.zones.map(({ id, frames, fps, work, work95, cpu, draw, step, step99, stepMax, audio, calls, callsMax, tris, awake, offZone, huntedS }) => ({ id, frames, fps, work, work95, cpu, draw, step, step99, stepMax, audio, calls, callsMax, tris, awake, offZone, huntedS })));
await b.close(); srv.close(); process.exit(errors.length ? 1 : 0);
