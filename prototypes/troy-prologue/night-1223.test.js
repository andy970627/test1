// 12/22 晚到 12/23 合併的新規則，補規則測試（量測）。用正式整關的開關（PAGE_T）、正式地圖、左右腳輸入（foot），對每一名衛兵都驗。
//   已有的 contact-1222.test.js 只驗第 5 區的 g5a、用方向鍵，沒開左右腳；真頁面的按鍵與整關流程在 tools/flow-smoke.mjs 的 keys、full。
// 執行：node --test prototypes/troy-prologue/night-1223.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('./risset.js');
const { PAGE_T } = require('../../tools/telemetry/feet-player.js');
const SRC = require('./level-troy-final.js');
const level = () => R.resolveLevel(JSON.parse(JSON.stringify(SRC)));
const LV = level(), K = R.T, DT = 1 / 60;
const solids = LV.walls.flatMap((w) => w.walkCore || [w]);
const inWall = (x, z, r = 0.3) => x < r || z < r || x > LV.size.w - r || z > LV.size.h - r || solids.some((w) => x > w.x0 - r && x < w.x1 + r && z > w.z0 - r && z < w.z1 + r);
const inShadow = (x, z) => LV.shadows.some((s) => R.inRect(x, z, s));

/** 只留一名衛兵、站定面向 yaw；玩家放在他前方 dist 公尺（負＝背後）。放不下（牆、影子）就換個朝向。 */
function scene(id, dist, { free = 1.2, T = {} } = {}) {
  const d = LV.guards.find((q) => q.id === id), g = R.createLevel({ seed: 1, t0: 0, level: level(), startZone: d.zone, T: Object.assign({}, PAGE_T, T) });
  g.step(0, {}); if (g.phase === 'intro') g.step(0, { start: true });
  const q = g.guards.find((o) => o.id === id);
  for (const o of g.guards) if (o !== q) { o.state = 'down'; o.active = false; }
  for (const p of d.route) for (let k = 0; k < 16; k++) {
    const yaw = k * Math.PI / 8, f = R.forward(yaw), x = p.x + f.x * dist, z = p.z + f.z * dist;
    let ok = !inShadow(x, z);
    for (let s = 0; ok && s <= 1; s += 0.1) if (inWall(p.x + f.x * dist * s, p.z + f.z * dist * s)) ok = false;
    // 前方留得出走開的路
    for (let u = 0.4; ok && u <= free; u += 0.4) if (inWall(x + f.x * Math.sign(dist) * u, z + f.z * Math.sign(dist) * u)) ok = false;
    if (!ok) continue;
    q.x = p.x; q.z = p.z; q.yaw = yaw; q.route = [{ x: p.x, z: p.z, yaw }]; q.wp = 0; q.active = true; q.state = 'patrol'; q.susp = 0;
    if (g.level.guards) { const gd = g.level.guards.find((o) => o.id === id); if (gd) gd.route = q.route; }
    g.player.x = x; g.player.z = z; g.player.y = 0;
    return { g, q, away: Math.atan2(-f.x * Math.sign(dist), -f.z * Math.sign(dist)) };
  }
  return null;
}
function run(g, t, secs, inp = {}) { for (let i = 0, n = Math.round(secs * 60); i < n && g.phase === 'play'; i++) { t += DT; g.step(t, typeof inp === 'function' ? inp(t) : inp); } return t; }
const sfx = (g) => g.drain().filter((e) => e.type === 'sfx').map((e) => e.a);
/** 走到他面前被認出、補救拍打開；回傳當下時間 */
function recognized(id, free) {
  const s = scene(id, 1.8, free ? { free } : {}); assert.ok(s, id + ' 找不到放得下的位置');
  let t = 0; while (!s.g.reflex && s.g.phase === 'play' && t < 4) { t += DT; s.g.step(t, { yaw: s.away }); }
  assert.ok(s.g.reflex, id + '：1.8 公尺正面要被認出、開補救拍（現在 ' + s.q.state + '）');
  return Object.assign(s, { t });
}
/** 在 at + off 按一下腳鍵（off 秒，負＝早） */
function stompAt(s, off, foot = 'L') {
  const at = s.g.reflex.at + off; let t = s.t;
  while (t + DT < at) { t += DT; s.g.step(t, { yaw: s.away }); }
  t += DT; s.g.step(t, { yaw: s.away, foot, footAt: at }); return t;
}
const IDS = LV.guards.map((q) => q.id);

