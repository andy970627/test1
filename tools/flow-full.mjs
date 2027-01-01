/* 整關流程檢查：從大廳按 Enter，真的按 D、F 走到過關畫面，再按「再玩一次」回到腹中。（12/23）
 *
 * 給 tools/flow-smoke.mjs 的 full、keys 兩項用；也可以單獨跑：node tools/flow-smoke.mjs --only full
 *   keys：沒帶參數、?keys=left｜mouse｜kbd｜fj｜fit｜sd｜dfas、亂填，九種都在真頁面按一遍（見檔尾 runKeys）
 *
 * 為什麼要有：規則測試直接餵 inp.foot，錄影工具直接按 W（左右腳預設開以後 W 不會走），
 *   都抓不到「按鍵沒接上、字卡卡住、過關畫面沒出來」這類只在真頁面發生的壞法。
 * 做法：
 *   虛擬時鐘　頁面載入前換掉 performance.now、requestAnimationFrame、計時器、音訊時鐘，一幀固定 1/60 秒，不必等牆上時間；
 *             音訊節點照真的建（參數錯會丟例外），只是不播放。畫面每 RENDER_EVERY 幀才真的算圖一次，其餘照跑更新、不送顯示卡。
 *   玩家　　　tools/telemetry/feet-player.js（和難度量測同一位），輸出全部轉成 keydown／keyup：
 *             D、F 腳步（一起按＝衝刺）、空白鍵屏息、E 下手與推門閂、Q 安撫、R 重來。轉頭直接設 V.yaw（滑鼠不在這裡測）。
 * 被抓不算壞：按 R 重來，失敗次數寫進說明；MAX_FAILS 次還過不了、或 MAX_GAME_S 秒沒過關才算失敗。
 */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { makeFeetWorld, PAGE_T } = require('./telemetry/feet-player.js');
const R = require('../prototypes/troy-prologue/risset.js');
const { makeBot, forBotLevel } = require('../prototypes/troy-prologue/bot.js');
const { overlaps, SEL, KNOWN } = require('./overlap-scan.js');

const FPS = 60, CHUNK = 120, RENDER_EVERY = 12, MAX_FAILS = 8, MAX_GAME_S = 1500, STALL_S = 150;   // STALL_S：遊戲裡這麼久都沒進新的區、沒換畫面也沒被抓，就當卡死，不用等到逾時（正常一區不到 40 秒）

/** 虛擬時鐘：在頁面任何程式之前執行。window.__vc.tick(秒) 往前一幀。 */
export function installClock() {
  let now = 0, id = 1; const raf = new Map(), timers = new Map();
  const EPOCH = Date.now();
  performance.now = () => now;
  Date.now = () => EPOCH + now;
  window.requestAnimationFrame = (f) => { raf.set(id, f); return id++; };
  window.cancelAnimationFrame = (i) => raf.delete(i);
  const add = (every) => (f, ms, ...a) => { const w = Math.max(0, +ms || 0); timers.set(id, { f, a, at: now + w, every: every ? Math.max(1, w) : 0 }); return id++; };
  window.setTimeout = add(false); window.setInterval = add(true);
  window.clearTimeout = window.clearInterval = (i) => { timers.delete(i); };
  // 固定亂數，讓每次跑的結果一樣
  let s = 20261224; Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  // 音訊時鐘跟著虛擬時間走；真的 AudioContext 停著不播
  const st = new WeakMap(), P = BaseAudioContext.prototype, of = (c) => { if (!st.has(c)) st.set(c, { run: true, base: 0, from: now }); return st.get(c); };
  const cur = (o) => o.base + (o.run ? (now - o.from) / 1000 : 0);
  Object.defineProperty(P, 'currentTime', { configurable: true, get() { return cur(of(this)); } });
  Object.defineProperty(P, 'state', { configurable: true, get() { return of(this).run ? 'running' : 'suspended'; } });
  const realSuspend = AudioContext.prototype.suspend;
  AudioContext.prototype.suspend = function () { const o = of(this); o.base = cur(o); o.run = false; return Promise.resolve(); };
  AudioContext.prototype.resume = function () { const o = of(this); if (!o.run) { o.from = now; o.run = true; } return Promise.resolve(); };
  Object.defineProperty(AudioContext.prototype, 'outputLatency', { configurable: true, get() { return 0.01; } });
  const AC = window.AudioContext;
  window.AudioContext = class extends AC { constructor(o) { super(o); of(this); realSuspend.call(this).catch(() => {}); } };
  window.__vc = {
    get now() { return now; }, errors: [],
    tick(dt) {
      now += dt * 1000;
      const run = (f, a) => { try { f(...a); } catch (e) { this.errors.push(String((e && e.stack) || e).split('\n').slice(0, 2).join(' ')); } };
      for (const [i, t] of [...timers]) if (t.at <= now && timers.has(i)) { if (t.every) t.at += t.every; else timers.delete(i); if (typeof t.f === 'function') run(t.f, t.a); }
      const q = [...raf.values()]; raf.clear(); for (const f of q) run(f, [now]);
    }
  };
}

