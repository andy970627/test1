'use strict';
// 12/22 拿掉舊開場頁、沒帶參數也是正式畫面（使用者 12月22日：進新開場前舊版開場會閃一下，直接拿掉）
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');

function troyQ(search) {
  const m = /window\.TROY_Q = (\(function \(\) \{[\s\S]*?\}\)\(\));/.exec(html);
  assert.ok(m, '找得到 TROY_Q');
  return Function('location', 'return ' + m[1])({ search });
}
const ma = s => { const q = troyQ(s); return [q.get('map'), q.get('art')]; };

test('沒帶參數（或參數被別的頁吃掉）＝正式畫面；別的參數照留', () => {
  assert.deepEqual(ma(''), ['final', '3']);
  assert.deepEqual(ma('?feedback=true'), ['final', '3']);
  assert.deepEqual(ma('?map=final'), ['final', '3']);
  assert.deepEqual(ma('?art=3'), ['final', '3']);
  assert.deepEqual(ma('?map=final&art=3&gate=hits'), ['final', '3']);
  assert.equal(troyQ('?report=1').get('report'), '1');
});
test('舊版對照、短展示、試驗場照網址自己帶的', () => {
  assert.deepEqual(ma('?map=old'), ['old', null]);
  assert.deepEqual(ma('?art=0'), [null, '0']);
  assert.deepEqual(ma('?map=final&art=0'), ['final', '0']);
  assert.deepEqual(ma('?map=demo'), ['demo', null]);
  assert.deepEqual(ma('?lab=gate'), [null, null]);
});
test('舊開場頁不在頁面裡；載入時只有黑底，起始面板預設收著', () => {
  for (const s of ['introStrip', 'introHead', 'preflight', '十年了。希臘大軍']) assert.ok(!html.includes(s), '不該再有 ' + s);
  assert.match(html, /<div class="screen" id="intro">\s*<div class="card dkBox" id="startBox" hidden>/);
  const box = html.slice(html.indexOf('id="startBox"'), html.indexOf('id="recDot"'));
  for (const id of ['labBrief', 'btnStart', 'telBox', 'optSlotIntro', 'surveySlotIntro']) assert.ok(box.includes('id="' + id + '"'), id + ' 還在（大廳、試驗場、自動測試要用）');
  assert.match(box, /<dl class="keys">/);
});
