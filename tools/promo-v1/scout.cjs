const R = require('./rig.cjs'), { H, shots } = require('./shots.cjs'), { execSync } = require('child_process'), fs = require('fs');
async function begin(name, o) { const s = (o.shots || shots)[name], { b, p } = await R.open(s.q, { ...o, cine: !!s.cine, hud: s.cine || s.view ? 'canvas:not(#cv),#stepRing,.hud{visibility:hidden!important}' : '' }); await p.evaluate(h => { window.__rec = false; (0, eval)(h); }, H + (o.prep || "")); await R.install(p, s.setup, s.drive || (() => ({})));
  if (s.view) await p.evaluate(f => { const F = new Function('return ' + f)(), D = TroyDebug; window.__cam = c => { for (const o of c.children) if (o.type === 'Group') o.visible = false; c.up.set(0, 1, 0); F(c, D.game); }; }, s.view.toString());
  if (s.cam) await p.evaluate(c => { const [f, sec, len] = c, F = new Function('return ' + f)(), K = new Function('return ' + sec)(), g = TroyDebug.game; let t0 = null;
    const st = g.step; g.step = (t, i) => { if (t0 == null) t0 = t; const k = Math.min(1, (t - t0) / len); TroyDebug.cam.t0 = performance.now() - 1000 * K(k); window.__k = k; return st(t, i); };
    window.__cam = cam => { cam.up.set(0, 1, 0); F(window.__k || 0, cam, g); }; }, [s.cam.toString(), s.sec.toString(), s.len]);
  if (s.until) { const ok = await p.evaluate(u => { const f = new Function('return ' + u)(); for (let i = 0; i < 60 * 120; i++) { __v.tick(1 / 60, false); if (f(TroyDebug.game)) return true; } return false; }, s.until.toString()); if (!ok) console.log(name, '等不到開拍時機'); } else await R.skip(p, s.pre || 0);
  await p.evaluate(() => { window.__rec = true; }); return { b, p, s }; }
module.exports = { begin };
if (require.main === module) (async () => { for (const n of process.argv.slice(2)) { const { b, p, s } = await begin(n, { w: 960, h: 540 }); const N = 8; fs.mkdirSync('sc', { recursive: true });
  for (let i = 0; i < N; i++) { await R.frame(p); await p.screenshot({ path: `sc/${n}_${String(i).padStart(2, '0')}.jpg`, type: 'jpeg', quality: 80 }); const st = await R.stat(p); const near = st.G.filter(q => Math.abs(q.split(' ')[1] - st.x) < 13); console.log(n, i, st.t, st.x, st.z, st.ph, 'p' + st.p, st.hunted ? 'H' : '', near.map(q => q.replace(/ [\d.]+$/, '')).join('; ')); await R.skip(p, s.len / N - 1 / 30); }
  await b.close(); execSync(`ffmpeg -v error -y -i sc/${n}_%02d.jpg -vf "scale=480:-1,tile=4x2" -frames:v 1 sc/${n}.jpg`); } })();
