// 風格自動檢查（量測角色，12/24；只警告，不會讓測試變紅）
// 規格：docs/process/2026-12-24-風格檢查規格.md 的 S1、S2、S6；正本：docs/design/style-bible.md。
//   S1 介面色碼都在正本第 2 節的色票裡　S2 字體只用變數　S6 故事字句沒有現代單位與現代用品
// 怎麼跑：
//   node tools/telemetry/style-check.js             列出三項各幾處、和基準比多了哪些
//   node tools/telemetry/style-check.js --all       連基準裡已知的也逐條列出
//   node tools/telemetry/style-check.js --md        輸出成表格（貼進文件用）
//   node tools/telemetry/style-check.js --update    把現況存成新基準（改掉舊違規、或確認新增的可以接受之後才跑）
// 色票直接讀正本的表格，不在這裡抄第二份：正本改了，檢查跟著變。
// 掃描範圍：prototypes/troy-prologue 的 index.html（樣式、標記、程式裡的字串）與 feat-*.js。註解不算。
// 掃不到的：3D 材質的 0x 色碼（光照後才是畫面上的顏色）、程式算出來的顏色、vendor 與圖片影片、別的頁（試驗場獨立頁、簡報）。
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const REPO = path.join(__dirname, '..', '..');
const GAME = path.join(REPO, 'prototypes', 'troy-prologue');
const BIBLE = path.join(REPO, 'docs', 'design', 'style-bible.md');
const BASELINE = path.join(__dirname, 'style-baseline.json');

// ---------- 白名單（暫定：使用者還沒確認正本色票；確認後逐條改成定案或拿掉） ----------
// file 省略＝所有檔；color 用小寫六碼。每條都要有理由。
const COLOR_ALLOW = [
  { colors: ['#000000', '#ffffff'], why: '純黑純白：陰影、遮罩、閃光、貼圖漸層用，不是色相' },
  { colors: ['#1e1611', '#efddc3', '#faf1e2', '#9a3412', '#5b4636', '#1f5566', '#8a4510'], why: '配色 A「陶土紅黑」的淺底選單（使用者 11/28 選），登記在 prototypes/ui-tokens.css .palA；正本還沒列' },
  { colors: ['#e0865a', '#1b1712'], why: '配色 A 疊在深色底上的紅褐與過關畫面底（使用者 11/28 選）；正本還沒列' },
  { colors: ['#b9542a'], why: '深色面板主按鈕的陶土紅（--dk-clay，使用者 12/15 定案的深色介面）；正本還沒列，和火把桿 #B94F1F 很接近' },
  { colors: ['#b8643a'], why: '陶瓶畫的赤陶：上下回紋帶與小衝石板；正本還沒列' },
  { colors: ['#ffd23f'], why: '起疑的亮黃（使用者 12/12 選、12/15 定案，火把與提示同色）；正本還沒列' },
  { file: 'index.html', colors: ['#4a6a9a', '#c0803a', '#c23a2c', '#e0362a'], why: '除錯用的相位條與錄影中紅點，觀眾看不到' },
  { file: 'index.html', colors: ['#9a9a9a', '#282828', '#464646', '#2a1206', '#7a2a1e', '#ece8dc'], why: '3D 場景的貼圖（石牆、石縫、盾牌、塗鴉線），不是介面' },
  { file: 'feat-report.js', colors: '*', why: '試玩紀錄工具，只在 ?report=1 開，觀眾看不到' },
  { file: 'feat-review.js', colors: '*', why: '暫停試聽工具，只在 ?report=1 開，觀眾看不到' },
];
const FONT_ALLOW = [
  { file: 'feat-report.js', match: /./, why: '試玩紀錄工具，只在 ?report=1 開，觀眾看不到' },
  { file: 'index.html', match: /^"Noto (Sans|Serif) TC"/, kind: 'canvas', why: 'canvas 畫字吃不到 CSS 變數，只能寫字體名；和標題字、內文字同一套' },
];
const FONT_VARS = ['--display', '--text', '--font-story', '--font-title', '--font-body'];

