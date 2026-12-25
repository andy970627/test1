/* 大城試玩頁檢查：在真頁面（troy-city/play.html）裡按 D、F 從木馬廣場走到城門，記下錯誤、被抓次數，並替待命衛兵拍照。
 *
 *   node tools/city-walk.mjs [--seed 1] [--sigma .12] [--shots 資料夾] [--zone 1]
 *   --via d01:temple,d02,d03,d11,d07:well,d10,d09　改走岔路：依序走這些區，冒號後面是那一區區檔的 sideRoutes 編號；從第一區開始走。
 * 時鐘和整關流程檢查（tools/flow-full.mjs）同一套：一格固定 1/60 秒，音訊節點照建但不播放。
 * 音訊節點在假時鐘下永遠播不完、會一直堆在記憶體，所以 120 秒以後不再餵聲音（真實時間下試玩頁的記憶體是平的，12/25 量過 130 秒）。
 * 玩家是 tools/telemetry/feet-player.js，輸出全部轉成 keydown／keyup；轉頭直接設 V.yaw，滑鼠不在這裡測。
 */
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { installClock } from './flow-full.mjs';
const require = createRequire(import.meta.url), { chromium } = require('playwright');
const { makeFeetWorld } = require('./telemetry/feet-player.js'), { makeBot, forBotLevel } = require('../prototypes/troy-prologue/bot.js');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'prototypes'), SHOTS = arg('shots', ''), MAX_S = +arg('max', 900), MAX_FAILS = 20;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };

