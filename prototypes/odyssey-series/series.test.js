// 執行：node --test prototypes/odyssey-series/series.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('./series.js');

function memStore(init) {
  const m = new Map(Object.entries(init || {}));
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), _m: m };
}

test('fresh：預設存檔符合計畫第 3 節', () => {
  const s = S.fresh();
  assert.deepEqual(Object.keys(s).sort(), ['bow', 'crewLost', 'crewOut', 'knowers', 'ledger', 'nameless', 'shadesFollowing', 'shadesNamed', 'shore', 'shoreRoll', 'step', 'wrath', 'years'].sort());
  assert.equal(s.step, 'cave');
  assert.equal(s.crewOut, 6);
  assert.equal(s.years, 7);
  assert.deepEqual(s.knowers, { tele: 'unknown', eum: 'unknown', pen: 'unknown' });
  assert.equal(S.KEY, 'odyssey-series-v1');
  assert.equal(s.shadesNamed, null);
  assert.equal(s.shadesFollowing, null);
  assert.equal(s.nameless, false);
});

test('wrath 與 years 換算', () => {
  assert.equal(S.wrathFromShore('leave'), 0);
  assert.equal(S.wrathFromShore('name'), 1);
  assert.equal(S.wrathFromShore('shoot'), 2);
  assert.equal(S.wrathFromShore(undefined), 0);
  assert.equal(S.yearsFromWrath(0), 7);
  assert.equal(S.yearsFromWrath(1), 8);
  assert.equal(S.yearsFromWrath(2), 9);
  assert.equal(S.yearsFromWrath(99), 9);
});

test('乞丐難度：每多一年 ×1.12、多一個丟東西的人', () => {
  assert.deepEqual(S.beggarTuning(7), { glanceMul: 1, extraThrowers: 0 });
  const t8 = S.beggarTuning(8), t9 = S.beggarTuning(9);
  assert.ok(Math.abs(t8.glanceMul - 1.12) < 1e-9);
  assert.ok(Math.abs(t9.glanceMul - 1.12 * 1.12) < 1e-9);
  assert.equal(t9.extraThrowers, 2);
  assert.equal(S.beggarTuning('壞').extraThrowers, 0);
});

test('比箭晃動倍率：下限 0.6', () => {
  assert.equal(S.bowSwayMul(0), 1);
  assert.ok(Math.abs(S.bowSwayMul(5) - 0.8) < 1e-9);
  assert.equal(S.bowSwayMul(10), 0.6);
  assert.equal(S.bowSwayMul(100), 0.6);
  assert.equal(S.bowSwayMul(-3), 1);
  assert.equal(S.bowSwayMul(NaN), 1);
});

test('岸邊：默默離開不失去人；射箭與喊名照骰子', () => {
  assert.deepEqual(S.resolveShore('leave', 6, () => 0), []);
  assert.deepEqual(S.resolveShore('shoot', 6, () => 0.99), []);
  assert.deepEqual(S.resolveShore('name', 6, () => 0), S.CREW.slice(0, 6));
  const seq = [0.1, 0.5, 0.2, 0.9, 0.34, 0.0];
  let i = 0;
  assert.deepEqual(S.resolveShore('shoot', 6, () => seq[i++]), [S.CREW[0], S.CREW[2], S.CREW[5]]);
  assert.deepEqual(S.resolveShore('shoot', 2, () => 0), S.CREW.slice(0, 2));
  // 統計：大約三分之一
  const rng = S.createRng(42); let lost = 0;
  for (let k = 0; k < 3000; k++) lost += S.resolveShore('name', 6, rng).length;
  const rate = lost / (3000 * 6);
  assert.ok(rate > 0.31 && rate < 0.36, `rate ${rate}`);
});

test('同伴名字不重複，數量夠用', () => {
  assert.equal(new Set(S.CREW).size, S.CREW.length);
  assert.ok(S.CREW.length >= 6);
  assert.equal(S.crewNames(99).length, S.CREW.length);
});

