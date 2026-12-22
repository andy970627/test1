// 12/20 支援：手感 A／C／D（Andy 決定，jerry 在支援頻道代為拍板）。index.html 沒有 node 能跑的畫面，
//   這裡抽出純函式來跑（loudestBeats），其餘做靜態檢查；鏡頭、圈、聲音的實際感覺要在 Mac 上看、聽。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const R = require('./risset.js');
const A = require('./audio.js');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const body = (name) => {
  const i = html.indexOf('function ' + name + '(');
  assert.ok(i >= 0, '找不到 ' + name);
  let d = 0, j = html.indexOf('{', i);
  for (let k = j; k < html.length; k++) { if (html[k] === '{') d++; else if (html[k] === '}' && --d === 0) return html.slice(i, k + 1); }
  throw new Error(name + ' 沒有結尾');
};
const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const fracM = html.match(/const FEEL_LOUD_FRAC = ([\d.]+);/);
// eslint-disable-next-line no-new-func
const loudestBeats = new Function('num', 'FEEL_LOUD_FRAC', body('loudestBeats') + '; return loudestBeats;')(num, +fracM[1]);

test('手感 C：只留最響那層的鼓點，每一個都還是規則會算「踩準」的拍（判定不變），兩拍至少隔 0.2 秒', () => {
  const g = R.createLevel({});
  let all = 0, kept = 0;
  for (let t0 = 0; t0 < 40; t0 += 0.37) {
    const bs = R.beatsBetween(t0, t0 + 1.6, g, { minGain: R.T.MASK_GAIN });
    const ks = loudestBeats(bs);
    all += bs.length; kept += ks.length;
    for (const b of ks) assert.ok(bs.includes(b), '留下的拍要來自規則的可聽拍');
    for (let i = 1; i < ks.length; i++) assert.ok(ks[i].t - ks[i - 1].t > 0.2 - 1e-9);
    if (bs.length) assert.ok(ks.length >= 1, '有拍就至少留一拍，圈才收得到底');
  }
  assert.ok(kept < all, '應該比全部可聽拍少（' + kept + ' / ' + all + '）');
});

test('手感 C：圈收到底只變粗、不換顏色（光敏安全），自己踩時套在畫面正中', () => {
  const s = body('stepRingFrame');
  assert.match(s, /classList\.toggle\('aim', FEEL_ON && !!P\.inCircle\)/);
  assert.match(s, /strokeStyle = FEEL_ON \? \(P\.inCircle \?/);
  assert.match(html, /#stepRing\.aim \{ top: 50%;/);
});

test('手感 A：鏡頭平滑追（有速度 V.vx／V.vz），換區、重來時速度歸零；按住走時頭的起伏跟步子', () => {
  const s = body('sync');
  assert.match(s, /V\.vx = 0; V\.vz = 0;/);
  assert.match(s, /else if \(FEEL_ON\)/);
  assert.match(s, /Math\.sin\(Math\.PI \* u\) \* \.03/);
});

test('手感 D：踩準是大圈往內收（r0 比 r1 大），踩歪的橘圈擴到規則的耳朵半徑，亂按更遠', () => {
  const s = body('walkEvent');
  assert.match(s, /ripple\(x, z, \.45, 0xd6cfc2, \.26, \.32, 2\.4\)/);
  assert.match(s, /MANUAL_STEP_R/);
  assert.match(s, /e\.mash \? Math\.max\(base, num\(T\.MANUAL_MASH_R/);
  assert.match(body('ripple'), /r0: r0 == null \? \.25 : r0/);
});

test('手感 D 聲音：踩準時鼓應一聲，比腳步響但遠小於出聲的腳步；?feel=0 會把它設成 0', () => {
  const C = A.CONST;
  assert.ok(C.STEP_ANSWER_GAIN > C.STEP_MASKED_GAIN && C.STEP_ANSWER_GAIN < C.STEP_LOUD_GAIN / 4, '低音要低調');
  const a = fs.readFileSync(path.join(__dirname, 'audio.js'), 'utf8');
  assert.match(a, /if \(C\.STEP_ANSWER_GAIN > 0\) tone\(cueBus/);
  assert.match(html, /if \(!FEEL_ON && AudioMod && AudioMod\.CONST\) AudioMod\.CONST\.STEP_ANSWER_GAIN = 0;/);
});
