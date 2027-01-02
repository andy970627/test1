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

test('回到你的速度：最響一擊那一刻，一圈 16／8／4 拍都有一層剛好和穩鼓同速，其他層是整數倍；之後越拉越快到兩倍', () => {
  const g = S.make(S.BACK, 1); g.labIllu({ guard: false, accel: 0 }); g.step(1 / 60, {}); assert.equal(g.T.RISSET_M, 6);
  for (const len of [16, 8, 4]) {
    const T = len * 0.75, rate = (k) => { const e = 1e-6; return R.layerBeats(k, g.T) * (e + e * e / 2) / 1.5 / (e * T); };
    const ks = [0, 1, 2, 3].map((k) => rate(k) * 0.75); assert.ok(ks.some((v) => Math.abs(v - 1) < 1e-4), len + ' 拍：' + ks);
    for (const v of ks) assert.ok(Math.abs(Math.log2(v) - Math.round(Math.log2(v))) < 1e-4);
  }
  const a = R.beatPhases(2, null, g.T); assert.equal(a.length, 24); for (let i = 1; i < 24; i++) assert.ok(a[i] > a[i - 1]); assert.ok(a[23] < 1);
  const gap0 = a[1] * 12, gapN = (1 - a[23]) * 12; assert.ok(Math.abs(gap0 - 0.75) < 0.03, '第一下 ' + gap0); assert.ok(Math.abs(gapN - 0.375) < 0.01, '最後 ' + gapN);
  // beatsBetween 和表一致、沒有漏拍
  const t0 = g.cycle.start, bs = R.beatsBetween(t0, t0 + 12 - 1e-6, g, { includeBlind: true, includeQuiet: true }).filter((b) => b.k === 2);
  assert.equal(bs.length, 24); bs.forEach((b, i) => near(b.t, t0 + a[i] * 12));
  g.labIllu({ steady: false, push: 'dist', bar: false }); assert.equal(g.T.RISSET_M, 7); assert.equal(g.T.BAR_RETURN, false);
});

