// 1/1 小節制（?lab=illu&illu=6，BAR_MODE）：穩鼓 0.75 秒一拍、最響一擊落在穩鼓上、16／8／4 拍、只在最響一擊那一下換檔。預設關。
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const R = require('./risset.js'), S = require('../../tools/telemetry/illu-sim.js'), LV = require('./level-troy-final.js');
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-6, (m || '') + ' ' + a + ' ≠ ' + b);
/** 跑 secs 秒，記下每次換圈的時間與新一圈幾拍。each(g, t) 每幀先改場景。 */
function run(g, t, secs, each, inp) {
  const hits = []; let from = g.cycle.bar && g.cycle.bar.from;
  for (let i = 0, n = Math.round(secs * 60); i < n; i++) {
    t += 1 / 60; if (each) each(g, t); g.step(t, inp || {});
    const B = g.cycle.bar; if (B && B.from !== from) { hits.push({ t: g.cycle.start, len: B.len, seen: t }); from = B.from; }
  }
  return { t, hits };
}

test('預設關：整關沒有小節制，barInfo 是 null，原本四種也沒有', () => {
  assert.equal(R.T.BAR_MODE, false);
  const g = R.createLevel({ seed: 3, level: R.resolveLevel(LV), startZone: 4 }); g.step(0, {}); g.step(1 / 60, {});
  assert.equal(g.barInfo, null); assert.equal(g.cycle.bar, undefined);
  for (const s of S.SETS) { const q = S.make(s, 1); q.step(1 / 60, {}); assert.equal(q.barInfo, null); }
});

test('最響一擊永遠落在穩鼓的格線上；16／8／4 拍＝12／6／3 秒；被追、衛兵靠近都等到最響一擊才換', () => {
  const g = S.make(S.BAR, 1); g.labIllu({ guard: false });
  let r = run(g, 0, 30); assert.deepEqual(r.hits.map((h) => h.len), [16, 16]); near(r.hits[1].t - r.hits[0].t, 12);
  const q = g.guards[0]; Object.assign(q, { active: true, state: 'patrol' });
  const hold = (d) => (x) => { q.x = x.player.x + d; q.z = x.player.z; q.yaw = R.yawTo(1, 0); x.player.moving = true; };
  // 換檔：途中一圈長度不變，到下一次最響一擊才變
  const T0 = g.cycle.T; r = run(g, r.t, 3, hold(6)); assert.equal(g.cycle.T, T0); assert.equal(r.hits.length, 0);
  g.labIllu({ hold: 4 }); r = run(g, r.t, 2); assert.equal(g.cycle.T, T0, '固定 4 拍也等到最響一擊'); 
  r = run(g, r.t, 12); assert.equal(r.hits[0].len, 4); near(r.hits[2].t - r.hits[1].t, 3);
  g.labIllu({ hold: 8 }); r = run(g, r.t, 16); near(r.hits[2].t - r.hits[1].t, 6);
  for (const h of r.hits) { near(h.t / 0.75, Math.round(h.t / 0.75), '格線'); assert.ok(h.seen - h.t < 0.02); }
});

test('檔位：近 8、遠 16、起疑 8（可改 4）、被追 4；整圈都不動不變急', () => {
  const at = (set) => { const g = S.make(S.BAR, 1); g.labIllu({ guard: false }); let t = run(g, 0, 1).t; set(g); g.step(t + 1 / 60, {}); return g.illuInfo.nextLen; };
  const guard = (g, d, st) => Object.assign(g.guards[0], { active: true, state: st || 'patrol', x: g.player.x + d, z: g.player.z, yaw: R.yawTo(1, 0), check: st ? { target: { x: 0, z: 0 }, walkTo: { x: 0, z: 0 }, home: { x: 0, z: 0 }, phase: 'turn', from: 0, until: 9, susp: 0 } : null });
  assert.equal(at((g) => { guard(g, 9); g.cycle.bar.moved = true; }), 8);
  assert.equal(at((g) => guard(g, 9)), 16, '都沒動');
  assert.equal(at((g) => { guard(g, 14); g.cycle.bar.moved = true; }), 16);
  assert.equal(R.T.BAR_ALERT, 8);
  assert.equal(at((g) => guard(g, 14, 'checking')), 8);
  assert.equal(at((g) => { g.labIllu({ alert: 4 }); guard(g, 14, 'checking'); }), 4);
  assert.equal(at((g) => { guard(g, 14); g.hunted = true; }), 4);
});

test('穩鼓、掩護窗、barInfo 是同一個時鐘；剛換圈時用晚一點的「聽到的時間」問，還在上一圈最後一拍', () => {
  const g = S.make(S.BAR, 1); g.labIllu({ guard: false, hold: 4 });
  const r = run(g, 0, 20), h = r.hits.at(-1);
  const g2 = S.make(S.BAR, 1); g2.labIllu({ guard: false, hold: 4 }); run(g2, 0, h.seen);
  const b = R.barInfo(h.t + 0.01, g2), old = R.barInfo(h.t - 0.15, g2);
  assert.equal(b.beat, 1); assert.equal(b.left, 4); near(b.start, h.t); assert.equal(old.beat, old.len); assert.equal(old.left, 1); near(old.next, h.t);
  const w = R.blindWindows(h.t - 0.01, h.t + 7, g2), st = R.steadyBeats(h.t - 0.01, h.t + 7, g2);
  for (let i = 1; i < st.length; i++) near(st[i].t - st[i - 1].t, 0.75);
  const strong = st.filter((x) => x.strong); assert.equal(strong.length, w.length); w.forEach((x, i) => near(x.from, strong[i].t));
  assert.ok(R.stepMasked(st[1].t + 0.07, g2)); assert.ok(!R.stepMasked(st[1].t + 0.375, g2), '半拍不算');
});

test('遊戲中切進切出：不會憑空多一次最響一擊；切回原本組合照舊連續伸縮', () => {
  const g = S.make(S.SETS[0], 1); g.labIllu({ guard: false });
  let t = run(g, 0, 5).t; const i0 = g.cycle.index, p0 = g.cycle.p;
  g.labIllu({ steady: true, push: 'dist', bar: true }); t = run(g, t, 0.1).t;
  assert.equal(g.cycle.index, i0); assert.equal(g.cycle.blind, false); assert.ok(Math.abs(g.cycle.p - p0) < 0.1); assert.equal(g.illuInfo.bar, true);
  g.labIllu({ steady: false, push: 'dist', bar: false }); t = run(g, t, 1).t;
  assert.equal(g.barInfo, null); assert.equal(g.T.STEADY_MODE, false); assert.equal(g.illuInfo.bar, false);
});

test('亂按多半踩不準、跟得準的照樣踩得準（模擬，不是真人）', () => {
  assert.ok(S.play(S.BAR, { rate: 3 }, { secs: 40 }).hit < 0.35); assert.ok(S.play(S.BAR, { sigma: 0.03 }, { secs: 40 }).hit > 0.9);
});

test('聲音：被追時小節制照打最響一擊；畫面用聽到的時間', () => {
  assert.match(read('audio.js'), /huntInf\(\) && !barOn\(\)/); assert.match(read('feat-illu.js'), /I\.bar && host\.heard/);
  assert.match(read('index.html'), /outputLatency \|\| actx\.baseLatency \|\| 0\) - Rules\.inputOffsetSec/);
});
