// 六種組合 × 四個鏡頭；第 6 區連拍取最暗一張（避開最響一擊的閃光）
const { chromium } = require('playwright');
const fs = require('fs');
const root = '/tmp/art/proto/troy-prologue/index.html';
const out = '/tmp/art/page'; fs.mkdirSync(out, { recursive: true });
const SC = [['s1', 3, 270], ['s2', 2, 270], ['s3', 5, 0], ['s4', 6, 0], ['s5', 3, 0]];
const only = process.argv[2];
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const look of ['now', 'a', 'b']) for (const night of [0, 1]) {
    const tag = look + (night ? 'n' : ''); if (only && only !== tag) continue;
    for (const z of [3, 2, 5, 6]) {
      const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
      p.on('console', m => { if (m.type() === 'error') console.log('CON', tag, m.text().slice(0, 300)); });
      p.on('pageerror', e => console.log('ERR', tag, z, e.message));
      await p.goto('file://' + root + '?map=final&art=3&mute=1&nolock=1&clean=1&a3res=full&startZone=' + z + '&look=' + look + '&night=' + night);
      await p.waitForTimeout(3000);
      await p.getByText('點一下開始').click({ timeout: 5000 });
      await p.waitForTimeout(6000);
      await p.evaluate(() => { const g = TroyDebug.game; g.step = () => {}; g.player.yaw0 = g.player.yaw; });
      for (const [name, zz, dy] of SC) {
        if (zz !== z) continue;
        await p.evaluate(([dy]) => { const V = TroyDebug.V, P = TroyDebug.game.player; const y = P.yaw0 + dy * Math.PI / 180; clearInterval(window.__iv); window.__iv = setInterval(() => { V.yaw = y; P.yaw = y; V.pitch = -0.12; }, 16); }, [dy]);
        await p.waitForTimeout(1200);
        if (z === 6) {
          let best = null;
          for (let k = 0; k < 10; k++) { const buf = await p.screenshot({ type: 'jpeg', quality: 86 }); if (!best || buf.length < best.length) best = buf; await p.waitForTimeout(350); }
          fs.writeFileSync(`${out}/${name}-${tag}.jpg`, best);
        } else await p.screenshot({ path: `${out}/${name}-${tag}.jpg`, quality: 86, type: 'jpeg' });
      }
      await p.close();
    }
    console.log('done', tag);
  }
  await b.close();
})();
