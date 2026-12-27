// 12/17 外部審查兩個舊 bug 的行為測試（支援帳號）。
//   1. 腹中第 1 步「聽。」的 4 秒計時器：暫停時要停住，繼續時補完剩下的時間（原本暫停中照跑，校準面板會在暫停畫面底下打開）。
//   2. 短展示（?map=demo）回開場換下一位觀眾：提示「第一次出長句＋補一句旁白」要重新算（原本只給第一位觀眾）。
// 做法：從 index.html 原樣抽出相關函式（pause、resume、backToIntro、腹中第 1 步、trimHint），放進 vm 跑；DOM、聲音等用萬用替身，計時器用假時鐘。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PAGE = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');

// 從 head 開始抓到對應的右大括號（略過字串與 // 註解）
function block(head) {
  const i = PAGE.indexOf(head); assert.ok(i >= 0, 'index.html 找不到 ' + head);
  let j = PAGE.indexOf('{', i), depth = 0;
  for (; j < PAGE.length; j++) {
    const c = PAGE[j];
    if (c === '"' || c === "'" || c === '`') { const q = c; for (j++; j < PAGE.length && PAGE[j] !== q; j++) if (PAGE[j] === '\\') j++; continue; }
    if (c === '/' && PAGE[j + 1] === '/') { j = PAGE.indexOf('\n', j); continue; }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return PAGE.slice(i, j + 1);
  }
  throw new Error('括號沒對上：' + head);
}
const fn = (name) => block('function ' + name + '(');
const line = (re) => { const m = re.exec(PAGE); assert.ok(m, '找不到 ' + re); return m[0]; };
const optionalFns = [...PAGE.matchAll(/^function (introListen\w+)\(/gm)].map((m) => fn(m[1]));

function harness({ demo = false, booth = false } = {}) {
  let now = 0; const timers = new Map(); let seq = 0;
  const stub = new Proxy(function () {}, {
    get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : stub),
    apply: () => stub, set: () => true,
  });
  const log = { calib: 0, msgs: [] };
  const ctx = {
    console, Math, Number, String, Object, Array, Map, Set,
    performance: { now: () => now },
    setTimeout: (f, ms) => { const id = ++seq; timers.set(id, { f, at: now + Math.max(0, ms | 0) }); return id; },
    clearTimeout: (id) => { timers.delete(id); },
    $: () => stub, document: stub, recStop: stub, resetActionFx: stub, cinReset: stub, unlockPointer: stub, lockPointer: stub,
    pauseSetMove: stub, lockHintSync: stub, clearHints: stub, showHint: stub, nextHint: stub, introMark: stub, paceOff: stub,
    telSurveyShow: stub, telCount: stub, demoCard: stub, calibClose: stub, FEAT: stub, introBase: stub, recWanted: () => false,
    hintFadeOut: (cb) => cb(), calibShowBelly: () => { log.calib++; },
    calibEstimator: () => ({}), calibClickFn: () => () => {}, bellyZoneOf: () => 0,
    lag: (f) => f(), showMsg: (m) => log.msgs.push(m),
    Rules: { hintsFor: () => ({}) }, K: () => ({}),
    HINT_TRIM: true, HINT_SHORT: { step: () => ['長句', '短句', '補充'] }, HINT_MSG: { step: '旁白' },
    TEL: null, tel: {}, actx: null, audio: null, keys: {}, pend: {}, drag: null,
    CAL: { open: false, done: false, offsetMs: null }, CAL_OFF: false, MUTE: false, DEMO_ON: demo, BOOTH_Q: !!booth,
    INTRO_LISTEN_MS: 4000, INTRO_TEXT: { listen: '聽。', tap: '跟著他敲。', walk: '踩著它走到暗門。' },
    hintQ: [], hintCur: null, hintPace: null,
    game: { phase: 'play', zone: 0, level: {}, player: { inBelly: true } }, paused: false, pausedAt: 0, startedOnce: true, overShown: false,
  };
  vm.createContext(ctx);
  vm.runInContext([
    line(/^const INTRO = \{[^\n]*\};/m), line(/^const TRIM = \{[^\n]*\};/m), line(/^const HINT_KEY = new Map\(\);/m),
    fn('setIntroStep'), fn('introAfterPrologue'), fn('introTap'), fn('introWalk'), ...optionalFns,
    fn('pause'), fn('resume'), fn('backToIntro'), fn('hintKeyOf'), fn('trimHint'),
    'this.H = { INTRO, TRIM, HINT_KEY, introAfterPrologue, pause, resume, backToIntro, trimHint };',
  ].join('\n'), ctx);
  const advance = (ms) => {
    const end = now + ms;
    for (;;) {
      let next = null; for (const [id, t] of timers) if (t.at <= end && (!next || t.at < next[1].at)) next = [id, t];
      if (!next) break; timers.delete(next[0]); now = next[1].at; next[1].f();
    }
    now = end;
  };
  return { ctx, H: ctx.H, log, advance };
}

