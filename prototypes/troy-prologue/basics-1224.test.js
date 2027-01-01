// 12/24 最開始的基本操作引導與測試入口的版本切換
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const { makeFlow, WALK_NEED } = require('./feat-basics.js'), { apply } = require('./feat-pack.js');
const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');

test('一次一個：左右都看過、左腳、右腳、輪流四步，做到才換下一個', () => {
  const F = makeFlow();
  F.look(3.1); F.look(3.1 + .5); assert.equal(F.wait, false, '只往左轉還不算');   // 跨過正負 π 也要算對
  F.look(3.1 - .5); assert.equal(F.wait, true); F.next();
  assert.equal(F.foot('R'), false); assert.match(F.note, /右腳/); assert.equal(F.wait, false);
  F.foot('L'); assert.ok(F.wait); F.next();
  F.foot('R'); assert.ok(F.wait); F.next();
  F.foot('L'); F.foot('L'); assert.equal(F.n, 1, '同一邊的腳不算');
  assert.ok(F.beat()); assert.equal(F.beat(), false, '一步只亮一次');
  for (const s of ['R', 'L', 'R']) F.foot(s);
  assert.equal(F.n, WALK_NEED); assert.ok(F.wait); F.next(); assert.ok(F.done);
});
test('不教轉頭（1/1 起的預設）：從左腳開始，轉頭不算進度', () => {
  const F = makeFlow(false); assert.equal(F.step, 1); assert.equal(F.look(1), false);
  F.foot('L'); assert.ok(F.wait); F.next(); F.foot('R'); F.next();
  for (const s of ['L', 'R', 'L', 'R']) F.foot(s);
  F.next(); assert.ok(F.done);
});
test('不理引導、自己左右輪流走：當作會走了，直接收掉', () => {
  const F = makeFlow(); for (let i = 0; i < 8; i++) F.foot(i % 2 ? 'R' : 'L');
  assert.ok(F.done);
});
test('引導中踩歪再多次、時間再久，同伴都不會提早開門；引導結束照舊', () => {
  const R = require('./risset.js'), LV = require('./level-troy-final.js');
  const run = hold => {
    const g = R.createLevel({ level: R.resolveLevel(JSON.parse(JSON.stringify(LV))), startZone: 1, T: { COVER_MODE: true, HORSE_MODE: true } });
    g.step(0, {}); assert.ok(g.player.inBelly);
    g.belly.t0 = 0; g.belly.misses = R.T.BELLY_OPEN_MISSES;   // 當作早就起步、踩歪夠多次
    for (let i = 1; i <= 60 * 40; i++) { g.step(i / 60, { bellyHold: hold }); g.drain(); }
    return g.belly.ready || g.belly.open;
  };
  assert.equal(run(true), false); assert.equal(run(false), true);
});
test('只有全部融合版開；其他版本直接進原本的練習清單', () => {
  assert.equal(new URLSearchParams(apply('?pack=all')).get('basics'), '1');
  for (const p of ['final', 'safe', 'low']) assert.equal(new URLSearchParams(apply('?pack=' + p)).get('basics'), null);
  const h = read('index.html');
  assert.ok(h.includes('<script src="feat-basics.js"></script>')); assert.match(h, /if \(basics\) basics\.start\([^\n]+, go\); else go\(\);/);
});
test('測試入口：四個版本都能選，版本名稱和遊戲認得的一致', () => {
  const sw = read('../switch.html'), ks = [...sw.match(/const PACKS = (\[.*\]);/)[1].matchAll(/\['(\w+)'/g)].map(m => m[1]);
  assert.deepEqual(ks.sort(), Object.keys(require('./feat-pack.js').PACKS).sort());
});
