#!/usr/bin/env node
/* 班展版檢查（12/25）：用模擬手把（覆寫 navigator.getGamepads）從大廳玩到失敗畫面，查提示有沒有換成手把、選單能不能操作、閒置有沒有回大廳
 *   node tools/expo-check.mjs [--out 資料夾] [--site dist/trojan-expo/game]
 * 模擬手把不等於真手把：震動、延遲、藍牙要另外用實機測。
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const opt = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(opt('out', 'out/expo-check')), SITE = opt('site', '');
fs.mkdirSync(OUT, { recursive: true });
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.resolve(SITE || 'prototypes');
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.png': 'image/png', '.webm': 'video/webm', '.mp4': 'video/mp4' };
const server = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': TYPE[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const base = SITE ? pathToFileURL(ROOT).href : 'http://127.0.0.1:' + server.address().port;

const browser = await chromium.launch({ args: ['--mute-audio', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
const errors = []; page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error' && !/404|ERR_/.test(m.text())) errors.push(m.text()); });
await page.addInitScript(() => {
  // 量喇叭前最後一段的音量（12/27）；焦點、分頁狀態可以從外面改
  const c0 = AudioNode.prototype.connect; let an = null; window.__away = null;
  AudioNode.prototype.connect = function (d, ...a) { if (d instanceof AudioDestinationNode && this.context instanceof AudioContext) { if (!an || an.context !== this.context) { an = this.context.createAnalyser(); an.fftSize = 8192; } c0.call(this, an); } return c0.call(this, d, ...a); };
  window.__peak = () => { if (!an || an.context.state !== 'running') return 0; const f = new Float32Array(8192); an.getFloatTimeDomainData(f); let m = 0; for (const v of f) m = Math.max(m, Math.abs(v)); return m; };
  const focus0 = document.hasFocus.bind(document); document.hasFocus = () => (window.__away ? false : focus0());
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.__away === 'tab' });
  const P = { index: 0, id: '模擬手把', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), on: true };
  window.__pad = P; navigator.getGamepads = () => (P.on ? [P] : []);
  // Playwright 的 evaluate 會被瀏覽器當成使用者點過頁面，所以「有沒有點過」改成自己記真的點擊
  let act = false; for (const t of ['mousedown', 'keydown']) window.addEventListener(t, e => { if (e.isTrusted) act = true; }, true);
  Object.defineProperty(navigator, 'userActivation', { get: () => ({ hasBeenActive: act, isActive: act }) });
});
const results = []; const check = (name, ok, more = '') => { results.push(!!ok); console.log((ok ? '通過 ' : '失敗 ') + name + (more ? '：' + more : '')); };
const wait = ms => page.waitForTimeout(ms);
const down = (i, v = true) => page.evaluate(([i, v]) => { const b = window.__pad.buttons[i]; b.pressed = v; b.value = v ? 1 : 0; }, [i, v]);
const tap = async (i, ms = 90) => { await down(i); await wait(ms); await down(i, false); await wait(ms); };
const axes = a => page.evaluate(a => { window.__pad.axes = a; }, a);
/** ms 毫秒內喇叭的最大音量 */
const peak = async (ms = 2500) => { let m = 0; const t = Date.now(); while (Date.now() - t < ms) { m = Math.max(m, await page.evaluate(() => window.__peak())); await wait(60); } return m; };
const goAway = how => page.evaluate(how => { window.__away = how; window.dispatchEvent(new Event(how ? 'blur' : 'focus')); document.dispatchEvent(new Event('visibilitychange')); }, how);
const shot = n => page.screenshot({ path: path.join(OUT, n + '.png') });
const until = async (f, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await page.evaluate(f)) return true; await wait(150); } return false; };
// 「鎖住滑鼠」那句：無頭瀏覽器鎖不了滑鼠才會出現，不算
/** 畫面上看得到的字；bad＝還寫著鍵盤鍵名的 */
const texts = () => page.evaluate(() => {
  const out = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) { const n = w.currentNode, el = n.parentElement, t = n.data.trim(); if (!t || el.closest('script,style,option,#padNote')) continue; if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue; const r = document.createRange(); r.selectNodeContents(n); if (![...r.getClientRects()].some(b => b.width > 1 && b.bottom > 0 && b.top < innerHeight)) continue; out.push(t); }
  return out;
});
const BAD = /空白鍵|左鍵|右鍵|滑鼠|鍵盤|(^|[^A-Za-z0-9])(D|F|E|Z|A S|D F|Q|Esc|Enter|Alt)([^A-Za-z0-9]|$)/;
const clean = async name => { const t = await texts(), bad = t.filter(x => BAD.test(x) && !/手把和鍵盤都能玩|點一下畫面就開始|鎖住滑鼠/.test(x)); check(name + '：沒有殘留鍵盤鍵名', !bad.length, bad.join('｜')); };