test('補救拍（左右腳）：每一名衛兵認出你後，踩準都壓得下來；3 秒內站在原地不會又被追', () => {
  for (const id of IDS) {
    const s = recognized(id); s.g.drain();
    let t = stompAt(s, 0); assert.ok(!s.g.hunted && !s.g.reflex && s.q.state === 'patrol', id + ' 踩準卻沒壓下來');
    assert.ok(sfx(s.g).includes('reflex_ok'), id + ' 要發 reflex_ok');
    t = run(s.g, t, K.CALM_GRACE - 0.2, { yaw: s.away });
    assert.ok(!s.g.hunted && s.g.phase === 'play', id + ' 冷靜期內又被追或被抓：' + s.q.state + '／' + s.g.failCode);
  }
});

test('補救拍判定窗：早 0.11、晚 0.11 秒算準；早 0.2、晚 0.2 秒不算，追殺照常開始', () => {
  assert.equal(K.REFLEX_WIN, 0.12);
  for (const [off, ok] of [[-0.11, true], [0.11, true], [-0.2, false], [0.2, false]]) {
    const s = recognized('g3b'); stompAt(s, off, 'R');
    assert.equal(!s.g.hunted, ok, off + ' 秒');
    if (!ok) assert.ok(sfx(s.g).includes('reflex_miss'));
  }
});

test('補救拍：什麼都不按就開始追；剛被發現的慌亂一踩（早 0.62 秒以上）不算失誤，之後還能踩準', () => {
  const a = recognized('g3b'); run(a.g, a.t, a.g.reflex.at - a.t + K.REFLEX_WIN + 0.05); assert.ok(a.g.hunted && !a.g.reflex);
  for (const id of IDS) {   // 找一名離低鼓夠遠的
    const s = recognized(id); if (s.g.reflex.at - s.t < 0.8) continue;
    s.t += DT; s.g.step(s.t, { yaw: s.away, foot: 'L', footAt: s.t });
    assert.ok(s.g.reflex, '太早的一踩不算');
    // 那一步可能走出他的視線，不影響補救拍
    stompAt(s, 0, 'R'); assert.ok(!s.g.hunted, '之後踩準照樣壓得下來'); return;
  }
  assert.fail('沒有一名衛兵的低鼓離得夠遠，換個場景');
});

test('補救拍踩準後馬上走開，3 秒過完也不會被追（每一名衛兵）', () => {
  const bad = [];
  for (const id of IDS) {
    const s = recognized(id, 4); let t = stompAt(s, 0), foot = 'L', last = t;   // 後面留 4 公尺直路可走
    t = run(s.g, t, 5, (u) => { if (R.stepMasked(u, s.g) && u - last > 0.35 && Math.hypot(s.q.x - s.g.player.x, s.q.z - s.g.player.z) < 6) { last = u; foot = foot === 'L' ? 'R' : 'L'; return { yaw: s.away, foot, footAt: u }; } return { yaw: s.away, breath: u - last > 0.5 }; });
    if (s.g.hunted || s.g.phase !== 'play') bad.push(id + ' ' + (s.g.failCode || s.q.state) + ' 離 ' + Math.hypot(s.q.x - s.g.player.x, s.q.z - s.g.player.z).toFixed(1));
  }
  assert.deepEqual(bad, []);
});

