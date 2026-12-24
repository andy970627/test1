// 地圖規模測試頁：不碰遊戲、不出聲、不快速換景，每一種省法和每一項加大都真的有跑
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const page = fs.readFileSync(path.join(__dirname, 'stress.html'), 'utf8');

test('獨立頁：只載入 three.js，不載入遊戲程式，也沒有聲音', () => {
  assert.deepEqual([...page.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]), ['vendor/three.min.js']);
  assert.doesNotMatch(page, /AudioContext|<audio|<iframe/);
});

test('測試時畫面藏起來，縮圖一秒最多換一張', () => {
  assert.match(page, /#gl \{[^}]*opacity: 0/);
  assert.match(page, /performance\.now\(\) - lastShot < 1000\) return/);
});

test('六項加大、四種省法都在，而且一項比一項大', () => {
  const src = page.match(/const RAMPS = (\{[\s\S]*?\n  \});/)[1];
  const RAMPS = new Function('NOW', 'return ' + src)({ m2: 2700 });
  assert.deepEqual(Object.keys(RAMPS), ['area', 'objects', 'tris', 'lights', 'guards', 'far']);
  for (const k in RAMPS) for (const m of ['plain', 'all', 'lod']) { const a = RAMPS[k][m] || []; a.forEach((v, i) => assert.ok(i === 0 || v > a[i - 1], k + '.' + m)); }
  for (const s of ['merge: 1', 'lod: 1', 'chunk: 1', 'bg: 1']) assert.ok(page.includes('{ ' + s + ' }'), s);
});

test('同樣的街區每次都擺一樣，加密只會變多', () => {
  const src = page.match(/const rng = [\s\S]*?\n  const PAD = \.055;[\s\S]*?\n  const jarGeo/)[0].replace(/const jarGeo$/, '');
  const plan = new Function('CH', src + '; return plan;')(32);
  assert.deepEqual(plan(3, 5, 2), plan(3, 5, 2));
  assert.ok(plan(3, 5, 4).L.length > plan(3, 5, 2).L.length);
});
