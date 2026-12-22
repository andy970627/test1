// 12/22 貼身例外（CONTACT_MODE）：碰到圈、貼臉圈、大衝穿不過人。規則預設關，整關由頁面用 ?contact= 打開。
// 執行：node --test prototypes/troy-prologue/contact-1222.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const R = require('./risset.js');
const LV = () => R.resolveLevel(require('./level-troy-final.js'));
const FULL = { TERRAIN_MODE: 'open', STEP_MODE: 'manual', MANUAL_TRIGGER: 'light', HUNT_MODE: 'mgs' };
// 窄巷（第 5 區）站崗的 g5a：站在 (58, 23)、面朝東；另一名先放倒，只看他
function mk(T) {
  const g = R.createLevel({ level: LV(), startZone: 5, T: Object.assign({}, FULL, T) }); g.step(0, {});
  for (const q of g.guards) if (q.id !== 'g5a') { q.state = 'down'; q.active = false; }
  return g;
}
const G = (g) => g.guards.find((q) => q.id === 'g5a');
function run(g, t0, secs, inp) { let t = t0; const n = Math.round(secs * 60); for (let i = 0; i < n && g.phase === 'play'; i++) { t += 1 / 60; g.step(t, typeof inp === 'function' ? inp(t) : inp); } return t; }
function untilBlind(g, t0) { let t = t0; for (let i = 0; i < 60 * 30 && !g.cycle.blind; i++) { t += 1 / 60; g.step(t, { breath: true }); } assert.ok(g.cycle.blind, '等到最響的一擊'); return t; }

test('預設關：貼著衛兵正面站 1 秒，照舊沒有被抓也沒有被追', () => {
  const g = mk({}); g.player.x = 58.5; g.player.z = 23;
  run(g, 0, 1, { breath: true });
  assert.strictEqual(g.phase, 'play'); assert.notStrictEqual(G(g).state, 'hunted');
});

test('mix：正面碰到當場被抓，原因是撞上衛兵', () => {
  const g = mk({ CONTACT_MODE: 'mix' }); g.player.x = 58.5; g.player.z = 23;
  run(g, 0, 0.1, { breath: true });
  assert.strictEqual(g.phase, 'fail'); assert.strictEqual(g.failCode, 'caught_bump');
  assert.strictEqual(g.failCause, 'bump'); assert.match(g.failLine, /撞上了衛兵/);
});

test('mix：背後碰到，他立刻轉身追，沒有補救拍', () => {
  const g = mk({ CONTACT_MODE: 'mix' }); g.player.x = 57.4; g.player.z = 23;
  run(g, 0, 0.05, { breath: true });
  assert.strictEqual(g.phase, 'play'); assert.strictEqual(G(g).state, 'hunted'); assert.ok(g.hunted);
  assert.ok(!g.reflex, '沒有補救拍');
});

test('fail：背後碰到也當場被抓；hunt：正面碰到是立刻追', () => {
  const a = mk({ CONTACT_MODE: 'fail' }); a.player.x = 57.4; a.player.z = 23; run(a, 0, 0.05, {});
  assert.strictEqual(a.phase, 'fail');
  const b = mk({ CONTACT_MODE: 'hunt' }); b.player.x = 58.5; b.player.z = 23; run(b, 0, 0.05, {});
  assert.strictEqual(b.phase, 'play'); assert.strictEqual(G(b).state, 'hunted');
});

test('碰到圈在最響的一擊、影子裡也照算', () => {
  const g = mk({ CONTACT_MODE: 'mix' }); g.player.x = 54; g.player.z = 26;
  const t = untilBlind(g, 0);
  g.player.x = 58.5; g.player.z = 23; g.step(t + 1 / 60, { breath: true });
  assert.strictEqual(g.phase, 'fail');
});