const url = base + '/' + (SITE ? 'troy-prologue/index.html?pack=expo&' : 'expo.html?') + 'lobby=1&idle=' + opt('idle', '0');
await page.goto(url);
check('大廳出現', await until(() => { const r = document.querySelector('.lbTorches'); return r && r.offsetParent; }));
check('大廳只有三支火把（沒有工坊）', await page.evaluate(() => document.querySelectorAll('.torch').length) === 3);
await wait(1500);
await tap(0); await wait(300);
check('還沒點過頁面：手把按了不開始，提示先點一下', await page.evaluate(() => !window.TroyDebug.game && !document.getElementById('padNote').hidden));
await shot('01-先點一下');
await page.mouse.click(640, 80); await wait(400);
await tap(15); await wait(200);
check('用手把後提示換成手把', await page.evaluate(() => document.documentElement.classList.contains('padUI')));
await clean('大廳'); await shot('02-大廳');
await tap(0); await wait(400); await clean('操作'); await shot('03-操作');
await tap(1); await wait(300);
check('圈關掉面板', await page.evaluate(() => !document.querySelector('.lbPanel:not([hidden])')));
await tap(15); await tap(0); await wait(400); await clean('設定'); await shot('04-設定');
// 移到「操作提示」改成鍵盤，再改回來
await page.evaluate(() => { document.getElementById('oPrompt').focus(); });
for (let i = 0; i < 8 && !(await page.evaluate(() => document.querySelector('.padFocus')?.id === 'oPrompt')); i++) await tap(13);
await tap(15); check('手動改成鍵盤滑鼠：提示馬上換回鍵盤', await page.evaluate(() => document.getElementById('oPrompt').value === 'kbd' && !document.documentElement.classList.contains('padUI')));
await shot('05-設定改鍵盤'); await tap(14); check('改回自動', await page.evaluate(() => document.getElementById('oPrompt').value === 'auto'));
await tap(1); await tap(15); await wait(200);
await tap(0);   // 開始
check('手把開始遊戲', await until(() => !!window.TroyDebug.game));
let cards = 0;
for (let i = 0; i < 60; i++) {
  const s = await page.evaluate(() => { const d = window.TroyDebug; return { story: d.story.kind, cam: d.cam.active, calib: d.calib.open, step: d.intro.step, basics: window.TroyFeatures.basics.api.active() }; });
  if (s.story) { if (!cards++) { await wait(700); await clean('故事字卡'); await shot('06-字卡'); } await tap(0); }
  else if (s.cam) await tap(0);
  else if (s.calib) { await wait(500); await clean('校準'); await shot('07-校準'); await tap(1); }
  else if (s.basics) break;
  await wait(400);
}
check('走到基本操作引導', await page.evaluate(() => window.TroyFeatures.basics.api.active()));
await wait(600); await clean('基本操作引導'); await shot('08-基本操作');
const yaw0 = await page.evaluate(() => window.TroyDebug.V.yaw); await axes([0, 0, 1, 0]); await wait(500); await axes([0, 0, -1, 0]); await wait(900); await axes([0, 0, 0, 0]);
check('右搖桿轉頭', Math.abs(await page.evaluate(() => window.TroyDebug.V.yaw) - yaw0) > .05);
await wait(2600); await clean('引導第 2 步'); await shot('09-引導左腳');
await tap(3); await wait(500);
check('三角略過引導', await page.evaluate(() => !window.TroyFeatures.basics.api.active()));
await wait(1500); await clean('練習清單'); await shot('10-練習清單');
await down(4); await down(5); await wait(120); await down(4, false); await down(5, false); await wait(400);
await page.keyboard.press('KeyD'); await wait(300); check('碰鍵盤：提示換回鍵盤', !(await page.evaluate(() => document.documentElement.classList.contains('padUI')))); await shot('11-同畫面鍵盤');
await tap(4); await wait(200); check('再碰手把：又換回手把', await page.evaluate(() => document.documentElement.classList.contains('padUI')));
await tap(9); await wait(500);
check('Options 暫停', await page.evaluate(() => !document.getElementById('pause').hidden)); await clean('暫停'); await shot('12-暫停');
await tap(1); await wait(500); check('圈繼續', await page.evaluate(() => document.getElementById('pause').hidden));
check('手把開關暫停時沒有跳出「不讓遊戲鎖住滑鼠」', !(await texts()).some(t => /鎖住滑鼠/.test(t)));
await page.evaluate(() => { window.__pad.on = false; window.dispatchEvent(new Event('gamepaddisconnected')); }); await wait(500);
check('手把斷線：自動暫停、有說明、提示換回鍵盤', await page.evaluate(() => !document.getElementById('pause').hidden && !document.getElementById('padNote').hidden && !document.documentElement.classList.contains('padUI'))); await shot('13-斷線');
await page.evaluate(() => { window.__pad.on = true; }); await tap(4); check('接回來：說明收掉', await page.evaluate(() => document.getElementById('padNote').hidden));
await tap(1); await wait(300);
// 12/26 按鍵提示統一：鍵盤版每個畫面的鍵名都在鍵帽裡、沒有「（Esc）」這種寫法；「跟著敲」用走路的兩顆鍵
{
  const p2 = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage(); p2.on('pageerror', e => errors.push(String(e)));
  const bare = () => p2.evaluate(() => { const o = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const n = w.currentNode, e = n.parentElement, t = n.data.trim(); if (!t || e.closest('script,style,option,dl.keys,kbd,.k,.bs-key') || !e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue; if (/空白鍵|左鍵|（Esc|（R）|(^|[^A-Za-z0-9])([ADEFSZR]|Esc|Enter)([^A-Za-z0-9]|$)/.test(t)) o.push(t); } return o; });
  const tidy = async n => { const b = await bare(); check('鍵盤版 ' + n + '：鍵名都在鍵帽裡', !b.length, b.join('｜')); };
  await p2.goto(url); await p2.waitForTimeout(2500); await p2.mouse.click(640, 60); await p2.waitForTimeout(300); await tidy('大廳'); await p2.keyboard.press('Enter');
  let story = false, calib = false, taps = -1;
  for (let i = 0; i < 120; i++) {
    const s = await p2.evaluate(() => { const d = window.TroyDebug; return { story: d.story.kind, calib: d.calib.open, phase: d.calib.phase, basics: !!d.game && window.TroyFeatures.basics.api.active() }; });
    if (s.story) { if (!story) { story = true; await p2.waitForTimeout(600); await tidy('字卡'); } await p2.keyboard.press('Enter'); }
    else if (s.calib && s.phase === 'listen' && !calib) { calib = true; await tidy('跟著敲'); await p2.keyboard.press('KeyD'); await p2.keyboard.press('KeyF'); await p2.keyboard.press('Space'); taps = await p2.evaluate(() => window.TroyDebug.calib.taps.length); await p2.keyboard.press('Escape'); }
    else if (s.basics) break;
    await p2.waitForTimeout(250);
  }
  check('跟著敲：D、F、空白鍵都收得到', taps === 3, String(taps));
  await p2.waitForTimeout(800); await tidy('基本操作引導'); await p2.keyboard.press('Enter'); await p2.waitForTimeout(1500); await tidy('練習清單');
  await p2.keyboard.press('KeyP'); await p2.waitForTimeout(500); await tidy('暫停'); await p2.close();
}
// 閒置：直接叫展場模式回大廳，看第二位是不是從頭來
await page.evaluate(() => { const g = window.TroyDebug.game; window.TroyDebug.trim.seen.x = 1; document.getElementById('oSynthVol').value = '0.3'; window.TroyFeatures.booth.api.reset(); });
await wait(1500);
check('回大廳：遊戲收掉、教過的提示清空、音量還原、校準重來', await page.evaluate(() => { const d = window.TroyDebug, r = document.querySelector('.lbTorches'); return !d.game && !!r.offsetParent && !Object.keys(d.trim.seen).length && document.getElementById('oSynthVol').value === '1' && !d.calib.done; }));
await shot('14-回大廳');
await tap(0); check('第二位訪客能直接用手把開始', await until(() => !!window.TroyDebug.game));
check('第二位看得到故事字卡或鏡頭動畫', await until(() => window.TroyDebug.story.kind || window.TroyDebug.cam.active));
{ const a = await peak(1500); await goAway('tab'); await wait(300); const b = await peak(1500), run = await page.evaluate(() => window.TroyDebug.actx.state); await goAway(null); await wait(200); const c = await peak(1500);
  check('字卡播到一半切到別的分頁：靜音，回來恢復', a > 0 && b === 0 && c > 0, [a, b, c].map(v => v.toExponential(1)).join('、') + '，音訊時鐘 ' + run); }
