// 第一人稱雙手的原型（2027-01-01，畫面角色）：手的模型、擺位和每種互動的動作表。
//   這裡只有畫面，不含任何判定。選定之後再照 docs/process/architecture.md 第 6 節接成 feat-*.js。
//   座標都是鏡頭座標（公尺）：+x 右、+y 上、−z 前方。手用「手掌要到的點」擺，前臂自動從肩膀下方連過來。
(function () {
  'use strict';
  const SHOULDER = { x: .24, y: -.62, z: .12 }, REACH = .86;      // 肩膀位置、手最遠能伸到哪（超過就沿視線停在手臂長度）
  const COL = { dark: 0x0a0705, lit: 0xe2682a, edgeD: 0xd8c4a0, edgeL: 0x1a0e08, blade: 0xe6dcc4 };   // 同 index.html 的 a3Init 與 C_WALL
  const IDLE = { L: { p: [-.27, -.3, -.6], curl: .55, roll: 0, wrist: 0 }, R: { p: [.27, -.3, -.6], curl: 1, roll: 0, wrist: 0 } };

  function rig(THREE, camera) {
    const g = new THREE.Group(); camera.add(g);
    const mD = new THREE.MeshBasicMaterial({ color: COL.dark }), mE = new THREE.MeshBasicMaterial({ color: COL.edgeD, side: THREE.BackSide });
    const fancy = [], plain = [];
    const box = (to, w, h, d, x, y, z, list) => {
      const pad = .005, m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mD), e = new THREE.Mesh(new THREE.BoxGeometry(w + pad * 2, h + pad * 2, d + pad * 2), mE);
      m.position.set(x, y, z); m.add(e); to.add(m); if (list) list.push(m); return m;
    };
    const hands = {};
    for (const side of ['L', 'R']) {
      const s = side === 'L' ? -1 : 1, arm = new THREE.Group(), wrist = new THREE.Group(); g.add(arm); arm.add(wrist);
      box(arm, .056, .054, 1, 0, 0, .54);                          // 前臂：手腕在原點，往後長
      box(arm, .066, .064, .05, 0, 0, .1, fancy);                   // 護腕
      const fingers = [];
      box(wrist, .078, .034, .085, 0, 0, -.035, fancy);             // 手掌
      for (let i = 0; i < 4; i++) {
        const a = new THREE.Group(), b = new THREE.Group(); a.position.set((i - 1.5) * .0205, .003, -.077); wrist.add(a);
        box(a, .017, .02, .042, 0, 0, -.021, fancy); b.position.z = -.042; a.add(b); box(b, .016, .018, .036, 0, 0, -.018, fancy);
        fingers.push([a, b]);
      }
      const th = new THREE.Group(); th.position.set(-s * .04, -.002, -.02); wrist.add(th); box(th, .02, .022, .055, 0, 0, -.027, fancy);
      box(wrist, .064, .042, .09, 0, .004, -.045, plain);           // 照現在的方塊手
      let knife = null;
      if (side === 'R') {
        knife = new THREE.Group(); knife.position.set(0, -.016, -.085); wrist.add(knife);
        box(knife, .022, .02, .1, 0, 0, .01); box(knife, .06, .016, .014, 0, 0, -.045);   // 柄、護手
        const b = box(knife, .016, .007, .17, 0, 0, -.135); b.material = new THREE.MeshBasicMaterial({ color: COL.blade }); b.children[0].material = new THREE.MeshBasicMaterial({ color: COL.edgeL, side: THREE.BackSide });
      }
      hands[side] = { s, arm, wrist, fingers, th, knife };
    }
    const Z = new THREE.Vector3(0, 0, -1), D = new THREE.Vector3(), Q = new THREE.Quaternion(), T = new THREE.Vector3(), A = new THREE.Vector3();
    return {
      g,
      look(fing) { fancy.forEach(m => m.visible = fing); plain.forEach(m => m.visible = !fing); },
      light(on) { mD.color.setHex(on ? COL.lit : COL.dark); mE.color.setHex(on ? COL.edgeL : COL.edgeD); },
      set(side, q) {
        const h = hands[side]; T.set(q.p[0], q.p[1], q.p[2]);
        if (T.length() > REACH) T.setLength(REACH);                 // 搆不到的點：沿視線停在手臂長度，畫面上仍然疊在目標上
        A.set(h.s * SHOULDER.x, SHOULDER.y, SHOULDER.z); D.copy(T).sub(A).normalize();
        h.arm.position.copy(T); Q.setFromUnitVectors(Z, D); h.arm.quaternion.copy(Q);
        h.wrist.rotation.set(q.wrist || 0, 0, (q.roll || 0) * -h.s);
        for (const [a, b] of h.fingers) { a.rotation.x = -q.curl * 1.35; b.rotation.x = -q.curl * 1.5; }
        h.th.rotation.set(-q.curl * .5, h.s * (.75 - q.curl * .55), 0);
        if (h.knife) { h.knife.visible = q.knife !== false; h.knife.rotation.x = q.blade || 0; }
      },
    };
  }

  // ---- 動作表 ----
  const ease = { out: x => 1 - (1 - x) ** 3, io: x => x * x * (3 - 2 * x), in: x => x * x, lin: x => x };
  function sample(keys, t, base) {                                  // keys：[{t, p, curl, roll, wrist, blade, knife, e}]，缺的沿用前一格
    let a = base, ta = 0;
    for (const k of keys) {
      const b = { ...a, ...k };
      if (t < k.t) { const u = ease[k.e || 'io'](Math.max(0, (t - ta) / Math.max(1e-4, k.t - ta))), m = (x, y) => (x || 0) + ((y || 0) - (x || 0)) * u;
        return { p: a.p.map((v, i) => m(v, b.p[i])), curl: m(a.curl, b.curl), roll: m(a.roll, b.roll), wrist: m(a.wrist, b.wrist), blade: m(a.blade, b.blade), knife: u < .5 ? a.knife : b.knife }; }
      a = b; ta = k.t;
    }
    return a;
  }
  window.Hands = { rig, sample, IDLE, REACH };
})();