test('貼臉圈：正面 1.8 公尺被看到，跳過查看直接追；關掉（0）就照舊慢慢起疑', () => {
  const g = mk({ CONTACT_MODE: 'mix' }); g.player.x = 59.8; g.player.z = 23;
  run(g, 0, 1.2, { breath: true });   // 最響的一擊最長 0.6 秒，過了就該看到
  assert.strictEqual(G(g).state, 'hunted'); assert.strictEqual(g.phase, 'play');
  const h = mk({ CONTACT_MODE: 'mix', CONTACT_FACE_R: 0 }); h.player.x = 59.8; h.player.z = 23;
  run(h, 0, 0.3, { breath: true });
  assert.notStrictEqual(G(h).state, 'hunted');
});

test('貼臉圈不看背後：背後 1.2 公尺屏息站著不會被追，最響的一擊照樣能暗殺', () => {
  const g = mk({ CONTACT_MODE: 'mix' }); g.player.x = 56.8; g.player.z = 23;
  let t = run(g, 0, 0.5, { breath: true, crouch: true });
  assert.strictEqual(G(g).state, 'patrol');
  t = untilBlind(g, t);
  g.step(t + 1 / 60, { takedown: true, breath: true });
  assert.strictEqual(G(g).state, 'down', '暗殺成功'); assert.strictEqual(g.phase, 'play'); assert.ok(!g.hunted);
});

test('大衝穿不過人：關著會穿到他前面，開著停在背後的碰到圈', () => {
  for (const mode of ['off', 'mix']) {
    const g = mk({ CONTACT_MODE: mode }); g.player.x = 54; g.player.z = 26;
    const t = untilBlind(g, 0);
    g.player.x = 56.4; g.player.z = 23;
    g.step(t + 1 / 60, { mx: 1, mz: 0, dash: true });
    if (mode === 'off') assert.ok(g.player.x > 58.5, '現況：穿過去了，x ' + g.player.x.toFixed(2));
    else { assert.ok(g.player.x < 58, '停在背後，x ' + g.player.x.toFixed(2)); assert.strictEqual(G(g).state, 'hunted'); }
  }
});

// 12/23 使用者在決定卡選「把影子移開巡邏線」：窄巷「巷尾的暗角」原本蓋在 g5b 的南北巡邏線上，躲進去會被撞到
test('巷尾的暗角不在 g5b 的巡邏線上：影子裡每一點離路線都超過碰到圈', () => {
  const L = require('./level-troy-final.js');
  const s = L.shadows.find((w) => w.name === '巷尾的暗角'), r = L.guards.find((q) => q.id === 'g5b').route;
  assert.ok(r.every((p) => p.x === r[0].x), 'g5b 是南北直線');
  const gap = Math.max(s.x0 - r[0].x, r[0].x - s.x1);
  assert.ok(gap >= R.T.CONTACT_R + 0.1, '離巡邏線 ' + gap.toFixed(2) + ' 公尺');
  assert.ok(s.x1 - s.x0 >= 2 && s.z1 - s.z0 >= 3, '影子大小沒有縮');
});

// 只驗「不會被撞到」：站太久被聽到呼吸、憋太久換氣是原本就有的規則，不在這裡驗
test('mix：躲在巷尾的暗角、衛兵靠近就屏息，g5b 巡過 60 秒都不會撞到人', () => {
  const g = R.createLevel({ level: LV(), startZone: 5, T: Object.assign({}, FULL, { CONTACT_MODE: 'mix' }) }); g.step(0, {});
  for (const q of g.guards) if (q.id !== 'g5b') { q.state = 'down'; q.active = false; }
  const s = g.level.shadows.find((w) => w.name === '巷尾的暗角');
  g.player.x = s.x1 - 0.05; g.player.z = (s.z0 + s.z1) / 2;   // 影子裡離巡邏線最近的那一側
  const q = g.guards.find((w) => w.id === 'g5b'); let near = 9, t = 0;
  for (let i = 0; i < 60 * 60 && g.phase === 'play'; i++) {
    t += 1 / 60; const d = Math.hypot(q.x - g.player.x, q.z - g.player.z); near = Math.min(near, d); g.step(t, { breath: d < 3 });
  }
  assert.notStrictEqual(g.failCode, 'caught_bump', '沒有被撞到');
  assert.ok(near < 1.2 && near > R.T.CONTACT_R, '衛兵從旁邊走過但沒碰到（最近 ' + near.toFixed(2) + ' 公尺）');
});

