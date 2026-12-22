// 宣傳片錄影台：虛擬時鐘（performance.now、音訊時鐘、rAF、setTimeout 全部同一個），一格一格算
const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs');
const ROOT = path.resolve(__dirname, '../../prototypes/troy-prologue/index.html');
async function open(q, { w = 1920, h = 1080, hud = '', cine = false } = {}) {
  const b = await chromium.launch({ args: ['--mute-audio', '--use-angle=swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: w, height: h } });
  p.on('pageerror', e => console.log('ERR', String(e.stack || e).slice(0, 300)));
  await p.addInitScript(() => {
    let seed = 7; Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const V = window.__v = { on: false, ms: 0, raf: [], tm: [], id: 1e6, render: true };
    const rn = performance.now.bind(performance), rr = window.requestAnimationFrame.bind(window), rs = window.setTimeout.bind(window), rc = window.clearTimeout.bind(window);
    performance.now = () => V.on ? V.ms : rn();
    window.requestAnimationFrame = f => { if (V.on) { V.raf.push(f); return ++V.id; } return rr(t => V.on ? V.raf.push(f) : f(t)); };
    window.setTimeout = (f, d, ...a) => { if (!V.on || typeof f !== 'function') return rs(f, d, ...a); V.tm.push({ id: ++V.id, at: V.ms + (+d || 0), f: () => f(...a) }); return V.id; };
    window.clearTimeout = i => { V.tm = V.tm.filter(x => x.id !== i); rc(i); };
    const BC = BaseAudioContext.prototype, gt = Object.getOwnPropertyDescriptor(BC, 'currentTime').get;
    Object.defineProperty(BC, 'currentTime', { get() { return V.on ? V.at0 + (V.ms - V.ms0) / 1000 : gt.call(this); } });
    Object.defineProperty(AudioContext.prototype, 'outputLatency', { get: () => 0 }); Object.defineProperty(AudioContext.prototype, 'baseLatency', { get: () => 0 });
    V.start = (ctx) => { V.at0 = gt.call(ctx); V.ms0 = V.ms = rn(); V.on = true; ctx.suspend(); ctx.resume = () => Promise.resolve(); };
    V.tick = (dt, draw) => { V.ms += dt * 1000; V.render = draw;
      for (;;) { const i = V.tm.findIndex(x => x.at <= V.ms); if (i < 0) break; const x = V.tm.splice(i, 1)[0]; try { x.f(); } catch (e) { console.error(e); } }
      const q = V.raf; V.raf = []; for (const f of q) f(V.ms); };
  });
  await p.goto('file://' + ROOT + '?map=final&art=3&clean=1&aid=on&lobby=0&calib=0&teach=0&nolock=1&a3res=1&' + (cine ? 'story=1&intro=cam&' : 'story=0&') + q);
  await p.waitForFunction(() => window.TroyDebug, null, { timeout: 60000 });
  await p.evaluate(() => document.fonts.ready);
  await p.addStyleTag({ content: `*{transition:none!important;animation:none!important;cursor:none!important}
   #zone,#msgs,#hint,#telHud,#whisper,#labPanel,#labBtns,#driveBtns,#breath,#recDot,#lockHint,#knockFx,#stepRing span,#feetKeys,#featLayer *:not(canvas),.odnav,#horseTip,#cross,#camSkip,#behind,#fail,#win,#pause{visibility:hidden!important} ${hud}` });
  await p.evaluate(() => document.getElementById('btnStart').click());
  await p.waitForFunction(() => TroyDebug.game && TroyDebug.actx);
  if (cine) { await p.waitForSelector('#storySkip', { state: 'visible' }); await p.evaluate(() => document.getElementById('storySkip').click()); await p.waitForFunction(() => TroyDebug.cam.active, null, { timeout: 60000 }); }
  await p.evaluate(() => {
    const D = TroyDebug, R = D.renderer, o = R.render.bind(R), V = window.__v;
    R.render = (s, c) => { if (!V.render) return; const P = window.__cam; if (P && c.isPerspectiveCamera) { P(c); c.updateMatrixWorld(); } o(s, c); };
    V.start(D.actx); D.a3.RES_SCALE = 1;
  });
  return { b, p };
}
// setup：頁面裡跑一次；drive(g,D,t)：每個規則步回傳輸入（覆寫 readInput 的結果），可改 D.V.yaw/pitch
async function install(p, setup, drive) {
  await p.evaluate(([s, d]) => {
    window.__t = 0; const D = TroyDebug; window.S = {};
    window.go = (g, tx, tz) => { const x = tx - g.player.x, z = tz - g.player.z, l = Math.hypot(x, z) || 1; return { mx: x / l, mz: z / l, d: l }; };
    window.lookAt = (g, x, z) => Math.atan2(-(x - g.player.x), -(z - g.player.z));
    window.turn = (y, k) => { const V = D.V, e = Math.atan2(Math.sin(y - V.yaw), Math.cos(y - V.yaw)); V.yaw += e * (k || .06); };
    if (s) new Function('return ' + s)()(D.game, D);
    const f = new Function('return ' + d)(), g = D.game, st = g.step.bind(g);
    g.step = (t, inp) => { const r = f(g, D, window.__t) || {}; inp.yaw = D.V.yaw; Object.assign(inp, r); window.__t += 1 / 60; return st(t, inp); };
  }, [setup && setup.toString(), drive.toString()]);
}
const skip = (p, sec) => p.evaluate(n => { for (let i = 0; i < n; i++) __v.tick(1 / 60, false); }, Math.round(sec * 60));
const frame = p => p.evaluate(() => { __v.tick(1 / 60, false); __v.tick(1 / 60, true); });
const stat = p => p.evaluate(() => { const g = TroyDebug.game, P = g.player; return { t: +__t.toFixed(2), x: +P.x.toFixed(1), z: +P.z.toFixed(1), y: P.y, zone: g.zone, ph: g.phase, fail: g.failKind, hid: P.hidden, hunted: g.hunted, br: P.breathing, p: +g.cycle.p.toFixed(2), bl: g.cycle.blind, G: g.guards.filter(q => q.active).map(q => [q.id, +q.x.toFixed(1), +q.z.toFixed(1), q.state, +q.susp.toFixed(2)].join(' ')) }; });
module.exports = { open, install, skip, frame, stat };
