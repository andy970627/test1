// 大城試玩頁：規則開關要和整關相同，載入的檔案都要在，畫面看得到的牆和規則擋的牆要一致。整頁走一遍見 tools/city-walk.mjs。
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
const master = require('./city-master.js'), GB = require('./city-greybox.js'), Loader = require('./city-loader.js'), { PAGE_T } = require('../../tools/telemetry/feet-player.js');

test('試玩頁的規則開關和整關一樣', () => {
  const src = read('city-play.js').match(/const PAGE_T = (\{[\s\S]*?\});/)[1];
  assert.deepStrictEqual(new Function('return ' + src)(), PAGE_T);
});
test('試玩頁載入的檔案都在', () => {
  for (const [, f] of read('play.html').matchAll(/<script src="([^"]+)"/g)) assert.ok(fs.existsSync(path.join(__dirname, f)), f);
});
test('看得到的牆都擋得住；擋得住的牆都看得到（沒蓋的門、崖邊矮欄另外畫）', () => {
  const D = Object.fromEntries([...read('play.html').matchAll(/districts\/(d\d\d)\.js/g)].map((m) => m[1]).map((d) => [d, require('./districts/' + d + '.js')])), r = 0.3;
  const c = Loader.build(master, GB, D), w = GB.build(master, { size: 'l', fill: master.scale.fillerDensity, districts: D }), ghost = {};
  for (const R of c.regions) for (const b of R.rects) for (let x = b.x0 + 0.25; x < b.x1; x += 0.5) for (let z = b.z0 + 0.25; z < b.z1; z += 0.5) {
    const hit = c.level.walls.find((q) => x > q.x0 - r && x < q.x1 + r && z > q.z0 - r && z < q.z1 + r), seen = w.blocked(x, z, r);
    assert.ok(hit || !seen, `${R.id} (${x}, ${z}) 看得到牆卻走得過去`);
    if (hit && !seen && hit.name !== '未蓋好的門' && hit.name !== '崖邊') { const k = R.id + hit.name + hit.x0 + ',' + hit.z0; assert.ok((ghost[k] = (ghost[k] || 0) + 1) <= 4, `${k} 是隱形牆`); }   // 4 格：灰模的轉角是圓的
  }
});