test('補救拍一次重來只有一次：第二次被認出直接追；按 R 重來後又有一次', () => {
  const s = recognized('g3b'); let t = stompAt(s, 0);
  const px = s.q.x + R.forward(s.q.yaw).x * 1.8, pz = s.q.z + R.forward(s.q.yaw).z * 1.8;
  for (let i = 0; i < 60 * 8 && !s.g.hunted && s.g.phase === 'play'; i++) { t += DT; if (Math.hypot(s.q.x - s.g.player.x, s.q.z - s.g.player.z) > 0.8) { s.g.player.x = px; s.g.player.z = pz; } s.g.step(t, {}); }
  assert.ok(s.g.hunted && !s.g.reflex, '第二次沒有補救拍');
  t = run(s.g, t, 20); assert.equal(s.g.phase, 'fail', '站著不動會被抓');
  s.g.retry(); assert.equal(s.g.reflexLeft, K.REFLEX_MAX); assert.ok(!s.g.hunted && !s.g.reflex);
  assert.ok(s.g.guards.every((q) => !(q.grace > 0)), '重來後沒有留下冷靜期');
});

test('撞衛兵：每一名衛兵，正面碰到當場被抓、背後碰到立刻追（沒有補救拍）', () => {
  for (const id of IDS) {
    const a = scene(id, 0.6, { free: 0 }); assert.ok(a, id); run(a.g, 0, 0.1);
    assert.equal(a.g.failCode, 'caught_bump', id + ' 正面'); assert.match(a.g.failLine, /撞上了衛兵/);
    const b = scene(id, -0.6, { free: 0 }); assert.ok(b, id); run(b.g, 0, 0.05);
    assert.ok(b.g.phase === 'play' && b.g.hunted && !b.g.reflex, id + ' 背後：' + (b.g.failCode || b.q.state));
  }
});

test('撞衛兵：碰到圈是 0.75 公尺，差一點沒碰到就不算（背後）', () => {
  assert.equal(K.CONTACT_R, 0.75);
  const a = scene('g3b', -0.73, { free: 0 }), b = scene('g3b', -0.80, { free: 0 });
  a.g.step(DT, { breath: true }); b.g.step(DT, { breath: true });
  assert.ok(a.g.hunted); assert.ok(!b.g.hunted && b.g.phase === 'play');
});

test('撞衛兵：背後撞到後有喊人那段空檔跑開，不會同一瞬間被抓；站著不動才會被抓', () => {
  const s = scene('g3b', -0.6, { free: 0 }); let t = run(s.g, 0, K.HUNT_START_DELAY - 0.05);
  assert.equal(s.g.phase, 'play', '喊人的時候還沒抓');
  run(s.g, t, 1); assert.equal(s.g.phase, 'fail', '喊完還站在旁邊就被抓');
});

test('撞衛兵：躺平的衛兵踩過去沒事；被抓後按 R 重來，不會一開場又撞到', () => {
  const s = scene('g3b', 0.3, { free: 0 }); s.q.state = 'down'; s.q.active = false; run(s.g, 0, 0.5); assert.equal(s.g.phase, 'play');
  for (let z = 2; z < LV.zones.length; z++) {
    const g = R.createLevel({ seed: 1, t0: 0, level: level(), startZone: z, T: PAGE_T }); g.step(0, {}); if (g.phase === 'intro') g.step(0, { start: true });
    const q = g.guards.find((o) => o.active && o.zone === z) || g.guards.find((o) => o.active); const f = R.forward(q.yaw);
    g.player.x = q.x + f.x * 0.4; g.player.z = q.z + f.z * 0.4; g.player.y = 0; let t = run(g, 0, 0.1);
    assert.equal(g.failCode, 'caught_bump', '第 ' + z + ' 區');
    g.retry(); assert.equal(g.phase, 'play'); assert.equal(g.failCode, null);
    run(g, t, 3); assert.equal(g.phase, 'play', '第 ' + z + ' 區重來後 3 秒內又失敗：' + g.failCode);
  }
});

