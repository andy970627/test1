// 12/25 選單面板暫選版（?look=1，feat-look.js）：樣式不能漏到舊的畫面。
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, 'feat-look.js'), 'utf8');
test('沒帶 ?look 就不動畫面；樣式都限制在 html.lookNew 底下', () => {
  assert.match(src, /if \(q !== '1' && q !== 'old'\) return \{\};/);
  const css = src.split('const CSS = `')[1].split('`;')[0];
  for (const l of css.split('\n').filter((x) => x.trim() && !x.startsWith('#lookBtn'))) for (const rule of l.split('}').filter((x) => x.includes('{'))) assert.match(rule.trim(), /^html\.lookNew /);
});