function driver({ worldSrc, botSrc, blSrc, seed, sigma, zone, every, lookOn, QUIET_MS, route, via }) {
  const R = window.RissetRules, C = window.CityPlay, side = route && window.TroyDistricts[route.split(':')[0]].sideRoutes.find((o) => o.id === route.split(':')[1]).route;
  const legs = via ? via.split(',').map((o) => o.split(':')) : [], routeOf = ([d, id]) => (id ? window.TroyDistricts[d].sideRoutes.find((o) => o.id === id).route : window.TroyDistricts[d].botRoute);
  function reroute(z) {   // 岔路：換掉這一區的路線與出口（給程式玩家看的，規則不受影響）
    const k = legs.findIndex(([d]) => d === z.district); if (k < 0) return z;
    if (!legs[k + 1]) return { ...z, botRoute: routeOf(legs[k]) };
    const to = legs[k + 1][0], p = C.city.ports.find((o) => (o.a === z.district && o.b === to) || (o.b === z.district && o.a === to)), at = p.cross[p.axis], v = p.axis === 'x' ? 'z' : 'x';
    return { ...z, botRoute: routeOf(legs[k]), exit: { kind: 'rect', rect: { [p.axis + '0']: at - 0.3, [p.axis + '1']: at + 0.3, [v + '0']: p.lat - p.w / 2, [v + '1']: p.lat + p.w / 2 }, to: C.city.zoneOf[to], axis: p.axis, dir: p.from === z.district ? p.dir : -p.dir, at } };
  }
  if (legs.length) zone = C.city.zoneOf[legs[0][0]];
  const LV = legs.length ? { ...C.level, zones: C.level.zones.map(reroute) } : side ? { ...C.level, zones: C.level.zones.map((z) => z.district === route.split(':')[0] ? { ...z, botRoute: side } : z) } : C.level, END = side && side[side.length - 1], atEnd = () => !!(END && C.game && C.game.phase === 'play' && Math.hypot(C.game.player.x - END.x, C.game.player.z - END.z) < 1.8);
  const load = (s, ...n) => new Function(...n, 'return (' + s + ')');
  const player = load(worldSrc)()(R, load(botSrc, 'R')(R), LV, load(blSrc)()(LV)), held = new Set(); let shotAt = 66, taps = [], me = null, lives = 0, lastE = -9, idle = 0, frames = 0;
  const ev = (type, code) => document.body.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true, cancelable: true }));
  const down = (c) => { if (!held.has(c)) { held.add(c); ev('keydown', c); } }, up = (c) => { if (held.delete(c)) ev('keyup', c); }, tap = (c) => { down(c); taps.push(c); };
  const draw = C.renderer.render.bind(C.renderer); C.renderer.render = (s, c) => { if (frames % every === 0) draw(s, c); };
  const shown = (id) => !document.getElementById(id).hidden, S = window.__walk = { fails: [], zones: [], standby: null, maxAwake: 0, over: 0, stepMs: 0 };
  const sees = (q, P) => !C.level.walls.some((w) => { if (w.low) return false; const n = 80; for (let i = 1; i < n; i++) { const x = P.x + (q.x - P.x) * i / n, z = P.z + (q.z - P.z) * i / n; if (x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1) return true; } return false; });
  function act() {
    for (const c of taps) up(c); taps = [];
    const g = C.game; if (!g) return;
    if (shown('fail')) { for (const c of [...held]) up(c); me = null; if (++idle % 40 === 0) { S.fails.push([C.level.zones[g.zone].district, +g.player.x.toFixed(0), +g.player.z.toFixed(0), g.failCode]); tap('KeyR'); } return; }
    if (g.phase !== 'play' || C.paused || g.time == null) return;
    const d = C.level.zones[g.zone].district; if (S.zones[S.zones.length - 1] !== d) S.zones.push(d);
    if (!me) me = player(seed + 100 * lives++, { sigma, avoid: true, kill: true, waitP: 0.6 });
    const i = me(g) || {}; if (i.mx || i.mz) C.V.yaw = Math.atan2(-i.mx, -i.mz);
    if (i.dash) { tap('KeyD'); tap('KeyF'); } else if (i.foot) tap(i.foot === 'L' ? 'KeyD' : 'KeyF');
    if (i.calm) tap('KeyQ'); if (i.takedown && g.time - lastE > 0.3) { lastE = g.time; tap('KeyE'); }
    if (i.breath) down('Space'); else if (!taps.includes('Space')) up('Space');
    if (frames % 30 === 0) for (const q of g.guards) if (q.active === false && q.state !== 'down') {   // 看得到的待命衛兵，取最近的一次
      const m = Math.hypot(q.x - g.player.x, q.z - g.player.z);
      if (m < 80 && sees(q, g.player)) { S.over += 0.5; if (!S.standby || m < S.standby.d) { if (m < shotAt - 6) { shotAt = m; S.look = q.id; } S.standby = { d: +m.toFixed(1), id: q.id, x: q.x, z: q.z, yaw: q.yaw, zone: d, px: g.player.x, pz: g.player.z, t: +g.time.toFixed(1) }; } }
    }
    for (const z of C.level.zones) S.maxAwake = Math.max(S.maxAwake, g.guards.filter((q) => q.active !== false && q.state !== 'down' && q.zone === z.id).length);
  }
  document.querySelector(`#picks [data-z="${zone}"]`).click();
  S.run = (n) => { if (!S.quiet && window.__vc.now > QUIET_MS && C.audio) { S.quiet = true; C.audio.update = C.audio.cue = () => {}; } for (let i = 0; i < n && !shown('done') && !atEnd() && !(S.look && lookOn); i++) { act(); window.__vc.tick(1 / 60); frames++; } const g = C.game; return { ...S, run: undefined, done: shown('done') || atEnd(), result: document.getElementById('result').textContent, t: g && +g.time.toFixed(1), x: g && +g.player.x.toFixed(1), z: g && +g.player.z.toFixed(1), errors: window.__vc.errors.slice(0, 5) }; };
  S.why = () => { const g = C.game, P = g.player; return { 位置: [P.x, P.z], 步數: g.feet.n, 屏息: P.breathing, 憋了: P.breathT, 喘: P.panting, 影子裡: P.hidden, 按著: [...held], 區: g.zone, 被追: g.hunted, 衛兵: g.guards.filter((q) => q.active !== false).map((q) => [q.id, q.state, +q.susp.toFixed(2), +Math.hypot(q.x - P.x, q.z - P.z).toFixed(1), +q.x.toFixed(1), +q.z.toFixed(1)]) }; };
  // 轉頭看著某位衛兵拍一張（只動鏡頭，不動玩家）
  S.aim = (id) => { const q = C.game.guards.find((o) => o.id === id), P = C.game.player, r = C.camera.rotation.clone(); C.camera.rotation.set(-0.02, Math.atan2(P.x - q.x, P.z - q.z), 0); frames = 0; C.renderer.render(C.scene, C.camera); S.look = null; return { r: [r.x, r.y, r.z], active: q.active !== false, d: Math.hypot(q.x - P.x, q.z - P.z) }; };
  S.snap = () => { frames = 0; window.CityPlay.renderer.render(C.scene, C.camera); };
}

