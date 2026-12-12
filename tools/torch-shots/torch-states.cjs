// 火把三態實機截圖（12/12 起疑改黃對照用）：鏡頭擺到指定衛兵旁、停住規則、用 TroyDebug.sig.force 強制火把階。
// 用法：NODE_PATH=$(npm root -g) node tools/torch-shots/torch-states.cjs <段> <衛兵 id> <角度> <距離> <輸出前綴>；亮處 4 g4a 330 3，暗處 6 g6b 0 3.2
// 用法：node shot2.cjs zone guardId angleDeg dist outPrefix
const { chromium } = require('playwright');
const [zone, gid, ang, dist, out] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  p.on('pageerror', e => console.log('ERR', e.message));
  await p.goto('file:///home/claude/test1/prototypes/troy-prologue/index.html?map=final&art=3&mute=1&nolock=1&clean=1&startZone=' + zone);
  await p.waitForTimeout(3000);
  await p.getByText('點一下開始').click(); await p.waitForTimeout(5000);
  await p.evaluate(([gid, ang, dist]) => {
    const g = TroyDebug.game, G = g.guards.find(q => q.id === gid), P = g.player, V = TroyDebug.V;
    g.step = () => {};
    const a = ang * Math.PI / 180;
    P.x = G.x + Math.cos(a) * dist; P.z = G.z + Math.sin(a) * dist;
    const yaw = Math.atan2(-(G.x - P.x), -(G.z - P.z));
    P.yaw = yaw; V.yaw = yaw; V.pitch = -0.02; V.snap = true;
    window.__pin = () => { V.yaw = yaw; V.pitch = -0.02; };
    setInterval(window.__pin, 16);
  }, [gid, +ang, +dist]);
  await p.waitForTimeout(2500);
  for (const [tag, c1, l1] of (process.env.ONLY ? [['old', 0xb8643a, 0xff8a40]] : [['old', 0xb8643a, 0xff8a40], ['new', 0xffd23f, 0xff8a40], ['newL', 0xffd23f, 0xffc840]])) {
    for (const lv of (process.env.ONLY ? [1] : tag === 'old' ? [0, 1, 2] : [1])) {
      await p.evaluate(([lv, c1, l1]) => { const S = TroyDebug.sig; S.COL[1] = c1; S.LIGHT[1] = l1; S.force = lv; }, [lv, c1, l1]);
      await p.waitForTimeout(1500);
      await p.screenshot({ path: `${out}-${tag}-L${lv}.png` });
    }
  }
  await b.close();
})();
