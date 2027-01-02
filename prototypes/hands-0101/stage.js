// 原型頁的場景、按鈕和播放。場景尺寸照 index.html 的 makeGuard、buildGate、buildBellyPractice，材質簡化成平塗。
{
  const $ = id => document.getElementById(id), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const V = { now: '現況', short: '甲 按了才伸手', ready: '乙 先擺好再出手（推薦）', full: '丙 整個人靠上去' };
  const DV = [
    ['甲 按了才伸手', '平常和現在一樣。按 E 才伸手碰東西，做不了就縮回來。', '最不擋畫面。做不了時每種原因看起來差不多，還是要靠文字。'],
    ['乙 先擺好再出手（推薦）', '走到按得到的地方，手就先擺好姿勢。做不了時，不同原因有不同動作。', '不看字也知道 E 能做什麼、為什麼沒成。手比較常在畫面裡。'],
    ['丙 整個人靠上去', '動作同乙，鏡頭也跟著前傾、後退，收手慢三成左右。', '最有份量。鏡頭會動，被追或趕時間時可能覺得卡，也較容易暈。'],
  ];
  const SC = {
    kill: { n: '背刺', key: 'E', o: {
      ok: ['放倒', '鏡頭往旁邊移，衛兵倒下，雙手整段藏起來，看不到是誰動的手。', '刀從右下刺出去。', '左手搭上他的肩，右手出刀；碰到之後鏡頭才往旁邊移。'],
      early: ['太早，被察覺', '衛兵起疑回頭，手完全沒動。', '刀伸到一半就縮回來。', '刀停在半路，他一回頭就把刀收低，左手張開往後退。'],
      crouch: ['蹲著按', '完全沒反應，也沒有字。', '刀舉起來又放下。', '刀舉到一半抖一下，搆不到，落回去。看得出要先站起來。'],
      far: ['離太遠', '完全沒反應。', '刀往前揮空，收回。', '刀往前揮空，左手護在身前。'] } },
    gate: { n: '推城門', key: 'E', o: {
      ok: ['推動一格', '門閂滑一格、往下一沉，刻痕亮一個。沒有手。', '雙手貼上門閂，往旁邊推。', '手本來就貼近門閂，最響一擊一落下就推過去。'],
      early: ['太早，推響了', '門閂在架子上晃一下。沒有手。', '雙手被彈回來。', '被彈開後趕快抓回去，把晃動的門閂按住。'],
      hunted: ['被追，推不動', '只有一行字。', '抓一下，放開。', '抓緊用力，門閂不動，手抖，最後鬆開。'],
      crouch: ['蹲著按', '完全沒反應，也沒有字。', '手往上伸，差一截。', '手往上伸，差一截。看得出要先站起來。'] } },
    door: { n: '開暗門', key: 'E 打開暗門', o: {
      ok: ['打開', '木栓自己滑開、門板掀起。腹中不顯示雙手。', '右手握住木栓拉開。', '右手拉開木栓，左手把門板往前推。'],
      wait: ['先握著，等最響一擊', '同伴的手握著木栓，沒有玩家的手。', '右手握住木栓不動。', '右手握住木栓，左手抬起來示意先等。'] } },
    horse: { n: '爬回木馬', key: 'E 爬回木馬', o: {
      ok: ['爬上去', '畫面直接換到腹中，沒有爬的動作。', '雙手輪流拉繩子，鏡頭往上升一點。', '左手先搭著繩子，再雙手輪流往上拉。'],
      no: ['有衛兵起疑，爬不了', '提示消失，按了沒反應。', '拉一下繩子就放手。', '拉一下就放手，右手壓低示意先別動。'] } },
    talk: { n: '叫同伴', key: 'E 聽同伴說', o: {
      ok: ['聽他說', '只出現字幕。腹中不顯示雙手。', '手搭上他的肩，他轉過頭。', '手先微微抬著，按了才搭上他的肩，他轉過頭。'],
      no: ['已經說完了', '按了沒反應。', '手抬到一半放下。', '手抬到一半，他轉開頭，手放下。'] } },
  };
  const st = { v: 'ready', s: 'kill', o: 'ok', slow: false, look: true, lit: false, tr: false };
  let three = null, T = -1, g = null, hits = 0, prevHits = 0, clock = 0, done = false;

  // ---- 按鈕 ----
  const group = (id, items, cur, pick) => { const f = $(id); f.querySelectorAll('button').forEach(b => b.remove()); for (const [k, n] of items) { const b = document.createElement('button'); b.textContent = n; b.setAttribute('aria-pressed', k === cur); b.onclick = () => { pick(k); ui(); restart(); }; f.appendChild(b); } };
  const timed = () => st.s === 'kill' || st.s === 'gate';
  function ui() {
    group('fV', Object.entries(V), st.v, k => st.v = k);
    group('fS', Object.entries(SC).map(([k, x]) => [k, x.n]), st.s, k => { st.s = k; st.o = 'ok'; hits = 0; });
    group('fO', Object.entries(SC[st.s].o).map(([k, x]) => [k, x[0]]), st.o, k => { st.o = k; if (st.tr) st.tr = false; });
    for (const k of ['slow', 'look', 'lit']) $(k).setAttribute('aria-pressed', st[k]);
    $('try').setAttribute('aria-pressed', st.tr); $('press').hidden = !st.tr; $('beat').hidden = !st.tr;
    say();
  }
  function say() {
    const d = SC[st.s].o[st.o], i = { now: 1, short: 2, ready: 3, full: 3 }[st.v], e = $('say'); e.textContent = '';
    const b = document.createElement('b'); b.textContent = V[st.v].replace('（推薦）', '') + '｜' + SC[st.s].n + '：' + d[0]; e.append(b, document.createElement('br'), d[i] + (st.v === 'full' ? '鏡頭跟著靠近。' : ''));
    if (st.tr) e.append(document.createElement('br'), timed() ? '右上角菱形是鼓點，大的那顆是最響一擊。在它亮起時按 E。' : '這個互動不看鼓點，直接按 E。');
  }
  for (const k of ['slow', 'look', 'lit']) $(k).onclick = () => { st[k] = !st[k]; ui(); };
  $('try').onclick = () => { st.tr = !st.tr; ui(); restart(); };
  const press = () => { if (!st.tr || !three) return; if (T >= 0 && g && T < g.dur) return; const c = clock % 3; st.o = !timed() || c < .6 || c > 2.85 ? 'ok' : 'early'; ui(); fire(); };
  $('press').onclick = press; addEventListener('keydown', e => { if (e.code === 'KeyE' && !e.repeat && !e.metaKey && !e.ctrlKey) press(); });
  $('dV').innerHTML = DV.map(r => `<div><dt>${r[0]}</dt><dd>${r[1]}</dd><dd><b>取捨</b> ${r[2]}</dd></div>`).join('');
  $('dN').innerHTML = Object.values(SC).map(s => Object.values(s.o).map(o => `<div><dt>${s.n}：${o[0]}</dt><dd><b>現在</b> ${o[1]}</dd><dd><b>乙</b> ${o[3]}</dd></div>`).join('')).join('');

  // ---- 場景 ----
  const C = { wall: 0xe2682a, floor: 0x3a170a, wood: 0xb04a1e, dark: 0x0c0604, cream: 0xe6dcc4, red: 0x7a2a1e, line: 0x120804 };
  function build() {
    const R = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true }), scene = new THREE.Scene(); scene.background = new THREE.Color(0x060403);
    const cam = new THREE.PerspectiveCamera(72, 16 / 9, .03, 60); cam.rotation.order = 'YXZ'; scene.add(cam);
    const mats = {}, M = c => mats[c] || (mats[c] = new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })), L = new THREE.MeshBasicMaterial({ color: C.line, side: THREE.BackSide });
    const mesh = (to, geo, mat, x, y, z, pad = .018) => { const m = new THREE.Mesh(geo, typeof mat === 'number' ? M(mat) : mat); m.position.set(x, y, z); to.add(m); if (pad) { geo.computeBoundingBox(); const s = geo.boundingBox.getSize(new THREE.Vector3()), h = new THREE.Mesh(geo, L); h.scale.set(1 + 2 * pad / s.x, 1 + 2 * pad / s.y, 1 + 2 * pad / Math.max(.02, s.z)); m.add(h); } return m; };
    const box = (to, w, h, d, c, x, y, z, pad) => mesh(to, new THREE.BoxGeometry(w, h, d), c, x, y, z, pad);
    const tex = (bg, line, w, h, rep, brick) => { const c = document.createElement('canvas'); c.width = 256; c.height = 256; const x = c.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, 256, 256); x.strokeStyle = line; x.lineWidth = 7; const nY = h, nX = w;
      for (let j = 0; j < nY; j++) { const y = j * 256 / nY; x.beginPath(); x.moveTo(0, y); x.lineTo(256, y); x.stroke(); for (let i = 0; i <= nX; i++) { const u = (i + (brick && j % 2 ? .5 : 0)) * 256 / nX; x.beginPath(); x.moveTo(u, y); x.lineTo(u, y + 256 / nY); x.stroke(); } }
      const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); t.anisotropy = 8; return new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide }); };
    const wall = (to, w, h, x, y, z, ry, mat) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y, z); m.rotation.y = ry; to.add(m); return m; };
    const floor = (to, mat) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), mat); m.rotation.x = -Math.PI / 2; to.add(m); };
    const stone = tex('#2a1008', '#0c0604', 4, 4, [6, 6], false), brick = tex('#a8471b', '#120804', 3, 6, [3, 2], true), brickD = tex('#5a240e', '#120804', 3, 6, [3, 2], true), planks = tex('#3a1a0c', '#0c0604', 4, 1, [4, 2], false);
    function guard() {                                              // 照 makeGuard＋a3Guard：前方是 +z
      const gp = new THREE.Group(), up = new THREE.Group(); gp.add(up);
      for (const s of [-1, 1]) box(up, .14, .8, .14, C.cream, s * .12, .4, 0);
      mesh(up, new THREE.CylinderGeometry(.26, .32, .8, 6), C.cream, 0, 1.2, 0); box(up, .6, .3, .32, C.cream, 0, 1.48, 0);
      const head = new THREE.Group(); head.position.y = 1.78; up.add(head);
      mesh(head, new THREE.SphereGeometry(.17, 6, 4), C.cream, 0, 0, 0); box(head, .16, .035, .04, C.dark, 0, .02, .15, 0); box(head, .04, .22, .42, C.red, 0, .2, -.02);
      for (const s of [-1, 1]) box(up, .1, .55, .1, C.red, s * .36, 1.25, 0);
      mesh(up, new THREE.CylinderGeometry(.025, .025, 2.6, 4), C.cream, -.4, 1.6, .14, .012);
      const sh = mesh(up, new THREE.CylinderGeometry(.34, .34, .05, 10), C.cream, -.46, 1.18, .06); sh.rotation.z = Math.PI / 2; const sr = mesh(sh, new THREE.CylinderGeometry(.25, .25, .06, 10), C.red, 0, 0, 0, 0); mesh(sr, new THREE.CylinderGeometry(.16, .16, .07, 10), C.cream, 0, 0, 0, 0);
      const cl = new THREE.Mesh(new THREE.PlaneGeometry(.5, 1.05), M(C.red)); cl.position.set(0, 1.08, -.34); cl.rotation.x = .12; up.add(cl);
      return { gp, up, head };
    }
    const W = {};
    { const G = new THREE.Group(), q = guard(); floor(G, stone); wall(G, 14, 6, 0, 3, -7, 0, brickD); wall(G, 14, 6, 3.4, 3, -4, -Math.PI / 2, brick); q.gp.rotation.y = Math.PI; q.gp.position.z = -1.15; G.add(q.gp);
      W.kill = { G, q, pitch: -.1, at: { neck: [-.24, 1.55, -1], back: [.06, 1.3, -.85] } }; }
    { const G = new THREE.Group(), gw = 4, z = -1.9; floor(G, stone); const doors = [];
      for (const s of [-1, 1]) { const pv = new THREE.Group(); pv.position.set(s * gw / 2, 0, z); G.add(pv); for (let i = 0; i < 6; i++) box(pv, gw / 12 - .03, 5, .2, i % 2 ? 0xc9581f : C.wall, -s * (i + .5) * gw / 12, 2.5, 0, .014); for (const y of [1.2, 3.9]) box(pv, gw / 2, .25, .1, 0x1c1512, -s * gw / 4, y, .13, .01); doors.push([pv, s]); }
      for (const s of [-1, 1]) wall(G, 8, 6, s * (gw / 2 + 4), 3, z + .1, 0, brick); wall(G, gw, 1.5, 0, 5.75, z + .1, 0, brick);
      const bar = new THREE.Group(); bar.position.set(0, 2.4, z + .5); G.add(bar); box(bar, gw + 1.2, .4, .36, C.wood, 0, 0, 0);
      for (const x of [-1.6, 0, 1.6]) { const r = new THREE.Mesh(new THREE.TorusGeometry(.17, .035, 6, 14), M(0x6a5a4a)); r.position.set(x, -.34, .2); bar.add(r); }
      for (const x of [-1.7, 1.7]) box(G, .26, .75, .5, 0x1c1512, x, 2.35, z + .42);
      const ticks = [0, 1, 2].map(i => box(G, .09, .34, .06, 0x2a2622, (i - 1) * .32, 3, z + .5, .01)); ticks.forEach(t => t.material = new THREE.MeshBasicMaterial());
      W.gate = { G, bar, doors, ticks, pitch: .3, at: { L: [-.42, 2.36, z + .7], R: [.42, 2.36, z + .7] } }; }
    const belly = G => { floor(G, planks); for (const s of [-1, 1]) wall(G, 12, 4, s * 1.7, 2, 0, -s * Math.PI / 2, planks); wall(G, 6, 4, 0, 2, -3.2, 0, planks); for (const z of [-3, -1.6]) box(G, 3.4, .18, .2, C.wood, 0, 2.6, z); };
    const mate = (G, x, z, s) => { const p = new THREE.Group(); p.position.set(x, 0, z); G.add(p); box(p, .4, .75, .3, 0x6a2c14, 0, .4, 0); box(p, .3, .15, .6, 0x6a2c14, 0, .1, .3); const h = new THREE.Group(); h.position.y = .98; p.add(h); mesh(h, new THREE.SphereGeometry(.15, 8, 6), C.wood, 0, 0, 0); box(h, .04, .16, .3, 0x2a1008, 0, .16, 0); box(h, .1, .05, .06, C.wall, 0, -.02, .14, .006); p.rotation.y = s; return h; };
    { const G = new THREE.Group(); belly(G); box(G, .94, .03, .94, C.wall, 0, .005, -1.25, 0); box(G, 1.06, .02, 1.06, C.line, 0, .002, -1.25, 0); const lid = new THREE.Group(); lid.position.set(0, .07, -1.7); G.add(lid); box(lid, .9, .05, .9, 0x8a3a18, 0, 0, .45); for (const x of [-.25, .25]) box(lid, .06, .06, .88, 0x4a1e0c, x, .005, .45, .004);
      const bolt = box(G, .42, .07, .07, C.cream, 0, .14, -.78); mate(G, -1.2, -2.3, .9); mate(G, 1.2, -2.4, -.9);
      W.door = { G, lid, bolt, pitch: -.72, at: { bolt: [.06, .16, -.78], lid: [-.25, .12, -1.05] } }; }
    { const G = new THREE.Group(), q = guard(); floor(G, stone); wall(G, 24, 6, 0, 3, -8, 0, brickD); box(G, 3.2, .5, 5, C.wood, 0, 3.3, -1.6); box(G, .9, .06, .9, 0x000000, 0, 3.03, -.9); for (const [x, z] of [[-1.35, -2.6], [1.35, -2.6]]) { box(G, .36, 3.1, .36, C.wood, x, 1.55, z); const w = mesh(G, new THREE.CylinderGeometry(.5, .5, .18, 12), 0x8a3a18, x * 1.25, .5, z); w.rotation.z = Math.PI / 2; }
      const rope = mesh(G, new THREE.CylinderGeometry(.022, .022, 2.6, 6), C.cream, -.04, 1.85, -.78, .008); q.gp.position.set(1.2, 0, -6); q.gp.rotation.y = 1.4; G.add(q.gp);
      W.horse = { G, q, rope, pitch: .16, at: { rope: [-.04, 1.72, -.78] } }; }
    { const G = new THREE.Group(); belly(G); const h = mate(G, -.3, -1.15, 1.1); mate(G, 1.15, -2.2, -.9); W.talk = { G, h, pitch: -.42, at: { mate: [-.34, .84, -1] } }; }
    for (const w of Object.values(W)) { w.G.visible = false; scene.add(w.G); }
    three = { R, scene, cam, W, rig: Hands.rig(THREE, cam), v: new THREE.Vector3() };
    const fit = () => { const r = $('c').parentElement.getBoundingClientRect(); R.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); R.setSize(r.width, r.height, false); cam.aspect = r.width / r.height; cam.updateProjectionMatrix(); };
    const ro = new ResizeObserver(fit); ro.observe($('c').parentElement); fit();
  }
  function at(name) {                                               // 場景裡的點 → 鏡頭座標，停在手伸得到的距離
    if (name === 'slide') return -.26;
    const w = three.W[st.s], p = w.at[name], a = w.pitch, y = p[1] - 1.6, z = p[2], v = [p[0], y * Math.cos(a) + z * Math.sin(a) , z * Math.cos(a) - y * Math.sin(a)];
    const l = Math.hypot(...v), k = Math.min(1, .8 / l); return v.map(x => x * k);
  }
  function fire() { T = 0; done = false; prevHits = hits; g = st.v === 'now' ? { dur: st.s === 'kill' && st.o === 'ok' ? 1.1 : .7, hit: 0, now: true } : Gestures.make(st.s, st.o, st.v, at, still); }
  const LEAD = .8, REST = .9; let wait = LEAD;
  function restart() { T = -1; g = null; wait = LEAD; prevHits = hits = hits >= 3 ? 0 : hits; }

  const sm = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x)), cl = x => Math.max(0, Math.min(1, x));
  function camKey(keys, t, k) { let a = 0, ta = 0; for (const q of keys) { const b = q[k] == null ? a : q[k]; if (t < q.t) return a + (b - a) * sm((t - ta) / (q.t - ta)); a = b; ta = q.t; } return a; }
  function draw() {
    const { cam, W, rig } = three, w = W[st.s], o = st.o, on = T >= 0 && g, h = on ? T - g.hit : -1;
    for (const k in W) W[k].G.visible = k === st.s;
    cam.position.set(0, 1.6, 0); cam.rotation.set(w.pitch, 0, 0); let fov = 72;
    if (o === 'crouch') cam.position.y = 1.1;
    if (on && g.cam && !(still && st.s !== 'horse')) { const c = k => camKey(g.cam, T, k); cam.position.x += c('x'); cam.position.y += c('y'); cam.position.z += c('z'); cam.rotation.x += c('pitch'); cam.rotation.z += c('roll'); }
    // 場景裡的東西跟著動
    if (st.s === 'kill') {
      const q = w.q, ok = o === 'ok' && h >= 0; q.gp.position.z = o === 'far' ? -2.6 : -1.15;
      const fall = ok ? .3 * cl(h / .25) + .7 * sm((h - .5) / .35) : 0; q.up.rotation.z = fall * 1.5; q.up.position.y = -fall * .2;
      const turn = o === 'early' && h >= 0 ? sm((h - .08) / .32) : 0; q.gp.rotation.y = Math.PI - turn * 2.5; q.head.rotation.y = -turn * .5;
      if (ok) { const t0 = g.now ? 0 : .3, d = .5, u = h - t0, k = u < d ? sm(u / .24) : 1 - sm((u - d) / .3), m = still ? .3 : 1; cam.position.x += .7 * k * m; cam.position.z -= .1 * k * m; cam.rotation.y += .55 * k * m; cam.rotation.x -= .22 * k * m; fov -= 6 * k * m; }
    }
    if (st.s === 'gate') {
      const ok = o === 'ok' && h >= 0, n = ok ? prevHits + sm(h / .25) : prevHits; w.bar.position.x = -n * .7;
      w.bar.position.y = 2.4 - (ok && !still ? .08 * Math.sin(cl(h / .25) * Math.PI) : 0); const r = o === 'early' && h >= 0 ? Math.max(0, 1 - h / (st.v === 'ready' || st.v === 'full' ? .3 : .6)) : 0; if (!still) { w.bar.position.x += Math.sin(r * Math.PI * 5) * .05 * r; w.bar.rotation.z = Math.sin(r * Math.PI * 4) * .012 * r; }
      const lit = ok ? prevHits + 1 : prevHits; w.ticks.forEach((t, i) => t.material.color.setHex(i < lit ? 0xe6dcc4 : 0x2a2622));
      const op = ok && prevHits === 2 ? sm((h - .4) / .7) : 0; for (const [pv, s] of w.doors) pv.rotation.y = s * op * .5;
    }
    if (st.s === 'door') { const k = o === 'ok' && h >= 0 ? sm(h / .22) : 0; w.bolt.position.z = -.78 + k * .28; w.bolt.position.x = k * .06; w.lid.rotation.x = -1.5 * (o === 'ok' && h >= 0 ? sm((h - .2) / .45) : 0); }
    if (st.s === 'horse') { const p = h >= 0 ? Math.exp(-h * 3) * Math.sin(h * 14) * .05 : 0; w.rope.rotation.z = still ? 0 : p; w.q.gp.rotation.y = o === 'no' ? .15 : 1.4; w.q.gp.position.set(o === 'no' ? .75 : 1.6, 0, o === 'no' ? -3.6 : -6); }
    if (st.s === 'talk') w.h.rotation.y = h >= 0 ? (o === 'ok' ? -.75 : .7) * sm(h / .3) * (1 - sm((T - g.dur + .1) / .4)) : 0;
    cam.fov = fov; cam.updateProjectionMatrix();
    // 手
    const now = st.v === 'now', belly = st.s === 'door' || st.s === 'talk', plain = now || !st.look;
    rig.look(!plain); rig.light(st.lit); rig.g.visible = !(now && (belly || (st.s === 'kill' && o === 'ok' && on && T < 1)));
    const canReady = st.v === 'ready' || st.v === 'full', away = o === 'far' || o === 'crouch' || (o === 'hunted') || (st.s === 'talk' && o === 'no') || (st.s === 'horse' && o === 'no');   // 這些情況遊戲本來就不提示 E，手也不先擺好
    const rest = canReady && !away ? Gestures.READY[st.s](at) : Hands.IDLE;
    const into = on ? 1 : sm(1 - wait / LEAD * 1.3 + .3);
    for (const k of ['L', 'R']) {
      let q = on && !g.now ? Hands.sample(away ? g[k].slice(0, -1).concat({ ...g[k][g[k].length - 1], ...Hands.IDLE[k] }) : g[k], T, rest[k]) : { ...rest[k] };
      if (!on && canReady && !away && !st.tr && !done) q = Hands.sample([{ t: 1, ...rest[k] }], into, Hands.IDLE[k]);
      if (st.tr && !on && canReady && timed()) { const c = clock % 3, b = c < .6 ? 1 - c / .6 : 0; q.p = [q.p[0], q.p[1] + .018 * b, q.p[2] - .02 * b]; }   // 最響一擊時手微微繃緊
      if (!still && !on) { const b = Math.sin(clock * 1.7 + (k === 'L' ? .4 : 0)) * .003; q.p = [q.p[0], q.p[1] + b, q.p[2]]; }
      rig.set(k, q);
    }
    const key = $('key'); key.textContent = SC[st.s].key; key.hidden = away && !on; key.className = on && T < .25 ? 'hit' : '';
    if (st.tr) { const i = Math.floor(clock % 3 / .75); [...$('beat').children].forEach((d, j) => d.className = j === i && clock % .75 < .3 || (i === 0 && j === 0 && clock % 3 < .6) ? 'on' : ''); }
    three.R.render(three.scene, cam);
  }
  function step(dt) {
    dt *= st.slow ? .3 : 1; clock += dt;
    if (T >= 0) { T += dt; if (T > g.dur && !done) { done = true; if (st.s === 'gate' && st.o === 'ok') hits = prevHits + 1; } if (T > g.dur + (st.s === 'kill' && st.o === 'ok' ? .45 : .15) + (hits === 3 ? .8 : 0)) { T = -1; if (hits >= 3) hits = 0; prevHits = hits; wait = REST; } }
    else if (!st.tr && (wait -= dt) <= 0) fire();
  }
  ui();
  if (!window.THREE) $('wait').textContent = '3D 元件沒載入，請重新整理這一頁。';
  else try {
    build(); $('wait').remove(); let last = performance.now();
    const loop = t => { const dt = Math.min(.05, (t - last) / 1000); last = t; if (!document.hidden && !window.HAND_FREEZE) { step(dt); draw(); } requestAnimationFrame(loop); }; requestAnimationFrame(loop);
    window.HandPage = { st, ui, show(v, s, o, t, h) { window.HAND_FREEZE = true; Object.assign(st, { v, s, o }); ui(); hits = prevHits = h || 0; fire(); T = t; if (t < 0) { T = -1; wait = 0; } draw(); }, at, G: () => g };   // 自動截圖用
  } catch (e) { const w = $('wait'); if (w) w.textContent = '這個瀏覽器開不了 3D 畫面。'; console.error(e); }
}
