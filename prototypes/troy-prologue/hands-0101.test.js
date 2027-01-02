'use strict';
// 1/1 按 E 的雙手動作（feat-hands.js）：做得成、做不成各演哪一種；每一種的每一刻手都在看得到的地方、數字都有限。
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const win = {}; vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'feat-hands.js'), 'utf8'), { window: win, Math, Infinity });
const H = win.TroyFeatures.hands, R = require('./risset.js');
const same = (a, b) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), b);
const sfx = a => [{ type: 'sfx', a }];
const OUT = { belly: false, crouch: false, hunted: false, back: false, horse: false, latch: Infinity, latchR: 1.8, guard: null, guardD: Infinity, killR: 1.6 };

test('做成了：照規則的事件演', () => {
  same(H.judge({ ...OUT, guard: 3, guardD: 1 }, sfx('takedown'), true), { scene: 'kill', out: 'ok', id: 3 });
  same(H.judge({ ...OUT, latch: 1 }, sfx('latch_hit'), true), { scene: 'gate', out: 'ok' });
  same(H.judge({ ...OUT, horse: true, back: true }, sfx('horse_return'), false), { scene: 'horse', out: 'ok' });
  same(H.judge({ belly: true, door: true }, sfx('trapdoor_open'), true), { scene: 'door', out: 'ok' });
  same(H.judge({ belly: true, talk: 'say' }, [], false), { scene: 'talk', out: 'ok' });
});
test('做不了：每一種原因演不一樣的動作，不會沒反應', () => {
  const g = { ...OUT, guard: 3, guardD: 1 }, l = { ...OUT, latch: 1 };
  const got = [H.judge(g, sfx('takedown_fail'), false), H.judge({ ...g, crouch: true }, [], true), H.judge({ ...g, guardD: 2.5 }, [], true),
    H.judge(l, sfx('latch'), false), H.judge({ ...l, crouch: true }, [], true), H.judge({ ...l, hunted: true }, [], true),
    H.judge({ ...OUT, horse: true }, [], false), H.judge({ belly: true, door: true }, [], false), H.judge({ belly: true, talk: 'done', mate: true }, [], false)].map(a => a.scene + '-' + a.out);
  same(got, ['kill-early', 'kill-crouch', 'kill-far', 'gate-early', 'gate-crouch', 'gate-hunted', 'horse-no', 'door-wait', 'talk-no']);
});
test('附近什麼都沒有：不演', () => { assert.strictEqual(H.judge(OUT, [], false), null); assert.strictEqual(H.judge({ belly: true }, [], false), null); });

test('周圍狀態讀得到真的規則：常數都在', () => {
  const g = { player: { x: 0, z: 0, crouching: true }, guards: [{ id: 1, x: 1, z: 0, active: true, state: 'patrol' }, { id: 2, x: .5, z: 0, active: true, state: 'down' }], level: {}, gate: {} };
  const s = H.look(g, R, null, false);
  assert.strictEqual(s.guard, 1); assert.strictEqual(s.crouch, true);
  for (const k of ['TAKEDOWN_R', 'LATCH_R', 'HORSE_RETURN_R']) assert.ok(R.T[k] > 0, k);
});
test('手伸得到的點：再遠也不超過手臂，身後算轉開', () => {
  assert.ok(Math.hypot(...H.reach([3, 2, -9]).p) <= .8 + 1e-9);
  assert.strictEqual(H.reach([0, 0, 2]).off, true); assert.strictEqual(H.reach([0, 0, -2]).off, false);
});
test('每一種動作從頭到尾：數字有限、手在鏡頭前方、至少有一段看得到', () => {
  const p = (x, y, z) => H.reach([x, y, z]).p;
  const at = { neck: p(-.2, 0, -.8), back: p(.1, -.2, -.8), L: p(-.3, .4, -.9), R: p(.3, .4, -.9), slide: -.26, bolt: p(-.1, -.8, -.6), lid: p(.1, -.8, -.9), rope: p(-.2, 0, -.9), mate: p(-.4, -.2, -.9) };
  const all = { kill: ['ok', 'early', 'crouch', 'far'], gate: ['ok', 'early', 'crouch', 'hunted'], door: ['ok', 'wait'], horse: ['ok', 'no'], talk: ['ok', 'no'] };
  for (const [s, outs] of Object.entries(all)) for (const o of outs) for (const still of [false, true]) {
    const m = H.make(s, o, at, still); let moved = 0, seen = false;
    assert.ok(m.dur > .3 && m.dur < 1.5, s + o + ' 長度');
    for (const k of ['L', 'R']) for (let t = 0; t <= m.dur; t += .02) {
      const q = H.sample(m[k].concat({ ...H.IDLE[k], t: m.dur }), t, H.IDLE[k]);
      for (const v of [...q.p, q.curl, q.roll, q.wrist, q.blade]) assert.ok(Number.isFinite(v), `${s}-${o} ${k} ${t}`);
      assert.ok(q.p[2] < -.25, `${s}-${o} ${k} 手跑到鏡頭後面`);
      moved = Math.max(moved, Math.hypot(...q.p.map((v, i) => v - H.IDLE[k].p[i]))); if (q.p[1] / -q.p[2] > -.55) seen = true;
    }
    assert.ok(moved > .08, s + o + ' 手幾乎沒動'); assert.ok(seen, s + o + ' 看不到手');
  }
});
test('1/2 粗壯手：手腕比前臂細、比方塊手粗，護腕花紋不超出護腕；?handlook=box 換得回去', () => {
  const { stout, box } = H.LOOK, fore = stout.arm.find(q => q.taper).taper;
  assert.ok(stout.arm[0][0] < fore[2] * .65, '手腕要收進去'); assert.ok(fore[2] > box.arm[0][0] * 1.8, '前臂要明顯比方塊手粗');
  assert.ok(stout.palm[0][0] > box.palm[0][0]);
  const w = .082, h = .07, d = .078, z = .062, lines = H.meander(w, h, d, z); assert.ok(lines.length > 40);
  for (const [x, y, l, cx, cy, cz, kind] of lines) { assert.strictEqual(kind, 'line'); assert.ok(Math.abs(cx) + x / 2 < w / 2 + .002 && Math.abs(cy) + y / 2 < h / 2 + .002 && Math.abs(cz - z) + l / 2 < d / 2 + .002); }
  assert.match(fs.readFileSync(path.join(__dirname, 'feat-hands.js'), 'utf8'), /get\('handlook'\) === 'box'/);
});
