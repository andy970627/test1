// 陶瓶畫 ?art=3 試做（畫面）：截圖、幀數、火光分階會不會跳。無頭、--mute-audio、?mute=1&nolock=1&story=0。
// 用法：ROOT=<prototypes 路徑> node art3-check.mjs <輸出資料夾> <shots|fps|flicker> [網址參數] [標籤]
//   shots：?map=final&art=3，後街（第 6 區）與窄巷（第 5 區）各截幾張：暗處雙手、站進火把光圈雙手變色、衛兵近中遠、回紋節拍條
//   fps：照 [網址參數] 開局，站在第 5 或第 6 區起點不動，數 6 秒的幀數；SW=1 用軟體算圖（沒有顯示卡的電腦）
//   rec：錄一段影片（CDP 畫面串流存成 JPG，之後用 ffmpeg 接成 mp4）：後街往北走、轉頭看衛兵、站進火光圈；QS 給 startZone
//   flicker：第 5 區火盆旁站著不動 10 秒，每幀讀 64 個地面像素的亮度，算每個像素每秒換階幾次、最大亮度差
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http'; import os from 'node:os';
import { autoCleanup } from '../../../tools/chrome-prof.mjs';
const ROOT = process.env.ROOT, OUT = path.resolve(process.argv[2]), MODE = process.argv[3] || 'shots', QS = process.argv[4] || '', TAG = process.argv[5] || MODE;
fs.mkdirSync(OUT, { recursive: true });
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => { const p = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); }
  let b = fs.readFileSync(p); const e = path.extname(p);
  if (e === '.html' && !/^\s*<!doctype/i.test(b.toString('utf8', 0, 40))) b = Buffer.concat([Buffer.from('<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"></head><body>\n'), b]);
  r.writeHead(200, { 'content-type': MIME[e] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(b); });
