// 12/25 整關重跑找到的疊字：版面約定不要被改回去（實際有沒有疊，用 tools/flow-smoke.mjs 的截圖看）
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');

test('左下角腳步說明：放不下就在「・」後面折行，不壓到中間的提示', () => {
  const html = read('index.html'), css = html.match(/^#feetKeys \{[^}]*\}/m)[0];
  assert.doesNotMatch(css, /nowrap/);
  assert.match(css, /max-width: max\(198px, 50vw - 398px\)/);
  assert.match(html, /^#feetKeys span \{ display: inline-block; \}/m);
  assert.match(html, /say\.split\(\/\(\?<=・\)\/\)/);
});

test('「一步一步踩」放在提示列和城門進度條上面', () => {
  assert.match(read('feat-alertdir.js'), /bottom:max\(17%,124px\)/);
});

test('換版按鈕看得到時旁白往下讓；基本引導卡片開著時收起倒數和 E 鍵', () => {
  assert.match(read('feat-pack.js'), /body:has\(#packBar:not\(\[hidden\]\)\) #msgs/);
  assert.match(read('feat-basics.js'), /body:has\(\.bs-card:not\(\[hidden\]\)\) :is\(#stepRing, \.feat-etip \.et\)/);
});
