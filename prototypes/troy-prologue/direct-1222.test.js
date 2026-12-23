// 12/22 支援：?direct=1 直接進要測的段落（試玩總入口的按鈕用）。
//   畫面畫出任何東西之前（index.html 第一段程式）就認出參數：舊開始頁、火把大廳不畫，開局前整面黑底；
//   載入完直接開局、序（開場字卡）略過（&prologue=1 保留）；開局後拿掉黑底，之後回開始頁照常。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const lobby = fs.readFileSync(path.join(__dirname, 'feat-lobby.js'), 'utf8');

const early = html.slice(0, html.indexOf('</script>'));
const re = (() => { const m = /if \(!(\/.+?\/)\.test\(s\) && !(\/.+?\/)\.test\(h\)\) return;/.exec(early); return m && [eval(m[1]), eval(m[2])]; })();

test('直接進段落：判斷寫在頁面最前面（任何畫面元素和其他程式之前）', () => {
  assert.ok(html.startsWith('<title>'), '打包外殼要求開頭是 <title>');
  assert.ok(early.includes('odDirect'), '第一段程式就是直接進段落的判斷');
  assert.ok(html.indexOf('odDirect') < html.indexOf('<div'), '在任何 div 之前');
  assert.match(early, /#intro,html\.odDirect \.feat-lobby\{display:none!important\}/);
  assert.match(early, /body:not\(\.playing\)::before\{[^}]*background:#000/);
});

test('直接進段落：網址參數和總入口的 #q= 寫法都認得，其他參數不誤認', () => {
  assert.ok(re, '找得到判斷式');
  const [rs, rh] = re;
  assert.ok(rs.test('?direct=1'));
  assert.ok(rs.test('?map=final&direct=1&startZone=3'));
  assert.ok(!rs.test('?direct=10'));
  assert.ok(!rs.test('?indirect=1'));
  assert.ok(rh.test(decodeURIComponent('#q=map%3Dfinal%26direct%3D1%26startZone%3D3')));
  assert.ok(rh.test('#q=direct=1'));
  assert.ok(!rh.test('#q=map=final&indirect=1'));
});

test('直接進段落：大廳不開、載入完直接開局、序略過（&prologue=1 保留）、開局後拿掉黑底', () => {
  assert.match(lobby, /q\.has\('lab'\) \|\| q\.get\('direct'\) === '1' \|\| q\.get\('from'\) === 'test'\)\) return \{\};/);
  assert.match(html, /const DIRECT_Q = URLQ\.get\('direct'\) === '1';/);
  assert.match(html, /const DIRECT_SKIP_PROLOGUE = DIRECT_Q && URLQ\.get\('prologue'\) !== '1';/);
  assert.match(html, /if \(\(URLQ\.get\('go'\) === '1' \|\| DIRECT_Q\) && !\$\('btnStart'\)\.disabled\)/);
  const sft = html.slice(html.indexOf('function startFromTop()'), html.indexOf('const STORY_CARDS'));
  assert.ok(sft.indexOf("classList.remove('odDirect')") >= 0, '開局拿掉黑底');
  assert.ok(sft.indexOf('if (DIRECT_SKIP_PROLOGUE) INTRO.seen = true;') < sft.indexOf("storyShow('prologue'"), '序之前就標成看過');
  assert.match(sft, /if \(!INTRO_NEW\) \{ if \(!DIRECT_SKIP_PROLOGUE\) storyShow\('intro'\); \}/);
});
