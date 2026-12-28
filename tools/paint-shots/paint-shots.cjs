// 畫面質感試做的同畫面對照（12/27）：把鏡頭擺到指定位置、停住規則與時間，只換 TroyPaint 的開關截圖。
// 用法：NODE_PATH=$(npm root -g) node tools/paint-shots/paint-shots.cjs <區> <x> <z> <水平角度> <俯仰> <輸出前綴> [ref]
//   水平角度：0＝北、90＝西、-90＝東、180＝南。輸出：now（現況）、noise、ao、spark、all；加 ref 會另開一頁不帶 ?paint=，確認和 now 一樣。
//   環境變數 W、H 改解析度（預設 1920×1080）；MS=1 印每張的算圖毫秒數（軟體算圖，只能比相對輕重）。
const { chromium } = require('playwright'), path = require('path'), fs = require('fs');
const [zone, x, z, yaw, pitch, out, ref] = process.argv.slice(2), W = +process.env.W || 1920, H = +process.env.H || 1080;
const base = 'file://' + path.resolve(__dirname, '../../prototypes/troy-prologue/index.html') + '?map=final&art=3&gate=hits&mute=1&nolock=1&clean=1&hear=0&a3res=full&startZone=' + zone;
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const open = async (q) => {
    const p = await b.newPage({ viewport: { width: W, height: H } });
    p.on('pageerror', (e) => console.log('ERR', e.message)); p.on('console', (m) => { if (m.type() === 'error' || /THREE|feat/.test(m.text())) console.log('LOG', m.text().slice(0, 600)); });
    await p.addInitScript(() => { let s = 7; Math.random = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; });
    await p.goto(base + q); await p.waitForFunction(() => window.TroyDebug && !document.getElementById('btnStart').disabled, null, { timeout: 60000 });
    await p.evaluate(() => document.getElementById('btnStart').click()); await p.waitForFunction(() => TroyDebug.game && TroyDebug.game.player, null, { timeout: 60000 }); await p.waitForTimeout(2500);
    await p.evaluate(([x, z, yaw, pitch]) => {
      const g = TroyDebug.game, P = g.player, V = TroyDebug.V; g.step = () => {}; P.x = x; P.z = z;
      const hold = () => { P.yaw = V.yaw = yaw; V.pitch = pitch; }; hold(); V.snap = true; window.__hold = hold;
      const raf = window.requestAnimationFrame.bind(window); let cb = null; window.requestAnimationFrame = (f) => { cb = f; return 0; };
      window.__step = (t) => new Promise((ok) => raf(() => { const f = cb; hold(); f(t); ok(); }));
    }, [+x, +z, yaw * Math.PI / 180, +pitch]);
    await p.waitForTimeout(800);
    await p.evaluate(async () => { window.__t = performance.now(); for (let i = 0; i < 90; i++) await __step(__t += 33); });   // 光、火、火星都走到穩定
    return p;
  };
  const shot = (p, name) => p.screenshot({ path: `${out}-${name}.png` });
  if (ref) { const p = await open(''); await p.evaluate(() => __step(__t)); await shot(p, 'ref'); await p.close(); }
  const p = await open('&paint=1');
  await p.addStyleTag({ content: '.feat-paint .pt-chip{display:none}' });
  for (const [n, on] of [['now', ''], ['noise', 'noise'], ['ao', 'ao'], ['spark', 'spark'], ['all', 'noise,ao,spark']]) {
    const ms = await p.evaluate(async (on) => {
      for (const k of ['noise', 'ao', 'spark']) TroyPaint.set(k, on.split(',').includes(k)); await __step(__t); await __step(__t);
      const R = TroyDebug.renderer, gl = R && R.getContext(), px = new Uint8Array(4), T = []; for (let i = 0; i < 9; i++) { const a = performance.now(); await __step(__t); if (gl) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); T.push(performance.now() - a); } return T.sort((a, b) => a - b)[4];
    }, on);
    if (process.env.MS) console.log(n, ms.toFixed(1), 'ms');
    await shot(p, n);
  }
  await b.close();
})();
