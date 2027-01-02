// 原型頁的場景、時間表、按鈕。所有動作都掛在同一個鼓的時鐘上：一拍 0.75 秒，四拍一次最響一擊（示範用，遊戲裡是 16／8／4 拍）。
{
  const $ = id => document.getElementById(id), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const BEAT = .75, BAR = 4 * BEAT;
  const KV = { k0: '現在', k1: 'K1 補上反應', k2: 'K2 兩拍・第一人稱', k3: 'K3 兩拍・瓶畫帶', k4: 'P2 自己按：第 2 拍選收尾' };
  const BV = { b0: '現在', b1: 'B1 摀口收邊', b2: 'B2 再加聽線', b3: 'B3 再加褪色', b4: 'B4 真的變慢' };
  const SAY = {
    k0: ['現在的背刺（不到 1 秒）', '左手搭肩、右手出刀，衛兵像木板一樣往旁邊倒，鏡頭往側面移一下。他沒有任何反應，聲音只有一下悶擊和倒地。'],
    k1: ['K1 補上反應（長度不變，不鎖鏡頭）', '左手摀住他的嘴，刀從肩上往下刺。他頭往後仰、掙一下、腿軟下去，長矛順著你的手臂滑下來。倒下後從米白變成黑影。'],
    k2: ['K2 兩拍背刺・第一人稱（1.5 秒）', '第 1 拍（最響一擊）抓住、出刀。半拍撐住他。第 2 拍跟著鼓把他放到腳邊，鏡頭低頭看一眼再抬起來。每個聲音都落在鼓點上。'],
    k3: ['K3 兩拍背刺・瓶畫帶（1.5 秒）', '出手的瞬間，畫面中間橫著展開一條瓶畫：第 1 拍是出手的側面，第 2 拍換成放倒的側面，一拍一格。結束後收起來，回到第一人稱。'],
    k4: ['P2 自己按：第 2 拍選收尾', '最響的那一下（右上角大菱形亮）按 E 抓住、刀架上。下一下鼓再按一次選收尾：E 出刀放下、R 拖進暗處（多 1 拍）、Q 逼問（多 2 拍，問出附近衛兵的位置）。沒踩準，他會掙扎出聲。手機按下面三顆大按鈕。按鍵只是示意。'],
    b0: ['現在的屏息', '鏡頭低一點點、左下角六格。聲音是鼓退後、衛兵往前。畫面上看不出「我正在憋氣」。'],
    b1: ['B1 摀口、收邊', '左手抬起來摀住口鼻，刀壓低。畫面四周像瓶口一樣收成一圈，每過一秒縮一格，快沒氣時變紅。周圍的火聲、風聲退掉，鼓變成悶在胸口裡的聲音，拍子照舊。'],
    b2: ['B2 再加聽線', 'B1 之外，憋氣時衛兵每踩一步，腳下畫一圈米白的線，隔著牆也看得到。放開就消失。'],
    b3: ['B3 再加褪色、火變慢', 'B2 之外，顏色褪到只剩黑和米白，火焰和火星慢下來。衛兵和鼓沒有變慢，只是「感覺」慢。'],
    b4: ['B4 真的變慢（不建議）', '憋氣時整個世界用一半速度走，鼓也跟著慢。開聲音聽：拍子一變，就沒辦法照原本的鼓走路了。'],
  };
  const HSAY = {
    stoutClay: ['H4 粗壯・陶土色', '形狀和 H3 一樣，上色改成和衛兵同一套：淺色平塗、深色硬邊。碰到橘色的牆會比較不顯眼，被火照到的變化也比較小。'],
    stout: ['H3 粗壯・黑色', '前臂中段最粗、手腕收進去，手掌和指頭加厚，零件變少變大。大面素色，花紋只放在護腕那一圈回紋帶。黑底米白線是現況的配色，被火照到會變陶土色。'],
    slim: ['H2 細長（昨天的）', '前臂和指頭都細，零件小而多，輪廓是米白細線。旁邊的衛兵是大塊面加粗黑邊，兩邊線的粗細、塊面的大小都對不上。'],
    box: ['H1 現在的方塊手（試玩版裡的）', '粗細夠，但前臂是一樣粗的方柱，沒有肌肉的起伏；顏色是黑底米白線，和衛兵的淺色深邊相反。'],
  };
  const st = { mode: 'kill', kv: 'k4', bv: 'b2', hand: 'stout', slow: false, snd: false, lit: false, hold: false, manual: false };
  let three = null, clock = 0, lastBeat = -1, holdT = 0, holdK = 0, fireT = 0, flags = {}, gasp = 0, mixKey = '';

  // ---- 按鈕 ----
  const group = (id, items, cur, pick) => { const f = $(id); f.querySelectorAll('button').forEach(b => b.remove()); for (const [k, n] of items) { const b = document.createElement('button'); b.textContent = n + (k === 'b2' ? '（推薦）' : ''); b.setAttribute('aria-pressed', k === cur); b.onclick = () => { pick(k); ui(); }; f.appendChild(b); } };
  function ui() {
    group('fM', [['kill', '背刺'], ['breath', '屏息'], ['hand', '手和衛兵同框']], st.mode, k => { st.mode = k; reset(); });
    group('fV', st.mode === 'hand' ? [] : Object.entries(st.mode === 'kill' ? KV : BV), st.mode === 'kill' ? st.kv : st.bv, k => { if (st.mode === 'kill') st.kv = k; else st.bv = k; reset(); }); $('fV').hidden = st.mode === 'hand';
    group('fH', [['stout', 'H3 粗壯・黑色（新）'], ['stoutClay', 'H4 粗壯・陶土色（新）'], ['slim', 'H2 細長（昨天的）'], ['box', 'H1 現在的方塊手']], st.hand, k => st.hand = k);
    $('slow').setAttribute('aria-pressed', st.slow); $('lit').setAttribute('aria-pressed', st.lit); $('snd').setAttribute('aria-pressed', st.snd); $('snd').textContent = st.snd ? '聲音：開（示意）' : '開聲音（示意）';
    $('hold').hidden = st.mode !== 'breath'; $('cells').hidden = st.mode !== 'breath'; for (const id of ['act', 'act2', 'act3']) $(id).hidden = !(st.mode === 'kill' && st.kv === 'k4');
    const s = st.mode === 'hand' ? HSAY[st.hand] : SAY[st.mode === 'kill' ? st.kv : st.bv], e = $('say'); e.textContent = ''; const b = document.createElement('b'); b.textContent = s[0]; e.append(b, document.createElement('br'), s[1]);
  }
  function reset() { k4.s = 'idle'; k4.res = ''; k4.off = 0; k4.askT = -9; flags = {}; holdT = 0; st.hold = false; st.manual = false; clock = Math.ceil(clock / (2 * BAR)) * 2 * BAR + BAR * .5; lastBeat = Math.floor(clock / BEAT); }
  $('slow').onclick = () => { st.slow = !st.slow; ui(); }; $('lit').onclick = () => { st.lit = !st.lit; ui(); };
  $('snd').onclick = () => { st.snd = Snd.toggle(); ui(); };
  const hb = $('hold'), down = e => { e.preventDefault(); st.manual = true; st.hold = true; }, up = () => { if (st.manual) st.hold = false; };
  hb.addEventListener('pointerdown', down); for (const n of ['pointerup', 'pointerleave', 'pointercancel']) hb.addEventListener(n, up);
  addEventListener('keydown', e => { if (e.code === 'Space' && st.mode === 'breath') { e.preventDefault(); st.manual = true; st.hold = true; } }); addEventListener('keyup', e => { if (e.code === 'Space') st.hold = false; });

  // ---- P2：自己按的兩拍背刺。第 1 下對最響一擊（前 0.1 秒到後 0.6 秒）＝抓住、刀架上；第 2 下對下一下鼓（前後 0.16 秒）＝選收尾 ----
  const k4 = { s: 'idle', t1: 0, t2: 0, tgt: 0, end: 0, res: '', loud: false, off: 0, askT: -9 }, K4_WIN = .16;
  function fin(t, loud, res) { k4.s = 'fin'; k4.loud = loud; k4.t2 = t; k4.res = res; Snd.play('stab'); Snd.play(loud ? 'fall' : 'lower'); }
  function act(kind) {
    kind = kind || 'e'; if (st.mode !== 'kill' || st.kv !== 'k4') return; const t = clock;
    if (k4.s === 'idle') {
      if (kind !== 'e') return;
      const late = ((t % BAR) + BAR) % BAR, early = BAR - late;                    // 離上一個、下一個最響一擊多遠
      if (late <= .6 || early <= .1) { k4.s = 'hold'; k4.t1 = t; k4.tgt = Math.ceil((t + .45) / BEAT) * BEAT; k4.res = ''; k4.off = 0; k4.askT = -9; flags = {}; Snd.play('grab'); }
      else { k4.s = 'fail'; k4.t1 = t; k4.res = (early < late ? '太早了' : '太晚了') + '：要等最響的那一下。他起疑了'; }
    } else if (k4.s === 'hold' && t - k4.t1 > .2) {
      const d = t - k4.tgt;
      if (Math.abs(d) > K4_WIN) fin(t, true, (d < 0 ? '按太早' : '按太晚') + '：他掙扎出聲，附近的衛兵會起疑');
      else if (kind === 'e') fin(t, false, '踩準了：出刀，安靜放下');
      else { k4.s = kind; k4.t2 = t; k4.end = k4.tgt + BEAT * (kind === 'drag' ? 1 : 2); k4.res = kind === 'drag' ? '踩準了：拖進暗處（多 1 拍）' : '踩準了：逼問（多 2 拍）'; Snd.play('step', .5); }
    }
  }
  function k4Tick() {
    const t = clock, idle = { on: false, h: -1 };
    if (k4.s === 'hold' && t > k4.tgt + K4_WIN + .08) fin(t, true, '沒有按：他掙扎出聲，附近的衛兵會起疑');
    if (k4.s === 'fail') { const u = t - k4.t1; if (u > 1.6) { k4.s = 'idle'; k4.res = ''; } return { ...idle, turn: sm(u / .2) * (1 - sm((u - 1.1) / .4)) }; }
    if (k4.s === 'hold') { const h = Math.min(t - k4.t1, .3); return { on: true, h, hg: h, hd: h }; }
    if (k4.s === 'drag' || k4.s === 'ask') {
      if (t >= k4.end) { if (k4.s === 'drag') { k4.off = 1; fin(t, false, '放在暗處：巡邏的人看不到他'); } else { k4.askT = t; fin(t, false, '問到了：圈是附近兩個衛兵的位置'); } }
      else { const u = (t - k4.t2) / Math.max(.01, k4.end - k4.t2), drag = k4.s === 'drag'; if (drag && u > .5 && !flags.st2) { flags.st2 = 1; Snd.play('step', .5); }
        return { on: true, h: .3, hg: .3 + (drag ? 0 : .03 * Math.sin(t * 9)), hd: .3, off: drag ? sm(u) : 0 }; }
    }
    if (k4.s === 'fin') { const u = (t - k4.t2) * (k4.loud ? 1.7 : 1); if (t - k4.t2 > 2.8) { k4.s = 'idle'; k4.res = ''; k4.off = 0; return idle; }
      return { on: true, h: .75 + u, hg: tr([[0, .3], [.12, .75], [.57, 1.2], [.9, 1.5]], u), hd: .3 + u * 1.6, off: k4.off }; }
    return idle;
  }
  for (const [id, kind] of [['act', 'e'], ['act2', 'drag'], ['act3', 'ask']]) $(id).addEventListener('pointerdown', e => { e.preventDefault(); act(kind); });
  addEventListener('keydown', e => { const kind = { KeyE: 'e', KeyR: 'drag', KeyQ: 'ask' }[e.code]; if (kind && !e.repeat) act(kind); });

  // ---- 場景 ----
  const C = { wall: 0xe2682a, cream: 0xe6dcc4, line: 0x120804 };
  const sm = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x)), cl = x => Math.max(0, Math.min(1, x));
  const tr = (k, t) => { let a = k[0][1], ta = k[0][0]; if (t <= ta) return a; for (const [tb, b] of k) { if (t < tb) return a + (b - a) * sm((t - ta) / (tb - ta)); a = b; ta = tb; } return a; };
  function build() {
    const R = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true }), scene = new THREE.Scene(); scene.background = new THREE.Color(0x060403);
    const cam = new THREE.PerspectiveCamera(72, 16 / 9, .03, 60); cam.rotation.order = 'YXZ'; scene.add(cam); cam.layers.enable(2); cam.layers.enable(3);
    const side = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 30); side.layers.set(1); side.layers.enable(3); scene.add(side);
    const lay = (o, n) => { o.traverse(x => x.layers.set(n)); return o; };
    const tex = (bg, line, w, h, rep, brick) => { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, 256, 256); x.strokeStyle = line; x.lineWidth = 7;
      for (let j = 0; j < h; j++) { const y = j * 256 / h; x.beginPath(); x.moveTo(0, y); x.lineTo(256, y); x.stroke(); for (let i = 0; i <= w; i++) { const u = (i + (brick && j % 2 ? .5 : 0)) * 256 / w; x.beginPath(); x.moveTo(u, y); x.lineTo(u, y + 256 / h); x.stroke(); } }
      const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); t.anisotropy = 8; return new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide }); };
    const wall = (to, w, h, x, y, z, ry, mat) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y, z); m.rotation.y = ry; to.add(m); return m; };
    const floor = (to, mat) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), mat); m.rotation.x = -Math.PI / 2; to.add(m); };
    const stone = tex('#2a1008', '#0c0604', 4, 4, [8, 8], false), brick = tex('#a8471b', '#120804', 3, 6, [3, 2], true), brickD = tex('#5a240e', '#120804', 3, 6, [3, 2], true), brickL = tex('#a8471b', '#120804', 3, 6, [5, 2], true);
    const W = {};
    { const G = new THREE.Group(); floor(G, stone); wall(G, 14, 6, 0, 3, -7, 0, brickD); wall(G, 14, 6, 3.4, 3, -4, -Math.PI / 2, brick);
      const q = Fig.guard(THREE); q.root.position.z = -1.15; lay(q.root, 3); G.add(q.root);
      const h = Fig.hero(THREE); lay(h.root, 1); G.add(h.root);
      const gl = new THREE.Mesh(new THREE.BoxGeometry(.02, .035, 24), new THREE.MeshBasicMaterial({ color: C.cream })); gl.position.set(0, -.02, 0); lay(gl, 1); G.add(gl);
      W.kill = { G, q, h }; }
    { const G = new THREE.Group(); floor(G, stone); wall(G, 9, 6, -2.2, 3, -5.5, Math.PI / 2, brickL); wall(G, 9, 6, 3, 3, -5.5, -Math.PI / 2, brickL); wall(G, 30, 6, 0, 3, -11, 0, brickD);
      const a = Fig.guard(THREE), b = Fig.guard(THREE); lay(a.root, 3); lay(b.root, 3); G.add(a.root, b.root);
      const t = new THREE.Group(); t.position.set(2.96, 2.1, -3.4); G.add(t); const disc = new THREE.Mesh(new THREE.CircleGeometry(.42, 20), new THREE.MeshBasicMaterial({ color: C.cream })); disc.rotation.y = -Math.PI / 2; t.add(disc);
      const pole = new THREE.Mesh(new THREE.BoxGeometry(.07, .7, .07), new THREE.MeshBasicMaterial({ color: 0xb94f1f })); pole.position.set(-.1, -.45, 0); t.add(pole);
      const fl = [[0xd8602a, 0, .36, .16], [0xf0a85a, -.12, .26, .11], [0xffd890, .1, .2, .08]].map(([c, z, h, r]) => { const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 4), new THREE.MeshBasicMaterial({ color: c })); m.position.set(-.12, h / 2 - .1, z); m.userData.h = h; t.add(m); return m; });
      const sp = Array.from({ length: 7 }, (_, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(.035, .035), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xffd890 : 0xf0a85a, side: THREE.DoubleSide })); m.rotation.y = -Math.PI / 2; m.userData.o = i / 7; t.add(m); return m; });
      const rings = Array.from({ length: 14 }, () => { const m = new THREE.Mesh(new THREE.RingGeometry(.8, 1, 48), new THREE.MeshBasicMaterial({ color: C.cream, transparent: true, depthTest: false, side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; m.visible = false; m.renderOrder = 5; m.userData.t = 9; G.add(m); return m; });
      W.breath = { G, a, b, fl, sp, rings, ri: 0, ph: [0, 0] }; }
    for (const w of Object.values(W)) { w.G.visible = false; scene.add(w.G); }
    const rigs = { stoutClay: Fig.hands(THREE, cam, 'stoutClay'), stout: Fig.hands(THREE, cam, 'stout'), slim: Fig.hands(THREE, cam, 'slim'), box: Fig.hands(THREE, cam, 'box') }; for (const r of Object.values(rigs)) lay(r.g, 2);
    const dim = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ color: 0x060403, transparent: true, opacity: 0, depthTest: false })); dim.position.z = -.05; dim.renderOrder = 999; dim.layers.set(2); cam.add(dim);
    three = { R, scene, cam, side, W, rigs, dim, v: new THREE.Vector3(), size: [1, 1] };
    const fit = () => { const r = $('c').parentElement.getBoundingClientRect(); R.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); R.setSize(r.width, r.height, false); cam.aspect = r.width / r.height; cam.updateProjectionMatrix(); three.size = [r.width, r.height]; };
    new ResizeObserver(fit).observe($('c').parentElement); fit();
  }
  const toCam = (obj, x, y, z) => { const v = three.v.set(x, y, z); obj.localToWorld(v); three.cam.worldToLocal(v); return [v.x, v.y, v.z]; };

  // ---- 背刺：衛兵、鏡頭、主角（瓶畫帶）的時間表。h＝按下後幾秒 ----
  const STAND = { hipY: .8, arm: [0, .5], fore: [0, .9] };
  function guardAt(h) {                                   // 兩拍版：0 抓住出刀、0.375 鬆掉、0.75 開始放下、1.2 躺平
    if (h < 0) return STAND;
    const k = tr([[.62, 0], [.95, 1], [1.25, 0]], h);
    return { hipY: tr([[0, .8], [.1, .76], [.55, .7], [.75, .66], [.95, .5], [1.2, .8]], h), lean: tr([[0, 0], [.1, .2], [.2, .12], [.3, .23], [.42, .15], [.55, .27], [.75, .3], [1.2, 0]], h),
      head: tr([[0, 0], [.08, .5], [.5, .42], [.75, .3], [1.2, .1]], h), thigh: [k, k * .8], shin: [-1.5 * k, -1.3 * k], arm: [0, tr([[0, .5], [.5, .1]], h)], fore: [0, tr([[0, .9], [.5, .15]], h)],
      spear: tr([[0, 0], [.2, -.12], [.5, .2], [.75, .26], [1.2, .04]], h), pitch: tr([[.75, 0], [1.2, Math.PI / 2]], h), y: tr([[.75, 0], [1.2, .17]], h), fade: tr([[.9, 0], [1.4, 1]], h), z: tr([[.75, -1.15], [1.2, -1.6]], h) };
  }
  const HERO = {
    ready: { hipY: .8, lean: -.08, thigh: [.3, -.25], shin: [-.3, -.2], arm: [.9, 2.3], fore: [.5, -1.2], z: -.25 },
    strike: { hipY: .78, lean: -.2, thigh: [.6, -.4], shin: [-.55, -.25], arm: [1.75, 2.45], fore: [.35, -1.55], z: -.42 },
    lower: { hipY: .5, lean: -.6, thigh: [1.45, .1], shin: [-1.5, -1.6], arm: [1.05, .85], fore: [.25, .5], blade: false, z: .42 },
  };
  function camAt(v, h) {
    const o = { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0, fov: 72 }, m = still ? .35 : 1; if (h < 0) return o;
    if (v === 'k0') { const u = h - .3, k = u < .5 ? sm(u / .24) : 1 - sm((u - .5) / .3); o.x = .7 * k * m; o.z = -.1 * k * m; o.yaw = .55 * k * m; o.pitch = -.22 * k * m; o.fov = 72 - 6 * k * m; }
    else if (v === 'k1') { o.z = tr([[0, 0], [.1, -.08], [.95, 0]], h) * m; o.pitch = tr([[.35, 0], [.7, -.32], [1.1, 0]], h) * m; }
    else { o.z = tr([[0, 0], [.12, -.26], [.75, -.22], [1.1, .4], [1.25, .4], [1.5, 0]], h) * m; o.y = tr([[.75, 0], [1.1, -.25], [1.25, -.25], [1.5, 0]], h) * m; o.x = tr([[0, 0], [.12, .05], [1.5, 0]], h) * m;
      o.pitch = tr([[0, 0], [.12, .07], [.75, .03], [1.1, -.95], [1.25, -.95], [1.5, 0]], h) * m; o.roll = tr([[0, 0], [.1, -.03], [.4, 0]], h) * m; }
    return o;
  }
  // 雙手的時間表：a＝跟著哪個點（每一幀重算，所以他往後倒手也跟著），o＝再偏多少
  const IDLE = { L: { p: [-.27, -.3, -.6], curl: .55 }, R: { p: [.27, -.3, -.6], curl: 1 } };
  const RDY0 = { L: { p: [-.2, -.17, -.66], curl: .15, roll: .5, wrist: .35 }, R: { p: [.3, -.12, -.48], curl: 1, roll: .3, wrist: .1 } };
  const RDY = { L: { p: [-.2, -.14, -.62], curl: .2, roll: .7, wrist: .3 }, R: { p: [.3, .04, -.46], curl: 1, blade: -1.9, roll: .15 } };   // 新版：刀反握舉在肩上
  const TRACK = {
    k0: { dur: .85, L: [{ t: .09, a: 'shoulder', curl: .75, roll: 1.1, wrist: .1, e: 1 }, { t: .4, a: 'shoulder', o: [0, -.1, .02] }, { t: .85, ...IDLE.L, roll: 0, wrist: 0 }],
      R: [{ t: .1, a: 'back', o: [.03, 0, .1], curl: 1, roll: 0, wrist: 0, e: 1 }, { t: .34, a: 'back', o: [.03, -.02, .08] }, { t: .55, p: [.26, -.2, -.5] }, { t: .85, ...IDLE.R }] },
    k2: { dur: 1.5, L: [{ t: .07, a: 'mouth', curl: .8, roll: 1.2, wrist: .15, e: 1 }, { t: 1.12, a: 'mouth' }, { t: 1.5, ...IDLE.L, roll: 0, wrist: 0 }],
      R: [{ t: .09, a: 'neck', o: [0, .17, .02], curl: 1, blade: -2.25, roll: .1, e: 2 }, { t: .3, a: 'neck', o: [0, .18, .03] }, { t: .5, a: 'chest', o: [.03, .04, .08], blade: -.5, roll: .7 }, { t: 1.12, a: 'chest', o: [.03, .04, .08] }, { t: 1.5, ...IDLE.R, blade: 0, roll: 0 }] },
  };
  function handAt(keys, h, base, A) {
    let a = { roll: 0, wrist: 0, blade: 0, curl: 0, ...base }, ta = 0;
    for (const k of keys) {
      const b = { ...a, ...k, p: k.a ? A[k.a].map((x, i) => x + ((k.o || [0, 0, 0])[i])) : k.p || a.p };
      if (h < k.t) { const u = cl((h - ta) / Math.max(1e-4, k.t - ta)), e = k.e === 1 ? 1 - (1 - u) ** 3 : k.e === 2 ? u * u : sm(u), o = { p: a.p.map((x, i) => x + (b.p[i] - x) * e) }; for (const n of ['curl', 'roll', 'wrist', 'blade']) o[n] = a[n] + (b[n] - a[n]) * e; return o; }
      a = b; ta = k.t;
    }
    return a;
  }

  function drawKill(dt) {
    const { cam, W, rigs } = three, w = W.kill, v = st.kv, bar = Math.floor(clock / BAR), inBar = clock - bar * BAR;
    const kt = v === 'k4' ? k4Tick() : null, on = kt ? kt.on : bar % 2 === 1, h = kt ? kt.h : on ? inBar : -1;   // 自動示範：奇數小節的最響一擊出手，偶數小節站回去；P1 由玩家按
    const ks = v === 'k1' ? 1.58 : 1, hh = on ? h : -1, off = kt && kt.off ? kt.off * 1.3 : 0, hd = kt && on ? kt.hd : h, two = v === 'k2' || v === 'k3';
    // 衛兵
    let gp; w.q.root.rotation.z = 0; w.q.root.rotation.y = 0; w.q.root.position.x = 0;
    if (v === 'k0') { gp = { ...STAND }; const f = on ? .3 * cl(h / .25) + .7 * sm((h - .5) / .35) : 0; w.q.pose(gp); w.q.root.rotation.z = f * 1.5; w.q.root.position.set(0, -f * .2, -1.15); }
    else { const hq = v === 'k3' && on ? (h < .75 ? Math.min(h * 4, .5) : 1.1 + Math.min((h - .75) * 2, .3)) : kt && on ? kt.hg : hh * ks; gp = guardAt(hq); if (kt && kt.turn) gp = { ...STAND, headYaw: kt.turn * 1.25 }; w.q.pose(gp); w.q.root.position.z = (gp.z == null ? -1.15 : gp.z) + off; }
    // 鏡頭
    const c = camAt(v === 'k3' ? 'k2' : v, hh); cam.position.set(c.x, 1.6 + c.y, c.z + off); cam.rotation.set(-.1 + c.pitch, c.yaw, c.roll); cam.fov = c.fov; cam.updateProjectionMatrix();
    three.scene.updateMatrixWorld(true);
    // 雙手
    const A = { mouth: toCam(w.q.head, -.13, -.03, -.17), neck: toCam(w.q.torso, .1, .87, .1), chest: toCam(w.q.torso, .3, .62, .14), back: toCam(w.q.torso, .06, .5, .18), shoulder: toCam(w.q.torso, -.24, .75, .12) };
    const T = TRACK[v === 'k0' ? 'k0' : 'k2'], rdy = v === 'k0' ? RDY0 : RDY, into = on || kt ? 1 : sm((inBar - BEAT) / .5), dur = T.dur / ks;
    for (const r of Object.values(rigs)) r.g.visible = false; const rig = rigs[st.hand]; rig.g.visible = true; rig.light(st.lit);
    for (const k of ['L', 'R']) {
      const base = { roll: 0, wrist: 0, blade: 0, ...rdy[k] };
      let q = on ? (hd < dur + .01 ? handAt(T[k], hd * ks, base, A) : { ...IDLE[k] }) : handAt([{ t: 1, ...base }], into, { roll: 0, wrist: 0, blade: 0, ...IDLE[k] }, A);
      if (!still && !on) q.p = [q.p[0], q.p[1] + Math.sin(clock * 1.7 + (k === 'L' ? .4 : 0)) * .003, q.p[2]];
      rig.set(k, q);
    }
    // 瓶畫帶
    const open = v === 'k3' && on ? sm((h - .06) / .1) * (1 - sm((h - 1.34) / .12)) : 0; three.dim.material.opacity = kt ? (kt.off || 0) * .66 : open * .62;
    if (open > 0) w.h.pose(h < .75 ? HERO.strike : HERO.lower), w.h.root.position.z = (h < .75 ? HERO.strike : HERO.lower).z;
    // 聲音：每一聲落在哪
    if (on && !kt) { const ev = v === 'k0' ? [[0, 'stab'], [.32, 'fall']] : v === 'k1' ? [[0, 'grab'], [.02, 'stab'], [.24, 'slack'], [.5, 'lower']] : [[0, 'grab'], [.02, 'stab'], [.375, 'slack'], [.75, 'lower']];
      for (const [t, n] of ev) if (h >= t && !flags[bar + n]) { flags[bar + n] = 1; Snd.play(n); } }
    $('key').hidden = false; $('key').className = on && h < .25 ? 'hit' : ''; $('key').textContent = on && h < dur ? (two ? (h < .75 ? '第 1 拍：抓住、出刀' : '第 2 拍：放下') : 'E') : 'E';
    if (kt) { $('key').className = k4.s === 'hold' && h < .2 ? 'hit' : ''; $('key').textContent = k4.res || (k4.s === 'hold' ? '下一下鼓：E 放下・R 拖走・Q 逼問' : '等最響的那一下，按 E'); }
    // 逼問問到的位置：隔著牆也看得到的圈
    if (!w.rings) w.rings = [[-4.4, -8], [-6.8, -10.5]].map(([x, z]) => { const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color: C.cream, transparent: true, depthTest: false, side: THREE.DoubleSide });
      const r = new THREE.Mesh(new THREE.RingGeometry(.8, 1, 40), mat); r.rotation.x = -Math.PI / 2; const m = new THREE.Mesh(new THREE.PlaneGeometry(.5, 1.75), mat); m.position.y = .9; r.renderOrder = m.renderOrder = 5; g.add(r, m); g.position.set(x, .03, z); g.userData = { r, mat }; w.G.add(g); return g; });
    const rk = v !== 'k4' ? 0 : k4.s === 'ask' ? sm(((clock - k4.t2) / Math.max(.01, k4.end - k4.t2) - .3) / .2) : cl(k4.askT + 4 - clock);
    w.rings.forEach((g, i) => { g.visible = rk > 0; g.userData.mat.opacity = rk * .7; g.userData.r.scale.setScalar(.8 + .25 * Math.sin(clock * 4 + i)); });
    render(open);
  }
  function render(open) {
    const { R, scene, cam, side, size } = three, [w, hh] = size, band = $('band');
    R.setScissorTest(false); R.setViewport(0, 0, w, hh); R.render(scene, cam);
    band.style.display = open > 0 ? 'block' : 'none';
    if (open > 0) {
      const bh = hh * .64 * open, y = (hh - bh) / 2, H = 2.3, a = w / (hh * .64); band.style.height = (64 * open) + '%'; band.style.top = (50 - 32 * open) + '%';
      side.left = -H * a / 2; side.right = H * a / 2; side.top = H / 2 * open; side.bottom = -H / 2 * open; side.updateProjectionMatrix(); side.position.set(8, 1.07, -.62); side.lookAt(0, 1.07, -.62);
      R.setScissorTest(true); R.setScissor(0, y, w, bh); R.setViewport(0, y, w, bh); R.render(scene, side); R.setScissorTest(false);
    }
  }

  // ---- 手和衛兵同框：只比造型，沒有動作 ----
  function drawHand() {
    const { cam, W, rigs } = three, w = W.kill, s = still ? 0 : Math.sin(clock * .9); three.dim.material.opacity = 0;
    w.q.pose({ ...STAND }); w.q.root.rotation.z = 0; w.q.root.rotation.y = 2.5 + (still ? 0 : Math.sin(clock * .45) * .3); w.q.root.position.set(.95, 0, -1.75);
    cam.position.set(0, 1.6, 0); cam.rotation.set(-.08, 0, 0); cam.fov = 72; cam.updateProjectionMatrix(); three.scene.updateMatrixWorld(true);
    for (const r of Object.values(rigs)) r.g.visible = false; const rig = rigs[st.hand]; rig.g.visible = true; rig.light(st.lit);
    rig.set('L', { p: [-.21, -.1, -.5], curl: .14 + .1 * s, roll: .55 + .5 * s, wrist: .45, yaw: .15 });   // 攤開的手慢慢翻，看得到手背和側面
    rig.set('R', { p: [.12, -.13, -.5], curl: 1, roll: .55 - .25 * s, blade: -.25, wrist: .5, yaw: -.25 });
    $('key').hidden = true; render(0);
  }

  // ---- 屏息 ----
  function drawBreath(dt, rate) {
    const { cam, W, rigs } = three, w = W.breath, v = st.bv, n = +v[1]; three.dim.material.opacity = 0;
    if (!st.manual) { const c = clock % (12 * BEAT); st.hold = c > 3 * BEAT && c < 9.4 * BEAT; }
    const was = holdT > 0; if (st.hold && !gasp) { if (!was) Snd.play('inhale'); holdT += dt; if (holdT >= 6) { gasp = 1.2; Snd.play('gasp'); holdT = 0; st.hold = false; } } else { holdT = Math.max(0, holdT - dt * 3); gasp = Math.max(0, gasp - dt); }
    const held = st.hold && !gasp; holdK += ((held ? 1 : 0) - holdK) * Math.min(1, dt * 9);
    cam.position.set(0, 1.6 - .12 * holdK, 0); cam.rotation.set(-.05, 0, 0); cam.fov = 72; cam.updateProjectionMatrix();
    // 衛兵：A 在前面橫著巡，B 在左邊牆後（只聽得到）
    const walk = (q, i, x, z, face) => { const p = w.ph[i] += dt * rate * 2 * Math.PI / 1.0, s = Math.sin(p); q.pose({ ...STAND, thigh: [.42 * s, -.42 * s], shin: [-.25 * Math.max(0, -s), -.25 * Math.max(0, s)] }); q.root.position.set(x, 0, z); q.root.rotation.y = face;
      const stepN = Math.floor(p / Math.PI); if (q.stepN !== stepN) { q.stepN = stepN; const d = Math.hypot(x, z); Snd.play('step', cl(1.6 - d / 5)); if (n >= 2 && n <= 3 && holdK > .5) { const r = w.rings[w.ri++ % w.rings.length]; r.position.set(x, .03, z); r.userData.t = 0; } } };
    const ta = (clock / 9) % 1, xa = ta < .5 ? -1.6 + 8.2 * ta : 2.5 - 8.2 * (ta - .5); walk(w.a, 0, xa, -5.6, ta < .5 ? -Math.PI / 2 : Math.PI / 2);
    const tb = (clock / 7 + .3) % 1, zb = tb < .5 ? -2 - 9 * tb : -6.5 + 9 * (tb - .5); walk(w.b, 1, -3.7, zb, tb < .5 ? 0 : Math.PI);
    for (const r of w.rings) { r.userData.t += dt * rate; const u = r.userData.t / 1.1; r.visible = u < 1; if (r.visible) { r.scale.setScalar(.35 + 1.25 * u); r.material.opacity = Math.min(1, (1 - u) * 1.6) * (holdK > .3 ? 1 : 0); } }
    // 火：B3 只有火和火星變慢
    fireT += dt * rate * (n === 3 ? 1 - .72 * holdK : 1);
    w.fl.forEach((m, i) => { const s = 1 + .22 * Math.sin(fireT * (11 + i * 3) + i) + .1 * Math.sin(fireT * 23 + i * 2); m.scale.y = s; m.position.y = m.userData.h * s / 2 - .1; });
    w.sp.forEach(m => { const u = (fireT * .45 + m.userData.o) % 1; m.position.set(-.14 - .05 * Math.sin(u * 9 + m.userData.o * 20), .2 + u * 1.3, .2 * Math.sin(m.userData.o * 40 + u * 3)); m.visible = u < .9; });
    three.scene.updateMatrixWorld(true);
    // 雙手
    for (const r of Object.values(rigs)) r.g.visible = false; const rig = rigs[st.hand]; rig.g.visible = true; rig.light(st.lit);
    const k = n >= 1 ? sm(holdK) : 0, mix = (a, b) => a + (b - a) * k, bob = still ? 0 : Math.sin(clock * 1.7) * .003 * (1 - holdK);
    rig.set('L', { p: [mix(-.27, .015), mix(-.3, -.175) + bob, mix(-.6, -.27)], curl: mix(.55, .3), roll: mix(0, -.35), wrist: mix(0, 1.15), yaw: mix(0, -.5) });
    rig.set('R', { p: [.27, mix(-.3, -.4) + bob, mix(-.6, -.5)], curl: 1, blade: mix(0, .5) });
    // 收邊的圈、褪色、六格
    const ring = $('ring'), left = Math.max(0, 6 - holdT), sz = n >= 1 ? 150 - holdK * (54 + 5 * Math.floor(holdT)) : 150; ring.style.display = n >= 1 && holdK > .02 ? 'block' : 'none';
    ring.style.width = sz * .82 + '%'; ring.style.height = sz * 1.05 + '%'; ring.style.borderColor = left < 1.6 ? '#b02a1e' : '#e6dcc4';
    $('c').style.filter = n === 3 ? `saturate(${1 - .85 * holdK}) contrast(${1 + .12 * holdK})` : 'none';
    [...$('cells').children].forEach((b, i) => { b.className = i < Math.ceil(left - 1e-6) ? 'f' : ''; }); $('cells').classList.toggle('low', left < 1.6); $('cells').classList.toggle('on', held);
    Snd.fire(true); mixTo(holdK, n === 0 ? 'now' : n === 4 ? 'slow' : 'chest', rate);
    $('key').hidden = true; render(0);
  }

  function mixTo(k, mode, r) { const key = Math.round(k * 40) + mode + Math.round(r * 20); if (key !== mixKey) { mixKey = key; Snd.focus(k, mode, r); } }
  function step(dt) {
    const slowW = st.mode === 'breath' && st.bv === 'b4' ? 1 - .5 * holdK : 1, rate = (st.slow ? .3 : 1) * slowW; dt = Math.min(.05, dt);
    clock += dt * rate; const b = Math.floor(clock / BEAT);
    if (b !== lastBeat) { lastBeat = b; Snd.play('drum', b % 4 === 0); [...$('beat').children].forEach((d, j) => d.className = j === b % 4 ? 'on' : ''); }
    for (const k in three.W) three.W[k].G.visible = k === (st.mode === 'hand' ? 'kill' : st.mode);
    if (st.mode === 'kill') { $('ring').style.display = 'none'; $('c').style.filter = 'none'; Snd.fire(false); mixTo(0, 'now', 1); drawKill(dt * rate); } else if (st.mode === 'hand') { $('ring').style.display = 'none'; $('c').style.filter = 'none'; Snd.fire(false); mixTo(0, 'now', 1); drawHand(); } else drawBreath(dt, rate);
  }
  for (let i = 0; i < 6; i++) $('cells').appendChild(document.createElement('b'));
  ui();
  if (!window.THREE) $('wait').textContent = '3D 元件沒載入，請重新整理這一頁。';
  else try {
    build(); $('wait').remove(); let last = performance.now();
    const loop = t => { const dt = (t - last) / 1000; last = t; if (!document.hidden && !window.KB_FREEZE) step(dt); requestAnimationFrame(loop); }; requestAnimationFrame(loop);
    window.KB = { st, ui, act, k4, now: () => clock, show(o, t) { window.KB_FREEZE = true; Object.assign(st, o); ui(); if (st.mode === 'hand') { clock = t; lastBeat = Math.floor(clock / BEAT); step(0); } else if (st.mode === 'kill') { clock = BAR + t; lastBeat = Math.floor(clock / BEAT); flags = {}; step(0); } else { st.manual = true; holdK = o.hold ? 1 : 0; holdT = o.holdT || 0; clock = t; lastBeat = Math.floor(clock / BEAT); step(0); step(0); } } };   // 自動截圖用
  } catch (e) { const w = $('wait'); if (w) w.textContent = '這個瀏覽器開不了 3D 畫面。'; console.error(e); }
}
