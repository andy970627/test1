// 新功能檔：走不完的階梯【原創】試驗場（12/28，規則角色）。約定：docs/process/architecture.md 第 6 節。只在 ?stairs=1 開，沒帶參數完全不動。
//   一道往上的階梯，怎麼走都是同一扇門；只有在最響的那一下（掩護窗，game.cycle.blind）跨過門檻才走得出去。往下走也一樣走不完。
//   12/29：?stairs=2 是第二種樣子「輪迴樓梯」，形狀與畫面在 feat-stairs-loop.js；判門檻、鼓、按鍵、面板兩種共用這一份。
//   依據：docs/design/2026-12-27-無限加速能不能當玩法.md 第 8.3、10.3 節。奧德賽與特洛伊故事裡沒有這一段。
//   做法：不傳送玩家。每一段階梯的形狀、石縫、火光完全相同，畫面只把前後幾段接在玩家身邊，位置一直往前加，所以沒有「跳回去」那一刻。
//   最響一擊的時間一律讀 game.cycle（blind、blindFrom），這裡不寫死幾秒；之後改一圈長度或節奏核心，這份不用改。
//   鼓：每白走一段，催促層（game.drive）墊高一階，只升不降，走出去才放掉。只在規則算完之後改這個欄位，任何判定都不讀它。
//   上半是純邏輯（Node 測試 stairs-1228.test.js 直接 require），下半是畫面。
(function (root) {
  'use strict';
  // ---------- 形狀（公尺）：一段＝平台＋階梯，P 長、H 高 ----------
  const G = { LAND: 2.1, TREAD: 0.45, RISE: 0.17, N: 14, W: 3.4, SIDE: 0.3, CELLS: 100, START: 40, TOP: 5.2 };
  G.P = G.LAND + G.N * G.TREAD; G.H = G.N * G.RISE;
  const C = {
    GRACE_AFTER: 0.35,    // 掩護窗關上後幾秒內跨過還算（窗裡起腳、腳落下時窗剛關）【假設】
    GRACE_BEFORE: 0.12,   // 差一點點就到最響一擊，也算【假設】
    DRIVE_STEP: 0.14, DRIVE_MAX: 1,   // 每白走一段，催促層墊高多少【假設】
  };
  G.X0 = G.START * G.P - 3;               // 起點在第一扇門前 5 公尺（開局那一刻就是最響一擊，離門太近會碰巧一步走出去）
  /** 鏡頭用的地面高度：起點那一段的平台是 0，階梯當成斜坡（一階一階抬鏡頭會晃，容易暈）。 */
  function floorAt(x) {
    const n = Math.floor(x / G.P), u = x - n * G.P;
    return (n - G.START) * G.H + (u <= G.LAND ? 0 : (u - G.LAND) / (G.P - G.LAND) * G.H);
  }
  /** 第 n 段的門檻在哪個 x（平台走到底、第一階之前）。 */
  const doorX = (n) => n * G.P + G.LAND;
  /** 過了幾道門檻。 */
  const doorsPassed = (x) => Math.floor((x - G.LAND) / G.P) + 1;

  function makeLevel() {
    const w = G.CELLS * G.P, x0 = G.X0;
    return {
      size: { w, h: G.W },
      walls: [
        { x0: -1, z0: -1, x1: w + 1, z1: G.SIDE, name: '階梯左牆' }, { x0: -1, z0: G.W - G.SIDE, x1: w + 1, z1: G.W + 1, name: '階梯右牆' },
        { x0: -1, z0: 0, x1: 0, z1: G.W, name: '階梯底' }, { x0: w, z0: 0, x1: w + 1, z1: G.W, name: '階梯頂' },
      ],
      shadows: [], guards: [], fires: [],
      zones: [
        { id: 0, name: '開場', start: { x: x0, z: G.W / 2, yaw: -Math.PI / 2 } },
        { id: 1, name: '走不完的階梯', start: { x: x0, z: G.W / 2, yaw: -Math.PI / 2 }, area: { x0: 0, x1: w, z0: 0, z1: G.W }, fires: [] },
      ],
    };
  }

  /** 直階梯的形狀：跨過幾扇門、鏡頭地面高度、走出去後能站的範圍。 */
  const straight = {
    passed: (pl) => doorsPassed(pl.x),
    floor: (pl, st) => floorAt(st.out ? Math.min(pl.x, terraceX(st.out.door) + G.LAND) : pl.x),
    hold(pl, st) {                                                   // 最上面是露台，走到矮牆為止；回頭最多回到那扇門
      const end = terraceX(st.out.door) + TER.LEN - 1.7, back = doorX(st.out.door) + 0.05;
      if (pl.x > end) { pl.x = end; pl.slide = null; } else if (pl.x < back) { pl.x = back; pl.slide = null; }
    },
  };
  /**
   * 接到一局上：包住 game.step，規則照常先跑，再判門檻。回傳的狀態畫面每幀讀。
   *   opts.shape：階梯的形狀（預設直的；輪迴樓梯傳自己的）；opts.dashOnly：只認大衝；opts.rise：鼓越走越急（預設開）。
   */
  function attach(game, opts) {
    opts = opts || {}; const shape = opts.shape || straight;
    const st = {
      dashOnly: !!opts.dashOnly, rise: opts.rise !== false,
      laps: 0, tries: [], last: null, out: null, up: 0, steps: 0, t0: null, floor: 0,
    };
    let prev = shape.passed(game.player), lastBlind = -1e9, lastHit = null, wasBlind = false;
    const orig = game.step.stairsBase || game.step;                  // 同一局再接一次（從這一區重來）：先拆掉上一次包的，不然露台的範圍和催急的鼓會留著
    const step = game.step = function (t, inp) {
      const pl = game.player, n0 = game.out.length, r = orig.call(game, t, inp), c = game.cycle;
      if (st.t0 == null) st.t0 = t;
      const fresh = game.out.slice(Math.min(n0, game.out.length));
      const dashed = fresh.some((e) => e.type === 'sfx' && e.a === 'dash');
      for (const e of fresh) if (e.type === 'sfx' && (e.a === 'step_masked' || e.a === 'step_loud')) st.steps++;
      if (c.blind) { lastBlind = t; if (!wasBlind) lastHit = c.blindFrom; }
      wasBlind = c.blind;
      const now = shape.passed(pl);
      if (now > prev && !st.out) {
        const lead = c.blind ? 0 : c.blindFrom - t;
        const inWin = c.blind || t - lastBlind <= C.GRACE_AFTER + 1e-9 || (lead >= 0 && lead <= C.GRACE_BEFORE + 1e-9) || dashed;   // 大衝規則自己只准在最響一擊
        const ok = inWin && (!st.dashOnly || dashed);
        const late = lastHit == null ? Infinity : t - lastHit;       // 離上一次、下一次最響一擊幾秒，取近的：正＝晚了、負＝早了
        const err = c.blind || late <= lead ? late : -lead;
        st.last = { t, ok, err, by: dashed ? 'dash' : 'step', door: now - 1, inWin };
        st.tries.push(st.last);
        if (ok) st.out = { t, door: now - 1, laps: st.laps, secs: t - st.t0 };
        else { st.laps++; if (st.rise) st.up = Math.min(C.DRIVE_MAX, st.up + C.DRIVE_STEP); }
      }
      prev = now;
      if (st.out) shape.hold(pl, st);
      if (!st.rise || st.out) st.up = 0;
      if (st.up > 0 && Number.isFinite(game.drive)) game.drive = Math.min(1, Math.max(game.drive, (game.T.DRIVE_MIN || 0) + st.up));
      pl.floorY = st.floor = shape.floor(pl, st, t);
      return r;
    };
    step.stairsBase = orig;
    return st;
  }
  const TER = { LEN: 6.5 };
  const terraceX = (door) => (door + 1) * G.P;

  const core = { G, C, TER, floorAt, doorX, doorsPassed, terraceX, makeLevel, attach };
  if (typeof module === 'object' && module.exports) { module.exports = core; return; }
  root.TroyStairs = core;
  const Q = root.TROY_Q;
  const loop = Q && Q.get('stairs') === '2' ? root.TroyStairsLoop : null;   // 輪迴樓梯
  if (!Q || (Q.get('stairs') !== '1' && !loop)) return;

  // ---------- 開關：換成階梯地圖，關掉用不到的部分（只改這一頁的參數，網址帶了就照網址） ----------
  root.TroyLevelFinal = (loop || core).makeLevel();
  for (const [k, v] of [['story', '0'], ['horse', '0'], ['ground', '0'], ['calib', '0']]) if (!Q.has(k)) Q.set(k, v);

  const TF = root.TroyFeatures = root.TroyFeatures || {};
  const COL = { wall: 0xe2682a, floor: 0xd05a24, wood: 0xb04a1e, line: 0x120804, cream: 0xe6dcc4, sky: 0x060403, dark: 0x0c0604 };   // 陶瓶畫色票（index.html A3）
  const LINES = {   // 字句暫定，待使用者確認
    2: '又是同一扇門，同一只破罐子。',
    3: '鼓最響的那一下，跨過門檻。',
    out: '你走出來了。',
    outLoop: '你走出來了，他們還在往上爬。',
  };
  TF.stairs = {
    init(host) {
      let st = null, THREE = null, built = null, game = null, worldG = null, outK = 0, inK = 0, fill = 0, said = 0, textT = 0, live = false, panelOn = Q.get('clean') !== '1';
      const shape = loop ? loop.makeShape() : null;
      const opt = { shape, dashOnly: Q.get('stairsby') === 'dash', rise: Q.get('stairsrise') !== '0' };

      // 火光自己算（每段一支火把，公式只看「在這一段的哪裡」），不用遊戲的火源挑選，免得換燈時亮度跳一下
      const VS = 'varying vec3 vL; varying vec3 vN; varying vec3 vW; varying vec3 vC; attribute vec3 color;'
        + 'void main(){ vL = position; vN = normal; vC = color; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
      const f = (x) => x.toFixed(5);
      const FS = [
        'varying vec3 vL; varying vec3 vN; varying vec3 vW; varying vec3 vC; uniform float uK; uniform vec3 uSky; uniform vec3 uLine;',
        'float ln(float d, float w){ float a = max(fwidth(d), 1e-5); return 1.0 - smoothstep(w, w + a, abs(d)); }',
        'void main(){',
        '  vec3 n = normalize(vN); float li = 0.0;',
        '  for (int i = -1; i <= 1; i++) {',
        '    vec3 q = vec3(' + f(G.LAND * 0.45) + ', 2.25, ' + f(G.W - 0.55) + ') + float(i) * vec3(' + f(G.P) + ', ' + f(G.H) + ', 0.0) - vL;',
        '    float d2 = dot(q, q); li += (0.25 + 0.75 * max(dot(n, normalize(q)), 0.0)) * 2.6 / (1.0 + d2 * 0.42);',
        '  }',
        '  float s = mix(0.55 * smoothstep(0.10, 0.46, li), 1.0, smoothstep(0.65, 0.95, li)) + 0.09;',   // 分階同 G2：黑→半亮→全亮
        '  vec3 col = vC * min(s, 1.0); float k = 0.0;',
        '  if (abs(n.y) < 0.5) {',                                                                   // 直立面：錯縫石塊。一層高 H/6、一塊長 P/10，段和段接得上
        '    if (vC.r > 0.7) { float u = abs(n.x) > abs(n.z) ? vL.z / 0.84 : vL.x / ' + f(G.P / 10) + '; float r = vL.y / ' + f(G.H / 6) + ';',
        '      float c = u + 0.5 * mod(floor(r), 2.0); vec2 e = vec2(abs(fract(r + 0.5) - 0.5), abs(fract(c + 0.5) - 0.5)); vec2 fw = max(vec2(fwidth(r), fwidth(u)), vec2(1e-5));',
        '      vec2 l = 1.0 - smoothstep(fw * 0.7, fw * 1.7, e); k = max(l.x, l.y) * (1.0 - smoothstep(0.06, 0.14, max(fw.x, fw.y))); }',
        '  } else if (vL.x > ' + f(G.LAND) + ' - 0.001 && vC.r > 0.7) {',                              // 階面：每階前緣一條黑線
        '    float a = (vL.x - ' + f(G.LAND) + ') / ' + f(G.TREAD) + '; float g = fract(a); k = 1.0 - smoothstep(0.05, 0.05 + max(fwidth(a), 1e-4), g); k *= 1.0 - smoothstep(0.25, 0.6, fwidth(a)); }',
        '  col = mix(col, uLine, k);',
        '  float d = distance(vW, cameraPosition); col = mix(uSky, col, (1.0 - smoothstep(9.0, 25.0, d)) * uK);',   // 遠處沉進黑裡：看不到頂，也看不到底
        '  gl_FragColor = vec4(col, 1.0); }',
      ].join('\n');

      const build = () => {
        if (built) return built;
        const v = host.view(); THREE = v.THREE;
        const mat = () => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, extensions: { derivatives: true }, uniforms: { uK: { value: 1 }, uSky: { value: new THREE.Color(COL.sky) }, uLine: { value: new THREE.Color(COL.line) } } });
        const rgb = (h) => new THREE.Color(h);
        const merge = (parts) => {            // [geometry, 顏色] → 一個帶頂點色的幾何體
          const pos = [], nor = [], col = [];
          for (const [g0, h] of parts) {
            const g = g0.index ? g0.toNonIndexed() : g0, c = rgb(h), p = g.attributes.position.array, q = g.attributes.normal.array;
            for (let i = 0; i < p.length; i++) { pos.push(p[i]); nor.push(q[i]); }
            for (let i = 0; i < p.length / 3; i++) col.push(c.r, c.g, c.b);
          }
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
          return g;
        };
        const bx = (x0, x1, y0, y1, z0, z1) => { const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); return g; };
        const jarG = () => { const g = new THREE.LatheGeometry([[0.05, 0], [0.13, 0.03], [0.25, 0.22], [0.27, 0.36], [0.2, 0.52], [0.1, 0.6], [0.1, 0.72], [0.15, 0.75]].map((q) => new THREE.Vector2(q[0], q[1])), 10); g.rotateZ(-1.32); g.rotateY(0.5); return g; };
        const flameG = [[0xf0a85a, 0.2, 0.62, -0.09], [0xd8602a, 0.17, 0.52, 0.08], [0xffd890, 0.1, 0.36, 0]].map(([c, r, h, o]) => { const g = new THREE.ConeGeometry(r * 0.6, h * 0.7, 6); g.translate(o * 0.6, h * 0.35, 0); return [g, new THREE.MeshBasicMaterial({ color: c, fog: false, transparent: true })]; });
        const flameAt = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); for (const [q, m] of flameG) g.add(new THREE.Mesh(q, m.clone())); parent.add(g); return g; };
        const cityAt = () => {                // 露台外的城市：一片矮屋頂
          const cityM = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, transparent: true, opacity: 0 }), winM = new THREE.MeshBasicMaterial({ color: 0xd8602a, fog: false, transparent: true, opacity: 0 });
          let sd = 71; const rnd = (a, b) => { sd = sd * 16807 % 2147483647; return a + (b - a) * sd / 2147483647; };
          const hs = [], ws = [];
          for (let i = 0; i < 70; i++) {
            const x = rnd(18, 75), z = rnd(-55, 55), w = rnd(4, 9), h = -rnd(1.5, 7) + x * 0.03;
            const far = (x - 18) / 57;                    // 近的牆面亮一點、遠的沉進夜色；屋頂一層淺邊，才看得出是一間一間屋子
            hs.push([bx(x, x + w, -30, h, z, z + w), far < 0.35 ? 0x3a1c0e : far < 0.7 ? 0x2a140a : 0x1c0d07], [bx(x - 0.15, x + w + 0.15, h, h + 0.22, z - 0.15, z + w + 0.15), far < 0.5 ? 0x6e3216 : 0x40200f]);
            if (rnd(0, 1) < 0.35) ws.push([bx(x - 0.05, x, h - 1.5, h - 0.8, z + w * 0.4, z + w * 0.4 + 0.5), COL.dark]);
          }
          const g = new THREE.Group(); g.add(new THREE.Mesh(merge(hs), cityM), new THREE.Mesh(merge(ws), winM));
          return { g, fade(k) { cityM.opacity = winM.opacity = k; } };
        };
        if (loop) return (built = { loop: loop.build({ THREE, merge, bx, flameAt, COL, group: host.group, jar: jarG, plain: () => { const m = mat(); m.uniforms.uK.value = 0; return m; }, city: cityAt }) });
        const L = G.LAND, W = G.W, P = G.P, H = G.H, top = G.TOP;
        // 一段階梯
        const parts = [[bx(0, L, -1, 0, 0, W), COL.floor]];
        for (let i = 0; i < G.N; i++) parts.push([bx(L + i * G.TREAD, L + (i + 1) * G.TREAD, i * G.RISE - 1, (i + 1) * G.RISE, 0, W), COL.floor]);
        for (const [z0, z1] of [[-0.6, 0], [W, W + 0.6]]) {
          parts.push([bx(0, L, -1, top, z0, z1), COL.wall]);
          for (let i = 0; i < 2; i++) parts.push([bx(L + (P - L) * i / 2, L + (P - L) * (i + 1) / 2, H * i / 2 - 1, top + H * (i + 1) / 2, z0, z1), COL.wall]);
        }
        // 門：兩根門柱、一道門楣，外圈黑邊
        const dx0 = L - 0.22, dx1 = L + 0.02;
        for (const [z0, z1] of [[0, G.SIDE], [W - G.SIDE, W]]) parts.push([bx(dx0, dx1, 0, 2.75, z0, z1), COL.wood]);
        parts.push([bx(dx0 - 0.06, dx1 + 0.04, 2.75, 3.2, 0, W), COL.wood], [bx(dx0 - 0.08, dx1 + 0.06, 3.2, 3.27, 0, W), COL.line], [bx(dx0 - 0.08, dx1 + 0.06, 2.72, 2.76, 0, W), COL.line]);
        // 火把：桿＋托架，插在右牆
        const tx = L * 0.45, tz = W - 0.18;
        const pole = new THREE.CylinderGeometry(0.035, 0.03, 0.75, 6); pole.rotateX(-0.35); pole.translate(tx, 1.72, tz - 0.12); parts.push([pole, COL.dark]);
        // 左牆角的破罐子：每一段都是同一只，認得出又走回來了
        const jar = jarG(); jar.translate(0.62, 0.26, 0.55); parts.push([jar, COL.wood]);
        for (const [x, z, s, r] of [[1.35, 0.42, 0.16, 0.4], [1.52, 0.7, 0.1, 1.2], [1.18, 0.86, 0.12, 2.1]]) { const g = new THREE.BoxGeometry(s, 0.035, s * 0.7); g.rotateY(r); g.translate(x, 0.02, z); parts.push([g, COL.wood]); }
        const cellG = merge(parts), mS = mat(), mCut = mat(), mTer = mat(); mTer.uniforms.uK.value = 0;
        const lineM = new THREE.MeshBasicMaterial({ color: COL.cream, transparent: true, opacity: 0.25, fog: false });
        const cells = [];
        for (let i = 0; i < 9; i++) {
          const g = new THREE.Group(), m = new THREE.Mesh(cellG, mS); g.add(m);
          const fl = flameAt(g, tx, 2.08, tz - 0.26);
          // 門檻線：從兩邊往中間補滿，補滿＝最響的那一下
          const sill = [0, 1].map((k) => { const q = new THREE.PlaneGeometry(0.07, 1); q.rotateX(-Math.PI / 2); q.translate(0, 0, k ? -0.5 : 0.5); const s = new THREE.Mesh(q, lineM); s.position.set(L - 0.02, 0.012, k ? W - G.SIDE : G.SIDE); g.add(s); return s; });
          const jamb = [0, 1].map((k) => { const s = new THREE.Mesh(new THREE.PlaneGeometry(0.035, 2.7), lineM); s.rotation.y = -Math.PI / 2; s.position.set(dx0 - 0.006, 1.36, k ? W - G.SIDE - 0.02 : G.SIDE + 0.02); g.add(s); return s; });
          host.group.add(g); cells.push({ g, m, fl, sill, jamb, n: null });
        }
        // 露台：走出去才看得到
        const T = TER.LEN, ter = new THREE.Group();
        const tp = [[bx(0, T, -1, 0, -0.6, W + 0.6), COL.floor], [bx(0, T, 0, 1.0, -0.6, -0.25), COL.wall], [bx(0, T, 0, 1.0, W + 0.25, W + 0.6), COL.wall], [bx(T - 0.35, T, 0, 1.0, -0.6, W + 0.6), COL.wall], [bx(T - 0.4, T + 0.05, 1.0, 1.1, -0.65, W + 0.65), COL.wood]];
        ter.add(new THREE.Mesh(merge(tp), mTer));
        const city = cityAt(); ter.add(city.g);
        ter.visible = false; host.group.add(ter);
        built = { mS, mCut, mTer, cells, ter, lineM, city };
        return built;
      };

      // ---------- 字與面板 ----------
      const el = document.createElement('div'), pn = document.createElement('div');
      el.style.cssText = 'position:absolute;left:50%;bottom:21%;transform:translateX(-50%);max-width:80vw;padding:10px 22px;background:rgba(12,6,4,.9);border:1px solid rgba(230,220,196,.5);color:#F2ECDD;font:500 24px/1.5 var(--text,sans-serif);text-align:center;opacity:0;transition:opacity .6s';
      pn.style.cssText = 'position:absolute;right:16px;top:64px;width:300px;padding:12px 14px;background:rgba(12,6,4,.9);border:1px solid rgba(230,220,196,.35);color:#F2ECDD;font:400 15px/1.65 var(--text,sans-serif);white-space:pre-line';
      pn.hidden = true;
      host.layer.appendChild(el); host.layer.appendChild(pn);
      const say = (s, sec) => { el.textContent = s; el.style.opacity = 1; textT = sec; };
      const sec1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : '—');
      const panel = () => {
        const c = game.cycle, L = st.last, lead = c.blind ? 0 : c.blindFrom - game.time;
        const res = !L ? '還沒跨過' : L.ok ? '走出去了' : st.dashOnly && L.inWin ? '時機對，但這個跨法只認大衝' : (L.err < 0 ? '早了 ' : '晚了 ') + sec1(Math.abs(L.err)) + ' 秒';
        pn.textContent = [
          '試驗場：' + (loop ? '輪迴樓梯' : '走不完的階梯'),
          st.out ? '走出來了：白走 ' + st.out.laps + ' 段，花 ' + Math.round(st.out.secs) + ' 秒' : '白走了 ' + st.laps + ' 段',
          '上次跨門：' + res,
          '下一次最響：' + (c.blind ? '就是現在' : sec1(lead) + ' 秒後') + '（一圈 ' + sec1(c.T) + ' 秒）',
          '鼓催得多急：' + (Number.isFinite(game.drive) ? Math.round(game.drive * 100) + '%' : '關'),
          '',
          '[1] 跨法：' + (st.dashOnly ? '只認大衝' : '踩步、大衝都算'),
          '[2] 越走越急：' + (st.rise ? '開' : '關'),
          '[3] 收起這塊　[4] 從頭來',
        ].join('\n');
      };
      const restart = () => {                       // 站回起點，圈數歸零（鼓照走）
        const s = game.level.zones[1].start, V = root.TroyDebug && root.TroyDebug.V;
        const keep = { shape, dashOnly: st.dashOnly, rise: st.rise };
        game.player.x = s.x; game.player.z = s.z; game.player.slide = null; if (loop) { shape.reset(); if (built) built.loop.reset(); }
        st = attach(game, keep); outK = inK = 0; said = 0; hush();
        if (V) { V.yaw = s.yaw; V.pitch = -0.02; V.snap = true; V.eye = 1.62 + (shape || straight).floor(game.player, st, 0); }
      };
      const hush = () => { textT = 0; el.style.transition = 'none'; el.style.opacity = 0; void el.offsetWidth; el.style.transition = 'opacity .6s'; };   // 重來、回開場：上一局的字馬上收掉
      root.addEventListener('keydown', (e) => {
        if (!st || !live || e.repeat || !game || game.phase !== 'play' || e.ctrlKey || e.metaKey) return;
        if (e.code === 'Digit1') st.dashOnly = opt.dashOnly = !st.dashOnly;
        else if (e.code === 'Digit2') st.rise = opt.rise = !st.rise;
        else if (e.code === 'Digit3') panelOn = !panelOn;
        else if (e.code === 'Digit4') restart();
      });

      return {
        start(g) {
          game = g; hush(); if (loop) { shape.reset(); if (built) built.loop.reset(); } st = attach(g, opt); outK = inK = 0; said = 0; worldG = null; root.TroyStairs.state = () => st;
          const V = root.TroyDebug && root.TroyDebug.V; if (V) { V.pitch = -0.02; V.eye = 1.62 + (shape || straight).floor(g.player, st, 0); }
        },
        menu() { live = false; hush(); pn.hidden = true; },
        view({ dt, playing }) {
          live = !!playing; el.style.visibility = playing ? 'visible' : 'hidden';                    // 暫停、失敗、回開場時：字不蓋選單，數字鍵沒作用
          if (!st || !game) return;
          const B = build(), v = host.view(), P = game.player, c = game.cycle, dtt = Math.min(dt, 0.1);
          // 原本的地圖（平地、遠景屋子）整個不畫
          if (!worldG || worldG.parent !== v.scene) worldG = v.scene.children.find((o) => o.isGroup && o.children.some((q) => q.isHemisphereLight));
          if (worldG) worldG.visible = false;
          const cx = v.camera.position.x, n0 = Math.floor(cx / G.P);
          if (st.out) { outK = Math.min(1, outK + dtt / 0.9); if (outK >= 1) inK = Math.min(1, inK + dtt / 1.2); }
          // 門檻線：離最響一擊 3 秒內從兩邊補滿；過了慢慢退（一圈一次，不閃）
          const lead = c.blind ? 0 : c.blindFrom - (game.time || 0);
          const want = st.out ? 0 : c.blind ? 1 : Math.max(0, 1 - lead / Math.min(3, c.T * 0.5));
          fill = want > fill ? want : Math.max(want, fill - dtt * 1.2);
          const t = performance.now() / 1000, calm = host.reduced();
          if (loop) B.loop.update({ st, cam: v.camera, outK, inK, fill, dt: dtt, t, calm, V: root.TroyDebug && root.TroyDebug.V, shape });
          else {
            const cut = st.out ? st.out.door + 1 : Infinity;
            B.mCut.uniforms.uK.value = 1 - outK; B.mTer.uniforms.uK.value = inK; B.city.fade(inK);
            B.ter.visible = inK > 0; if (st.out) B.ter.position.set(cut * G.P, (cut - G.START) * G.H, 0);
            B.lineM.opacity = 0.22 + 0.7 * fill;
            const len = Math.max(0.12, fill) * (G.W / 2 - G.SIDE);
            B.cells.forEach((q, i) => {
              const n = n0 - 4 + i, gone = n >= cut;
              q.g.visible = !(gone && outK >= 1); if (!q.g.visible) return;
              if (q.n !== n) { q.n = n; q.g.position.set(n * G.P, (n - G.START) * G.H, 0); }
              q.m.material = gone ? B.mCut : B.mS;
              const far = Math.abs(n * G.P + 1 - cx), k = Math.max(0, Math.min(1, (25 - far) / 14)) * (gone ? 1 - outK : 1);
              q.fl.visible = k > 0.01; q.fl.children.forEach((m) => { m.material.opacity = k; });
              q.fl.scale.set(1, calm ? 1 : 1 + 0.07 * Math.sin(t * 3.1) + 0.04 * Math.sin(t * 5.3), 1); q.fl.rotation.y = 0.4;
              q.sill.forEach((s) => { s.scale.z = len; s.visible = far < 14; }); q.jamb.forEach((s) => { s.visible = far < 14 && !gone; });
            });
          }
          // 字：白走兩段、三段各說一次；走出來說一次
          if (playing) {
            if (textT > 0 && (textT -= dtt) <= 0) el.style.opacity = 0;
            if (st.out && said < 99) { if (inK >= 1) { said = 99; say(loop ? LINES.outLoop : LINES.out, 5); } }
            else if (!st.out && st.laps >= 3 && said < 3) { said = 3; say(LINES[3], 7); }
            else if (!st.out && st.laps === 2 && said < 2) { said = 2; say(LINES[2], 4.5); }
          }
          pn.hidden = !panelOn || !playing; if (!pn.hidden) panel();
          if (P) root.TroyStairs.view = { cells: loop ? 0 : B.cells.filter((q) => q.g.visible).length, outK, inK, fill };
        },
      };
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
