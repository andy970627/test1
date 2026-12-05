// 背刺做法甲乙（畫面）：背後扇形三階亮度、光影安全上限、定格秒數與鏡頭、試驗場面板。無頭、--mute-audio、?mute=1&nolock=1。
// 用法：ROOT=<prototypes 路徑> node bs-check.mjs <輸出資料夾> <lab|level>
//   lab：?lab=backstab，固定一名衛兵背對玩家；量扇形三階、快速進出扇形時每秒換幾次、連續放倒三次的定格秒數
//   level：一般整關（?startZone=2），瞬移到第一名衛兵背後，截扇形與定格
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http'; import os from 'node:os';
import { autoCleanup } from '../../../tools/chrome-prof.mjs';
const ROOT = process.env.ROOT, OUT = path.resolve(process.argv[2]), MODE = process.argv[3] || 'lab'; fs.mkdirSync(OUT, { recursive: true });
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => { const p = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); }
  let b = fs.readFileSync(p); const e = path.extname(p);
  if (e === '.html' && !/^\s*<!doctype/i.test(b.toString('utf8', 0, 40))) b = Buffer.concat([Buffer.from('<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"></head><body>\n'), b]);
  r.writeHead(200, { 'content-type': MIME[e] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(b); });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const GAME = `http://127.0.0.1:${srv.address().port}/troy-prologue/index.html`;
const PORT = 9400 + Math.floor(Math.random() * 400), prof = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-prof-'));
const args = ['--headless=new', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--no-first-run', '--no-default-browser-check', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--remote-debugging-port=' + PORT, '--user-data-dir=' + prof, '--window-size=1280,720'];
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [...args, 'about:blank'], { stdio: 'ignore' });
autoCleanup(chrome, prof);   // 12/3：任何結束路徑都關 Chrome、刪 %TEMP% 的設定資料夾（tools/chrome-prof.mjs）
const sleep = ms => new Promise(r => setTimeout(r, ms));
let list; for (let i = 0; i < 75; i++) { try { list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); if (list.length) break; } catch (e) {} await sleep(200); }
const ws = new WebSocket(list.find(t => t.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(), errs = [];
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errs.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).split('\n')[0]); });
const ev = async x => { const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text); return r.result.result.value; };
const shot = async n => { const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, n + '.png'), Buffer.from(s.result.data, 'base64')); };
const key = async (code, k, vk) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: k, windowsVirtualKeyCode: vk }); await sleep(40); await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: k, windowsVirtualKeyCode: vk }); };
const click = async sel => { const b = await ev(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: b[0], y: b[1], button: 'left', clickCount: 1, buttons: type === 'mousePressed' ? 1 : 0 }); };
// 等最響一擊（盲區）開始：want=true 等它開始、false 等它結束
const waitBlind = want => ev(`new Promise(r=>{const t0=performance.now();const f=()=>{const g=TroyDebug.game;const b=!!(g&&g.cycle&&g.cycle.blind);if(b===${want}||performance.now()-t0>15000)r(b);else requestAnimationFrame(f)};f()})`);
// 玩家站到衛兵背後 dist 公尺、面向衛兵（off＝偏離正後方幾度）
const behind = (dist, off = 0, pitch = -0.42) => ev(`(()=>{const g=TroyDebug.game,q=g.guards.find(x=>x.active);if(!q)return null;const a=(q.yaw||0)+${off}*Math.PI/180;const f={x:-Math.sin(a),z:-Math.cos(a)};
  g.player.x=q.x-f.x*${dist};g.player.z=q.z-f.z*${dist};g.player.yaw=q.yaw||0;TroyDebug.V.yaw=q.yaw||0;TroyDebug.V.pitch=${pitch};TroyDebug.V.snap=true;return q.id})()`);
