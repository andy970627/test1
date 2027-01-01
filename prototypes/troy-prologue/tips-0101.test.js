'use strict';
// 2027-01-01 提示原則：各遊戲共通的操作（滑鼠看方向、往左右移動）不主動提示，按鍵表留著查
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8'), html = read('index.html');

test('左下角常駐說明：不寫轉頭；側移只有鍵盤留一行（A S 不是常見的 A D）', () => {
  const row = html.match(/for \(const \[k, t\] of (\[\[KL\.pair.*?\])\.filter\((.*?)\)\) \{ const s/);
  const make = all => new Function('KL', 'ACT_KEY', 'CROUCH_KEY', 'TIPS_ALL', `return ${row[1]}.filter(${row[2]})`)({ pair: 'D F', chord: 'D＋F' }, '左鍵', 'Z', all).map(x => x[1]);
  assert.deepEqual(make(false), ['輪流踩＝走', '大衝', '背刺', '側移', '蹲']);
  assert.match(html, /html\.padUI #feetKeys \.kbOnly \{ display: none !important; \}/); assert.match(html, /t === '側移' && !TIPS_ALL\) s\.className = 'kbOnly'/);
  assert.equal(make(true).length, 6);
});
test('練習清單拿掉側移、鎖滑鼠那句不教轉頭、手把與指路只說必要的', () => {
  assert.match(html, /else if \(FIT && !TIPS_ALL\) TEACH_ITEMS\.splice/);
  assert.match(html, /id="lockHint" hidden>點一下畫面</);
  assert.match(read('feat-newbie.js'), /get\('tips'\) === 'all' \? '，用滑鼠轉過去' : ''/);
  assert.match(read('feat-pad.js'), /L1 R1 輪流踩' \+ \(host\.query\.get\('tips'\) === 'all'/);
});
test('暫停頁與大廳的按鍵表照列，查得到', () => {
  assert.match(html, /<kbd>滑鼠<\/kbd> 轉頭/); assert.match(html, /<kbd>S<\/kbd> 側移/);
  const p = read('feat-padhint.js'); assert.match(p, /\['左搖桿', '側移'\]/); assert.match(p, /\['右搖桿', '轉頭'\]/);
});
