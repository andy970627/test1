// 火把光漸層四版對照（12/16）：鏡頭擺到指定衛兵旁、停住規則，用 TroyDebug.a3glow(0..3) 換版本截圖（1920×1080）。
// 用法：NODE_PATH=$(npm root -g) node tools/glow-shots/glow-shots.cjs <段> <衛兵 id> <角度> <距離> <俯仰> <輸出前綴>
const { chromium } = require('playwright');
const path = require('path');
const [zone, gid, ang, dist, pitch, out] = process.argv.slice(2);
const url = 'file://' + path.resolve(__dirname, '../../prototypes/troy-prologue/index.html') + '?map=final&art=3&mute=1&nolock=1&clean=1&startZone=' + zone;
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  p.on('pageerror', e => console.log('ERR', e.message));
  await p.goto(url);
  await p.waitForTimeout(3000);
  await p.getByText('點一下開始').click(); await p.waitForTimeout(6000);
  const info = await p.evaluate(([gid, ang, dist, pitch]) => {
    const g = TroyDebug.game, P = g.player, V = TroyDebug.V;
    const G = g.guards.find(q => q.id === gid) || g.guards[0];
    g.step = () => {};
    const a = ang * Math.PI / 180;
    P.x = G.x + Math.cos(a) * dist; P.z = G.z + Math.sin(a) * dist;
    const yaw = Math.atan2(-(G.x - P.x), -(G.z - P.z));
    P.yaw = yaw; V.yaw = yaw; V.pitch = pitch; V.snap = true;
    setInterval(() => { V.yaw = yaw; V.pitch = pitch; }, 16);
    return { ids: g.guards.map(q => q.id), used: G.id };
  }, [gid, +ang, +dist, +pitch]);
  console.log(JSON.stringify(info));
  await p.waitForTimeout(2500);
  for (const n of (process.env.ONLY || '0,1,2,3').split(',')) {
    await p.evaluate(n => TroyDebug.a3glow(+n), n);
    await p.waitForTimeout(1500);
    await p.screenshot({ path: `${out}-G${n}.png` });
  }
  await b.close();
})();
