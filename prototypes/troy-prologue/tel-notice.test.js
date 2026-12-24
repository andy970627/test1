// 試玩數據告知文字（#18）：會上傳的版本要寫會上傳，不上傳的版本寫只存本機。
// 執行：node --test prototypes/troy-prologue/tel-notice.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

// ---------- 12/08 #18：試玩數據告知要照實講（作者 12/07 決定：會上傳就寫會上傳） ----------
// claude.ai 試玩頁每局會自動上傳（問卷答案也跟著上傳），本機與 itch.io 版不上傳。
// 把 index.html 裡「TEL_NOTE～自動上傳那段」切出來在 vm 裡跑，假的 document 只放告知文字和問卷謝詞兩種元素。
function telNoticeRun(withDb) {
  const html = require('node:fs').readFileSync(require('node:path').join(__dirname, 'index.html'), 'utf8');
  const start = html.indexOf('const TEL_NOTE');
  const end = html.indexOf('const BUILD =', start);
  if (!(start > 0 && end > start)) throw new Error('index.html 找不到 TEL_NOTE～BUILD 那段');
  const notes = [{ textContent: '', dataset: {} }, { textContent: '', dataset: {} }];
  const thanks = { textContent: '謝謝！已記下（只存在這台電腦）。', dataset: {} };   // 和 HTML 裡的預設字一樣
  const document = {
    querySelectorAll: (sel) => (sel === '.telPrivacy' ? notes : []),
    getElementById: (id) => (id === 'surveyThanks' ? thanks : null),
    querySelector: (sel) => (sel === '#surveyThanks' ? thanks : null)
  };
  let sink = null;
  const TEL = { setSink(fn) { sink = fn; } };
  const window = withDb == null ? {} : { claude: { use: () => Promise.resolve(withDb ? { doc: () => ({ set() {} }) } : null) } };
  const ctx = { document, window, TEL, Promise };
  ctx.$ = (id) => document.getElementById(id);
  require('node:vm').runInNewContext(html.slice(start, end), ctx);
  return { notes, thanks, sinkSet: () => !!sink };
}
test('12/08 #18：claude.ai 試玩頁（會上傳）的告知與問卷謝詞都寫會上傳，沒有「只存在本機／這台電腦」', async () => {
  const r = telNoticeRun(true);
  await new Promise((ok) => setImmediate(ok));
  assert.ok(r.sinkSet(), '前提：有資料庫時會自動上傳');
  for (const el of [...r.notes, r.thanks]) {
    assert.ok(/上傳/.test(el.textContent), '要說明會上傳：' + el.textContent);
    assert.ok(!/只存在|只存/.test(el.textContent), '會上傳卻寫只存本機：' + el.textContent);
  }
});
test('12/08 #18：本機或 itch.io 版（不上傳）照舊寫只存在本機，不寫會上傳', async () => {
  for (const withDb of [undefined, false]) {
    const r = telNoticeRun(withDb);
    await new Promise((ok) => setImmediate(ok));
    assert.ok(!r.sinkSet(), '前提：沒資料庫不上傳');
    for (const el of [...r.notes, r.thanks]) {
      assert.ok(/只存在/.test(el.textContent), '不上傳要寫只存本機：' + el.textContent);
      assert.ok(!/自動上傳|會連同/.test(el.textContent), '不上傳卻寫會上傳：' + el.textContent);
    }
  }
});
