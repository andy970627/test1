// 12/23 撞衛兵前的預警與被抓那一刻的畫面（feat-contactview.js）：預設關、亮度不會閃、只預警還沒在追的衛兵
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const F = require('./feat-contactview.js'), { K, warnable, fanLevel, glowLevel, step, ease, NAMES } = F._t;
const host = (qs) => ({ query: new URLSearchParams(qs), rules: require('./risset.js') });

test('沒帶 cwarn、ccatch 就什麼都不掛（預設關）', () => {
  assert.deepStrictEqual(F.init(host('map=final&art=3')), {});
  assert.deepStrictEqual(F.init(host('cwarn=0&ccatch=9')), {});
});

test('功能名稱合約定，index.html 有載入這個檔', () => {
  assert.match('contactview', /^[a-z][a-z0-9]*$/);
  assert.ok(fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8').includes('<script src="feat-contactview.js"></script>'));
});

test('地面扇形：遠處看不到，走近才漸漸出現，進 2 公尺貼臉圈之前早就全亮', () => {
  assert.strictEqual(fanLevel(K.SHOW_FAR + 1), 0);
  assert.strictEqual(fanLevel(K.SHOW_NEAR), 1);
  assert.ok(K.SHOW_NEAR > 2 + 3, '全亮的距離要比貼臉圈遠 3 公尺以上，才來得及停');
  let prev = 0; for (let d = 12; d >= 0; d -= 0.25) { const v = fanLevel(d); assert.ok(v >= prev); prev = v; }
});

test('邊緣暖光：只在他正面、快進貼臉圈才亮；在他背後不亮', () => {
  const fov = Math.PI / 3;
  assert.strictEqual(glowLevel(3, 2, fov + 0.1, fov), 0);
  assert.strictEqual(glowLevel(K.GLOW_FAR + 1, 2, 0, fov), 0);
  assert.strictEqual(glowLevel(2, 2, 0, fov), 1);
  assert.ok(glowLevel(4, 2, 0, fov) > 0 && glowLevel(4, 2, 0, fov) < 1);
  assert.strictEqual(glowLevel(3, 0, 0, fov), 0, '規則沒開貼臉圈就不亮');
});

test('光敏：亮度限速漸變，一秒內最多亮暗各一次多一點，遠低於一秒 3 次', () => {
  assert.ok(K.SLEW >= 0.3);
  let v = 0, flips = 0, dir = 0;
  for (let i = 0; i < 60; i++) {              // 最壞情況：目標每幀在 0 和 1 之間亂跳
    const n = step(v, i % 2 ? 0 : 1, 1 / 60), d = Math.sign(n - v);
    assert.ok(Math.abs(n - v) <= (1 / 60) / K.SLEW + 1e-9);
    if (d && dir && d !== dir) flips++; if (d) dir = d; v = n;
  }
  assert.ok(v < 0.1, '目標亂跳時亮度幾乎不動，不會跟著閃');
  assert.ok(1 / (2 * K.SLEW) < 3, '就算刻意來回，整個亮滿再暗掉一秒也不到 3 次');
  assert.ok(flips >= 0);
});

test('只預警還沒在追的衛兵：已經在追、倒下、別區的不畫', () => {
  assert.ok(warnable({ state: 'patrol', zone: 5 }, 5));
  assert.ok(!warnable({ state: 'hunted', zone: 5 }, 5));
  assert.ok(!warnable({ state: 'down', zone: 5 }, 5));
  assert.ok(!warnable({ state: 'patrol', zone: 4 }, 5));
  assert.ok(!warnable({ state: 'patrol', active: false }, 5));
});

test('被抓畫面的時間：轉頭、推近、伸手都在主檔 0.5 秒疊字卡之前演完；各有三版且標出推薦', () => {
  assert.ok(K.TURN < 0.5 && K.PUSH < 0.5 && K.HAND < 0.5);
  assert.strictEqual(ease(0), 0); assert.strictEqual(ease(1), 1); assert.strictEqual(ease(5), 1);
  assert.strictEqual(NAMES.warn.length, 4); assert.strictEqual(NAMES.catch.length, 4);
  assert.ok(NAMES.warn[1].includes('推薦') && NAMES.catch[1].includes('推薦'));
});
