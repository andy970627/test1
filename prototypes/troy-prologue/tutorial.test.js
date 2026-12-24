// 12/20 支援：教學 A（腹中保底、Esc 直接下馬、回木馬重走）、教學 C（木馬下衛兵先往西走）。Andy 決定，jerry 在支援頻道代為拍板。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('./risset.js');
const RAW = require('./level-troy-final.js');
const LV = () => R.resolveLevel(JSON.parse(JSON.stringify(RAW)));
const MAIN = { COVER_MODE: true, TERRAIN_MODE: 'open', STEP_MODE: 'manual', MANUAL_TRIGGER: 'light', HUNT_MODE: 'mgs', HORSE_MODE: true };
function mk(zone, T) { const g = R.createLevel({ level: LV(), startZone: zone, T: Object.assign({}, MAIN, T || {}) }); g.step(0, {}); return g; }
function run(g, t0, secs, inp) { let t = t0; const out = []; for (let i = 0, n = Math.round(secs * 60); i < n; i++) { t += 1 / 60; g.step(t, typeof inp === 'function' ? inp(t) : inp || {}); for (const e of g.drain()) out.push(e); } return { t, ev: out }; }
const sfx = (ev, a) => ev.filter((e) => e.type === 'sfx' && e.a === a);

test('教學 A 保底：腹中第一次起步後 BELLY_OPEN_AFTER 秒，沒亮滿也照樣開門', () => {
  const g = mk(1);
  assert.equal(g.zone, 1); assert.ok(g.player.inBelly);
  g.belly.t0 = 0;                                       // 當作 0 秒時起步過
  let r = run(g, 0, R.T.BELLY_OPEN_AFTER - 1);
  assert.equal(g.belly.ready, false, '還沒到時間');
  r = run(g, r.t, 2 + 20);                              // 過了時間，再等一個掩護窗
  assert.ok(g.belly.assist && g.belly.ready, '同伴照樣幫你');
  assert.ok(g.belly.open, '下一個掩護窗開門');
});

test('教學 A 保底：起步踩歪 BELLY_OPEN_MISSES 次，同伴照樣開門', () => {
  const g = mk(1);
  g.belly.misses = R.T.BELLY_OPEN_MISSES;
  const r = run(g, 0, 1);
  assert.ok(g.belly.ready && g.belly.assist);
  assert.equal(sfx(r.ev, 'belly_ready').length, 1);
});

test('教學 A：Esc 略過（inp.bellyOpen）立刻開門，走到暗門就下馬', () => {
  const g = mk(1);
  const r = run(g, 0, 1 / 60, { bellyOpen: true });
  assert.ok(g.belly.open);
  assert.equal(sfx(r.ev, 'trapdoor_open')[0].skip, true);
  const Z = g.level.zones[1].exit; g.player.x = Z.x; g.player.z = Z.z;
  run(g, r.t, 0.2);
  assert.equal(g.zone, 2, '爬下去了'); assert.equal(g.player.inBelly, false);
});

test('教學 A：木馬底下沒人在查看時按 E 回腹中，腹中練習重新來過；再下馬回到第 2 區', () => {
  const g = mk(2);
  const D = g.level.horse.drop; g.player.x = D.x; g.player.z = D.z;
  assert.equal(g.canReturnHorse(), true);
  let r = run(g, 0, 1 / 60, { takedown: true });
  assert.equal(sfx(r.ev, 'horse_return').length, 1);
  assert.equal(g.zone, 1); assert.ok(g.player.inBelly);
  assert.deepEqual([g.belly.n, g.belly.open, g.belly.t0], [0, false, null]);
  assert.equal(g.checkpoint, 2, '存檔點不倒退');
  r = run(g, r.t, 1 / 60, { bellyOpen: true });
  const Z = g.level.zones[1].exit; g.player.x = Z.x; g.player.z = Z.z;
  run(g, r.t, 0.2);
  assert.equal(g.zone, 2);
});

test('教學 A：被追、有人在查看、離木馬太遠時不能回木馬（E 照舊是暗殺）', () => {
  const g = mk(2);
  const D = g.level.horse.drop;
  g.player.x = D.x + R.T.HORSE_RETURN_R + 1; g.player.z = D.z;
  assert.equal(g.canReturnHorse(), false, '太遠');
  g.player.x = D.x; g.player.z = D.z;
  const q = g.guards.find((o) => o.zone === 2); q.state = 'checking';
  assert.equal(g.canReturnHorse(), false, '有人在查看');
  q.state = 'patrol'; g.hunted = true;
  assert.equal(g.canReturnHorse(), false, '被追');
  g.hunted = false;
  const g0 = mk(2, { HORSE_MODE: false }); g0.player.x = D.x; g0.player.z = D.z;
  assert.equal(g0.canReturnHorse(), false, '沒有腹中練習就沒有回木馬');
});

test('教學 C：落地點在暗門正下方；木馬下的衛兵開局先往西走，站著不動 10 秒內不會被起疑', () => {
  const H = LV().horse, S = LV().zones[2].start;
  assert.deepEqual([S.x, S.z], [H.trapdoor.x, H.trapdoor.z], '落地點＝暗門正下方');
  assert.deepEqual([H.drop.x, H.drop.z], [S.x, S.z], '回木馬的月光圈和落地點同一處');
  const g = mk(2), q = g.guards.find((o) => o.id === 'g2');
  assert.ok(g.player.hidden, '木馬肚子底下算在影子裡');
  let t = 0, minD = Infinity;
  for (let i = 0; i < 600; i++) { t += 1 / 60; g.step(t, {}); g.drain(); minD = Math.min(minD, Math.hypot(q.x - S.x, q.z - S.z)); assert.equal(q.state, 'patrol', (i / 60).toFixed(1) + ' 秒時還沒起疑'); }
  assert.ok(minD >= 4.9, '最近 ' + minD.toFixed(2) + ' 公尺');
});

