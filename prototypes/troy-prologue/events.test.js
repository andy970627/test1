// 規則事件名稱的約定測試（12/08；docs/process/architecture.md 4.4、docs/process/rule-events.md）
// 執行：node --test prototypes/troy-prologue/events.test.js
//
// 規則丟的 sfx 名稱、畫面 drain() 的比對、聲音的 CUE_ALIAS／CUES 分在三個檔，以前靠人記得對齊，打錯字也不會報錯。
// 聲音的 Web Audio 在 Node 跑不起來，所以這裡直接讀三個檔的原始碼比對名稱（不執行它們）。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (p) => fs.readFileSync(path.join(__dirname, p), 'utf8');
const RULES = read('risset.js');
const AUDIO = read('audio.js');
const PAGE = read('index.html');
const DOC = read('../../docs/process/rule-events.md');

/** 刻意沒有聲音的規則事件（只給試驗場畫面用）；理由寫在 docs/process/rule-events.md。 */
const SILENT = ['hop', 'run_tap', 'run_miss', 'manual_on', 'manual_off', 'noise', 'dash_miss', 'zone_walk', 'reflex_open', 'reflex_ok', 'reflex_miss', 'hunt_search', 'hunt_resume'];
/** 畫面裡已知、規則已經不丟的舊名稱（比對到也不會壞，只是那段不會跑）。新增的打錯字不要加進來，去改畫面。 */
const STALE_IN_PAGE = ['down', 'hunt_shout'];

/** 規則丟的 sfx 名稱：emit('sfx', '名稱' …) 與 emit('sfx', 條件 ? '甲' : '乙' …)。 */
function ruleSfxNames() {
  const out = new Set();
  for (const m of RULES.matchAll(/emit\('sfx',\s*([^,)]+)/g)) {
    const lits = [...m[1].matchAll(/'([A-Za-z0-9_]+)'/g)].map((x) => x[1]);
    assert.ok(lits.length, `規則 emit('sfx', ${m[1].trim()} …) 的名稱不是字串常數，這個測試讀不到；請改成字串或條件 ? '甲' : '乙'`);
    for (const n of lits) out.add(n);
  }
  return [...out].sort();
}

/** 聲音的別名表 CUE_ALIAS（鍵＝去底線小寫）。 */
function cueAlias() {
  const a = AUDIO.indexOf('var CUE_ALIAS = {');
  assert.ok(a >= 0, 'audio.js 找不到 var CUE_ALIAS = {');
  const src = AUDIO.slice(a, AUDIO.indexOf('};', a));
  const map = {};
  for (const m of src.matchAll(/([a-z0-9]+):\s*'([A-Za-z]+)'/g)) map[m[1]] = m[2];
  return map;
}

/** 聲音的 CUES 物件裡定義的聲音名稱（底線開頭的是內部用，cue() 不讓外面叫）。 */
function cueKeys() {
  const a = AUDIO.indexOf('var CUES = {');
  assert.ok(a >= 0, 'audio.js 找不到 var CUES = {');
  const src = AUDIO.slice(a, AUDIO.indexOf('\n    };', a));
  return new Set([...src.matchAll(/^ {6}([A-Za-z_]+)\s*:/gm)].map((m) => m[1]).filter((k) => k[0] !== '_'));
}

/** 和 audio.js 的 cue() 同一套查法：去掉空白、底線、連字號，轉小寫查別名，查不到就用原名。 */
const cueKeyOf = (alias, name) => alias[name.toLowerCase().replace(/[\s_-]/g, '')] || name;

test('事件約定：讀得到三個檔的名稱（防比對式本身失效）', () => {
  const names = ruleSfxNames(), alias = cueAlias(), keys = cueKeys();
  assert.ok(names.length >= 40, `規則 sfx 名稱只讀到 ${names.length} 個`);
  assert.ok(Object.keys(alias).length >= 40, '別名表讀太少');
  assert.ok(keys.size >= 40 && keys.has('stepLoud') && keys.has('breathIn'), 'CUES 讀太少');
  for (const n of ['step_loud', 'step_masked', 'takedown', 'breath_in', 'manual_on', 'run_stop']) assert.ok(names.includes(n), '應該讀到 ' + n);
});

