// 介紹影片錄影：node rec.cjs [--scout] 鏡頭…（在 repo 外的資料夾執行，輸出 clip/、log/、sc/）
//   正式鏡頭 1920×1080；標了 draft 的只錄 960×540 占位。無聲，不會發出聲音。
//   slow：每 1/60 秒拍一格、照 30 fps 播，就是真的慢一半，不是補格。from：從第幾秒開始拍。
//   log/<鏡頭>.json 是時間紀錄（秒，從這段第一格算）：beats 鼓點、loud 最響一擊、steps 落腳與踩準沒、events 規則事件。拍點線和之後算聲音都用它。
const R = require('../promo-v1/rig.cjs'), { begin } = require('../promo-v1/scout.cjs'), { H, shots } = require('./shots.cjs');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const args = process.argv.slice(2), SCOUT = args.includes('--scout'), names = args.filter(a => a[0] !== '-');
const commit = execFileSync('git', ['-C', __dirname, 'log', '-1', '--format=%h', '--', path.resolve(__dirname, '../../prototypes/troy-prologue')]).toString().trim();
const ffmpeg = a => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);

// 開拍後掛上去：每個規則步記一次
const LOG = () => {
  const g = TroyDebug.game, st = g.step, L = window.__log = { t0: g.time, beats: [], loud: [], steps: [], events: [] };
  const seen = new WeakSet(g.out), state = {}; let blind = g.cycle.blind;
  g.step = (t, inp) => {
    const a = g.time, r = st(t, inp), now = +(g.time - L.t0).toFixed(3);
    for (const b of RissetRules.beatsBetween(a, g.time, g, { minGain: g.T.MASK_GAIN })) { const x = +(b.t - L.t0).toFixed(3); if (!L.beats.length || x - L.beats[L.beats.length - 1] > .03) L.beats.push(x); }
    if (g.cycle.blind && !blind) L.loud.push(now); blind = g.cycle.blind;
    for (const e of g.out) if (!seen.has(e)) { seen.add(e); if (e.type !== 'sfx') continue; if (e.a === 'step_masked' || e.a === 'step_loud') L.steps.push({ t: now, ok: e.a === 'step_masked' }); L.events.push([now, e.a]); }
    for (const q of g.guards) if ((state[q.id] || 'patrol') !== q.state) { state[q.id] = q.state; L.events.push([now, q.id + '→' + q.state]); }
    return r;
  };
};

(async () => { for (const n of names) {
  const s = shots[n], T0 = Date.now(), small = SCOUT || s.draft;
  // 低解析度也用同一個畫角，構圖和正式的一樣
  const { b, p } = await begin(n, { shots, prep: H, w: small ? 960 : 1920, h: small ? 540 : 1080 });
  if (s.from) await R.skip(p, s.from);
  await p.evaluate(LOG);
  const N = Math.round(s.len * (s.slow ? 60 : 30)), dir = `fr/${n}`; fs.rmSync(dir, { recursive: true, force: true }); for (const d of [dir, 'clip', 'log', 'sc']) fs.mkdirSync(d, { recursive: true });
  let k = 0;
  for (let i = 0; i < N; i++) {
    if (SCOUT && i % Math.ceil(N / 12)) { await p.evaluate(() => { __v.tick(1 / 60, false); __v.tick(1 / 60, false); }); continue; }
    if (s.slow) await p.evaluate(() => __v.tick(1 / 60, true)); else await R.frame(p); if (!s.cine && await p.evaluate(() => TroyDebug.game.phase === 'fail')) break;
    await p.screenshot({ path: `${dir}/${String(k++).padStart(4, '0')}.jpg`, type: 'jpeg', quality: SCOUT ? 80 : 96 });
  }
  const log = await p.evaluate(() => window.__log); await b.close();
  if (SCOUT) ffmpeg(['-i', `${dir}/%04d.jpg`, '-vf', 'scale=480:-1,tile=4x3', '-frames:v', '1', `sc/${n}.jpg`]);
  else {
    fs.writeFileSync(`log/${n}.json`, JSON.stringify({ shot: n, commit, query: s.q, fps: 30, slow: s.slow ? 2 : 1, frames: k, draft: s.draft || null, ...log }));
    ffmpeg(['-framerate', '30', '-i', `${dir}/%04d.jpg`, '-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '14', '-vf', 'scale=in_range=pc:in_color_matrix=bt601:out_range=tv:out_color_matrix=bt709,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', `clip/${n}.mp4`]);
  }
  console.log(n, k, '格', Math.round((Date.now() - T0) / 1000) + 's', log.steps.map(x => x.t + (x.ok ? '準' : '歪')).join(' '), '|', log.events.filter(e => /→|latch|gate|dash|caught/.test(e[1])).map(e => e.join(' ')).join('; '));
} })();