// S6 禁用詞：現代單位、現代用品。單字容易誤中的（槍＝長槍、分、點）不放。
const MODERN = /公尺|公里|公分|毫米|公斤|公克|公升|英尺|英里|毫秒|秒|分鐘|小時|手電筒|電燈|路燈|電話|手機|相機|攝影機|監視器|電腦|螢幕|汽車|卡車|火車|飛機|手槍|機槍|炸彈|塑膠|警察|OK/g;

// ---------- 讀原始碼 ----------
const blank = (s) => s.replace(/[^\n]/g, ' ');
const lineOf = (src, i) => { let n = 1; for (let k = src.indexOf('\n'); k !== -1 && k < i; k = src.indexOf('\n', k + 1)) n++; return n; };
/** 拆出 JS 的字串：回傳 {strings:[{text,at,tpl}], code}；code 是把字串內容與註解塗白的同長度原始碼（找括號配對用）。 */
function scanJs(src) {
  const strings = [], out = src.split('');
  const wipe = (a, b) => { for (let k = a; k < b; k++) if (out[k] !== '\n') out[k] = ' '; };
  let i = 0, last = '', word = '';
  function quoted(q) {
    const s = i++; while (i < src.length && src[i] !== q && src[i] !== '\n') i += src[i] === '\\' ? 2 : 1;
    strings.push({ text: src.slice(s + 1, i), at: s + 1, tpl: false }); wipe(s + 1, i); i++; last = q; word = '';
  }
  function template() {
    const s = i++;
    const start = i, inner = [];
    while (i < src.length && src[i] !== '`') {
      if (src[i] === '\\') { i += 2; continue; }
      if (src[i] === '$' && src[i + 1] === '{') { const a = i; i += 2; last = '{'; word = ''; code(true); inner.push([a, i]); continue; }
      i++;
    }
    let text = src.slice(start, i);   // ${…} 塗白：裡面的字串另外記，不重複算
    for (const [a, b] of inner) text = text.slice(0, a - start) + blank(text.slice(a - start, b - start)) + text.slice(b - start);
    strings.push({ text, at: s + 1, tpl: true }); wipe(s + 1, i); i++; last = '`'; word = '';
  }
  function code(nested) {
    let depth = 0;
    while (i < src.length) {
      const c = src[i], d = src[i + 1];
      if (c === '/' && d === '/') { const e = src.indexOf('\n', i); const b = e === -1 ? src.length : e; wipe(i, b); i = b; continue; }
      if (c === '/' && d === '*') { const e = src.indexOf('*/', i + 2); const b = e === -1 ? src.length : e + 2; wipe(i, b); i = b; continue; }
      if (c === "'" || c === '"') { quoted(c); continue; }
      if (c === '`') { template(); continue; }
      if (c === '/' && (last === '' || '(,=:[!&|?{};+-*%<>~^'.includes(last) || /^(return|typeof|case|in|of|do|else)$/.test(word))) {   // 正規表示式
        const s = i++; let cls = false;
        while (i < src.length && src[i] !== '\n' && (cls || src[i] !== '/')) { if (src[i] === '\\') i++; else if (src[i] === '[') cls = true; else if (src[i] === ']') cls = false; i++; }
        i++; wipe(s, i); last = ')'; word = ''; continue;
      }
      if (nested && c === '{') depth++;
      if (nested && c === '}') { if (!depth) { i++; return; } depth--; }
      if (/[\w$]/.test(c)) { word = /[\w$]/.test(src[i - 1] || '') ? word + c : c; last = 'a'; } else if (!/\s/.test(c)) { last = c; word = ''; }
      i++;
    }
  }
  code(false);
  return { strings, code: out.join('') };
}
/** 一個檔拆成「可以掃樣式的文字段」：{kind:'css'|'html'|'js', text, at}；註解已塗白、位置不變。 */
function pieces(file, src) {
  if (file.endsWith('.js')) return scanJs(src).strings.map((s) => ({ kind: 'js', text: stripCss(s.text), at: s.at }));
  const list = []; let rest = src.replace(/<!--[\s\S]*?-->/g, blank);
  rest = rest.replace(/(<script\b[^>]*>)([\s\S]*?)(<\/script>)/g, (m, a, body, b, at) => {
    for (const s of scanJs(body).strings) list.push({ kind: 'js', text: stripCss(s.text), at: at + a.length + s.at });
    return blank(m);
  });
  rest = rest.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/g, (m, a, body, b, at) => { list.push({ kind: 'css', text: stripCss(body), at: at + a.length }); return blank(m); });
  list.push({ kind: 'html', text: rest, at: 0 });
  return list;
}
function stripCss(s) { return s.replace(/\/\*[\s\S]*?\*\//g, blank); }
function gameFiles(dir) { return ['index.html', ...fs.readdirSync(dir).filter((f) => /^feat-.*\.js$/.test(f)).sort()]; }

// ---------- 色碼 ----------
const hex2 = (n) => Math.max(0, Math.min(255, Math.round(+n))).toString(16).padStart(2, '0');
const rgbHex = (r, g, b) => '#' + hex2(r) + hex2(g) + hex2(b);
function normHex(h) { h = h.toLowerCase(); if (h.length === 4 || h.length === 5) h = '#' + [...h.slice(1)].map((c) => c + c).join(''); return h.slice(0, 7); }   // 透明度不算
/** 文字裡的色碼：#rgb、#rrggbb(aa)、rgb()/rgba()、以及拿來拼 rgba 的「r, g, b」三個數字（整個字串或 --xxx-rgb 變數）。 */
function findColors(text) {
  const out = [];
  for (const m of text.matchAll(/#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g)) if (text[m.index - 1] !== '&') out.push({ color: normHex(m[0]), at: m.index });
  for (const m of text.matchAll(/rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/g)) out.push({ color: rgbHex(m[1], m[2], m[3]), at: m.index });
  for (const m of text.matchAll(/(?:^|-rgb:)\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?=$|;)/g)) out.push({ color: rgbHex(m[1], m[2], m[3]), at: m.index });
  return out;
}
/** 正本第 2 節表格裡的色碼（只讀表格列；底下「對與錯」裡提到的不算）。 */
function readPalette(md) {
  const sec = (/^## 2\.[\s\S]*?(?=^## 3\.)/m.exec(md) || [''])[0];
  const pal = new Map();
  for (const line of sec.split('\n')) if (line.startsWith('|')) for (const m of line.matchAll(/#[0-9a-fA-F]{6}\b/g)) if (!pal.has(normHex(m[0]))) pal.set(normHex(m[0]), line.split('|')[1].trim());
  return pal;
}
function lab(h) {
  const [r, g, b] = [1, 3, 5].map((k) => { const v = parseInt(h.slice(k, k + 2), 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
  const f = (t) => (t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((.4124 * r + .3576 * g + .1805 * b) / .9505), y = f(.2126 * r + .7152 * g + .0722 * b), z = f((.0193 * r + .1192 * g + .9505 * b) / 1.089);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
/** 色票裡最接近的一色與色差（CIE76；約 2 以下肉眼幾乎分不出）。 */
function nearest(color, pal) {
  const a = lab(color); let best = null;
  for (const p of pal.keys()) { const b = lab(p), d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); if (!best || d < best.d) best = { color: p, d }; }
  return best;
}
const allowColor = (file, color) => COLOR_ALLOW.find((w) => (!w.file || w.file === file) && (w.colors === '*' || w.colors.includes(color)));
function checkColors(files, palette) {
  const bad = [], allowed = [];
  for (const [file, src] of files) for (const p of pieces(file, src)) for (const c of findColors(p.text)) {
    if (palette.has(c.color)) continue;
    const w = allowColor(file, c.color), n = nearest(c.color, palette);
    (w ? allowed : bad).push({ file, line: lineOf(src, p.at + c.at), what: c.color, note: w ? w.why : n ? '最接近 ' + n.color.toUpperCase() + '，色差 ' + n.d.toFixed(0) : '' });
  }
  return { bad: sortHits(bad), allowed: sortHits(allowed) };
}

// ---------- 字體 ----------
const splitTop = (s) => { const out = []; let d = 0, cur = ''; for (const c of s) { if (c === '(') d++; if (c === ')') d--; if (c === ',' && !d) { out.push(cur.trim()); cur = ''; } else cur += c; } out.push(cur.trim()); return out; };
/** font 簡寫去掉大小與行高，留下字體那一段。 */
function familyOf(font) {
  const m = /^(?:.*?\s)?(?:max|min|clamp|calc|var)?\(?[^"']*?(?:\d(?:px|em|rem|vh|vw|%)|\))\)*(?:\s*\/\s*(?:[\d.]+\w*|var\([^)]*\)))?\s+(.+)$/.exec(font.trim());
  return m ? m[1].trim() : font.trim();
}
/** null＝合格；否則回傳問題說明。 */
function fontProblem(prop, value) {
  const v = value.replace(/!important/, '').trim();
  if (/^(inherit|initial|unset)$/.test(v)) return null;
  const vars = FONT_VARS.map((x) => x.slice(2)).join('|');
  if (prop === 'font' && /\sinherit$/.test(v)) return { fam: 'inherit', why: 'font 簡寫裡不能寫 inherit，瀏覽器會整行丟掉' };
  const re = new RegExp('var\\(\\s*--(?:' + vars + ')\\s*(?:,[^)]*)?\\)$');
  if (re.test(v)) return null;
  const fam = prop === 'font' ? familyOf(v) : v;
  return { fam, why: '直接寫字體名，沒有用變數' };
}
function checkFonts(files) {
  const bad = [], allowed = [];
  for (const [file, src] of files) for (const p of pieces(file, src)) {
    const hits = [];
    for (const m of p.text.matchAll(/(?<![\w-])(font-family|font)\s*:\s*([^;{}]+)/g)) if (p.kind !== 'html') hits.push({ at: m.index, kind: 'css', prob: fontProblem(m[1], m[2]) });
    // canvas：'12px 字體'、' px "字體"' 這種整個字串就是 font 值（或它的尾段）
    if (p.kind === 'js' && !p.text.includes(':')) { const m = /px\s+((?:"[^"]+"|[a-z-]+)(?:\s*,\s*(?:"[^"]+"|[a-z-]+))*)$/.exec(p.text); if (m) hits.push({ at: 0, kind: 'canvas', prob: { fam: m[1], why: '直接寫字體名，沒有用變數' } }); }
    for (const h of hits) {
      if (!h.prob) continue;
      const w = FONT_ALLOW.find((x) => (!x.file || x.file === file) && (!x.kind || x.kind === h.kind) && x.match.test(h.prob.fam));
      (w ? allowed : bad).push({ file, line: lineOf(src, p.at + h.at), what: h.prob.fam, note: w ? w.why : h.prob.why });
    }
  }
  return { bad: sortHits(bad), allowed: sortHits(allowed) };
}

// ---------- 故事字句 ----------
// 故事字句的來源（玩家在故事裡讀到的）。改名或搬家時這裡會回報「找不到」。
const STORY_SOURCES = [
  { file: 'index.html', name: '翻頁字卡', from: 'const STORY_CARDS = {' },
  { file: 'index.html', name: '腹中三句', from: 'const INTRO_TEXT = {' },
  { file: 'index.html', name: '旁白補句', from: 'const HINT_MSG = {' },
  { file: 'index.html', name: '同伴字幕', call: /(?<!function )\bcaption\(/g },
  { file: 'index.html', name: '過關畫面', html: /<(h2|p) id="win(?:Title|Text)">([\s\S]*?)<\/\1>/g },
  { file: 'index.html', name: '失敗畫面', html: /<(h2|span)(?: id="failWhy")?>(被發現了|衛兵發現了你。)<\/\1>/g },
  { file: 'feat-bellytalk.js', name: '同伴說的三句', from: 'const LINES = [' },
  { file: 'feat-stills.js', name: '開場六定格旁白', from: 'const SHOTS = [' },
  { file: 'risset.js', name: '失敗時的敘述', from: 'function failLinesFor(K) {' },
];
// 操作提示：不是故事字句，另外數（正本沒寫操作提示能不能用秒、公尺）
const PROMPT_SOURCES = [
  { file: 'index.html', name: '畫面短提示', from: 'const HINT_SHORT = {' },
  { file: 'risset.js', name: '規則長提示（?hints=full 才整句顯示）', from: 'function hintsFor(K) {' },
  { file: 'risset.js', name: '暗示階梯', from: 'function hintLadderFor(K) {' },
  { file: 'risset.js', name: '失敗後怎麼做', from: 'function failHowFor(K) {' },
];
function closeOf(code, open) { let d = 0; for (let i = open; i < code.length; i++) { if ('([{'.includes(code[i])) d++; else if (')]}'.includes(code[i]) && !--d) return i; } return code.length; }
/** 回傳 {texts:[{text,line}], missing}。 */
function storyTexts(source, src) {
  const texts = [], add = (text, at) => texts.push({ text, line: lineOf(src, at) });
  if (source.html) { for (const m of src.matchAll(source.html)) add(m[2], m.index); return { texts, missing: !texts.length }; }
  let js = src, base = 0;
  if (source.file.endsWith('.html')) { const mark = source.from || 'const STORY_CARDS'; const k = src.indexOf(mark); if (k < 0) return { texts, missing: true }; base = src.lastIndexOf('<script', k); base = src.indexOf('>', base) + 1; js = src.slice(base, src.indexOf('</script>', k)); }
  const { strings, code } = scanJs(js), spans = [];
  if (source.from) { const k = js.indexOf(source.from); if (k < 0) return { texts, missing: true }; const o = k + source.from.length - 1; spans.push([o, closeOf(code, o)]); }
  else for (const m of code.matchAll(source.call)) { const o = m.index + m[0].length - 1; spans.push([o, closeOf(code, o)]); }
  for (const s of strings) if (spans.some(([a, b]) => s.at > a && s.at <= b)) add(s.text, base + s.at);
  return { texts, missing: !texts.length };
}
function checkWords(files, sources) {
  const bad = [], missing = []; let count = 0;
  for (const so of sources) {
    const src = files.get(so.file); const r = src == null ? { texts: [], missing: true } : storyTexts(so, src);
    if (r.missing) missing.push(so.file + ' 的「' + so.name + '」');
    count += r.texts.length;
    for (const t of r.texts) for (const m of t.text.matchAll(MODERN)) bad.push({ file: so.file, line: t.line, what: m[0], note: so.name + '：' + t.text.trim().slice(0, 40) });
  }
  return { bad: sortHits(bad), missing, count };
}

// ---------- 彙整 ----------
function sortHits(a) { return a.sort((x, y) => (x.file < y.file ? -1 : x.file > y.file ? 1 : x.line - y.line)); }
/** 每種（檔案＋內容）幾處；基準用這個，不記行號，程式上下移動不會誤報。 */
function tally(hits) { const o = {}; for (const h of hits) { const k = h.file + ' ' + h.what; o[k] = (o[k] || 0) + 1; } return o; }
/** 比基準多出來的。 */
function added(hits, base) {
  const now = tally(hits), out = [];
  for (const [k, n] of Object.entries(now)) { const extra = n - ((base || {})[k] || 0); if (extra > 0) out.push({ key: k, extra, hits: hits.filter((h) => h.file + ' ' + h.what === k) }); }
  return out;
}
function runAll(dir = GAME, bible = BIBLE) {
  const files = new Map([...gameFiles(dir), 'risset.js'].map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));
  const ui = new Map([...files].filter(([f]) => f !== 'risset.js'));
  const palette = readPalette(fs.readFileSync(bible, 'utf8'));
  const s6 = checkWords(files, STORY_SOURCES), prompts = checkWords(files, PROMPT_SOURCES);
  return { palette, S1: checkColors(ui, palette), S2: checkFonts(ui), S6: { ...s6, allowed: [] }, prompts };
}
const NAMES = { S1: '介面色碼不在正本色票', S2: '字體沒用變數', S6: '故事字句有現代單位或用品' };
const readBaseline = () => { try { return JSON.parse(fs.readFileSync(BASELINE, 'utf8')); } catch (e) { return {}; } };
/** 一項檢查的警告文字（陣列）；多出來的才逐條列。 */
function report(id, r, base) {
  const extra = added(r.bad, base), n = extra.reduce((a, e) => a + e.extra, 0);
  const lines = [`${id} ${NAMES[id]}：現有 ${r.bad.length} 處（基準 ${Object.values(base || {}).reduce((a, b) => a + b, 0)}），白名單（暫定）${r.allowed.length} 處，新增 ${n} 處`];
  for (const e of extra) lines.push(`  新增 ${e.extra} 處 ${e.key}　${e.hits.map((h) => '第 ' + h.line + ' 行').join('、')}　${e.hits[0].note}`);
  if (extra.length) lines.push('  → 改用正本裡的，或在 tools/telemetry/style-check.js 白名單寫理由；確定要留才跑 --update');
  for (const m of r.missing || []) lines.push('  找不到來源：' + m + '（改名或搬走了？請更新 STORY_SOURCES）');
  return lines;
}

module.exports = { scanJs, pieces, findColors, readPalette, nearest, checkColors, fontProblem, checkFonts, storyTexts, checkWords, tally, added, report, runAll, readBaseline, COLOR_ALLOW, FONT_ALLOW, STORY_SOURCES, PROMPT_SOURCES, MODERN };

if (require.main === module) {
  const arg = new Set(process.argv.slice(2)), R = runAll(), base = readBaseline();
  if (arg.has('--update')) {
    fs.writeFileSync(BASELINE, JSON.stringify(Object.fromEntries(['S1', 'S2', 'S6'].map((id) => [id, tally(R[id].bad)])), null, 2) + '\n');
    console.log('已更新基準 ' + path.relative(REPO, BASELINE));
  }
  for (const id of ['S1', 'S2', 'S6']) {
    if (arg.has('--md')) {
      console.log(`\n### ${id} ${NAMES[id]}（${R[id].bad.length} 處）\n\n| 檔案 | 內容 | 幾處 | 行 | 說明 |\n|---|---|---|---|---|`);
      for (const [k, n] of Object.entries(tally(R[id].bad)).sort((a, b) => b[1] - a[1])) { const h = R[id].bad.filter((x) => x.file + ' ' + x.what === k); console.log(`| ${h[0].file} | \`${h[0].what}\` | ${n} | ${h.map((x) => x.line).join('、')} | ${h[0].note} |`); }
    } else {
      console.log(report(id, R[id], arg.has('--update') ? readBaseline()[id] : base[id]).join('\n'));
      if (arg.has('--all')) { for (const h of R[id].bad) console.log(`  ${h.file}:${h.line} ${h.what}　${h.note}`); for (const [k, n] of Object.entries(tally(R[id].allowed))) console.log(`  （白名單）${k} × ${n}`); }
    }
  }
  console.log(`\n另外數：操作提示裡的秒、公尺共 ${R.prompts.bad.length} 處（不算違規，正本還沒寫操作提示能不能用）`);
  if (arg.has('--all')) for (const h of R.prompts.bad) console.log(`  ${h.file}:${h.line} ${h.what}　${h.note}`);
}
