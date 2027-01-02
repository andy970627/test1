// 手勢圖（原型，1/2）：左手放在鍵盤哪裡、哪根手指要按。使用者 1/2：「用四指放在 A 到 F 的手勢直接傳遞會比較直觀，因為大多數遊戲是 WASD」。
//   鍵名和手指都從「按鍵設定」算出來，不寫死：換一份 binding，圖就跟著換。放進遊戲時 binding 由主檔的 FEET_KEYS、FIT、ERGO_TURN 產生。
//   手的樣子照已選的「粗壯・黑色」（feat-hands.js 的 H3）：黑底米白線、護腕一圈回紋帶。
(function (root) {
  'use strict';
  const U = 64, ROWS = [['QWERTYU', 1.5, 0], ['ASDFGHJ', 1.75, 1], ['ZXCVBNM', 2.25, 2]];
  const KEY = {};                                    // code → 鍵帽中心與寬（單位：像素，鍵帽一格 64）
  for (const [s, x, r] of ROWS) [...s].forEach((c, i) => { KEY['Key' + c] = { t: c, x: (x + i + .5) * U, y: (r + .5) * U, w: U }; });
  KEY.ShiftLeft = { t: 'Shift', x: 1.125 * U, y: 2.5 * U, w: 2.25 * U };
  KEY.Space = { t: '空白鍵', x: 6.4 * U, y: 3.5 * U, w: 5.3 * U };

  // 各套按鍵：role → 鍵。left／right＝左右腳，sideL／sideR＝往旁邊走，turnL／turnR＝轉頭，breath＝屏息
  const BINDINGS = {
    fit: { name: '試玩版現在的', left: 'KeyD', right: 'KeyF', sideL: 'KeyA', sideR: 'KeyS', breath: 'Space' },
    sd: { name: 'S D 踩、A F 轉頭', left: 'KeyS', right: 'KeyD', turnL: 'KeyA', turnR: 'KeyF', breath: 'Space' },
    wasd: { name: '假設改成空白鍵打拍', beat: 'Space', fwd: 'KeyW', sideL: 'KeyA', sideR: 'KeyD' },
  };
  const WORD = { left: '左腳', right: '右腳', sideL: '← 移', sideR: '移 →', turnL: '← 轉', turnR: '轉 →', breath: '屏息', beat: '打拍', fwd: '↑ 前', };
  const MAIN = new Set(['left', 'right', 'beat']);   // 這幾個是本作特有的，最亮；其他只淡淡標

  const HOME = { pinky: 'KeyA', ring: 'KeyS', middle: 'KeyD', index: 'KeyF', thumb: 'Space' };
  const WASD = { pinky: 'ShiftLeft', ring: 'KeyA', middle: 'KeyW', index: 'KeyD', thumb: 'Space' };
  /** 手該放哪一排：有用到 W 就是 WASD，不然四指放 A S D F */
  const restOf = b => (Object.values(b).includes('KeyW') ? WASD : HOME);
  /** 鍵 → 哪根手指按 */
  function fingerOf(b, code) { const r = restOf(b); return Object.keys(r).find(f => r[f] === code) || null; }
  const roleOf = (b, code) => Object.keys(b).find(r => r !== 'name' && b[r] === code) || null;

  if (typeof module !== 'undefined' && module.exports) { module.exports = { BINDINGS, KEY, HOME, WASD, restOf, fingerOf, roleOf }; return; }

  const FING = ['pinky', 'ring', 'middle', 'index'];
  const P = a => a.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
  /** 一根手指：指根 k → 指尖 t，前細後粗、指尖切角 */
  function fingerPoly(k, t, w0, w1) {
    const dx = t[0] - k[0], dy = t[1] - k[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, nx = -uy, ny = ux, c = w1 * .32;
    const at = (d, s) => [k[0] + ux * d + nx * s, k[1] + uy * d + ny * s];
    return [at(-14, w0 / 2), at(l * .5, w0 / 2 * .97), at(l - c, w1 / 2), at(l, w1 / 2 - c), at(l, -w1 / 2 + c), at(l - c, -w1 / 2), at(l * .5, -w0 / 2 * .97), at(-14, -w0 / 2)];
  }
  function meander(x, y, w, h, n) {
    const s = w / n; let d = '';
    for (let i = 0; i < n; i++) { const a = x + i * s, q = (u, v) => (a + u * s).toFixed(1) + ' ' + (y + v * h).toFixed(1); d += `M${q(.1, .8)}L${q(.1, .2)}L${q(.84, .2)}L${q(.84, .8)}L${q(.36, .8)}L${q(.36, .5)}L${q(.62, .5)}`; }
    return d;
  }

  /** 建一張圖。opt.side：要不要標次要的鍵（側移、屏息） */
  function make(host, binding, opt) {
    opt = { side: true, ...opt };
    let B = binding, mix = 1, raf = 0; const down = new Set(), lift = {};
    const still = () => root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '66 -14 452 462'); svg.setAttribute('class', 'hg'); svg.setAttribute('role', 'img'); host.appendChild(svg);
    function draw() {
      const rest = restOf(B), pos = f => {
        const a = KEY[WASD[f]], b = KEY[rest[f]], e = mix, hit = [...down].some(c => fingerOf(B, c) === f) ? 1 : 0;
        const th = f === 'thumb', lx = th ? 5.95 * U : 0;
        return [th ? lx - (1 - e) * (rest === HOME ? U * .9 : 0) : a.x + (b.x - a.x) * e, (th ? 3.5 * U + 2 : a.y + (b.y - a.y) * e + 15) + hit * 5];
      };
      const shift = (rest === HOME ? (1 - mix) * -U * .95 : -U * .95), ox = 4.02 * U + shift;     // 手掌中心
      const tips = Object.fromEntries([...FING, 'thumb'].map(f => [f, pos(f)]));
      const kn = { pinky: [ox - 78, 268], ring: [ox - 27, 252], middle: [ox + 24, 248], index: [ox + 74, 258], thumb: [ox + 84, 338] };
      const polys = FING.map(f => fingerPoly(kn[f], tips[f], f === 'pinky' ? 42 : 47, f === 'pinky' ? 33 : 38)).concat([fingerPoly(kn.thumb, tips.thumb, 54, 42)]);
      const palm = [[ox - 101, 268], [ox - 84, 252], [ox + 84, 246], [ox + 102, 268], [ox + 110, 330], [ox + 62, 392], [ox - 60, 392], [ox - 98, 330]];
      const cuff = [[ox - 64, 388], [ox + 64, 388], [ox + 70, 434], [ox - 70, 434]], arm = [[ox - 60, 430], [ox + 60, 430], [ox + 84, 520], [ox - 84, 520]];
      const solid = [arm, palm, ...polys, cuff];
      let h = '';
      // 鍵帽
      for (const [code, k] of Object.entries(KEY)) {
        if (k.x > 7.8 * U && code !== 'Space') continue;
        const r = roleOf(B, code), main = MAIN.has(r), used = !!r && (main || opt.side), on = down.has(code), dy = on ? 5 : 0, x = k.x - k.w / 2 + 3, y = k.y - U / 2 + 3 + dy, w = k.w - 6, hh = U - 8;
        h += `<g class="k ${main ? 'main' : used ? 'used' : 'idle'}${on ? ' on' : ''}"><rect class="base" x="${x}" y="${y + 3}" width="${w}" height="${hh}" rx="5"/><rect class="cap" x="${x}" y="${y}" width="${w}" height="${hh - 3}" rx="5"/>`;
        if (rest === HOME && mix === 1 && k.y < U && k.x < 5.6 * U) h += '';   // 上一排的字讓給「左腳」「右腳」
        else h += code === 'Space' ? `<text x="${k.x + 60}" y="${y + 36}" class="t sp">${k.t}</text>` : `<text x="${k.x}" y="${y + (code === 'ShiftLeft' ? 34 : 23)}" class="t">${k.t}</text>`;
        h += '</g>';
      }
      // 手：先畫米白的外圈，再疊黑色，外框就只剩整隻手的輪廓
      h += `<g class="out">${solid.map(s => `<polygon points="${P(s)}"/>`).join('')}</g><g class="ink">${solid.map(s => `<polygon points="${P(s)}"/>`).join('')}</g>`;
      [...FING, 'thumb'].forEach((f, i) => { if ([...down].some(c => fingerOf(B, c) === f)) h += `<polygon class="press" points="${P(polys[i])}"/>`; });
      h += '<g class="ln">';
      for (const f of FING) { const k = kn[f], t = tips[f], m = u => [k[0] + (t[0] - k[0]) * u, k[1] + (t[1] - k[1]) * u], a = m(.34), b = m(.66); h += `<path d="M${a[0] - 11} ${a[1]}h22M${b[0] - 9} ${b[1]}h18"/>`; }
      h += `<path d="M${ox - 52} 262v26M${ox - 1} 256v28M${ox + 49} 258v26"/><path d="M${ox - 66} 396H${ox + 66}M${ox - 69} 427H${ox + 69}"/><path d="${meander(ox - 62, 399, 124, 26, 4)}"/></g>`;
      // 每根手指在做什麼：寫在手指正上方那一排
      for (const [r, code] of Object.entries(B)) {
        if (r === 'name') continue; const main = MAIN.has(r), k = KEY[code]; if (!main && !opt.side) continue;
        if (code === 'Space') { h += `<text class="lab ${main ? 'main' : ''}" x="${k.x + 60}" y="${k.y + 52}">${WORD[r]}</text>`; continue; }
        const y = rest === HOME ? KEY.KeyQ.y + 8 : code === 'KeyW' ? -2 : KEY.KeyA.y + 50; if (rest !== HOME && code !== 'KeyW') continue;
        if (code === 'KeyW') continue;
        const w = main ? 58 : 63; h += `<rect class="tag ${main ? 'main' : ''}" x="${k.x - w / 2}" y="${y - 21}" width="${w}" height="30" rx="4"/><text class="lab ${main ? 'main' : ''}" x="${k.x}" y="${y}">${WORD[r]}</text>`;
      }
      svg.innerHTML = h;
      svg.setAttribute('aria-label', '左手四指放在 ' + FING.map(f => KEY[rest[f]].t).join(' ') + '，拇指放空白鍵');
    }
    draw();
    return {
      el: svg,
      bind(b) { B = b; down.clear(); draw(); },
      side(v) { opt.side = v; draw(); },
      press(code, on) { if (on ? down.has(code) : !down.has(code)) return; on ? down.add(code) : down.delete(code); draw(); },
      clear() { if (down.size) { down.clear(); draw(); } },
      /** 手從 WASD 往右滑一格，停在該放的位置 */
      slide(wait) {
        cancelAnimationFrame(raf); if (still() || restOf(B) === WASD) { mix = 1; draw(); return; }
        const t0 = performance.now() + (wait == null ? 500 : wait); mix = 0; draw();
        const f = t => { const u = Math.min(1, Math.max(0, (t - t0) / 420)), m = 1 - (1 - u) ** 3; if (m !== mix) { mix = m; draw(); } if (u < 1) raf = requestAnimationFrame(f); }; raf = requestAnimationFrame(f);
      },
    };
  }
  root.HandGuide = { make, BINDINGS, KEY, HOME, WASD, restOf, fingerOf, roleOf };
})(typeof window !== 'undefined' ? window : globalThis);