test('整關：預設直接開最新版（第 7 種），按 1、6、7 換；規則檔本身預設仍是關', () => {
  const src = read('index.html'); assert.match(src, /ILLU_BAR\[q === 6 \? 6 : 7\]/); assert.match(src, /RHYTHM_ON = LAB === 'illu' \|\| \(!LAB && !MOVES_OFF_Q/);
  const g = R.createLevel({ seed: 3, level: R.resolveLevel(LV), startZone: 4, T: { BAR_MODE: true, BAR_RETURN: true, PACE_BY: 'stir', MOVES_MODE: true } }); g.step(0, {});
  let t = run(g, 0, 2).t; assert.equal(g.barInfo.len, 16); const i0 = g.cycle.index;
  g.setRhythm({ steady: false, push: 'dist', bar: false, ret: false }); t = run(g, t, 0.5).t; assert.equal(g.barInfo, null); assert.equal(g.cycle.index, i0);
  g.setRhythm({ bar: true, ret: true, push: 'stir' }); run(g, t, 0.5); assert.ok(g.barInfo); assert.equal(g.T.STEADY_MODE, true); assert.equal(g.cycle.index, i0);
});

test('亂按多半踩不準、跟得準的照樣踩得準（模擬，不是真人）', () => {
  assert.ok(S.play(S.BAR, { rate: 3 }, { secs: 40 }).hit < 0.35); assert.ok(S.play(S.BAR, { sigma: 0.03 }, { secs: 40 }).hit > 0.9);
});

test('聲音：被追時小節制照打最響一擊；畫面用聽到的時間', () => {
  assert.match(read('audio.js'), /huntInf\(\) && !barOn\(\)/); assert.match(read('feat-illu.js'), /I\.bar && host\.heard/);
  assert.match(read('index.html'), /Rules\.barInfo\(heardT\(game\.time\), game\)/);
});

test('補救拍的大圈：只踩穩鼓時縮到底一定是一下穩鼓，離原本那下低鼓不到半拍；聲音晚到時多等那麼久才算沒按', () => {
  const open = (i) => {
    const g = S.make(S.BACK, i + 1, { CONTACT_MODE: 'mix' }), q = g.guards[0]; g.labIllu({ guard: false });
    let t = run(g, 0, 4 + i * 0.37).t;
    for (let k = 0; k < 120 && !g.reflex; k++) { t += 1 / 60; Object.assign(q, { active: true, x: g.player.x + 1.7, z: g.player.z, yaw: R.yawTo(-1, 0) }); if (!k) q.state = 'patrol'; g.step(t, {}); }
    assert.ok(g.reflex); return { g, t };
  };
  for (let i = 0; i < 30; i++) {
    const { g, t } = open(i), at = g.reflex.at, K = g.T;
    near(at / 0.75, Math.round(at / 0.75), '落在穩鼓'); assert.ok(at - t >= K.REFLEX_LEAD - 1e-6);
    const low = g.bass.anchor + Math.ceil((t + K.REFLEX_LEAD - g.bass.anchor) / K.BASS_PERIOD) * K.BASS_PERIOD;
    assert.ok(Math.abs(at - low) <= 0.75 + 1e-6);
  }
  for (const [lag, ok] of [[0, false], [0.25, true]]) {   // 聲音晚 0.25 秒：按下去時程式時間已經過了 at + 0.25
    const { g, t } = open(1), at = g.reflex.at; let u = t;
    while (u < at + 0.25) { u += 1 / 60; g.step(u, { lag }); }
    g.step(u + 1 / 60, { lag, foot: 'L', footAt: at }); assert.equal(!g.hunted, ok);
  }
});

test('加速拉長：旁邊的鼓照自己的週期走，平常、起疑、被追都不重來；最響一擊、掩護窗、感知的圈逐幀不變', () => {
  const run2 = (accel) => {
    const g = S.make(S.BACK, 1, { BAR_ACCEL: accel }), log = []; g.labIllu({ guard: false, hold: 16 });
    for (let i = 1; i < 60 * 50; i++) { if (i === 1500) g.labIllu({ hold: 4 }); g.step(i / 60, {}); const c = g.cycle; log.push([c.p, c.T, c.blind, c.start, c.index]); if (accel) { assert.equal(c.accel.T, accel * 0.75); assert.ok(Math.abs(c.accel.index + c.accel.p - (i / 60 - c.t0) / c.accel.T) < 1e-6); } else assert.equal(c.accel, null); }
    return { g, log };
  };
  const old = run2(0), a = run2(32), b = run2(64);
  assert.deepEqual(a.log, old.log); assert.deepEqual(b.log, old.log); assert.equal(a.g.T.RISSET_M, 12); assert.equal(b.g.T.RISSET_M, 24);
  for (const g of [a.g, b.g]) {   // 每圈開頭有一層和穩鼓同速；掩護窗裡照樣不給拍
    const T = g.cycle.accel.T, t0 = g.cycle.t0 + 2 * T, bs = R.beatsBetween(t0 - 1e-6, t0 + 3, g, { includeBlind: true, includeQuiet: true });
    assert.ok([0, 1, 2, 3].some((k) => { const q = bs.filter((x) => x.k === k); return q.length > 2 && Math.abs(q[1].t - q[0].t - 0.75) < 0.03; }));
    const t = g.time; for (const x of R.beatsBetween(t, t + 6, g)) assert.ok(!R.blindWindows(t - 1, t + 7, g).some((w) => x.t >= w.from && x.t < w.to));
  }
  a.g.labIllu({ accel: 0 }); a.g.step(50, {}); assert.equal(a.g.cycle.accel, null); assert.equal(a.g.T.RISSET_M, 6);
  a.g.labIllu({ accel: 7 }); assert.equal(a.g.T.BAR_ACCEL, 0);
});

test('加速拉長：急迫感最高 0.5，被追約 8 秒到頂；以前的樣子仍到 1', () => {
  const drive = (accel) => { const g = S.make(S.BACK, 1, { BAR_ACCEL: accel }); g.labIllu({ guard: false }); g.step(1 / 60, {}); let at = null, mx = 0;
    for (let i = 2; i < 60 * 14; i++) { g.hunted = true; g.stir.v = 0; g.step(i / 60, {}); mx = Math.max(mx, g.drive); if (at == null && g.drive >= 0.4999) at = i / 60; } return { at, mx }; };
  const s = drive(32); assert.ok(s.mx <= 0.5 + 1e-9); assert.ok(s.at > 7 && s.at < 9, '幾秒到頂 ' + s.at); assert.ok(drive(0).mx > 0.9);
});

test('中間的圈：預設跟著鼓，按鍵只留記號；?mid=old 與舊節奏用原本的', () => {
  const src = read('index.html'); assert.match(src, /MID_RING = URLQ\.get\('mid'\) !== 'old'/); assert.match(src, /Rules\.barInfo\(heardT\(num\(game\.time, 0\)\), game\)/);
  assert.match(src, /MID_RING && FEET_Q && K\(\)\.BAR_MODE/); assert.match(src, /accel=24（預設，暫選）/);
});
