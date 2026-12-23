#!/usr/bin/env node
/* 整關示範影片：逐格錄，畫面和聲音都算出來的，電腦多慢都不會頓（12/23，左右腳版）
 *
 *   node tools/full-run-video/record.mjs --out /tmp/run                    # 1080p30，輸出 /tmp/run/full.mp4
 *   node tools/full-run-video/record.mjs --out /tmp/run --scout            # 只跑不錄，每秒抽一張小圖
 *   其他：--seed 1  --sigma 0.05  --q "map=final&art=3&gate=hits"  --from 秒 --to 秒（只錄一段）  --w 1920 --h 1080
 *
 * 做法：
 *   時鐘　performance.now、rAF、計時器、CSS 動畫、大廳影片全部跟同一個虛擬時鐘，規則每秒 60 步，每 2 步存一張。
 *   聲音　遊戲拿到的 AudioContext 換成 OfflineAudioContext，每一步算 1/60 秒就停下來等遊戲排下一批聲音，
 *         所以聲音和畫面同一把尺，沒有錄音時的跳格（舊的 record.mjs 即時錄或暫停錄都會小跳）。
 *   玩家　tools/telemetry/feet-player.js，真的按 D、F、空白鍵、E；視角用 playtest-recorder 的 human-cam 平滑。
 * 遊戲檔不改。校準（calib=0）跳過，因為影片裡沒有人在敲。
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { installDriver, driverArgs } from '../flow-full.mjs';
import { humanCam } from '../playtest-recorder/lib/human-cam.mjs';

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const SCOUT = argv.includes('--scout'), OUT = path.resolve(opt('out', 'full-run')), FR = path.join(OUT, 'fr');
const W = +opt('w', SCOUT ? 640 : 1920), H = +opt('h', SCOUT ? 360 : 1080), FROM = +opt('from', 0), TO = +opt('to', 1e9), MAX_S = 300;
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { chromium } = createRequire(import.meta.url)('playwright');
fs.rmSync(FR, { recursive: true, force: true }); fs.mkdirSync(FR, { recursive: true });

function installClock(maxS) {
  let now = 0, id = 1, ctx = null; const raf = new Map(), timers = new Map(), EPOCH = Date.now(), realTimeout = window.setTimeout.bind(window);
  performance.now = () => now; Date.now = () => EPOCH + now;
  window.requestAnimationFrame = (f) => { raf.set(id, f); return id++; };
  window.cancelAnimationFrame = (i) => raf.delete(i);
  const add = (every) => (f, ms, ...a) => { const w = Math.max(0, +ms || 0); timers.set(id, { f, a, at: now + w, every: every ? Math.max(1, w) : 0 }); return id++; };
  window.setTimeout = add(false); window.setInterval = add(true);
  window.clearTimeout = window.clearInterval = (i) => { timers.delete(i); };
  window.Worker = undefined;   // audio.js 的 Worker 計時走牆上時間，拿掉就改用上面的 setInterval
  let s = 20261224; Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const P = OfflineAudioContext.prototype, V = window.__vc = { errors: [], audioAt: null, get now() { return now; } };
  window.AudioContext = window.webkitAudioContext = function () {
    ctx = new OfflineAudioContext(2, 48000 * maxS, 48000);
    const def = (k, v) => Object.defineProperty(ctx, k, { configurable: true, ...v });
    def('state', { get: () => 'running' }); def('outputLatency', { get: () => 0 }); def('baseLatency', { get: () => 0 });
    for (const k of ['suspend', 'resume', 'close']) def(k, { value: () => Promise.resolve() });
    V.audioAt = now; V.ready = P.suspend.call(ctx, 0); V.wav = P.startRendering.call(ctx);
    return ctx;
  };
  const anims = new WeakMap(), vids = new WeakMap();
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () { if (this.tagName !== 'VIDEO') return play.call(this); if (!vids.has(this)) vids.set(this, now); return Promise.resolve(); };
  V.tick = async (dt) => {
    now += dt * 1000;
    if (ctx) { await V.ready; const p = P.suspend.call(ctx, (now - V.audioAt) / 1000); P.resume.call(ctx); await p; }
    const run = (f, a) => { try { f(...a); } catch (e) { V.errors.push(String((e && e.stack) || e).split('\n').slice(0, 3).join(' ')); } };
    for (const [i, t] of [...timers]) if (t.at <= now && timers.has(i)) { if (t.every) t.at += t.every; else timers.delete(i); if (typeof t.f === 'function') run(t.f, t.a); }
    const q = [...raf.values()]; raf.clear(); for (const f of q) run(f, [now]);
    for (const a of document.getAnimations()) {
      if (!anims.has(a)) { anims.set(a, now); a.pause(); }
      const t = now - anims.get(a), end = a.effect ? a.effect.getComputedTiming().endTime : 0;
      try { if (t >= end) a.finish(); else a.currentTime = t; } catch (e) { /* 目標已移除 */ }
    }
  };
  // 存圖前：大廳影片拉到對的時間
  V.videos = async () => { for (const v of document.querySelectorAll('video')) {
    if (v.autoplay && !vids.has(v)) vids.set(v, now); if (!vids.has(v) || !(v.duration > 0) || !v.offsetParent) continue;
    v.pause(); const t = (now - vids.get(v)) / 1000, to = v.loop ? t % v.duration : Math.min(t, v.duration - 0.02);
    if (Math.abs(v.currentTime - to) < 0.004) continue;
    await new Promise((r) => { v.addEventListener('seeked', r, { once: true }); realTimeout(r, 1500); v.currentTime = to; });
  } };
  V.sound = async (sec) => {   // 把剩下的算完，回傳需要的長度
    P.resume.call(ctx); const b = await V.wav, n = Math.round(sec * 48000), L = b.getChannelData(0), R = b.getChannelData(1), z = new Int16Array(n * 2);
    const c = (x) => Math.max(-32768, Math.min(32767, Math.round(x * 32767)));
    let peak = 0; for (let i = 0; i < n; i++) { z[2 * i] = c(L[i]); z[2 * i + 1] = c(R[i]); peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i])); }
    V.pcm = new Uint8Array(z.buffer); return { bytes: V.pcm.length, peak };
  };
  V.part = (a, b) => { let o = ''; const u = V.pcm.subarray(a, b); for (let i = 0; i < u.length; i += 32768) o += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(o); };
}

