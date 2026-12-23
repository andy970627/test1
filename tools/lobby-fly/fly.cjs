// 首尾版開場運鏡：城門外平視推近 → 淡接 → 木馬前平視推近；固定時間步（凍結時鐘、一格一格算圖）
const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs');
(async () => {
  const [root, outDir, mode] = process.argv.slice(2);
  const FPS = 30, A_SEC = 5.2, B_SEC = 5.8;
  const b = await chromium.launch({ args: ['--mute-audio', '--use-angle=swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  p.on('pageerror', e => console.log('ERR', String(e)));
  await p.addInitScript(() => { const real = performance.now.bind(performance); let fz = null; performance.now = () => (fz == null ? real() : fz); window.__freeze = v => { fz = v; }; });
  await p.goto('file://' + path.resolve(root) + '/index.html?map=final&art=3&intro=cam&mute=1&nolock=1&clean=1&aid=off');
  await p.waitForFunction(() => window.TroyDebug, null, { timeout: 60000 });
  await p.addStyleTag({ content: '#camSkip,#recDot,#lockHint,.hud,#msgs,#hint{visibility:hidden!important}' });
  await p.click('#btnStart'); await p.waitForSelector('#storySkip', { state: 'visible' }); await p.evaluate(() => document.getElementById('storySkip').click());
  await p.waitForFunction(() => TroyDebug.cam.active, null, { timeout: 60000 });
  const info = await p.evaluate(() => {
    try { TroyDebug.actx && TroyDebug.actx.suspend(); } catch (e) {}
    const L = TroyDebug.game.level; return { gate: L.gate, horse: L.horse, t0: TroyDebug.cam.t0 };
  });
  if (mode === 'probe') { console.log(JSON.stringify(info)); await b.close(); return; }
  // 擺鏡頭：包住 renderer.render，算圖前把鏡頭換成我們的平視鏡位
  await p.evaluate(() => {
    const R = TroyDebug.renderer, orig = R.render.bind(R);
    R.render = (sc, cam) => { const P = window.__pose; if (P && cam && cam.isPerspectiveCamera) { cam.position.set(P[0], P[1], P[2]); cam.up.set(0, 1, 0); cam.lookAt(P[3], P[4], P[5]); cam.updateMatrixWorld(); } return orig(sc, cam); };
  });
  const G = info.gate, H = info.horse;
  const gx0 = Math.min(G.x0, G.x1), gx1 = Math.max(G.x0, G.x1), gz = (G.z0 + G.z1) / 2;
  const s = G.latch && G.latch.x > gx1 ? -1 : 1, gx = s > 0 ? gx1 : gx0;   // 城外那一側（同 camRoute）
  const hc = { x: (H.x0 + H.x1) / 2, z: (H.z0 + H.z1) / 2 };
  const dr = H.camSide || H.drop || { x: hc.x + 4, z: hc.z + 3 }; let dx = dr.x - hc.x, dz = dr.z - hc.z; const n = Math.hypot(dx, dz) || 1; dx /= n; dz /= n;
  const ease = u => u * u * (3 - 2 * u);
  const EYE_A = 2.4, EYE_B = 2.7;
  const poseA = u => { const d = 24 - 9 * ease(u); return [gx + s * d, EYE_A, gz + .6 * (1 - u), gx, EYE_A, gz]; };   // 城門外，平視著城門往前推
  const poseB = u => { const a = (6 - 6 * ease(u)) * Math.PI / 180, d = 10.1 - 1.7 * ease(u);
    const ex = dx * Math.cos(a) - dz * Math.sin(a), ez = dx * Math.sin(a) + dz * Math.cos(a);
    return [hc.x + ex * d, EYE_B, hc.z + ez * d, hc.x, EYE_B, hc.z]; };                                        // 木馬前，平視、微微弧形推到停格
  fs.mkdirSync(outDir, { recursive: true });
  const shot = async (name, pose, tSec) => {
    await p.evaluate(([pose, t]) => { window.__pose = pose; window.__freeze(TroyDebug.cam.t0 + t * 1000); }, [pose, tSec]);
    await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    await p.screenshot({ path: path.join(outDir, name), type: 'jpeg', quality: 95 });
  };
  const NA = Math.round(A_SEC * FPS), NB = Math.round(B_SEC * FPS);
  if (mode === 'scan') { for (const [d,ad] of [[10,0],[10,6],[11,0],[10.5,-6]]) { const a=ad*Math.PI/180, ex=dx*Math.cos(a)-dz*Math.sin(a), ez=dx*Math.sin(a)+dz*Math.cos(a); await shot('s_'+d+'_'+ad+'.jpg',[hc.x+ex*d,EYE_B,hc.z+ez*d,hc.x,EYE_B,hc.z],22); } await b.close(); return; }
  if (mode === 'test') { await shot('a0.jpg', poseA(0), .5); await shot('a1.jpg', poseA(1), 3.5); await shot('b0.jpg', poseB(0), 21); await shot('b1.jpg', poseB(1), 25.5); await b.close(); return; }
  for (let i = 0; i < NA; i++) await shot(`a_${String(i).padStart(4, '0')}.jpg`, poseA(i / (NA - 1)), .5 + 3 * i / (NA - 1));
  for (let i = 0; i < NB; i++) await shot(`b_${String(i).padStart(4, '0')}.jpg`, poseB(i / (NB - 1)), 21 + 4.5 * i / (NB - 1));
  console.log('frames', NA, NB);
  await b.close();
})();
