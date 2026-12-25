const { chromium } = require('playwright');
const [,, sv, outDir] = process.argv;
const W = 1280, H = 720;
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: W, height: H } });
  const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  p.on('console', m => { if (m.type() === 'error' || /feat/.test(m.text())) errs.push(m.text()); });
  await p.goto('file:///home/claude/test1/prototypes/troy-prologue/index.html?map=final&art=3&mute=1&nolock=1&startZone=3&clean=1&aid=on' + (sv ? '&sv=' + sv : ''));
  await p.waitForFunction(() => window.TroyDebug, null, { timeout: 60000 });
  await p.click('#btnStart'); await p.mouse.move(W/2, H/2);
  await p.waitForFunction(() => { const g = TroyDebug.game; return g && g.phase === 'play' && g.player && !g.player.inBelly; }, null, { timeout: 60000 });
  await p.waitForTimeout(1200);
  const info = await p.evaluate(() => {
    const g = TroyDebug.game, P = g.player;
    const SPOT = window.__spot || { x: P.x, z: P.z };
    const yaw = Number(new URLSearchParams(location.search).get('yaw')) || 1.57;
    TroyDebug.V.yaw = yaw; TroyDebug.V.pitch = -0.3;
    const f = { x: -Math.sin(yaw), z: -Math.cos(yaw) }, r = { x: -f.z, z: f.x };
    const qs = g.guards.filter(q => q.active !== false && q.state !== 'down').sort((a, b) => Math.hypot(a.x-P.x,a.z-P.z) - Math.hypot(b.x-P.x,b.z-P.z));
    const q = qs[0];
    const S = window.__S = { id: q.id, px: P.x, pz: P.z, gx: P.x + f.x * 4.6 + r.x * 1.2, gz: P.z + f.z * 4.6 + r.z * 1.2, gyaw: yaw + Math.PI / 2, pin: true, lk: null, phase: null, others: qs.slice(1).map(o => ({ id: o.id, x: o.x + 40, z: o.z })) };
    S.lkSpot = { x: P.x + f.x * 3.6 - r.x * 1.5, z: P.z + f.z * 3.6 - r.z * 1.5 };
    setInterval(() => {
      const g = TroyDebug.game; if (!g || !g.player) return; const q = g.guards.find(o => o.id === S.id);
      q.x = S.gx; q.z = S.gz; q.yaw = S.gyaw; if (S.pin) { g.player.x = S.px; g.player.z = S.pz; }
      TroyDebug.V.yaw = yaw; TroyDebug.V.pitch = -0.3;
      for (const o of S.others) { const w = g.guards.find(k => k.id === o.id); if (w) { w.x = o.x; w.z = o.z; if (w.state !== 'patrol') { w.state = 'patrol'; w.susp = 0; } } }
      if (S.lk) { q.lastKnown = { x: S.lkSpot.x, z: S.lkSpot.z }; q.search = null; }
      if (S.phase) { g.huntPhase = S.phase; g.huntCount = { phase: S.phase, n: S.phase === 'search' ? 4 : 1, lose: 3, search: 3 }; }
    }, 4);
    return { id: q.id, P: [P.x, P.z], T: { feet: g.T.FEET_MODE, step: g.T.STEP_MODE, hunt: g.T.HUNT_MODE, mr: g.T.MANUAL_STEP_R } };
  });
  console.log(JSON.stringify(info));
  const shot = n => p.screenshot({ path: outDir + '/' + n + '-' + (sv || '0') + '.jpg', type: 'jpeg', quality: 86 });
  const st = () => p.evaluate(() => { const g = TroyDebug.game, q = g.guards.find(o => o.id === __S.id); return { last: TroyFeatures.soundviz.api.last, qs: q.state, susp: +(q.susp||0).toFixed(2), hunted: g.hunted, phase: g.huntPhase, reflex: !!g.reflex, gphase: g.phase, sv: TroyFeatures.soundviz.api.state }; });
  await p.waitForTimeout(600);
  // 場景 1：踩歪
  let loud = false;
  for (let i = 0; i < 14 && !loud; i++) {
    await p.evaluate(() => { TroyFeatures.soundviz.api.last = null; });
    await p.keyboard.press(i % 2 ? 'KeyJ' : 'KeyF'); await p.waitForTimeout(110);
    const s = await st(); loud = s.last === 'step_loud' || s.qs !== 'patrol';
    if (!loud) await p.waitForTimeout(260 + i * 37);
  }
  await p.waitForTimeout(40); await shot('1'); console.log('s1', JSON.stringify(await st()));
  // 場景 2：他聽到了，起疑
  for (let i = 0; i < 40; i++) { const s = await st(); if (s.qs !== 'patrol') break; if (i % 6 === 5) await p.keyboard.press(i % 2 ? 'KeyJ' : 'KeyF'); await p.waitForTimeout(120); }
  await p.waitForTimeout(450); await shot('2'); console.log('s2', JSON.stringify(await st()));
  // 場景 3：被追
  await p.evaluate(() => { const g = TroyDebug.game; __S.pin = true; __S.px = g.player.x; __S.pz = g.player.z; g.forceHunt(__S.id); });
  for (let i = 0; i < 60; i++) { const s = await st(); if (s.hunted && !s.reflex) break; await p.waitForTimeout(150); }
  await p.evaluate(() => { __S.lk = true; __S.phase = 'hunt'; });
  await p.waitForTimeout(1500); await shot('3'); console.log('s3', JSON.stringify(await st()));
  // 場景 4：搜索
  await p.evaluate(() => { __S.phase = 'search'; });
  await p.waitForTimeout(1500); await shot('4'); console.log('s4', JSON.stringify(await st()));
  console.log(errs.slice(0, 6).map(s => s.slice(0, 300)));
  await b.close();
})();
