// 新功能檔：石柱、神像台座、城門鐵件的造型（使用者 2026-12-25 選 A1「直紋柱＋回紋台座」，預設開）。約定：docs/process/architecture.md 第 6 節。
//   直紋柱＋回紋台座，磚縫只留在牆上，城門鐵件改深褐。主檔 a3Apply 讀 TroyStone 換材質；?stone=old 看原本的（全部畫成磚）。
//   只有陶瓶畫美術（?art=3）會用到；不動碰撞和規則。決定紀錄：docs/decisions/2026-12-25-石柱與台座造型.md
(function (root) {
  'use strict';
  const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('stone') : null;

  const IRON = 0x2a120a;                                   // 鐵箍、鐵托架：深褐，不和牆同色
  const COL_SEG = 16;                                      // 石柱的邊數（其他圓柱 6 邊；直紋要圓一點才看得出來）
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
  /** 這種零件的底色；old＝原本會用的陶土色。 */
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

  const API = root.TroyStone = { on: q !== 'old' && q !== '0', COL_SEG, kind, hex, glsl };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
