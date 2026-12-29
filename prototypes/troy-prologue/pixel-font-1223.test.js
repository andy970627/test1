// 遊戲外頁面的像素字（?pixelfont=1，12/23）：預設不載入、授權檔齊、字級落在網格上、字的涵蓋。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const P = path.join(__dirname, '..');
const V = path.join(__dirname, 'vendor/pixel');
const read = f => fs.readFileSync(path.join(P, f), 'utf8');

test('三個入口頁和大廳都要 ?pixelfont=1 才載入，沒有直接寫死的引用', () => {
  for (const f of ['index.html', 'switch.html', 'showcase.html', 'troy-prologue/feat-lobby.js']) {
    const lines = read(f).split('\n').filter(l => l.includes('pixel-font'));
    assert.strictEqual(lines.length, 1, f);
    assert.match(lines[0], /get\('pixelfont'\) === '1'/, f);
  }
  assert.ok(!/vendor\/pixel|Troy Pixel/.test(read('troy-prologue/index.html')), '遊戲主檔不該用到像素字');
  assert.ok(!/vendor\/pixel|Troy Pixel/.test(read('ui-tokens.css')));
});

test('CSS 只在開關的 class 底下生效，大廳規則只碰 .feat-lobby', () => {
  const css = fs.readFileSync(path.join(V, 'pixel-font.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/@font-face\s*{[^}]*}/, '');
  const sels = [...css.matchAll(/([^{}]+){/g)].map(m => m[1].trim()).filter(s => !s.startsWith('@media'));
  assert.ok(sels.length > 10);
  for (const s of sels) {
    assert.match(s, /^\.pxf-(page|lobby)/, s);
    if (s.startsWith('.pxf-lobby')) assert.match(s, /^\.pxf-lobby \.feat-lobby/, s);
  }
});

test('字體檔附 OFL 授權，檔名與 CSS 名稱不用保留名稱，大小在 100 KB 內', () => {
  assert.match(fs.readFileSync(path.join(V, 'OFL.txt'), 'utf8'), /SIL OPEN FONT LICENSE Version 1\.1/);
  const css = fs.readFileSync(path.join(V, 'pixel-font.css'), 'utf8');
  for (const m of css.matchAll(/font-family:\s*([^;]+);/g)) assert.ok(!/Cubic|俐方體/.test(m[1]), m[1]);
  const f = fs.readFileSync(path.join(V, 'troy-pixel-12.woff2'));
  assert.strictEqual(f.toString('latin1', 0, 4), 'wOF2');
  assert.ok(f.length < 100 * 1024, String(f.length));
});

test('字級一律落在實體像素 12 的倍數，而且不小於 12px', () => {
  const root = { classList: { add() {} }, style: { setProperty() {} } };
  const w = { devicePixelRatio: 2, addEventListener() {} };
  vm.runInNewContext(fs.readFileSync(path.join(V, 'pixel-font.js'), 'utf8'), {
    window: w, URL, location: { href: 'http://x/', origin: 'http://x' },
    document: { currentScript: { src: 'http://x/v/pixel-font.js', dataset: {} }, documentElement: root, head: { appendChild() {} }, createElement: () => ({}), addEventListener() {} },
  });
  for (const dpr of [1, 1.25, 1.5, 2, 3]) for (const s of [12, 14, 16, 20, 28, 44, 64]) {
    const px = w.TroyPixelFont.snap(s, dpr), n = px * dpr / 12;
    assert.ok(Math.abs(n - Math.round(n)) < 1e-6, `${s}@${dpr} → ${px}`);
    assert.ok(px >= 12 - 1e-6 && px <= s + 12 / dpr, `${s}@${dpr} → ${px}`);
  }
});

test('字的涵蓋：切字當下沒有缺字；之後新增的字列出來提醒重切', t => {
  const c = JSON.parse(fs.readFileSync(path.join(V, 'coverage.json'), 'utf8'));
  assert.strictEqual(c.missing, '');
  const have = new Set(c.have);
  const miss = [...new Set(c.src.map(read).join(''))].filter(ch => ch.codePointAt(0) >= 0xa0 && !have.has(ch));
  // 開關預設關，缺的字會退回思源黑體，所以只提醒、不擋別人改字；改成預設開之前要重切到 0 個
  t.diagnostic(miss.length ? `要重跑 make-pixel-font.py，新字：${miss.join('')}` : '全部涵蓋');
});
