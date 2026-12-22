// 新功能檔：影子跳點（12/22，操作方案 B）。約定：docs/process/architecture.md 第 6 節。
//   規則 JUMP_MODE（頁面 ?jump=1 或 ?jump=feet 打開）：按住對準時，規則每幀在 g.jump.target 給影子裡的落點。
//   這裡只畫：落點上一個平放的月光色圈。離最響一擊越近圈越收，掩護窗裡收到最小、線變粗＝現在放開。只變大小和粗細，不換色、不閃（光敏安全）。
//   跳成功：起點到落點留一道淡淡的影子帶，約 0.8 秒淡掉。關掉對照：網址加 ?jumpfx=0（規則照開）。
(function () {
  'use strict';
  const TF = window.TroyFeatures = window.TroyFeatures || {};
  const R_MAX = 1.4, R_MIN = 0.35, LEAD = 1.6, TRAIL = 0.8;
  TF.jump = {
    init(host) {
      const q = host.query;
      if (!['1', 'mouse', 'feet'].includes(q.get('jump')) || q.get('jumpfx') === '0') return {};
      let ring = null, inner = null, trail = null, trailT = -1, geoThin = null, geoThick = null;
      const make = () => {
        if (ring) return;
        const { THREE } = host.view();
        const mat = new THREE.MeshBasicMaterial({ color: 0x9fc4e8, transparent: true, opacity: 0.85, depthWrite: false, fog: false, side: THREE.DoubleSide });
        geoThin = new THREE.RingGeometry(0.88, 1, 48); geoThick = new THREE.RingGeometry(0.7, 1, 48);
        ring = new THREE.Mesh(geoThin, mat); ring.rotation.x = -Math.PI / 2; ring.visible = false; host.group.add(ring);
        inner = new THREE.Mesh(new THREE.CircleGeometry(0.18, 24), mat.clone()); inner.rotation.x = -Math.PI / 2; inner.visible = false; host.group.add(inner);
        const tm = new THREE.MeshBasicMaterial({ color: 0x0a0705, transparent: true, opacity: 0, depthWrite: false, fog: false });
        trail = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), tm); trail.rotation.x = -Math.PI / 2; trail.visible = false; host.group.add(trail);
      };
      return {
        start() { if (ring) { ring.visible = inner.visible = trail.visible = false; } },
        event(e) {
          if (!e || e.type !== 'sfx' || e.a !== 'jump' || !e.ok || !e.from) return;
          make();
          const dx = e.x - e.from.x, dz = e.z - e.from.z, L = Math.hypot(dx, dz);
          if (L < 0.1) return;
          trail.scale.set(0.5, L, 1); trail.position.set((e.x + e.from.x) / 2, 0.07, (e.z + e.from.z) / 2);
          trail.rotation.z = Math.atan2(dx, dz); trail.visible = true; trailT = performance.now() / 1000;
        },
        frame({ nowMs }) {
          const g = host.game(); if (!g || !g.jump) return;
          make();
          const J = g.jump, tg = J.aiming && J.target;
          ring.visible = inner.visible = !!tg && g.phase === 'play';
          if (tg) {
            const c = g.cycle || {}, now = +g.time || 0;
            const inWin = !!c.blind;
            const until = Number.isFinite(c.blindFrom) ? Math.max(0, c.blindFrom - now) : LEAD;
            const k = inWin ? 0 : Math.min(1, until / LEAD);
            const r = R_MIN + (R_MAX - R_MIN) * k;
            const fy = Number.isFinite(+g.player.floorY) ? +g.player.floorY : 0;
            ring.position.set(tg.x, fy + 0.09, tg.z); ring.scale.set(r, r, 1);
            ring.geometry = inWin ? geoThick : geoThin;
            inner.position.set(tg.x, fy + 0.09, tg.z);
          }
          if (trail.visible) {
            const u = (nowMs / 1000 - trailT) / TRAIL;
            if (u >= 1) trail.visible = false; else trail.material.opacity = 0.45 * (1 - u);
          }
        },
        menu() { if (ring) ring.visible = inner.visible = trail.visible = false; },
      };
    },
  };
})();
