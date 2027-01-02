// 手勢圖原型：手指和鍵名要跟著按鍵設定走；「試玩版現在的」要和遊戲程式對得上
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const G = require('./guide.js');
test('試玩版：D 中指左腳、F 食指右腳、A S 是側移、拇指屏息', () => {
  const b = G.BINDINGS.fit;
  assert.equal(G.fingerOf(b, b.left), 'middle'); assert.equal(G.fingerOf(b, b.right), 'index');
  assert.equal(G.fingerOf(b, b.sideL), 'pinky'); assert.equal(G.fingerOf(b, b.sideR), 'ring'); assert.equal(G.fingerOf(b, b.breath), 'thumb');
});
test('和遊戲主檔一致：D F 是腳、A S 側移、空白鍵屏息', () => {
  const s = fs.readFileSync(path.join(__dirname, '../troy-prologue/index.html'), 'utf8');
  assert.match(s, /KEYS_Q === 'left' \|\| KEYS_Q === 'hit' \? \{ KeyD: 'L', KeyF: 'R' \}/);
  assert.match(s, /FIT && !ERGO && k\('KeyS'\)\) \? 1 : 0/); assert.match(s, /FIT && !ERGO && k\('KeyA'\)\) \? 1 : 0/);
  assert.match(s, /breath: \(!SPACE_FOOT && k\('Space'\)\)/);
});
test('換一套按鍵，手指跟著換；用到 W 就放 WASD', () => {
  const b = G.BINDINGS.sd; assert.equal(G.fingerOf(b, b.left), 'ring'); assert.equal(G.fingerOf(b, b.right), 'middle');
  assert.equal(G.restOf(G.BINDINGS.wasd), G.WASD); assert.equal(G.restOf(G.BINDINGS.fit), G.HOME);
});
