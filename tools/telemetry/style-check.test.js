// 風格自動檢查（12/24）：S1 色碼、S2 字體、S6 故事字句。
// 分兩種：
//   1. 檢查程式本身對不對（用假的小檔案）：會失敗，壞了代表檢查不可信。
//   2. 拿檢查去看真的遊戲檔：只印警告，不失敗（使用者還沒確認正本色票）。要改成失敗時把 STRICT 裡那一項改 true。
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('./style-check.js');

const STRICT = { S1: false, S2: false, S6: false };

const MD = ['## 1. 支柱', '| 不該讀到 | `#111111` |', '## 2. 畫面', '| 項目 | 標準 |', '|---|---|', '| 可以按的東西 | 青銅 `#C9A55C` |', '| 失敗 | 血紅 `#B02A1E` |', '| 提示框 | 黑褐 `rgba(12, 6, 4, .9)` |', '- 錯：`#123456` 這種', '## 3. 聲音', '| 鼓 | `#222222` |'].join('\n');
const PAL = S.readPalette(MD);
const colors = (file, src) => S.checkColors(new Map([[file, src]]), PAL).bad.map((h) => h.line + h.what);
const fonts = (file, src) => S.checkFonts(new Map([[file, src]])).bad.map((h) => h.line + h.what);

test('色票只讀正本第 2 節的表格，#六碼和 rgba 都認', () => assert.deepEqual([...PAL.keys()], ['#c9a55c', '#b02a1e', '#0c0604']));

test('S1 抓得到各種寫法的色碼，註解不算，行號對', () => {
  const src = ['<style>', '/* #abcdef */', 'a { color: #C9A55C; background: rgba(176, 42, 30, .5) }', 'b { color: #12ab34 }', ':root { --torch-rgb: 1, 2, 3; }', '</style>', '<!-- #fedcba --><i style="color:#0a0"></i>', '<script>', "const u = 'https://x.y/#z'; // #aaaaaa", "x.fillStyle = 'rgba(9, 9, 9, ' + a + ')'; const C = '7,8,9';", 'const r = /[\'"]/; y = `p{color:#445566}${ f("#778899") }`;', '</script>'].join('\n');
  assert.deepEqual(colors('index.html', src).sort(), ['10#070809', '10#090909', '11#445566', '11#778899', '4#12ab34', '5#010203', '7#00aa00'].sort());
});

test('S1 白名單只放行登記的檔與顏色', () => {
  assert.deepEqual(colors('feat-report.js', "a = '#d9573a'"), []);
  assert.deepEqual(colors('feat-lobby.js', "a = '#d9573a'"), ['1#d9573a']);
});

test('S2 變數（含備援字體）合格，直接寫字體名與簡寫裡的 inherit 不合格', () => {
  const ok = ['font: 13px/1.6 var(--text, system-ui)', 'font: 700 max(16px, 2vh)/1 var(--text, sans-serif)', 'font-family: var(--font-story, "LXGW WenKai TC", serif)', 'font: inherit', 'font: 900 var(--fs-28)/var(--lh-title) var(--font-title)', '--display: "X"'];
  assert.deepEqual(fonts('feat-a.js', 'c = `a{' + ok.join('}b{') + '}`'), []);
  assert.deepEqual(fonts('feat-a.js', "c = `a{font:900 clamp(44px,8vw,96px)/1 \"Noto Serif TC\",serif}\nb{font:500 .9em/1.6 inherit}`; x.font = '14px sans-serif';"), ['1"Noto Serif TC",serif', '2inherit', '2sans-serif']);
  assert.deepEqual(fonts('feat-a.js', 'c = `a{font-family: Arial, sans-serif}`'), ['1Arial, sans-serif']);
});

test('S6 只看指定的故事字句；來源不見了要說', () => {
  const src = "const LINES = ['走了三公里。', '長槍靠在牆邊。']; // 公尺\nconst X = ['5 公尺'];";
  const one = [{ file: 'a.js', name: '台詞', from: 'const LINES = [' }], files = new Map([['a.js', src]]);
  assert.deepEqual(S.checkWords(files, one).bad.map((h) => h.what), ['公里']);
  assert.equal(S.checkWords(files, [{ file: 'a.js', name: '台詞', from: 'const GONE = [' }]).missing.length, 1);
});

test('和基準比：只報多出來的，移動行號不算', () => {
  const hit = (line, what) => ({ file: 'a.js', line, what, note: '' });
  assert.deepEqual(S.added([hit(90, '#1')], { 'a.js #1': 1 }), []);
  assert.deepEqual(S.added([hit(1, '#1'), hit(2, '#1'), hit(3, '#2')], { 'a.js #1': 1 }).map((e) => [e.key, e.extra]), [['a.js #1', 1], ['a.js #2', 1]]);
});

// ---------- 真的遊戲檔：只警告 ----------
for (const id of ['S1', 'S2', 'S6']) {
  test(`風格 ${id}（${STRICT[id] ? '會失敗' : '只警告'}）`, (t) => {
    let lines, extra = [];
    try {
      const R = S.runAll(), base = S.readBaseline()[id];
      lines = S.report(id, R[id], base); extra = S.added(R[id].bad, base);
      if (id === 'S1' && R.palette.size < 7) lines.push(`  正本第 2 節只讀到 ${R.palette.size} 個色碼，表格格式是不是改了？`);
    } catch (e) { if (STRICT[id]) throw e; lines = [`${id} 沒跑成：${e.message}`]; }
    for (const l of lines) t.diagnostic(l);
    if (STRICT[id]) assert.equal(extra.length, 0, lines.join('\n'));
  });
}