await new Promise(r => srv.listen(+(process.env.HTTP_PORT || 0), '127.0.0.1', r));   // 錄影：HTTP_PORT=8771（HEAD 匯出版＋畫面的改動）
const GAME = `http://127.0.0.1:${srv.address().port}/troy-prologue/index.html`;
const PORT = 9400 + Math.floor(Math.random() * 400), prof = fs.mkdtempSync(path.join(os.tmpdir(), 'a3-prof-'));
const gpu = process.env.SW ? ['--disable-gpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'];
const args = ['--headless=new', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--no-first-run', '--no-default-browser-check', ...gpu, '--remote-debugging-port=' + PORT, '--user-data-dir=' + prof, '--window-size=1280,720'];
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
const click = async sel => { const b = await ev(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: b[0], y: b[1], button: 'left', clickCount: 1, buttons: type === 'mousePressed' ? 1 : 0 }); };
// 玩家站到 (x,z)，看向 (lx,lz)
const place = (x, z, lx, lz, pitch = -0.12) => ev(`(()=>{const g=TroyDebug.game;g.player.x=${x};g.player.z=${z};const y=Math.atan2(-(${lx}-${x}),-(${lz}-${z}));g.player.yaw=y;TroyDebug.V.yaw=y;TroyDebug.V.pitch=${pitch};TroyDebug.V.snap=true;return true})()`);
const state = () => ev(`(()=>{const A=TroyDebug.a3;return A?{hidden:A.hidden,region:A.region,inRegion:A.inRegion,lit:A.lit,dLit:A.dLit==null?null:+A.dLit.toFixed(2),vm:!!(A.vm&&A.vm.g.visible),vmLit:!!(A.vm&&A.vm.parts[0].m.material===A.vm.lit),lightsOff:A.lightsOff,res:A.resApplied,scale:A.RES_SCALE,gpu:A.gpuName,bars:A.bars&&A.bars.info,stats:A.stats}:null})()`);
await send('Page.enable'); await send('Runtime.enable');
if (process.env.RM) await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });   // 減少動態：拿掉鏡頭搖晃，只量光
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
const zone = /startZone=(\d)/.exec(QS) ? +/startZone=(\d)/.exec(QS)[1] : 6;
const q0 = MODE === 'bk' || MODE === 'bkrec' ? '?lab=beatkey' : MODE === 'shots' || MODE === 'rec' ? '?map=final&art=3&startZone=' + zone + (MODE === 'rec' ? '&fireDrive=1' : '') : '?' + QS.replace(/^\?/, '');
await send('Page.navigate', { url: GAME + q0 + (process.env.EXTRA || '') + (MODE.startsWith('bk') ? '' : '&mute=1') + '&nolock=1&story=0' });   // 節拍鍵要聲音時鐘（Chrome 仍 --mute-audio）
for (let i = 0; i < 60; i++) { try { if (await ev('!!(window.TroyDebug && document.getElementById("btnStart"))')) break; } catch (e) {} await sleep(250); }
await sleep(500);
await click('#btnStart'); await sleep(3000);
const res = { mode: MODE, qs: q0, sw: !!process.env.SW };
const guardsIn = (x0, x1) => ev(`TroyDebug.game.guards.filter(q=>q.x>=${x0}&&q.x<=${x1}).map(q=>({id:q.id,x:+q.x.toFixed(2),z:+q.z.toFixed(2),yaw:+(q.yaw||0).toFixed(2),state:q.state}))`);
if (MODE === 'shots') {
  res.start = await state();
  await ev('TroyDebug.V.pitch=-0.12'); await sleep(800);
  await shot(TAG + '-1-起點');
  res.atStart = await state();
  if (zone === 6) {
    // 後街：先往北看整條街（暗處認不認得出路和牆）
    await place(67.2, 22, 67.2, 6, -0.05); await sleep(900); await shot(TAG + '-2-後街往北看'); res.northLook = await state();
    // 衛兵近中遠（先關感知，免得被追殺打斷；只看外觀）
    const gs = await guardsIn(66, 77.5); res.guards = gs;
    const G = gs[0];
    if (G) {
      await ev('(()=>{const T=TroyDebug.game.T;window.__rb=[T.R_BASE,T.R_GAIN];T.R_BASE=0;T.R_GAIN=0})()');
      for (const [d, nm] of [[3, '近'], [8, '中'], [14, '遠']]) {
        const g2 = (await guardsIn(66, 77.5))[0] || G;
        await place(Math.max(66.6, Math.min(76, g2.x)), Math.min(29.5, g2.z + d), g2.x, g2.z, d < 5 ? -0.18 : -0.06); await sleep(700);
        await shot(TAG + '-3-衛兵' + nm + d + 'm');
      }
      // 雙手：暗處 → 站進火把光圈（感知範圍）變陶土色
      await ev('(()=>{const T=TroyDebug.game.T;T.R_BASE=window.__rb[0];T.R_GAIN=window.__rb[1]})()');
      await place(67.2, 27.5, 67.2, 20, -0.35); await sleep(900); res.dark = await state(); await shot(TAG + '-4-暗處雙手');
      const g3 = (await guardsIn(66, 77.5))[0] || G;
      const r = await ev(`(TroyDebug.hw.sigBy[${JSON.stringify(g3.id)}]||{}).r||0`); res.litR = r;
      await place(Math.max(66.8, g3.x - Math.min(2.5, Math.max(.8, r * .4))), g3.z, g3.x, g3.z, -0.3); await sleep(700); res.litState = await state(); await shot(TAG + '-5-火光圈裡雙手'); res.litAfter = await state();
    }
  } else {
    // 窄巷：看火盆與分階的火光圈、民房與牆
    const fires = await ev('TroyDebug.scene ? 0 : 0');
    await place(54, 22.5, 57, 17.25, -0.25); await sleep(900); await shot(TAG + '-2-窄巷火把與牆'); res.alley = await state();
    await place(52, 21, 62, 21, -0.12); await sleep(900); await shot(TAG + '-3-窄巷往東'); res.alleyEast = await state();
  }
} else if (MODE === 'rec') {
  const FR = path.join(OUT, 'frames-' + TAG); fs.rmSync(FR, { recursive: true, force: true }); fs.mkdirSync(FR, { recursive: true });
  const frames = []; let t0 = null;
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.method !== 'Page.screencastFrame') return;
    const ts = m.params.metadata.timestamp; if (t0 == null) t0 = ts; const n = frames.length; fs.writeFileSync(path.join(FR, String(n).padStart(5, '0') + '.jpg'), Buffer.from(m.params.data, 'base64')); frames.push(ts - t0);
    send('Page.screencastFrameAck', { sessionId: m.params.sessionId }); });
  const hold = async (code, k, vk, ms) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: k, windowsVirtualKeyCode: vk }); await sleep(ms); await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: k, windowsVirtualKeyCode: vk }); };
  const turn = async (to, ms) => { const from = await ev('TroyDebug.V.yaw'); const n = Math.max(1, Math.round(ms / 33)); for (let i = 1; i <= n; i++) { await ev(`TroyDebug.V.yaw=${from + (to - from) * i / n}`); await sleep(33); } };
  await ev('(()=>{const T=TroyDebug.game.T;window.__rb=[T.R_BASE,T.R_GAIN];return 1})()');
  if (zone === 6) await place(67.2, 26, 67.2, 10, -0.08); else await place(51.5, 24.5, 60, 22, -0.12);
  await sleep(600);
  await send('Page.startScreencast', { format: 'jpeg', quality: 80, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 });
  if (zone === 6) {
    await hold('KeyW', 'w', 87, 5200);                       // 往北走：暗處的牆和路靠描邊
    await turn((await ev('TroyDebug.V.yaw')) - 1.1, 1500);    // 轉頭看巡邏的衛兵（米白、圓盾、暗紅披風）
    await sleep(1500);
    const g = (await guardsIn(66, 77.5))[0];
    if (g) { await place(Math.max(66.8, g.x - 2), g.z, g.x, g.z, -0.3); await sleep(2600); }   // 站進火光圈：雙手變陶土色
    await place(67.2, 27.5, 67.2, 20, -0.3); await sleep(2200);   // 回到暗處：雙手變回黑色細線
  } else {
    await hold('KeyW', 'w', 87, 3500); await turn((await ev('TroyDebug.V.yaw')) + .9, 1500); await sleep(2500);
  }
  await send('Page.stopScreencast'); await sleep(300);
  res.frames = frames.length; res.seconds = frames.length ? +frames[frames.length - 1].toFixed(2) : 0;
  fs.writeFileSync(path.join(FR, 'list.txt'), frames.map((t, i) => `file '${String(i).padStart(5, '0')}.jpg'\nduration ${((frames[i + 1] ?? t + 1 / 30) - t).toFixed(4)}`).join('\n') + '\n');
} else if (MODE === 'bk' || MODE === 'bkrec') {
  // 節拍鍵試驗場：在頁面裡算好下一個拍點，到點時直接送 keydown／keyup（比 CDP 來回準）
  const kd = (code, down) => `window.dispatchEvent(new KeyboardEvent('${down ? 'keydown' : 'keyup'}',{code:'${code}',key:'${code === 'Space' ? ' ' : code.slice(-1).toLowerCase()}',bubbles:true}))`;
  const tapAt = (off, hold) => ev(`new Promise(r=>{const g=TroyDebug.game,R=window.RissetRules,a=TroyDebug.actx;const lat=a.outputLatency||a.baseLatency||0;
    const nb=R.beatGrid(a.currentTime-lat+0.05,g,g.T.HOP_DIV||1).next;const tgt=nb+${off};
    const f=()=>{if(a.currentTime-lat>=tgt){${kd('Space', true)};setTimeout(()=>{${kd('Space', false)};setTimeout(()=>r({nb,tgt,log:TroyDebug.bk.log.slice(-1)[0]||null,hop:g.hop,sp:TroyDebug.bk.sp.last}),250)},${'${hold}'}*1000)}else requestAnimationFrame(f)};f()})`.replace('${hold}', String(hold)));
  await ev('TroyDebug.V.pitch=-0.15'); await sleep(800);
  res.start = { panel: await ev("document.getElementById('labPanel').innerText"), ctl: await ev("!document.getElementById('bkCtl').hidden"), T: await ev('(()=>{const T=TroyDebug.game.T;return {HOP_MODE:T.HOP_MODE,HOP_DIV:T.HOP_DIV,RUN_BIND_MODE:T.RUN_BIND_MODE,MOVES:T.MOVES_MODE,TAP_MAX:T.TAP_MAX}})()') };
  if (MODE === 'bk') await shot(TAG + '-1-起點');
  let FR = null, frames = [], t0 = null;
  if (MODE === 'bkrec') {
    FR = path.join(OUT, 'frames-' + TAG); fs.rmSync(FR, { recursive: true, force: true }); fs.mkdirSync(FR, { recursive: true });
    ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.method !== 'Page.screencastFrame') return; const ts = m.params.metadata.timestamp; if (t0 == null) t0 = ts;
      fs.writeFileSync(path.join(FR, String(frames.length).padStart(5, '0') + '.jpg'), Buffer.from(m.params.data, 'base64')); frames.push(ts - t0); send('Page.screencastFrameAck', { sessionId: m.params.sessionId }); });
    await send('Page.startScreencast', { format: 'jpeg', quality: 80, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 });
  }
  await ev(kd('KeyW', true));                       // 按住 W（往東）
  res.hops = [];
  for (let i = 0; i < 3; i++) { res.hops.push(await tapAt(0, .06)); if (MODE === 'bk' && i === 0) { await sleep(40); } }
  if (MODE === 'bk') { await tapAt(0, .06); await sleep(30); await shot(TAG + '-2-踩準小衝'); }
  res.miss = await tapAt(1.1, .06);                 // 拍點後 1.1 秒（兩拍中間）點一下：踩歪
  if (MODE === 'bk') await shot(TAG + '-3-踩歪');
  res.hold = await tapAt(1.1, .45);                 // 窗外按住 0.45 秒：屏息，不算踩歪
  await ev(kd('KeyW', false));
  res.breathAfterHold = await ev('TroyDebug.bk.sp.last');
  // 1／2／3 鍵
  await ev(kd('Digit3', true) + ';' + kd('Digit3', false)); await ev(kd('Digit2', true) + ';' + kd('Digit2', false)); await sleep(300);
  res.after123 = await ev('(()=>{const T=TroyDebug.game.T;return {HOP_DIV:T.HOP_DIV,RUN_BIND_MODE:T.RUN_BIND_MODE}})()');
  res.panel = await ev("document.getElementById('labPanel').innerText");
  if (MODE === 'bk') await shot(TAG + '-4-面板');
  if (MODE === 'bkrec') {
    await ev(kd('KeyW', true)); for (let i = 0; i < 3; i++) await tapAt(0, .06); await ev(kd('KeyW', false)); await sleep(500);
    await send('Page.stopScreencast'); await sleep(300);
    res.frames = frames.length;
    fs.writeFileSync(path.join(FR, 'list.txt'), frames.map((t, i) => `file '${String(i).padStart(5, '0')}.jpg'\nduration ${((frames[i + 1] ?? t + 1 / 30) - t).toFixed(4)}`).join('\n') + '\n');
  }
} else if (MODE === 'camshot') {
  // 12/3 開場鏡頭動畫接第 1 段：QS 帶 intro=cam&story=1；按 Enter 翻過序，進動畫後在 30%、70% 各截一張，演完那一刻與 3 秒後各截一張
  const t0 = Date.now(); let on = false;
  while (Date.now() - t0 < 60000) { on = await ev('!!(TroyDebug.cam&&TroyDebug.cam.active)'); if (on) break;
    await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Enter', key: 'Enter', windowsVirtualKeyCode: 13 }); await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Enter', key: 'Enter', windowsVirtualKeyCode: 13 }); await sleep(1500); }
  res.camOn = on;
  if (on) {
    await sleep(26000 * .3); await shot(TAG + '-1-動畫30'); res.mid = await state(); res.midDbg = await ev("(()=>{let v=0,n=0,I=0;TroyDebug.scene.traverse(o=>{if(o.isPointLight){n++;if(o.visible){v++;I+=o.intensity}}});const A=TroyDebug.a3;return {lights:n,vis:v,sumI:+I.toFixed(1),amb:TroyDebug.a3u.a3Amb.value,camAmb:A.camAmb,lightsIn:A.lightsIn,inRegion:A.inRegion,camLight:TroyDebug.cam.light&&TroyDebug.cam.light.intensity}})()");
    await sleep(26000 * .4); await shot(TAG + '-2-動畫70');
    for (let i = 0; i < 200 && await ev('!!(TroyDebug.cam&&TroyDebug.cam.active)'); i++) await sleep(100);
    await sleep(250); await shot(TAG + '-3-演完接腹中'); res.after = await state(); res.amb = await ev('TroyDebug.a3u.a3Amb.value');
    await sleep(3000); await shot(TAG + '-4-腹中3秒後'); res.zone = await ev('TroyDebug.game.zone');
    res.body = await ev('document.body.className');
  }
} else if (MODE === 'flick2') {
  // 12/3 地板閃爍驗收：站著不動截兩張（相隔 0.1 秒），再按住 W 走路截兩張（相隔 0.1 秒）；比對在外面用 Python 做
  await ev('TroyDebug.V.pitch=-0.32'); await sleep(+(process.env.WAIT || 2500));
  await shot(TAG + '-站1'); await sleep(100); await shot(TAG + '-站2');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyW', key: 'w', windowsVirtualKeyCode: 87 });
  await sleep(1200); await shot(TAG + '-走1'); await sleep(100); await shot(TAG + '-走2');
  await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyW', key: 'w', windowsVirtualKeyCode: 87 });
  res.state = await state();
} else if (MODE === 'probe') {
  // 12/4 除錯：每 0.5 秒讀一次 EXPR（共 N 次）
  res.probe = []; for (let i = 0; i < +(process.env.N || 8); i++) { res.probe.push(await ev(process.env.EXPR)); await sleep(500); }
} else if (MODE === 'zshot') {
  // 整關套用：照 QS 開局，站在該區起點、略往下看，截一張；再轉身 180° 截一張
  await ev('TroyDebug.V.pitch=-0.1'); await sleep(1800);
  res.state = await state(); res.zone = await ev('TroyDebug.game.zone');
  await shot(TAG + '-a');
  await ev('TroyDebug.V.yaw+=Math.PI'); await sleep(900); await shot(TAG + '-b');
} else if (MODE === 'dbgpts') {
  await sleep(1500); await shot('d0');
  await ev(`[...document.querySelectorAll('canvas')].forEach(c=>{if(c.id!=='cv')c.style.visibility='hidden'})`); await sleep(300); await shot('d1');
  await ev(`(()=>{TroyDebug.scene.traverse(o=>{if(o.isMesh&&o.material&&o.material.blending===2)o.visible=false});return 1})()`); await sleep(300); await shot('d2');
  res.add = await ev(`(()=>{const M={};TroyDebug.scene.traverse(o=>{if(o.isMesh&&o.material&&o.material.blending===2){const k=o.geometry.type+'|'+(o.isInstancedMesh?'inst'+o.count:'')+'|'+o.material.color.getHexString()+'|'+(o.parent===TroyDebug.scene?'scene':o.parent.type);M[k]=(M[k]||0)+1}});return M})()`);
  res.pts = await ev(`(()=>{const L=[];TroyDebug.scene.traverse(o=>{if(o.isPoints)L.push({p:o.parent===TroyDebug.scene?'scene':(o.parent&&o.parent.type),v:o.visible,op:o.material.opacity,n:o.geometry.attributes.position.count,sz:o.material.size})});return {L,skyIn:TroyDebug.a3.skyIn,canv:[...document.querySelectorAll('canvas')].map(c=>c.id||c.className||'?')}})()`);
} else if (MODE === 'dbgdots') {
  await ev('TroyDebug.V.pitch=0.25'); await sleep(1500);
  const keys = await ev(`(()=>{const S=new Set();TroyDebug.scene.traverse(o=>{if((o.isMesh||o.isPoints||o.isSprite)&&o.material&&o.material.blending===2)S.add((o.isPoints?'P':'M')+o.material.color.getHexString())});return [...S]})()`);
  res.keys = {};
  await shot('k-none');
  for (const k of keys) {
    await ev(`(()=>{window.__h=[];TroyDebug.scene.traverse(o=>{if((o.isMesh||o.isPoints||o.isSprite)&&o.material&&o.material.blending===2&&((o.isPoints?'P':'M')+o.material.color.getHexString())===${JSON.stringify(k)}){window.__h.push([o,o.visible]);o.visible=false}});return 1})()`);
    await sleep(250); await shot('k-' + k);
    await ev(`window.__h.forEach(([o,v])=>o.visible=v)`);
  }
  res.keys = keys;
} else if (MODE === 'dbgguard') {
  // 衛兵近看：哪個覆蓋層和本體錯開（rim＝可暗殺冷光、glow／halo＝頭上狀態光、fan＝背後扇形）
  await ev('(()=>{const T=TroyDebug.game.T;T.R_BASE=0;T.R_GAIN=0})()');
  const G = (await guardsIn(66, 77.5))[0];
  await ev(`(()=>{const g=TroyDebug.game;const q=g.guards.find(x=>x.id===${JSON.stringify(G.id)});q.route=[{x:q.x,z:q.z}];q.state='patrol';return 1})()`);
  await sleep(500);
  const G2 = (await guardsIn(66, 77.5)).find(x => x.id === G.id);
    await place(G2.x + Math.sin(G2.yaw) * 2.6 * (+(process.env.SIDE||1)), G2.z + Math.cos(G2.yaw) * 2.6 * (+(process.env.SIDE||1)), G2.x, G2.z, -0.12); await sleep(600);
  const set = async (code) => { await ev(`(()=>{const F=TroyDebug.sg().get(${JSON.stringify(G.id)});${code};return 1})()`); await sleep(350); };
  await set("Object.defineProperty(F.rim.material,'opacity',{get(){return .6},set(v){}});Object.defineProperty(F.rim,'visible',{get(){return true},set(v){}})"); await shot(TAG + '-1-rim亮');
  res.rimPos = await ev(`(()=>{const F=TroyDebug.sg().get(${JSON.stringify(G.id)});const v=new THREE.Vector3();F.rim.getWorldPosition(v);const b=new THREE.Vector3();F.up.children[1].getWorldPosition(b);return {rim:[v.x,v.y,v.z].map(x=>+x.toFixed(2)),body:[b.x,b.y,b.z].map(x=>+x.toFixed(2)),g:[F.g.position.x,F.g.position.z]}})()`);
} else if (MODE === 'hint') {
  // 提示精簡前後對比：照 QS 開局，按 KEY（可省），等 WAIT 毫秒截圖；前＝EXTRA=&hints=full
  await sleep(1200);
  if (process.env.KEY) { const k = process.env.KEY; await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Key' + k, key: k.toLowerCase(), windowsVirtualKeyCode: k.charCodeAt(0) }); await sleep(60); await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Key' + k, key: k.toLowerCase(), windowsVirtualKeyCode: k.charCodeAt(0) }); }
  await sleep(+(process.env.WAIT || 3000)); await shot(TAG);
  res.hint = await ev("(document.getElementById('hint')||{}).innerText||''"); res.msgs = await ev("(document.getElementById('msgs')||{}).innerText||''");
} else if (MODE === 'fps') {
  await ev('TroyDebug.V.pitch=-0.1'); await sleep(1500);
  res.fps = await ev('new Promise(r=>{let n=0;const t0=performance.now();const f=()=>{n++;if(performance.now()-t0<6000)requestAnimationFrame(f);else r(+(n*1000/(performance.now()-t0)).toFixed(1))};requestAnimationFrame(f)})');
  try { res.state = await state(); } catch (e) {}
} else if (MODE === 'flicker') {
  // 第 5 區（窄巷）火把旁站著不動，看地上分階的火光圈；把衛兵感知關掉（只看畫面，不讓追殺打斷）
  await ev('(()=>{const T=TroyDebug.game.T;T.R_BASE=0;T.R_GAIN=0})()');
  const fx = +(process.env.FX || 56.5), fz = +(process.env.FZ || 17.25);
  await place(fx - 1.2, fz + 4.2, fx, fz, -0.55); await sleep(1500);
  if (process.env.HIDEPTS) res.hidPts = await ev('(()=>{let n=0;TroyDebug.scene.traverse(o=>{if(o.isPoints){o.visible=false;n++}});return n})()');   // 拿掉飄的灰塵（加法混色的點），只量火光
  if (process.env.NODISC) res.noDisc = await ev('(()=>{let n=0;TroyDebug.scene.traverse(o=>{if(o.isMesh&&o.geometry&&o.geometry.type==="CircleGeometry"&&o.material&&o.material.blending===2){o.layers.set(1);n++}});return n})()');   // 只量分階：把機制暗示（火把光圈、背後扇形）關掉
  if (process.env.NOGUARD) res.noGuard = await ev('(()=>{const g=TroyDebug.game;g.guards.forEach(q=>{q.x=-100;q.z=-100});return g.guards.length})()');
  await shot(TAG + '-火光取樣位置');
  if (process.env.DBG2) res.dbg = await ev(`new Promise(r=>{const L=[];const t0=performance.now();let last='';const f=()=>{const g=TroyDebug.game;const st=TroyDebug.a3.pool.map(q=>q.src?(q.src.uuid.slice(0,3)+(q.out?'o':'')+q.l.intensity.toFixed(1)):'-').join(' ')+' |'+g.guards.filter(q=>q.x>60).map(q=>q.id+':'+q.state+':'+q.x.toFixed(1)).join(',')+' b'+(+!!g.cycle.blind)+' f'+(+(g.fire||0)).toFixed(2);if(st!==last){L.push(Math.round(performance.now()-t0)+' '+st);last=st}if(performance.now()-t0<6000)requestAnimationFrame(f);else r(L)};f()})`);
  if (process.env.DBG) res.dbg = await ev(`new Promise(r=>{const L=[];const t0=performance.now();const f=()=>{L.push(TroyDebug.a3.pool.map(q=>q.src?(q.src.uuid.slice(0,4)+':'+q.l.intensity.toFixed(2)+':'+q.w.toFixed(2)):'-').join(' '));if(performance.now()-t0<1500)requestAnimationFrame(f);else r(L.filter((x,i)=>i%6==0))};f()})`);
  res.samples = await ev(`new Promise(r=>{
    const sc=TroyDebug.scene, W=1280, H=720, pts=[]; for(let i=0;i<8;i++)for(let j=0;j<8;j++)pts.push([Math.round(W*(.15+.7*i/7)),Math.round(H*(.08+.4*j/7))]);   // gl 的 y 從下往上：下半畫面＝地面
    const L=pts.map(()=>[]), T=[]; const px=new Uint8Array(4); const t0=performance.now();
    sc.onAfterRender=(ren)=>{const gl=ren.getContext();const t=performance.now()-t0;T.push(t);pts.forEach((p,k)=>{gl.readPixels(p[0],p[1],1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);L[k].push(Math.max(px[0],px[1],px[2]))});
      if(t>10000){sc.onAfterRender=()=>{};r({T,L})}};
  })`);
  const { T, L } = res.samples; delete res.samples;
  let maxPerSec = 0, maxStep = 0, maxRange = 0, changes = 0; const perPix = [];
  L.forEach(arr => {
    const ch = [];
    for (let i = 1; i < arr.length; i++) { const d = Math.abs(arr[i] - arr[i - 1]); maxStep = Math.max(maxStep, d); if (d > 12) ch.push(T[i]); }   // 一階的差距約 40 以上；12（約 5%）以上才算換階
    changes += ch.length;
    let best = 0; for (let i = 0; i < ch.length; i++) { let k = i; while (k < ch.length && ch[k] - ch[i] < 1000) k++; best = Math.max(best, k - i); }
    maxPerSec = Math.max(maxPerSec, best);
    const lo = Math.min(...arr), hi = Math.max(...arr); maxRange = Math.max(maxRange, hi - lo);
    perPix.push({ lo, hi, n: ch.length });
  });
  if (process.env.DUMP) { const k = perPix.reduce((b, p, i) => p.n > perPix[b].n ? i : b, 0); res.dump = L[k].map((v, i) => Math.round(T[i]) + ':' + v).filter((x, i, A) => i === 0 || L[k][i] !== L[k][i - 1]); res.dumpPix = k; }
  res.flicker = { frames: T.length, seconds: +(T[T.length - 1] / 1000).toFixed(1), pixels: L.length, pixChanges: changes, maxChangesPerSec: maxPerSec, maxFrameStep: maxStep, maxRange255: maxRange, lit: perPix.filter(p => p.hi > 30).length };
}
res.errs = errs;
fs.writeFileSync(path.join(OUT, 'result-' + TAG + '.json'), JSON.stringify(res, null, 1));
console.log(JSON.stringify(res).slice(0, 2500));
ws.close(); chrome.kill(); srv.close();
process.exit(0);
