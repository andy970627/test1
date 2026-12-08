// 12/08 #20：用到 three.js 的原型頁一律先載進版控的 vendor/three.min.js（離線、CDN 掛掉也能跑），找不到才退回 cdnjs。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const VENDOR = path.join(__dirname, 'vendor', 'three.min.js');
const PAGES = ['beggar-hall/index.html', 'bow-contest/index.html', 'odyssey-series/shore/index.html', 'odyssey-series/underworld/index.html', 'bow-risset/index.html', 'vengeance/index.html'];

test('12/08 #20：vendor/three.min.js 是真檔（不是 LFS 指標）', () => {
  const head = fs.readFileSync(VENDOR, 'utf8').slice(0, 200);
  assert.ok(fs.statSync(VENDOR).size > 500000, '大小像完整的 three.min.js');
  assert.ok(!head.startsWith('version https://git-lfs'), '不是 LFS 指標');
});

for (const rel of PAGES) {
  test(`12/08 #20：${rel} 先載本地 three.min.js，CDN 只當退路`, () => {
    const file = path.join(ROOT, rel);
    const html = fs.readFileSync(file, 'utf8');
    // document.write 裡的退路寫成 <\/script>，不算在這裡
    const srcs = [...html.matchAll(/<script\s+src="([^"]*three[^"]*\.js)"><\/script>/g)].map((m) => m[1]);
    assert.ok(srcs.length >= 1, '有載 three.js');
    assert.ok(!/^https?:/.test(srcs[0]), `第一個 three.js 是本地檔，不是 ${srcs[0]}`);
    assert.strictEqual(path.resolve(path.dirname(file), srcs[0]), VENDOR, '指到 troy-prologue/vendor/three.min.js');
    assert.ok(!srcs.some((s) => /cdnjs/.test(s)), '沒有直接用 <script src> 載 CDN');
    assert.match(html, /if \(!window\.THREE\) document\.write\('<script src="https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/three\.js\/r128\/three\.min\.js"><\\\/script>'\);/, '本地檔載不到才退回 CDN');
  });
}