const fan = () => ev(`(()=>{const g=TroyDebug.game,q=g.guards.find(x=>x.active);const f=TroyDebug.fans().find(a=>q&&a.id===q.id);return f?{lv:f.lv,op:+f.op.toFixed(3),vis:f.vis}:null})()`);
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
const q = MODE === 'lab' ? '?lab=backstab' : '?startZone=2';
await send('Page.navigate', { url: GAME + q + (process.env.NOMUTE ? '' : '&mute=1') + '&nolock=1&story=0' });   // NOMUTE=1：聲音模組照開（Chrome 仍 --mute-audio），才驗得到 audio.killFreeze await sleep(1500);
for (let i = 0; i < 60; i++) { try { if (await ev('!!(window.TroyDebug && document.getElementById("btnStart"))')) break; } catch (e) {} await sleep(250); }
await sleep(500);
await click('#btnStart'); await sleep(2500);
const res = { mode: MODE };
// 聲音層的定格介面（audio.killFreeze(dur)）：包一層記下每次呼叫的秒數
res.killFreezeHooked = await ev("(()=>{window.__kf=[];window.__kfSeen=null;setInterval(()=>{const a=TroyDebug.audio;if(a&&a!==window.__kfSeen&&typeof a.killFreeze==='function'){window.__kfSeen=a;const o=a.killFreeze;a.killFreeze=function(d,t){window.__kf.push(d);return o.apply(this,arguments)}}},50);return !!TroyDebug.audio})()");   // 聲音層每局重建，輪詢包上
if (MODE === 'lab') {
  await ev('TroyDebug.V.pitch=-0.42'); await sleep(900);
  res.start = { fan: await fan(), panel: await ev("document.getElementById('labPanel').innerText"), ctl: await ev("!document.getElementById('bsCtl').hidden") };
  await shot('lab-1-起點-扇形淡');
  // 扇形裡、不在掩護：亮
  await waitBlind(false); await behind(1.0); await sleep(700);
  res.inZone = { fan: await fan(), panel: await ev("document.getElementById('labPanel').innerText") };
  await shot('lab-2-扇形裡-亮');
  // 扇形外但在背後（夾角 120° 以外看不到，這裡用規則預設半角 90° 的邊外 100°）
  await behind(1.0, 100); await sleep(700);
  res.outArc = { fan: await fan(), panel: await ev("document.getElementById('labPanel').innerText") };
  // 掩護中：更亮；按 E 放倒，定格
  res.freezes = [];
  for (let k = 0; k < 3; k++) {
    // 衛兵的感知是全方向的（R_BASE 3 公尺），掩護外貼到背後會被發現；所以先站回去、退遠，等最響一擊開始才瞬移到背後（掩護 0.6 秒）
    await key('KeyB', 'b', 66); await sleep(300); await behind(9);
    await waitBlind(false); await waitBlind(true); await behind(1.0); await sleep(k === 0 ? 330 : 200);
    if (k === 0) { res.ready = { fan: await fan(), panel: await ev("document.getElementById('labPanel').innerText") }; await shot('lab-3-掩護中-更亮'); }
    const fov0 = await ev('TroyDebug.scene && TroyDebug.scene.children ? 0 : 0');
    await key('KeyE', 'e', 69);
    // 記錄定格期間的鏡頭（每幀 fov 與位置）
    const cam = await ev(`new Promise(r=>{const L=[];const t0=performance.now();const c=window.__cam||(()=>{let o=null;TroyDebug.scene.traverse(x=>{if(x.isCamera)o=x});return o})();const f=()=>{L.push([Math.round(performance.now()-t0),+((TroyDebug.bs.fov0??0)).toFixed(1),!!TroyDebug.bs.td]);if(performance.now()-t0<1300)requestAnimationFrame(f);else r(L)};f()})`);
    const td = cam.filter(x => x[2]);
    res.freezes.push({ last: await ev('TroyDebug.bs.last'), takedowns: await ev('TroyDebug.game.takedowns'), freeze: await ev('TroyDebug.game.freeze'), activeMs: td.length ? td[td.length - 1][0] - td[0][0] : 0 });
  }
  // 定格截圖：再放倒一次，按下後 0.25 秒截（這時是第 4 次 → 0.3 秒，改用滑桿把第 3 次起調回 0.6 再截，順便驗即時調常數）
  await ev("(()=>{const i=document.getElementById('bsF3');i.value='0.6';i.dispatchEvent(new Event('input'))})()");
  await key('KeyB', 'b', 66); await sleep(300); await behind(9); await waitBlind(false); await waitBlind(true); await behind(1.0, 0, -0.2); await sleep(150);
  await key('KeyE', 'e', 69); await sleep(260);
  res.freezeShot = { side: await ev('TroyDebug.bs.td && TroyDebug.bs.td.side'), last: await ev('TroyDebug.bs.last'), td: await ev('!!TroyDebug.bs.td'), table: await ev('TroyDebug.game.T.TAKEDOWN_FREEZE') };
  await shot('lab-4-定格'); await sleep(1200);
  await shot('lab-5-定格結束');
  // 光影安全：12 秒內每 0.15 秒在扇形裡外跳一次，記每幀的階與不透明度
  await key('KeyB', 'b', 66); await sleep(300);
  await ev('(()=>{const T=TroyDebug.game.T;T.R_BASE=0;T.R_GAIN=0})()');   // 只量畫面：關掉感知，衛兵不會被進進出出驚動
  res.flicker = await ev(`new Promise(r=>{const g=TroyDebug.game,q=g.guards.find(x=>x.active);let side=0;const iv=setInterval(()=>{side^=1;const d=side?1.0:2.2;const a=q.yaw||0;g.player.x=q.x+Math.sin(a)*d;g.player.z=q.z+Math.cos(a)*d;TroyDebug.V.snap=true},150);
    const L=[];const t0=performance.now();const f=()=>{const a=TroyDebug.fans().find(x=>x.id===q.id);L.push([performance.now()-t0,a.lv,a.op]);if(performance.now()-t0<12000)requestAnimationFrame(f);else{clearInterval(iv);
      const ch=[];for(let i=1;i<L.length;i++)if(L[i][1]!==L[i-1][1])ch.push(L[i][0]);let maxPerSec=0;for(const t of ch)maxPerSec=Math.max(maxPerSec,ch.filter(u=>u>=t&&u<t+1000).length);
      let maxDop=0,maxRate=0;for(let i=1;i<L.length;i++){const d=Math.abs(L[i][2]-L[i-1][2]);maxDop=Math.max(maxDop,d);maxRate=Math.max(maxRate,d/Math.max(1e-3,(L[i][0]-L[i-1][0])/1000))}
      r({frames:L.length,changes:ch.length,maxChangesPerSec:maxPerSec,maxOp:Math.max(...L.map(x=>x[2])),minOp:Math.min(...L.map(x=>x[2])),maxFrameDeltaOp:+maxDop.toFixed(4),maxOpPerSec:+maxRate.toFixed(3)})}};f()})`);
} else {
  await ev('TroyDebug.V.pitch=-0.42');
  await waitBlind(false); await waitBlind(true); res.guard = await behind(1.1); await sleep(420);
  res.inZone = { fan: await fan(), zone: await ev('TroyDebug.game.zone'), lab: await ev('TroyDebug.game.lab||null'), panelHidden: await ev("document.getElementById('labPanel').hidden"), ctlHidden: await ev("document.getElementById('bsCtl').hidden") };
  await shot('level-1-衛兵背後扇形');
  await behind(9); await waitBlind(false); await waitBlind(true); await behind(1.0, 0, -0.2); await sleep(120);
  await key('KeyE', 'e', 69); await sleep(260);
  res.side = await ev('TroyDebug.bs.td && TroyDebug.bs.td.side'); res.freeze = { last: await ev('TroyDebug.bs.last'), td: await ev('!!TroyDebug.bs.td'), takedowns: await ev('TroyDebug.game.takedowns') };
  await shot('level-2-放倒定格'); await sleep(1200);
  res.after = { td: await ev('!!TroyDebug.bs.td'), phase: await ev('TroyDebug.game.phase') };
}
res.kfProbe = await ev("(()=>{const a=TroyDebug.audio;return {own:Object.prototype.hasOwnProperty.call(a,'killFreeze'),src:String(a.killFreeze).slice(0,90),seen:window.__kfSeen===a,log:(a.log&&a.log.filter?a.log.filter(x=>x.type==='killFreeze').length:'nolog')}})()"); res.killFreezeCalls = await ev('window.__kf'); res.audioAtEnd = await ev('!!TroyDebug.audio');
res.errors = errs.slice(0, 5);
fs.writeFileSync(path.join(OUT, 'result-' + MODE + '.json'), JSON.stringify(res, null, 2));
console.log(JSON.stringify(res, null, 1));
ws.close(); chrome.kill(); srv.close(); process.exit(0);