await wait(1000); await page.evaluate(() => window.TroyFeatures.booth.api.reset()); await wait(1200);
check('字卡／鏡頭動畫中途也能回大廳', await page.evaluate(() => { const d = window.TroyDebug; return !d.game && !d.story.kind && !d.cam.active && document.getElementById('story').hidden && !!document.querySelector('.lbTorches').offsetParent; })); await shot('15-中途回大廳');

// 12/25 第二輪檢查找到的：大廳停在上一位選的火把、點正中央打開「操作」、兩支手把、非標準手把
const torch = () => page.evaluate(() => [...document.querySelectorAll('.torch')].findIndex(t => t.classList.contains('on')));
await tap(15); await tap(0); await wait(300); await page.evaluate(() => window.TroyFeatures.booth.api.reset()); await wait(300);
check('上一位停在「操作」面板：回大廳後選回「開始」', await torch() === 0 && await page.evaluate(() => !document.querySelector('.lbPanel:not([hidden])')));
await tap(15); await page.evaluate(() => { window.__pad.on = false; window.dispatchEvent(new Event('gamepaddisconnected')); }); await wait(300);
check('大廳斷線：有說明', await page.evaluate(() => !document.getElementById('padNote').hidden));
await page.keyboard.press('ArrowLeft'); await wait(200);
check('大廳按鍵盤：說明收掉、提示換回鍵盤', await page.evaluate(() => document.getElementById('padNote').hidden && !document.documentElement.classList.contains('padUI')));
await page.evaluate(() => { window.__pad.on = true; });
await page.goto(url); await until(() => { const r = document.querySelector('.lbTorches'); return r && r.offsetParent; }); await wait(800);
await page.mouse.move(600, 300); await page.mouse.click(640, 360); await wait(400);
check('開頁後第一下點在正中央：不打開面板，仍選「開始」', await torch() === 0 && await page.evaluate(() => !document.querySelector('.lbPanel:not([hidden])')));
await tap(0); check('接著按叉就開始', await until(() => !!window.TroyDebug.game)); await until(() => !!window.TroyDebug.story.kind);
await wait(500); await axes([1, 0, 0, 0]); await wait(300); await axes([0, 0, 0, 0]); await wait(300);
check('字卡：推左搖桿不會翻頁', await page.evaluate(() => window.TroyDebug.story.kind && window.TroyDebug.story.i === 0) );
await page.goto(base + '/' + (SITE ? 'troy-prologue/index.html?pack=expo&' : 'expo.html?') + 'startZone=3&go=1&idle=0'); await page.mouse.click(640, 300); await wait(1500);
await tap(4); await wait(1000);
await page.evaluate(() => { const P = window.__pad, Q = window.__pad2 = { ...P, index: 1, id: '第二支', buttons: P.buttons.map(() => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0] }; navigator.getGamepads = () => [P.on ? P : null, Q]; }); await wait(300);
await down(6); await wait(1300); await page.evaluate(() => { window.__pad2.buttons[4].pressed = true; }); await wait(200);
check('正在屏息時別支手把按一下：不打斷', await page.evaluate(() => window.TroyFeatures.pad.usedAt < performance.now() - 1200));
await page.evaluate(() => { window.__pad2.buttons[4].pressed = false; }); await down(6, false); await wait(1200);
await page.evaluate(() => { window.__pad2.buttons[9].pressed = true; }); await wait(150); await page.evaluate(() => { window.__pad2.buttons[9].pressed = false; }); await wait(300);
check('第二支手把按下去就換它', await page.evaluate(() => !document.getElementById('pause').hidden));
await page.evaluate(() => { const P = window.__pad; P.mapping = ''; P.id = 'DualSense Wireless Controller (Vendor: 054c)'; P.axes = [0, 0, 0, -1, -1, 0, 0, 0, 0, 1.28]; navigator.getGamepads = () => [P]; }); await page.keyboard.press('KeyP'); await wait(400);
const pitch0 = await page.evaluate(() => window.TroyDebug.V.pitch); await wait(1500);
check('沒整理過的 PS 手把：放著不動鏡頭不會自己抬', Math.abs(await page.evaluate(() => window.TroyDebug.V.pitch) - pitch0) < .02);
await tap(9); await wait(300); check('沒整理過的 PS 手把：Options 還是暫停', await page.evaluate(() => !document.getElementById('pause').hidden)); await tap(1); await wait(300);
check('沒整理過的 PS 手把：叉（1 號鈕）＝選「繼續」', await page.evaluate(() => document.getElementById('pause').hidden));

