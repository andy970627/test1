// 1/2 新聲音（feat-snd.js、audio.js 的 samples、media/snd-0102）：開關、退回舊聲、換音檔不動時間
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const F = require('./feat-snd.js'), man = JSON.parse(fs.readFileSync(path.join(__dirname, F.DIR, 'manifest.json'), 'utf8'));
const src = fs.readFileSync(path.join(__dirname, 'audio.js'), 'utf8'), html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const w = s => [...F.wanted(new URLSearchParams(s))].sort().join();

test('音檔：用到的每一組、每一份都在，音量沒有超過清單的上限', () => {
  for (const names of Object.values(F.ITEMS)) for (const n of names) {
    const G = man.groups[n]; assert.ok(G && G.files.length, n);
    for (const f of G.files) assert.ok(fs.existsSync(path.join(__dirname, F.DIR, f.file)), f.file);
    if (G.gain && G.gain_max) assert.ok(G.gain <= G.gain_max + 1e-9, n);
  }
  for (const m of ['calm', 'alert', 'hunt']) for (const p of ['mel', 'perc']) assert.ok(fs.existsSync(path.join(__dirname, F.DIR, man.music[m][p].file)), m + p);
  assert.equal(man.groups.lyre.midi.length, man.groups.lyre.files.length);
});

test('開關：試玩版預設全開；?snd=old 和交件、班展那幾包全關；三項各自關得掉', () => {
  const all = Object.keys(F.ITEMS).filter(k => k !== 'perc').sort().join();
  assert.equal(w('pack=jan8'), all); assert.equal(w(''), all);
  for (const s of ['snd=old', 'snd=old&pack=jan8', 'snd=0', 'pack=expo', 'pack=final', 'pack=all']) assert.equal(w(s), '', s);
  assert.equal(w('pack=expo&snd=new'), all);
  assert.equal(w('storysnd=0'), all.split(',').filter(x => x !== 'story').join());
  for (const k of ['lead', 'streak', 'music', 'gong']) assert.equal(w('pack=jan8&' + k + '=0'), all.split(',').filter(x => x !== k).join());
  assert.equal(w('foley=0'), all.split(',').filter(x => x !== 'step' && x !== 'guard').join());
  assert.equal(w('snd=drum,pre'), 'drum,pre'); assert.ok(w('perc=1').includes('perc'));
});

test('有一份音檔載不到：用到它的項目留在合成聲，其他照開', async () => {
  const smp = { on: {}, groups: {}, music: {} }, get = async f => { if (f === man.groups.armor.files[0].file) throw new Error('404'); return { f }; };
  const r = await F.load(smp, man, F.wanted(new URLSearchParams('')), get, () => true);
  assert.equal(r.bad.length, 1); assert.match(r.bad[0], /^guard/);
  assert.ok(!smp.on.guard && smp.on.step && smp.on.drum && smp.on.music);
  assert.equal(smp.music.hunt.mel.f, man.music.hunt.mel.file);
  const s2 = { on: {}, groups: {}, music: {} }; await F.load(s2, man, F.wanted(new URLSearchParams('')), get, () => false);
  assert.ok(Object.values(s2.on).every(v => v === false), '載入途中按 G 切到舊版，之後載完的不會自己打開');
});

test('audio.js：沒人載音檔就什麼都沒開；G 排在展場模式前面才收得到', () => {
  const A = require('./audio.js'); assert.deepEqual(A.samples, { on: {}, groups: {}, music: {} });
  for (const k of Object.keys(F.ITEMS)) assert.ok(src.includes('SMP.on.' + k), k);
  assert.ok(html.indexOf('feat-snd.js') > 0 && html.indexOf('feat-snd.js') < html.indexOf('"feat-booth.js"'));
});

test('劇情字卡：字卡停留的長度沒變、第三張的鼓和穩鼓同速、每一張都有音檔', () => {
  const A = require('./audio.js');
  assert.deepEqual(['cart', 'cheer', 'feast'].map(n => A.STORY_CUES[n].dur), [5.5, 5, 7]);
  assert.equal(man.groups['story-feast'].beat_sec, require('./risset.js').T.BAR_BEAT);
  for (const n of ['cart', 'cheer', 'feast', 'outro']) assert.ok(F.ITEMS.story.includes('story-' + n), n);
});
