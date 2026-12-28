// 質感試做的走動對照影片（12/27）：第 3 區固定路線走 12 秒，現況與三項全開各錄一次，逐格算圖不掉格。衛兵停住（只看畫面），無聲。
// 用法：NODE_PATH=$(npm root -g) node tools/paint-shots/paint-walk.cjs <now|all> <輸出.mp4>
const { chromium } = require('playwright'), path = require('path'), { spawn } = require('child_process');
const [ver, out] = process.argv.slice(2), FPS = 24, SEC = 12;
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.on('pageerror', (e) => console.log('ERR', e.message));
  await p.addInitScript(() => { let s = 7; Math.random = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; });
  await p.goto('file://' + path.resolve(__dirname, '../../prototypes/troy-prologue/index.html') + '?map=final&art=3&gate=hits&mute=1&nolock=1&clean=1&hear=0&a3res=full&startZone=3&paint=on');
  await p.waitForFunction(() => window.TroyDebug && !document.getElementById('btnStart').disabled); await p.evaluate(() => document.getElementById('btnStart').click());
  await p.waitForFunction(() => TroyDebug.game && TroyDebug.game.player); await p.waitForTimeout(2500);
  await p.evaluate(async (all) => {
    const g = TroyDebug.game, P = g.player, V = TroyDebug.V; g.step = () => {}; for (const k of ['noise', 'ao', 'spark']) TroyPaint.set(k, all);
    const raf = window.requestAnimationFrame.bind(window); let cb; window.requestAnimationFrame = (f) => { cb = f; return 0; };
    const K = [[0, 19.2, 7, -100, -.06], [3, 19.8, 11, -95, -.06], [6, 20.2, 16, -60, -.03], [9, 21, 21.5, -35, 0], [12, 24, 23.5, -20, .02]], ease = (x) => x * x * (3 - 2 * x);
    const cv = TroyDebug.renderer.domElement; let t = 0;
    const pose = (s) => { let i = 0; while (i < K.length - 2 && s > K[i + 1][0]) i++; const a = K[i], c = K[i + 1], k = (s - a[0]) / (c[0] - a[0]), m = (n) => a[n] + (c[n] - a[n]) * k; P.x = m(1); P.z = m(2); P.yaw = V.yaw = m(3) * Math.PI / 180; V.pitch = m(4); };
    const step = (s) => new Promise((ok) => raf(() => { const f = cb; pose(s); f(t += 1000 / 24); ok(); }));
    await new Promise((ok) => setTimeout(ok, 400)); t = performance.now(); V.snap = true; for (let i = 0; i < 72; i++) await step(0);
    window.__frame = (s) => new Promise((ok) => raf(() => { const f = cb; pose(s); f(t += 1000 / 24); ok(cv.toDataURL('image/jpeg', .92).slice(23)); }));
  }, ver === 'all');
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', FPS, '-i', '-', '-c:v', 'libx264', '-crf', '21', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let i = 0; i < FPS * SEC; i++) ff.stdin.write(Buffer.from(await p.evaluate((s) => __frame(s), i / FPS), 'base64'));
  ff.stdin.end(); await new Promise((ok) => ff.on('close', ok)); await b.close();
})();
