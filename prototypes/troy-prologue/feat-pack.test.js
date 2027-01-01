// 12/24 報告候選版：四版各開了哪些、網址自己帶的參數優先、遊戲頁最先載入。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PACKS, apply } = require('./feat-pack.js');
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
const got = (s) => Object.fromEntries(new URLSearchParams(apply(s)));

test('保底只動大圈；低風險多格子傳聲與 E 鍵半透明；衛兵繞路、連按上限、換按鍵只在全部融合', () => {
  assert.deepEqual(got('?pack=final'), { pack: 'final', ring: 'old', sv: '0', etipkill: 'on', nav: 'patrol', keys: 'left', ltorch: 'old' });
  assert.deepEqual(got('?pack=safe'), { pack: 'safe', ring: 'fit', sv: '0', etipkill: 'on', nav: 'patrol', keys: 'left' });
  assert.deepEqual(got('?pack=low'), { pack: 'low', ring: 'fit', sv: 'b', etipkill: 'glow', nav: 'patrol', keys: 'left' });
  assert.deepEqual(got('?pack=all'), { pack: 'all', ring: 'fit', sv: 'b', etipkill: 'glow', nav: 'soft', huntcap: '2.5', keys: 'fit', shortdrum: 'on', basics: '1' });
});
test('網址自己帶的參數優先；沒帶或亂填 pack 就不動', () => {
  assert.equal(got('?pack=all&keys=left&huntcap=0').keys, 'left');
  assert.equal(got('?pack=all&keys=left&huntcap=0').huntcap, '0');
  for (const s of ['', '?map=final', '?pack=xyz']) assert.equal(apply(s), null, s);
});
test('遊戲頁在讀任何參數之前就載入；入口頁四版都有連結', () => {
  const h = read('index.html'), at = h.indexOf('<script src="feat-pack.js"></script>');
  assert.ok(at > 0 && at < h.indexOf('window.TROY_Q ='), '要排在第一個讀參數的程式前面');
  const page = read('../report-1224.html');
  for (const k of Object.keys(PACKS)) { assert.match(page, new RegExp('pack=' + k + '"')); assert.ok(page.includes(PACKS[k].name), k); }
});
