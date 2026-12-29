// 新功能檔：撞到衛兵之前的預警、被抓那一刻的畫面（12/23 試做，預設關）。約定：docs/process/architecture.md 第 6 節。
//   只讀規則狀態，不改規則、不叫聲音。碰到圈 0.75 公尺、貼臉圈 2 公尺、衛兵反應速度都照規則，這裡只是把它們畫出來。
//   網址參數（沒帶就整個不動）：
//     ?cwarn=1 地面扇形（推薦）｜2 畫面邊緣暖光｜3 兩個一起      遊戲中按 7 換版（0 關、1、2、3）
//     ?ccatch=1 轉頭對上（推薦）｜2 伸手抓來｜3 兩個一起          遊戲中按 8 換版
//   依據（docs/design/2026-12-23-撞衛兵預警與被抓動作.md）：
//     地面扇形：《影子戰術》視錐靠臉那一段是「進去就被發現」的亮區；《狡狐大冒險》衛兵手電筒在地上照出一塊光，站進去就被看到。
//     邊緣暖光：多數潛行遊戲在介面上放一個跟衛兵警覺同步的指示，告訴你快被看到了。
//     被抓：《影子戰術》被發現那一刻鏡頭對準那名衛兵並放慢。這裡照做成第一人稱：頭轉向他、鏡頭退一步讓整個人入鏡。
//   光敏：所有亮度都用限速漸變（最快 0.35 秒從無到滿），沒有閃爍；被抓的畫面只演一次、不重複。
//   時間點：被抓的畫面從規則進入 fail 的那一幀開始算（聲音的退音與被抓聲也是那一幀起算），主檔 0.5 秒後才疊上失敗字卡。
(function () {
  'use strict';
  const G = typeof window !== 'undefined' ? window : globalThis;
  const TF = G.TroyFeatures = G.TroyFeatures || {};
  const K = {
    SHOW_FAR: 9, SHOW_NEAR: 5.5,      // 地面扇形：離衛兵幾公尺開始淡入、幾公尺到滿
    FAN_A: 0.34, RIM_A: 0.85,         // 扇形面、外緣線最濃的不透明度
    GLOW_FAR: 6, GLOW_A: 0.55,        // 邊緣暖光：離衛兵幾公尺開始（到貼臉圈邊緣最濃）、最濃的不透明度
    SLEW: 0.35,                       // 秒：亮度從 0 到滿最快要這麼久
    TURN: 0.18, PUSH: 0.42, FOV_IN: 10, BACK: 2.4, VIG: 0.72,    // 被抓 1：轉頭秒數、推近秒數、視野收幾度、鏡頭退到離他幾公尺、暗角最濃
    HAND: 0.22,                       // 被抓 2：手從畫面邊伸到中間的秒數
    TORCH: '232,196,64', INK: '14,8,6', TERRA: '176,84,48',
  };
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const ease = (u) => { u = clamp01(u); return 1 - (1 - u) * (1 - u) * (1 - u); };
  /** 這名衛兵現在要不要畫預警：在巡邏或查看（已經在追就不用預警）、沒倒下、和玩家同一區。 */
  function warnable(q, zone) { return !!q && q.active !== false && q.state !== 'down' && q.state !== 'hunted' && (q.zone == null || zone == null || q.zone === zone); }
  /** 離衛兵 d 公尺時扇形的強度 0～1。 */
  function fanLevel(d) { return clamp01((K.SHOW_FAR - d) / (K.SHOW_FAR - K.SHOW_NEAR)); }
  /** 邊緣暖光的強度 0～1：只算你在他正面（視野角內）而且快走進貼臉圈；faceR＝貼臉圈半徑、off＝你偏離他正前方的角度、fov＝視野半角。 */
  function glowLevel(d, faceR, off, fov) {
    if (!(faceR > 0) || Math.abs(off) > fov) return 0;
    return clamp01((K.GLOW_FAR - d) / (K.GLOW_FAR - faceR));
  }
  function step(cur, tgt, dt) { const m = Math.max(0, dt) / K.SLEW; return cur + Math.max(-m, Math.min(m, tgt - cur)); }
  const NAMES = { warn: ['關', '地面扇形（推薦）', '畫面邊緣暖光', '扇形＋暖光'], catch: ['關', '轉頭對上（推薦）', '伸手抓來', '轉頭＋伸手'] };

  TF.contactview = {
    _t: { K, warnable, fanLevel, glowLevel, step, ease, NAMES },   // 純函式（Node 測試用）
    init(host) {
      const num = (k) => { const v = host.query ? parseInt(host.query.get(k), 10) : NaN; return v >= 1 && v <= 3 ? v : 0; };
      let warn = num('cwarn'), ctch = num('ccatch');
      if (!warn && !ctch) return {};                     // 預設關：沒帶參數就什麼都不掛
      const R = host.rules;
      let cv = null, ctx = null, tag = null, glow = 0, glowSide = 0;
      const fans = new Map();                            // 衛兵 id → { mesh, rim, ring, a }
      const C = { on: false, t0: 0, gx: 0, gz: 0, side: 1, fov0: null };   // 被抓演出的狀態
      const ensure2d = () => {
        if (cv) return;
        cv = document.createElement('canvas'); cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
        // 插在遊戲畫面（#stage）後面、介面與失敗字卡前面：暖光、暗角和手都不會蓋到字（同 feat-alertdir 的兩側漸層）
        const stage = host.$('stage');
        if (stage && stage.after) { cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none'; stage.after(cv); } else host.layer.appendChild(cv);
        ctx = cv.getContext('2d');
        tag = document.createElement('div');
        tag.style.cssText = 'position:absolute;left:14px;top:64px;font:500 15px "Noto Sans TC",sans-serif;color:#e6dcc4;background:rgba(14,8,6,.62);padding:6px 10px;border-left:3px solid rgb(' + K.TORCH + ');line-height:1.6;white-space:pre';
        host.layer.appendChild(tag); label();
      };
      const label = () => { if (tag) tag.textContent = '預警 ' + warn + ' ' + NAMES.warn[warn] + '　按 7 換\n被抓 ' + ctch + ' ' + NAMES.catch[ctch] + '　按 8 換'; };
      if (typeof window !== 'undefined') window.addEventListener('keydown', (e) => {
        if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.code === 'Digit7') { warn = (warn + 1) % 4; label(); } else if (e.code === 'Digit8') { ctch = (ctch + 1) % 4; label(); }
      });
      // ---- 預警 1：地面扇形（3D，掛 host.group） ----
      const SEG = 20;
      function makeFan(THREE) {
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SEG + 2) * 3), 3));
        const idx = []; for (let i = 1; i <= SEG; i++) idx.push(0, i, i + 1); geo.setIndex(idx);
        const mat = (o) => new THREE.MeshBasicMaterial(Object.assign({ color: 0xE8C440, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, fog: false }, o));
        const mesh = new THREE.Mesh(geo, mat({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); mesh.frustumCulled = false; mesh.renderOrder = 4;
        const rgeo = new THREE.BufferGeometry(); rgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SEG + 3) * 3), 3));
        const rim = new THREE.Line(rgeo, new THREE.LineBasicMaterial({ color: 0xE8C440, transparent: true, opacity: 0, depthWrite: false, fog: false })); rim.frustumCulled = false; rim.renderOrder = 5;
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 40), mat({ color: 0xB05430 })); ring.rotation.x = -Math.PI / 2; ring.renderOrder = 5;
        host.group.add(mesh); host.group.add(rim); host.group.add(ring);
        return { mesh, rim, ring, a: 0 };
      }
      function placeFan(F, q, faceR, bumpR, fov) {
        const p = F.mesh.geometry.attributes.position, r = F.rim.geometry.attributes.position, y = 0.04;
        p.setXYZ(0, q.x, y, q.z); r.setXYZ(0, q.x, y + 0.01, q.z);
        for (let i = 0; i <= SEG; i++) {
          const f = R.forward(q.yaw + fov - 2 * fov * i / SEG), x = q.x + f.x * faceR, z = q.z + f.z * faceR;
          p.setXYZ(i + 1, x, y, z); r.setXYZ(i + 1, x, y + 0.01, z);
        }
        r.setXYZ(SEG + 2, q.x, y + 0.01, q.z);
        p.needsUpdate = true; r.needsUpdate = true;
        F.ring.position.set(q.x, y + 0.02, q.z); F.ring.scale.set(bumpR, bumpR, 1);
      }
      function fanFrame(g, dt, live) {
        const want = new Set();
        if (live && (warn === 1 || warn === 3)) {
          const T = g.T, faceR = T.CONTACT_FACE_R, bumpR = T.CONTACT_R, { THREE } = host.view();
          for (const q of g.guards) {
            if (!warnable(q, g.zone)) continue;
            const d = Math.hypot(q.x - g.player.x, q.z - g.player.z), lv = fanLevel(d);
            let F = fans.get(q.id); if (lv <= 0 && !(F && F.a > 0.003)) continue;
            if (!F) { F = makeFan(THREE); fans.set(q.id, F); }
            want.add(q.id); F.a = step(F.a, lv, dt); placeFan(F, q, faceR, bumpR, T.FOV);
          }
        }
        for (const [id, F] of fans) {
          if (!want.has(id)) F.a = step(F.a, 0, dt);
          const on = F.a > 0.003; F.mesh.visible = F.rim.visible = F.ring.visible = on;
          F.mesh.material.opacity = K.FAN_A * F.a; F.rim.material.opacity = K.RIM_A * F.a; F.ring.material.opacity = 0.8 * F.a;
        }
      }
      // ---- 預警 2：畫面邊緣暖光（2D） ----
      function glowFrame(g, dt, live, W, H) {
        let tgt = 0, side = 0;
        if (live && (warn === 2 || warn === 3)) for (const q of g.guards) {
          if (!warnable(q, g.zone)) continue;
          const dx = g.player.x - q.x, dz = g.player.z - q.z, d = Math.hypot(dx, dz);
          const lv = glowLevel(d, g.T.CONTACT_FACE_R, R.angDiff(R.yawTo(dx, dz), q.yaw), g.T.FOV);
          if (lv > tgt) { tgt = lv; side = Math.sin(R.angDiff(R.yawTo(-dx, -dz), g.player.yaw)); }   // 他在你的右邊（正）還是左邊（負）
        }
        glow = step(glow, tgt, dt); if (tgt > 0) glowSide += (side - glowSide) * Math.min(1, dt * 4);
        if (glow < 0.01) return;
        const a = K.GLOW_A * glow, cx = W / 2 - glowSide * W * 0.22;   // 亮的那一圈往衛兵那一側偏：中心往反方向移
        const gr = ctx.createRadialGradient(cx, H / 2, Math.min(W, H) * 0.34, cx, H / 2, Math.max(W, H) * 0.72);
        gr.addColorStop(0, 'rgba(' + K.TORCH + ',0)'); gr.addColorStop(0.6, 'rgba(' + K.TORCH + ',' + (a * 0.45).toFixed(3) + ')'); gr.addColorStop(1, 'rgba(' + K.TORCH + ',' + a.toFixed(3) + ')');
        ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
      }
      // ---- 被抓 ----
      function catchStart(g, nowMs) {
        let best = null, bd = 9;
        for (const q of g.guards) { if (q.state === 'down') continue; const d = Math.hypot(q.x - g.player.x, q.z - g.player.z); if (d < bd) { bd = d; best = q; } }
        if (!best || bd > 4 || !/^caught_/.test(String(g.failCode || ''))) return;   // 只演「被人抓到」，換氣聲被聽到之類離很遠的失敗不演
        C.on = true; C.t0 = nowMs; C.gx = best.x; C.gz = best.z; C.fov0 = null;
        const s = Math.sin(R.angDiff(R.yawTo(best.x - g.player.x, best.z - g.player.z), g.player.yaw)); C.side = s >= 0 ? 1 : -1;
      }
      function drawHand(W, H, u, side) {          // 黑繪式的手：從衛兵那一側伸到畫面中間；u 0～1
        const e = ease(u), s = Math.min(W, H), x0 = W / 2 + side * (W * 0.62), x1 = W / 2 + side * s * 0.02, x = x0 + (x1 - x0) * e, y = H * 0.56;
        ctx.save(); ctx.translate(x, y); ctx.scale(-side, 1); ctx.rotate(-0.12);
        ctx.fillStyle = 'rgb(' + K.INK + ')'; ctx.strokeStyle = 'rgb(' + K.TERRA + ')'; ctx.lineWidth = Math.max(2, s * 0.006); ctx.lineJoin = 'round';
        const k = s * 0.5;
        ctx.beginPath(); ctx.moveTo(-2.4 * k, -0.20 * k); ctx.lineTo(-0.30 * k, -0.17 * k); ctx.lineTo(-0.30 * k, 0.17 * k); ctx.lineTo(-2.4 * k, 0.26 * k); ctx.closePath(); ctx.fill(); ctx.stroke();   // 前臂
        ctx.beginPath(); ctx.ellipse(-0.12 * k, 0, 0.30 * k, 0.24 * k, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();   // 手掌
        const fin = [[-0.34, 0.30, 0.105], [-0.13, 0.36, 0.105], [0.08, 0.36, 0.10], [0.29, 0.31, 0.095]];
        for (const [ang, len, w] of fin) { ctx.save(); ctx.rotate(ang); ctx.beginPath(); ctx.roundRect ? ctx.roundRect(0.08 * k, -w * k / 2, len * k, w * k, w * k / 2) : ctx.rect(0.08 * k, -w * k / 2, len * k, w * k); ctx.fill(); ctx.stroke(); ctx.restore(); }
        ctx.save(); ctx.rotate(-1.15); ctx.beginPath(); ctx.roundRect ? ctx.roundRect(0.02 * k, -0.055 * k, 0.27 * k, 0.11 * k, 0.055 * k) : ctx.rect(0.02 * k, -0.055 * k, 0.27 * k, 0.11 * k); ctx.fill(); ctx.stroke(); ctx.restore();   // 拇指
        ctx.restore();
      }
      function catchDraw(nowMs, W, H) {
        if (!C.on) return;
        const t = (nowMs - C.t0) / 1000, still = host.reduced();
        if (ctch === 1 || ctch === 3) {
          const a = K.VIG * (still ? 1 : ease(t / K.PUSH));
          const gr = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.16, W / 2, H / 2, Math.max(W, H) * 0.62);
          gr.addColorStop(0, 'rgba(' + K.INK + ',0)'); gr.addColorStop(1, 'rgba(' + K.INK + ',' + a.toFixed(3) + ')'); ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
        }
        if (ctch === 2 || ctch === 3) drawHand(W, H, still ? 1 : t / K.HAND, C.side);
      }
      return {
        start() { C.on = false; glow = 0; const { camera } = host.view(); if (C.fov0 != null && camera) { camera.fov = C.fov0; camera.updateProjectionMatrix(); } C.fov0 = null; },
        frame({ playing, dt, nowMs }) {
          const g = host.game(); ensure2d();
          const W = cv.clientWidth, H = cv.clientHeight, dpr = Math.min(2, G.devicePixelRatio || 1);
          if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
          const d = Math.min(0.1, Number.isFinite(dt) ? dt : 0.016);
          const live = !!(g && playing && g.phase === 'play' && g.T && g.T.CONTACT_MODE && g.T.CONTACT_MODE !== 'off' && !(g.player && g.player.inBelly));
          tag.style.display = g && playing ? 'block' : 'none';
          if (g) { fanFrame(g, d, live); glowFrame(g, d, live, W, H); }
          if (g && g.phase === 'fail' && !C.on && ctch && C.t0 !== -1) { catchStart(g, nowMs); if (!C.on) C.t0 = -1; }
          if (g && g.phase !== 'fail') { C.on = false; C.t0 = 0; }
          catchDraw(nowMs, W, H);
        },
        view({ nowMs }) {                       // 被抓 1：鏡頭轉向抓你的衛兵並推近（主檔每幀先擺好鏡頭，這裡再疊上去）
          if (!C.on || !(ctch === 1 || ctch === 3) || host.reduced()) return;
          const { THREE, camera } = host.view(), t = (nowMs - C.t0) / 1000;
          if (C.fov0 == null) C.fov0 = camera.fov;
          // 被抓時衛兵貼在臉上（不到 1 公尺），整個畫面只剩他的胸口：鏡頭往後退到離他 K.BACK 公尺，才看得到整個人轉過來
          const dx = camera.position.x - C.gx, dz = camera.position.z - C.gz, dd = Math.hypot(dx, dz) || 1, back = Math.max(0, K.BACK - dd) * ease(t / K.TURN);
          camera.position.x += dx / dd * back; camera.position.z += dz / dd * back;
          const m = new THREE.Matrix4().lookAt(camera.position, new THREE.Vector3(C.gx, camera.position.y - 0.25, C.gz), camera.up);
          camera.quaternion.slerp(new THREE.Quaternion().setFromRotationMatrix(m), ease(t / K.TURN));
          camera.fov = C.fov0 - K.FOV_IN * ease(t / K.PUSH); camera.updateProjectionMatrix();
        },
        menu() { C.on = false; glow = 0; if (ctx) ctx.clearRect(0, 0, cv.width, cv.height); if (tag) tag.style.display = 'none'; for (const F of fans.values()) F.mesh.visible = F.rim.visible = F.ring.visible = false; },
      };
    },
  };
  if (typeof module === 'object' && module.exports) module.exports = TF.contactview;
})();
