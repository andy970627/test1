/*
 * 大城順暢度自動測試（量測角色）：插在 play.html 的 city-play.js 前面，遊戲程式一行都不改。
 * 網頁由 tools/city-perf.mjs 產生（play.html 加這一支），不另外維護第二份試玩頁。
 *
 * 做的事：真的開一局（規則、衛兵、鼓聲節點、介面都照跑，只是靜音），替玩家沿各區區檔的 botRoute 走過十二區，
 * 再到兩區被追一段（衛兵一直重找路，是規則最重的時候），逐區記每一格花的時間。
 * 走路段規則算距離時把玩家放在 50 公尺高，衛兵照樣巡邏但察覺不到；和 troy-prologue/perf.html 同一個做法。
 * 限制：位置是指定的，不是真人踩出來的；畫面是灰模，沒有正式美術，換上美術後要重量。
 * 結果：window.CITY_PERF，畫面上一張表，可一鍵複製。網址參數（自動測試用）：auto=1 不等人按｜speed=6（每秒幾公尺）｜only=d01,d05｜noaudio=1 不做鼓聲
 */
(function () {
  'use strict';
  const Q = new URLSearchParams(location.search), AUTO = Q.get('auto') === '1', ONLY = Q.get('only') ? Q.get('only').split(',') : null;
  const SPEED = parseFloat(Q.get('speed')) || 6, HUNT_ZONES = ['d05', 'd07'], HUNT_S = 12, WARM_MS = 1500, SAMPLE = 15, HITCH = 50;
  const R = window.CITY_PERF = { v: 1, when: new Date().toISOString(), done: false, env: {}, load: {}, zones: [], hitches: [], hidden: 0, caught: 0, errors: [] };
  addEventListener('error', (e) => R.errors.push(String(e.message)));

  // 靜音、不鎖滑鼠：不靠網址參數，Claude 頁面不一定收得到參數
  const mk = window.RissetAudio.createAudio;
  window.RissetAudio.createAudio = (ctx, o) => mk(ctx, Object.assign({}, o, { master: 0 }));
  HTMLCanvasElement.prototype.requestPointerLock = () => undefined;

  let C = null, st = null, gl = null, wrapped = null;
  const parts = { step: 0, audio: 0, draw: 0 }, px = new Uint8Array(4);
  const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);   // 讀一個像素，逼瀏覽器等顯示卡真的畫完
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((ts) => {
    if (R.done) return;                                                          // 量完就停，不再耗電
    if (cb.name !== 'frame' || !st) return cb(ts);
    before(); const a = performance.now(); cb(ts); after(a);
  });

  const el = (tag, css, html) => { const e = document.createElement(tag); e.style.cssText = css; e.innerHTML = html || ''; return e; };
  const panel = el('div', 'position:fixed;inset:0;z-index:30;background:#0E1322;overflow:auto;padding:32px 24px;box-sizing:border-box;font-size:17px;line-height:1.65');
  const badge = el('div', 'position:fixed;z-index:29;left:50%;top:12px;transform:translateX(-50%);background:rgba(8,11,20,.85);padding:6px 16px;font-size:16px;font-variant-numeric:tabular-nums;white-space:nowrap');
  const wrap = (html) => { panel.innerHTML = '<div style="max-width:980px;margin:0 auto">' + html + '</div>'; };
  function boot() {
    C = window.CityPlay; if (!C) return setTimeout(boot, 50);
    gl = C.renderer.getContext(); R.load.ready = Math.round(performance.now());
    let gpu = ''; try { const x = gl.getExtension('WEBGL_debug_renderer_info'); gpu = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); } catch (e) { /* 讀不到就空著 */ }
    R.env = { gpu, soft: /swiftshader|llvmpipe|software/i.test(gpu), ua: navigator.userAgent, dpr: devicePixelRatio, ratio: C.renderer.getPixelRatio(), css: [innerWidth, innerHeight], cores: navigator.hardwareConcurrency };
    const segs = plan(), min = Math.ceil(segs.reduce((a, s) => a + s.secs, 0) / 60);
    wrap(`<h1 style="font-size:28px;line-height:1.35;margin:0 0 12px">大城跑起來順不順</h1>
      <p>按開始後不用操作。畫面會自己走過十二區，再被衛兵追兩段，大約 ${min} 分鐘，最後出現一張表。</p>
      <p>先把這個視窗放到最大，跑的時候不要切到別的分頁或 App。沒有聲音。</p>
      <button class="main" id="cpGo">開始</button>`);
    document.body.append(panel); document.getElementById('cpGo').onclick = () => start(segs);
    if (AUTO) start(segs);
  }
  function plan() {
    const Z = C.level.zones, main = window.TroyCityMaster.mainRoute.map((p) => p.d).filter((d, i, a) => a.indexOf(d) === i);
    const zs = main.concat(Z.map((z) => z.district).filter((d) => d && !main.includes(d))).filter((d) => !ONLY || ONLY.includes(d)).map((d) => Z[C.city.zoneOf[d]]);
    const len = (p) => p.reduce((a, q, i) => a + (i ? Math.hypot(q.x - p[i - 1].x, q.z - p[i - 1].z) : 0), 0);
    return zs.map((z) => ({ kind: 'walk', z, name: z.name, id: z.district, pts: z.botRoute, secs: len(z.botRoute) / SPEED }))
      .concat(zs.filter((z) => HUNT_ZONES.includes(z.district)).map((z) => ({ kind: 'hunt', z, name: '被追：' + z.name, id: z.district + '-hunt', pts: z.botRoute, secs: HUNT_S })));
  }
  const newRec = () => ({ dt: [], cpu: [], step: [], audio: [], draw: [], work: [], calls: [], tris: [], awake: 0 });
  function start(segs) {
    if (st) return;
    panel.remove(); document.body.append(badge);
    const a = performance.now(); C.start(segs[0].z.id); R.load.start = Math.round(performance.now() - a);
    for (const s of segs) s.rec = newRec();
    st = { segs, i: -1, n: 0, last: null, warmAt: performance.now() + WARM_MS, t0: performance.now(), foot: 0, footAt: 0 };
    const draw = C.renderer.render;
    C.renderer.render = function () { const b = performance.now(); draw.apply(this, arguments); parts.draw += performance.now() - b; if (st && st.force) sync(); };
    next();
  }
  function next() {
    st.i++; const s = st.segs[st.i]; if (!s) return finish();
    st.k = 1; st.dir = 1; st.t = 0; st.huntT = 0; st.warmAt = Math.max(st.warmAt, performance.now() + 300);   // 換段時人是瞬間移動的，頭 0.3 秒不算
    st.x = s.pts[0].x; st.z = s.pts[0].z; C.V.snap = true;
  }
  function hook(g) {
    if (wrapped === g) return; wrapped = g; g.T.CATCH_R = 0;                      // 抓不到你；只改這一局的常數副本
    const step0 = g.step, contact = g.T.CONTACT_MODE;
    g.step = function (t, inp) {
      const s = st.segs[st.i], P = g.player, a = performance.now(); if (!s) return;
      P.x = st.x; P.z = st.z; P.y = s.kind === 'walk' ? 50 : 0;
      g.T.CONTACT_MODE = null; try { return step0.call(g, t, Object.assign(inp, { mx: 0, mz: 0 })); }
      finally { g.T.CONTACT_MODE = contact; P.y = 0; P.x = st.x; P.z = st.z; parts.step += performance.now() - a; }
    };
    const A = C.audio; if (A && !A.__perf) { A.__perf = 1; if (Q.get('noaudio') === '1') A.update = A.cue = () => {};   // 對照用：不做鼓聲，看停頓是不是聲音造成的
      for (const k of ['update', 'cue']) { const f = A[k]; A[k] = function () { const a = performance.now(); const r = f.apply(A, arguments); parts.audio += performance.now() - a; return r; }; } }
  }
  function before() {
    const now = performance.now(); st.dt = st.last == null ? 0 : now - st.last; st.last = now; parts.step = parts.audio = parts.draw = 0; st.n++;
    if (C.paused && C.game) {                                                     // 切走分頁會自動暫停；被抓則重來
      if (document.hidden) return;
      if (C.game.phase === 'fail') { R.caught++; C.retry(); } else { R.hidden++; document.getElementById('bResume').click(); }
      st.warmAt = now + WARM_MS;
    }
    if (C.game) hook(C.game);
    st.wasForced = st.force; st.force = st.n % SAMPLE === 0;
    move(Math.min(0.1, st.dt / 1000)); if (st.force && !R.done) sync();
  }
  function move(dt) {
    const s = st.segs[st.i], g = C.game; if (!s || !g) return; st.t += dt;
    if (s.kind === 'hunt' && !g.hunted && !st.huntT) {                            // 站到這一區醒著的衛兵面前，等他追
      const q = g.guards.filter((o) => o.zone === s.z.id && o.state !== 'down').sort((a, b) => (b.active === true) - (a.active === true))[0];
      if (!q || st.t > 15) { s.noHunt = true; return next(); }
      const f = window.RissetRules.forward(q.yaw || 0); st.x = q.x + f.x * 2; st.z = q.z + f.z * 2; C.V.yaw = Math.atan2(f.x, f.z); return;
    }
    if (s.kind === 'hunt') { if (g.hunted) s.huntedS = (s.huntedS || 0) + dt; if ((st.huntT += dt) > HUNT_S) return next(); }
    let left = SPEED * dt;
    while (left > 0) {
      const p = s.pts[st.k]; if (!p) { if (s.kind === 'walk') return next(); st.dir = -st.dir; st.k += 2 * st.dir; if (!s.pts[st.k]) return; continue; }
      const dx = p.x - st.x, dz = p.z - st.z, L = Math.hypot(dx, dz);
      if (L <= left) { st.x = p.x; st.z = p.z; st.k += st.dir; left -= L; } else { st.x += dx / L * left; st.z += dz / L * left; left = 0; st.face = Math.atan2(-dx, -dz); }
    }
    // 鏡頭朝行進方向，左右各慢慢擺 35 度，兩邊都看得到
    const want = (st.face == null ? C.V.yaw : st.face) + Math.sin(st.t * 0.9) * 0.6, d = want - C.V.yaw;
    C.V.yaw += Math.atan2(Math.sin(d), Math.cos(d)) * Math.min(1, dt * 4);
    // 每半秒踩一步，讓腳步聲的節點和提示字也照真的玩那樣跑
    if ((st.footAt += dt) > 0.5) { st.footAt = 0; const code = (st.foot ^= 1) ? 'KeyD' : 'KeyF'; for (const type of ['keydown', 'keyup']) dispatchEvent(new KeyboardEvent(type, { code })); }
  }
  function after(a) {
    const now = performance.now(), cpu = now - a, s = st.segs[st.i], g = C.game; if (!s || !g || C.paused) return;
    const I = C.renderer.info, r = s.rec, mem = { prog: I.programs.length, geo: I.memory.geometries };
    if (now > st.warmAt) {
      if (st.force) r.work.push(cpu); else { r.cpu.push(cpu); r.step.push(parts.step); r.audio.push(parts.audio); r.draw.push(parts.draw); }
      if (!st.wasForced && st.dt > 0) {
        r.dt.push(st.dt);
        if (st.dt > HITCH && R.hitches.length < 40) R.hitches.push({ at: +((now - st.t0) / 1000).toFixed(1), seg: s.name, ms: Math.round(st.dt), x: Math.round(st.x), z: Math.round(st.z), prev: st.prev });
      }
      r.calls.push(I.render.calls); r.tris.push(I.render.triangles);
      r.awake = Math.max(r.awake, g.guards.filter((q) => q.active !== false && q.state !== 'down').length);
      if (g.zone !== s.z.id) s.offZone = (s.offZone || 0) + 1;
    }
    st.prev = { cpu: +cpu.toFixed(1), step: +parts.step.toFixed(1), audio: +parts.audio.toFixed(1), draw: +parts.draw.toFixed(1), newProg: mem.prog - (st.mem ? st.mem.prog : mem.prog), newGeo: mem.geo - (st.mem ? st.mem.geo : mem.geo) }; st.mem = mem;
    if (st.n % 15 === 0) { const d = r.dt.slice(-30); badge.textContent = `${d.length ? Math.round(1000 * d.length / d.reduce((x, y) => x + y, 0)) : 0} 格／秒　${s.name}　${st.i + 1}／${st.segs.length}`; }
  }
  const pct = (a, p) => { if (!a.length) return null; const b = a.slice().sort((x, y) => x - y); return +b[Math.min(b.length - 1, Math.floor(b.length * p))].toFixed(2); };
  function finish() {
    R.done = true; const m = performance.memory; R.heapMB = m ? Math.round(m.usedJSHeapSize / 1048576) : null; R.sec = Math.round((performance.now() - st.t0) / 1000);
    R.zones = st.segs.map((s) => { const r = s.rec, sum = r.dt.reduce((x, y) => x + y, 0); return { id: s.id, name: s.name, frames: r.dt.length, fps: sum ? Math.round(1000 * r.dt.length / sum) : null, dt99: pct(r.dt, 0.99), max: pct(r.dt, 1), slow: r.dt.filter((d) => d > 25).length, hitch: r.dt.filter((d) => d > HITCH).length,
      work: pct(r.work, 0.5), work95: pct(r.work, 0.95), cpu: pct(r.cpu, 0.5), step: pct(r.step, 0.5), step99: pct(r.step, 0.99), stepMax: pct(r.step, 1), audio: pct(r.audio, 0.5), draw: pct(r.draw, 0.5), calls: pct(r.calls, 0.5), callsMax: pct(r.calls, 1), tris: pct(r.tris, 1), awake: r.awake, offZone: s.offZone || 0, huntedS: s.huntedS && +s.huntedS.toFixed(1), noHunt: s.noHunt }; });
    try { C.audio.stop(); } catch (e) { /* 已經停了 */ }
    badge.remove();
    const total = R.zones.reduce((a, z) => a + z.frames, 0), slow = R.zones.reduce((a, z) => a + z.slow, 0), hit = R.zones.reduce((a, z) => a + z.hitch, 0), worst = R.zones.slice().sort((a, b) => b.work - a.work)[0];
    const text = '大城順暢度 ' + JSON.stringify(R), td = 'padding:5px 12px 5px 0;text-align:right;white-space:nowrap;border-bottom:1px solid rgba(242,236,221,.15)';
    wrap(`<h1 style="font-size:28px;line-height:1.35;margin:0 0 12px">量完了，請按「複製結果」貼回聊天</h1>
      <p>${total} 格裡有 ${slow} 格偏慢（超過 25 毫秒），明顯卡住 ${hit} 次（超過 50 毫秒）。最重的是「${worst.name}」，畫一格要 ${worst.work} 毫秒；每秒 60 格的上限是 16.7。</p>
      <button class="main" id="cpCopy">複製結果</button>
      <div style="overflow-x:auto"><table style="border-collapse:collapse;font-size:15px;font-variant-numeric:tabular-nums"><tr>${['區', '每秒格數', '最久一格', '卡住次數', '畫一格', '規則最久', '繪製次數'].map((h, i) => `<th style="${td};font-weight:500;opacity:.75${i ? '' : ';text-align:left'}">${h}</th>`).join('')}</tr>
      ${R.zones.map((z) => `<tr>${[z.name, z.fps, z.max, z.hitch, z.work, z.stepMax, z.callsMax].map((v, i) => `<td style="${td}${i ? '' : ';text-align:left'}">${v == null ? '沒量到' : v}</td>`).join('')}</tr>`).join('')}</table></div>
      <p class="small">時間單位都是毫秒。畫面是灰色方塊，換上正式美術後會變重，要再量一次。</p>
      <textarea id="cpText" readonly style="width:100%;height:90px;background:#161B29;color:#F2ECDD;font-size:13px"></textarea>`);
    document.body.append(panel); const ta = document.getElementById('cpText'); ta.value = text;
    document.getElementById('cpCopy').onclick = (e) => { ta.select(); (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => { e.target.textContent = '已複製'; }, () => { e.target.textContent = document.execCommand('copy') ? '已複製' : '請手動複製下面的文字'; }); };
  }
  boot();
})();
