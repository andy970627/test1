'use strict';
// 2027-01-01 使用者：月亮先拿掉（風格差太多），程式留著，?moon=1 叫回；場景亮度不動
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
test('月亮預設不顯示，?moon=1 才出現，沒有別處把它打開', () => {
  assert.match(html, /moon\.visible = URLQ\.get\('moon'\) === '1';/);
  assert.equal((html.match(/\bmoon\.visible\s*=/g) || []).length, 1);
});
test('月光的方向光亮度沒動', () => { assert.match(html, /new THREE\.DirectionalLight\(0x8a9cd0, \.35\)/); });