test('事件約定：規則丟的每個 sfx，聲音都接得到（或列在刻意沒有聲音）', () => {
  const alias = cueAlias(), keys = cueKeys();
  const missing = ruleSfxNames().filter((n) => !SILENT.includes(n) && !keys.has(cueKeyOf(alias, n)));
  assert.deepEqual(missing, [], '這些規則事件聲音接不到（audio.js 補 CUES／CUE_ALIAS，或確定不要聲音就加進 SILENT 並寫進 rule-events.md）：' + missing.join('、'));
});

test('事件約定：刻意沒有聲音的清單沒有過期（規則還在丟、聲音也真的沒接）', () => {
  const names = ruleSfxNames(), alias = cueAlias(), keys = cueKeys();
  for (const n of SILENT) {
    assert.ok(names.includes(n), `SILENT 裡的 ${n} 規則已經不丟了，請從清單與 rule-events.md 拿掉`);
    assert.ok(!keys.has(cueKeyOf(alias, n)), `${n} 現在聲音接得到了，請從 SILENT 拿掉並把它搬到 rule-events.md 有聲音的表`);
  }
});

test('事件約定：規則丟的每個名稱都寫在 docs/process/rule-events.md', () => {
  const missing = ruleSfxNames().filter((n) => !DOC.includes('`' + n + '`'));
  assert.deepEqual(missing, [], 'rule-events.md 少了：' + missing.join('、'));
});

test('事件約定：畫面 index.html 比對的事件名稱，規則都真的會丟（防打錯字）', () => {
  const names = new Set(ruleSfxNames());
  const used = new Set();
  // e.a === '名稱'、e.a !== '名稱'、x.a === '名稱'（BK.log 記的也是規則事件）
  for (const m of PAGE.matchAll(/(?<!typeof )\b(?:e|x|rl|hl)\.a\s*[!=]==\s*'([a-z_]+)'/g)) used.add(m[1]);
  // [...].includes(e.a)
  for (const m of PAGE.matchAll(/\[([^\]]*)\]\.includes\(e\.a\)/g)) for (const x of m[1].matchAll(/'([a-z_]+)'/g)) used.add(x[1]);
  assert.ok(used.size >= 10, `畫面裡只讀到 ${used.size} 個比對`);
  const typo = [...used].filter((n) => !names.has(n) && !STALE_IN_PAGE.includes(n)).sort();
  assert.deepEqual(typo, [], '畫面比對了規則不會丟的事件名稱（打錯字或規則改名）：' + typo.join('、'));
  for (const n of STALE_IN_PAGE) assert.ok(!names.has(n), `${n} 規則現在會丟了，請從 STALE_IN_PAGE 拿掉`);
});

// ---------------- 選用介面清單（12/08；architecture.md 4.5） ----------------
// index.html 的 AUDIO_OPT_API／RULES_OPT_API 在 ?debug=1 或自動化瀏覽器時檢查模組有沒有這些函式、缺了就印警告。
// 這裡在 Node 先把關：清單涵蓋頁面裡所有「有才叫」的檢查，而且聲音、規則真的都有這些函式。

/** 聲音實例上「頁面有、聲音模組可以沒有」的退路：a.stop 沒有就改叫 a.dispose（makeAudio 的 stop）。 */
const AUDIO_FALLBACK_ONLY = ['stop'];

function pageList(name) {
  const m = PAGE.match(new RegExp('const ' + name + ' = \\[([^\\]]*)\\]'));
  assert.ok(m, 'index.html 找不到 const ' + name);
  return [...m[1].matchAll(/'([A-Za-z]+)'/g)].map((x) => x[1]);
}

