// tools/build-itch.mjs：頁面指向 troy-prologue/vendor/three.min.js 的本地路徑要換成站台的 lib/three.min.js，
// 打包站台沒有 troy-prologue 也不會出現「找不到檔案」的警告（佇列 build-itch-link-warning）。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const SCRIPT = path.join(__dirname, '..', 'build-itch.mjs');

function site(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'build-itch-'));
  for (const [rel, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), body);
  }
  return root;
}
// 警告走 stderr，一併收進來
function runAll(root) {
  const r = spawnSync(process.execPath, [SCRIPT, root], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout + r.stderr;
}

test('站台沒有 troy-prologue：../troy-prologue/vendor/three.min.js 換成 ../lib/three.min.js，不警告', () => {
  const root = site({
    'lib/three.min.js': '// three',
    'beggar-hall/index.html': '<script src="../troy-prologue/vendor/three.min.js"></script><script>window.THREE||document.write(\'<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"><\\/script>\')</script>',
    'odyssey-series/shore/index.html': '<script src="../../troy-prologue/vendor/three.min.js"></script>'
  });
  try {
    const log = runAll(root);
    assert.doesNotMatch(log, /找不到檔案/);
    const hall = fs.readFileSync(path.join(root, 'beggar-hall/index.html'), 'utf8');
    assert.match(hall, /src="\.\.\/lib\/three\.min\.js"/);
    assert.doesNotMatch(hall, /troy-prologue\/vendor/);
    const shore = fs.readFileSync(path.join(root, 'odyssey-series/shore/index.html'), 'utf8');
    assert.match(shore, /src="\.\.\/\.\.\/lib\/three\.min\.js"/);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('troy-prologue 自己的 vendor/three.min.js 也換成 ../lib/three.min.js；其他 vendor 檔不動', () => {
  const root = site({
    'lib/three.min.js': '// three',
    'troy-prologue/vendor/three.min.js': '// three',
    'troy-prologue/vendor/other.js': '// x',
    'troy-prologue/index.html': '<!doctype html><script src="vendor/three.min.js"></script><script src="vendor/other.js"></script>'
  });
  try {
    const log = runAll(root);
    assert.doesNotMatch(log, /找不到檔案/);
    const page = fs.readFileSync(path.join(root, 'troy-prologue/index.html'), 'utf8');
    assert.match(page, /src="\.\.\/lib\/three\.min\.js"/);
    assert.match(page, /src="vendor\/other\.js"/);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
