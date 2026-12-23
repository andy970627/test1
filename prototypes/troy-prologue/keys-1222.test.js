// 12/22 按鍵試玩版、12/23 預設改甲（?keys=left｜mouse｜kbd｜fj，docs/design/2026-12-22-按鍵重新分配.md）：三套鍵表不撞到其他動作的鍵、預設不變、提示字讀同一張表。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');

const line = (re) => { const m = re.exec(html); assert.ok(m, '找不到 ' + re); return m[0]; };
const feetLine = line(/const FEET_KEYS = .*;/);
const tables = [...feetLine.matchAll(/\{([^}]*)\}/g)].map((m) => Object.fromEntries([...m[1].matchAll(/(\w+): '([LR])'/g)].map((x) => [x[1], x[2]]))).filter((t) => Object.keys(t).length);
const [left, mouse, duo, thumb, dflt] = tables;   // 雙指雙層節拍（layer）沒有左右腳，空表已濾掉
// 其他動作佔用的鍵：屏息、互動、安撫、衝刺、蹲、暫停、重來、標記問題
const RESERVED = ['Space', 'KeyE', 'KeyQ', 'ShiftLeft', 'ShiftRight', 'AltLeft', 'AltRight', 'KeyP', 'Escape', 'KeyR', 'KeyB'];

test('按鍵預設：12/23 起沒帶 ?keys 就是甲（D 左腳、F 右腳），?keys=fj 退回 F、J', () => {
  assert.deepEqual(dflt, { KeyF: 'L', KeyJ: 'R' }, 'fj 那一套還在');
  assert.match(html, /const KEYS_Q = !FEET_Q \? null : \['left', 'mouse', 'kbd', 'fj', 'duo', 'hit', 'thumb', 'layer', 'gear'\]\.includes\(URLQ\.get\('keys'\)\) \? URLQ\.get\('keys'\) : 'left';/, '只認九個值，其他一律甲；只在左右腳操作下有用');
});

test('按鍵試玩版：三套各有左右兩隻腳，而且不撞到其他動作的鍵', () => {
  assert.deepEqual(left, { KeyD: 'L', KeyF: 'R' });
  assert.deepEqual(mouse, { Mouse0: 'L', Mouse2: 'R' });
  assert.deepEqual(duo, { KeyF: 'L', Mouse0: 'R' }, '12/23 雙手輪流：左手 F、右手滑鼠左鍵');
  assert.deepEqual(thumb, { Space: 'L', KeyF: 'R' }, '12/23 拇指＋食指：空白鍵左腳、F 右腳');
  assert.match(html, /breath: \(!SPACE_FOOT && k\('Space'\)\) \|\| mouseBreath/, '空白鍵當腳時不再屏息，屏息只剩右鍵');
  assert.match(html, /e\.code === 'Space' && !SPACE_FOOT\) \{ pend\.beatTap/, '空白鍵當腳時不當節拍鍵');
  assert.match(html, /const FEET_KEYS = LAYER_Q \? \{\} : KEYS_Q === 'left' \|\| KEYS_Q === 'hit' \?/, '12/23 左手走、右手打重拍：腳鍵跟甲一樣');
  assert.match(html, /KEYS_Q === 'hit' && e\.button === 0 && \(locked \|\| NOLOCK\)\) \{[^\n]*\n[^\n]*pend\.dash = true/, '滑鼠左鍵＝衝刺');
  assert.match(html, /KEYS_Q === 'duo' && e\.button === 0 && \(locked \|\| NOLOCK\)/, '還沒鎖住滑鼠的那一下不算一步');
  for (const t of tables) {
    assert.deepEqual(Object.values(t).sort(), ['L', 'R']);
    for (const k of Object.keys(t)) assert.ok(!RESERVED.includes(k) || (t === thumb && k === 'Space'), k + ' 已經是別的動作');
  }
  const turn = Object.keys(Object.fromEntries([...line(/const TURN_KEYS = .*;/).matchAll(/(Key\w): (-?1)/g)].map((x) => [x[1], x[2]])));
  assert.deepEqual(turn, ['KeyD', 'KeyK']);
  for (const k of turn) assert.ok(!RESERVED.includes(k) && !(k in dflt), '轉頭鍵 ' + k + ' 撞鍵');
});

test('12/23 腳步說明掛在屏息欄裡（跟 HUD 一起收），滑鼠雙腳時屏息欄不寫右鍵', () => {
  assert.match(html, /\$\('breath'\)\.appendChild\(d\)/);
  assert.match(html, /BREATH_KEYS = KEYS_Q === 'mouse' \? '空白鍵' : SPACE_FOOT \? '右鍵' : '空白鍵／右鍵'/);
  assert.match(html, /trapdoor: g => !!\(g\.player && g\.player\.inBelly\)/);
});
test('按鍵試玩版：D 當腳或轉頭時，A、D 不再管左右；滑鼠雙腳時右鍵不再屏息', () => {
  assert.match(html, /const WASD_DIR = KEYS_Q !== 'left' && KEYS_Q !== 'kbd' && KEYS_Q !== 'hit';/);
  assert.match(html, /\(WASD_DIR && k\('KeyD'\)\) \|\| k\('ArrowRight'\)/);
  assert.match(html, /const fwd = \(k\('KeyW'\) \|\| k\('ArrowUp'\)/, 'W、S 不撞鍵，照舊管前後');
  const md = html.slice(html.indexOf("canvas.addEventListener('mousedown'"));
  assert.ok(md.indexOf("KEYS_Q === 'mouse'") > 0 && md.indexOf("KEYS_Q === 'mouse'") < md.indexOf('mouseBreath = true'), '滑鼠雙腳要排在右鍵屏息之前');
});

test('按鍵試玩版：畫面上的鍵名都讀同一張表，沒有寫死的 F J', () => {
  const body = html.replace(/\/\/.*$/gm, '');
  for (const s of ["'F J ", "'F＋J ", '<kbd>F</kbd>', '踩 F 或 J']) assert.ok(!body.includes(s), '還有寫死的 ' + s);
});
