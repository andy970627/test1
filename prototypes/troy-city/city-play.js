/*
 * 大城試玩頁（play.html）的主程式：把載入檔（city-loader.js）合出來的關卡接上現有的規則、鼓聲與按鍵，畫面用灰模方塊。
 * 規則角色維護。只讀 ../troy-prologue 的規則與聲音，不改任何玩法數值；七區正式版、灰模頁都不受影響。
 *
 * 規則只看平面，這裡的高度一律由灰模的 heightAt 補上。
 * 網址參數：?awake=0～9 每區同時醒著的衛兵上限（預設 3，0＝全醒）；待命的衛兵預設照樣巡邏（坡道 d04 除外），只是不看不聽；?idle=stand 全部定在原地，?idle=walk 坡道也巡邏；
 *           ?mute=1 不出聲；?nolock=1 不鎖滑鼠；?info=1 一開始就顯示衛兵資料。
 */
(function () {
  'use strict';
  const Q = new URLSearchParams(location.search), $ = (id) => document.getElementById(id);
  const R = window.RissetRules, M = window.TroyCityMaster, GB = window.TroyCityGreybox, FILES = window.TroyDistricts;
  // 整關不帶網址參數時的規則開關，和 tools/telemetry/feet-player.js 的 PAGE_T 相同（city-play.test.js 會逐項對）
  const PAGE_T = { COVER_MODE: true, GATE_MODE: 'hits', TERRAIN_MODE: 'open', STEP_MODE: 'manual', MANUAL_TRIGGER: 'light', HUNT_MODE: 'mgs', HOP_MODE: true, HOP_HUNT_ONLY: true,
    HUNT_NO_RUN: true, MANUAL_MASH: true, HUNT_HOLD_WALK: true, CONTACT_MODE: 'mix', FEET_MODE: true, HORSE_MODE: true };
  const CYCLE = 10, EYE = 1.62, VIEW_TAU = 0.07, CHORD_MS = 70, GOAL_R = 1.8, LIGHTS = 12, GUARD_LIGHTS = 4;
  const awakeQ = Q.has('awake') ? Math.max(0, Q.get('awake') | 0) : undefined;

  const city = window.TroyCityLoader.build(M, GB, FILES, { maxAwake: awakeQ, idleWalk: Q.get('idle') === 'stand' ? null : Q.get('idle') === 'walk' ? true : Object.keys(FILES).filter((d) => d !== 'd04') });   // 坡道 d04 不開：全開時坡道被抓從 19 次變 77 次（100 局）
  const world = GB.build(M, { size: 'l', fill: M.scale.fillerDensity, districts: FILES });
  // 追人的衛兵也會繞路：大城牆多，不開會頂著牆不動。三區的過關率（PR 186、187、189、190）都是開著量的；七區正式版的預設不變
  const CITY_T = Object.assign({ HUNT_NAV: true }, city.T);
  const level = R.resolveLevel(city.level), Z = level.zones, H = (x, z) => world.heightAt(x, z);
  // 主線照總圖的先後走（區號不是先後）；岔出去的區（d08）另外畫一條。終點：城門蓋好了就要推開城門，不然走到最後一區的路線尾就算到
  const mainIds = M.mainRoute.map((p) => p.d).filter((d, i, a) => a.indexOf(d) === i && FILES[d]);
  const mainZ = mainIds.map((d) => Z[city.zoneOf[d]]), sideZ = Z.filter((z) => z.district && !mainIds.includes(z.district)), GATE = !!level.gate;
  const lastRoute = mainZ[mainZ.length - 1].botRoute, GOAL = GATE ? level.gate.latch : lastRoute[lastRoute.length - 1];

  // ── 場景 ──
  const canvas = $('view'), renderer = new THREE.WebGLRenderer({ canvas, antialias: true }), scene = new THREE.Scene();
  renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
  scene.background = new THREE.Color(0x0E1322); scene.fog = new THREE.FogExp2(0x0E1322, M.scale.fogDensity);
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.08, M.scale.drawDistance); camera.rotation.order = 'YXZ';
  scene.add(new THREE.AmbientLight(0xC8D2F0, 0.66));
  const moon = new THREE.DirectionalLight(0xDCE4FF, 0.5); moon.position.set(-0.45, 1, 0.6); scene.add(moon);

  const geoOf = (blocks, palette) => {
    const m = GB.mergeBlocks(blocks, palette), g = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'color']) g.setAttribute(k, new THREE.BufferAttribute(m[k], 3));
    return g;
  };
  const solid = new THREE.MeshLambertMaterial({ vertexColors: true }), groups = {};
  world.blocks.forEach((b) => { (groups[b.g] = groups[b.g] || []).push(b); });
  for (const k of Object.keys(groups)) scene.add(new THREE.Mesh(geoOf(groups[k], world.palette), solid));
  // 鄰區還沒蓋的門：規則封住了，畫面也要看得到門板，不然像撞到隱形牆
  const shut = level.walls.filter((w) => w.name === '未蓋好的門');
  scene.add(new THREE.Mesh(geoOf(shut.map((w) => ({ x0: w.x0, x1: w.x1, z0: w.z0, z1: w.z1, y: H((w.x0 + w.x1) / 2, (w.z0 + w.z1) / 2) - 0.2, h: 3.4, c: 'door' })), { door: '#4A3324' }), solid));

  // 台座與階梯側面走不過去的地方：載入檔加的擋牆，畫成一道矮欄（一公尺一段，貼著斜面走）
  const rail = level.walls.filter((w) => w.name === '崖邊').flatMap((w) => {
    const ax = w.x1 - w.x0 > w.z1 - w.z0 ? 'x' : 'z', o = ax === 'x' ? 'z' : 'x', out = [];
    for (let k = w[ax + '0']; k < w[ax + '1'] - 1e-6; k += 1) {
      const e = Math.min(k + 1, w[ax + '1']), at = (d) => (ax === 'x' ? H((k + e) / 2, d) : H(d, (k + e) / 2)), a = at(w[o + '0']), b = at(w[o + '1']);
      out.push({ [ax + '0']: k, [ax + '1']: e, [o + '0']: w[o + '0'], [o + '1']: w[o + '1'], y: Math.min(a, b), h: Math.abs(a - b) + 0.7, c: 'rail' });
    }
    return out;
  });
  if (rail.length) scene.add(new THREE.Mesh(geoOf(rail, { rail: '#646C80' }), solid));

  const flame = new THREE.MeshBasicMaterial({ color: 0xE0865A }), bright = new THREE.MeshBasicMaterial({ color: 0xFFC79A, fog: false });
  const cubes = (k, dy) => geoOf(world.fires.map((f) => { const s = f.s * k / 2; return { x0: f.x - s, x1: f.x + s, z0: f.z - s, z1: f.z + s, y: f.y - s + dy * f.s, h: 2 * s, c: 'f', float: true }; }), { f: '#ffffff' });
  scene.add(new THREE.Mesh(cubes(1, 0), flame), new THREE.Mesh(cubes(0.5, 0.7), bright));
  const lights = Array.from({ length: LIGHTS }, () => { const l = new THREE.PointLight(0xE0865A, 0, 20, 2); scene.add(l); return l; });

  // 影子（能躲的地方）：暗色塊加亮框，沿地面鋪；一格一公尺才貼得住斜坡
  (function () {
    const pos = [], edge = [], at = (x, z, d) => [x, H(x, z) + d, z];
    for (const s of level.shadows) {
      const nx = Math.max(1, Math.ceil(s.x1 - s.x0)), nz = Math.max(1, Math.ceil(s.z1 - s.z0)), X = (i) => s.x0 + (s.x1 - s.x0) * i / nx, Y = (j) => s.z0 + (s.z1 - s.z0) * j / nz;
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const a = at(X(i), Y(j), 0.06), b = at(X(i + 1), Y(j), 0.06), c = at(X(i + 1), Y(j + 1), 0.06), d = at(X(i), Y(j + 1), 0.06);
        pos.push(...a, ...c, ...b, ...a, ...d, ...c);
      }
      for (let i = 0; i < nx; i++) for (const z of [s.z0, s.z1]) edge.push(...at(X(i), z, 0.09), ...at(X(i + 1), z, 0.09));
      for (let j = 0; j < nz; j++) for (const x of [s.x0, s.x1]) edge.push(...at(x, Y(j), 0.09), ...at(x, Y(j + 1), 0.09));
    }
    const buf = (a) => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(a, 3));
    scene.add(new THREE.Mesh(buf(pos), new THREE.MeshBasicMaterial({ color: 0x05070D, transparent: true, opacity: 0.82, side: THREE.DoubleSide })));
    scene.add(new THREE.LineSegments(buf(edge), new THREE.LineBasicMaterial({ color: 0x8A8FA3 })));
  })();

  // 地上的路線：各區區檔的 botRoute 接起來
  const lines = [mainZ.flatMap((z) => z.botRoute)].concat(sideZ.map((z) => z.botRoute));
  const routeLine = new THREE.Group(); scene.add(routeLine);
  for (const pts of lines) {
    const v = [];
    pts.forEach((p, i) => { const a = pts[i - 1] || p, n = Math.max(1, Math.ceil(Math.hypot(p.x - a.x, p.z - a.z))); for (let k = i ? 1 : 0; k <= n; k++) { const x = a.x + (p.x - a.x) * k / n, z = a.z + (p.z - a.z) * k / n; v.push(new THREE.Vector3(x, H(x, z) + 0.12, z)); } });
    routeLine.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(v), new THREE.LineBasicMaterial({ color: 0xB9B29C, transparent: true, opacity: 0.6 })));
  }
  const goalMark = new THREE.Mesh(new THREE.BoxGeometry(0.5, 6, 0.5), new THREE.MeshBasicMaterial({ color: 0x6FB3A6, transparent: true, opacity: 0.55, fog: false }));
  goalMark.position.set(GOAL.x, H(GOAL.x, GOAL.z) + 3, GOAL.z); scene.add(goalMark);

  // ── 衛兵（方塊人）：臉朝向、火把、頭上的燈號，地上一圈＝他現在察覺得到多遠 ──
  const RING_N = 40, figures = new Map(), box = new THREE.BoxGeometry(1, 1, 1);
  const lam = (c) => new THREE.MeshLambertMaterial({ color: c });
  function figure() {
    const g = new THREE.Group(), up = new THREE.Group(); g.add(up);
    const put = (w, h, d, x, y, z, m) => { const o = new THREE.Mesh(box, m); o.scale.set(w, h, d); o.position.set(x, y, z); up.add(o); return o; };
    const legs = [-1, 1].map((s) => put(0.18, 0.8, 0.18, s * 0.14, 0.4, 0, lam(0x3A2A20)));
    put(0.56, 0.8, 0.34, 0, 1.2, 0, lam(0x8A3A2C)); put(0.34, 0.34, 0.34, 0, 1.8, 0, lam(0x9A7A3A)); put(0.2, 0.14, 0.08, 0, 1.77, 0.18, lam(0xD9B48F)); put(0.08, 0.2, 0.44, 0, 2.05, -0.02, lam(0xA03A2A));
    put(0.05, 2.4, 0.05, -0.42, 1.2, 0.1, lam(0x5A4A30)); put(0.07, 0.7, 0.07, 0.42, 1.35, 0.25, lam(0x3A2A1A));
    const torch = put(0.2, 0.3, 0.2, 0.42, 1.8, 0.25, new THREE.MeshBasicMaterial({ color: 0xFFBA44, fog: false }));
    const lamp = put(0.2, 0.2, 0.2, 0, 2.5, 0, new THREE.MeshBasicMaterial({ color: 0xE9C46A, fog: false })); lamp.visible = false;
    const ring = new THREE.LineLoop(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(RING_N * 3), 3)), new THREE.LineBasicMaterial({ color: 0xE9C46A, transparent: true, opacity: 0.7 }));
    ring.frustumCulled = false; scene.add(g, ring);
    return { g, up, legs, torch, lamp, ring, walk: 0, fall: 0, x: null, z: null };
  }
  const LAMP = { suspicious: 0xE9C46A, alerted: 0xE9C46A, checking: 0xF08A3C, hunted: 0xFF4A2E };

  // ── 狀態 ──
  let actx = null, audio = null, game = null, paused = true, info = Q.get('info') === '1', showRoute = true, tally = null, lastFrame = 0, prevT = null, pulse = 0, msgUntil = 0, stepUntil = 0, lampUntil = 0;
  const V = { yaw: 0, pitch: -0.08, x: 0, y: 0, z: 0, snap: true }, keys = {};
  let pend = {}, mouseBreath = false, feetLast = null;
  const heard = () => (actx ? actx.currentTime - (actx.outputLatency || actx.baseLatency || 0) : undefined);   // 玩家聽到的時間，判定都用它

  function start(zone) {
    if (audio) { try { audio.stop(); } catch (e) { /* 已經停了 */ } }
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
    actx.resume();
    const t0 = actx.currentTime + 0.1;
    audio = window.RissetAudio.createAudio(actx, { T: CYCLE, t0, blind: R.blindLen(), master: Q.get('mute') === '1' ? 0 : undefined });
    game = R.createLevel({ t0, level, nav: city.nav, startZone: zone, visualAid: 'on', T: Object.assign({ CYCLE }, PAGE_T, CITY_T) });
    if (game.phase === 'intro' && game.start) game.start();
    for (const z of Z) if (z.district && game.nav && game.nav.warm) game.nav.warm(z.id);   // 路口圖先建好，免得走到一半頓一下
    tally = { from: zone, t0: null, caught: {}, enter: {} };
    prevT = null; look(); say(''); $('done').hidden = $('fail').hidden = true; resume();
  }
  function look() { V.yaw = game.player.yaw || 0; V.pitch = -0.08; V.snap = true; }
  const only = (id) => { for (const s of ['start', 'pause', 'fail', 'done']) $(s).hidden = s !== id; $('hud').hidden = id === 'start'; };
  function lock() { if (Q.get('nolock') === '1') return; try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* 嵌在別頁時鎖不了，改用自由看 */ } }
  function resume() { paused = false; only(null); actx.resume(); lock(); }
  function halt(id) { paused = true; for (const k in keys) keys[k] = false; mouseBreath = false; only(id); if (actx) actx.suspend(); if (document.pointerLockElement) document.exitPointerLock(); }
  function retry() { game.retry(); audio.resetHunt(); look(); resume(); }
  function say(t, ms) { $('msg').hidden = !t; $('msg').textContent = t || ''; msgUntil = performance.now() + (ms || 6000); }
  const playing = () => !!game && !paused && (game.phase === 'play' || game.phase === 'intro');

  // ── 按鍵：和正式版的預設（左手雙腳）相同 ──
  const FEET = { KeyD: 'L', KeyF: 'R' };
  function foot(code) {
    const now = performance.now(), at = heard();
    if (feetLast && feetLast.code !== code && now - feetLast.at < CHORD_MS) { pend.dash = true; pend.actAt = feetLast.heard; feetLast = null; return; }
    if (!pend.foot) { pend.foot = FEET[code]; pend.footAt = at; }
    feetLast = { code, at: now, heard: at };
  }
  addEventListener('keydown', (e) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'AltLeft', 'AltRight'].includes(e.code) && game && !paused) e.preventDefault();
    const was = keys[e.code]; keys[e.code] = true;
    if (e.repeat || was || !game) return;
    if (e.code === 'KeyR' && !$('fail').hidden) return retry();
    if (e.code === 'KeyP' || e.code === 'Escape') { if (playing()) halt('pause'); else if (e.code === 'KeyP' && !$('pause').hidden) resume(); return; }
    if (e.code === 'KeyM') $('mapbox').hidden = !$('mapbox').hidden;
    if (e.code === 'KeyV') routeLine.visible = showRoute = !showRoute;
    if (e.code === 'KeyG') info = !info;
    if (!playing()) return;
    if (FEET[e.code]) foot(e.code);
    if (e.code === 'KeyE') { pend.takedown = true; pend.actAt = heard(); }
    if (e.code === 'KeyQ') { pend.calm = true; pend.actAt = pend.calmAt = heard(); }
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') { pend.dash = true; pend.actAt = heard(); }
    if (e.code === 'Space') { pend.beatTap = true; pend.beatTapAt = heard(); }
    if (e.code === 'KeyW' || e.code === 'KeyS' || e.code.startsWith('Arrow')) pend.moveAt = heard();
  });
  addEventListener('keyup', (e) => { if (e.code.startsWith('Alt')) e.preventDefault(); if (keys[e.code] && e.code === 'Space') pend.beatUp = true; keys[e.code] = false; });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouseBreath = false; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('mousedown', (e) => { if (!playing()) return; if (e.button === 2) mouseBreath = true; else if (!document.pointerLockElement) lock(); });
  addEventListener('mouseup', (e) => { if (e.button === 2) mouseBreath = false; });
  let edge = 0;   // 鎖不了滑鼠時（嵌在別的頁面裡）：游標移動就轉頭，貼到左右邊緣持續轉
  document.addEventListener('mouseleave', (e) => { if (!document.pointerLockElement) edge = e.clientX <= 1 ? -1 : e.clientX >= innerWidth - 1 ? 1 : 0; });
  let skip = 0;   // 剛鎖住滑鼠時頭兩個事件常是跳值，丟掉
  document.addEventListener('pointerlockchange', () => { skip = 2; edge = 0; if (!document.pointerLockElement && playing() && Q.get('nolock') !== '1') halt('pause'); });
  addEventListener('mousemove', (e) => {
    if (!playing()) return;
    if (!document.pointerLockElement) { const w = innerWidth, m = w * 0.1; edge = e.clientX < m ? -(1 - e.clientX / m) : e.clientX > w - m ? (e.clientX - (w - m)) / m : 0; }
    if (skip > 0) { skip--; return; }
    if (Math.max(Math.abs(e.movementX), Math.abs(e.movementY)) > 400) return;
    V.yaw -= e.movementX * 0.0024; V.pitch = Math.max(-1.45, Math.min(1.2, V.pitch - e.movementY * 0.0024));
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && playing()) halt('pause'); });

  function readInput() {
    const k = (c) => !!keys[c], f = (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0), s = (k('ArrowRight') ? 1 : 0) - (k('ArrowLeft') ? 1 : 0);
    const sy = Math.sin(V.yaw), cy = Math.cos(V.yaw);
    const I = Object.assign({ yaw: V.yaw, mx: s * cy - f * sy, mz: -s * sy - f * cy, breath: k('Space') || mouseBreath, breathNow: mouseBreath, interact: k('KeyE'),
      run: k('ShiftLeft') || k('ShiftRight'), crouch: k('AltLeft') || k('AltRight') }, pend);
    if (game.phase === 'intro') I.start = true;
    pend = {}; return I;
  }

  // ── 規則事件 ──
  const STEP = { step_masked: ['踩在鼓點上', '#6FB3A6'], step_loud: ['沒踩準，腳步聲傳出去了', '#FF8A66'], dash: ['衝！', '#F2ECDD'], dash_miss: ['沒對準最響的那一擊', '#E9C46A'], hop: ['小衝', '#F2ECDD'], takedown: ['放倒', '#6FB3A6'], takedown_fail: ['時機不對', '#FF8A66'] };
  function drain() {
    for (const e of game.drain()) {
      if (e.type === 'sfx') {
        audio.cue(e.a, e);
        if (STEP[e.a]) { $('step').textContent = STEP[e.a][0]; $('step').style.color = STEP[e.a][1]; stepUntil = performance.now() + 700; }
      } else if (e.type === 'hint' || e.type === 'msg') { if (e.a) say(String(e.a), e.type === 'hint' ? 9000 : 4500); }
    }
  }

  // ── 每一格 ──
  function frame() {
    requestAnimationFrame(frame);
    const now = performance.now(), dt = Math.min(0.1, (now - lastFrame) / 1000); lastFrame = now;
    if (playing()) {
      if (!document.pointerLockElement) V.yaw -= edge * 1.8 * dt;
      const t = actx.currentTime;
      game.step(t, readInput());
      const P = game.player;
      audio.setListener({ x: P.x, z: P.z, yaw: Number.isFinite(P.yaw) ? P.yaw : V.yaw });
      audio.update(game); drain();
      const beats = prevT != null && t > prevT && t - prevT < 0.5 ? R.beatsBetween(prevT, t, game) : [];
      pulse = Math.max(pulse * Math.exp(-dt * 9), ...beats.map((b) => Math.min(1, b.gain || 0))); prevT = t;
      if (tally.t0 == null) tally.t0 = t;
      const id = Z[game.zone] && Z[game.zone].district; if (id && !(id in tally.enter)) tally.enter[id] = t - tally.t0;
      if (game.phase === 'fail') { tally.caught[id] = (tally.caught[id] || 0) + 1; $('failWhy').textContent = game.failLine || game.failReason || '衛兵發現了你。'; $('failHow').textContent = game.failHowLine || ''; halt('fail'); }
      else if (GATE ? game.phase === 'win' : Math.hypot(P.x - GOAL.x, P.z - GOAL.z) < GOAL_R) { tally.end = t - tally.t0; $('result').textContent = result(); halt('done'); }
    }
    if (game) { view(dt); if (!paused) hud(now); renderer.render(scene, camera); }
  }
  function result() {
    const n = Object.values(tally.caught).reduce((a, b) => a + b, 0);
    return `從${Z[tally.from].name}走到${GATE ? '城門並推開它' : '路線盡頭'}，用了 ${Math.round(tally.end)} 秒，被抓 ${n} 次` + (n ? '（' + Z.filter((z) => tally.caught[z.district]).map((z) => z.name + ' ' + tally.caught[z.district] + ' 次').join('、') + '）' : '') + '。';
  }

  const tmp = new THREE.Color(), CALM = new THREE.Color(0xFFBA44), RED = new THREE.Color(0xFF3A20);
  function view(dt) {
    const P = game.player, k = V.snap ? 1 : 1 - Math.exp(-dt / VIEW_TAU), ky = V.snap ? 1 : 1 - Math.exp(-dt / 0.12);
    if (Math.hypot(P.x - V.x, P.z - V.z) > 6) V.snap = true;
    V.x += (P.x - V.x) * k; V.z += (P.z - V.z) * k;
    const eye = H(V.x, V.z) + EYE - (P.breathing ? 0.12 : 0) - (P.crouching ? 0.6 : 0); V.y += (eye - V.y) * (V.snap ? 1 : ky); V.snap = false;
    camera.position.set(V.x, V.y, V.z); camera.rotation.set(V.pitch, V.yaw, 0);
    const p = game.cycle ? game.cycle.p : 0;
    for (const q of game.guards) {
      let F = figures.get(q.id); if (!F) figures.set(q.id, F = figure());
      const y = H(q.x, q.z), down = q.state === 'down', d = Math.hypot(q.x - P.x, q.z - P.z), sp = F.x == null ? 0 : Math.hypot(q.x - F.x, q.z - F.z) / Math.max(dt, 1e-3);
      F.x = q.x; F.z = q.z; F.g.position.set(q.x, y, q.z); if (!down) F.g.rotation.y = (q.yaw || 0) + Math.PI;
      if (sp > 0.05) F.walk += dt * (q.state === 'hunted' ? 13 : 7);
      const sw = sp > 0.05 && !down ? Math.sin(F.walk) * 0.45 : 0; F.legs[0].rotation.x = sw; F.legs[1].rotation.x = -sw;
      F.fall += ((down ? 1 : 0) - F.fall) * Math.min(1, dt * 5); F.up.rotation.z = F.fall * 1.5;
      F.lamp.visible = !down && !!LAMP[q.state]; if (F.lamp.visible) F.lamp.material.color.setHex(LAMP[q.state]);
      F.torch.material.color.copy(CALM).lerp(RED, Math.max(0, Math.min(1, q.susp || 0)));
      F.ring.visible = q.active !== false && !down && d < 45;
      if (F.ring.visible) {
        const r = game.cycle && game.cycle.blind ? 0.3 : R.radiusAt(p, q.state !== 'patrol', game.T), a = F.ring.geometry.attributes.position;
        for (let i = 0; i < RING_N; i++) { const an = i / RING_N * Math.PI * 2, x = q.x + Math.cos(an) * r, z = q.z + Math.sin(an) * r; a.setXYZ(i, x, H(x, z) + 0.14, z); }
        a.needsUpdate = true; F.ring.material.color.setHex(LAMP[q.state] || 0xC9A25A);
      }
    }
    // 光源固定 12 盞：最近的幾支衛兵火把優先，其餘給最近的火盆
    const far = (o) => (o.x - V.x) * (o.x - V.x) + (o.z - V.z) * (o.z - V.z), near = (l, n) => l.slice().sort((a, b) => far(a) - far(b)).slice(0, n);
    const G = near(game.guards.filter((q) => q.state !== 'down'), GUARD_LIGHTS), src = G.map((q) => { const f = R.forward(q.yaw || 0); return { x: q.x + f.x * 0.3, y: H(q.x, q.z) + 1.9, z: q.z + f.z * 0.3, s: q.susp || 0, r: 13 }; })
      .concat(near(world.fires.filter((f) => !f.far), LIGHTS - G.length).map((f) => ({ x: f.x, y: f.y + 0.3, z: f.z, r: 20 })));
    lights.forEach((l, i) => { const s = src[i]; if (!s || far(s) > 4900) { l.intensity = 0; return; } l.position.set(s.x, s.y, s.z); l.distance = s.r; l.intensity = 1.6 * (1 + pulse * 0.25); if (s.s != null) l.color.copy(tmp.copy(CALM).lerp(RED, Math.min(1, s.s))); else l.color.setHex(0xE0865A); });
  }

  // ── 介面 ──
  const beatC = $('beat'), bx = beatC.getContext('2d'), mapC = $('map'), mx = mapC.getContext('2d');
  const MAP = (function () {   // 只畫蓋好的區附近，北在上
    const rs = Z.slice(1).map((z) => z.area), m = 6, MW = 400, x0 = Math.min(...rs.map((r) => r.x0)) - m, x1 = Math.max(...rs.map((r) => r.x1)) + m, z0 = Math.min(...rs.map((r) => r.z0)) - m, z1 = Math.max(...rs.map((r) => r.z1)) + m, s = MW / (x1 - x0);
    const base = document.createElement('canvas'); mapC.width = base.width = MW; mapC.height = base.height = Math.round((z1 - z0) * s);
    const c = base.getContext('2d'), X = (x) => (x - x0) * s, Y = (z) => (z - z0) * s;
    c.fillStyle = '#0B0F1A'; c.fillRect(0, 0, MW, base.height);
    c.fillStyle = '#232838'; for (const r of rs) c.fillRect(X(r.x0), Y(r.z0), (r.x1 - r.x0) * s, (r.z1 - r.z0) * s);
    c.fillStyle = '#05070D'; for (const r of level.shadows) c.fillRect(X(r.x0), Y(r.z0), (r.x1 - r.x0) * s, (r.z1 - r.z0) * s);
    c.fillStyle = '#7C8194'; for (const r of level.walls) c.fillRect(X(r.x0), Y(r.z0), Math.max(1, (r.x1 - r.x0) * s), Math.max(1, (r.z1 - r.z0) * s));
    return { base, X, Y };
  })();
  function hud(now) {
    const g = game, t = prevT, P = g.player, z = Z[g.zone];
    if (now > msgUntil) $('msg').hidden = true;
    if (now > stepUntil) $('step').textContent = P.hidden ? '在影子裡' : '';
    $('dname').textContent = z ? z.name : '';
    const n = Object.values(tally.caught).reduce((a, b) => a + b, 0); $('dstat').textContent = `${Math.floor(t - tally.t0)} 秒　被抓 ${n} 次`;
    const has = (s) => g.guards.some((q) => q.active !== false && q.state === s), st = g.hunted ? ['被追了，躲進影子', 'hunt'] : has('checking') ? ['有衛兵過來查看', 'warn'] : has('suspicious') || has('alerted') ? ['有衛兵起疑', 'warn'] : null;
    $('state').hidden = !st; if (st) { $('state').textContent = st[0]; $('state').className = st[1]; }
    $('breath').firstElementChild.style.width = (100 * Math.max(0, 1 - (P.breathT || 0) / g.T.BREATH_MAX)) + '%';
    // 拍帶：點碰到直線就是一拍，直條是最響的一擊
    const w = beatC.clientWidth, h = beatC.clientHeight; if (beatC.width !== w) { beatC.width = w; beatC.height = h; }
    const raw = R.beatsBetween(t - 0.6, t + 2.5, g, { includeBlind: true }), hits = R.blindWindows(t - 0.6, t + 2.5, g).map((b) => b.from);
    const beats = raw.filter((b) => !b.tail).map((b) => ({ t: b.t, strong: (b.gain || 0) >= g.T.MASK_GAIN, hit: false })).concat(hits.map((q) => ({ t: q, strong: true, hit: true })));
    bx.clearRect(0, 0, w, h); window.OdysseyBeat.draw(bx, 0, 0, w, h, { now: t, beats }, {});
    beatC.classList.toggle('ok', R.stepMasked(t, g));
    if (!$('mapbox').hidden) {
      mx.drawImage(MAP.base, 0, 0);
      if (showRoute) { mx.strokeStyle = 'rgba(185,178,156,.7)'; mx.beginPath(); for (const pts of lines) pts.forEach((p, i) => mx[i ? 'lineTo' : 'moveTo'](MAP.X(p.x), MAP.Y(p.z))); mx.stroke(); }
      mx.fillStyle = '#6FB3A6'; mx.fillRect(MAP.X(GOAL.x) - 3, MAP.Y(GOAL.z) - 3, 6, 6);
      if (info) for (const q of g.guards) if (q.state !== 'down') { mx.fillStyle = q.active === false ? '#7C8194' : '#E0865A'; mx.fillRect(MAP.X(q.x) - 2, MAP.Y(q.z) - 2, 4, 4); }
      const f = R.forward(V.yaw), a = MAP.X(P.x), b = MAP.Y(P.z); mx.fillStyle = '#F2ECDD'; mx.beginPath(); mx.moveTo(a + f.x * 7, b + f.z * 7); mx.lineTo(a - f.x * 4 - f.z * 4, b - f.z * 4 + f.x * 4); mx.lineTo(a - f.x * 4 + f.z * 4, b - f.z * 4 - f.x * 4); mx.fill();
    }
    $('dbg').hidden = !info;
    if (info) { const on = g.guards.filter((q) => q.active !== false && q.state !== 'down'), off = g.guards.filter((q) => q.active === false && q.state !== 'down').map((q) => Math.hypot(q.x - P.x, q.z - P.z)); $('dbg').textContent = `衛兵醒著 ${on.length}、待命 ${off.length}` + (off.length ? `（最近 ${Math.min(...off).toFixed(0)} 公尺）` : '') + `　位置 ${P.x.toFixed(0)}, ${P.z.toFixed(0)}`; }
  }
  function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
  addEventListener('resize', resize); resize();

  mainZ.concat(sideZ).forEach((z, i) => { const b = document.createElement('button'); b.dataset.z = z.id; b.textContent = i ? z.name : '從' + z.name + '開始'; if (!i) b.className = 'main'; $('picks').append(b); });
  $('picks').addEventListener('click', (e) => { const z = e.target.dataset && +e.target.dataset.z; if (z) start(z); });
  $('bResume').onclick = resume; $('bRetry').onclick = retry;
  for (const b of ['bMenu', 'bMenu2', 'bMenu3']) $(b).onclick = () => only('start');
  $('bCopy').onclick = () => { const s = '大城試玩：' + result(); (navigator.clipboard ? navigator.clipboard.writeText(s) : Promise.reject()).then(() => { $('bCopy').textContent = '已複製'; }, () => { $('result').textContent = s + '（這裡不能自動複製，請自己選取）'; }); };
  // 檢查工具與除錯用
  window.CityPlay = { get game() { return game; }, get paused() { return paused; }, get tally() { return tally; }, get audio() { return audio; }, V, level, city, world, renderer, camera, scene, figures, GOAL, CITY_T, start, retry };
  requestAnimationFrame(frame);
})();
