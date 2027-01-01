// 美術方向草圖（1/2 設計串，只在 /tmp 的副本用，不進遊戲）：?look=a|b|c
(function () {
  const QS = new URLSearchParams(location.search), q = QS.get('look') || 'now', NIGHT = QS.get('night') === '1'; if (q === 'now' && !NIGHT) return;
  const f = x => x.toFixed(4);
  const rgb = (h, m) => 'vec3(' + [h >> 16, h >> 8 & 255, h & 255].map(v => f(v / 255 * (m == null ? 1 : m))).join(',') + ')';
  window.ART_LOOK = function (E) {
    const A3 = E.A3, THREE = E.THREE;
    const P = {
      a: { WALL: 0xd9884e, FLOOR: 0x9c4f2a, WOOD: 0x7c3a1e },
      b: { WALL: 0xd4955c, FLOOR: 0x8f4a2a, WOOD: 0x74361c, HOUSE: 0xc9683a },
      now: { WALL: A3.C_WALL, FLOOR: A3.C_FLOOR, WOOD: A3.C_WOOD },
    }[q]; if (!P) return;
    A3.C_WALL = P.WALL; A3.C_FLOOR = P.FLOOR; A3.C_WOOD = P.WOOD;
    if (NIGHT) A3.C_SKY = 0x05080f;
    const LINE = rgb(A3.C_LINE), DIL = rgb(P.WALL, .46), DARKL = rgb(P.WALL, .2);
    // 一條線：d＝到線的距離（世界單位或格），w＝線寬像素；亮處用 col，暗處淡掉
    const line = (d, w, col) => '{ float q = ' + d + '; float fw = max(fwidth(q), 1e-5); float sl = (1. - smoothstep(fw * ' + f(w * .5) + ', fw * ' + f(w * .5 + 1) + ', q)) * (1. - smoothstep(.10, .22, fw));\n'
      + 'reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, mix(' + DARKL + ', ' + col + ', a3lo), sl); }\n';
    const head = 'if (abs(a3Wn.y) < .5) {\n float u = abs(a3Wn.x) > abs(a3Wn.z) ? a3Wp.z : a3Wp.x; float y = a3Wp.y; float fy = max(fwidth(y), 1e-5);\n';
    // 牆腳深色帶：腳下一條深赤陶，上緣兩條線（陶瓶畫的「地線」）
    const dado = ' float bs = 1. - smoothstep(.46 - fy, .46 + fy, y);\n reflectedLight.directDiffuse *= mix(1., .5, bs);\n' + line('abs(y - .46)', 2.2, LINE) + line('abs(y - .58)', 1.2, LINE);
    // 回紋帶：固定高度繞全城一圈
    const key = (y0, hgt) => ' { float kv = (y - ' + f(y0) + ') / ' + f(hgt) + '; float ku = u / ' + f(hgt) + ';\n'
      + ' if (kv > 0. && kv < 1.) { vec2 kc = floor(vec2(fract(ku), kv) * 8.); float on = 0.;\n'
      + ' if (kc.y < 1. || kc.x == 6.) on = 1.; if (kc.y > 6. && kc.x > 0. && kc.x < 7.) on = 1.; if (kc.x == 1. && kc.y > 2.) on = 1.;\n'
      + ' if (kc.y == 3. && kc.x > 0. && kc.x < 5.) on = 1.; if (kc.x == 4. && kc.y > 2. && kc.y < 6.) on = 1.;\n'
      + ' float far = 1. - smoothstep(.05, .12, fwidth(ku));\n'
      + ' reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, mix(' + DARKL + ', ' + LINE + ', a3lo), on * far); } }\n'
      + line('abs(y - ' + f(y0 - .07) + ')', 1.4, LINE) + line('abs(y - ' + f(y0 + hgt + .07) + ')', 1.4, LINE);
    // 大石塊：一層 .8 公尺、一塊 1.8 公尺，錯縫；用淡褐線（稀釋釉的顏色），不用黑線
    const ashlar = ' { float r = y / .8; float row = floor(r); float c = u / 1.8 + .5 * mod(row, 2.) + .17 * row;\n'
      + line('abs(fract(r + .5) - .5)', 1.5, DIL).replace(DARKL, rgb(P.WALL, .1)).replace(/fwidth\(q\)/, 'fwidth(r)') + line('abs(fract(c + .5) - .5)', 1.5, DIL).replace(DARKL, rgb(P.WALL, .1)).replace(/fwidth\(q\)/, 'fwidth(c)') + ' }\n';
    const wallGlsl = { now: null, a: head + dado + key(2.5, .42) + '}', b: head + ashlar + line('abs(y - .8)', 2., LINE) + '}' }[q];
    const LK = window.LK = { wall: wallGlsl };
    if (q === 'b' && window.TroyStone) {
      const g0 = TroyStone.glsl; TroyStone.glsl = (k, A) => k === 'house' ? head + dado + '}' : g0(k, A);
      LK.part = (o, kind) => o.userData.house ? E.a3Toon(P.HOUSE, o.material.side, false, 'house') : null;
    }
    const AMB = NIGHT ? 'reflectedLight.indirectDiffuse = vec3(.050, .078, .150) * (a3Amb / .09) * (1. - clamp(a3st, 0., 1.));' : null;
    if (NIGHT) {
      LK.toon = function (m) {
        if (m.__n) return m; m.__n = 1;
        const ob = m.onBeforeCompile; m.onBeforeCompile = sh => { ob(sh); sh.fragmentShader = sh.fragmentShader.replace('reflectedLight.indirectDiffuse = diffuseColor.rgb * a3Amb;', AMB); };
        const ck = m.customProgramCacheKey; m.customProgramCacheKey = () => ck() + 'N';
        return m;
      };
    }
    // 地面
    if (NIGHT) LK.floorPost = m => { const ob = m.onBeforeCompile; m.onBeforeCompile = sh => { ob(sh); sh.fragmentShader = sh.fragmentShader.replace('reflectedLight.indirectDiffuse = diffuseColor.rgb * a3Amb;', AMB); }; m.customProgramCacheKey = () => 'a3toonmapN'; };
    if (q !== 'now') LK.floor = function (w, h) {
      if (A3.mats.floorTex) return A3.mats.floorTex;
      const N = 1024, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, N, N);
      let sd = 11; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
      let rep = 8;
      if (q === 'b') {                               // 夯土：沒有石板線，只有零星的小石子和短刮痕
        rep = 7; x.strokeStyle = '#6b3418'; x.fillStyle = '#6b3418'; x.lineCap = 'round';
        for (let i = 0; i < 70; i++) { const px = rnd() * N, py = rnd() * N, a = rnd() * 6.28, l = 6 + rnd() * 16; x.lineWidth = 2 + rnd() * 2; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l * .4); x.stroke(); }
        for (let i = 0; i < 46; i++) { x.beginPath(); x.ellipse(rnd() * N, rnd() * N, 3 + rnd() * 5, 2 + rnd() * 3, rnd() * 3, 0, 6.29); x.fill(); }
      } else {                                       // 大石板：2.7 公尺一塊、細的褐線
        const n = 3, cs = N / n, G = [];
        for (let i = 0; i <= n; i++) { G[i] = []; for (let j = 0; j <= n; j++) { const e = i === 0 || i === n || j === 0 || j === n; G[i][j] = [i * cs + (e ? 0 : (rnd() - .5) * cs * .3), j * cs + (e ? 0 : (rnd() - .5) * cs * .3)]; } }
        x.strokeStyle = '#5a2a12'; x.lineWidth = 5; x.lineJoin = 'round';
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const qd = [G[i][j], G[i + 1][j], G[i + 1][j + 1], G[i][j + 1]]; x.beginPath(); x.moveTo(...qd[0]); for (const p of qd.slice(1)) x.lineTo(...p); x.closePath(); x.stroke(); }
      }
      const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(w / rep, h / rep); t.anisotropy = 8;
      const m = new THREE.MeshToonMaterial({ color: A3.C_FLOOR, map: t, gradientMap: E.a3Grad() });
      m.onBeforeCompile = sh => { Object.assign(sh.uniforms, E.A3UF); let g = E.A3_STEP_GLSL; if (AMB) g = g.replace('reflectedLight.indirectDiffuse = diffuseColor.rgb * a3Amb;', AMB); sh.fragmentShader = 'uniform vec3 a3T; uniform vec3 a3S; uniform float a3Amb; uniform vec3 a3G;\n' + sh.fragmentShader.replace('#include <aomap_fragment>', g + '\n#include <aomap_fragment>'); };
      m.customProgramCacheKey = () => 'a3toonmapL' + q + (NIGHT ? 'N' : ''); m.extensions = { derivatives: true }; m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -4;
      return (A3.mats.floorTex = m);
    };
  };
})();
