// 屏息時標出畫面外衛兵方向（?breathedge=1）的截圖：把最近三名衛兵釘在玩家右邊 4 公尺、左後 9 公尺、正後 15 公尺，按住空白鍵屏息後截圖。
// 用法：node tools/breathedge-shots/shot.cjs <輸出檔名開頭>
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const out = process.argv[2] || 'breathedge';
  const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  p.on('pageerror', e => console.log('ERR', String(e).slice(0, 200)));
  await p.goto('file://' + path.resolve(__dirname, '../../prototypes/troy-prologue/index.html') + '?map=final&art=3&mute=1&nolock=1&startZone=3&clean=1&go=1&breathedge=1');
  await p.waitForFunction(() => window.TroyDebug, null, { timeout: 60000 });
  await p.mouse.move(960, 540); await p.waitForTimeout(1500); await p.mouse.click(960, 540);
  await p.waitForFunction(() => { const g = TroyDebug.game; return g && g.phase === 'play' && g.player && !g.player.inBelly; }, null, { timeout: 60000 });
  await p.waitForTimeout(2000);
  await p.evaluate(() => {
    const g = TroyDebug.game, P = g.player, V = TroyDebug.V;
    const qs = g.guards.filter(q => q.active !== false && q.state !== 'down').sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z)).slice(0, 3);
    const px = P.x, pz = P.z, yaw = V.yaw, f = [-Math.sin(yaw), -Math.cos(yaw)], r = [Math.cos(yaw), -Math.sin(yaw)];
    const rel = [[4, 0], [-6, -6.7], [0, -15]];   // [右, 前]：右邊 4 公尺、左後 9 公尺、正後 15 公尺
    let t = 0;
    window.__fi = setInterval(() => {
      t += 0.004; P.x = px; P.z = pz; V.yaw = yaw; V.pitch = -0.08; g.hunted = false;
      g.guards.forEach(o => { const i = qs.indexOf(o); if (o.state === 'down') return; o.state = 'patrol'; o.susp = 0;
        if (i < 0) { o.active = false; return; }
        const w = Math.sin(t * 1.2 + i) * 1.5;      // 沿前後方向來回走，波紋才會盪
        o.x = px + r[0] * rel[i][0] + f[0] * (rel[i][1] + w); o.z = pz + r[1] * rel[i][0] + f[1] * (rel[i][1] + w); });
    }, 4);
  });
  await p.screenshot({ path: out + '-0-沒屏息.jpg', type: 'jpeg', quality: 90 });
  await p.keyboard.down('Space'); await p.waitForTimeout(1600);
  console.log(JSON.stringify(await p.evaluate(() => ({ br: TroyDebug.game.player.breathing, ph: TroyDebug.game.phase, feats: TroyDebug.feats() }))));
  await p.screenshot({ path: out + '-1-屏息.jpg', type: 'jpeg', quality: 90 });
  await p.keyboard.up('Space'); await p.waitForTimeout(800);
  await p.screenshot({ path: out + '-2-放開.jpg', type: 'jpeg', quality: 90 });
  await b.close();
})();
