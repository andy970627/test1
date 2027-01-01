'use strict';
// 節奏對準與踩歪分早晚（2027-01-01）：規則的 off、畫面讀的時間、暫停頁的重新校準與難度
const test = require('node:test'), assert = require('node:assert');
const fs = require('node:fs'), path = require('node:path');
const Rules = require('./risset.js');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const newGame = () => Rules.createLevel({});

test('stepOffOf：對著最近的響拍，晚了是正、早了是負，剛好是 0', () => {
  const g = newGame(), K = g.T || Rules.T;
  const bs = Rules.loudestBeats(Rules.beatsBetween(5, 12, g, { minGain: K.MASK_GAIN }));
  const i = bs.findIndex((b, k) => k > 0 && k < bs.length - 1 && b.t - bs[k - 1].t > 0.3 && bs[k + 1].t - b.t > 0.3);
  assert.ok(i > 0, '找得到前後都空的一拍');
  const b = bs[i].t;
  for (const d of [-0.12, 0, 0.12]) assert.ok(Math.abs(Rules.stepOffOf(b + d, g) - d) < 1e-6, `差 ${d} 秒`);
});

test('踩歪的事件帶 off，且 off 不影響判定', () => {
  const src = fs.readFileSync(path.join(__dirname, 'risset.js'), 'utf8');
  assert.match(src, /strideStepNow\.mash = true; else if \(!masked\) strideStepNow\.off = stepOffOf/);
  assert.doesNotMatch(src, /if \([^)]*\.off\s*[<>]/, '規則裡沒有拿 off 當條件');
});

test('blindWindows 在聽到的時間為 0 延遲時和 cycle.blind 一致', () => {
  const g = newGame(); let n = 0;
  for (let i = 0; i < 1500; i++) {
    g.step(i / 60, {}); g.drain(); if (!g.cycle || g.phase !== 'play') continue;
    const t = g.time, w = Rules.blindWindows(t, t + 1e-6, g).some(x => t >= x.from && t < x.to);
    if (w !== !!g.cycle.blind) n++;
  }
  assert.ok(n <= 6, `不一致 ${n} 格`);
});

test('畫面的拍點提示不再直接讀沒扣延遲的時間', () => {
  assert.doesNotMatch(html, /visPhase\(audio \? audio\.now\(\) : 0\)/);
  assert.doesNotMatch(html, /nextBeat - audio\.now\(\)/);
  assert.match(html, /collectBeats\(heardT\(t\)\)/);
});

test('暫停頁有重新校準；難度收起來（沒有作用）', () => {
  assert.match(html, /id="btnCalib">重新校準</);
  assert.match(html, /const PAUSE_SET = \['oSynthVol', 'oPrompt', 'oAid', 'oMotion'\];/);
  for (const f of ['feat-lobby.js', 'feat-booth.js']) assert.doesNotMatch(fs.readFileSync(path.join(__dirname, f), 'utf8'), /'oMotion', 'oT'/);
});
