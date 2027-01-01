// 新功能檔：讓聲音與衛兵狀態看得見（12/23 設計串）。約定：docs/process/architecture.md 第 6 節。
//   只讀規則狀態與事件，不改規則、不叫聲音。設計與比較：docs/design/2026-12-23-讓聲音與衛兵狀態看得見.md
//   b 格子傳聲預設開（使用者 12/24：先用目前版本做）；其餘四個是試做，要加網址才開。
//   網址 ?sv=abcde 任選幾個字母（帶了就照網址）；?sv=0 全關＝改之前的畫面；沒帶 sv＝只開 b。執行中換：TroyFeatures.soundviz.api.set('bde')
//   a 聲線：衛兵聽到聲音的那一刻，地上一條線從聲音的位置連到他腳下，他腳下一圈往裡收（「這個聲音被他聽到了」）
//   b 格子傳聲（地面波形丙）：聲音經過的地方格線亮起、一格一格往外傳；踩歪＝橘、踩準與最響一擊＝米白、喊人＝紅
//   c 格線往衛兵靠（地面波形丁）：格線往衛兵腳下靠，越警覺聚得越緊（只在你身邊 13 公尺內看得到，不會透過遠處的牆）
//   d 疑心圈：衛兵腳下一圈黃弧，疑心（規則 q.susp）多滿弧就多長；滿了就追
//   e 最後聲音記號：被追時，追兵以為你在的位置（規則 q.lastKnown）地上留一個雙圈；轉搜索變黃，外加一圈他們會找的範圍
//   光敏：都不閃。線與圈一次亮起、慢慢淡掉；格線亮帶往外走一次不來回；格線往衛兵靠強度每秒最多變 1.2。
(function () {
  'use strict';
  const ROOT = typeof window !== 'undefined' ? window : globalThis;
  const TF = ROOT.TroyFeatures = ROOT.TroyFeatures || {};
  const C = { cream: [0.902, 0.863, 0.769], orange: [0.94, 0.54, 0.29], red: [0.69, 0.165, 0.118], yellow: [0.91, 0.77, 0.25] };
  const HEX = { cream: 0xe6dcc4, orange: 0xf08a4a, red: 0xb02a1e, yellow: 0xe8c440 };
  const NW = 8, NG = 4, PLANE = 30, WAVE_V = 6;          // 同時幾個波、幾個靠近點、板子邊長（公尺）、格線上的波每秒走幾公尺
  const api = { on: '', set(s) { api.on = String(s || '').replace(/[^a-e]/g, ''); }, has: k => api.on.indexOf(k) >= 0, fake: null, state: null };
  const DEFAULT_ON = 'b';
  /** 網址的 sv 參數 → 要開哪幾個：沒帶＝預設（只開格子傳聲）；0 或沒有合法字母＝全關 */
  function parseOn(v) { return v == null ? DEFAULT_ON : String(v).replace(/[^a-e]/g, ''); }
  /**
   * 規則事件 → 格線上的一個波 {r 傳到幾公尺, col, k 亮度, width 亮帶寬}；不是聲音事件回 null。
   * 半徑照規則真的傳得到的距離（和主檔 walkEvent 的橘圈同一套算法）：自己踩的走法用 MANUAL_STEP_R、亂按取 MANUAL_MASH_R 較遠者、蹲著等比例縮。
   * reduced（減少動態）：踩準的小波不畫，只留會被聽到的。
   */
  function waveSpec(e, T, reduced) {
    if (!e || e.type !== 'sfx') return null;
    const n = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
    T = T || {};
    if (e.a === 'step_loud') {
      const ck = e.crouch ? n(T.CROUCH_R, 1.5) / n(T.MOVES_STEP_R, 2.5) : 1;
      const base = String(T.STEP_MODE || 'glide') === 'manual' ? n(T.MANUAL_STEP_R, 4) * ck : e.crouch ? n(T.CROUCH_R, 1.5) : n(T.STEP_R, 2.5);
      return { r: e.mash ? Math.max(base, n(T.MANUAL_MASH_R, base) * ck) : base, col: C.orange, k: 0.85, width: 0.55 };
    }
    if (e.a === 'step_masked') return reduced ? null : { r: 1.3, col: C.cream, k: 0.35, width: 0.4 };
    if (e.a === 'run_step' && !e.masked) return { r: n(T.RUN_R, 8), col: C.orange, k: 0.85, width: 0.55 };
    if (e.a === 'noise' && !e.masked) return { r: n(T.NOISE_R, 8), col: C.orange, k: 0.85, width: 0.55 };
    if (e.a === 'hunt_call') return { r: n(T.HUNT_CALL_R, 12), col: C.red, k: 0.9, width: 0.7 };
    if (e.a === 'latch_hit') return { r: 6, col: C.cream, k: 0.7, width: 0.55 };
    return null;
  }
  TF.soundviz = {
    api, _t: { parseOn, waveSpec, DEFAULT_ON, WAVE_V, NW },   // 純函式（Node 測試用）
    init(host) {
      api.on = parseOn(host.query.get('sv'));
      let THREE = null, built = false, plane = null, U = null;
      const waves = [], lines = [], pulls = [], arcs = new Map(), marks = [], wellK = new Map();
      const K = () => { const g = host.game(); return (g && g.T) || host.rules.T || {}; };
      const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
      const playing = g => !!(g && g.phase === 'play' && g.player && !g.player.inBelly);
      const build = () => {
        if (built) return true;
        THREE = host.view().THREE; if (!THREE) return false;
        U = {
          uC: { value: new THREE.Vector2() }, uCell: { value: num(K().STRIDE_LEN, 0.9) }, uSeam: { value: num(K().RUN_R, 8) }, uBase: { value: 0 },
          uW: { value: Array.from({ length: NW }, () => new THREE.Vector4(0, 0, 0, 0)) },      // x, z, 現在半徑, 強度
          uWc: { value: Array.from({ length: NW }, () => new THREE.Vector4(1, 1, 1, 1)) },     // 顏色, 亮帶寬
          uG: { value: Array.from({ length: NG }, () => new THREE.Vector4(0, 0, 1, 0)) },      // x, z, 半徑, 強度
        };
        const mat = new THREE.ShaderMaterial({
          transparent: true, depthWrite: false, extensions: { derivatives: true }, uniforms: U,
          polygonOffset: true, polygonOffsetFactor: -2.5, polygonOffsetUnits: -2.5,
          vertexShader: 'varying vec2 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }',
          fragmentShader: [
            'uniform vec2 uC; uniform float uCell, uSeam, uBase; uniform vec4 uW[' + NW + ']; uniform vec4 uWc[' + NW + ']; uniform vec4 uG[' + NG + ']; varying vec2 vW;',
            'float lineOf(vec2 c, float wpx){ vec2 f = fwidth(c); vec2 g = abs(fract(c - 0.5) - 0.5) / max(f, 1e-4); return 1.0 - clamp(min(g.x, g.y) / wpx, 0.0, 1.0); }',
            'void main(){',
            '  vec2 p = vW; float pull = 0.0;',
            '  for (int i = 0; i < ' + NG + '; i++) { vec2 dl = vW - uG[i].xy; float d = length(dl); float f = uG[i].w * exp(-(d * d) / (uG[i].z * uG[i].z * 0.4)); p += dl * f; pull = max(pull, f / 0.9); }',
            '  float dP = distance(vW, uC);',
            '  vec2 c = p / uCell; float aa = clamp(1.6 - length(fwidth(c)) * 2.2, 0.0, 1.0);',
            '  float fine = lineOf(c, 1.0) * aa, wide = lineOf(c, 2.4) * aa, seam = lineOf(p / uSeam, 2.2);',
            '  float fadeG = 1.0 - smoothstep(4.0, 9.0, dP), fadeS = 1.0 - smoothstep(8.0, 13.0, dP);',
            '  vec3 col = vec3(0.902, 0.863, 0.769); float a = uBase * (fine * (0.10 + 0.30 * pull) * fadeG + seam * 0.22 * fadeS);',
            '  col = mix(col, vec3(0.94, 0.54, 0.29), clamp(pull * 0.8, 0.0, 1.0));',
            '  for (int i = 0; i < ' + NW + '; i++) {',
            '    float k = uW[i].w; if (k < 0.004) continue;',
            '    float d = distance(vW, uW[i].xy), band = exp(-pow((d - uW[i].z) / uWc[i].w, 2.0)) * step(d, uW[i].z + uWc[i].w * 2.0);',
            '    float w = band * k * max(wide, seam) * fadeS; col = mix(col, uWc[i].rgb, clamp(w / max(a + w, 1e-4), 0.0, 1.0)); a += w;',
            '  }',
            '  if (a < 0.004) discard; gl_FragColor = vec4(col, min(a, 0.9));',
            '}',
          ].join('\n'),
        });
        plane = new THREE.Mesh(new THREE.PlaneGeometry(PLANE, PLANE), mat);
        plane.rotation.x = -Math.PI / 2; plane.renderOrder = 2; plane.frustumCulled = false; plane.visible = false;
        host.group.add(plane);
        built = true; return true;
      };
      const basicMat = hex => new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
      const ringMesh = (r0, r1, hex) => { const geo = new THREE.RingGeometry(r0, r1, 64); geo.rotateX(-Math.PI / 2); const m = new THREE.Mesh(geo, basicMat(hex)); m.renderOrder = 4; host.group.add(m); return m; };
      // ---- 事件：聲音從哪裡出來、誰聽到 ----
      const addWave = (x, z, rMax, col, k, width) => { if (waves.length >= NW) waves.shift(); waves.push({ x, z, r: 0.2, rMax, col, k, width: width || 0.55 }); };
      const addLine = (x0, z0, x1, z1, hex) => {
        const len = Math.hypot(x1 - x0, z1 - z0); if (len < 0.4) return;
        const geo = new THREE.PlaneGeometry(0.07, 1); geo.rotateX(-Math.PI / 2); geo.translate(0, 0, 0.5);
        const m = new THREE.Mesh(geo, basicMat(hex)); m.renderOrder = 4; m.position.set(x0, 0.06, z0); m.rotation.y = Math.atan2(x1 - x0, z1 - z0); m.scale.set(1, 1, len);
        host.group.add(m); lines.push({ m, life: 1, dur: 1.6 });
        const p = ringMesh(0.95, 1, hex); p.position.set(x1, 0.06, z1); pulls.push({ m: p, life: 1, dur: 0.7, delay: 0.12 });
      };
      const guardOf = id => { const g = host.game(); return g && (g.guards || []).find(q => q && q.id === id); };
      const onEvent = e => {
        if (e && e.type === 'sfx') api.last = e.a;
        if (!e || e.type !== 'sfx' || !api.on) return;
        const g = host.game(); if (!playing(g) || !build()) return;
        const P = g.player, T = K(), x = num(e.x, P.x), z = num(e.z, P.z);
        if (api.has('b')) { const w = waveSpec(e, T, host.reduced()); if (w) addWave(x, z, w.r, w.col, w.k, w.width); }
        if (api.has('a')) {
          const q = e.id != null ? guardOf(e.id) : null;
          if (q && (e.a === 'check_start' || e.a === 'check_retarget')) addLine(num(e.x, P.x), num(e.z, P.z), q.x, q.z, HEX.orange);
          else if (q && (e.a === 'alerted' || e.a === 'hunt_heard')) addLine(P.x, P.z, q.x, q.z, e.a === 'hunt_heard' ? HEX.red : HEX.orange);
          else if (e.a === 'hunt' || e.a === 'hunt_resume') for (const o of g.guards || []) if (o && o.state === 'hunted' && o.active !== false) addLine(P.x, P.z, o.x, o.z, HEX.red);
        }
      };
      api.fake = onEvent;
      let prevBlind = false;
      const clearAll = () => {
        waves.length = 0; prevBlind = false; wellK.clear();
        for (const L of lines.splice(0)) host.group.remove(L.m);
        for (const L of pulls.splice(0)) host.group.remove(L.m);
        for (const A of arcs.values()) A.m.visible = false;
        for (const M of marks) M.g.visible = false;
        if (plane) plane.visible = false;
      };
      return {
        start() { if (build()) clearAll(); },
        menu() { clearAll(); },
        event: onEvent,
        frame({ dt }) {
          const g = host.game(), on = playing(g) && !!api.on;
          if (!built) { if (!on || !build()) return; }
          dt = Math.min(0.1, Math.max(0, dt || 0));
          const groundGrid = (() => { const G = host.view().scene.getObjectByName('feat-ground'); return G && G.children[0]; })();
          if (!on) { clearAll(); return; }
          const P = g.player, T = K(), y = num(P.y, 0) + num(P.floorY, 0);
          // b：最響一擊也算一個大波
          const blind = (host.heard ? host.heard().blind : !!(g.cycle && g.cycle.blind));
          if (api.has('b') && blind && !prevBlind) addWave(P.x, P.z, num(T.RUN_R, 8), C.cream, 0.8, 0.8);
          prevBlind = blind;
          for (let i = waves.length - 1; i >= 0; i--) { const w = waves[i]; w.r += WAVE_V * dt; if (w.r > w.rMax + w.width * 2.5) waves.splice(i, 1); }
          for (let i = 0; i < NW; i++) {
            const w = waves[i];
            if (!w || !api.has('b')) { U.uW.value[i].w = 0; continue; }
            const tail = Math.min(1, Math.max(0, (w.rMax + w.width * 2.5 - w.r) / (w.width * 2.5)));   // 到了傳得到的距離就停、淡掉
            U.uW.value[i].set(w.x, w.z, Math.min(w.r, w.rMax), w.k * tail); U.uWc.value[i].set(w.col[0], w.col[1], w.col[2], w.width);
          }
          // c：格線往衛兵靠。最近的幾名衛兵；強度看警覺程度，慢慢變
          const near = (g.guards || []).filter(q => q && q.active !== false && q.state !== 'down' && Number.isFinite(q.x))
            .map(q => ({ q, d: Math.hypot(q.x - P.x, q.z - P.z) })).filter(o => o.d < 16).sort((a, b) => a.d - b.d).slice(0, NG);
          for (let i = 0; i < NG; i++) {
            const o = near[i];
            if (!o || !api.has('c')) { U.uG.value[i].w = 0; continue; }
            const q = o.q, hot = q.state === 'checking' || q.state === 'hunted';
            const tgt = q.state === 'hunted' ? 0.9 : hot || q.state === 'alerted' ? 0.7 : q.state === 'suspicious' ? 0.55 + 0.15 * num(q.susp, 0) : 0.4;
            const cur = wellK.has(q.id) ? wellK.get(q.id) : tgt, nx = cur + Math.max(-1.2 * dt, Math.min(1.2 * dt, tgt - cur));
            wellK.set(q.id, nx);
            U.uG.value[i].set(q.x, q.z, hot ? num(T.SEARCH_STEP_R, 5) : num(T.MANUAL_STEP_R, 4), nx);
          }
          U.uBase.value = api.has('c') ? 1 : 0;
          if (groundGrid && api.has('c')) groundGrid.visible = false;     // 格線往衛兵靠自己畫格子，原本那張不動的格子先收起來（本檔排在 feat-ground 後面）
          plane.visible = (api.has('b') && waves.length > 0) || api.has('c');   // 沒有聲音在傳時整張板子不畫，不佔效能
          plane.position.set(P.x, y + 0.04, P.z); U.uC.value.set(P.x, P.z);
          // a：聲線與衛兵腳下往裡收的圈
          for (let i = lines.length - 1; i >= 0; i--) { const L = lines[i]; L.life -= dt / L.dur; L.m.material.opacity = 0.75 * Math.max(0, L.life); if (L.life <= 0) { host.group.remove(L.m); lines.splice(i, 1); } }
          for (let i = pulls.length - 1; i >= 0; i--) {
            const L = pulls[i]; if (L.delay > 0) { L.delay -= dt; continue; }
            L.life -= dt / L.dur; const u = 1 - Math.max(0, L.life), r = 2.4 - 2.0 * u * (2 - u);
            L.m.scale.set(r, 1, r); L.m.material.opacity = 0.8 * Math.min(1, u * 5) * Math.max(0, L.life + 0.25);
            if (L.life <= 0) { host.group.remove(L.m); pulls.splice(i, 1); }
          }
          // d：疑心圈
          const seen = new Set();
          if (api.has('d')) for (const q of g.guards || []) {
            if (!q || q.active === false || q.state === 'down' || q.state === 'hunted') continue;
            const s = Math.max(0, Math.min(1, num(q.susp, 0))); if (s < 0.03 && q.state === 'patrol') continue;
            let A = arcs.get(q.id);
            if (!A) { A = { m: ringMesh(0.78, 0.9, HEX.yellow), bg: ringMesh(0.82, 0.86, HEX.cream) }; A.m.rotation.y = Math.PI / 2; arcs.set(q.id, A); }
            seen.add(q.id);
            A.m.geometry.setDrawRange(0, Math.max(1, Math.round(64 * Math.max(s, 0.04))) * 6);
            A.m.position.set(q.x, 0.07, q.z); A.bg.position.set(q.x, 0.065, q.z);
            A.m.material.opacity = 0.9; A.bg.material.opacity = 0.28; A.m.visible = A.bg.visible = true;
          }
          for (const [id, A] of arcs) if (!seen.has(id)) A.m.visible = A.bg.visible = false;
          // e：最後聲音記號
          const spots = [];
          if (api.has('e') && g.hunted) for (const q of g.guards || []) {
            if (!q || q.state !== 'hunted' || !q.lastKnown) continue;
            if (!spots.some(s => Math.hypot(s.x - q.lastKnown.x, s.z - q.lastKnown.z) < 1)) spots.push(q.lastKnown);
          }
          const search = g.huntPhase === 'search';
          for (let i = 0; i < Math.max(spots.length, marks.length); i++) {
            let M = marks[i];
            if (!M) { M = { g: new THREE.Group(), parts: [ringMesh(0.42, 0.5, HEX.red), ringMesh(0.82, 0.88, HEX.red), ringMesh(0.985, 1, HEX.yellow)] }; for (const m of M.parts) { host.group.remove(m); M.g.add(m); } host.group.add(M.g); marks[i] = M; }
            const s = spots[i]; M.g.visible = !!s; if (!s) continue;
            if (Math.hypot(s.x - P.x, s.z - P.z) < 0.6 && !search) { M.g.visible = false; continue; }   // 他還看得到你：記號就在腳下，不用畫
            M.g.position.set(s.x, 0.075, s.z);
            const hex = search ? HEX.yellow : HEX.red;
            M.parts[0].material.color.setHex(hex); M.parts[1].material.color.setHex(hex);
            M.parts[0].material.opacity = 0.85; M.parts[1].material.opacity = 0.55;
            const R = num(T.SEARCH_WANDER_R, 6); M.parts[2].scale.set(R, 1, R); M.parts[2].material.opacity = search ? 0.4 : 0; M.parts[2].visible = search;
          }
          api.state = { on: api.on, waves: waves.length, lines: lines.length, arcs: [...seen], marks: spots.length };
        },
      };
    },
  };
})();
if (typeof module === 'object' && module.exports) module.exports = (typeof window !== 'undefined' ? window : globalThis).TroyFeatures.soundviz;
