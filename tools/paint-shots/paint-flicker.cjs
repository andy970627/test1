// 走動時質感試做會不會閃（12/27）：鏡頭在第 3 區等速走 60 格，量每個像素「連續兩格亮暗方向相反、幅度都超過 40」的比例，關和開各一次。
const { chromium } = require('playwright'), path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 960, height: 540 } }); p.on('pageerror', (e) => console.log('ERR', e.message));
  await p.goto('file://' + path.resolve(__dirname, '../../prototypes/troy-prologue/index.html') + '?map=final&art=3&mute=1&nolock=1&clean=1&hear=0&a3res=full&startZone=3&paint=1');
  await p.waitForFunction(() => window.TroyDebug && !document.getElementById('btnStart').disabled); await p.evaluate(() => document.getElementById('btnStart').click());
  await p.waitForFunction(() => TroyDebug.game && TroyDebug.game.player); await p.waitForTimeout(2500);
  const r = await p.evaluate(async () => {
    const g = TroyDebug.game, P = g.player, V = TroyDebug.V, gl = TroyDebug.renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight; g.step = () => {};
    const raf = window.requestAnimationFrame.bind(window); let cb; window.requestAnimationFrame = (f) => { cb = f; return 0; }; const step = (t) => new Promise((ok) => raf(() => { const f = cb; f(t); ok(); }));
    await new Promise((ok) => setTimeout(ok, 500)); let t = performance.now(); const out = {};
    const pose = (i) => { P.x = 19.5; P.z = 9 + i * .045; P.yaw = V.yaw = -1.2 + i * .004; V.pitch = -.12; };
    pose(0); for (let i = 0; i < 60; i++) await step(t += 33);
    for (const on of [false, true]) {
      for (const k of ['noise', 'ao', 'spark']) TroyPaint.set(k, on); pose(0); for (let i = 0; i < 20; i++) await step(t += 33);
      let a = null, d0 = null, flips = 0, n = 0; const px = new Uint8Array(w * h * 4);
      for (let i = 0; i < 60; i++) {
        pose(i); await step(t += 33); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
        const L = new Float32Array(w * h); for (let k = 0; k < L.length; k++) L[k] = .3 * px[k * 4] + .59 * px[k * 4 + 1] + .11 * px[k * 4 + 2];
        if (a) { const d = new Float32Array(L.length); for (let k = 0; k < L.length; k++) { d[k] = L[k] - a[k]; if (d0) { n++; if (Math.abs(d[k]) > 40 && Math.abs(d0[k]) > 40 && d[k] * d0[k] < 0) flips++; } } d0 = d; } a = L;
      }
      out[on ? '開' : '關'] = (flips / n * 100).toFixed(3) + '%';
    }
    return out;
  });
  console.log(JSON.stringify(r)); await b.close();
})();
