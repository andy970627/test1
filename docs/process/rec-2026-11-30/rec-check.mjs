// 錄這一局：沒錄／錄的幀數、檔名對得上局號、結束時真的下載。無頭、--mute-audio、?mute=1&nolock=1。
// 用法：ROOT=<prototypes 路徑> node rec-check.mjs <輸出資料夾> <none|tab|canvas>
//   tab：Chrome 加 --auto-accept-this-tab-capture，分頁擷取的對話框自動按「分享」（無頭測不到真的對話框）
//   canvas：網址加 ?rec=1，但 getDisplayMedia 被換成一定失敗，走退回的 3D 畫布錄影
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http'; import os from 'node:os';
import { autoCleanup } from '../../../tools/chrome-prof.mjs';
const ROOT = process.env.ROOT, OUT = path.resolve(process.argv[2]), MODE = process.argv[3] || 'none'; fs.mkdirSync(OUT, { recursive: true });
const DL = path.join(OUT, 'dl-' + MODE); fs.rmSync(DL, { recursive: true, force: true }); fs.mkdirSync(DL, { recursive: true });
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => { const p = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); }
  let b = fs.readFileSync(p); const e = path.extname(p);
  if (e === '.html' && !/^\s*<!doctype/i.test(b.toString('utf8', 0, 40))) b = Buffer.concat([Buffer.from('<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"></head><body>\n'), b]);
  r.writeHead(200, { 'content-type': MIME[e] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(b); });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const GAME = `http://127.0.0.1:${srv.address().port}/troy-prologue/index.html`;
const PORT = 9400 + Math.floor(Math.random() * 400), prof = fs.mkdtempSync(path.join(os.tmpdir(), 'rec-prof-'));
const args = ['--headless=new', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--no-first-run', '--no-default-browser-check', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-frame-rate-limit', '--disable-gpu-vsync', '--remote-debugging-port=' + PORT, '--user-data-dir=' + prof, '--window-size=1280,720'];
if (MODE === 'tab') args.push('--auto-accept-this-tab-capture');
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [...args, 'about:blank'], { stdio: 'ignore' });
autoCleanup(chrome, prof);   // 12/3：任何結束路徑都關 Chrome、刪 %TEMP% 的設定資料夾（tools/chrome-prof.mjs）
const sleep = ms => new Promise(r => setTimeout(r, ms));
let list; for (let i = 0; i < 75; i++) { try { list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); if (list.length) break; } catch (e) {} await sleep(200); }
const ver = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
const bws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise(r => bws.addEventListener('open', r));
bws.send(JSON.stringify({ id: 1, method: 'Browser.setDownloadBehavior', params: { behavior: 'allow', downloadPath: DL, eventsEnabled: true } }));
const ws = new WebSocket(list.find(t => t.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(), errs = [], logs = [];
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errs.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).split('\n')[0]);
  if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'warning' || m.params.type === 'error')) logs.push(m.params.args.map(a => a.value ?? a.description).join(' ').slice(0, 200)); });
const ev = async x => { const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text); return r.result.result.value; };
const shot = async n => { const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, n + '.png'), Buffer.from(s.result.data, 'base64')); };
const fps = (ms = 5000) => ev(`new Promise(r=>{let n=0;const t0=performance.now();const f=()=>{n++;if(performance.now()-t0<${ms})requestAnimationFrame(f);else r(Math.round(n/((performance.now()-t0)/1000)*10)/10)};requestAnimationFrame(f)})`);
const click = async sel => { const b = await ev(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: b[0], y: b[1], button: 'left', clickCount: 1, buttons: type === 'mousePressed' ? 1 : 0 }); };
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
if (MODE === 'canvas') await send('Page.addScriptToEvaluateOnNewDocument', { source: "navigator.mediaDevices && (navigator.mediaDevices.getDisplayMedia = () => Promise.reject(new DOMException('測試：拒絕', 'NotAllowedError')));" });
await send('Page.navigate', { url: GAME + '?map=final' + (process.env.NOMUTE ? '' : '&mute=1') + '&nolock=1&story=0' + (MODE === 'none' ? '' : '&rec=1') }); await sleep(1500);
for (let i = 0; i < 60; i++) { try { if (await ev('!!(window.TroyDebug && document.getElementById("btnStart"))')) break; } catch (e) {} await sleep(250); }
await sleep(500);
const res = { mode: MODE, checked: await ev("document.getElementById('oRec').checked") };
await click('#btnStart'); await sleep(3000);
res.afterStart = await ev(`({ recMode: TroyDebug.rec.mode, recording: !!TroyDebug.rec.mr, dot: !document.getElementById('recDot').hidden, file: TroyDebug.rec.file, runId: TroyDebug.telemetry && TroyDebug.telemetry.current ? (TroyDebug.telemetry.current()||{}).runId : null })`);
// 走一走（按住 W 幾秒），量幀數
await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyW', key: 'w', windowsVirtualKeyCode: 87 });
res.fps = [await fps(5000), await fps(5000)];
await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyW', key: 'w', windowsVirtualKeyCode: 87 });
await shot('rec-' + MODE + '-遊戲中');
// 結束：回開場（暫停→回到開場）
await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Escape', key: 'Escape', windowsVirtualKeyCode: 27 }); await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Escape', key: 'Escape', windowsVirtualKeyCode: 27 });
await sleep(600);
res.pause = await ev(`({ shown: !document.getElementById('pause').hidden, stopBtn: !document.getElementById('btnRecStop').hidden })`);
if (MODE !== 'none') await shot('rec-' + MODE + '-暫停');
await click('#pause .btnIntro'); await sleep(3500);
res.after = await ev(`({ recording: !!TroyDebug.rec.mr, dot: !document.getElementById('recDot').hidden, saved: TroyDebug.rec.saved })`);
res.telRec = await ev(`(()=>{try{const L=JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>/tele/i.test(k))||'[]'));const r=Array.isArray(L)?L[L.length-1]:null;const e=r&&(r.events||[]).filter(x=>(x.name||x.kind||x.type)==='rec'||JSON.stringify(x).includes('"rec"'));return e?e.slice(0,2):null}catch(e){return String(e)}})()`);
await sleep(1500);
res.downloads = fs.readdirSync(DL).map(f => ({ f, bytes: fs.statSync(path.join(DL, f)).size }));
res.errors = errs.slice(0, 5); res.warnings = logs.slice(0, 5);
console.log(JSON.stringify(res, null, 1));
ws.close(); bws.close(); chrome.kill(); srv.close(); await sleep(800); try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {}
process.exit(0);