test('load / save：往返、壞資料、沒有 storage', () => {
  const st = memStore();
  assert.deepEqual(S.load(st), S.fresh());
  let s = S.advance(S.fresh(), 'ogygia', { shore: 'shoot', crewLost: ['波利忒斯'] });
  assert.equal(S.save(st, s), true);
  const back = S.load(st);
  assert.equal(back.step, 'ogygia');
  assert.equal(back.wrath, 2);
  assert.equal(back.years, 9);
  assert.deepEqual(back.crewLost, ['波利忒斯']);
  assert.deepEqual(S.load(memStore({ 'odyssey-series-v1': '{壞掉' })), S.fresh());
  const odd = S.load(memStore({ 'odyssey-series-v1': JSON.stringify({ step: 'moon', ledger: -4, knowers: { tele: 'knows', pen: 'x' }, bow: { win: 1, passed: 40 } }) }));
  assert.equal(odd.step, 'cave');
  assert.equal(odd.ledger, 0);
  assert.equal(odd.knowers.tele, 'knows');
  assert.equal(odd.knowers.pen, 'unknown');
  assert.deepEqual(odd.bow, { win: true, passed: 12 });
  const throwing = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.deepEqual(S.load(throwing), S.fresh());
  assert.equal(S.save(throwing, S.fresh()), false);
});

test('advance：不改原物件、拒絕未知步驟、重算衍生欄位', () => {
  const a = S.fresh();
  const b = S.advance(a, 'shore');
  assert.equal(a.step, 'cave');
  assert.equal(b.step, 'shore');
  const c = S.advance(b, 'ogygia', { shore: 'name', wrath: 2, years: 9 });
  assert.equal(c.wrath, 1);
  assert.equal(c.years, 8);
  assert.throws(() => S.advance(a, 'troy'));
});

test('nextStep 與 nextUrl', () => {
  assert.equal(S.nextStep('cave'), 'shore');
  assert.equal(S.nextStep('shore'), 'underworld');
  assert.equal(S.nextStep('underworld'), 'ogygia');
  assert.equal(S.nextUrl('underworld', '../'), '../underworld/index.html');
  assert.equal(S.nextStep('ogygia'), 'beggar-gate');
  assert.equal(S.nextStep('bow'), 'ending');
  assert.equal(S.nextStep('ending'), 'ending');
  assert.equal(S.nextUrl('shore'), 'shore/index.html');
  assert.equal(S.nextUrl('shore', '../'), '../shore/index.html');
  assert.equal(S.nextUrl('ogygia', '..'), '../ogygia/index.html');
  assert.equal(S.nextUrl('beggar-gate', '../'), '../../beggar-hall/index.html?series=1&seg=gate');
  assert.equal(S.nextUrl('bow', ''), '../bow-contest/index.html?series=1');
  assert.equal(S.nextUrl('ending', '../'), '../ending/index.html');
  assert.equal(S.nextUrl('cave', '../'), '../index.html#cave');
  for (const st of S.STEPS) assert.ok(S.nextUrl(st).length > 0);
});

test('冥府欄位：normalize 保留合法陣列、丟掉壞資料', () => {
  const n = S.normalize({ shadesNamed: ['波利忒斯', 3], shadesFollowing: 'x', nameless: 'yes' });
  assert.deepEqual(n.shadesNamed, ['波利忒斯']);
  assert.equal(n.shadesFollowing, null);
  assert.equal(n.nameless, false);
  assert.equal(S.normalize({ nameless: true }).nameless, true);
  const st = memStore();
  S.save(st, S.advance(S.fresh(), 'ogygia', { shadesNamed: ['塞翁'], shadesFollowing: [], nameless: true }));
  const back = S.load(st);
  assert.deepEqual(back.shadesNamed, ['塞翁']);
  assert.deepEqual(back.shadesFollowing, []);
  assert.equal(back.nameless, true);
});

