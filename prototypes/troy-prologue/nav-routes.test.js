// 12/23 頁面串聯檢查（使用者：返回鍵指到錯的地方；測試用和展示用的頁面分開導流）。規則見 docs/process/page-map.md。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'nav.js'), 'utf8');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const HOME = 'https://trojan-horse-night-git-claude-gracious-bardeen-vwo4rr-andy-30c0.vercel.app/switch.html';
const L = 'http://localhost:8000/', PR = 'https://trojan-horse-night-git-claude-some-branch-andy-30c0.vercel.app/';

// 用假的瀏覽器環境載入 nav.js：page 頁面網址、root 站台根目錄、store 這個分頁的 sessionStorage、attrs 是 <script> 上的 data-*
function nav(page, { root = L, store = {}, attrs = {}, win = {} } = {}) {
  const w = { addEventListener() {}, ...win };
  const ctx = { window: w, URL, URLSearchParams, setTimeout() {}, location: new URL(page, root),
    sessionStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; } },
    document: { readyState: 'loading', addEventListener() {}, currentScript: { src: root + 'nav.js', getAttribute: (k) => (k in attrs ? attrs[k] : null) } } };
  vm.runInNewContext(SRC, ctx);
  return w.OdysseyNav;
}
const attrsOf = (f) => { const m = /<script src="nav\.js"([^>]*)>/.exec(read(f)); assert.ok(m, f + ' 沒載入 nav.js'); return Object.fromEntries([...m[1].matchAll(/(data-[a-z]+)="([^"]*)"/g)].map((x) => [x[1], x[2]])); };
const enter = (f, store) => nav(f, { store, attrs: attrsOf(f) });

test('從哪個入口進來就回哪個入口：測試入口、試玩清單、關卡編輯器、總首頁、作品集', () => {
  for (const [f, name] of [['switch.html', '測試入口'], ['playtest-1211-L0.html', '試玩清單'], ['playtest-1211-L1.html', '試玩清單'], ['playtest-today.html', '試玩清單'], ['level-editor.html', '關卡編輯器'], ['index.html', '總首頁'], ['showcase.html', '作品集']]) {
    const store = {}; enter(f, store);
    const n = nav('troy-prologue/index.html?lab=hunt', { store });
    assert.equal(n.hubUrl(), L + f, f); assert.equal(n.hubName(), name, f);
  }
});

test('清單和編輯器自己的返回鈕往上一層回測試入口；最上層的入口沒有返回鈕', () => {
  for (const f of ['playtest-1211-L0.html', 'playtest-1211-L1.html', 'playtest-2026-11-27.html', 'playtest-2026-11-28.html', 'playtest-today.html', 'level-editor.html']) assert.equal(enter(f, {}).hubUrl(), L + 'switch.html', f);
  for (const f of ['switch.html', 'index.html', 'showcase.html']) assert.equal(enter(f, {}).hubUrl(), '', f);
});

test('沒有紀錄（直接開網址、開新分頁）：木馬之夜回測試入口，其他原型回總首頁；別的站台記的入口不認', () => {
  for (const p of ['troy-prologue/index.html?lab=run', 'troy-prologue/audio-test.html', 'troy-prologue/radar-lab.html', 'layer-ride/index.html']) assert.equal(nav(p).hubUrl(), L + 'switch.html', p);
  for (const p of ['bow-contest/index.html', 'bow-risset/index.html', 'bard-table/index.html', 'odyssey-series/shore/index.html']) assert.equal(nav(p).hubUrl(), L + 'index.html', p);
  assert.equal(nav('troy-prologue/index.html?lab=run', { store: { 'ody.entry': JSON.stringify({ url: 'https://example.com/x.html', name: '壞' }) } }).hubUrl(), L + 'switch.html');
});

test('還沒合併的分支預覽回固定的測試入口；進度分支自己和正式網址回同站', () => {
  assert.equal(nav('troy-prologue/index.html?from=test', { root: PR }).hubUrl(), HOME);
  assert.equal(nav('troy-prologue/index.html?from=test', { root: HOME.replace('switch.html', '') }).hubUrl(), HOME);
  assert.equal(nav('troy-prologue/index.html?from=test', { root: 'https://trojan-horse-night.vercel.app/' }).hubUrl(), 'https://trojan-horse-night.vercel.app/switch.html');
});

test('展示路線：任何返回與測試入口都沒有', () => {
  const store = {}; enter('switch.html', store);
  const n = nav('troy-prologue/index.html', { store, win: { ODY_SHOW: true } });
  assert.equal(n.hasHub(), false); assert.equal(n.hasSwitch(), false);
});

// 執行遊戲頁開頭真正的那段判斷
function isShow(q) {
  const m = /<script>\s*\/\/ 12\/23 兩條路線[\s\S]*?<\/script>/.exec(read('troy-prologue/index.html')); assert.ok(m);
  const w = {}; vm.runInNewContext(m[0].replace(/^<script>|<\/script>$/g, ''), { window: w, URLSearchParams, location: { search: q }, document: { documentElement: { classList: { add() {} } } } });
  return w.ODY_SHOW;
}
test('遊戲頁分兩條路線：不帶參數就是展示，測試入口的連結都是測試，展示連結都是展示', () => {
  const w = {}; vm.runInNewContext(read('troy-links.js'), { window: w }); const T = w.TroyLinks;
  for (const q of ['', '?map=final&art=3&gate=hits', '?map=final&art=3&clean=1&aid=on&go=1', '?map=demo', '?startZone=3']) assert.equal(isShow(q), true, q);
  for (const q of ['?lab=run', '?level=local', '?from=test']) assert.equal(isShow(q), false, q);
  const qs = (u) => '?' + (u.split('?')[1] || '');
  for (const id of Object.keys(T.LABS)) assert.match(T.labUrl(id), /[?&]from=test(&|$)/, id);
  for (const t of T.TRIALS) for (const v of t.vers || []) assert.match(T.trialUrl(t, v), /[?&]from=test(&|$)/, t.id + ' ' + v.k);
  assert.equal(isShow(qs(T.formal('startZone=2'))), false);
  assert.equal(isShow(qs(T.show(T.FORMAL + '&clean=1&aid=on'))), true);
  assert.equal(isShow(qs(T.show(''))), true);
});

test('展示路線看不到工坊、試驗場連結；總首頁不放測試入口', () => {
  const h = read('troy-prologue/index.html');
  assert.match(h, /\.showRoute \.devFold, \.showRoute #labLinks \{ display: none; \}/);
  assert.equal([...h.matchAll(/<details class="([^"]*)"><summary>工坊/g)].filter((m) => !/devFold/.test(m[1])).length, 0);
  assert.match(read('troy-prologue/feat-lobby.js'), /if \(!window\.ODY_SHOW\) ITEMS\.push\(\{ k: 'dev'/);
  assert.doesNotMatch(read('index.html'), /href="(switch|playtest|level-editor)/);
});

test('每一頁手寫的站內連結都指到存在的檔，返回名稱沒有舊的「試玩切換台」', () => {
  const pages = [];
  (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { if (!/^(vendor|node_modules|media|playtest-assets)$/.test(e.name)) walk(p); } else if (e.name.endsWith('.html')) pages.push(p); } })(ROOT);
  assert.ok(pages.length > 15);
  for (const p of pages) {
    const h = fs.readFileSync(p, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    for (const m of h.matchAll(/<a\b[^>]*\bhref="([^"#?$]+)[^"]*"/g)) {
      if (/^[a-z]+:|[{+]/i.test(m[1])) continue;
      if (m[1] === 'cave/index.html') continue;   // 洞穴是 Unity 建置，打包時才放進來，頁面自己會檢查有沒有
      const f = path.join(path.dirname(p), m[1]);
      assert.ok(fs.existsSync(f), `${path.relative(ROOT, p)} 的連結 ${m[1]} 指到不存在的檔`);
    }
    assert.doesNotMatch(h, /<(?:a|button)\b[^>]*>[^<]*試玩切換台/, path.relative(ROOT, p));
  }
});

test('展示路線的備用開場卡不放設定：大廳沒載到時，玩家也看不到相位條、錄這一局、匯出數據', () => {
  const html = read('troy-prologue/index.html');
  assert.match(html, /\.showRoute #startBox details:has\(#telBox\) \{ display: none; \}/);
  const box = html.slice(html.indexOf('id="startBox"'), html.indexOf('id="surveySlotIntro"'));
  const fold = box.slice(box.indexOf('<summary>設定</summary>'), box.lastIndexOf('</details>'));
  for (const id of ['id="telBox"', 'class="btnExport"', 'id="optSlotIntro"']) assert.ok(fold.includes(id), id + ' 要留在被收起來的那一摺裡');
});