// 12/23 審查串找到：貼臉圈不看冷靜期，補救拍踩準後下一幀又被追（這時已經沒有補救拍，等於直接追殺）
test('貼臉圈＋補救拍：正面 1.8 公尺被認出後踩準，有 CALM_GRACE 秒可以走開；賴著不走才會再被追', () => {
  const g = mk({ CONTACT_MODE: 'mix' }); g.player.x = 59.8; g.player.z = 23;
  let t = 0; for (let i = 0; i < 180 && !g.reflex; i++) { t += 1 / 60; g.step(t, { breath: true }); }
  assert.ok(g.reflex && G(g).state === 'hunted', '被認出、補救拍開著');
  const at = g.reflex.at;
  while (t + 1 / 60 < at) { t += 1 / 60; g.step(t, {}); }
  g.step(at, { mx: 1, mz: 0, moveAt: at }); t = at;
  assert.ok(!g.hunted && !g.reflex && G(g).state === 'patrol', '踩準：不追');
  t = run(g, t, R.T.CALM_GRACE - 0.5, {});
  assert.ok(!g.hunted && G(g).state !== 'hunted', '冷靜期內站在他面前也不會馬上又被追');
  assert.strictEqual(g.phase, 'play');
  g.player.x = 59.8; g.player.z = 23;   // 踩那一步會往前走，放回他面前
  run(g, t, 3, {});
  assert.ok(g.hunted || g.phase === 'fail', '冷靜期過了還賴在面前，照樣被追');
});

test('冷靜期不擋碰到圈：補救拍踩準後撞上去照樣被抓', () => {
  const g = mk({ CONTACT_MODE: 'mix' }); g.player.x = 59.8; g.player.z = 23;
  let t = 0; for (let i = 0; i < 180 && !g.reflex; i++) { t += 1 / 60; g.step(t, { breath: true }); }
  const at = g.reflex.at;
  while (t + 1 / 60 < at) { t += 1 / 60; g.step(t, {}); }
  g.step(at, { mx: 1, mz: 0, moveAt: at }); t = at;
  assert.ok(!g.hunted);
  g.player.x = 58.5; run(g, t, 0.1, {});
  assert.strictEqual(g.failCode, 'caught_bump');
});

// 12/23 使用者在決定卡選「修 5 塊，雕像那塊先不動」：影子的邊緣不壓在巡邏線上
test('整關影子都不在巡邏線的碰到圈裡（雕像的影子除外，等發表後跟畫面一起看）', () => {
  const L = require('./level-troy-final.js'), need = R.T.CONTACT_R + 0.1, bad = [];
  for (const q of L.guards) for (const s of L.shadows) {
    if (s.name === '雕像的影子') continue;
    const r = q.route.length > 1 ? q.route : [q.route[0], q.route[0]]; let m = 9;
    for (let i = 0; i < r.length - 1; i++) { const n = Math.max(1, Math.ceil(Math.hypot(r[i + 1].x - r[i].x, r[i + 1].z - r[i].z) / 0.05));
      for (let k = 0; k <= n; k++) { const x = r[i].x + (r[i + 1].x - r[i].x) * k / n, z = r[i].z + (r[i + 1].z - r[i].z) * k / n;
        m = Math.min(m, Math.hypot(Math.max(s.x0 - x, 0, x - s.x1), Math.max(s.z0 - z, 0, z - s.z1))); } }
    if (m < need) bad.push(q.id + ' ' + s.name + ' ' + m.toFixed(2));
  }
  assert.deepStrictEqual(bad, []);
});