test('礁石上的人影：走過冥府只放跟著的；沒走過放失去的同伴', () => {
  assert.deepEqual(S.reefFigures({ crewLost: ['塞翁', '波利忒斯'] }), ['塞翁', '波利忒斯']);
  assert.deepEqual(S.reefFigures({ crewLost: ['塞翁', '波利忒斯'], shadesFollowing: ['塞翁'] }), ['塞翁']);
  assert.deepEqual(S.reefFigures({ crewLost: ['塞翁'], shadesFollowing: [] }), []);
});

test('同伴特徵：每人都有、腳步與聲音各不相同、句子不重複', () => {
  const steps = new Set(), voices = new Set(), lines = new Set();
  for (const name of S.CREW) {
    const t = S.traitsOf(name);
    assert.ok(t, name);
    assert.ok(S.STEP_KINDS[t.step] && S.VOICE_KINDS[t.voice], name);
    assert.ok(t.said.length > 4 && t.last.length > 2, name);
    assert.ok(t.stepLabel && t.voiceLabel);
    steps.add(t.step); voices.add(t.voice); lines.add(t.said); lines.add(t.last);
  }
  assert.equal(steps.size, S.CREW.length);
  assert.equal(voices.size, S.CREW.length);
  assert.equal(lines.size, S.CREW.length * 2);
  assert.equal(S.traitsOf('阿基里斯'), null);
  assert.deepEqual(S.rollCall({ crewOut: 3 }), S.CREW.slice(0, 3));
});

test('岸邊骰子存檔：第一次擲好寫進 shoreRoll，重新整理沿用、不換人', () => {
  const store = memStore();
  let calls = 0;
  const rng = () => { calls++; return [0.1, 0.9, 0.2, 0.9, 0.9, 0.9][(calls - 1) % 6]; };
  const s1 = S.ensureShoreRoll(S.advance(S.fresh(), 'shore'), rng);
  assert.deepEqual(s1.shoreRoll, [S.CREW[0], S.CREW[2]]);
  S.save(store, s1);
  // 重新整理：讀回存檔再確保一次，骰子不再擲、名單相同
  const before = calls;
  const s2 = S.ensureShoreRoll(S.load(store), () => 0);
  assert.equal(calls, before);
  assert.deepEqual(s2.shoreRoll, s1.shoreRoll);
  assert.deepEqual(S.lostFromRoll('shoot', s2.shoreRoll), [S.CREW[0], S.CREW[2]]);
  assert.deepEqual(S.lostFromRoll('name', s2.shoreRoll), [S.CREW[0], S.CREW[2]]);
  assert.deepEqual(S.lostFromRoll('leave', s2.shoreRoll), []);
  // 沒有人陣亡的骰子也要存住（空陣列，不是 null）
  const s3 = S.ensureShoreRoll(S.fresh(), () => 0.99);
  assert.deepEqual(s3.shoreRoll, []);
  assert.deepEqual(S.ensureShoreRoll(s3, () => 0).shoreRoll, []);
  // 名單外的名字（壞資料或換了帶出人數）→ 重擲
  const s4 = S.ensureShoreRoll(Object.assign(S.fresh(), { crewOut: 2, shoreRoll: [S.CREW[5]] }), () => 0);
  assert.deepEqual(s4.shoreRoll, S.CREW.slice(0, 2));
  // 不改原物件；壞資料 normalize 成 null
  const orig = S.fresh(); S.ensureShoreRoll(orig, () => 0); assert.equal(orig.shoreRoll, null);
  assert.equal(S.normalize({ shoreRoll: '壞' }).shoreRoll, null);
});

test('clear：抹掉存檔後 hasSave 為 false', () => {
  const store = memStore();
  store.removeItem = k => store._m.delete(k);
  S.save(store, S.fresh());
  assert.equal(S.hasSave(store), true);
  S.clear(store);
  assert.equal(S.hasSave(store), false);
  assert.equal(S.load(store).step, 'cave');
});

