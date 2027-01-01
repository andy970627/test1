// 12/24 全部融合版的教學：開關開著時提示要對得上最新按鍵與機制，其他版本的句子不變
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const Rules = require('./risset.js');

/** 取出主檔的提示短句表（到格子傳聲之前），用指定的開關跑一遍 */
function hints(search) {
  const i = html.indexOf('const HINT_SHORT = {'), j = html.indexOf('// 格子傳聲：第一次在外面踩歪');
  assert.ok(i > 0 && j > i, '找不到提示短句表');
  const URLQ = new URLSearchParams(search), FIT = URLQ.get('keys') === 'fit';
  return new Function('URLQ', 'FEET_Q', 'FIT', 'KL', 'K', 'num', 'gateHits', 'CAP_Q', 'TIPS_ALL', html.slice(i, j) + ';return HINT_SHORT')(
    URLQ, true, FIT, { L: 'D', R: 'F', pair: 'D F', chord: 'D＋F' }, () => ({ ...Rules.T, HUNT_NO_RUN: true }), (v, d) => (Number.isFinite(v) ? v : d), () => true, URLQ.get('keycap') === '1', URLQ.get('tips') === 'all');
}
const { apply } = require('./feat-pack.js');

test('全部融合：大衝照大圈、放倒看鍵變亮、被查看時側移、被追連按跑不贏', () => {
  const H = hints(apply('?pack=all'));
  assert.match(H.dash()[0], /D＋F.*大圈一冒出來/);
  assert.match(H.takedown()[2], /變亮/);
  assert.match(H.crouch()[2], /站起來/);
  assert.match(H.check()[0], /^往旁邊讓開/);
  assert.match(hints(apply('?pack=all&tips=all')).check()[0], /^A S /, 'tips=all 叫回側移的按鍵');
  assert.match(H.hunted()[2], /跑不贏/);
});
test('班展版：按住的鍵一律寫「按住 X 做什麼」', () => {
  const H = hints(apply('?pack=expo'));
  for (const k of ['breath', 'huntSearch', 'check', 'crouch']) for (const t of H[k]()) if (/空白鍵/.test(t)) assert.match(t, /按住 空白鍵 屏息/);
  assert.match(H.crouch()[0], /^按住 Alt /);
});
test('定版：句子和原本一樣，不提大圈、側移、連按', () => {
  const H = hints(apply('?pack=final'));
  assert.deepEqual(H.dash(), ['D＋F 一起按＝衝刺，最響一擊時才不出聲', 'D＋F 衝刺']);
  assert.deepEqual(H.takedown(), ['E 從背後放倒（等最響一擊）', 'E 背後放倒']);
  assert.deepEqual(H.crouch(), ['Alt 按住蹲走，矮物擋視線', 'Alt 蹲走']);
  assert.deepEqual(H.check(), ['踩鼓點退開，近了按住 空白鍵', '退開或按 空白鍵']);
  assert.equal(H.hunted().length, 2);
});
test('保底、低風險：只有大圈的說法換新，按鍵照舊', () => {
  for (const p of ['safe', 'low']) {
    const H = hints(apply('?pack=' + p));
    assert.match(H.dash()[0], /大圈/); assert.equal(H.check()[0], '踩鼓點退開，近了按住 空白鍵'); assert.equal(H.hunted().length, 2);
  }
});
test('腹中練習：只有配順按鍵那一版改成四項，並由側移與大衝打勾', () => {
  assert.match(html, /if \(FIT\) TEACH_ITEMS\.splice\(1, 1,\s*\{ id: 'side'[^}]*\},\s*\{ id: 'dash'[^}]*\}\);/);
  assert.match(html, /if \(FIT && \(keys\.KeyA \|\| keys\.KeyS \|\| keys\.ArrowLeft \|\| keys\.ArrowRight\)\) teachBoxGot\('side'\)/);
  assert.match(html, /FIT && e\.a === 'dash' && game\.player && game\.player\.inBelly\) \{ teachBoxGot\('dash'\)/);
});
