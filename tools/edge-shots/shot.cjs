const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  const out = process.argv[2];
  const cases = [ ['susp-right', 'suspicious', 1.0], ['hunt-back', 'hunted', 3.0], ['hunt-left', 'hunted', -1.4] ];
  for (const ad of ['arc', 'edge']) {
    const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
    p.on('pageerror', e => console.log('ERR', String(e).slice(0, 200)));
    await p.goto('file:///home/claude/test1/prototypes/troy-prologue/index.html?map=final&art=3&mute=1&nolock=1&startZone=3&clean=1&go=1' + (ad === 'arc' ? '&alertdir=arc' : ''));
    await p.waitForFunction(() => window.TroyDebug, null, { timeout: 60000 });
    await p.mouse.move(960, 540); await p.waitForTimeout(1500); await p.mouse.click(960, 540);
    await p.waitForFunction(() => { const g = TroyDebug.game; return g && g.phase === 'play' && g.player && !g.player.inBelly; }, null, { timeout: 60000 });
    await p.waitForTimeout(2500);
    await p.evaluate(() => { const g = TroyDebug.game, P = g.player;
      const q = g.guards.filter(q => q.active !== false && q.state !== 'down').sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z))[0];
      window.__pin = { q, qx: q.x, qz: q.z, px: P.x, pz: P.z, state: null };
      window.__fi = setInterval(() => { const n = window.__pin; q.x = n.qx; q.z = n.qz; P.x = n.px; P.z = n.pz;
        for (const o of g.guards) if (o !== q && o.state !== 'down') { o.state = 'patrol'; o.susp = 0; }
        if (n.state) { q.state = n.state; q.susp = 0.8; g.hunted = n.state === 'hunted'; } }, 4); });
    for (const [name, state, target] of cases) {
      const r = await p.evaluate(([state, target]) => { const n = window.__pin, V = TroyDebug.V; n.state = state;
        const dx = n.qx - n.px, dz = n.qz - n.pz; V.yaw = Math.atan2(-dx, -dz) + target; V.pitch = -0.08; return [dx, dz, V.yaw]; }, [state, target]);
      await p.waitForTimeout(5000);
      const st = await p.evaluate(() => ({ ph: TroyDebug.game.phase, h: TroyDebug.game.hunted, s: window.__pin.q.state, hc: TroyDebug.game.huntCount, rf: !!TroyDebug.game.reflex, feats: TroyDebug.feats().includes('alertdir') }));
      console.log(ad, name, JSON.stringify(r), JSON.stringify(st));
      await p.screenshot({ path: `${out}-${name}-ad${ad}.jpg`, type: 'jpeg', quality: 92 });
    }
    await p.close();
  }
  await b.close();
})();
