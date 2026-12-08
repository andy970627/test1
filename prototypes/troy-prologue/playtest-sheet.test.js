// 試玩清單 playtest-2026-11-28.html 的分類表檢查（#21）。
// 按「複製結果」時每題都要查 CAT[catOf(...)]；分類查不到會在 try 之前拋錯，答案拿不回來。
// 這裡把頁面裡 LAYERS～catOf 那段純資料切出來，在 vm 裡跑，不開瀏覽器。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PAGE = fs.readFileSync(path.join(__dirname, '..', 'playtest-2026-11-28.html'), 'utf8');

function loadSheet() {
  const start = PAGE.indexOf('const LAYERS = [');
  const end = PAGE.indexOf('const pill =');
  assert.ok(start > 0 && end > start, '找不到 LAYERS～catOf 那段');
  const code = PAGE.slice(start, end) + '\n({ ITEMS, DECS, CAT, ITEM_CAT, Q_CAT, catOf, qkey });';
  return vm.runInNewContext(code, { window: {} });
}

test('試玩清單：每一題都對得到分類（複製結果不會拋錯）', () => {
  const { ITEMS, CAT, catOf, qkey } = loadSheet();
  const missing = [];
  ITEMS.forEach(it => it.qs.forEach((q, k) => {
    const c = catOf(it, qkey(it, q, k));
    if (!CAT[c]) missing.push(`${it.id}／${q[0]} → ${c}`);
  }));
  assert.deepEqual(missing, [], '分類查不到：\n' + missing.join('\n'));
});

test('試玩清單：每個項目都在 ITEM_CAT 有明確分類', () => {
  const { ITEMS, ITEM_CAT, CAT } = loadSheet();
  const missing = Array.from(ITEMS.filter(it => !CAT[ITEM_CAT[it.id]]), it => it.id); // vm 裡的陣列換成這邊的，deepEqual 才比得起來
  assert.deepEqual(missing, [], 'ITEM_CAT 沒列：' + missing.join('、'));
});

test('試玩清單：未知項目給預設分類，不回傳 undefined', () => {
  const { CAT, catOf } = loadSheet();
  const c = catOf({ id: 'no-such-item' }, 'no-such-item-0');
  assert.ok(CAT[c], '未知 id 的分類是 ' + c);
  // 複製結果用的那一行寫法要能跑
  assert.doesNotThrow(() => CAT[c].split(' ')[0]);
});

test('試玩清單：新加的三項分類正確', () => {
  const { ITEM_CAT } = loadSheet();
  assert.equal(ITEM_CAT.beatkey, 'game');
  assert.equal(ITEM_CAT.backear, 'game');
  assert.equal(ITEM_CAT.art3, 'game');
});