const Q = opt('q', 'map=final&art=3&gate=hits'), t0 = Date.now(), errors = [];
const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', '--use-angle=swiftshader'] });
const p = await b.newPage({ viewport: { width: W, height: H } });
p.on('pageerror', (e) => errors.push(String(e.message || e)));
await p.addInitScript(installClock, MAX_S);
await p.goto(pathToFileURL(path.join(REPO, 'prototypes/troy-prologue/index.html')).href + `?${Q}&lobby=1&nolock=1&calib=0&a3res=full`);
await p.waitForFunction(() => window.TroyDebug, null, { timeout: 90000, polling: 200 });
await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(3000);
await p.evaluate(installDriver, driverArgs({ sigma: +opt('sigma', 0.05), seed: +opt('seed', 1), renderEvery: 1, cardWait: 1e9 }));
await p.evaluate(humanCam, { seed: +opt('seed', 1), los: true });
await p.evaluate(() => {   // 不存圖的那一步不送顯示卡，但視角照樣往前算
  const D = TroyDebug, R = D.renderer, real = R.render; window.__draw = true;
  R.render = function (sc, cam) { if (window.__draw) return real.apply(this, arguments); if (sc === D.scene && !R.getRenderTarget()) sc.onBeforeRender(R, sc, cam); };
});
let outro = null;
const log = [], every = SCOUT ? 60 : 2; let step = 0, n = 0, dark = null, shot = 0;
const LOBBY = 4;   // 大廳停幾秒才按 Enter
for (;;) {
  if (step === LOBBY * 60) await p.evaluate(() => { for (const t of ['keydown', 'keyup']) document.body.dispatchEvent(new KeyboardEvent(t, { key: 'Enter', code: 'Enter', bubbles: true })); });
  const t = (step + 1) / 60, draw = (step + 1) % every === 0 && t >= FROM && t < TO;
  const s = await p.evaluate(async ([drive, draw]) => {
    if (drive) __full.act(); window.__draw = draw; await __vc.tick(1 / 60); if (draw) await __vc.videos();
    const g = TroyDebug.game, P = g && g.player; return { z: g ? g.zone : null, ph: g ? g.phase : null, x: P && +P.x.toFixed(2), zz: P && +P.z.toFixed(2), st: TroyDebug.story.kind, h: g && g.hunted ? 1 : 0, cam: __humanCam.yaw == null ? null : +__humanCam.yaw.toFixed(4), bl: g && g.cycle && g.cycle.blind ? 1 : 0, dark: document.getElementById('win').classList.contains('dark') && !document.getElementById('win').hidden, fails: __full.fails.length };
  }, [step > LOBBY * 60 + 30, draw]);
  step++;
  if (s.st === 'outro' && outro == null) outro = step;
  if (outro != null && step === outro + 330) await p.evaluate(() => { for (const t of ['keydown', 'keyup']) document.body.dispatchEvent(new KeyboardEvent(t, { key: ' ', code: 'Space', bubbles: true })); });   // 結尾字卡停 5.5 秒再翻
  if (step % 30 === 0) log.push({ t, ...s });
  if (draw) { await p.screenshot({ path: path.join(FR, String(shot++).padStart(5, '0') + '.jpg'), type: 'jpeg', quality: SCOUT ? 80 : 95 }); if (shot % 300 === 0) console.log(`${t.toFixed(0)} 秒，第 ${s.z} 區，${((Date.now() - t0) / 1000).toFixed(0)} 秒`); }
  if (s.dark && dark == null) dark = t;
  if ((dark != null && t > dark + 5) || t >= TO || t > MAX_S - 1) break;
}
const T = step / 60, vc = await p.evaluate(() => ({ at: __vc.audioAt, errors: __vc.errors, zones: __full.zones, fails: __full.fails, keys: __full.keys }));
fs.writeFileSync(path.join(OUT, 'log.json'), JSON.stringify({ T, dark, Q, errors, ...vc, log }, null, 1));
const snd = await p.evaluate((sec) => __vc.sound(sec), T - vc.at / 1000), pcm = [];
for (let i = 0; i < snd.bytes; i += 3e6) pcm.push(Buffer.from(await p.evaluate(([a, b]) => __vc.part(a, b), [i, Math.min(snd.bytes, i + 3e6)]), 'base64'));
fs.writeFileSync(path.join(OUT, 'sound.pcm'), Buffer.concat(pcm)); await b.close();
console.log(`長 ${T.toFixed(1)} 秒、${shot} 張、走過 ${vc.zones.join('→')}、被抓 ${vc.fails.length} 次、錯誤 ${errors.length + vc.errors.length}、聲音峰值 ${snd.peak.toFixed(2)}、花 ${((Date.now() - t0) / 1000).toFixed(0)} 秒`);
if (errors.length + vc.errors.length) console.log([...errors, ...vc.errors].slice(0, 5).join('\n'));
if (!SCOUT) {
  const off = vc.at / 1000 - FROM;   // 聲音從開局那一刻起；只錄一段時對到那一段
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', '30', '-i', path.join(FR, '%05d.jpg'), ...(off < 0 ? ['-ss', String(-off)] : ['-itsoffset', String(off)]), '-f', 's16le', '-ar', '48000', '-ac', '2', '-i', path.join(OUT, 'sound.pcm'),
    '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p', '-vf', 'scale=in_range=pc:in_color_matrix=bt601:out_range=tv:out_color_matrix=bt709', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-af', 'volume=-1.5dB', '-c:a', 'aac', '-b:a', '192k', '-t', String(shot / 30), '-movflags', '+faststart', path.join(OUT, 'full.mp4')]);
}