/** 頁面裡的玩家與記錄：window.__full.run(幀數) 跑一段、回報狀態。 */
export function installDriver({ worldSrc, botSrc, blSrc, sigma, seed, renderEvery, pageKeys, feet = ['KeyD', 'KeyF'] }) {
  const R = window.RissetRules, D = window.TroyDebug, load = (s, ...n) => new Function(...n, 'return (' + s + ')');
  const makeBot = load(botSrc, 'R')(R), level = R.resolveLevel(window.TroyLevelFinal), BO = load(blSrc)()(level);
  const makePlayer = load(worldSrc)()(R, makeBot, level, BO);
  const held = new Set();
  const ev = (type, code) => document.body.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true, cancelable: true }));
  const down = (c) => { if (!held.has(c)) { held.add(c); ev('keydown', c); S.keys[c] = (S.keys[c] || 0) + 1; } };
  const up = (c) => { if (held.delete(c)) ev('keyup', c); };
  const tap = (c) => { down(c); taps.push(c); };   // 下一幀放開
  const FOOT = { L: feet[0], R: feet[1] }, seenCard = new Set();
  const visible = (i) => { const el = document.getElementById(i); return !!el && !el.hidden; };
  let taps = [], frames = 0, player = null, lives = 0, idle = 0, lastE = -9, rr = null, g0 = null, dashFoot = 'L';
  const S = window.__full = { keys: {}, zones: [], cards: [], fails: [], steps: 0, stumble: 0, wonAt: null, gateHits: 0, winShown: false, winDark: false };
  function act() {
    for (const c of taps) up(c); taps = [];
    const g = D.game;
    if (D.story.kind) { const k = D.story.kind + (D.story.i + 1); if (!seenCard.has(k)) { seenCard.add(k); S.cards.push(k); } if (++idle % 60 === 0) tap('Space'); return; }
    if (D.calib.open) { if (++idle % 60 === 0) { S.calib = true; tap('Escape'); } return; }
    if (!g) return;
    if (g !== g0) { g0 = g; player = null; }
    if (g.phase === 'fail') {
      for (const c of [...held]) up(c); player = null;
      if (visible('fail') && ++idle % 40 === 0) { S.fails.push({ zone: g.zone, code: g.failCode, x: +g.player.x.toFixed(1), z: +g.player.z.toFixed(1) }); tap('KeyR'); }
      return;
    }
    if (g.phase === 'win') {
      for (const c of [...held]) up(c);
      if (S.wonAt == null) S.wonAt = +g.time.toFixed(1);
      if (visible('win')) { S.winShown = true; S.winDark = document.getElementById('win').classList.contains('dark'); }
      return;
    }
    if (g.phase !== 'play' || g.time == null) return;
    if (S.zones[S.zones.length - 1] !== g.zone) S.zones.push(g.zone);
    // 12/25 ?newbie=1：暗門不會自己開，玩家要自己走到暗門旁按鍵。站定練 20 秒後照做
    if (g.player.inBelly && /[?&]newbie=1/.test(location.search) && g.time > 20) {
      D.V.yaw = -Math.PI / 2;
      if (g.nearTrapdoor()) { if (g.time - lastE > 0.5) { lastE = g.time; tap('KeyE'); } }
      else if (frames % 30 === 0) { dashFoot = dashFoot === 'L' ? 'R' : 'L'; tap(FOOT[dashFoot]); }
      return;
    }
    if (!player) player = makePlayer(seed + lives++, { sigma, avoid: true, kill: true, waitP: 0.6 });
    const inp = player(g) || {};
    if (inp.mx || inp.mz) D.V.yaw = Math.atan2(-inp.mx, -inp.mz);
    const t = g.time;
    if (inp.dash) { tap(FOOT.L); tap(FOOT.R); }
    else if (inp.foot) tap(FOOT[inp.foot]);
    if (inp.calm) tap('KeyQ');
    if (inp.takedown && t - lastE > 0.3) { lastE = t; if (g.zone === level.zones.length - 1) S.gateHits++; tap('KeyE'); }
    if (inp.breath) down('Space'); else if (!taps.includes('Space')) up('Space');
  }
  S.run = (n) => {
    for (let i = 0; i < n; i++) {
      if (!rr && D.renderer) { rr = D.renderer.render; D.renderer.render = function () { if (frames % renderEvery === 0) return rr.apply(this, arguments); }; }
      act(); window.__vc.tick(1 / 60); frames++;
      if (S.winDark) break;
    }
    const g = D.game;
    if (g && g.feet) { S.steps = g.feet.n; S.stumble = g.feet.stumble; }
    return { ...S, run: undefined, t: g && g.time != null ? +g.time.toFixed(1) : null, vt: +(window.__vc.now / 1000).toFixed(1), zone: g ? g.zone : null, phase: g ? g.phase : null, x: g && +g.player.x.toFixed(1), z: g && +g.player.z.toFixed(1),
      story: D.story.kind, T: g && Object.fromEntries(pageKeys.map((k) => [k, g.T[k]])), hear: window.RissetAudio.CONST.GUARD_HEAR, errors: window.__vc.errors.slice(0, 5) };
  };
  /** 不操作、只讓時間走（等畫面、按鈕） */
  S.idle = (n) => { for (let i = 0; i < n; i++) window.__vc.tick(1 / 60); };
}

