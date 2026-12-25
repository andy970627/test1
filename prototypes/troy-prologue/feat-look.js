// 新功能檔：石柱與選單面板「暫選」試做（2026-12-25，使用者還沒選，先照建議做出來給他在遊戲裡比）。約定：docs/process/architecture.md 第 6 節。
//   ?look=1 開（一進去是新的）、?look=old 也開但先看舊的；遊戲裡按 O 切換新舊。沒帶＝什麼都不做，畫面和以前完全一樣。
//   A1 石柱：直溝柱＋回紋台座，磚縫只留在牆上，城門鐵件改深褐。主檔 a3Apply 讀 TroyLook，把會變的零件各做一套新、舊，切換只是換哪一套看得到。
//   B1 選單：黑褐石板面板、直角、米白細框、上下回紋帶。只在 html 有 lookNew 這個 class 時生效。
//   方案、怎麼決定續做或刪掉：docs/design/2026-12-25-石柱選單暫選版.md
(function (root) {
  'use strict';
  const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('look') : null;
  const ON = q === '1' || q === 'old';

  const IRON = 0x2a120a;                                   // 鐵箍、鐵托架：深褐，不和牆同色
  const COL_SEG = 16;                                      // 新石柱的邊數（舊版 6 邊；直溝要圓一點才看得出來）
  /** 這個零件算哪一種（看建場景時的原色與形狀）；只有牆（brick）留磚縫。 */
  function kind(o) {
    const p = (o.geometry && o.geometry.parameters) || {}, c = o.material && o.material.color ? o.material.color.getHex() : 0;
    if (c === 0x5a5a60 || c === 0x3a3a3e) return 'iron';
    if (c === 0x8a8a90) return 'rivet';
    if (o.userData.ped) return 'ped';
    if (c === 0x6a6458) return 'step';
    if (c === 0x6a6a52) return p.height === .08 ? 'plain' : 'bronze';
    if (o.geometry && o.geometry.type === 'CylinderGeometry' && p.height > 3 && p.radialSegments > 3 && (c === 0x8a8272 || c === 0x7a7262)) return 'col';
    return [0x3c3833, 0x4c4740, 0x3e3831, 0x463f36, 0x4e4a42, 0x2a2724].includes(c) ? 'brick' : 'plain';
  }
  /** 新版的底色；old＝舊版會用的陶土色。 */
  const hex = (k, old, A3) => (k === 'iron' ? IRON : k === 'rivet' ? A3.C_WALL : k === 'bronze' ? A3.C_WOOD : old);

  // 刻線：和牆的磚縫同一套畫法（亮處黑線、暗處淡赤陶線，遠處太密就淡掉，不閃）
  const rgb = (h, m) => 'vec3(' + [h >> 16, h >> 8 & 255, h & 255].map((v) => (v / 255 * m).toFixed(3)).join(',') + ')';
  function glsl(k, A3) {
    const line = (d, w) => '{ float q = ' + d + '; float fw = max(fwidth(q), 1e-5); float a3sl = (1. - smoothstep(fw * ' + (w * .5).toFixed(2) + ', fw * ' + (w * .5 + 1).toFixed(2) + ', q)) * (1. - smoothstep(.10, .22, fw));\n'
      + 'reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, mix(' + rgb(A3.C_WALL, .38) + ', ' + rgb(A3.C_LINE, 1) + ', a3lo), a3sl); }\n';
    const side = (g) => 'if (abs(a3Wn.y) < .5) {\n' + g + '}';
    if (k === 'col') return side('float a3an = atan(a3Wn.z, a3Wn.x) / 6.28318 * 8. + .5;\n' + line('abs(fract(a3an + .5) - .5)', 1.8));
    if (k === 'step') return side(line('min(min(abs(a3Wp.y - .245), abs(a3Wp.y - .495)), abs(a3Wp.y - .745))', 1.6));
    if (k === 'ped') return side(line('abs(a3Wp.y - .42)', 1.6) + line('abs(a3Wp.y - 1.0)', 1.6)
      + 'float ku = (abs(a3Wn.x) > abs(a3Wn.z) ? a3Wp.z : a3Wp.x) / .5, kv = (a3Wp.y - .46) / .5;\n'
      + 'if (kv > 0. && kv < 1.) { vec2 kc = floor(vec2(fract(ku), kv) * 8.); float on = 0.;\n'            // 回紋：一格 8×8
      + 'if (kc.y < 1. || kc.x == 6.) on = 1.; if (kc.y > 6. && kc.x > 0. && kc.x < 7.) on = 1.; if (kc.x == 1. && kc.y > 2.) on = 1.;\n'
      + 'if (kc.y == 3. && kc.x > 0. && kc.x < 5.) on = 1.; if (kc.x == 4. && kc.y > 2. && kc.y < 6.) on = 1.;\n'
      + 'reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, vec3(.07, .03, .015) * a3lo, on); }\n');
    return '';
  }

  // 新舊兩套：主檔每次重建場景交一次；set(true/false) 換哪一套看得到
  let parts = { old: [], now: [], swap: [] }, isNew = q !== 'old', fresh = false;
  const listeners = [];
  function paint() {
    for (const m of parts.old) m.visible = !isNew;
    for (const m of parts.now) m.visible = isNew;
    for (const s of parts.swap) s.o.material = isNew ? s.now : s.old;
    if (typeof document !== 'undefined') document.documentElement.classList.toggle('lookNew', ON && isNew);
    for (const f of listeners) f(isNew);
  }
  const API = root.TroyLook = {
    on: ON, COL_SEG, kind, hex, glsl,
    use(p) { parts = p; fresh = true; paint(); },
    set(v) { isNew = !!v; paint(); },
    get isNew() { return isNew; },
  };

  const TF = root.TroyFeatures = root.TroyFeatures || {};
  TF.look = {
    init(host) {
      if (!ON || typeof document === 'undefined') return {};
      const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
      const b = document.createElement('button'); b.type = 'button'; b.id = 'lookBtn';
      for (const t of ['mousedown', 'pointerdown', 'keydown']) b.addEventListener(t, (e) => e.stopPropagation());   // 不要被當成「點畫面繼續」
      b.addEventListener('click', (e) => { e.stopPropagation(); b.blur(); API.set(!isNew); });
      listeners.push((v) => { b.innerHTML = '石柱與選單 按 O 切換<span class="' + (v ? '' : 'on') + '">舊</span><span class="' + (v ? 'on' : '') + '">新</span>'; });
      if (host.query.get('clean') !== '1') document.body.appendChild(b);
      window.addEventListener('keydown', (e) => {          // capture：暫停、大廳、字卡開著也能切
        const t = e.target;
        if (e.code !== 'KeyO' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''))) return;
        e.stopImmediatePropagation(); API.set(!isNew);
      }, true);
      paint();
      return {
        frame() {                                          // 場景剛建好：兩套都真的畫一格，第一次按 O 才不會為了編著色程式卡一下
          if (fresh === true) {
            fresh = 'drawn';
            for (const m of parts.old.concat(parts.now)) { m.visible = true; m.frustumCulled = false; }
          } else if (fresh === 'drawn') {
            fresh = false;
            for (const m of parts.old.concat(parts.now)) m.frustumCulled = true;
            paint();
          }
        },
      };
    },
  };
  const CSS = `
#lookBtn { position: fixed; right: 14px; bottom: 22px; z-index: 7990; font: 500 14px/1.4 "Noto Sans TC", sans-serif; padding: 5px 12px; border: 1px solid #C9A55C; border-radius: 0; background: rgba(12, 6, 4, .8); color: #E6DCC4; cursor: pointer; white-space: nowrap; }
#lookBtn span { opacity: .5; margin-left: .7em; }
#lookBtn span.on { opacity: 1; color: #E0865A; }
html.lookNew body :is(#pause .dkBox, #fail .dkBox, .feat-lobby .lbPanel, #calib:not(.inBelly) .storyCard) { background: #0C0604 !important; border: solid transparent !important; border-width: 16px 2px !important; border-image: url("data:image/svg+xml,%3Csvg%20xmlns%3D%27http%3A//www.w3.org/2000/svg%27%20width%3D%2736%27%20height%3D%2748%27%3E%3Crect%20width%3D%2736%27%20height%3D%2748%27%20fill%3D%27%23E6DCC4%27/%3E%3Cg%20transform%3D%27translate%282%200%29%27%3E%3Crect%20width%3D%2732%27%20height%3D%2716%27%20fill%3D%27%230C0604%27/%3E%3Cpath%20d%3D%27M0%2013H27V3H7V10H20V6.5H12M27%2013H32%27%20fill%3D%27none%27%20stroke%3D%27%23B94F1F%27%20stroke-width%3D%272%27/%3E%3C/g%3E%3Cg%20transform%3D%27translate%282%2032%29%27%3E%3Crect%20width%3D%2732%27%20height%3D%2716%27%20fill%3D%27%230C0604%27/%3E%3Cpath%20d%3D%27M0%2013H27V3H7V10H20V6.5H12M27%2013H32%27%20fill%3D%27none%27%20stroke%3D%27%23B94F1F%27%20stroke-width%3D%272%27/%3E%3C/g%3E%3C/svg%3E") 16 2 / 16px 2px / 0 round !important; outline: 2px solid #E6DCC4; outline-offset: 0; border-radius: 0 !important; box-shadow: none !important; padding-top: 7px !important; padding-bottom: 7px !important; color: #F2ECDD; }
html.lookNew body :is(#pause, #fail) { background: rgba(12,6,4,.62) !important; backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }
html.lookNew body :is(#pause .dkBox, #fail .dkBox, .feat-lobby .lbPanel, #calib:not(.inBelly) .storyCard) :is(h2, dt, summary, .q > span, #failHint, .where.why span) { color: #F2ECDD !important; text-shadow: none !important; }
html.lookNew body :is(#pause .dkBox, #fail .dkBox, .feat-lobby .lbPanel, #calib:not(.inBelly) .storyCard) :is(.where, .sub, dd, .note, .keysLine, .keysLine span, .scale small, .svHd span, .svNext) { color: rgba(242,236,221,.78) !important; }
html.lookNew body :is(#pause .dkBox, #fail .dkBox, .feat-lobby .lbPanel, #calib:not(.inBelly) .storyCard) .where b, html.lookNew body #pauseSet label, html.lookNew body .lbSet > label, html.lookNew body .lbSet .mlabel { color: #E0865A !important; }
html.lookNew body :is(#pause .dkBox, #fail .dkBox, .feat-lobby .lbPanel, #calib:not(.inBelly) .storyCard) .lbSet .mrow label { color: #F2ECDD !important; }
html.lookNew body :is(#pause, #fail, #win, #calib, #story, .feat-lobby) :is(.btns button, .scale label, .lbClose, .storyFoot button, .row button) { border-radius: 0 !important; box-shadow: none !important; background: transparent !important; border: 1px solid rgba(230,220,196,.55) !important; color: #F2ECDD !important; }
html.lookNew body :is(#pause, #fail, #win, #calib, #story, .feat-lobby) :is(.btns button.primary, .lbClose, .storyFoot button.primary, .row button.primary) { background: #B9542A !important; color: #F2ECDD !important; border-color: #B9542A !important; }
html.lookNew body :is(#pause, #fail, #win, #calib, #story, .feat-lobby) :is(.btns button, .scale label, .lbClose):hover { background: #E6DCC4 !important; color: #120804 !important; }
html.lookNew body :is(#pause, #fail, #win, #calib, #story, .feat-lobby) :is(.dkFold, #survey) { border-radius: 0 !important; background: none !important; border: 1px solid rgba(230,220,196,.28) !important; }
html.lookNew body :is(#pause, #fail, #win, #calib, #story, .feat-lobby) .dkFold > summary::after { color: #E0865A !important; }
html.lookNew body :is(#pause, #fail, #win, #calib, #story, .feat-lobby) .keysLine, html.lookNew body :is(#pause, #fail, #win, #calib, #story, .feat-lobby) :is(#pauseSet label, .lbSet > label, .lbSet > .mrow) { border-color: rgba(230,220,196,.28) !important; }
html.lookNew body :is(#pause, #fail, #win, #calib, #story, .feat-lobby) kbd { background: #0C0604 !important; color: #F2ECDD !important; border: 1px solid #C9A55C !important; border-radius: 0 !important; box-shadow: none !important; }
html.lookNew body :is(#pause, #fail, #win, #calib, #story, .feat-lobby) select { background: #0C0604 !important; color: #F2ECDD !important; border: 1px solid #C9A55C !important; border-radius: 0 !important; }
html.lookNew body :is(#pause, #fail, #win, #calib, #story, .feat-lobby) input[type=range], html.lookNew body :is(#pause, #fail, #win, #calib, #story, .feat-lobby) input[type=radio] { accent-color: #E0865A; } html.lookNew body :is(#pause, #fail, #win, #calib, #story, .feat-lobby) input[type=range] { background: none !important; border: 0 !important; }
html.lookNew :is(#pause .dkBox, #fail .dkBox, .feat-lobby .lbPanel, #calib:not(.inBelly) .storyCard) #failHint { background: none !important; }
html.lookNew body .feat-lobby .lbPanel dl{gap:5px 14px} html.lookNew body .feat-lobby .lbPanel .sub{margin-bottom:8px} html.lookNew body .feat-lobby .lbClose{margin-top:10px}
`;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
