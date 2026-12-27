// 新功能檔：畫面質感試做（2026-12-27，使用者選「先對照，再做一區試看」；對照表 docs/design/2026-12-27-畫面專業詞對照.md）。約定：docs/process/architecture.md 第 6 節。
//   只在網址帶 ?paint=1 時開，預設關；沒帶時主檔的材質一個字都不變。遊戲中按 1、2、3 各自開關，按 0 全關／全開，畫面上方小字寫著現在開了哪幾項。
//     1 斑駁（procedural noise，程式算出來的雜點）：每塊石頭深淺略不同，加上陶土磨掉的小塊
//     2 角落壓暗（ambient occlusion，光不容易進到的牆角比較暗）：牆腳、牆角、地面貼牆處加兩階暗邊
//     3 火星（particles，粒子）：火盆和火把往上飄的小火星
//   ?paint=noise,ao,spark 點名只開幾項；?paint=on 全開但不顯示小字、不接按鍵（錄影用）。
//   照陶瓶畫的規矩翻譯：全部硬邊、分階，不用柔和漸層和發光；只乘在算好的分階顏色上，火光範圍（＝衛兵感知半徑）的邊界不動。
//   角落壓暗最多暗到 AO[1]，不會變成全黑，免得和「藏身處＝黑」搞混。斑駁和暗邊不隨時間變，不會閃；火星不發光。
//   主檔的接點：a3Toon、a3FloorMat 的材質經過 TroyPaint.wrap；build() 叫 TroyPaint.bake 算離牆距離圖；火的位置讀 host.fires。
(function (root) {
  'use strict';
  const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('paint') : null;
  const KEYS = ['noise', 'ao', 'spark'], NAMES = { noise: '斑駁', ao: '角落壓暗', spark: '火星' };
  const parse = (v) => {
    const on = v != null && v !== '' && v !== '0' && v !== 'off', pick = on ? v.split(',').filter((k) => KEYS.includes(k)) : [];
    const st = {}; for (const k of KEYS) st[k] = on && (pick.length ? pick.includes(k) : true);
    return { on, chip: on && v !== 'on', st };
  };
  const cfg = parse(q);

  const AO = [.8, .62];                                    // 外階、內階乘上的亮度
  const AO_FLOOR = [.75, .3], AO_WALL = [.62, .24], AO_CORNER = [.6, .26];   // 地面離牆、牆面離地、牆面離另一面牆：兩階的距離（公尺）
  const NOISE = { stone: .26, wear: .88, chip: 1.1 };      // 每塊石頭的深淺差（最深那階）、磨掉處的亮度、露出淺色陶土處的亮度
  const PX = 6, DMAX = 1.5, PAD = 2;                       // 距離圖：每公尺幾格、記到幾公尺、地圖外圍多留幾公尺

  /** 離最近的牆幾公尺（牆裡面是 0），存成 0～255。純計算，測試直接呼叫。 */
  function distMap(walls, size) {
    const w = Math.ceil((size.w + 2 * PAD) * PX), h = Math.ceil((size.h + 2 * PAD) * PX), out = new Uint8Array(w * h).fill(255);
    for (const r of walls) {
      const i0 = Math.max(0, Math.floor((r.x0 - DMAX + PAD) * PX)), i1 = Math.min(w - 1, Math.ceil((r.x1 + DMAX + PAD) * PX));
      const j0 = Math.max(0, Math.floor((r.z0 - DMAX + PAD) * PX)), j1 = Math.min(h - 1, Math.ceil((r.z1 + DMAX + PAD) * PX));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = (i + .5) / PX - PAD, z = (j + .5) / PX - PAD;
        const d = Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));
        const v = Math.min(255, Math.round(d / DMAX * 255)), k = j * w + i; if (v < out[k]) out[k] = v;
      }
    }
    return { w, h, data: out };
  }

  const U = { pNoise: { value: 0 }, pAo: { value: 0 }, pMap: { value: null }, pMapS: { value: null } };
  const f = (x) => x.toFixed(4);
  const HEAD = 'varying vec3 pWp; varying vec3 pWn;\n';
  const FRAG = HEAD + `uniform float pNoise; uniform float pAo; uniform sampler2D pMap; uniform vec2 pMapS;
float pHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float pVal(vec2 p) { vec2 i = floor(p), t = fract(p); t = t * t * (3. - 2. * t);
  return mix(mix(pHash(i), pHash(i + vec2(1., 0.)), t.x), mix(pHash(i + vec2(0., 1.)), pHash(i + vec2(1., 1.)), t.x), t.y); }
float pFbm(vec2 p) { return pVal(p) * .55 + pVal(p * 2.3 + 7.1) * .29 + pVal(p * 5.1 + 3.7) * .16; }
float pStep(float t, float v) { float w = max(fwidth(v), 1e-4) * .75; return smoothstep(t - w, t + w, v); }
float pDist(vec2 xz) { return texture2D(pMap, (xz + ${f(PAD)}) / pMapS).r * ${f(DMAX)}; }
float pTall(vec2 xz) { float d = texture2D(pMap, (xz + ${f(PAD)}) / pMapS).a * ${f(DMAX)}; return d < .02 ? 9. : d; }
float pBand(float d, vec2 b) { return mix(${f(AO[1])}, mix(${f(AO[0])}, 1., pStep(b.x, d)), pStep(b.y, d)); }
`;
  /** 接在分階與刻線之後：floor＝地面，brick＝有磚縫的牆（每塊石頭深淺不同；石塊大小要和 A3.STONE 一樣）。 */
  function body(floor, brick, S) {
    const v2 = (a) => 'vec2(' + a.map(f).join(',') + ')';
    return `{ bool pUp = abs(pWn.y) > .5; vec2 pUv = pUp ? pWp.xz : vec2(abs(pWn.x) > abs(pWn.z) ? pWp.z : pWp.x, pWp.y);
float pFar = 1. - smoothstep(.03, .12, max(fwidth(pUv.x), fwidth(pUv.y))), pM = 1.;
if (pNoise > .5) {
  float pN = pFbm(pUv * ${floor ? 'vec2(2.4, 5.)' : 'vec2(6.5, 1.9)'});
  pM *= mix(1., ${f(NOISE.wear)}, (1. - pStep(.33, pN)) * pFar);
  pM *= mix(1., ${f(NOISE.chip)}, pStep(.72, pFbm(pUv * ${floor ? 'vec2(5., 9.)' : 'vec2(11., 4.)'} + 19.)) * pFar);
` + (brick ? `  if (!pUp) { float pR = floor(pUv.y / ${f(S.h)}); vec2 pB = vec2(floor(pUv.x / ${f(S.l)} + .5 * mod(pR, 2.)), pR); pM *= 1. - ${f(NOISE.stone)} * floor(pHash(pB + 3.) * 3.) * .5; }
` : '') + `}
if (pAo > .5) {
  float pJ = (pVal(pUv * 3.1) - .5) * .12;
` + (floor ? `  pM *= pBand(pDist(pWp.xz) + pJ, ${v2(AO_FLOOR)});
` : `  if (!pUp) { float pa = pBand(pWp.y + pJ, ${v2(AO_WALL)}), pb = pBand(pTall(pWp.xz + pWn.xz * .75) + pJ * .5, ${v2(AO_CORNER)}); pM *= min(pa, pb); }
`) + `}
reflectedLight.directDiffuse *= pM; reflectedLight.indirectDiffuse *= pM; }
#include <aomap_fragment>`;
  }
  /** 把陶瓶畫的分階材質接上斑駁和暗邊；沒開就原樣還回去。 */
  function wrap(m, o) {
    if (!cfg.on || m.userData.paint) return m;
    const old = m.onBeforeCompile, key = m.customProgramCacheKey(), kind = o.floor ? 'F' : o.brick ? 'B' : 'P'; m.userData.paint = true;
    m.onBeforeCompile = (sh, r) => {
      old(sh, r); Object.assign(sh.uniforms, U);
      sh.vertexShader = HEAD + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\npWp = (modelMatrix * vec4(transformed, 1.)).xyz; pWn = normalize(mat3(modelMatrix) * objectNormal);');
      sh.fragmentShader = FRAG + sh.fragmentShader.replace('#include <aomap_fragment>', body(!!o.floor, !!o.brick, o.stone));
    };
    m.customProgramCacheKey = () => key + '|paint' + kind;
    return m;
  }
  function bake(walls, size) {
    if (!cfg.on) return;
    // 兩個通道：亮度＝離任何東西多遠（地面用）；透明度＝離高牆多遠（牆角用，矮的台座、桌子不算）。有 walkCore 的（神殿、塌屋）照真的牆和柱子算
    const rects = walls.flatMap((w) => (w.walkCore || [w]).map((r) => ({ x0: Math.min(r.x0, r.x1), z0: Math.min(r.z0, r.z1), x1: Math.max(r.x0, r.x1), z1: Math.max(r.z0, r.z1), low: !!w.low, post: !!w.walkCore && Math.min(r.x1 - r.x0, r.z1 - r.z0) < .55 })));
    const D = distMap(rects, size), H = distMap(rects.filter((r) => !r.low && !r.post), size), T = root.THREE, two = new Uint8Array(D.data.length * 2);
    for (let i = 0; i < D.data.length; i++) { two[i * 2] = D.data[i]; two[i * 2 + 1] = H.data[i]; }
    const t = new T.DataTexture(two, D.w, D.h, T.LuminanceAlphaFormat);
    t.minFilter = t.magFilter = T.LinearFilter; t.generateMipmaps = false; t.unpackAlignment = 1; t.needsUpdate = true;
    if (U.pMap.value) U.pMap.value.dispose(); U.pMap.value = t; U.pMapS.value = new T.Vector2(D.w / PX, D.h / PX);
  }
  const sync = () => { U.pNoise.value = cfg.st.noise ? 1 : 0; U.pAo.value = cfg.st.ao ? 1 : 0; };
  sync();

  root.TroyPaint = { on: cfg.on, state: cfg.st, set(k, v) { if (k in cfg.st) { cfg.st[k] = !!v; sync(); if (API.draw) API.draw(); } }, wrap, bake, distMap, parse, AO };
  const API = root.TroyPaint;

  // ---------- 火星 ----------
  const SPK = { FIRES: 8, N: 9, FAR: 26, LIFE: [1.1, 2.2], RISE: 1.15 };   // 只畫離鏡頭最近的幾處火、每處幾顆；慢慢往上飄，到頂縮小消失
  const TF = root.TroyFeatures = root.TroyFeatures || {};
  TF.paint = {
    init(host) {
      if (!cfg.on) return {};
      const { THREE, camera } = host.view(), total = SPK.FIRES * SPK.N, geo = new THREE.PlaneGeometry(1, 1);
      const pal = [0xffd890, 0xf0a85a, 0xd8602a].map((c) => new THREE.Color(c)), P = [], inst = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial(), total);
      inst.frustumCulled = false; inst.visible = false; inst.matrixAutoUpdate = false; host.group.add(inst);
      for (let i = 0; i < total; i++) { P.push({ t: Math.random(), life: 1 + Math.random(), a: Math.random() * 6.283, r: Math.random(), s: Math.random() }); inst.setColorAt(i, pal[i % 3]); }
      const M = new THREE.Matrix4(), pos = new THREE.Vector3(), quat = new THREE.Quaternion(), roll = new THREE.Quaternion(), sc = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);
      let chip = null;
      if (cfg.chip) {
        const css = document.createElement('style');
        css.textContent = `
.feat-paint .pt-chip { position: absolute; left: 50%; transform: translateX(-50%); white-space: nowrap; top: calc(36px + var(--st, 0px)); color: #e6dcc4; font: 700 max(16px, 1.9vh)/1.5 var(--text, sans-serif); background: rgba(12, 6, 4, .82); padding: 6px 12px; }
.feat-paint .pt-chip span { opacity: .5; margin-left: .9em; }
.feat-paint .pt-chip span.on { opacity: 1; color: #ffd890; }
`;
        document.head.appendChild(css);
        chip = document.createElement('div'); chip.className = 'pt-chip'; chip.hidden = true; host.layer.appendChild(chip);
        API.draw = () => { chip.innerHTML = '質感試做' + KEYS.map((k, i) => '<span' + (cfg.st[k] ? ' class="on"' : '') + '>' + (i + 1) + ' ' + NAMES[k] + (cfg.st[k] ? ' 開' : ' 關') + '</span>').join('') + '<span>0 全部</span>'; };
        API.draw();
        root.addEventListener('keydown', (e) => {
          const t = e.target, m = /^Digit([0-3])$/.exec(e.code);
          if (!m || e.repeat || e.ctrlKey || e.metaKey || e.altKey || (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
          if (m[1] === '0') { const any = KEYS.some((k) => cfg.st[k]); for (const k of KEYS) API.set(k, !any); } else API.set(KEYS[m[1] - 1], !cfg.st[KEYS[m[1] - 1]]);
        });
      }
      return {
        view({ dt, playing }) {
          if (chip) chip.hidden = !playing;
          inst.visible = cfg.st.spark && host.art3() && !host.reduced(); if (!inst.visible) return;
          const near = host.fires().map((p) => ({ p, d: p.distanceTo(camera.position) })).filter((q) => q.d < SPK.FAR).sort((a, b) => a.d - b.d).slice(0, SPK.FIRES);
          for (let i = 0; i < total; i++) {
            const q = P[i], F = near[(i / SPK.N) | 0]; q.t += Math.min(dt, .1) / (SPK.LIFE[0] + (SPK.LIFE[1] - SPK.LIFE[0]) * q.life / 2);
            if (q.t > 1) { q.t %= 1; q.a = Math.random() * 6.283; q.r = Math.random(); }
            if (!F) { sc.set(0, 0, 0); pos.set(0, -50, 0); } else {
              const k = q.t, sway = Math.sin(k * 5 + q.s * 6.283) * .1 * k, r = .06 + q.r * .16 + k * .16;
              pos.set(F.p.x + Math.cos(q.a) * r + sway, F.p.y + .35 + k * SPK.RISE * (.7 + .6 * q.s), F.p.z + Math.sin(q.a) * r - sway);
              const s = (.022 + .02 * q.s) * Math.min(1, (1 - k) * 2.2) * Math.min(1, k * 8); sc.set(s, s * 1.7, s);   // 直長的小方片＝筆觸，不是發光的圓點
            }
            quat.copy(camera.quaternion).multiply(roll.setFromAxisAngle(Z, Math.sin(q.a) * .6)); M.compose(pos, quat, sc); inst.setMatrixAt(i, M);
          }
          inst.instanceMatrix.needsUpdate = true;
        },
        menu() { if (chip) chip.hidden = true; },
      };
    },
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
