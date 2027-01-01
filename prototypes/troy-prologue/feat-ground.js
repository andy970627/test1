// 新功能檔：腳印、格子與聲圈（12/15，畫面角色；使用者 12/15 21:45 定案）。約定：docs/process/architecture.md 第 6 節。
//   只讀規則狀態與事件，不改規則、不叫聲音：
//   1 腳印：每一步（step_masked／step_loud）在腳下留一個淡腳印，左右交替，幾秒內慢慢淡掉；燈亮（game.manual.on，自己一步一步踩）時腳印半透明。
//      踩歪出聲的那一步腳印帶一點橘。
//   2 格子（地面波形甲「格子當尺」）：腳邊一格＝一步（規則 STRIDE_LEN 0.9 公尺），每 RUN_R（8 公尺，跑步被聽到的距離）一條粗縫。
//      格子只畫在玩家附近、越遠越淡；格線不動。每一下低鼓（g.bass，BASS_PERIOD 2.4 秒）格子和腳印一起微微亮一下再退（每秒不到半次，不算閃爍）。
//   3 聲圈：最響的一擊落下（掩護窗開始，game.cycle.blind 由關轉開）從腳下擴出一圈大聲圈，剛好擴到 8 公尺粗縫；
//      被追殺中（game.hunted）腳下連續冒細波紋。減少動態（motion=reduce）時不畫細波紋、低鼓不亮。
//   關掉對照：網址加 ?ground=0。
(function () {
  'use strict';
  const TF = window.TroyFeatures = window.TroyFeatures || {};
  const FX = {
    printN: 48, printLife: 7, printOp: 0.38, printOpLit: 0.19,      // 腳印：最多幾個、幾秒淡完、平常／燈亮時的不透明度
    printCol: 0xe6dcc4, printLoudCol: 0xf08a4a,                    // 米白（暗處亮處都看得到，和聲音波紋同色）、踩歪出聲帶橘
    gridR: 7, seamR: 13, gridOp: 0.10, seamOp: 0.22, pulse: 0.16, pulseDecay: 1.1,
    gridCol: [0.902, 0.863, 0.769],                                 // 米白（和陶瓶畫 C_CREAM 同色）
    bigCol: 0xe6dcc4, bigOp: 0.5, bigDur: 1.5,                     // 最響一擊的大聲圈
    fineCol: 0xd8624a, fineOp: 0.28, fineR: 2.6, fineDur: 1.0, fineGap: 0.45,   // 被追的細波紋（暗紅橘）
  };
  TF.ground = {
    init(host) {
      const T = (host.rules && host.rules.T) || {};
      const CELL = Number(T.STRIDE_LEN) || 0.9, SEAM = Number(T.RUN_R) || 8;
      let built = false, THREE = null, grid = null, prints = [], pi = 0, side = 1, last = null;
      // 12/24 試玩：?ring=fit 大聲圈擴到底、消失的那一刻＝大衝不能按的那一刻（掩護窗 0.6 秒）；沒帶＝照舊亮 1.5 秒（後 0.9 秒按了沒反應）
      const FIT = !!(host.query && host.query.get('ring') === 'fit');
      let rings = [], prevBlind = false, lastBass = null, pulse = 0, fineAt = 0;
      const build = () => {
        if (built) return true;
        const v = host.view(); THREE = v.THREE; if (!THREE) return false;
        // 格子：跟著玩家走的一塊板，著色器用世界座標畫線（格線本身固定在地上，不會跟著動）
        const S = FX.seamR * 2;
        const mat = new THREE.ShaderMaterial({
          transparent: true, depthWrite: false, extensions: { derivatives: true },
          polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
          uniforms: {
            uC: { value: new THREE.Vector2() }, uCell: { value: CELL }, uSeam: { value: SEAM },
            uGR: { value: FX.gridR }, uSR: { value: FX.seamR }, uOp: { value: FX.gridOp }, uSOp: { value: FX.seamOp },
            uPulse: { value: 0 }, uCol: { value: new THREE.Vector3(...FX.gridCol) },
          },
          vertexShader: 'varying vec2 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }',
          fragmentShader: [
            'uniform vec2 uC; uniform float uCell, uSeam, uGR, uSR, uOp, uSOp, uPulse; uniform vec3 uCol; varying vec2 vW;',
            'float lineOf(vec2 c, float wpx){ vec2 f = fwidth(c); vec2 g = abs(fract(c - 0.5) - 0.5) / max(f, 1e-4); return 1.0 - clamp(min(g.x, g.y) / wpx, 0.0, 1.0); }',
            'void main(){',
            '  float d = distance(vW, uC);',
            '  vec2 c = vW / uCell; float aa = clamp(1.6 - length(fwidth(c)) * 2.2, 0.0, 1.0);',   // 太斜太遠格子會糊成一片（會閃），那裡就不畫細格
            '  float g = lineOf(c, 1.0) * aa * (1.0 - smoothstep(uGR * 0.45, uGR, d));',
            '  float s = lineOf(vW / uSeam, 2.2) * (1.0 - smoothstep(uSR * 0.6, uSR, d));',
            '  float a = g * (uOp + uPulse) + s * (uSOp + uPulse * 0.6);',
            '  if (a < 0.003) discard;',
            '  gl_FragColor = vec4(uCol, a);',
            '}',
          ].join('\n'),
        });
        grid = new THREE.Mesh(new THREE.PlaneGeometry(S, S), mat);
        grid.rotation.x = -Math.PI / 2; grid.renderOrder = 2; grid.frustumCulled = false;
        host.group.add(grid);
        // 腳印：一個橢圓的鞋底＋一個小圓的腳尖，平放
        const sole = new THREE.Shape(); sole.absellipse(0, 0, 0.075, 0.12, 0, Math.PI * 2, false, 0);
        const toe = new THREE.Path(); toe.absellipse(0, 0.16, 0.055, 0.045, 0, Math.PI * 2, false, 0);
        const geo = new THREE.ShapeGeometry([sole, new THREE.Shape(toe.getPoints(16))]); geo.rotateX(-Math.PI / 2);
        for (let i = 0; i < FX.printN; i++) {
          const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: FX.printCol, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
          m.visible = false; m.renderOrder = 3; host.group.add(m);
          prints.push({ m, life: 0, lit: false });
        }
        built = true; return true;
      };
      const ringGeo = {};
      const addRing = (x, y, z, r1, col, op, dur, thin) => {
        const key = thin ? 'thin' : 'wide';
        if (!ringGeo[key]) { ringGeo[key] = new THREE.RingGeometry(thin ? 0.97 : 0.93, 1, 64); ringGeo[key].rotateX(-Math.PI / 2); }
        let r = rings.find(q => q.life <= 0);
        if (!r) {
          if (rings.length >= 24) r = rings.reduce((a, b) => (a.life < b.life ? a : b));
          else { r = { m: new THREE.Mesh(ringGeo[key], new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })) }; r.m.renderOrder = 3; host.group.add(r.m); rings.push(r); }
        }
        r.m.geometry = ringGeo[key]; r.m.material.color.setHex(col); r.m.position.set(x, y + 0.05, z);
        Object.assign(r, { life: 1, r1, op, dur }); r.m.visible = true;
      };
      const clearAll = () => {
        for (const p of prints) { p.life = 0; p.m.visible = false; }
        for (const r of rings) { r.life = 0; r.m.visible = false; }
        last = null; prevBlind = false; lastBass = null; pulse = 0; fineAt = 0;
        if (grid) grid.visible = false;
      };
      const footY = P => (Number(P.y) || 0) + (Number(P.floorY) || 0);   // 地形甲：站上台階、瓦礫時跟著抬高（規則 P.floorY）
      const playing = g => !!(g && g.phase === 'play' && g.player && !g.player.inBelly);
      return {
        start() { if (build()) clearAll(); },
        menu() { clearAll(); },
        event(e) {
          if (!e || e.type !== 'sfx' || (e.a !== 'step_masked' && e.a !== 'step_loud')) return;
          const g = host.game(); if (!playing(g) || !build()) return;
          const P = g.player, x = Number.isFinite(e.x) ? e.x : P.x, z = Number.isFinite(e.z) ? e.z : P.z, y = footY(P);
          // 方向：從上一個腳印到這一個；第一步用玩家朝向
          let yaw = Number(P.yaw) || 0;
          if (last && Math.hypot(x - last.x, z - last.z) > 0.05) yaw = Math.atan2(x - last.x, z - last.z);
          else if (last) yaw = last.yaw;
          side = -side;
          const ox = Math.cos(yaw) * 0.16 * side, oz = -Math.sin(yaw) * 0.16 * side;
          const p = prints[pi]; pi = (pi + 1) % prints.length;
          p.m.position.set(x + ox, y + 0.02, z + oz); p.m.rotation.set(0, yaw + Math.PI, 0);
          p.m.material.color.setHex(e.a === 'step_loud' ? FX.printLoudCol : FX.printCol);
          p.life = 1; p.m.visible = true;
          last = { x, z, yaw };
        },
        frame({ dt }) {
          const g = host.game();
          if (!built) { if (!g || !build()) return; }
          const on = playing(g);
          const P = on ? g.player : null, now = host.now();
          const reduced = host.reduced();
          const lit = !!(on && g.manual && g.manual.on);
          dt = Math.min(0.1, Math.max(0, dt || 0));   // frame 的 dt 是秒
          // 低鼓：音訊時鐘越過 anchor + k × period 就亮一下
          if (on && now != null && g.bass && Number.isFinite(g.bass.anchor)) {
            const per = g.bass.period || T.BASS_PERIOD || 2.4, k = Math.floor((now - g.bass.anchor) / per + 1e-9);
            if (lastBass != null && k > lastBass && !reduced) pulse = 1;
            lastBass = k;
          }
          pulse = Math.max(0, pulse - dt / FX.pulseDecay);
          const pk = pulse * pulse;
          if (grid) {
            grid.visible = on;
            if (on) {
              grid.position.set(P.x, (footY(P)) + 0.035, P.z);
              grid.material.uniforms.uC.value.set(P.x, P.z);
              grid.material.uniforms.uPulse.value = FX.pulse * pk * (lit ? 0.6 : 1);
            }
          }
          for (const p of prints) if (p.life > 0) {
            p.life = Math.max(0, p.life - dt / FX.printLife);
            const base = lit ? FX.printOpLit : FX.printOp;
            p.m.material.opacity = base * Math.min(1, p.life * 2.2) * (1 + 0.35 * pk);
            if (p.life <= 0 || !on) { p.m.visible = false; if (!on) p.life = 0; }
          }
          if (on) {
            const y = footY(P);
            const blind = (host.heard ? host.heard().blind : !!(g.cycle && g.cycle.blind));
            if (blind && !prevBlind) addRing(P.x, y, P.z, SEAM, FX.bigCol, FX.bigOp, FIT ? Math.max(0.1, g.cycle.blindTo - (host.heard ? host.heard().t : g.time)) : FX.bigDur, false);
            prevBlind = blind;
            if (g.hunted && !reduced && now != null && now >= fineAt) { addRing(P.x, y, P.z, FX.fineR, FX.fineCol, FX.fineOp, FX.fineDur, true); fineAt = now + FX.fineGap; }
            if (!g.hunted) fineAt = 0;
          }
          for (const r of rings) if (r.life > 0) {
            r.life = Math.max(0, r.life - dt / r.dur);
            const u = 1 - r.life, k = 1 - (1 - u) * (1 - u);
            const sc = 0.3 + (r.r1 - 0.3) * k;
            r.m.scale.set(sc, 1, sc); r.m.material.opacity = r.op * r.life;
            if (r.life <= 0 || !on) { r.life = 0; r.m.visible = false; }
          }
        },
      };
    },
  };
})();
