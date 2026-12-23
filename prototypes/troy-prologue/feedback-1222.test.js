// 12/22 支援：Andy 試玩回饋——左右腳改預設、上馬月光圈、追殺時提示換太快。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');

test('左右腳當預設：整關、短展示開；試驗場不開（?ctl=feet 才開）；?ctl=old 退回', () => {
  const m = /const FEET_Q = (.+);/.exec(html); assert.ok(m);
  const on = (qs) => { const URLQ = new URLSearchParams(qs); return Function('URLQ', 'return ' + m[1])(URLQ); };
  assert.equal(on(''), true); assert.equal(on('map=demo'), true);
  assert.equal(on('ctl=old'), false); assert.equal(on('lab=walk'), false); assert.equal(on('lab=walk&ctl=feet'), true); assert.equal(on('moves=0'), false);
});

test('按鍵說明跟著換成 F J：大廳、暫停頁、短展示字卡、提示短句', () => {
  assert.match(html, /\{ L: 'F', R: 'J', pair: 'F J', chord: 'F＋J' \};/, '預設鍵名表（12/22 按鍵試玩版：字都讀 KL）');
  assert.match(html, /dt0\.innerHTML = KL_KBD\(KL\.pair\) \+ ' ' \+ \(KL\.how \|\| '輪流按'\) \+ '・'/);
  assert.match(html, /kl\.innerHTML = '<span>' \+ KL_KBD\(KL\.pair\) \+ ' ' \+ \(KL\.how \|\| '輪流踩'\) \+ '＝走/);
  assert.match(html, /FEET_Q \? \[KL\.pair, \(KL\.how \|\| '輪流按'\) \+ '＝走/);
  assert.match(html, /step: \(\) => FEET_Q \? \[KL\.pair \+ ' ' \+ \(KL\.how \|\| '輪流按'\) \+ '，每一下踩在鼓點上'/);
  assert.match(html, /const KEY_RE = new RegExp\('\(' \+ KL\.chord \+ '\|' \+ KL\.pair \+ '\|/, 'F J 也框成鍵帽');
});

test('追殺時提示不再一閃就過：準星圈的字不跟著拍子換、被追時按鍵不提早換、提早換至少 2.5 秒', () => {
  assert.doesNotMatch(html, /text = hit \? '現在按一下'/);
  assert.doesNotMatch(html, /text = hit \? '鼓點：起步不出聲'/);
  assert.match(html, /HINT_SKIP = 2500/);
  assert.match(html, /function skipHint\(\) \{[^\n]*\n  if \(game && game\.hunted\) return;/);
});

test('上馬：落地點有月光圈（只變大小），能回去時出「按 E 爬回木馬」，每幀都有呼叫', () => {
  assert.match(html, /function horseReturnFrame\(now\)/);
  assert.match(html, /keyText\(HRET\.tip, '按 E 爬回木馬，再練一次'\)/);
  assert.match(html, /HRET\.tip\.hidden = !\(near && typeof g\.canReturnHorse === 'function' && g\.canReturnHorse\(\)\)/);
  assert.match(html, /doorFrame\(performance\.now\(\) \/ 1000\); horseReturnFrame\(performance\.now\(\) \/ 1000\);/);
  const LV = require('./level-troy-final.js');
  assert.ok(LV.horse && LV.horse.drop, '期末地圖有落地點');
});

test('第一區牆面亮暗移動：陶瓶畫的牆上火光亮度固定，不再跟著玩家速度起落；?wallfire=old 退回', () => {
  assert.match(html, /const WALLFIRE_OLD = URLQ\.get\('wallfire'\) === 'old';/);
  assert.match(html, /const fmT = WALLFIRE_OLD \? fireMul : 1;\n  A3\.fm = A3\.fm == null \? fmT : A3\.fm \+ \(fmT - A3\.fm\)/);
});
