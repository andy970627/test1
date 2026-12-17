// 開場六定格的 1080p 截圖（12/15 畫面串）：固定時間步＝把 performance.now 凍在每格的 95% 時刻再算圖，不靠牆上時間。
// 用法：node tools/stills-shots/shoot.cjs prototypes/troy-prologue（要先合 PR 54 的 feat-stills）；輸出 /tmp/stills/still1～6.png。
// 構圖：1.25 倍算圖後裁掉上下黑帶的中間 80%，對齊 12/15 大廳原型的定格。
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio', '--use-angle=swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1.25 });
  p.on('pageerror', e => console.log('ERR', String(e)));
  await p.addInitScript(() => {
    const real = performance.now.bind(performance); let fz = null;
    performance.now = () => (fz == null ? real() : fz); window.__freeze = v => { fz = v; };
  });
  const url = 'file://' + path.resolve(process.argv[2]) + '/index.html?map=final&art=3&intro=cam&stills=1&mute=1&nolock=1&clean=1&aid=off';
  await p.goto(url);
  await p.waitForFunction(() => window.TroyDebug, null, { timeout: 60000 });
  await p.addStyleTag({ content: '.feat-stills,.hud,#camSkip,#recDot,#lockHint{visibility:hidden!important}' });
  await p.click('#btnStart'); await p.waitForSelector('#storySkip', {state:'visible'}); await p.evaluate(()=>document.getElementById('storySkip').click());
  await p.waitForFunction(() => window.TroyStills && window.TroyStills.on, null, { timeout: 60000 });
  const SH = [3, 3, 3, 3.5, 3.5, 4]; let start = 0;
  // 每格取推進到 60% 的那一刻
  const t0 = await p.evaluate(() => TroyDebug.cam.t0);
  for (let i = 0; i < 6; i++) {
    const target = (start + SH[i] * 0.95) * 1000;
    await p.evaluate(([t0, target]) => window.__freeze(t0 + target), [t0, target]);
    await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
    const st = await p.evaluate(() => window.TroyStills.i);
    await p.screenshot({ path: `/tmp/stills/still${i + 1}.png`, clip: { x: 192, y: 98, width: 1536, height: 864 } });
    console.log('shot', i + 1, 'stills.i=', st);
    start += SH[i];
  }
  await b.close();
})();