const srv = http.createServer((q, r) => { const f = path.join(ROOT, path.normalize(decodeURIComponent(q.url.split('?')[0]))); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
const b = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] }), page = await b.newPage({ viewport: { width: 1280, height: 720 } }), errors = [];
page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.location().url)) errors.push(m.text() + ' ' + m.location().url); });
await page.addInitScript(installClock);
const t0 = Date.now(); await page.goto(`http://127.0.0.1:${srv.address().port}/troy-city/play.html?nolock=1&${arg('q', '')}`);
await page.waitForFunction(() => window.CityPlay, null, { timeout: 60000 }); const loadMs = Date.now() - t0;
const shot = async (n) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.evaluate(() => window.__walk && window.__walk.snap()); await page.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
await shot('00-開始');
await page.evaluate(driver, { worldSrc: makeFeetWorld.toString(), botSrc: makeBot.toString(), blSrc: forBotLevel.toString(), seed: +arg('seed', 1), sigma: +arg('sigma', .12), zone: +arg('zone', 1), every: 30, QUIET_MS: 120000, route: arg('route', ''), via: arg('via', ''), lookOn: !!SHOTS });
let s = null, seen = 0, k = 0, nShot = 0; const standby = [];
async function lookAt(id, tag) { const a = await page.evaluate((i) => window.__walk.aim(i), id); await page.screenshot({ path: path.join(SHOTS, `待命${tag}.png`) }); await page.evaluate((r) => window.CityPlay.camera.rotation.set(...r), a.r); standby.push([id, tag, a.active, +a.d.toFixed(1)]); }
do {
  s = await page.evaluate((n) => window.__walk.run(n), 120); k++;
  if (s.look && SHOTS) { const id = s.look; nShot++; await lookAt(id, nShot + 'a'); await page.evaluate(() => { for (let i = 0; i < 120; i++) window.__walk.run(1); }); await lookAt(id, nShot + 'b'); }
  if (s.zones.length !== seen) { seen = s.zones.length; await shot(`${k}-${s.zones[seen - 1]}`); } else if (k % 25 === 0) await shot(`${k}-途中`);
} while (!s.done && s.t < MAX_S && s.fails.length < MAX_FAILS && !s.errors.length);
await shot('99-結束');
errors.push(...s.errors); if (!s.done) console.log('沒走到底時的狀態', JSON.stringify(await page.evaluate(() => window.__walk.why())));
console.log(JSON.stringify({ 走到底: s.done, 走過: s.zones, 結果: s.result, 被抓: s.fails, 最多同時醒著: s.maxAwake, 看得到的待命衛兵: s.standby, 看得到待命的秒數: s.over, 待命照片: standby, 停在: [s.x, s.z, s.t], 載入毫秒: loadMs, 花的秒數: +((Date.now() - t0) / 1000).toFixed(0), 錯誤: errors }, null, 1));
await b.close(); srv.close(); process.exit(s.done && !errors.length ? 0 : 1);
