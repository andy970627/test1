// 12/25 新手最容易卡住的五個地方（?newbie=1，預設關）
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const N = require('./feat-newbie.js'), R = require('./risset.js'), LV = require('./level-troy-final.js');
const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
const EAST = -Math.PI / 2;

test('路在哪邊：照規則的方向約定，左右不會講反', () => {
  const p = { x: 0, z: 0 };
  assert.equal(N.sideOf(p, EAST, { x: 5, z: 0 }), null, '就在前面不用說');
  assert.equal(N.sideOf(p, EAST, { x: 0, z: -5 }), '左邊'); assert.equal(N.sideOf(p, EAST, { x: 0, z: 5 }), '右邊');
  assert.equal(N.sideOf(p, EAST, { x: -5, z: .1 }), '後面'); assert.equal(N.sideOf(p, EAST + 4 * Math.PI, { x: 0, z: 5 }), '右邊', '轉了好幾圈也一樣');
});
test('進第 3、4 區時面對牆，會說出正確的一邊；第 2～7 區都有目標和路線', () => {
  const Z = LV.zones, say = z => N.sideOf(Z[z].start, Z[z].start.yaw, Z[z].botRoute[N.advance(Z[z].botRoute, 0, Z[z].start)]);
  assert.equal(say(3), '右邊'); assert.equal(say(4), '左邊');
  for (let z = 2; z <= 7; z++) { assert.ok(N.GOALS[z], '第 ' + z + ' 區'); assert.ok(Z[z].botRoute.length); }
});
test('走過的轉角不回頭，最後一個停住', () => {
  const r = [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 10 }];
  assert.equal(N.advance(r, 0, { x: 9, z: 0 }), 2); assert.equal(N.advance(r, 2, { x: 0, z: 0 }), 2); assert.equal(N.advance(r, 2, { x: 10, z: 10 }), 2);
});
test('頂著牆連踩幾步才算，正常走不算', () => {
  const b = N.makeBump(); let n = 0;
  for (let i = 0; i < 6; i++) if (b.step({ x: i, z: 0 })) n++;
  assert.equal(n, 0);
  for (let i = 0; i < N.BUMP_STEPS; i++) if (b.step({ x: 5, z: 0 })) n++;
  assert.equal(n, 1);
});
test('推門閂：剛過最響一擊是慢了，其他是早了', () => {
  assert.equal(N.missText(.3), N.TXT.late); assert.equal(N.missText(3), N.TXT.early);
});
test('暗門：一直按住時不會自己開，站到旁邊按鍵照樣能下去', () => {
  const g = R.createLevel({ level: R.resolveLevel(JSON.parse(JSON.stringify(LV))), startZone: 1, T: { COVER_MODE: true, HORSE_MODE: true } });
  let i = 0; const run = (s, inp) => { for (const end = i + s * 60; i < end; i++) { g.step(i / 60, inp); g.drain(); } };
  g.step(0, {}); g.belly.t0 = 0; g.belly.misses = 9;
  run(60, { bellyHold: true }); assert.ok(g.player.inBelly); assert.equal(g.belly.open, false);
  const ex = LV.zones[1].exit; g.player.x = ex.x; g.player.z = ex.z;
  g.step(i++ / 60, { bellyHold: true, takedown: true }); assert.equal(g.belly.open, true);
  run(3, {}); assert.equal(g.player.inBelly, false);
});
test('預設關：沒帶 ?newbie=1 不接任何東西，融合版也沒有偷偷打開', () => {
  const f = read('feat-newbie.js'), h = read('index.html');
  assert.match(f, /get\('newbie'\) !== '1'\) return \{\};/);
  assert.ok(f.indexOf("!== '1') return {};") < f.indexOf('TF.newbie.api = {'), '沒開時 api 是 null，主檔照舊');
  assert.ok(h.includes('<script src="feat-newbie.js"></script>'));
  for (const P of Object.values(require('./feat-pack.js').PACKS)) assert.equal(P.q.newbie, undefined);
});
test('feat-read.js 要先載入，基本引導打勾才會停久一點', () => {
  const h = read('index.html'); assert.ok(h.indexOf('src="feat-read.js"') < h.indexOf('src="feat-basics.js"'));
});
test('字句不出現秒數、公尺', () => { for (const t of [...Object.values(N.TXT), ...Object.values(N.GOALS)]) assert.doesNotMatch(t, /\d|秒|公尺/); });
