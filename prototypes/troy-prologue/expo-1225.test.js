// 班展版（12/25）：設定組合、手把提示換字、閒置回大廳的純計算
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { PACKS, EXPO, apply } = require('./feat-pack.js');
const { toPad, modeOf } = require('./feat-padhint.js');
const { stage, idleOf } = require('./feat-booth.js');
const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');

test('pack=expo：全部融合加上大字、新手教學、起點衛兵、手把、展場；不列在四版切換裡', () => {
  assert.ok(!PACKS.expo);
  const q = new URLSearchParams(apply('?pack=expo'));
  for (const [k, v] of Object.entries({ ...PACKS.all.q, map: 'final', art: '3', gate: 'hits', clean: '1', read: '1', newbie: '1', startfar: '1', pad: '1', booth: '1' })) assert.strictEqual(q.get(k), v, k);
  assert.strictEqual(new URLSearchParams(apply('?pack=expo&pad=0&idle=90')).get('pad'), '0');
});
test('踩拍影響過關、大地圖不放進班展版；鼓聲還沒選，不帶 drum', () => {
  const q = new URLSearchParams(apply('?pack=expo'));
  assert.strictEqual(q.get('beat'), null);
  assert.strictEqual(q.get('drum'), EXPO.drum || null);
});
test('被抓後安靜、切走靜音（12/27）：班展版開 quiet；手把還在按就不誤靜音', () => {
  const { away, failLevel, CUE_S, FADE_S } = require('./feat-quiet.js');
  assert.strictEqual(new URLSearchParams(apply('?pack=expo')).get('quiet'), '1');
  assert.strictEqual(new URLSearchParams(apply('?pack=all')).get('quiet'), null);
  assert.strictEqual(away({ hidden: false, focus: true, lostAt: null, padAt: -1e9 }), false);
  assert.strictEqual(away({ hidden: false, focus: false, lostAt: 1000, padAt: 900 }), true);
  assert.strictEqual(away({ hidden: false, focus: false, lostAt: 1000, padAt: 2000 }), false, '視窗沒焦點但手把還在動');
  assert.strictEqual(away({ hidden: true, focus: false, lostAt: 1000, padAt: 2000 }), true, '頁面看不到就一定靜音');
  assert.strictEqual(failLevel(0), 1); assert.strictEqual(failLevel(CUE_S), 1); assert.strictEqual(failLevel(CUE_S + FADE_S), 0);
});
test('1月8日候選版：和班展版只差展場行為；沒定案的不帶', () => {
  const { JAN8 } = require('./feat-pack.js'), { partsOf, PARTS } = require('./feat-booth.js');
  const { booth, ...rest } = JAN8, { booth: b0, ...expo } = EXPO;
  assert.deepStrictEqual(rest, expo);
  assert.deepStrictEqual([...partsOf(booth)], ['keys', 'ask', 'wake']); assert.deepStrictEqual([...partsOf(b0)], PARTS);
  assert.strictEqual(partsOf(null).size, 0);
  const q = new URLSearchParams(apply('?pack=jan8')); for (const k of ['beat', 'look', 'paint', 'scroll', 'stone', 'drum']) assert.strictEqual(q.get(k), null, k);
  assert.match(read('../jan8.html'), /set\('pack', 'jan8'\)/);
  assert.strictEqual(read('index.html').split('src="feat-basics.js"').length, 2, 'feat-basics.js 只載入一次');
});
test('固定連結 expo.html 轉到班展版', () => assert.match(read('../expo.html'), /troy-prologue\/index\.html\?/));