// ---- 畫面這一層（index.html 沒有 node 能跑的畫面，做靜態檢查；實際節奏要在 Mac 上看） ----
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const body = (name) => {
  const i = html.indexOf('function ' + name + '(');
  assert.ok(i >= 0, '找不到 ' + name);
  let d = 0, j = html.indexOf('{', i);
  for (let k = j; k < html.length; k++) { if (html[k] === '{') d++; else if (html[k] === '}' && --d === 0) return html.slice(i, k + 1); }
  throw new Error(name + ' 沒有結尾');
};
test('教學 A 畫面：開始踩之後接分段短句，按 Enter 送 bellyOpen，回木馬時重走腹中', () => {
  assert.match(body('introWalk'), /if \(TEACH_ON\) teachBoxStart\(\)/);
  assert.match(body('readInput'), /bellyOpen: !!pend\.bellyOpen/);
  const ev = body('teachEvent');
  assert.match(ev, /e\.a === 'horse_return'/);
  assert.match(ev, /CAL\.done = true; introWalk\(\)/);
  assert.match(ev, /teachDropHint\(TEACH_BELLY\)/, '下馬時把腹中的句子收掉');
});
test('教學 B 畫面：落地一行踩準 3 步或 6 秒就退；落地 60 秒後主動教的提示不出，「又錯了」那一層照出', () => {
  assert.match(html, /const TEACH_LAND_MS = READ\.hold \? 9000 : 6000, TEACH_LAND_STEPS = READ\.hold \? 6 : 3, TEACH_QUIET_S = 60;/, '沒開 ?hold 時照舊 6 秒、3 步');
  const m = body('teachMuted');
  assert.match(m, /num\(e\.level, 0\) >= 2\) return false/);
  assert.match(html, /if \(!teachMuted\(e\)\) \{ const ht = trimHint\(e\)/);
  for (const k of ['takedown', 'gate', 'check', 'hunted', 'panic']) assert.ok(!html.match(/const TEACH_PROACTIVE = new Set\(\[[^\]]*'/ + k + "'"), k + ' 是第一次遇到才教的，不關');
});

test('教學 A 第二版：腹中練習清單三項都要真的做一次（踩準兩次、最響一擊踏出、屏息一秒），做完同伴開門；踩歪時同伴示範下一拍', () => {
  const ids = [...html.matchAll(/\{ id: '(\w+)', label: '[^']+', sub: '[^']+', need: (\d) \}/g)].map((m) => m[1] + m[2]);
  assert.deepEqual(ids, ['step2', 'loud1', 'breath1']);
  assert.match(body('teachBoxGot'), /pend\.bellyOpen = true/);
  assert.match(body('teachBoxGot'), /audio\.cue\('checkpoint'\)/);
  assert.match(body('teachDemo'), /loudestBeats\(Rules\.beatsBetween/);
  assert.match(body('teachDemo'), /audio\.cue\('companionKnock'\)/);
  assert.match(body('teachEvent'), /e\.a === 'belly_hush'\) teachDemo\(\)/);
  assert.match(body('teachBoxFrame'), /TB\.breathT >= 1/);
  assert.match(html, /#teachBox \.it\.pop \{ transform: scale\(1\.12\); \}/, '打勾只用大小變化');
  const A = fs.readFileSync(path.join(__dirname, 'audio.js'), 'utf8');
  assert.match(A, /companionKnock: function \(t\)/);
  assert.match(A, /'latchClick', 'companionKnock'\]/);
});

test('12/20 下馬不用 Enter：站在暗門木板旁按 E，同伴拉開木栓、就地爬下去；離木板太遠按 E 沒事', () => {
  const g = mk(1);
  const Z = g.level.zones[1].exit;
  g.player.x = Z.x - R.T.TRAPDOOR_OPEN_R - 0.5; g.player.z = Z.z;
  assert.equal(g.nearTrapdoor(), false);
  let r = run(g, 0, 1 / 60, { takedown: true });
  assert.equal(g.belly.open, false, '太遠');
  g.player.x = Z.x - R.T.TRAPDOOR_OPEN_R + 0.2;
  assert.equal(g.nearTrapdoor(), true);
  r = run(g, r.t, 1 / 60, { takedown: true });
  assert.ok(g.belly.open && g.belly.hand);
  assert.equal(sfx(r.ev, 'trapdoor_open')[0].hand, true);
  run(g, r.t, 0.2);
  assert.equal(g.zone, 2, '不用再走到正中央，就地爬下去');
});
test('12/20 下馬不用 Enter（畫面）：拿掉 Enter 鍵，暗門木板上有縮放的月光圈和「按 E 打開暗門」；同伴的 E 提示在木板旁讓開', () => {
  assert.ok(!/e\.code !== 'Enter'/.test(html), 'Enter 鍵的處理拿掉了');
  const d = body('doorFrame');
  assert.match(d, /g\.nearTrapdoor\(\)/);
  assert.match(d, /DOOR\.ring\.scale\.set\(k, 1, k\)/, '只變大小');
  assert.match(html, /keyText\(ft, '不想練了：走到前端的暗門按 E 爬下去'\)/);
  const bt = fs.readFileSync(path.join(__dirname, 'feat-bellytalk.js'), 'utf8');
  assert.match(bt, /g\.nearTrapdoor\(\)/);
});