/** 報告候選版（feat-pack.js）和 PAGE_T 不同的規則開關。 */
const PATROL = { HUNT_NAV: false, HUNT_NAV_MUL: R.T.HUNT_NAV_MUL, HUNT_MASH_CAP: 0 };
export const PACK_T = { final: PATROL, safe: PATROL, low: PATROL, all: { HUNT_MASH_CAP: 2.5 }, expo: { HUNT_MASH_CAP: 2.5 }, jan8: { HUNT_MASH_CAP: 2.5 } };

/** flow-smoke 的 full 項。h＝flow-smoke 給的工具（open、rec、shot、close）。 */
export async function runFull(h, { sigma = 0.05, seed = 1, wallMs = 150000 } = {}) {
  const T = 'full', t0 = Date.now();
  if (h.overlap) wallMs *= 2;   // 畫面大、又一直截圖，慢很多
  // 發表入口的參數，加 lobby=1（自動化瀏覽器預設不開大廳）、nolock=1（不鎖滑鼠）
  // overlap：每半秒看一次畫面文字有沒有疊在一起；要用真的畫面大小，也不帶 clean=1（發表用的收起會少掉換版按鈕）
  const page = await h.open(T, 'map=final&art=3&aid=on&lobby=1&nolock=1' + (h.overlap ? '' : '&clean=1') + (h.pack ? '&pack=' + h.pack : '') + (h.query ? '&' + h.query : ''), { init: installClock, viewport: h.overlap || { width: 640, height: 360 } });
  const keys = new URLSearchParams(h.query || '').get('keys'), [fl, fr] = keys === 'sd' ? ['KeyS', 'KeyD'] : ['KeyD', 'KeyF'];   // ?keys=sd：S 左腳、D 右腳
  await page.evaluate(installDriver, { feet: [fl, fr], worldSrc: makeFeetWorld.toString(), botSrc: makeBot.toString(), blSrc: forBotLevel.toString(), sigma, seed, renderEvery: RENDER_EVERY, pageKeys: [...Object.keys(PAGE_T), 'HUNT_MASH_CAP'] });
  await page.evaluate(() => window.__full.idle(60));
  const torches = await page.evaluate(() => document.querySelectorAll('.lbTorches .torch').length);
  await page.keyboard.press('Enter');
  let s = null, z0 = -1, far = '', farAt = 0;
  const hit = {}, scan = () => page.evaluate(([f, sel]) => new Function('return ' + f)()(sel), [overlaps.toString(), SEL]);
  while (Date.now() - t0 < wallMs) {
    s = await page.evaluate((n) => window.__full.run(n), CHUNK);
    if (s.zone !== z0) { z0 = s.zone; await h.shot(page, 'full-第' + z0 + '區'); }
    if (h.overlap) {
      let found = await scan();
      if (found.some((o) => !hit[o.k])) { await new Promise((r) => setTimeout(r, 700)); found = await scan(); }   // 淡入淡出走真的時間，等它停了再算
      for (const o of found) if (!hit[o.k]) { hit[o.k] = `第 ${s.zone} 區 ${s.vt} 秒 ${o.k}：${o.d}`; await h.shot(page, 'full-疊字-' + Object.keys(hit).length); }
    }
    const at = [s.zones.length, s.fails.length, s.phase, s.story].join();
    if (at !== far) { far = at; farAt = s.vt; }
    if (s.vt - farAt > STALL_S) break;
    if (s.winDark || s.fails.length >= MAX_FAILS || s.vt > MAX_GAME_S) break;
  }
  const where = `停在第 ${s.zone} 區 (${s.x}, ${s.z})、${s.phase}、字卡 ${s.story || '沒開'}`;
  h.rec(T, '大廳 Enter → 序字卡 → 腹中校準', torches > 0 && s.cards.some((c) => c.startsWith('prologue')) && s.calib ? 'pass' : 'fail', `看到的字卡：${s.cards.join('、')}`);
  h.rec(T, `按 ${fl[3]}、${fr[3]} 走完七區`, new Set(s.zones.filter((z) => z >= 1)).size === 7 ? 'pass' : 'fail', `走過 ${s.zones.join('→')}；${fl[3]} ${s.keys[fl] || 0} 下、${fr[3]} ${s.keys[fr] || 0} 下`);
  const want = { ...PAGE_T, ...(PACK_T[h.pack] || {}) }, diff = Object.keys(want).filter((k) => !s.T || s.T[k] !== want[k]);
  h.rec(T, '左右腳沒有踩錯', s.steps >= 10 && s.stumble <= s.steps * 0.1 ? 'pass' : 'fail', `最後一命走 ${s.steps} 步、同一腳連踩 ${s.stumble} 次（一個腳鍵壞掉就會變多）`);
  h.rec(T, '整關跑的是定案的預設', !diff.length && s.hear === 2 ? 'pass' : 'fail', diff.length ? '和 PAGE_T 不同：' + diff.map((k) => `${k}＝${s.T && s.T[k]}（應為 ${want[k]}）`).join('、') : `${Object.keys(want).length} 個規則開關都對、衛兵腳步聲第 ${s.hear} 檔（應為 2 中）`);
  h.rec(T, '城門打開、過關', s.wonAt != null ? 'pass' : 'fail', s.wonAt != null ? `遊戲時間 ${s.wonAt} 秒，被抓 ${s.fails.length} 次${s.fails.length ? '（' + s.fails.map((f) => '第 ' + f.zone + ' 區 ' + f.code).join('、') + '）' : ''}` : where + `；被抓 ${s.fails.length} 次 ${JSON.stringify(s.fails.slice(-4))}`);
  h.rec(T, '過關後：終字卡 → 過關畫面 → 轉黑', s.winShown && s.winDark && s.cards.some((c) => c.startsWith('outro')) ? 'pass' : 'fail', where);
  if (h.overlap) {
    const fresh = Object.keys(hit).filter((k) => !KNOWN[k]), known = Object.keys(hit).filter((k) => KNOWN[k]);
    h.rec(T, `畫面文字沒有疊在一起（${h.overlap.width}×${h.overlap.height}）`, fresh.length ? 'fail' : 'pass', fresh.map((k) => hit[k]).join('；'));
    for (const k of known) h.rec(T, '等決定的疊字', 'info', hit[k]);
  }
  await page.evaluate(() => window.__full.idle(120));
  await new Promise((r) => setTimeout(r, 2500));   // 轉黑是 CSS 動畫，走真的時間
  await h.shot(page, 'full-過關');
  if (s.winDark) {
    await page.evaluate(() => { document.getElementById('btnAgain').click(); window.__full.idle(30); });
    const again = await page.evaluate(() => ({ win: !document.getElementById('win').hidden, belly: !!(window.TroyDebug.game && window.TroyDebug.game.phase !== 'win'), zone: window.TroyDebug.game && window.TroyDebug.game.zone }));
    h.rec(T, '「再玩一次」重新開局', !again.win && again.belly && again.zone <= 1 ? 'pass' : 'fail', JSON.stringify(again));
  }
  page.__errors.push(...await page.evaluate(() => window.__vc.errors));
  h.rec(T, '花的時間', 'info', `${((Date.now() - t0) / 1000).toFixed(0)} 秒跑完遊戲裡 ${s.vt} 秒`);
  await h.close(T, page);
}

