// 新功能檔：牆和地的樣子——甲「素面加紋帶」（使用者 2027-01-02 在決定卡選，預設開）。約定：docs/process/architecture.md 第 6 節。
//   牆面素色，花紋只放在兩條帶子上：牆腳深色帶、頭頂高度一圈回紋；地板是大石板、細褐線。?look=old 看原本的小磚縫和黑方格。
//   主檔的 A3 色票、a3StoneGlsl、a3FloorMat 讀 TroyLook；只有陶瓶畫美術（art=3）用得到，不動碰撞和規則。
//   決定紀錄：docs/decisions/2027-01-02-美術大方向選甲素面加紋帶.md
(function (root) {
  'use strict';
  const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('look') : null;

  const PAL = { C_WALL: 0xd9884e, C_FLOOR: 0x9c4f2a, C_WOOD: 0x7c3a1e };   // 牆、地、木頭三種陶土色，拉開深淺
  const DADO = { h: .46, k: .5, line2: .12 };              // 牆腳深色帶：高度（公尺）、壓暗倍數、第二條線再往上多少
  const BAND = { y: 2.5, h: .42, gap: .07 };               // 回紋帶：下緣高度、帶寬（也是一格花的寬度）、上下邊線離帶子多遠
  const FLOOR = { line: '#5a2a12', px: 5, n: 3, rep: 8, size: 1024 };      // 地板：線色、線寬（貼圖像素）、一張貼圖幾塊、幾公尺重複一次、貼圖大小

  const f = (x) => x.toFixed(4);
  const rgb = (h, m) => 'vec3(' + [h >> 16, h >> 8 & 255, h & 255].map((v) => f(v / 255 * (m == null ? 1 : m))).join(',') + ')';

  // 回紋一格 8×8：1＝有花。取四點平均再用，斜看和走動時邊緣不會一格一格跳
  const KEY_FN = [
    'float a3keyAt(vec2 p) {',
    '  if (p.y <= 0. || p.y >= 1.) return 0.;',
    '  vec2 c = floor(vec2(fract(p.x), p.y) * 8.);',
    '  if (c.y < 1. || c.x == 6.) return 1.;',
    '  if (c.y > 6. && c.x > 0. && c.x < 7.) return 1.;',
    '  if (c.x == 1. && c.y > 2.) return 1.;',
    '  if (c.y == 3. && c.x > 0. && c.x < 5.) return 1.;',
    '  return c.x == 4. && c.y > 2. && c.y < 6. ? 1. : 0.;',
    '}',
    'float a3key(vec2 p, vec2 dx, vec2 dy) {',
    '  return .25 * (a3keyAt(p + .125 * dx + .375 * dy) + a3keyAt(p - .375 * dx + .125 * dy) + a3keyAt(p + .375 * dx - .125 * dy) + a3keyAt(p - .125 * dx - .375 * dy));',
    '}', ''].join('\n');
  const KEY_AVG = .55;                                     // 遠到看不清花紋時，改成這個平均深淺的素帶（不是消失，也不會閃）

  /** 牆面的畫法（接在分階之後）；A3＝主檔的色票。 */
  function wall(A3) {
    const LINE = rgb(A3.C_LINE), DIM = rgb(A3.C_WALL, .2);   // 亮處黑褐線；暗處淡赤陶線，不然看不到
    const ink = (k) => 'reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, a3ink, ' + k + ');\n';
    const line = (y, px) => '{ float d = abs(a3Wp.y - ' + f(y) + '); ' + ink('(1. - smoothstep(a3fy * ' + f(px * .5) + ', a3fy * ' + f(px * .5 + 1) + ', d)) * (1. - smoothstep(.10, .22, a3fy))') + '}\n';
    return 'if (abs(a3Wn.y) < .5) {\n'
      + 'float a3u = abs(a3Wn.x) > abs(a3Wn.z) ? a3Wp.z : a3Wp.x; float a3fy = max(fwidth(a3Wp.y), 1e-5);\n'
      + 'vec3 a3ink = mix(' + DIM + ', ' + LINE + ', a3lo);\n'
      + 'reflectedLight.directDiffuse *= mix(1., ' + f(DADO.k) + ', 1. - smoothstep(' + f(DADO.h) + ' - a3fy, ' + f(DADO.h) + ' + a3fy, a3Wp.y));\n'
      + line(DADO.h, 2.2) + line(DADO.h + DADO.line2, 1.2)
      + '{ vec2 kp = vec2(a3u, a3Wp.y - ' + f(BAND.y) + ') / ' + f(BAND.h) + '; vec2 kx = dFdx(kp), ky = dFdy(kp);\n'
      + 'float kw = max(abs(kx.x) + abs(ky.x), abs(kx.y) + abs(ky.y));\n'
      + 'float kin = smoothstep(-.5 * a3fy, .5 * a3fy, a3Wp.y - ' + f(BAND.y) + ') * (1. - smoothstep(-.5 * a3fy, .5 * a3fy, a3Wp.y - ' + f(BAND.y + BAND.h) + '));\n'
      + 'float on = mix(a3key(kp, kx, ky), ' + f(KEY_AVG) + ' * kin, smoothstep(.06, .16, kw));\n' + ink('on') + '}\n'
      + line(BAND.y - BAND.gap, 1.4) + line(BAND.y + BAND.h + BAND.gap, 1.4) + '}';
  }

  /** 地板貼圖：大石板、細褐線。底色留白，乘上 C_FLOOR。 */
  function floorCanvas(doc) {
    const N = FLOOR.size, n = FLOOR.n, cs = N / n, c = doc.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, N, N);
    let sd = 11; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
    const G = []; for (let i = 0; i <= n; i++) { G[i] = []; for (let j = 0; j <= n; j++) { const e = i === 0 || i === n || j === 0 || j === n, r = () => (e ? 0 : (rnd() - .5) * cs * .3); G[i][j] = [i * cs + r(), j * cs + r()]; } }
    x.strokeStyle = FLOOR.line; x.lineWidth = FLOOR.px; x.lineJoin = 'round';
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { x.beginPath(); [G[i][j], G[i + 1][j], G[i + 1][j + 1], G[i][j + 1]].forEach((p, k) => (k ? x.lineTo(...p) : x.moveTo(...p))); x.closePath(); x.stroke(); }
    return c;
  }

  const API = root.TroyLook = { on: q !== 'old' && q !== '0', PAL, DADO, BAND, FLOOR, KEY_FN, wall, floorCanvas };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