test('換成手把的字：遊戲中', () => {
  const T = { 'D F 輪流按，每一下踩在鼓點上': 'L1 R1 輪流按，每一下踩在鼓點上', 'D＋F 大圈一出來就按': 'L1＋R1 大圈一出來就按', '屏息（空白鍵／右鍵）': '屏息（L2）',
    'A S 按住一個再踩：往旁邊走': '左搖桿 推著再踩：往旁邊走', '按住空白鍵屏息一秒': '按住 L2 屏息一秒', 'Z': 'R2', '左鍵': '✕', '圈縮到底時踩 D 或 F': '圈縮到底時踩 L1 或 R1',
    '前面是牆，路在左邊，用滑鼠轉過去': '前面是牆，路在左邊，用右搖桿轉過去', '第 1 個，共 4 個・按 Enter 全部略過': '第 1 個，共 4 個・按 △ 全部略過', '從這一區重來（R）': '從這一區重來（✕）' };
  for (const [a, b] of Object.entries(T)) assert.strictEqual(toPad(a, ''), b);
});
test('換成手把的字：字卡、校準的空白鍵是叉，暫停的 Esc 是 Options', () => {
  assert.strictEqual(toPad('下一張（空白鍵）', 'story'), '下一張（✕）');
  assert.strictEqual(toPad('略過（Esc）', 'story'), '略過（○）');
  assert.strictEqual(toPad('繼續（Esc）', 'pause'), '繼續（Options）');
  assert.strictEqual(toPad('關閉（Esc）', ''), '關閉（○）');
});
test('不該換的不換：英文字裡的字母、講滑鼠本身的句子、手把的字再換一次', () => {
  for (const t of ['FPS 60', 'Risset', '先點一下滑鼠，或按一下鍵盤', 'L1 R1', 'R2', '被發現了']) assert.strictEqual(toPad(t, ''), t);
});
test('主檔的短提示換完沒有殘留鍵盤鍵名', () => {
  const src = read('index.html'), left = [];
  const block = src.slice(src.indexOf('const HINT_SHORT = {'), src.indexOf('const HINT_MSG = {'));
  for (const m of block.matchAll(/'([^'\n]*[\u4e00-\u9fff][^'\n]*)'/g)) { const o = toPad(m[1], ''); if (/空白鍵|左鍵|右鍵|滑鼠|\bAlt\b|(^|\s)[EQZ]\s/.test(o)) left.push(o); }
  const { TXT } = require('./feat-newbie.js');
  for (const t of Object.values(TXT)) { const o = toPad(t, ''); if (/空白鍵|左鍵|\bAlt\b|(^|[^A-Za-z])E([^A-Za-z]|$)/.test(o)) left.push(o); }
  assert.deepStrictEqual(left, []);
});
test('按鍵提示統一（12/26）：班展版開 keycap；一顆鍵一個鍵帽時手把字也對', () => {
  assert.strictEqual(new URLSearchParams(apply('?pack=expo')).get('keycap'), '1');
  assert.strictEqual(new URLSearchParams(apply('?pack=all')).get('keycap'), null);
  assert.deepStrictEqual(['A', 'S', 'D', 'F', 'Esc', '空白鍵', ' 往左、', '；都不按就朝你看的方向'].map(t => toPad(t, '')), ['左搖桿', '', 'L1', 'R1', '○', 'L2', ' 往左、', '；不推就朝你看的方向']);
  assert.strictEqual(toPad('Enter', 'story'), '✕');
  const src = read('index.html');
  assert.match(src, /foot = CAP_Q && !!FEET_KEYS\[e\.code\]/, '跟著敲：走路的兩顆鍵都收');
  assert.match(src, /e\.code === 'Space' \|\| foot\) calibTap/, '空白鍵照收');
});
test('手動指定優先，自動跟最後用的裝置', () => {
  assert.strictEqual(modeOf('auto', 'pad'), 'pad'); assert.strictEqual(modeOf('auto', 'kbd'), 'kbd');
  assert.strictEqual(modeOf('kbd', 'pad'), 'kbd'); assert.strictEqual(modeOf('pad', 'kbd'), 'pad');
});
test('閒置：60 秒開始倒數 10 秒，再回大廳；idle=0 關掉', () => {
  assert.strictEqual(stage(59, 60), ''); assert.strictEqual(stage(60, 60), 10); assert.strictEqual(stage(69.5, 60), 1); assert.strictEqual(stage(70, 60), 'reset');
  assert.strictEqual(stage(999, 0), '');
  assert.strictEqual(idleOf(new URLSearchParams('')), 60); assert.strictEqual(idleOf(new URLSearchParams('idle=0')), 0); assert.strictEqual(idleOf(new URLSearchParams('idle=x')), 60);
});
test('手把選單：斜推只算大的那一邊；搖桿飄、壓著不放不算有人在動', () => {
  global.window = {}; require('./feat-pad.js'); const P = global.window.TroyFeatures.pad;
  const pad = (down, axes) => ({ buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i), value: down.includes(i) ? 1 : 0 })), axes });
  assert.deepStrictEqual([...P.navWanted(pad([0], [.6, .9, 0, 0]))], ['down', 'ok']);
  const snap = { b: [], a: [] };
  assert.strictEqual(P.changed(pad([], [.1, 0, 0, 0]), snap), false);
  assert.strictEqual(P.changed(pad([4], [.1, 0, 0, 0]), snap), true);
  assert.strictEqual(P.changed(pad([4], [.15, 0, 0, 0]), snap), false);
  assert.strictEqual(P.changed(pad([4], [.9, 0, 0, 0]), snap), true);
});