// 遊戲中的提示與失敗畫面：從第 3 區直接開
const from = SITE ? 'troy-prologue/index.html?pack=expo&' : 'expo.html?';
await page.goto(base + '/' + from + 'startZone=3&go=1&idle=4'); await page.mouse.click(640, 300); await wait(1500); await tap(4);
await wait(1500); await clean('第 3 區'); await shot('16-第3區');
const bump = () => page.evaluate(() => { const g = window.TroyDebug.game, q = g.guards[0]; g.player.x = q.x + Math.sin(q.yaw || 0) * -1; g.player.z = q.z + Math.cos(q.yaw || 0) * -1; });   // 站到衛兵面前
const failed = await (async () => { for (let i = 0; i < 80; i++) { if (await page.evaluate(() => !document.getElementById('fail').hidden)) return true; await bump(); await tap(4 + (i % 2)); } return false; })();
check('撞衛兵後出現失敗畫面', failed); if (failed) { await wait(900); await clean('失敗畫面'); await shot('17-失敗'); await wait(1200);
  { const m = await peak(4000); check('被抓後停住的畫面全靜', m === 0, m.toExponential(1)); }
  await tap(0); await wait(900); check('叉＝從這一區重來', await page.evaluate(() => document.getElementById('fail').hidden && window.TroyDebug.game.phase === 'play')); }
{
  const heard = async () => { const m = await peak(); return m > .01; }, still = async () => { await wait(300); const m = await peak(); return m === 0; };
  await tap(4); check('重來後聲音恢復', await heard());
  await goAway('window'); check('切到別的視窗：靜音', await still());
  await tap(4); await tap(5); await wait(200); check('視窗沒焦點但手把還在按：有聲音', await heard());
  await goAway(null); await tap(4); check('回到視窗：有聲音', await heard());
  await goAway('tab');
  check('遊玩中切到別的分頁：靜音而且暫停', await still() && await page.evaluate(() => !document.getElementById('pause').hidden));
  await goAway(null); await tap(1); await tap(4); check('回到分頁、按繼續：有聲音', await heard());
}
check('不動 4 秒後出現倒數', await until(() => !document.getElementById('boothNote').hidden, 9000)); await shot('18-倒數');
await tap(4); check('動一下倒數就收掉', await until(() => document.getElementById('boothNote').hidden, 2000));
check('再不動就回大廳', await until(() => !window.TroyDebug.game, 24000));
await wait(700); check('回到大廳後不再倒數', await page.evaluate(() => document.getElementById('boothNote').hidden)); await shot('19-閒置回大廳');
check('直接開某一區之後，下一位從頭玩', !(await page.evaluate(() => location.search)).includes('startZone'));
check('沒有程式錯誤', !errors.length, errors.slice(0, 3).join('｜'));
console.log(`${results.filter(Boolean).length}／${results.length} 項通過，截圖在 ${OUT}`);
await browser.close(); server.close(); process.exit(results.every(Boolean) ? 0 : 1);
