// 新功能檔：被追時的小衝（12/15，規則串）。約定：docs/process/architecture.md 第 6 節。
//   規則 HOP_MODE＋HOP_HUNT_ONLY（整關由 index.html 打開，?hop=old 退回）：被追時按住方向、在低鼓上點一下空白鍵，往前滑 1.5 公尺。
//   這裡只畫：踩準那一下，落腳處地上浮出一塊回紋（希臘陶瓶邊上的方形回紋）石板，約 1.2 秒淡掉；踩歪不畫（踩歪本身會出聲）。
//   關掉對照：網址加 ?hop=0（只關石板）；?hop=old 連小衝一起關。
(function () {
  'use strict';
  const TF = window.TroyFeatures = window.TroyFeatures || {};
  const LIFE = 1.2, SIZE = 1.5, MAX = 6;
  TF.hop = {
    init(host) {
      let tex = null, geo = null;
      const slabs = [];
      const texture = (THREE) => {
        if (tex) return tex;
        const c = document.createElement('canvas'); c.width = c.height = 256;
        const x = c.getContext('2d');
        x.fillStyle = '#b8643a'; x.fillRect(0, 0, 256, 256);            // 赤陶底
        x.strokeStyle = '#0a0705'; x.lineWidth = 6; x.strokeRect(8, 8, 240, 240);
        x.strokeRect(54, 54, 148, 148);
        // 回紋帶：四邊各一排方形回紋（黑線）
        x.lineWidth = 5; x.lineCap = 'square';
        const unit = 34, key = (ox, oy, rot) => {
          x.save(); x.translate(ox, oy); x.rotate(rot); x.beginPath();
          const u = unit / 4;
          x.moveTo(0, 3 * u); x.lineTo(0, 0); x.lineTo(3 * u, 0); x.lineTo(3 * u, 2 * u); x.lineTo(u, 2 * u); x.lineTo(u, u); x.lineTo(2 * u, u);
          x.stroke(); x.restore();
        };
        for (let i = 0; i < 5; i++) {
          const p = 26 + i * unit + 6;
          key(p, 20, 0); key(236, p, Math.PI / 2); key(256 - p, 236, Math.PI); key(20, 256 - p, -Math.PI / 2);
        }
        x.fillStyle = '#e6dcc4'; x.beginPath(); x.arc(128, 128, 22, 0, Math.PI * 2); x.fill();   // 中心米白圓：落腳點
        tex = new THREE.CanvasTexture(c);
        return tex;
      };
      return {
        start() { for (const s of slabs) s.m.visible = false; },
        event(e) {
          if (!e || e.type !== 'sfx' || e.a !== 'hop' || !e.ok || !e.to) return;
          const { THREE } = host.view();
          if (!geo) geo = new THREE.PlaneGeometry(SIZE, SIZE);
          let s = slabs.find((o) => !o.m.visible);
          if (!s) {
            if (slabs.length >= MAX) s = slabs.reduce((a, b) => (a.t < b.t ? a : b));
            else {
              const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: texture(THREE), transparent: true, depthWrite: false, fog: false }));
              m.rotation.x = -Math.PI / 2; host.group.add(m); s = { m, t: 0 }; slabs.push(s);
            }
          }
          const g = host.game(), fy = g && g.player && Number.isFinite(+g.player.floorY) ? +g.player.floorY : 0;
          s.m.position.set(e.to.x, fy + 0.08, e.to.z);   // 地面石板頂約 0.06 公尺高，貼在上面一點；站在台階上就跟著抬高
          if (Number.isFinite(e.x) && Number.isFinite(e.z)) s.m.rotation.z = Math.atan2(e.to.x - e.x, e.to.z - e.z);   // 石板轉向衝的方向
          s.m.visible = true; s.t = performance.now() / 1000; s.m.material.opacity = 0.95;
        },
        frame({ nowMs }) {
          const now = nowMs / 1000;
          for (const s of slabs) {
            if (!s.m.visible) continue;
            const u = (now - s.t) / LIFE;
            if (u >= 1) { s.m.visible = false; continue; }
            s.m.material.opacity = 0.95 * (1 - u * u);   // 慢慢淡掉，不閃
          }
        },
        menu() { for (const s of slabs) s.m.visible = false; },
      };
    },
  };
})();
