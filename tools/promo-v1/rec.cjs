const R = require('./rig.cjs'), { begin } = require('./scout.cjs'), fs = require('fs'), { execFileSync } = require('child_process');
const LEN = { s12: 3, s13: 3.3, s15: 2.6 };
(async () => { for (const n of process.argv.slice(2)) { const t0 = Date.now(), { b, p, s } = await begin(n, {}); const dir = 'fr/' + n; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const N = Math.round((LEN[n] || s.len) * 30); let i = 0; for (; i < N; i++) { await R.frame(p); const st = await p.evaluate(() => { const g = TroyDebug.game; return [g.phase, g.hunted ? 1 : 0, +g.cycle.p.toFixed(3), g.guards.filter(q => q.state !== 'patrol').map(q => q.id + q.state).join()]; }); if (st[0] !== 'play' && !s.cine) break;
    await p.screenshot({ path: `${dir}/${String(i).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 96 }); fs.appendFileSync(dir + '.log', i + ' ' + st.join(' ') + '\n'); }
  await b.close(); fs.mkdirSync('clip', { recursive: true });
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', '30', '-i', dir + '/%04d.jpg', '-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '14', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-vf', 'scale=in_range=pc:in_color_matrix=bt601:out_range=tv:out_color_matrix=bt709', '-movflags', '+faststart', `clip/${n}.mp4`]);
  console.log(n, i, 'frames', Math.round((Date.now() - t0) / 1000) + 's'); } })();
