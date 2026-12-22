// 12/23 功能登記表（feature-list.js）的檢查：欄位齊不齊、有沒有漏登記、事件與提示代號對不對得上、有沒有寫死腳鍵。
// 規格：docs/design/2026-12-23-提示引導甲-實作規格.md 第 8 節 1～6。
// 加了 feat-*.js 卻沒登記時這支會紅：到 feature-list.js 補一筆（不是玩法的功能檔放進 EXEMPT）。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const P = __dirname;
const FL = require('./feature-list.js');
const html = fs.readFileSync(path.join(P, 'index.html'), 'utf8');
const rules = fs.readFileSync(path.join(P, 'risset.js'), 'utf8');
const featFiles = fs.readdirSync(P).filter((f) => /^feat-[a-z]+\.js$/.test(f));
const allSrc = html + featFiles.map((f) => fs.readFileSync(path.join(P, f), 'utf8')).join('\n');

test('登記表：每筆必填欄位都在，代號不重複，狀態只有三種', () => {
  const seen = new Set();
  for (const f of FL.LIST) {
    assert.match(f.id, /^[a-z]+$/, `代號 ${f.id} 要英文小寫`);
    assert.ok(!seen.has(f.id), `代號 ${f.id} 重複`); seen.add(f.id);
    assert.ok(f.name && f.name.length <= 8, `${f.id} 的名稱要有，而且不超過 8 個字`);
    assert.ok(['test', 'ok', 'off'].includes(f.status), `${f.id} 的 status 只能是 test／ok／off`);
    assert.ok(Array.isArray(f.files), `${f.id} 少了 files`);
    assert.ok('hint' in f, `${f.id} 少了 hint（沒有就寫 null）`);
    if (f.status === 'off') continue;
    assert.match(f.since, /^\d\d-\d\d$/, `${f.id} 的 since 要寫 MM-DD`);
    assert.ok(f.on && (f.on.event || f.on.probe), `${f.id} 少了 on（事件或探針）`);
    assert.ok(f.do && f.look, `${f.id} 少了「做」或「看」`);
  }
});

test('登記表：主檔載入的每個 feat-*.js 都登記了，或在免登記清單裡', () => {
  const loaded = [...html.matchAll(/<script src="(feat-[a-z]+\.js)"><\/script>/g)].map((m) => m[1]);
  assert.ok(loaded.length >= 8, '找不到 index.html 載入的功能檔');
  const listed = new Set(FL.LIST.flatMap((f) => f.files).concat(FL.EXEMPT));
  for (const f of loaded) assert.ok(listed.has(f), `${f} 沒登記：到 feature-list.js 補一筆，或放進 EXEMPT（不是玩法的功能）`);
  for (const f of FL.LIST.flatMap((x) => x.files)) assert.ok(featFiles.includes(f), `登記表寫的 ${f} 不存在`);
});

test('登記表：on 的事件規則真的會發，探針名都登記在 PROBES', () => {
  for (const f of FL.LIST) {
    if (!f.on) continue;
    if (f.on.event) assert.ok(rules.includes(`'${f.on.event}'`), `${f.id}：規則裡找不到事件 ${f.on.event}`);
    if (f.on.probe) assert.ok(FL.PROBES[f.on.probe], `${f.id}：探針 ${f.on.probe} 沒登記在 PROBES`);
  }
  const used = new Set(FL.LIST.map((f) => f.on && f.on.probe).filter(Boolean));
  for (const p of Object.keys(FL.PROBES)) assert.ok(used.has(p), `探針 ${p} 沒有功能在用，拿掉或補上`);
});

test('登記表：hint 代號在畫面的 HINT_SHORT 裡有；關掉對照的網址參數有人讀', () => {
  const m = /const HINT_SHORT = \{([\s\S]*?)\n\};/.exec(html); assert.ok(m, '找不到 index.html 的 HINT_SHORT');
  const keys = new Set([...m[1].matchAll(/^\s+([a-zA-Z]+): \(\) =>/gm)].map((x) => x[1]));
  for (const f of FL.LIST) {
    if (typeof f.hint === 'string' && f.hint !== 'world' && f.hint !== 'msg') assert.ok(keys.has(f.hint), `${f.id}：HINT_SHORT 沒有 ${f.hint}`);
    if (f.hintPlan) assert.equal(f.hint, null, `${f.id}：hint 已經有了就把 hintPlan 拿掉`);
    if (f.hint === null && f.hintPlan && keys.has(f.hintPlan)) assert.fail(`${f.id}：${f.hintPlan} 已經做進 HINT_SHORT，把 hint 改成它`);
    // 關掉的參數：有人明寫讀它，或是主檔對功能檔通用的「?名稱=0」（index.html FEAT 區塊）
    if (f.off) { const [q, v] = f.off.split('='); assert.ok(allSrc.includes(`get('${q}')`) || (v === '0' && featFiles.includes(`feat-${q}.js`)), `${f.id}：沒有人讀網址參數 ${q}`); }
  }
});

test('登記表：文字裡沒有寫死的腳鍵，佔位字只用那五個', () => {
  for (const f of FL.LIST) for (const k of ['name', 'do', 'look']) {
    const s = f[k] || '';
    assert.doesNotMatch(s, /(^|[^A-Za-z{])[DFJ]($|[^A-Za-z}])|左鍵|右鍵/, `${f.id}.${k} 寫死了腳鍵，改用 {L} {R} {pair} {chord}`);
    for (const ph of s.match(/\{[^}]*\}/g) || []) assert.match(ph, /^\{(L|R|pair|chord|breath)\}$/, `${f.id}.${k} 有不認得的佔位字 ${ph}`);
    assert.ok(!/[{}]/.test(FL.fill(s)), `${f.id}.${k} 換完鍵名還有剩下的大括號`);
  }
  assert.equal(FL.fill('{pair} 踩，{chord} 衝', { pair: 'F J', chord: 'F＋J' }), 'F J 踩，F＋J 衝');
});

test('登記表：入口頁用的預設鍵名和主檔 left 那一套一樣；列出還缺玩家提示的功能', (t) => {
  const kl = /const KL = KEYS_Q === 'left' \? \{ L: '([^']+)', R: '([^']+)', pair: '([^']+)', chord: '([^']+)' \}/.exec(html);
  assert.ok(kl, '找不到 index.html 的 KL（left）');
  assert.deepEqual([FL.KEYS_DEFAULT.L, FL.KEYS_DEFAULT.R, FL.KEYS_DEFAULT.pair, FL.KEYS_DEFAULT.chord], kl.slice(1, 5));
  const br = /const BREATH_KEYS = KEYS_Q === 'mouse' \? '[^']+' : '([^']+)'/.exec(html);
  assert.ok(br, '找不到 index.html 的 BREATH_KEYS'); assert.equal(FL.KEYS_DEFAULT.breath, br[1]);
  const missing = FL.toTest().filter((f) => f.hint === null).map((f) => f.name + (f.hintPlan ? '（打算補 ' + f.hintPlan + '）' : ''));
  t.diagnostic('還缺玩家提示：' + (missing.join('、') || '沒有'));
  assert.ok(FL.byId('jump') && FL.byId('jump').status === 'off', '影子跳點在 PR 92 合併前標 off');
});