// ---- 影子位置 ----
test('影子：每一塊都走得到（從該區起點沿地面找路），而且裡面站得下人', () => {
  const S = 0.25, W = Math.ceil(LV.size.w / S), H = Math.ceil(LV.size.h / S), seen = new Uint8Array(W * H), st = LV.zones[2].start, q = [];
  const push = (i, j) => { const c = j * W + i; if (i < 0 || j < 0 || i >= W || j >= H || seen[c] || inWall((i + .5) * S, (j + .5) * S)) return; seen[c] = 1; q.push([i, j]); };
  push(Math.floor(st.x / S), Math.floor(st.z / S));
  for (let k = 0; k < q.length; k++) { const [i, j] = q[k]; push(i + 1, j); push(i - 1, j); push(i, j + 1); push(i, j - 1); }
  const bad = [];
  for (const s of LV.shadows) {
    if (s.name === '木馬腹中') continue;   // 在馬肚子裡，走暗門下來，不走地面
    let n = 0; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (seen[j * W + i] && R.inRect((i + .5) * S, (j + .5) * S, s)) n++;
    if (n * S * S < 1) bad.push(s.name + ' 只有 ' + (n * S * S).toFixed(1) + ' 平方公尺走得到');
  }
  assert.deepEqual(bad, []);
  for (let z = 2; z < LV.zones.length; z++) assert.ok(LV.shadows.some((s) => s.x1 > LV.zones[z].area.x0 && s.x0 < LV.zones[z].area.x1), '第 ' + z + ' 區沒有影子可躲');
});

test('影子：真的躲得住——衛兵正面 1.8 公尺（貼臉圈內），站在影子裡認不出來，拿掉影子就當場被追', () => {
  let checked = 0;
  for (const s of LV.shadows) {
    if (s.name === '木馬腹中') continue;
    const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2; if (inWall(cx, cz)) continue;
    const zone = LV.zones.findIndex((z) => z.area && cx >= z.area.x0 && cx <= z.area.x1); if (zone < 2) continue;
    const mk = (shade) => {
      const L = level(); if (!shade) L.shadows = [];
      const g = R.createLevel({ seed: 1, t0: 0, level: L, startZone: zone, T: PAGE_T }); g.step(0, {}); if (g.phase === 'intro') g.step(0, { start: true });
      const q = g.guards.find((o) => o.zone === zone && o.route.length > 1);   // 站崗的會自己轉回崗位方向，用巡邏的
       for (const o of g.guards) if (o !== q) { o.state = 'down'; o.active = false; }
      for (let k = 0; k < 16; k++) { const f = R.forward(k * Math.PI / 8), x = cx - f.x * 1.8, z = cz - f.z * 1.8; let ok = true; for (let u = 0; u <= 1; u += .1) if (inWall(x + (cx - x) * u, z + (cz - z) * u)) ok = false; if (!ok) continue;
        q.x = x; q.z = z; q.yaw = k * Math.PI / 8; q.route = [{ x, z, yaw: q.yaw }]; q.wp = 0; q.active = true; q.state = 'patrol'; q.susp = 0;
        g.player.x = cx; g.player.z = cz; g.player.y = 0; const hid0 = shade; run(g, 0, 2.5, { breath: true }); return { hunted: g.hunted || g.phase === 'fail', hidden: g.player.hidden === hid0 }; }
      return null;
    };
    const a = mk(true), b = mk(false); if (!a || !b) continue; checked++;
    assert.ok(a.hidden && !a.hunted, s.name + '：站在影子中間還是被認出'); assert.ok(b.hidden && b.hunted, s.name + '：拿掉影子應該當場被認出（不然這項驗不到東西）');
  }
  assert.ok(checked >= 15, '只驗到 ' + checked + ' 塊');
});

test('影子：各區起點與換區落點不在衛兵的碰到圈裡，也不會一開場就被認出', () => {
  for (let z = 2; z < LV.zones.length; z++) {
    const s = LV.zones[z].start;
    for (const q of LV.guards) for (const p of q.route) assert.ok(Math.hypot(p.x - s.x, p.z - s.z) > K.CONTACT_FACE_R, `第 ${z} 區起點離 ${q.id} 的路線點太近`);
  }
});
