// 12/24 預告片當場演（feat-promo.js，?promo=1）：每個鏡頭在規則裡真的走到影片同一刻的狀態；不帶參數時什麼都不做。
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const R = require('./risset.js'), LV = require('./level-troy-final.js'), P = require('./feat-promo.js');
const base = R.createLevel({ level: R.resolveLevel(LV), T: { HORSE_MODE: true } }).level;
const apart = (a, b) => Math.abs((((a - b) % 1) + 1.5) % 1 - .5);
const got = P.CUTS.filter((c) => c.shot).map((c) => {
  const x = P.prepare(R, base, c), n = Math.round((c.end - c.at) * 60), r = { c, x, p0: x.p0, k0: x.k, hunted: x.g.hunted ? 0 : -1 };
  for (let i = 1; i <= n; i++) { P.step1(x); if (r.hunted < 0 && x.g.hunted) r.hunted = i; }
  return r;
});

test('時間表：從 0 秒接到 40 秒、順序往前、片名前最後一刀是黑', () => {
  assert.strictEqual(P.CUTS[0].at, 0);
  for (let i = 1; i < P.CUTS.length; i++) { assert.ok(P.CUTS[i].at > P.CUTS[i - 1].at); assert.strictEqual(P.CUTS[i - 1].end, P.CUTS[i].at); }
  const last = P.CUTS[P.CUTS.length - 1];
  assert.deepStrictEqual([last.shot, last.at, last.end], [null, P.TITLE_AT, P.END]);
  assert.strictEqual(P.cutAt(39.9), P.CUTS.length - 1);
});

test('換鏡頭不重蓋場景：每一局都用同一份關卡資料', () => {
  for (const r of got) assert.strictEqual(r.x.g.level, base, r.c.shot);
});

test('每個鏡頭都等得到開拍時機、演完還在玩、鼓的循環和影片同一刻（差 0.03 圈內）', () => {
  for (const r of got) {
    assert.ok(!r.x.late, r.c.shot + ' 等不到開拍');
    assert.strictEqual(r.x.g.phase, 'play', r.c.shot);
    assert.strictEqual(r.k0, Math.round(r.c.from * 60), r.c.shot);
    if (r.c.shot && P.SHOTS[r.c.shot].p0 != null) assert.ok(apart(r.p0, P.SHOTS[r.c.shot].p0) < .03, `${r.c.shot} 循環 ${r.p0.toFixed(3)}`);
  }
});

test('被發現的時刻和影片一樣：23 秒那刀一開始就被追，前面的潛行都沒被發現', () => {
  for (const r of got) {
    if (r.c.at < 23) assert.strictEqual(r.hunted, -1, `${r.c.at} 秒 ${r.c.shot} 不該被追`);
    if ([23, 24.5, 28.4].includes(r.c.at)) assert.strictEqual(r.hunted, 0, `${r.c.at} 秒 ${r.c.shot} 應該已經被追`);
  }
});

test('重演一次結果一樣（規則沒有亂數）', () => {
  const c = P.CUTS.find((k) => k.shot === 's10'), a = P.prepare(R, base, c), b = P.prepare(R, base, c);
  assert.deepStrictEqual([a.g.player.x, a.g.player.z, a.g.time], [b.g.player.x, b.g.player.z, b.g.time]);
});

test('預設關；聲音檔都在，換音檔只改 SOUND', () => {
  assert.deepStrictEqual(P.init({ query: new URLSearchParams('map=final') }), {});
  for (const k of P.SOUND.tracks) { const f = path.join(__dirname, k.src); assert.ok(fs.existsSync(f), k.src); assert.ok(fs.statSync(f).size < 2e6, '音檔太大'); }
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  assert.match(html, /<script src="feat-promo\.js"><\/script>/);
  assert.match(html, /if \(q\.get\('promo'\) === '1'\) for/, '只有 promo=1 才改網址預設');
});
