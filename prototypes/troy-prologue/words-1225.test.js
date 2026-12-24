// 12/25 使用者選：14 條現代說法照清單改（docs/design/2026-12-25-選單石柱字句對照.md）；結尾第一張改叫「門閂落地」
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8'), src = ['index.html', 'risset.js', 'feat-lobby.js'].map(read).join('\n');
test('舊的說法不再出現在遊戲裡', () => {
  for (const t of ["'下一步 '", '名衛兵走過來查看。', '秒內別再動', '重新開始。', '警戒從頭算', '一次最多撐約', '只留玩家會用到的', '一個加速循環', '合成音量', '第 2 區減半', '驟降、從頭再來']) assert.ok(!src.includes(t), t);
});
test('結尾兩張不同名，第一張的內文不重複標題', () => {
  const h = read('index.html'); assert.match(h, /\{ title: '門閂落地', lines: \['城門慢慢打開。'/); assert.match(h, /id="winTitle">城門開了</);
});
test('失敗提示照清單，不寫秒數和公尺', () => {
  const r = read('risset.js'); for (const t of ['人要貼到他背後', '憋不住之前先換氣', '在他喊人之前，對準']) assert.ok(r.includes(t), t);
});