/** flow-smoke 的 keys 項：每一套按鍵都在真頁面按一遍。衛兵先移走，只看按鍵有沒有接對。 */
const LAYOUTS = [
  { q: '', name: '沒帶參數（預設甲）', feet: ['KeyD', 'KeyF'], label: 'D F' },
  { q: 'left', name: '甲 left', feet: ['KeyD', 'KeyF'], label: 'D F' },
  { q: 'mouse', name: '乙 mouse', feet: ['Mouse0', 'Mouse2'], label: '左鍵 右鍵' },
  { q: 'kbd', name: '丙 kbd', feet: ['KeyF', 'KeyJ'], label: 'F J', turn: true },
  { q: 'fj', name: '舊 fj', feet: ['KeyF', 'KeyJ'], label: 'F J' },
  { q: 'fit', name: '配順 fit', feet: ['KeyD', 'KeyF'], label: 'D F', skip: ['KeyK'] },   // K＝換按鍵配置，會重新載入頁面
  { q: 'sd', name: '四指 sd', feet: ['KeyS', 'KeyD'], label: 'S D', skip: ['KeyK'] },
  { q: 'dfas', name: '四指 dfas', feet: ['KeyD', 'KeyF'], label: 'D F', skip: ['KeyK'] },
  { q: 'xyz', name: '亂填 xyz（要回到甲）', feet: ['KeyD', 'KeyF'], label: 'D F' },
];
export async function runKeys(h) {
  const T = 'keys', ALLKEYS = ['KeyD', 'KeyF', 'KeyJ', 'KeyA', 'KeyK', 'Mouse0', 'Mouse2'];
  for (const L of LAYOUTS) {
    const page = await h.open(T, 'map=final&art=3&clean=1&story=0&horse=0&startZone=3&mute=1&nolock=1&go=1' + (L.q ? '&keys=' + L.q : ''), { init: installClock, viewport: { width: 640, height: 360 } });
    const tick = (n) => page.evaluate((k) => { for (let i = 0; i < k; i++) window.__vc.tick(1 / 60); }, n);
    const press = async (c, on) => { if (c.startsWith('Mouse')) await page.mouse[on ? 'down' : 'up']({ button: c === 'Mouse0' ? 'left' : 'right' }); else await page.keyboard[on ? 'down' : 'up'](c); };
    const hit = async (c, wait = 30) => { await press(c, true); await tick(2); await press(c, false); await tick(wait); };
    const st = () => page.evaluate(() => { const D = window.TroyDebug, g = D.game, P = g.player; return { phase: g.phase, n: g.feet.n, bad: g.feet.stumble, x: P.x, z: P.z, br: !!P.breathing, yaw: D.V.yaw, dash: window.__dash || 0, foot: g.feet.last }; });
    await tick(60);
    const ready = await page.evaluate(() => {
      const D = window.TroyDebug, g = D.game; if (!g || g.phase !== 'play') return false;
      D.renderer.render = () => {};                                         // 這項只看按鍵，不算圖
      for (const q of g.guards) { q.state = 'down'; q.active = false; }
      const cue = D.audio.cue; D.audio.cue = function (n) { if (n === 'dash' || n === 'dash_miss') window.__dash = (window.__dash || 0) + 1; return cue.apply(this, arguments); };
      return true;
    });
    if (!ready) { h.rec(T, L.name + '：開局', 'fail'); await h.close(T, page); continue; }
    await page.mouse.move(320, 180);
    const bad = [], note = (ok, m) => { if (!ok) bad.push(m); };
    let a = await st(), b;
    for (let i = 0; i < 4; i++) { await hit(L.feet[i % 2]); b = await st(); note(b.foot === 'LR'[i % 2], `第 ${i + 1} 下應該是${i % 2 ? '右' : '左'}腳，規則收到 ${b.foot}`); }
    note(b.n - a.n === 4 && b.bad === a.bad, `輪流踩 4 下，規則算 ${b.n - a.n} 步、踩錯腳 ${b.bad - a.bad} 次`);
    const moved = Math.hypot(b.x - a.x, b.z - a.z); note(moved > 1.5, `踩 4 下只走 ${moved.toFixed(2)} 公尺`);
    for (const c of ALLKEYS.filter((k) => !L.feet.includes(k) && !(L.skip || []).includes(k))) { a = await st(); await hit(c, 40); b = await st(); note(b.n === a.n, `${c} 不是這套的腳鍵卻踩了一步`); note(Math.hypot(b.x - a.x, b.z - a.z) < 0.01, `按 ${c} 竟然移動了`); }
    a = await st(); await page.keyboard.down('ArrowUp'); await tick(60); await page.keyboard.up('ArrowUp'); b = await st(); note(b.n === a.n && Math.hypot(b.x - a.x, b.z - a.z) < 0.01, '按住 ↑ 自己走了（左右腳時方向鍵只管方向）');
    await page.keyboard.down('Space'); await tick(20); b = await st(); note(b.br, '空白鍵沒有屏息'); await page.keyboard.up('Space'); await tick(30);
    await press('Mouse2', true); await tick(20); b = await st(); await press('Mouse2', false); await tick(30); note(b.br === (L.q !== 'mouse'), L.q === 'mouse' ? '右鍵是右腳，卻也屏息了' : '右鍵沒有屏息');
    if (L.turn) for (const [c, s] of [['KeyD', 1], ['KeyK', -1]]) { a = await st(); await page.keyboard.down(c); await tick(30); await page.keyboard.up(c); b = await st(); note(Math.sign(b.yaw - a.yaw) === s && Math.abs(b.yaw - a.yaw) > 0.5, `${c} 沒有轉頭`); }
    await tick(60); a = await st(); await press(L.feet[0], true); await press(L.feet[1], true); await tick(2); await press(L.feet[0], false); await press(L.feet[1], false); await tick(30); b = await st(); note(b.dash > a.dash, '兩腳一起按沒有變成衝刺');
    const text = await page.evaluate(() => (document.getElementById('feetKeys') || {}).textContent || ''); note(text.startsWith(L.label + ' '), `左下角說明寫「${text}」`);
    h.rec(T, L.name, bad.length ? 'fail' : 'pass', bad.length ? bad.join('；') : `${L.label} 輪流踩 4 下走 ${moved.toFixed(1)} 公尺；一起按＝衝刺；其他鍵不會走`);
    page.__errors.push(...await page.evaluate(() => window.__vc.errors));
    await h.close(T, page);
  }
}