// ---------- 12/08 #22：重開舊章不能讓進度倒退、覆寫後面的存檔（只往前不往回） ----------
test('12/08 #22：passed 判斷存檔是否已經走過某一章', () => {
  const at = (step) => S.advance(S.fresh(), step);
  assert.equal(S.passed(at('shore'), 'shore'), false, '正在這一章不算走過');
  assert.equal(S.passed(at('cave'), 'shore'), false);
  assert.equal(S.passed(at('underworld'), 'shore'), true);
  assert.equal(S.passed(at('bow'), 'beggar-gate'), true);
  assert.equal(S.passed(at('bow'), 'beggar-hall'), true);
  assert.equal(S.passed(at('beggar-hall'), 'beggar-hall'), false);
  assert.equal(S.passed(at('ending'), 'ogygia'), true);
  assert.throws(() => S.passed(at('shore'), 'troy'), /未知的步驟/);
});
test('12/08 #22：岸邊、冥府、卡呂普索三頁重開舊章時唯讀，不寫存檔', () => {
  const fs = require('node:fs'), path = require('node:path');
  for (const [dir, chapter] of [['shore', 'shore'], ['underworld', 'underworld'], ['ogygia', 'ogygia']]) {
    const html = fs.readFileSync(path.join(__dirname, dir, 'index.html'), 'utf8');
    assert.ok(html.includes(`S.passed(save, '${chapter}')`), `${dir}：要用 S.passed 判斷是不是重開舊章`);
    const lines = html.split('\n');
    lines.forEach((ln, i) => {
      if (!/\bS\.save\(/.test(ln)) return;
      const near = lines.slice(Math.max(0, i - 3), i + 1).join('\n');
      assert.ok(/\breplay\b/.test(near), `${dir}/index.html 第 ${i + 1} 行寫存檔前沒有檢查 replay：${ln.trim()}`);
    });
  }
});
test('12/08 #22：首頁走出洞口（重開第一章）不把已走遠的存檔拉回岸邊', () => {
  const html = require('node:fs').readFileSync(require('node:path').join(__dirname, 'index.html'), 'utf8');
  const lines = html.split('\n');
  lines.forEach((ln, i) => {
    if (!/S\.advance\(save, 'shore'\)/.test(ln)) return;
    const near = lines.slice(Math.max(0, i - 3), i + 1).join('\n');
    assert.ok(/S\.passed\(save, 'cave'\)/.test(near), `首頁第 ${i + 1} 行推進到岸邊前沒有檢查是否已走過：${ln.trim()}`);
  });
});

// ---------- 12/15 series-replay-static-check：寫存檔前的 replay 判斷改看語法結構，不看前後幾行有沒有這個字 ----------
// 上面那支舊測試只看 S.save 前 3 行有沒有 replay 這個字：註解、字串、class 名（冥府頁有 .replay 按鈕）都會讓它誤判通過，
// 判斷寫在 4 行以外的大括號外層又會誤判失敗。這裡只看頁面內嵌的腳本，先拿掉註解、把字串內容換成空白（長度與行號不變），
// 再找出每個 if 的條件與它管的範圍：每個 S.save( 都要落在條件含「!replay」（只能用 && 和其他條件連接）的 if 裡。
// 寫法換成提早 return 或三元運算時這支會失敗，到時把檢查擴充，不要把判斷拿掉。
function scriptOnly(html) {
  // 不是內嵌腳本的部分（HTML、有 src 的 script）換成空白，保留換行，行號和原檔一樣
  let out = '', last = 0, m;
  const re = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/g;
  const pad = (s) => s.replace(/[^\n]/g, ' ');
  while ((m = re.exec(html))) {
    if (/\bsrc\s*=/.test(m[1] || '')) continue;
    const at = m.index + m[0].indexOf('>') + 1;
    out += pad(html.slice(last, at)) + m[2];
    last = at + m[2].length;
  }
  return out + pad(html.slice(last));
}
function blankCode(src) {
  // 註解換成空白；字串、樣板字串、正規表示式保留引號，內容換成空白
  let out = '', i = 0, prev = '';
  const n = src.length, pad = (s) => s.replace(/[^\n]/g, ' ');
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (c === '/' && d === '/') { while (i < n && src[i] !== '\n') { out += ' '; i++; } continue; }
    if (c === '/' && d === '*') { const e = src.indexOf('*/', i + 2), j = e < 0 ? n : e + 2; out += pad(src.slice(i, j)); i = j; continue; }
    if (c === '"' || c === "'" || c === '`' || (c === '/' && (prev === '' || '(,=:[!&|?{};'.includes(prev)))) {
      let j = i + 1;
      while (j < n && src[j] !== c) { if (src[j] === '\\') j++; else if (c !== '`' && src[j] === '\n') break; j++; }
      out += c + pad(src.slice(i + 1, Math.min(j, n))) + (j < n ? src[j] : '');
      i = j + 1; prev = c; continue;
    }
    out += c; if (!/\s/.test(c)) prev = c; i++;
  }
  return out;
}
function closeAt(code, i) {
  const open = code[i], shut = open === '(' ? ')' : '}';
  let depth = 0;
  for (let j = i; j < code.length; j++) { if (code[j] === open) depth++; else if (code[j] === shut && --depth === 0) return j; }
  return -1;
}
function stmtEnd(code, k) {
  // 沒有大括號的 if 只管一個敘述：到深度 0 的分號或換行為止
  let depth = 0;
  for (let j = k; j < code.length; j++) {
    const c = code[j];
    if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) { if (--depth < 0) return j; }
    else if ((c === ';' || c === '\n') && depth === 0) return j;
  }
  return code.length;
}
function topSplit(cond, op) {
  const parts = []; let depth = 0, from = 0;
  for (let j = 0; j < cond.length; j++) {
    const c = cond[j];
    if (c === '(' || c === '[') depth++; else if (c === ')' || c === ']') depth--;
    else if (depth === 0 && cond.startsWith(op, j)) { parts.push(cond.slice(from, j)); from = j + op.length; j++; }
  }
  return parts.concat(cond.slice(from)).map((s) => s.trim());
}
function replayProblems(html, chapter) {
  const raw = scriptOnly(html), code = blankCode(raw);
  const lineOf = (i) => code.slice(0, i).split('\n').length;
  const bad = [];
  const opens = (code.match(/\{/g) || []).length, shuts = (code.match(/\}/g) || []).length;
  if (opens !== shuts) return [`拿掉字串後大括號不成對（${opens}／${shuts}），檢查器看不懂這頁，要修檢查器`];
  // replay 只宣告一次，用 S.passed(save, 章) 算出來，之後不再改
  const decl = [...code.matchAll(/\bconst\s+replay\s*=/g)];
  const assigns = [...code.matchAll(/(?<![.\w$])replay\s*=(?!=)/g)];
  if (decl.length !== 1 || assigns.length !== 1) bad.push(`replay 要用 const 宣告剛好一次、之後不再改（宣告 ${decl.length}、賦值 ${assigns.length}）`);
  else {
    const at = decl[0].index, end = stmtEnd(code, at);
    if (!raw.slice(at, end).includes(`S.passed(save, '${chapter}')`)) bad.push(`第 ${lineOf(at)} 行：replay 要用 S.passed(save, '${chapter}') 判斷`);
  }
  // 每個 if：條件含 !replay（頂層只用 && 連接）時，記下它管的範圍
  const guarded = [];
  for (const m of code.matchAll(/\bif\s*\(/g)) {
    const p = m.index + m[0].length - 1, q = closeAt(code, p);
    if (q < 0) continue;
    const cond = code.slice(p + 1, q);
    if (topSplit(cond, '||').length > 1 || !topSplit(cond, '&&').some((s) => /^!\s*replay$/.test(s))) continue;
    let k = q + 1; while (/\s/.test(code[k])) k++;
    guarded.push([k, code[k] === '{' ? closeAt(code, k) : stmtEnd(code, k)]);
  }
  const saves = [...code.matchAll(/\bS\s*\.\s*save\s*\(/g)];
  if (!saves.length) bad.push('找不到 S.save(，頁面寫存檔的方式改了，檢查器要跟著改');
  for (const s of saves) {
    if (!guarded.some(([a, b]) => s.index >= a && s.index <= b)) bad.push(`第 ${lineOf(s.index)} 行：S.save 不在 if (!replay) 的範圍裡`);
  }
  return bad;
}
const REPLAY_PAGES = [['shore', 'shore'], ['underworld', 'underworld'], ['ogygia', 'ogygia']];
const readPage = (dir) => require('node:fs').readFileSync(require('node:path').join(__dirname, dir, 'index.html'), 'utf8');

test('12/15：岸邊、冥府、卡呂普索三頁每個 S.save 都在 if (!replay) 的範圍裡（看語法結構）', () => {
  for (const [dir, chapter] of REPLAY_PAGES) {
    assert.deepEqual(replayProblems(readPage(dir), chapter), [], `${dir}/index.html`);
  }
});
test('12/15：任一處拿掉 replay 判斷，結構檢查就會抓到', () => {
  let tried = 0;
  for (const [dir, chapter] of REPLAY_PAGES) {
    const html = readPage(dir);
    for (const cut of [/if \(!replay\) /g, / && !replay/g]) {
      for (const m of html.matchAll(cut)) {
        const broken = html.slice(0, m.index) + html.slice(m.index + m[0].length);
        assert.ok(replayProblems(broken, chapter).length > 0, `${dir}：拿掉第 ${html.slice(0, m.index).split('\n').length} 行的「${m[0].trim()}」沒被抓到`);
        tried++;
      }
    }
  }
  assert.ok(tried >= 4, `至少要試 4 處（岸邊 2、冥府 1、卡呂普索 1），實際 ${tried}`);
});
test('12/15：註解、字串、class 名裡的 replay 不算判斷；判斷寫在外層大括號照樣算', () => {
  const page = (body) => `<style>.replay{}</style><script src="x.js"></script><script>\nconst replay = !solo && S.passed(save, 'shore');\n${body}\n</script>`;
  assert.deepEqual(replayProblems(page('if (!solo && !replay) S.save(null, save);'), 'shore'), []);
  assert.deepEqual(replayProblems(page('if (!replay) {\n  a();\n  b();\n  c();\n  d();\n  S.save(null, save);\n}'), 'shore'), [], '判斷在 5 行外的大括號：舊測試會誤判失敗，這支要過');
  assert.ok(replayProblems(page('// 這裡要看 replay\nS.save(null, save);'), 'shore').length > 0, '註解裡的字不算');
  assert.ok(replayProblems(page("$('replay').hidden = true;\nS.save(null, save);"), 'shore').length > 0, '字串裡的字不算');
  assert.ok(replayProblems(page('if (replay || x) S.save(null, save);'), 'shore').length > 0, '條件要是 !replay');
  assert.ok(replayProblems(page('if (!replay) a();\nS.save(null, save);'), 'shore').length > 0, 'if 只管下一個敘述');
  assert.ok(replayProblems(page('if (!replay) S.save(null, save);').replace("'shore'", "'ogygia'"), 'shore').length > 0, 'replay 要對這一章');
  assert.ok(replayProblems(page('replay = false;\nif (!replay) S.save(null, save);'), 'shore').length > 0, 'replay 不能被改掉');
});
