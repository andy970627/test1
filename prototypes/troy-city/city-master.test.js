// 大城總圖與灰模的檢查：node --test prototypes/troy-city/*.test.js
// 容差：接口位置離分區邊 ≤ 0.01 公尺算「在邊上」；「兩區之間」＝接口在其中一區的邊上，沿穿越方向到另一區的距離 ≤ scale.seamMaxMeters。
const test = require('node:test');
const assert = require('node:assert');
const master = require('./city-master.js');
const GB = require('./city-greybox.js');

const EDGE_TOL = 0.01;
const byId = Object.fromEntries(master.districts.map((d) => [d.id, d]));
// 有區檔（districts/dNN.js）就一起載入：有區檔的區用區檔的牆與路線，檢查跟著用新的主線。
const fs = require('node:fs'), path = require('node:path');
const districts = {};
const distDir = path.join(__dirname, 'districts');
if (fs.existsSync(distDir)) for (const f of fs.readdirSync(distDir)) if (/^d\d\d\.js$/.test(f)) { const d = require(path.join(distDir, f)); districts[d.id] = d; }
const cityL = GB.build(master, { size: 'l', districts });
const cityM = GB.build(master, { size: 'm', districts });

function onEdge(r, p) {
  const inZ = p.z >= r.z0 - EDGE_TOL && p.z <= r.z1 + EDGE_TOL, inX = p.x >= r.x0 - EDGE_TOL && p.x <= r.x1 + EDGE_TOL;
  return ((Math.abs(p.x - r.x0) < EDGE_TOL || Math.abs(p.x - r.x1) < EDGE_TOL) && inZ) || ((Math.abs(p.z - r.z0) < EDGE_TOL || Math.abs(p.z - r.z1) < EDGE_TOL) && inX);
}
function rectDist(r, x, z) { return Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1)); }

test('分區不重疊，而且都在城內', () => {
  const D = master.districts;
  for (const d of D) {
    assert.ok(d.rect.x0 < d.rect.x1 && d.rect.z0 < d.rect.z1, d.id + ' 範圍顛倒');
    assert.ok(d.rect.x0 >= 0 && d.rect.z0 >= 0 && d.rect.x1 <= master.size.w && d.rect.z1 <= master.size.h, d.id + ' 超出城外');
  }
  for (let i = 0; i < D.length; i++) for (let j = i + 1; j < D.length; j++) {
    const a = D[i].rect, b = D[j].rect;
    assert.ok(!(a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0), D[i].id + ' 和 ' + D[j].id + ' 重疊');
  }
});

test('每個接口的兩區都存在，位置在其中一區的邊上或兩區之間', () => {
  for (const p of master.ports) {
    const A = byId[p.a], B = byId[p.b];
    assert.ok(A && B, p.id + ' 指到不存在的分區');
    assert.ok(onEdge(A.rect, p) || onEdge(B.rect, p), p.id + ' 不在任何一區的邊上');
    const far = Math.max(rectDist(A.rect, p.x, p.z), rectDist(B.rect, p.x, p.z));
    assert.ok(far <= master.scale.seamMaxMeters, p.id + ' 離另一區 ' + far + ' 公尺，超過 seamMaxMeters');
    assert.ok(p.w >= 2, p.id + ' 開口太窄');
  }
});

test('接口通道算出來的範圍合理（含穿過填充屋舍的小巷）', () => {
  const q = Object.fromEntries(cityL.ports.map((p) => [p.id, p]));
  assert.deepStrictEqual([q['p05-07'].c0, q['p05-07'].c1, q['p05-07'].axis], [110, 130, 'z']);
  assert.deepStrictEqual([q['p05-08'].c0, q['p05-08'].c1], [170, 190]);
  assert.deepStrictEqual([q['p07-10'].c0, q['p07-10'].c1, q['p07-10'].ya, q['p07-10'].yb], [400, 410, 0, 8]);
  assert.deepStrictEqual([q['p10-09'].c0, q['p10-09'].c1, q['p10-09'].dir], [400, 410, -1]);
  for (const p of cityL.ports) assert.ok(p.open, p.id + ' 在全城版應該是開的');
});

test('高度查詢：分區、台地、坡道、階梯、城牆頂', () => {
  const h = cityL.heightAt;
  assert.strictEqual(h(75, 156), 12);           // 木馬廣場
  assert.strictEqual(h(140, 150), 6);           // 坡道中點
  assert.strictEqual(h(250, 150), 0);           // 大街
  assert.strictEqual(h(185, 150), 0);           // 大街西段在台地範圍內，但以分區為準
  assert.strictEqual(h(150, 115), 12);          // 台地上的空地
  assert.strictEqual(h(82, 60), 15.4);          // 神殿平台
  assert.ok(Math.abs(h(82, 87) - 13.7) < 1e-9); // 神殿階梯中點
  assert.strictEqual(h(415, 60), 8);            // 城牆頂
  assert.strictEqual(h(405, 55), 4);            // 上城牆的階梯中點
  assert.strictEqual(h(405, 122), 4);           // 城門北塔旁的階梯中點
  assert.ok(Math.abs(h(160, 185) - 1) < 1e-9);  // 坡道側門的斜巷中點
});

