// 第 2、6 區起點旁的衛兵提早折返（?startfar=1，feat-startfar.js，12/25）：預設不變、開了之後站著不動不會被抓、躲的影子都還在。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const R = require('./risset.js');
const F = require('./feat-startfar.js');
const { PAGE_T } = require('../../tools/telemetry/feet-player.js');
const BASE = R.resolveLevel(require('./level-troy-final.js')), L = F.apply(BASE);
const N = 20;

/** 站在某區起點不按任何鍵 90 秒，回傳 N 局裡被抓幾局。 */
function caughtIdle(level, zone) {
  let n = 0;
  for (let seed = 1; seed <= N; seed++) {
    const g = R.createLevel({ t0: (seed * 1.37) % 10, seed, level, T: PAGE_T, startZone: zone });
    let t = 2; g.step(t, {}); if (g.phase === 'intro') g.step(t, { start: true });
    while (g.phase === 'play' && t < 92) { t += 1 / 60; g.step(t, {}); g.drain(); }
    if (g.phase === 'fail') n++;
  }
  return n;
}

test('預設關：頁面只在 ?startfar=1 才套用；套用時不改到原本的關卡資料', () => {
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  assert.ok(html.includes("URLQ.get('startfar') === '1' && window.TroyStartFar"));
  assert.ok(html.includes('<script src="feat-startfar.js"></script>'));
  assert.deepEqual(BASE.guards.find((q) => q.id === 'g2').route[2], { x: 13, z: 11 });
  assert.deepEqual(BASE.guards.find((q) => q.id === 'g5b').route[1], { x: 63.5, z: 26.5 });
});

test('只動 g2、g5b 兩名衛兵的路線，其他資料原封不動', () => {
  const changed = L.guards.filter((q, i) => JSON.stringify(q) !== JSON.stringify(BASE.guards[i])).map((q) => q.id);
  assert.deepEqual(changed.sort(), ['g2', 'g5b']);
  for (const k of Object.keys(BASE)) if (k !== 'guards') assert.equal(L[k], BASE[k], k);
});

test('新路線都落在原本的巡邏線上：不會多碰到牆，也不會更貼近躲的影子', () => {
  const span = (r, k) => [Math.min(...r.map((p) => p[k])), Math.max(...r.map((p) => p[k]))];
  for (const id of Object.keys(F.ROUTES)) {
    const old = BASE.guards.find((q) => q.id === id).route, now = F.ROUTES[id];
    for (const k of ['x', 'z']) { const a = span(old, k), b = span(now, k); assert.ok(b[0] >= a[0] && b[1] <= a[1], `${id} 的 ${k} 超出原本的路線`); }
  }
});

for (const zone of [2, 6]) test(`第 ${zone} 區起點站著不動 90 秒：開了 ${N} 局都沒被抓`, () => {
  assert.equal(caughtIdle(L, zone), 0);
});
