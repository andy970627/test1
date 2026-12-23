// 量順暢度的測試頁：結果帶的版本要能用工具查回提交，新設計的參數要傳得進遊戲
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const page = fs.readFileSync(path.join(__dirname, 'perf.html'), 'utf8');
const tool = fs.readFileSync(path.join(__dirname, '../../tools/perf-version.mjs'), 'utf8');

test('版本算法：測試頁和查版本的工具用同一套，改一邊要改兩邊', () => {
  const rx = (s) => s.match(/matchAll\((\/<script.*?\/g)\)/)[1];
  assert.equal(rx(page), rx(tool));
  for (const k of ['0x811c9dc5', '0x01000193', "parts.join('\\n').replace(/\\r/g, '')"]) { assert.ok(page.includes(k), '測試頁少了 ' + k); assert.ok(tool.includes(k), '工具少了 ' + k); }
});

test('版本：工具算得出 8 碼，而且改了任何一支遊戲程式就會變', async () => {
  const { versionOf, fromDisk } = await import('../../tools/perf-version.mjs');
  assert.match(fromDisk(), /^[0-9a-f]{8}$/);
  const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
  assert.equal(versionOf(read), fromDisk());
  assert.notEqual(versionOf((f) => read(f) + (f === 'risset.js' ? ' ' : '')), fromDisk());
});

test('新設計的開關會傳進遊戲，這一頁自己的和開局位置的不傳', () => {
  const src = page.match(/function extra\(\) \{[\s\S]*?\n  \}/)[0];
  const extra = new Function('Q', src + '; return extra();');
  assert.equal(extra(new URLSearchParams('auto=1&laps=5&speed=3&startZone=5&story=1&shortdrum=1&nav=old')), '&shortdrum=1&nav=old');
  assert.equal(extra(new URLSearchParams('auto=1&mute=1')), '');
});
