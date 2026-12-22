// 12/22 暫停時試看試聽素材（feat-review.js）：清單的檔案都在、夠小；回饋進同一份摘要；只在 ?report=1 開
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
globalThis.window = globalThis.window || {};
const { summaryText, assetText } = require('./feat-report.js')._t;
const V = require('./feat-review.js'), { ITEMS, DIR, noteOf } = V._t;

test('素材清單：id 不重複、檔案都在、單檔不超過 8 MB、時間點在片長內', () => {
  assert.strictEqual(new Set(ITEMS.map(i => i.id)).size, ITEMS.length);
  for (const it of ITEMS) {
    for (const v of it.vers) { const s = fs.statSync(path.join(__dirname, DIR, v.f)).size; assert.ok(s > 1000 && s < 8e6, v.f + ' ' + s); }
    for (const [s] of it.cues) assert.ok(s >= 0 && s < it.len, it.id + ' ' + s);
  }
});
test('素材回饋自成一段，不混進問題標記，也不寫遊戲時間', () => {
  const m = noteOf(ITEMS[0], '新版', 31.24, '用新版', ' 切斷那一下很清楚 ');
  const t = summaryText([{ started: Date.UTC(2026, 11, 22), span: 60, zones: {}, log: [], marks: [m] }]);
  assert.match(t, /【問題標記】\n- （沒有）\n【素材回饋】\n1\. \[15 整段追殺的聲音\] 新版，播到 0:31：結論「用新版」，切斷那一下很清楚/);
  assert.strictEqual(assetText([{ note: '一般標記' }]), '');
  assert.strictEqual(noteOf(ITEMS.find(i => i.id === 'promo1'), '粗剪', 5, '', '').ver, '');
});
test('沒帶 ?report=1 時不開（回傳空的鉤子）；主檔有載入，排在 feat-report.js 後面', () => {
  assert.deepStrictEqual(V.init({ query: new URLSearchParams('') }), {});
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  const a = html.indexOf('<script src="feat-report.js"></script>'), b = html.indexOf('<script src="feat-review.js"></script>');
  assert.ok(a > 0 && b > a);
});