test('擋路：城牆、木馬腹下、台地邊、只能往下的水道', () => {
  const c = cityL;
  assert.ok(c.blocked(5, 150), '西城牆應該擋');
  assert.ok(!c.blocked(75, 150), '木馬腹下要走得過');
  assert.ok(c.blocked(71.5, 146.5), '木馬的腿要擋');
  assert.ok(!c.canWalk(108, 140, 112, 140), '木馬廣場東邊沒有接口的地方不能穿牆');
  assert.ok(c.canWalk(108, 150, 112, 150), '木馬廣場往坡道的門洞要走得過');
  assert.ok(c.canWalk(198, 80, 202, 80), '王宮水道可以往下');
  assert.ok(!c.canWalk(202, 80, 198, 80), '水道不能往上');
  assert.ok(!c.canWalk(408, 100, 412, 100), '不能從地面直接穿上城牆');
  assert.ok(!c.canWalk(412, 100, 408, 100), '不能從城牆頂直接跳下來');
  assert.ok(c.blocked(416, 135), '城門北塔擋住城牆走道');
});

test('主線每 0.5 公尺取樣都走得通，相鄰取樣高差 ≤ 0.6', () => {
  const R = cityL.mainRoute;
  let prev = null, total = 0;
  for (let i = 0; i + 1 < R.length; i++) {
    const a = R[i], b = R[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(L / 0.5);
    total += L;
    for (let k = 0; k <= n; k++) {
      const x = a.x + (b.x - a.x) * k / n, z = a.z + (b.z - a.z) * k / n;
      assert.ok(!cityL.blocked(x, z), `主線第 ${i} 段 (${x.toFixed(1)}, ${z.toFixed(1)}) 被擋住`);
      const h = cityL.heightAt(x, z);
      if (prev) {
        assert.ok(Math.abs(h - prev.h) <= 0.6 + 1e-9, `主線第 ${i} 段 (${x.toFixed(1)}, ${z.toFixed(1)}) 高差 ${(h - prev.h).toFixed(2)}`);
        assert.ok(cityL.canWalk(prev.x, prev.z, x, z), `主線第 ${i} 段 (${x.toFixed(1)}, ${z.toFixed(1)}) 走不過去`);
      }
      prev = { x, z, h };
    }
  }
  assert.ok(total > 500, '主線長度 ' + total);
});

test('全城版：從起點走得到每一區的中心附近、每個接口兩側與門閂', () => {
  const f = cityL.flood(master.start.x, master.start.z, 1);
  for (const d of master.districts) {
    const cx = (d.rect.x0 + d.rect.x1) / 2, cz = (d.rect.z0 + d.rect.z1) / 2;
    assert.ok(f.near(cx, cz, 8), d.id + ' ' + d.name + ' 的中心附近（8 公尺內）走不到');
  }
  for (const p of cityL.ports) {
    const ax = p.axis === 'x', a = { x: ax ? p.c0 - 2 : p.lat, z: ax ? p.lat : p.c0 - 2 }, b = { x: ax ? p.c1 + 2 : p.lat, z: ax ? p.lat : p.c1 + 2 };
    assert.ok(f.near(a.x, a.z, 1.5) && f.near(b.x, b.z, 1.5), p.id + ' 的兩側有一邊走不到');
  }
  const L = master.gate.latch;
  assert.ok(f.near(L.x, L.z, 1.5), '門閂走不到');
  assert.ok(f.near(412, 40, 1.5), '烽火塔下走不到');
  // 不能走進分區以外的填充區：走得到的格子都要在分區或接口通道裡
  assert.ok(!f.has(150, 115) && !f.has(305, 120) && !f.has(20, 20), '走進了填充屋舍區');
});

test('上城版（size=m）：只蓋 m 區，m 區彼此連通，到得了門閂，進不了沒蓋的區', () => {
  const mIds = master.districts.filter((d) => d.size === 'm').map((d) => d.id);
  assert.deepStrictEqual(cityM.districts.map((d) => d.id), mIds);
  const f = cityM.flood(master.start.x, master.start.z, 1);
  for (const d of master.districts) {
    const cx = (d.rect.x0 + d.rect.x1) / 2, cz = (d.rect.z0 + d.rect.z1) / 2;
    if (d.size === 'm') assert.ok(f.near(cx, cz, 8), d.id + ' 中心附近走不到');
    else for (let x = d.rect.x0 + 1; x < d.rect.x1; x += 1) for (let z = d.rect.z0 + 1; z < d.rect.z1; z += 1) assert.ok(!f.has(x, z), d.id + ' 沒蓋，不應該走得進去');
  }
  const L = master.gate.latch;
  assert.ok(f.near(L.x, L.z, 1.5), '上城版門閂走不到');
  for (const p of cityM.ports) assert.strictEqual(p.open, mIds.includes(p.a) && mIds.includes(p.b), p.id);
  assert.ok(cityM.blocks.length < cityL.blocks.length);
});

test('填充量體：固定種子每次一樣，fill 可調，量體不壓到接口與主線', () => {
  const again = GB.build(master, { size: 'l', districts });
  assert.strictEqual(JSON.stringify(again.blocks), JSON.stringify(cityL.blocks));
  const n = (c) => c.blocks.filter((b) => b.kind === 'filler').length;
  const half = GB.build(master, { size: 'l', fill: 0.5, districts }), none = GB.build(master, { size: 'l', fill: 0, districts });
  assert.ok(n(cityL) > n(half) && n(half) > 0 && n(none) === 0, `填充屋舍數 ${n(cityL)} / ${n(half)} / ${n(none)}`);
  for (const b of cityL.blocks) {
    if (b.kind !== 'filler') continue;
    assert.ok(b.h >= 4 && b.h <= 7, '填充屋舍高度要在 4～7 公尺');
    assert.ok(!cityL.districtAllAt((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2), '填充屋舍不能蓋在分區裡');
  }
  // fill=0 也要走得通（巷子兩側的夾牆不算填充）
  const f = none.flood(master.start.x, master.start.z, 1);
  assert.ok(f.near(master.gate.latch.x, master.gate.latch.z, 1.5));
});

test('各區的指定量體：神殿 6 柱 16 階、木馬架高 2.5、攤棚高 1、城垛', () => {
  // 查的是總圖自己產生的預設量體，所以不帶區檔；有區檔的區改由區檔決定長相，由 districts.test.js 檢查
  const plain = GB.build(master, { size: 'l' }), B = plain.blocks, of = (g, kind) => B.filter((b) => b.g === g && b.kind === kind);
  const cols = of('d02', 'column');
  assert.strictEqual(cols.length, 6);
  assert.ok(cols.every((c) => Math.abs(c.h - 10.4) < 1e-9));
  const xs = cols.map((c) => (c.x0 + c.x1) / 2).sort((a, b) => a - b);
  for (let i = 1; i < xs.length; i++) assert.ok(Math.abs(xs[i] - xs[i - 1] - 4.6) < 1e-9, '柱距要 4.6');
  assert.strictEqual(of('d02', 'step').length, 16);
  const horse = B.find((b) => b.name === '木馬');
  assert.ok(Math.abs(horse.y - plain.heightAt(75, 150) - 2.5) < 1e-9);
  assert.ok(B.filter((b) => b.name === '攤棚').length > 100 && B.filter((b) => b.name === '攤棚').every((b) => b.h === 1));
  assert.ok(of('d10', 'merlon').length > 150);
  if (districts.d10) for (const w of districts.d10.walls) assert.ok(cityL.blocks.some((b) => b.g === 'd10' && b.collide && Math.abs(b.x0 - w.x0) + Math.abs(b.x1 - w.x1) + Math.abs(b.z0 - w.z0) + Math.abs(b.z1 - w.z1) < 1e-6), `城牆走道的「${w.name}」沒放進灰模`);   // 有區檔時換成區檔的牆，每一道都要在
  assert.ok(B.filter((b) => b.name === '營帳').length > 60);
  for (const c of [plain, cityL]) {
    assert.strictEqual(c.fires.filter((f) => f.g === 'd08').length, 0, '後街不能有火');
    assert.strictEqual(c.fires.filter((f) => f.id === 'lm-gate').length, 2, '城門兩支火把');
  }
});

test('主線掩體間距：城牆走道以外，沒有超過 beatGapMeters 的空曠段', () => {
  const gaps = cityL.coverGaps();
  const bad = gaps.filter((g) => g.district !== 'd10');
  assert.deepStrictEqual(bad, [], '空曠段：' + JSON.stringify(bad));
});

test('合併頂點：三角形數和方塊數對得上，沒有 NaN', () => {
  const m = GB.mergeBlocks(cityL.blocks);
  assert.strictEqual(m.position.length, m.normal.length);
  assert.strictEqual(m.position.length, m.color.length);
  assert.ok(m.triangles <= cityL.blocks.length * 12 && m.triangles >= cityL.blocks.length * 8);
  assert.ok(!m.position.some(Number.isNaN) && !m.normal.some(Number.isNaN));
});
