// 自動玩（?auto=1）：預設關、題目清單對得上、程式玩家的轉頭與屏息像真人、打包頁帶得到檔案。
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const R = require('./risset.js'), A = require('./feat-autoplay.js'), { DESIGNS, has } = require('./autoplay-designs.js');
const { makeFeetWorld } = require('./feet-player.js');
const L = R.resolveLevel(require('./level-troy-final.js'));
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');

test('遊戲頁沒帶 ?auto= 時不下載自動玩，帶了才載', () => {
  assert.ok(!/^<script src="feat-autoplay\.js"/m.test(html));
  assert.ok(/auto=/.test(html) && html.includes('feat-autoplay.js') && html.includes('autoplay-designs.js'));
  assert.ok(html.includes("FEAT.call('input', I)"));
});

test('題目清單：id 不重複、每題的示範動作都有、現在的版本剛好一個（或直接套用的那題沒有）', () => {
  const acts = A.makeActs(R, L), ids = DESIGNS.map((d) => d.id);
  assert.strictEqual(new Set(ids).size, ids.length);
  for (const d of DESIGNS) {
    assert.ok(typeof acts[d.act] === 'function', d.id + ' 的示範動作 ' + d.act);
    assert.ok(['pick', 'apply', 'done'].includes(d.kind));
    assert.ok(d.vers.filter((v) => v.base).length <= 2 && d.vers.filter((v) => v.rec).length <= 1, d.id);
    assert.strictEqual(new Set(d.vers.map((v) => v.q)).size, d.vers.length, d.id + ' 有兩版網址一樣');
    for (const v of d.vers) assert.ok(v.k && v.q.includes('map=final'));
  }
  assert.ok(has({ need: 'T.HUNT_NAV' }, { T: R.T }) && !has({ need: 'T.沒有這個' }, { T: R.T }) && !has({ need: '某功能' }, { feats: {} }));
});

test('轉頭：不超過最快轉速、不衝過頭；來回閃的方向不跟著甩', () => {
  let y = 0, v = 0, max = 0, top = 0;
  for (let i = 0; i < 180; i++) { const o = A.turnHead(y, v, 2, 1 / 60); max = Math.max(max, Math.abs(o.yaw - y) * 60); y = o.yaw; v = o.v; top = Math.max(top, y); }
  assert.ok(max <= 3.51, '最快 ' + max); assert.ok(Math.abs(y - 2) < 0.02, '停在 ' + y); assert.ok(top < 2.05, '衝過頭 ' + top);
  const s = {}; A.headTo(s, 0, 0);
  for (let t = 0; t < 5; t += 1 / 60) A.headTo(s, Math.floor(t * 5) % 2 ? 1.5 : 0, t);   // 每 0.2 秒換一次邊
  assert.strictEqual(s.yaw, 0);
  for (let t = 5; t < 6; t += 1 / 60) A.headTo(s, 1.5, t);
  assert.strictEqual(s.yaw, 1.5);
});

test('屏息：閃一下不按，按了至少撐 0.7 秒，踏步時放開', () => {
  const s = {}; let on = [];
  for (let t = 0; t < 3; t += 1 / 60) on.push(A.holdBreath(s, { breath: Math.floor(t * 10) % 2 === 0 }, t));
  assert.ok(on.every((x) => !x), '每 0.1 秒開關一次的不該按下去');
  const q = {}; let n = 0; for (let t = 0; t < 2; t += 1 / 60) n += A.holdBreath(q, { breath: t < 0.3 }, t) ? 1 / 60 : 0;
  assert.ok(n >= 0.65 && n < 0.85, '撐了 ' + n);
  assert.strictEqual(A.holdBreath({ brOn: 0 }, { breath: true, foot: 'L' }, 0.1), false);
});

test('一鍵換檔與兩指：把左右腳玩家換成拍鼓的輸入，走得動也幾乎都踩準', () => {
  if (!('TWO_LAYER_MODE' in R.T)) return;   // 這條分支還沒有雙指規則（PR 142）
  const base = makeFeetWorld(R, require('./bot.js').makeBot, L, require('./bot.js').forBotLevel(L));
  for (const one of [true, false]) {
    const g = R.createLevel({ t0: 1, seed: 7, level: L, startZone: 2, T: { ...require('./feet-player.js').PAGE_T, TWO_LAYER_MODE: true, TWO_LAYER_ONE: one } });
    const p = A.makeLayerPlayer(R, base(7, { sigma: 0.03, avoid: true, kill: true, waitP: 0.6 }), one), x = g.player.x, z = g.player.z;
    for (let t = 1; t < 13; t += 1 / 60) { g.step(t, p(g)); g.drain(); }
    assert.ok(Math.hypot(g.player.x - x, g.player.z - z) > 4, '走不動'); assert.ok(g.fingers.slow.hit / g.fingers.slow.n > 0.8, `踩準 ${g.fingers.slow.hit}/${g.fingers.slow.n}`);
  }
});
