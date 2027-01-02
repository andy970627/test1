// 1/2 新聲音（feat-snd.js＋media/snd-0102）新舊對照：無頭瀏覽器離線算圖，不出聲。真的規則、小節制節奏，同一段輸入各算一次舊、新。
//   量：整段響度（LUFS，人耳感覺的平均音量）、最大峰值；單獨的聲音（腳步、衛兵腳步、敲木頭、過關）另外各放 8 次量一次。
//   用法：node tools/listen/snd-0102-compare.mjs <輸出資料夾> [場景,場景]   ；要先 ffmpeg
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http';
import { execFileSync, spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const P = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../prototypes/troy-prologue');
const OUT = path.resolve(process.argv[2] || 'snd-out'), ONLY = (process.argv[3] || '').split(',').filter(Boolean);
fs.mkdirSync(OUT, { recursive: true });
const { ITEMS, load } = createRequire(import.meta.url)(path.join(P, 'feat-snd.js'));

const SCENES = {
  calm: { dur: 30, lab: 'drive', steps: true }, long: { dur: 46, lab: 'drive' }, calmnostep: { dur: 30, lab: 'drive' },
  calmnomusic: { dur: 30, lab: 'drive', off: ['music'] }, huntnomusic: { dur: 26, lab: 'hunt', hunt: true, off: ['music'] },
  alert: { dur: 24, lab: 'drive', alert: true }, hunt: { dur: 26, lab: 'hunt', hunt: true },
  win: { dur: 20, lab: 'drive', winAt: 3 }, winClose: { dur: 26, lab: 'drive', winAt: 3, closeAt: 11 }, winNoCard: { dur: 16, lab: 'drive', winAt: 3, noCard: true },
  // 開場三張字卡（遊戲壓在木板後）：[秒, 做什麼, 名稱, 長度]；proSkip＝第三張放到一半按跳過
  prologue: { dur: 28, final: true, plan: [[0, 'story', 'intro'], [.3, 'cue', 'cart'], [7.3, 'cue', 'cheer'], [14.3, 'cue', 'feast', 8.6], [22.3, 'story', null]] },
  proSkip: { dur: 12, final: true, plan: [[0, 'story', 'intro'], [.3, 'cue', 'cart'], [2, 'cue', 'cheer'], [4, 'cue', 'feast', 8.6], [8, 'stop'], [8, 'story', null]] },
  stepLoud: { dur: 9, solo: 'stepLoud' }, runStep: { dur: 9, solo: 'runStep' }, stepMasked: { dur: 9, solo: 'stepMasked' }, step: { dur: 9, solo: 'step' },
  knock: { dur: 9, solo: 'companionKnock' }, pre: { dur: 9, solo: 'preBlind' }, lyre: { dur: 9, solo: 'lyre' }, guard: { dur: 9, solo: 'guardStep' },
};
const srv = http.createServer((q, r) => { const f = path.join(P, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(P) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(q.url === '/' ? 200 : 404, { 'content-type': 'text/html' }); return r.end(''); } r.writeHead(200); r.end(fs.readFileSync(f)); }).listen(0, '127.0.0.1');
await new Promise(r => srv.once('listening', r));
const b = await chromium.launch({ args: ['--mute-audio'] });

async function render(page, sc, isNew) {
  return page.evaluate(async ({ sc, isNew, ITEMS, loadSrc }) => {
    const SR = 48000, R = window.RissetRules, A = window.RissetAudio, smp = A.samples;
    const load = eval('(' + loadSrc + ')');
    A.CONST.DRUM_BANK = 1; for (const k of Object.keys(smp.on)) smp.on[k] = false;
    if (isNew) {
      const dec = new OfflineAudioContext(2, 1, SR), man = await (await fetch('/media/snd-0102/manifest.json')).json();
      const get = async f => dec.decodeAudioData(await (await fetch('/media/snd-0102/' + f)).arrayBuffer());
      const r = await load(smp, man, new Set(Object.keys(ITEMS).filter(k => k !== 'perc' && !(sc.off || []).includes(k))), get, () => true); if (r.bad.length) throw new Error(r.bad.join());
    }
    const ctx = new OfflineAudioContext(2, SR * sc.dur, SR), t0 = .1;
    const g = R.createLevel({ t0, ...(sc.final ? { lab: null, level: R.resolveLevel(window.TroyLevelFinal) } : { lab: sc.lab || 'drive' }), T: { BAR_MODE: true, BAR_RETURN: true, STEADY_MODE: true } });
    if (g.phase === 'intro' && g.start) g.start();
    const au = A.createAudio(ctx, { T: g.T.CYCLE, t0, blind: R.blindLen ? R.blindLen() : undefined, autoStart: false, log: true }); au.setMaster(.8);
    const errs = []; let was = false, nextStep = 1, won = false, lastSolo = 0;
    const api = au.raw || au;
    const todo = (sc.plan || []).slice();
    function frame(t) {
      while (todo.length && todo[0][0] <= t + 1e-6) { const p = todo.shift(); if (p[1] === 'story') g.story = p[2]; else if (p[1] === 'stop') au.storyCueStop(.3); else au.storyCue(p[2], undefined, p[3] ? { dur: p[3] } : undefined); }
      if (sc.solo) { if (t - lastSolo >= 1 && t < sc.dur - 1) { lastSolo = t; if (sc.solo === 'lyre' || sc.solo === 'guardStep') au._test[sc.solo](t + .02); else if (sc.solo === 'preBlind') au.cue('preBlind'); else au.cue(sc.solo, { k: 1 }); } return; }
      if (sc.winAt && t > sc.winAt && !won) { won = true; g.phase = 'win'; au.cue('win', {}); }
      if (sc.winAt && t > sc.winAt + .03 && !sc.noCard) g.story = sc.closeAt && t > sc.closeAt ? null : 'outro';   // 遊戲裡過關的下一格就開結尾字卡
      if (!won) {
        g.step(t, sc.hunt ? { mx: Math.floor(t / 5) % 2 ? 1 : -1, run: true } : {});
        if (sc.hunt) for (const q of g.guards) { if (q.active === false) continue; const dx = q.x - g.player.x, dz = q.z - g.player.z, d = Math.hypot(dx, dz) || 1; if (d < 4) { q.x = g.player.x + dx / d * 4; q.z = g.player.z + dz / d * 4; } }
        if (sc.alert && g.guards[0]) { const q = g.guards[0]; q.active = true; q.state = 'suspicious'; q.x = g.player.x + 9; q.z = g.player.z; }
        au.setListener({ x: g.player.x, z: g.player.z, yaw: g.player.yaw || 0 });
      }
      au.update(g);
      const bn = !!(g.cycle && g.cycle.blind); if (bn && !was && !won) au.cue('blind'); was = bn;
      for (const e of (g.out ? g.out.splice(0) : [])) if (e && e.type === 'sfx') au.cue(e.a, e);
      if (sc.steps && !won && t > 4) { const B = R.barInfo(t, g); if (B && t - (window.__ls || 0) > .5 && B.frac * 1 < 1 && ((t - B.start) % B.period) < .02) { window.__ls = t; au.cue('stepMasked', { k: 1 }); } }
    }
    window.__ls = 0; let seed = 7; Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const N = Math.floor((sc.dur - .02) * 60);
    (function sched(i) { if (i > N) return; ctx.suspend(i / 60).then(() => { try { frame(ctx.currentTime); } catch (e) { errs.push(String(e.stack || e)); } sched(i + 1); ctx.resume(); }); })(1);
    try { frame(0); } catch (e) { errs.push(String(e.stack || e)); }
    const buf = await ctx.startRendering(), L = buf.getChannelData(0), Q = buf.getChannelData(1), o = new Float32Array(L.length * 2);
    for (let i = 0; i < L.length; i++) { o[2 * i] = L[i]; o[2 * i + 1] = Q[i]; }
    const u = new Uint8Array(o.buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
    const log = au.log || [], beats = log.filter(e => e.type === 'smp').map(e => [e.name, +e.t.toFixed(3)]), mus = log.filter(e => e.type === 'smpMusic'), B = R.barInfo(Math.min(sc.dur - 1, 20), g);
    return { b64: btoa(s), errs: errs.slice(0, 2), n: errs.length, beats, mus, steady: log.filter(e => e.type === 'steady').map(e => +e.t.toFixed(3)), hunted: g.hunted, phase: g.phase, bar: B && [B.start, B.len, B.period] };
  }, { sc, isNew, ITEMS, loadSrc: load.toString() });
}
const lufs = f => { const e = spawnSync('ffmpeg', ['-hide_banner', '-i', f, '-af', 'ebur128=peak=sample', '-f', 'null', '-'], { encoding: 'utf8' }).stderr; const s = e.slice(e.lastIndexOf('Summary')); const M = [...e.matchAll(/ M:\s*(-?[\d.]+)/g)].map(m => +m[1]); return { M: Math.max(-99, ...M), I: +(/I:\s+(-?[\d.]+|-inf)/.exec(s) || [])[1], pk: +(/Peak:\s+(-?[\d.]+|-inf)/.exec(s) || [])[1] }; };
const names = Object.keys(SCENES).filter(n => !ONLY.length || ONLY.includes(n)), q = names.flatMap(n => [[n, false], [n, true]]), res = {};
let src = fs.readFileSync(path.join(P, 'audio.js'), 'utf8');
src = src.replace("      setMaster: function (v)", "      _test: { lyre: function (t) { lyre(cueBus, t, 62 + Math.floor(t) % 7, C.LYRE_VEL); }, guardStep: function (t) { guardStep({ input: cueBus, lx: 0, lz: 0 }, t, false, 1); } },\n      setMaster: function (v)");
// STEM=accel｜steady｜bass｜music｜cue：只留那一路（量哪個聲音蓋住哪個），其他全部不出聲
const STEMS = { accel: 'rhythmDry', steady: 'steadyBus', bass: 'bassGain', music: 'musicGate', cue: 'cueBus' }, STEM = STEMS[process.env.STEM];
if (STEM) src = src.replace('master.connect(failG);', '').replace(STEM + '.connect(master);', STEM + '.connect(master); { var stemG = ctx.createGain(); stemG.gain.value = 0.8; ' + STEM + '.connect(stemG); stemG.connect(failG); }');
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let j; (j = q.shift());) {
    const [n, isNew] = j, page = await b.newPage(); await page.goto('http://127.0.0.1:' + srv.address().port + '/');
    for (const f of ['level-troy.js', 'level-troy-final.js', 'risset.js']) await page.addScriptTag({ content: fs.readFileSync(path.join(P, f), 'utf8') });
    await page.addScriptTag({ content: src });
    const r = await render(page, SCENES[n], isNew); await page.close();
    const raw = path.join(OUT, n + (isNew ? '-新' : '-舊')); fs.writeFileSync(raw + '.f32', Buffer.from(r.b64, 'base64'));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', raw + '.f32', raw + '.wav']); fs.rmSync(raw + '.f32'); delete r.b64;
    (res[n] = res[n] || {})[isNew ? 'new' : 'old'] = { ...lufs(raw + '.wav'), ...r };
  }
}));
for (const n of names) { const { old: o, new: w } = res[n]; console.log(n.padEnd(11), '舊', o.I, o.pk, '新', w.I, w.pk, '差', (w.I - o.I).toFixed(1), '最響0.4秒', o.M, w.M, '狀態', w.phase, w.hunted ? '被追' : '', JSON.stringify(w.bar), '錯誤', o.n, w.n, w.errs[0] || o.errs[0] || ''); }
fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify(res, null, 1));
await b.close(); srv.close();
