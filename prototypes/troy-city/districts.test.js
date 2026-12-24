// 大城各區資料檔的檢查：node --test prototypes/troy-city/*.test.js
// 前半用假的區檔驗證檢查程式本身（好的要過、每種壞法要被自己那一條抓到）；後半檢查 districts/ 裡真的區檔。
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const master = require('./city-master.js');
const { check, checkFile, districtFiles, format } = require('../../tools/telemetry/city-district-check.js');
const good = require('../../tools/telemetry/city-district-fixture.js');

const codes = (r) => [...new Set(r.errors.map((e) => e.code))];
const low = (x, z, name) => ({ x0: x - 0.5, x1: x + 0.5, z0: z - 0.5, z1: z + 0.5, low: true, name });

test('好的假區通過，沒有不合格', () => {
  const r = check(good(), master);
  assert.ok(r.ok, format(r));
  assert.ok(r.stats.walkable > 3000 && r.stats.walkable < 3840, '可走面積 ' + r.stats.walkable); // 街道面積 3840，扣掉攤位和貼牆的身體半徑
});

// 六種壞法：各只弄壞一件事，而且只能被那一條抓到（抓錯條等於訊息誤導人）
const BAD = {
  '東西超出範圍': ['range', (d) => { d.shadows.push({ x0: 285, z0: 240, x1: 292, z1: 244, name: '伸到隔壁' }); }],
  '接口前 3 公尺內有牆': ['port', (d) => { d.walls.push(low(241.5, 172, '擋門的桶')); }],
  '牆太多': ['walls', (d) => { for (let i = 0; i < 10; i++) d.walls.push(low(247 + i * 3, 193, '多的桶 ' + i)); }],
  '有一塊地 20 公尺內沒有掩體': ['cover', (d) => {
    const far = (r) => Math.hypot((r.x0 + r.x1) / 2 - 289, (r.z0 + r.z1) / 2 - 249) > 26;
    d.walls = d.walls.filter((w) => !w.low || far(w)); d.shadows = d.shadows.filter(far);
  }],
  '矮掩體密度不夠': ['density', (d) => { let n = 0; d.walls = d.walls.filter((w) => !w.low || ++n <= 8); }],
  'botRoute 撞牆': ['route', (d) => { d.botRoute.splice(1, 1, { x: 240, z: 196 }, { x: 250, z: 205 }, { x: 250, z: 220 }); }]
};
for (const [name, [code, spoil]] of Object.entries(BAD)) test('壞的假區被抓到：' + name, () => {
  const d = good(); spoil(d);
  const r = check(d, master);
  assert.deepStrictEqual(codes(r), [code], format(r));
});

// 其他也要擋的
const MORE = {
  '衛兵站在接口': ['port', (d) => { d.guards[0].route[0] = { x: 240, z: 172 }; }],
  '衛兵路線點在牆裡': ['guard', (d) => { d.guards[2].route[0] = { x: 210, z: 190 }; }],
  '衛兵編號沒有區號': ['format', (d) => { d.guards[0].id = 'g1'; }],
  '接口被封死（牆在淨空範圍外）': ['reach', (d) => {
    d.walls.push({ x0: 200, z0: 209, x1: 206, z1: 210, name: '北封' }, { x0: 200, z0: 230, x1: 206, z1: 231, name: '南封' }, { x0: 206, z0: 214, x1: 207, z1: 226, name: '東封' });
  }],
  '起點不在影子裡': ['start', (d) => { d.start = { x: 241, z: 176 }; }],
  '別的接口落點不在影子裡': ['start', (d) => { d.entries = [{ port: 'p06-08', x: 288, z: 220 }]; }],
  '其他走法撞牆': ['route', (d) => { d.sideRoutes = [{ id: 'x', route: [{ x: 203, z: 220 }, { x: 220, z: 208 }] }]; }],
  '沒有起點': ['start', (d) => { delete d.start; }],
  '缺欄位': ['format', (d) => { delete d.shadows; }],
  '座標不是數字': ['format', (d) => { d.walls[0].x1 = NaN; }],
  '完全沒有掩體也不會當掉': ['cover', (d) => { d.shadows = []; d.walls = d.walls.filter((w) => !w.low); }]
};
for (const [name, [code, spoil]] of Object.entries(MORE)) test('也會擋：' + name, () => {
  const d = good(); spoil(d);
  assert.ok(codes(check(d, master)).includes(code), format(check(d, master)));
});

test('fires、botRoute 放在 zones 裡也讀得到', () => {
  const d = good();
  d.zones = [{ id: 1, fires: d.fires, botRoute: d.botRoute }]; delete d.fires; delete d.botRoute;
  assert.ok(check(d, master).ok);
  d.zones[0].fires.push({ x: 10, z: 10 });
  assert.deepStrictEqual(codes(check(d, master)), ['range']);
});

test('總圖每一區都檢查得動：空區只差內容，不會被當成走不通', () => {
  for (const D of master.districts) {
    const c = { x: (D.rect.x0 + D.rect.x1) / 2, z: (D.rect.z0 + D.rect.z1) / 2 };
    const r = check({ id: D.id, walls: [], shadows: [], guards: [], fires: [], start: c, botRoute: [c, { x: c.x, z: c.z + 1 }] }, master);
    assert.ok(r.stats.walkable > 0, format(r));
    assert.ok(!codes(r).includes('reach') && codes(r).includes('density'), format(r));
  }
});

// 真的區檔：有幾個檢查幾個，還沒交的不算錯
for (const f of districtFiles()) test('區檔 ' + path.basename(f), () => {
  const r = checkFile(f, master);
  assert.ok(r.ok, '\n' + format(r));
});