test('選用介面：頁面對聲音實例的每個 typeof 檢查都列在 AUDIO_OPT_API，聲音模組也真的有', () => {
  const list = pageList('AUDIO_OPT_API');
  const used = new Set();
  // a.X、R.X、audio.raw.X（聲音實例）；audio.X 是頁面自己包的那層（killFreeze、stop），只看 audio.raw
  for (const m of PAGE.matchAll(/typeof (?:a|R|audio\.raw)\.([A-Za-z]+) [!=]== 'function'/g)) used.add(m[1]);
  const notListed = [...used].filter((n) => !list.includes(n) && !AUDIO_FALLBACK_ONLY.includes(n)).sort();
  assert.deepEqual(notListed, [], 'index.html 有檢查但 AUDIO_OPT_API 沒列：' + notListed.join('、'));
  const notInAudio = list.filter((n) => !new RegExp('[{,\\s]' + n + '\\s*:\\s*(?:function\\b|' + n + '\\b)').test(AUDIO)).sort();
  assert.deepEqual(notInAudio, [], 'AUDIO_OPT_API 列了但 audio.js 的介面沒有（打錯字或聲音改名）：' + notInAudio.join('、'));
});

test('選用介面：頁面對規則的每個 typeof 檢查都列在 RULES_OPT_API，規則也真的有', () => {
  const list = pageList('RULES_OPT_API');
  const used = new Set([...PAGE.matchAll(/typeof Rules\.([A-Za-z]+) [!=]== 'function'/g)].map((m) => m[1]));
  const notListed = [...used].filter((n) => !list.includes(n)).sort();
  assert.deepEqual(notListed, [], 'index.html 有檢查但 RULES_OPT_API 沒列：' + notListed.join('、'));
  const R = require('./risset.js');
  const notInRules = list.filter((n) => typeof R[n] !== 'function').sort();
  assert.deepEqual(notInRules, [], 'RULES_OPT_API 列了但 risset.js 沒匯出：' + notInRules.join('、'));
});

// ---- 12/08：試驗場 ?lab=flash 的控制列（同 #13 的錯）。規則的 phase 只有 intro／play／fail／win，以前比 'over'，被抓或過關後控制列也不會收起來 ----
const PHASES = new Set(['intro', ...[...RULES.matchAll(/\bg\.phase = '(\w+)'/g)].map((m) => m[1])]);
test('12/08 phase 約定：index.html 比對的 game.phase 都是規則真的會設的值', () => {
  assert.ok(PHASES.has('play') && PHASES.has('fail') && PHASES.has('win'), '前提：規則有 play／fail／win：' + [...PHASES]);
  const used = [...PAGE.matchAll(/\bgame\.phase\s*[!=]==\s*'(\w+)'/g)].map((m) => m[1]);
  const bad = [...new Set(used.filter((p) => !PHASES.has(p)))].sort();
  assert.deepEqual(bad, [], 'index.html 比對了規則不會設的 phase：' + bad.join('、'));
});
test('12/08 試驗場 flash 控制列：遊戲中顯示；被抓（fail）或過關（win）收起來', () => {
  const start = PAGE.indexOf('function flashFrame(');
  const end = PAGE.indexOf('function flashSetDark(', start);
  assert.ok(start > 0 && end > start, 'index.html 找不到 flashFrame');
  const run = (phase) => {
    const el = { flashDark: { hidden: false }, flashCtl: { hidden: false },
      flashFx: { hidden: false, clientWidth: 10, clientHeight: 10, width: 0, height: 0, getContext: () => ({ setTransform() {}, clearRect() {} }) } };
    const ctx = { $: (id) => el[id], flashOn: () => true, LAB: 'flash', game: { phase },
      revealEnv: () => 0, revealLights() {}, REVEAL: { LIFT: 0, SWEEP: 1, HOLD: 1, FADE: 1 }, RV: {},
      FL: { at: -1e9 }, performance: { now: () => 0 }, window: { devicePixelRatio: 1 }, Math };
    require('node:vm').runInNewContext(PAGE.slice(start, end) + '\nflashFrame(0);', ctx);
    return el.flashCtl.hidden;
  };
  assert.equal(run('play'), false, '遊戲中要顯示');
  assert.equal(run('intro'), false, '開場要顯示（先調暗度）');
  assert.equal(run('fail'), true, '被抓要收起來');
  assert.equal(run('win'), true, '過關要收起來');
});