test('腹中第 1 步「聽。」：暫停中 4 秒計時器停住，校準面板不會在暫停畫面底下打開', () => {
  const { ctx, H, log, advance } = harness();
  H.introAfterPrologue();
  assert.equal(H.INTRO.step, 1);
  advance(1000);
  H.pause();
  assert.equal(ctx.paused, true);
  advance(5000);                                   // 原本：4 秒到就進第 2 步、打開校準
  assert.equal(log.calib, 0, '暫停中不該打開校準面板');
  assert.equal(H.INTRO.step, 1, '暫停中不該換到第 2 步');
});

test('腹中第 1 步「聽。」：繼續後補完剩下的時間（暫停前聽了 1 秒，繼續後再 3 秒）', () => {
  const { H, log, advance } = harness();
  H.introAfterPrologue();
  advance(1000); H.pause(); advance(10000); H.resume();
  advance(2990);
  assert.equal(log.calib, 0, '剩下的時間還沒到');
  advance(20);
  assert.equal(log.calib, 1, '剩下 3 秒到了要打開校準');
  assert.equal(H.INTRO.step, 2);
});

test('腹中第 1 步「聽。」：沒暫停時照舊 4 秒後打開校準', () => {
  const { H, log, advance } = harness();
  H.introAfterPrologue();
  advance(3990); assert.equal(log.calib, 0);
  advance(20); assert.equal(log.calib, 1);
});

test('腹中第 1 步「聽。」：暫停後回開場，留下的計時不會在下一局打開校準', () => {
  const { ctx, H, log, advance } = harness();
  H.introAfterPrologue();
  advance(1000); H.pause(); H.backToIntro();
  ctx.game = { phase: 'play', zone: 2, level: {}, player: { inBelly: false } };   // 下一局從別區開始（不走腹中）
  H.resume(); advance(10000);
  assert.equal(log.calib, 0);
});

test('短展示回開場換人：提示的「第一次長句＋旁白」重新給下一位觀眾', () => {
  const { H, log } = harness({ demo: true });
  assert.deepEqual([...H.trimHint({ key: 'step', a: 'x' })], ['長句', '補充']);
  assert.deepEqual([...H.trimHint({ key: 'step', a: 'x' })], ['長句']);
  assert.equal(log.msgs.length, 1);
  H.backToIntro();
  assert.equal(H.HINT_KEY.size, 0, '換人時提示對照表要清空');
  assert.deepEqual([...H.trimHint({ key: 'step', a: 'x' })], ['長句', '補充'], '第二位觀眾也要看到第一次的長句加補充');
  assert.equal(log.msgs.length, 2, '第二位觀眾也要看到旁白');
});

test('不是短展示：回開場（同一位玩家）照舊保留已看過的提示', () => {
  const { H } = harness({ demo: false });
  H.trimHint({ key: 'step', a: 'x' });
  H.backToIntro();
  assert.deepEqual([...H.trimHint({ key: 'step', a: 'x' })], ['長句']);
});

test('短展示回開場換人：每位觀眾重新校準（12/18）', () => {
  const { ctx, H } = harness({ demo: true });
  ctx.CAL.done = true; ctx.CAL.offsetMs = 120;
  H.backToIntro();
  assert.equal(ctx.CAL.done, false, '下一位觀眾要重新校準');
  assert.equal(ctx.CAL.offsetMs, null, '上一位的偏差不能帶給下一位');
});

test('不是短展示：回開場（同一位玩家）保留校準結果', () => {
  const { ctx, H } = harness({ demo: false });
  ctx.CAL.done = true; ctx.CAL.offsetMs = 120;
  H.backToIntro();
  assert.equal(ctx.CAL.done, true);
  assert.equal(ctx.CAL.offsetMs, 120);
});

test('展場模式回大廳＝換人：提示重新教、重新校準（12/25；序重新放由 tools/expo-check.mjs 查）', () => {
  const { ctx, H } = harness({ booth: true });
  ctx.STORY = { kind: null }; ctx.CAMI = { active: false };
  H.trimHint({ key: 'step', a: 'x' }); ctx.CAL.done = true; ctx.CAL.offsetMs = 120;
  H.backToIntro();
  assert.deepEqual([...H.trimHint({ key: 'step', a: 'x' })], ['長句', '補充']);
  assert.equal(ctx.CAL.done, false); assert.equal(ctx.CAL.offsetMs, null);
});

test('短展示的校準比較短：鼓聲 6 下，仍不少於有效下數', () => {
  const m = /^const CAL_N = DEMO_ON \? (\d+) : (\d+),/m.exec(PAGE);
  assert.ok(m, 'CAL_N 要依短展示分開');
  const MIN = require('./calibration.js').MIN_TAPS;
  assert.ok(+m[1] < +m[2] && +m[1] > MIN, `短展示 ${m[1]} 下，一般 ${m[2]} 下，有效要 ${MIN} 下`);
});
