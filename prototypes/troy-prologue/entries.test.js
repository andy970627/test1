// 12/14 入口一次到位檢查（量測角色）。
// 起因：使用者 12/14 指出「开启首页要在全部入口的部分漏掉了」，問怎麼讓這些細節一次到位。
// 做法：入口只有一份正本＝prototypes/troy-links.js（LABS 試驗場、MECH 八層）；這支測試把「會漏」的地方都對一遍，漏了就紅：
//   1. 規則認得的試驗場（risset.js createLevel 的 LABS）、畫面層認得的（index.html 的 LAB 清單）都要在 troy-links.js 登記。
//   2. 每個登記的試驗場：開正式畫面（final: true）、有「測」「看」兩句、至少放進八層的一層。
//   3. 遊戲首頁的試驗場連結（#labLinks）要涵蓋全部試驗場。
//   4. claude.ai 試玩頁打包（build-troy.mjs）：剛打開（沒參數）先到測試入口 switch.html；入口頁要用的檔案都有打包。
// 新增試驗場或模式時：先在 troy-links.js 登記，這支測試會告訴你還漏了哪裡。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const P = __dirname, ROOT = path.join(P, '..'), REPO = path.join(ROOT, '..');
global.window = {};
require(path.join(ROOT, 'troy-links.js'));
const TL = global.window.TroyLinks;
const labsOf = (q) => (/(?:^|&)lab=([a-z]+)/.exec(q) || [])[1];
const registered = new Set(Object.values(TL.LABS).map((L) => labsOf(L.q)));

test('12/14 入口：規則與畫面層認得的試驗場都在 troy-links.js 登記', () => {
  const rs = fs.readFileSync(path.join(P, 'risset.js'), 'utf8');
  const m = /const LABS = \{([^}]*)\}/.exec(rs); assert.ok(m, '找不到 risset.js 的 LABS');
  const ruleLabs = [...m[1].matchAll(/([a-z]+):/g)].map((x) => x[1]);
  const html = fs.readFileSync(path.join(P, 'index.html'), 'utf8');
  const mv = /const MOVES_LABS = \[([^\]]*)\]/.exec(html), lv = /LAB = \[([^\]]*)\]\.includes/.exec(html);
  assert.ok(mv && lv, '找不到 index.html 的 LAB 清單');
  const viewLabs = [...(mv[1] + lv[1]).matchAll(/'([a-z]+)'/g)].map((x) => x[1]);
  for (const k of new Set([...ruleLabs, ...viewLabs])) assert.ok(registered.has(k), `試驗場 ${k} 沒登記在 troy-links.js LABS（測試入口看不到它）`);
});

test('12/14 入口：每個試驗場開正式畫面、有「測」「看」、放進八層的至少一層', () => {
  const inMech = new Set(TL.MECH.flatMap((L) => L.labs.map((it) => (Array.isArray(it) ? it[0] : it))));
  for (const [id, L] of Object.entries(TL.LABS)) {
    assert.equal(L.final, true, `${id} 沒開正式畫面`);
    assert.ok(L.test && L.look, `${id} 少了「測」或「看」的說明`);
    assert.ok(inMech.has(id) || TL.BASIC[id], `${id} 沒放進 MECH 任何一層，也沒列在 BASIC（基礎不必測）`);
  }
  assert.deepEqual(TL.MECH.map((L) => L.no), [0, 1, 2, 3, 4, 5, 6, 7], '八層照底層到上層排');
  assert.ok(TL.MECH.some((L) => L.full), '主關卡（整關、發表入口）要在測試入口');
});

test('12/14 入口：遊戲首頁的試驗場連結涵蓋全部試驗場', () => {
  const html = fs.readFileSync(path.join(P, 'index.html'), 'utf8');
  const box = /<div class="dim" id="labLinks">([\s\S]*?)<\/div>/.exec(html); assert.ok(box);
  const onPage = new Set([...box[1].matchAll(/href="\?lab=([a-z]+)/g)].map((x) => x[1]));
  for (const k of registered) assert.ok(onPage.has(k), `遊戲首頁少了試驗場 ${k} 的連結`);
});

test('12/14 入口：claude.ai 試玩頁剛打開先到測試入口，入口頁用到的檔都有打包', () => {
  const out = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'troy-bundle-'));
  execFileSync(process.execPath, [path.join(REPO, 'tools/claude-artifact/build-troy.mjs'), out], { stdio: 'ignore' });
  const idx = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
  assert.ok(/location\.replace\('switch\.html'\)/.test(idx.slice(0, 4000)), '沒參數時要導去 switch.html');
  const sw = fs.readFileSync(path.join(out, 'switch.html'), 'utf8');
  const refs = [...sw.matchAll(/(?:src|href)="([^"#?:]+\.(?:js|css|webp|png|html))"/g)].map((x) => x[1]).filter((f) => !/^layer-ride|level-editor|playtest-today|^index\.html$/.test(f));
  for (const f of new Set([...refs, 'troy-links.js', 'audio-test.html', 'playtest-1211-L1.html'])) assert.ok(fs.existsSync(path.join(out, f)), `打包少了 ${f}`);
  global.window = { ODY_BUNDLE: 1 }; delete require.cache[require.resolve(path.join(ROOT, 'troy-links.js'))];
  require(path.join(ROOT, 'troy-links.js'));
  assert.ok(/^index\.html\?map=final&art=3/.test(global.window.TroyLinks.game('')), '打包版「回遊戲首頁」要帶正式設定，否則會被導回入口');
  fs.rmSync(out, { recursive: true, force: true });
});
