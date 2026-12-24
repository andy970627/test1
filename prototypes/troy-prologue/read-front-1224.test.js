// 12/24 提示字放大、停久一點、教正面易被發現（feat-read.js、feat-front.js）。
// 執行：node --test prototypes/troy-prologue/read-front-1224.test.js
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const R = require('./risset.js'), READ = require('./feat-read.js'), FR = require('./feat-front.js'), { PACKS, apply } = require('./feat-pack.js');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const pick = s => READ.pick(new URLSearchParams(s));

test('開關：沒帶參數與四個融合版都是關；read=1 三項全開；單項優先', () => {
  const off = { big: false, hold: false, front: false };
  for (const s of ['', '?map=final&art=3', ...Object.keys(PACKS).map(p => apply('?pack=' + p))]) assert.deepEqual(pick(s), off, s);
  assert.deepEqual(pick('?read=1'), { big: true, hold: true, front: true });
  assert.deepEqual(pick('?read=1&front=0'), { big: true, hold: true, front: false });
  assert.deepEqual(pick('?bigtext=1'), { big: true, hold: false, front: false });
});

test('字級：1080p 換算後每一條都在 28px 以上，正在教的那句 40px', () => {
  const px = [...READ.CSS.matchAll(/font-size: max\(\d+px, ([\d.]+)vh\)/g)].map(m => +m[1] * 10.8);
  assert.ok(px.length >= 15);
  for (const v of px) assert.ok(v >= 27.9, v + 'px 太小');
  assert.match(READ.CSS, /body #hint \{ font-size: max\(20px, 3\.704vh\)/);
  for (const rule of READ.CSS.split('\n').filter(l => /\{/.test(l) && !/^@media/.test(l))) assert.match(rule, /^html\.bigText body /, '樣式只能在放大開著時生效');
});

test('字級：暫停、大廳、失敗後快問、過關也有放大', () => {
  for (const sel of ['#pause .dkBox', '.dkBox #survey', '.feat-lobby .lbPanel', '.feat-lobby .torch b', ':is(#pause, #fail, #win) .dkBox .btns button']) assert.ok(READ.CSS.includes('html.bigText body ' + sel), sel);
});

test('大廳：面板開著時標題讓到面板右邊，讓的距離等於面板寬', () => {
  const w = READ.CSS.match(/\.lbPanel \{ width: (min\([^;]+\));/)[1];
  assert.ok(READ.CSS.includes('.feat-lobby:has(.lbPanel:not([hidden])) .lbTitle { left: calc(4% + ' + w + '); }'));
});

test('停留：最少 6 秒、字越多越久', () => {
  assert.equal(READ.holdMs('空白鍵 屏息'), 6000);
  assert.equal(READ.holdMs('連按跑不贏他，柱子也擋不住他，要躲進暗處'), 2500 + 300 * 18);
});

/** 取主檔的提示排隊來跑：假時鐘、假計時器 */
function queue(hold) {
  const i = html.indexOf('function queueHint(text) {'), j = html.indexOf('function clearHints()');
  assert.ok(i > 0 && j > i);
  const S = { now: 0, timers: [], shown: [] };
  const api = new Function('S', 'READ', `
    const HINT_MIN = 4000, HINT_SKIP = 2500, HINT_LAST = 7000, HINT_KEY = new Map(), hintQ = []; let hintCur = null, hintAt = 0, hintTimer = 0;
    const performance = { now: () => S.now }, introPacing = () => false, INTRO = {}, INTRO_TEXT = {}, game = {}, paused = false, paceOff = () => {}, $ = () => ({ style: {} });
    const setTimeout = (f, ms) => S.timers.push({ f, at: S.now + ms }), clearTimeout = n => { if (S.timers[n - 1]) S.timers[n - 1].f = null; };
    function showHint(t) { hintCur = t; hintAt = S.now; S.shown.push([t, S.now]); hintRearm(); }
    ${html.slice(i, j)}
    return { queueHint, HINT_KEY, cur: () => hintCur };`)(S, hold ? { ...READ, hold: true } : {});
  api.run = to => { for (;;) { const t = S.timers.filter(x => x.f && x.at <= to).sort((a, b) => a.at - b.at)[0]; if (!t) break; S.now = t.at; const f = t.f; t.f = null; f(); } S.now = to; };
  api.shown = S.shown; return api;
}
test('排隊：預設照舊 4 秒換、最後一則 7 秒；停久一點時 6 秒換、最後一則 10 秒', () => {
  const a = queue(false); a.queueHint('甲'); a.queueHint('乙'); a.run(30000); assert.deepEqual(a.shown, [['甲', 0], ['乙', 4000]]);
  const b = queue(false); b.queueHint('甲'); b.run(6999); assert.equal(b.cur(), '甲'); b.run(7000); assert.equal(b.cur(), null);
  const c = queue(true); c.queueHint('甲'); c.queueHint('乙'); c.run(15999); assert.deepEqual(c.shown, [['甲', 0], ['乙', 6000]]); assert.equal(c.cur(), '乙'); c.run(16000); assert.equal(c.cur(), null);
});
test('排隊：停久一點時，被查看這類急用的提示馬上換上，沒看滿一半的教學句之後補回', () => {
  const a = queue(true); a.HINT_KEY.set('退開', 'check'); a.queueHint('教學'); a.run(1000); a.queueHint('退開'); a.run(8000);
  assert.deepEqual(a.shown, [['教學', 0], ['退開', 1000], ['教學', 7000]]);
  const b = queue(false); b.HINT_KEY.set('退開', 'check'); b.queueHint('教學'); b.run(1000); b.queueHint('退開'); b.run(8000);
  assert.deepEqual(b.shown, [['教學', 0], ['退開', 4000]], '預設照舊排隊');
});

// 小圖說的「正面看得見、背後看不見」要和規則真的判定一樣：第 5 區 g5a 站在 (58, 23) 面朝東，玩家屏息站著不動，只剩眼睛能察覺
const LV = () => R.resolveLevel(require('./level-troy-final.js'));
function noticed(deg, dist) {
  const g = R.createLevel({ level: LV(), startZone: 5, T: { TERRAIN_MODE: 'open', STEP_MODE: 'manual', MANUAL_TRIGGER: 'light', HUNT_MODE: 'mgs', CONTACT_MODE: 'mix', BREATH_MAX: 99 } });
  g.step(0, {});
  for (const q of g.guards) if (q.id !== 'g5a') { q.state = 'down'; q.active = false; }
  const q = g.guards.find(x => x.id === 'g5a'), f = R.forward(q.yaw), a = deg * Math.PI / 180;
  const right = { x: -f.z, z: f.x };
  g.player.x = q.x + (f.x * Math.cos(a) + right.x * Math.sin(a)) * dist; g.player.z = q.z + (f.z * Math.cos(a) + right.z * Math.sin(a)) * dist;
  const rel = FR.relate(q, g.player, g.T, R);
  let hit = false;
  for (let t = 1 / 60; t < 1.5; t += 1 / 60) { g.step(t, { breath: true }); if (q.susp > 0 || q.state !== 'patrol') { hit = true; break; } }
  return { hit, rel, hidden: !!g.player.hidden };
}
test('和規則一致：左右各 60 度內被看見，超出就看不見', () => {
  assert.equal(Math.round(R.T.FOV * 180 / Math.PI), 60);
  for (const deg of [0, 30, -30, 55, -55, 65, -65, 120, 180]) {
    const x = noticed(deg, 1.6);
    if (x.hidden) continue;
    assert.ok(Math.abs(Math.abs(x.rel.ang * 180 / Math.PI) - Math.abs(deg)) < 1, '角度算錯 ' + deg);
    assert.equal(x.hit, x.rel.front, deg + ' 度：小圖說' + (x.rel.front ? '看得見' : '看不見') + '，規則不是');
  }
});
test('左右方向：玩家在衛兵右手邊，點畫在右邊；影子裡改說看不見；高牆擋住才算擋', () => {
  const q = { x: 0, z: 0, yaw: 0 }, f = R.forward(0);
  assert.ok(FR.relate(q, { x: -f.z * 3 + f.x, z: f.x * 3 + f.z }, R.T, R).ang > 0);
  assert.equal(FR.status({ front: true }, true), 'dark'); assert.equal(FR.status({ front: true }, false), 'front'); assert.equal(FR.status({ front: false }, true), 'back');
  const w = { x0: 1, x1: 2, z0: -1, z1: 1 }, a = { x: 0, z: 0 }, b = { x: 3, z: 0 };
  assert.equal(FR.blocked([w], a, b), true); assert.equal(FR.blocked([{ ...w, low: true }], a, b), false); assert.equal(FR.blocked([w], a, { x: 0, z: 3 }), false);
});
