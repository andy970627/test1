const { chromium } = require('playwright');
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  for (const s of ['susp-right', 'hunt-back', 'hunt-left']) for (const v of ['now', 'a', 'b', 'c']) {
    await p.goto(`file:///tmp/edge/proto/index.html?scene=${s}&v=${v}`); await p.waitForTimeout(250);
    await p.screenshot({ path: `out/full-${s}-${v}.jpg`, type: 'jpeg', quality: 92 }); }
  await p.setViewportSize({ width: 1880, height: 1000 }); await p.goto('file:///tmp/edge/proto/index.html'); await p.waitForTimeout(600);
  await p.locator('#grid').screenshot({ path: 'out/grid.jpg', type: 'jpeg', quality: 90 });
  await b.close(); })();
