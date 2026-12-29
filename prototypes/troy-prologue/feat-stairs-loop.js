// 新功能檔：輪迴樓梯【原創】（12/29，規則角色；使用者選「甲＋乙」）。走不完的階梯的第二種樣子，只在 ?stairs=2 開。
//   甲：四段樓梯繞著天井轉，每轉一個角是同一扇門、同一只破罐子。位置真的在繞圈，只有高度一直往上加，所以沒有傳送、沒有「跳回去」那一刻。
//   乙：走出來之後回頭，看到整圈樓梯掛在夜空裡，首尾相接、永遠往上（潘洛斯階梯：只有從一個方向看才接得起來的錯覺）。
//   判門檻、鼓、按鍵、面板全在 feat-stairs.js，這裡只給「形狀」和「畫面」。這個檔要比 feat-stairs.js 先載入。
(function (root) {
  'use strict';
  // ---------- 形狀（公尺）。IN／OUT＝天井邊、外牆離中心多遠；一個轉角到下一個轉角走 8.4 公尺，和直階梯一段一樣長 ----------
  const L = { IN: 2.8, OUT: 5.6, N: 14, RISE: 0.17, START: 40, C: 7, FADE: 0.9 };
  L.H = L.N * L.RISE; L.TREAD = 2 * L.IN / L.N; L.LAP = 4 * L.H;
  const mod4 = (n) => ((n % 4) + 4) % 4;
  /** 第 n 段自己的座標 → 地圖座標（每段順時針轉 90 度）。段裡：x 是往前走，z 從 -OUT（外牆）到 -IN（天井邊）。 */
  const turn = (n, x, z) => { const s = mod4(n); return s === 0 ? [x, z] : s === 1 ? [-z, x] : s === 2 ? [-x, -z] : [z, -x]; };
  const toMap = (n, x, z) => { const p = turn(n, x, z); return { x: p[0] + L.C, z: p[1] + L.C }; };
  const toCell = (n, mx, mz) => { const p = turn(-n, mx - L.C, mz - L.C); return { x: p[0], z: p[1] }; };
  /** 在哪一段（0～3）：從這扇門到下一扇門之間，含一段樓梯和它走到底的轉角。 */
  function sideOf(mx, mz) { for (let s = 0; s < 4; s++) { const q = toCell(s, mx, mz); if (q.x >= -L.IN && q.z < -L.IN + 1e-6) return s; } return null; }
  const yawOf = (n) => -(n - 39) * Math.PI / 2;
  const startAt = toMap(L.START - 1, 0.6, -(L.IN + L.OUT) / 2);          // 離第一扇門約 5 公尺，和直階梯相同

  function makeLevel() {
    const w = 2 * L.C, a = L.C - L.OUT, b = L.C + L.OUT, z = { x: startAt.x, z: startAt.z, yaw: yawOf(L.START - 1) };
    return {
      size: { w, h: w },
      walls: [
        { x0: -1, z0: -1, x1: w + 1, z1: a, name: '外牆北' }, { x0: -1, z0: b, x1: w + 1, z1: w + 1, name: '外牆南' },
        { x0: -1, z0: a, x1: a, z1: b, name: '外牆西' }, { x0: b, z0: a, x1: w + 1, z1: b, name: '外牆東' },
        { x0: L.C - L.IN, z0: L.C - L.IN, x1: L.C + L.IN, z1: L.C + L.IN, name: '天井' },
      ],
      shadows: [], guards: [], fires: [],
      zones: [{ id: 0, name: '開場', start: z }, { id: 1, name: '輪迴樓梯', start: Object.assign({}, z), area: { x0: 0, x1: w, z0: 0, z1: w }, fires: [] }],
    };
  }
  /** 給 feat-stairs.js 的 attach 用：跨過幾扇門、鏡頭地面高度、走出去後能站的範圍。n 是一路累加的段數。 */
  function makeShape() {
    let n = L.START - 1;
    const h = (x) => Math.min(1, Math.max(0, (x + L.IN) / (2 * L.IN))) * L.H;
    return {
      get n() { return n; },
      reset() { n = L.START - 1; },
      passed(pl) { const s = sideOf(pl.x, pl.z); if (s != null) { const d = mod4(s - n); n += d === 3 ? -1 : d === 1 ? 1 : 0; } return n + 1; },
      floor(pl, st, t) {
        const y = (n - L.START) * L.H + h(toCell(n, pl.x, pl.z).x);
        if (!st.out) return y;
        const k = Math.min(1, (t - st.out.t) / L.FADE); return y + ((st.out.door - L.START) * L.H - y) * k * k;   // 畫面轉黑的同時踩平：露台和那扇門同高
      },
      hold(pl, st) {                                                      // 露台：原本那段樓梯的位置，前後夾住
        const q = toCell(st.out.door, pl.x, pl.z), x = Math.min(L.OUT - 1.4, Math.max(-L.IN + 0.05, q.x)), z = Math.min(-L.IN - 0.3, q.z);
        if (x !== q.x || z !== q.z) { const p = toMap(st.out.door, x, z); pl.x = p.x; pl.z = p.z; pl.slide = null; }
        n = st.out.door;
      },
    };
  }

  // ---------- 潘洛斯階梯：四邊 6、6、3、3 階，真的一直往上；繞一圈的位移剛好和視線平行，畫面上接回原點 ----------
  const PEN = { R: 0.2, D: 2.4, SIDES: [[1, 0, 6], [0, 1, 6], [-1, 0, 3], [0, -1, 3]] };
  PEN.steps = []; { let x = 0, y = 0, z = 0; for (const [dx, dz, k] of PEN.SIDES) for (let i = 0; i < k; i++) { PEN.steps.push([x, y, z]); x += dx; z += dz; y += PEN.R; } PEN.end = [x, y, z]; }
  { const e = PEN.end[1] / PEN.end[0], m = Math.hypot(1, e, 1), h = Math.SQRT2; PEN.V = [1 / m, e / m, 1 / m]; PEN.X = [1 / h, 0, -1 / h]; PEN.Y = [-e / (h * m), h / m, -e / (h * m)]; }
  PEN.C = [3.2, 0.75, 3.2];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  /** 投影到畫面上的位置（檢查用）。 */
  PEN.see = (p) => [dot(p, PEN.X), dot(p, PEN.Y)];
  /** 人走在第 u 階（可以是小數），走完一圈接回第 0 階。 */
  PEN.walk = (u) => {
    const N = PEN.steps.length; u = ((u % N) + N) % N; const i = Math.floor(u), k = u - i, a = PEN.steps[i], b = PEN.steps[i + 1] || PEN.end, m = Math.min(1, k / 0.55);
    return [a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * Math.min(1, m * 2.2) + 0.05 * Math.sin(Math.PI * m), a[2] + (b[2] - a[2]) * m];
  };

  const core = { L, PEN, turn, toMap, toCell, sideOf, yawOf, startAt, makeLevel, makeShape };

  // ---------- 畫面。kit：feat-stairs.js 給的共用零件（merge、bx、flameAt、city、色票） ----------
  core.build = function (kit) {
    const { THREE, merge, bx, flameAt, COL, group } = kit, { IN, OUT, H, N, RISE, TREAD, LAP } = L, f = (x) => x.toFixed(5);
    const TX = -OUT + 0.42, TZ = -OUT + 0.42;                              // 火把在每個轉角的外側
    const VS = 'varying vec3 vL; varying vec3 vN; varying vec3 vW; varying vec3 vC; attribute vec3 color;'
      + 'void main(){ vL = position; vN = normal; vC = color; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
    const lights = [-2, -1, 0, 1, 2, 3, 4, 5].map((i) => { const p = turn(i, TX, TZ); return '  li += lamp(vec3(' + f(p[0]) + ',' + f(2.25 + i * H) + ',' + f(p[1]) + '), n);'; }).join('\n');
    const FS = [
      'varying vec3 vL; varying vec3 vN; varying vec3 vW; varying vec3 vC; uniform float uK; uniform vec3 uSky; uniform vec3 uLine;',
      'float lamp(vec3 p, vec3 n){ vec3 q = p - vL; return (0.25 + 0.75 * max(dot(n, normalize(q)), 0.0)) * 3.6 / (1.0 + dot(q, q) * 0.30); }',
      'void main(){ vec3 n = normalize(vN); float li = 0.0;', lights,
      '  float s = mix(0.55 * smoothstep(0.10, 0.46, li), 1.0, smoothstep(0.65, 0.95, li)) + 0.10;',   // 分階同直階梯：黑→半亮→全亮
      '  vec3 col = vC * min(s, 1.0); float k = 0.0;',
      '  if (abs(n.y) < 0.5) {',
      '    if (vC.r > 0.85) { float u = (abs(n.x) > abs(n.z) ? vL.z : vL.x) / 0.8; float r = vL.y / ' + f(H / 6) + ';',
      '      float c = u + 0.5 * mod(floor(r), 2.0); vec2 e = vec2(abs(fract(r + 0.5) - 0.5), abs(fract(c + 0.5) - 0.5)); vec2 fw = max(vec2(fwidth(r), fwidth(u)), vec2(1e-5));',
      '      vec2 l = 1.0 - smoothstep(fw * 0.7, fw * 1.7, e); k = max(l.x, l.y) * (1.0 - smoothstep(0.06, 0.14, max(fw.x, fw.y))); }',
      '  } else if (n.y > 0.5 && abs(vL.x) < ' + f(IN) + ' && vC.r > 0.75 && vC.r < 0.85) {',             // 階面前緣一條黑線
      '    float a = (vL.x + ' + f(IN) + ') / ' + f(TREAD) + ' - 0.03; k = 1.0 - smoothstep(0.05, 0.05 + max(fwidth(a), 1e-4), fract(a)); k *= 1.0 - smoothstep(0.25, 0.6, fwidth(a)); }',
      '  col = mix(col, uLine, k); float d = distance(vW, cameraPosition);',
      '  col = mix(uSky, col, (1.0 - smoothstep(9.0, 23.0, d)) * uK); gl_FragColor = vec4(col, 1.0); }',   // 天井往上、往下都沉進黑裡
    ].join('\n');
    const mat = (k) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, extensions: { derivatives: true }, uniforms: { uK: { value: k }, uSky: { value: new THREE.Color(COL.sky) }, uLine: { value: new THREE.Color(COL.line) } } });
    // 一段：轉角平台＋門＋樓梯＋這一面的外牆（一整圈高，四段後剛好接上自己）
    const parts = [[bx(-OUT, -IN, -0.45, 0, -OUT, -IN), COL.floor], [bx(-OUT, OUT, -0.45, LAP - 0.45, -OUT - 0.4, -OUT), COL.wall]];
    for (let i = 0; i < N; i++) {
      const x = -IN + i * TREAD, y = (i + 1) * RISE;
      parts.push([bx(x, x + TREAD, y - 0.45, y, -OUT, -IN), COL.floor], [bx(x, x + TREAD, y - 0.45, y + 0.72, -IN, -IN + 0.16), COL.wood], [bx(x, x + TREAD, y + 0.63, y + 0.68, -IN - 0.012, -IN + 0.172), COL.line], [bx(x, x + TREAD, y - 0.49, y - 0.45, -OUT, -IN + 0.17), COL.line]);   // 矮牆、樓梯底各一道黑邊，隔著天井才分得出層次
    }
    parts.push([bx(-IN - 0.04, -IN + 0.24, -0.5, 3.2, -IN - 0.04, -IN + 0.24), COL.wood]);         // 門柱（天井那側，兼轉角柱）
    const dx0 = -IN - 0.02, dx1 = -IN + 0.22;
    parts.push([bx(dx0, dx1, 0, 2.75, -OUT, -OUT + 0.3), COL.wood], [bx(dx0 - 0.06, dx1 + 0.04, 2.75, 3.2, -OUT, -IN + 0.3), COL.wood],
      [bx(dx0 - 0.08, dx1 + 0.06, 3.2, 3.27, -OUT, -IN + 0.32), COL.line], [bx(dx0 - 0.08, dx1 + 0.06, 2.72, 2.76, -OUT, -IN + 0.3), COL.line]);
    const pole = new THREE.CylinderGeometry(0.035, 0.03, 0.75, 6); pole.translate(TX, 1.72, TZ); parts.push([pole, COL.dark]);
    const jar = kit.jar(); jar.translate(-OUT + 0.95, 0.26, -IN - 0.42); parts.push([jar, COL.wood]);
    for (const [x, z, s, r] of [[1.65, 0.55, 0.16, 0.4], [1.85, 0.3, 0.1, 1.2], [1.5, 0.8, 0.12, 2.1]]) { const g = new THREE.BoxGeometry(s, 0.035, s * 0.7); g.rotateY(r); g.translate(-OUT + x, 0.02, -IN - z); parts.push([g, COL.wood]); }
    const cellG = merge(parts), mS = mat(1), lineM = new THREE.MeshBasicMaterial({ color: COL.cream, transparent: true, opacity: 0.25, fog: false }), cells = [];
    const W = OUT - IN - 0.3;
    for (let i = 0; i < 21; i++) {
      const g = new THREE.Group(); g.add(new THREE.Mesh(cellG, mS));
      const fl = flameAt(g, TX, 2.08, TZ);
      const sill = [0, 1].map((k) => { const q = new THREE.PlaneGeometry(0.07, 1); q.rotateX(-Math.PI / 2); q.translate(0, 0, k ? -0.5 : 0.5); const s = new THREE.Mesh(q, lineM); s.position.set(-IN - 0.06, 0.012, k ? -IN - 0.04 : -OUT + 0.3); g.add(s); return s; });
      const jamb = [0, 1].map((k) => { const s = new THREE.Mesh(new THREE.PlaneGeometry(0.035, 2.7), lineM); s.rotation.y = -Math.PI / 2; s.position.set(-IN - 0.05, 1.36, k ? -IN + 0.02 : -OUT + 0.28); g.add(s); return s; });
      group.add(g); cells.push({ g, fl, sill, jamb, n: null });
    }
    // 露台：站的位置就是剛才那段樓梯的位置；那扇門退到後面 7 公尺
    const ter = new THREE.Group(), DX = IN + 0.6, DZ = OUT + 0.3, mTer = kit.plain(), z0 = -OUT, z1 = -IN, bk = -IN - 7;
    const deck = merge([[bx(bk, OUT, -1, 0, z0 - 0.6, z1 + 0.6), COL.wood], [bx(bk, OUT, 0, 1, z0 - 0.6, z0 - 0.25), COL.wall], [bx(bk, OUT, 0, 1, z1 + 0.25, z1 + 0.6), COL.wall],
      [bx(OUT - 0.35, OUT, 0, 1, z0 - 0.6, z1 + 0.6), COL.wall], [bx(OUT - 0.4, OUT + 0.05, 1, 1.1, z0 - 0.65, z1 + 0.65), COL.wood],
      [bx(bk, bk + 0.3, 0, 2.6, z0 + 0.35, z0 + 0.7), COL.wood], [bx(bk, bk + 0.3, 0, 2.6, z1 - 0.7, z1 - 0.35), COL.wood], [bx(bk - 0.06, bk + 0.36, 2.6, 3, z0 + 0.2, z1 - 0.2), COL.wood], [bx(bk - 0.1, bk, 0, 2.6, z0 + 0.7, z1 - 0.7), COL.dark],
      [bx(bk, bk + 0.3, 0, 1, z0 - 0.6, z0 + 0.35), COL.wall], [bx(bk, bk + 0.3, 0, 1, z1 - 0.35, z1 + 0.6), COL.wall]]); deck.translate(DX, 0, DZ);   // 移到直階梯露台的座標，共用它的火光公式
    const deckM = new THREE.Mesh(deck, mTer); deckM.position.set(-DX, 0, -DZ); ter.add(deckM);
    const city = kit.city(); city.g.position.set(0, 0, -(IN + OUT) / 2); ter.add(city.g); ter.visible = false; group.add(ter);

    // 夜空裡的整圈樓梯：不照透視畫（遠近一樣大），跟著眼睛走，所以站在露台哪裡看都接得起來
    const pen = new THREE.Group(), v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
    const U = { uK: { value: 0 }, uDir: { value: new THREE.Vector3(0, 0, 1) }, uR: { value: new THREE.Vector3(1, 0, 0) }, uU: { value: new THREE.Vector3(0, 1, 0) }, uSky: { value: new THREE.Color(COL.sky) } };
    const PV = 'uniform vec3 uDir, uR, uU; uniform float uBias; varying vec3 vP; varying vec3 vN; void main(){ vec3 p = (modelMatrix * vec4(position, 1.0)).xyz; vP = p; vN = normal; vec3 q = p - ' + 'vec3(' + PEN.C.map(f).join(',') + ');'
      + ' vec2 s = vec2(dot(q, vec3(' + PEN.X.map(f).join(',') + ')), dot(q, vec3(' + PEN.Y.map(f).join(',') + '))) * 0.1; float z = dot(q, vec3(' + PEN.V.map(f).join(',') + '));'
      + ' vec4 c = projectionMatrix * vec4(mat3(viewMatrix) * (uDir + uR * s.x + uU * s.y), 1.0); gl_Position = vec4(c.xy / c.w, 0.9995 - z * 0.00003 - uBias, 1.0); }';
    const pm = (color, bias, brick) => new THREE.ShaderMaterial({ vertexShader: PV, extensions: { derivatives: true }, uniforms: Object.assign({ uC: { value: new THREE.Color(color) }, uBias: { value: bias }, uB: { value: brick } }, U),
      fragmentShader: 'uniform vec3 uC, uSky; uniform float uK, uB; varying vec3 vP; varying vec3 vN; void main(){ float s = uB < 0.5 ? 1.0 : vN.y > 0.5 ? 1.0 : abs(vN.x) > 0.5 ? 0.66 : 0.36; vec3 c = uC * s;'
        + ' if (uB > 0.5 && abs(vN.y) < 0.5) { float r = vP.y / 0.4, u = (abs(vN.x) > 0.5 ? vP.z : vP.x) + 0.5 * mod(floor(r), 2.0); vec2 e = vec2(abs(fract(r + 0.5) - 0.5), abs(fract(u + 0.5) - 0.5)), d = fwidth(vec2(vP.y / 0.4, abs(vN.x) > 0.5 ? vP.z : vP.x)); vec2 l = 1.0 - smoothstep(d * 0.6, d * 1.5, e); c = mix(c, vec3(0.05, 0.02, 0.01), max(l.x, l.y) * 0.8); }'
        + ' gl_FragColor = vec4(mix(uSky, c, uK), 1.0); }' });
    const stone = pm(COL.wall, 0, 1), ink = pm(COL.line, 0.000004, 0), add = (o) => { o.frustumCulled = false; pen.add(o); return o; };
    for (const [x, y, z] of PEN.steps) { const g = bx(x - 0.5, x + 0.5, y - PEN.D, y, z - 0.5, z + 0.5); add(new THREE.Mesh(g, stone)); add(new THREE.LineSegments(new THREE.EdgesGeometry(g), ink)); }
    const men = [2, 8, 13].map((u, i) => {                                // 三個小人一直往上爬
      const m = new THREE.Group(), rim = pm(COL.cream, 0.00001, 0), body = pm(COL.dark, 0.00004, 0);
      for (const [g, y] of [[new THREE.CylinderGeometry(0.12, 0.2, 0.75, 8), 0.38], [new THREE.SphereGeometry(0.14, 10, 8), 0.9]]) for (const [mt, s] of [[body, 1], [rim, 1.24]]) { const q = new THREE.Mesh(g, mt); q.position.y = y; q.scale.setScalar(s); q.frustumCulled = false; m.add(q); }
      pen.add(m); return { m, u };
    });
    pen.visible = false; group.add(pen);
    let turned = false, clock = 0;
    const fwd = new THREE.Vector3();
    return {
      reset() { turned = false; },
      update({ st, cam, outK, inK, fill, dt, t, calm, V, shape }) {
        const n0 = shape.n, y = cam.position.y; clock += dt;
        mS.uniforms.uK.value = 1 - outK; mTer.uniforms.uK.value = inK; city.fade(inK);
        lineM.opacity = 0.22 + 0.7 * fill;
        cells.forEach((q, i) => {
          const n = n0 - 10 + i; q.g.visible = outK < 1; if (!q.g.visible) return;
          if (q.n !== n) { q.n = n; q.g.position.set(L.C, (n - L.START) * H, L.C); q.g.rotation.y = -mod4(n) * Math.PI / 2; }
          const p = toMap(n, TX, TZ), far = Math.hypot(p.x - cam.position.x, (n - L.START) * H + 2.1 - y, p.z - cam.position.z), k = Math.max(0, Math.min(1, (22 - far) / 11)) * (1 - outK);
          q.fl.visible = k > 0.01; q.fl.children.forEach((m) => { m.material.opacity = k; });
          q.fl.scale.set(1, calm ? 1 : 1 + 0.07 * Math.sin(t * 3.1) + 0.04 * Math.sin(t * 5.3), 1);
          const near = Math.abs(n - n0) <= 2; q.sill.forEach((s) => { s.scale.z = Math.max(0.12, fill) * W / 2; s.visible = near; }); q.jamb.forEach((s) => { s.visible = near && !st.out; });
        });
        ter.visible = pen.visible = inK > 0 || (!!st.out && outK >= 1);
        if (!ter.visible) return;
        const d = st.out.door, back = toMap(d, -1, 0), a = -mod4(d) * Math.PI / 2;
        ter.position.set(L.C, (d - L.START) * H, L.C); ter.rotation.y = a;
        if (!turned) { turned = true; if (V) { V.yaw = yawOf(d) + Math.PI; V.pitch = 0.24; V.snap = true; } }   // 全黑的時候轉過身：亮起來就正對那圈樓梯，看不到鏡頭轉動
        const el = 0.40, bx0 = back.x - L.C, bz0 = back.z - L.C;
        U.uDir.value.set(bx0 * Math.cos(el), Math.sin(el), bz0 * Math.cos(el)); U.uR.value.set(-bz0, 0, bx0); U.uU.value.crossVectors(U.uR.value, U.uDir.value);
        U.uK.value = inK; cam.getWorldDirection(fwd); pen.visible = fwd.dot(U.uDir.value) > 0.36;
        for (const q of men) { const p = PEN.walk(q.u + clock * 0.55); q.m.position.set(p[0], p[1], p[2]); }
      },
    };
  };

  if (typeof module === 'object' && module.exports) { module.exports = core; return; }
  root.TroyStairsLoop = core;
})(typeof window !== 'undefined' ? window : globalThis);
