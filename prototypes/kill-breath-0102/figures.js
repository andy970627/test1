// 背刺與屏息發想的原型（2027-01-02，設計串）：雙手（兩種粗細）、衛兵、主角的簡化模型。
//   只有畫面，沒有任何判定。衛兵尺寸照 index.html 的 makeGuard；雙手「方塊」那一組照 feat-hands.js。
//   座標：人都面向 −z；鏡頭座標 +x 右、+y 上、−z 前方。
(function () {
  'use strict';
  const COL = { dark: 0x0a0705, clay: 0xe2682a, cream: 0xe6dcc4, edge: 0xd8c4a0, line: 0x120804, red: 0x7a2a1e };
  let THREE;
  const basic = (c, side) => new THREE.MeshBasicMaterial({ color: c, side: side == null ? THREE.FrontSide : side });
  // 一塊零件：面＋往外撐一點的背面當描邊（陶瓶畫的硬邊輪廓）
  function part(to, geo, fill, hull, x, y, z, pad) {
    const m = new THREE.Mesh(geo, fill); m.position.set(x, y, z); to.add(m);
    if (hull) { geo.computeBoundingBox(); const s = geo.boundingBox.getSize(new THREE.Vector3()), p = pad == null ? .016 : pad, h = new THREE.Mesh(geo, hull);
      h.scale.set(1 + 2 * p / Math.max(.01, s.x), 1 + 2 * p / Math.max(.01, s.y), 1 + 2 * p / Math.max(.01, s.z)); m.add(h); }
    return m;
  }
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  function taper(w0, h0, w1, h1, len) {                    // 前細後粗的前臂：z=0 是手腕，往 +z 變粗
    const g = new THREE.BoxGeometry(1, 1, len), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const u = p.getZ(i) / len + .5; p.setX(i, p.getX(i) * (w0 + (w1 - w0) * u)); p.setY(i, p.getY(i) * (h0 + (h1 - h0) * u)); }
    g.translate(0, 0, len / 2); return g;
  }
  // 兩節的肢體：關節 a（上）、b（下），都往 −y 垂
  function limb(to, x, y, z, w, d, l1, l2, fill, hull, pad) {
    const a = new THREE.Group(), b = new THREE.Group(); a.position.set(x, y, z); to.add(a); b.position.y = -l1; a.add(b);
    part(a, box(w, l1, d), fill, hull, 0, -l1 / 2, 0, pad); part(b, box(w * .9, l2, d * .9), fill, hull, 0, -l2 / 2, 0, pad);
    return { a, b };
  }

  // ---- 第一人稱雙手。style：'box' 現在的方塊手｜'slim' 細長、有刻線 ----
  const SHOULDER = { x: .24, y: -.62, z: .12 }, REACH = .84;
  function hands(T, cam, style) {
    THREE = T; const stout = style.indexOf('stout') === 0, clay = style === 'stoutClay', slim = style === 'slim' || stout, g = new THREE.Group(); cam.add(g);
    // 粗壯版兩種上色：'stout' 黑底米白線（現況的配色）｜'stoutClay' 陶土色底、深色輪廓（和衛兵同一套畫法：淺色平塗＋深色硬邊）
    const SKIN = 0xb4522a, BROWN = 0x5a2a12;
    const mD = basic(clay ? SKIN : COL.dark), mE = basic(clay ? COL.line : COL.edge, THREE.BackSide), mL = basic(clay ? BROWN : COL.edge), mB = basic(COL.cream), mBE = basic(COL.line, THREE.BackSide);
    const mK = clay ? basic(0x2a130a) : mD;                                                               // 刀柄：陶土色的手配深色柄
    const band = rot => { const c = document.createElement('canvas'); c.width = 128; c.height = 64; const x = c.getContext('2d'); x.fillStyle = clay ? '#e6dcc4' : '#0a0705'; x.fillRect(0, 0, 128, 64);
      x.strokeStyle = clay ? '#5a2a12' : '#d8c4a0'; x.lineWidth = 5; x.lineJoin = 'miter'; for (const y of [5, 59]) { x.beginPath(); x.moveTo(0, y); x.lineTo(128, y); x.stroke(); }
      for (const x0 of [0, 64]) { x.beginPath(); x.moveTo(x0 + 6, 47); x.lineTo(x0 + 6, 17); x.lineTo(x0 + 54, 17); x.lineTo(x0 + 54, 47); x.lineTo(x0 + 22, 47); x.lineTo(x0 + 22, 31); x.lineTo(x0 + 40, 31); x.stroke(); }
      const t = new THREE.CanvasTexture(c); t.anisotropy = 8; if (rot) { t.center.set(.5, .5); t.rotation = Math.PI / 2; } return new THREE.MeshBasicMaterial({ map: t }); };
    const mBand = stout ? (() => { const a = band(false), b = band(true); return [b, b, a, a, a, a]; })() : null;   // 護腕的回紋帶：花紋只放在這一圈
    const H = {};
    for (const side of ['L', 'R']) {
      const s = side === 'L' ? -1 : 1, arm = new THREE.Group(), wrist = new THREE.Group(); g.add(arm); arm.add(wrist);
      const fingers = []; let th, knife = null;
      if (stout) {
        const pad = clay ? .0062 : .0045;                                                                  // 陶土色版的輪廓粗一點，和衛兵的線一樣重
        part(arm, box(.066, .056, .1), mD, mE, 0, 0, .05, pad);                                            // 手腕
        part(arm, taper(.066, .056, .114, .1, .24), mD, mE, 0, 0, .1, pad);                                // 手腕到前臂最粗的地方
        part(arm, taper(.114, .1, .1, .09, .72), mD, mE, 0, 0, .34, pad);                                  // 往手肘
        part(arm, box(.082, .07, .078), mBand, mE, 0, 0, .062, pad);                                       // 護腕：一圈回紋帶
        part(arm, box(.003, .002, .26), mL, null, .02, .0495, .5);                                         // 前臂只留一道肌肉線，其餘素面
        part(wrist, box(.09, .04, .094), mD, mE, 0, 0, -.044, pad);
        part(wrist, box(.08, .0018, .004), mL, null, 0, .0212, -.088);                                     // 指節一道線
        [.92, 1, .96, .8].forEach((k, i) => {
          const a = new THREE.Group(), b = new THREE.Group(); a.position.set((i - 1.5) * .0222, .003, -.091); wrist.add(a);
          part(a, box(.0195, .023, .045 * k), mD, mE, 0, 0, -.0225 * k, pad * .8); b.position.z = -.045 * k; a.add(b); part(b, box(.018, .021, .039 * k), mD, mE, 0, 0, -.0195 * k, pad * .8);
          fingers.push([a, b]);
        });
        th = new THREE.Group(); th.position.set(-s * .048, -.003, -.028); wrist.add(th);
        part(th, box(.024, .026, .05), mD, mE, 0, 0, -.025, pad * .8); const t2 = new THREE.Group(); t2.position.z = -.05; th.add(t2); part(t2, box(.021, .022, .038), mD, mE, 0, 0, -.019, pad * .8); th.tip = t2;
      } else if (slim) {
        part(arm, taper(.038, .032, .058, .05, 1), mD, mE, 0, 0, .012, .004);
        for (const z of [.05, .078]) part(arm, box(.045, .039, .007), mL, null, 0, 0, z);                 // 皮繩纏腕：兩道細線
        for (const [x, z, l] of [[.009, .2, .16], [-.008, .3, .2]]) part(arm, box(.0022, .002, l), mL, null, x, .0215 + z * .013, z);   // 前臂的刻線
        part(wrist, box(.06, .024, .078), mD, mE, 0, 0, -.036, .004);
        part(wrist, box(.052, .0016, .0026), mL, null, 0, .0128, -.07);                                    // 指節的刻線
        [.92, 1, .96, .8].forEach((k, i) => {
          const a = new THREE.Group(), b = new THREE.Group(); a.position.set((i - 1.5) * .0158, .002, -.075); wrist.add(a);
          part(a, box(.0122, .014, .046 * k), mD, mE, 0, 0, -.023 * k, .0035); b.position.z = -.046 * k; a.add(b); part(b, box(.0112, .013, .04 * k), mD, mE, 0, 0, -.02 * k, .0035);
          fingers.push([a, b]);
        });
        th = new THREE.Group(); th.position.set(-s * .032, -.002, -.018); wrist.add(th);
        part(th, box(.015, .016, .042), mD, mE, 0, 0, -.021, .0035); const t2 = new THREE.Group(); t2.position.z = -.042; th.add(t2); part(t2, box(.013, .014, .034), mD, mE, 0, 0, -.017, .0035); th.tip = t2;
      } else {
        part(arm, box(.056, .054, 1), mD, mE, 0, 0, .54, .005); part(arm, box(.066, .064, .05), mD, mE, 0, 0, .1, .005);
        part(wrist, box(.078, .034, .085), mD, mE, 0, 0, -.035, .005);
        for (let i = 0; i < 4; i++) {
          const a = new THREE.Group(), b = new THREE.Group(); a.position.set((i - 1.5) * .0205, .003, -.077); wrist.add(a);
          part(a, box(.017, .02, .042), mD, mE, 0, 0, -.021, .005); b.position.z = -.042; a.add(b); part(b, box(.016, .018, .036), mD, mE, 0, 0, -.018, .005);
          fingers.push([a, b]);
        }
        th = new THREE.Group(); th.position.set(-s * .04, -.002, -.02); wrist.add(th); part(th, box(.02, .022, .055), mD, mE, 0, 0, -.027, .005);
      }
      if (side === 'R') {
        knife = new THREE.Group(); knife.position.set(0, -.018, stout ? -.058 : slim ? -.05 : -.085); if (stout) knife.scale.setScalar(1.22); wrist.add(knife);
        if (slim) {                                                                                       // 葉形短劍：中段最寬
          part(knife, box(.018, .018, .085), mK, mE, 0, 0, .012, .004); part(knife, box(.04, .013, .011), mK, mE, 0, 0, -.034, .004);
          const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(.011, .02); sh.lineTo(.017, .085); sh.lineTo(.011, .15); sh.lineTo(0, .2); sh.lineTo(-.011, .15); sh.lineTo(-.017, .085); sh.lineTo(-.011, .02); sh.closePath();
          const bg = new THREE.ExtrudeGeometry(sh, { depth: .005, bevelEnabled: false }); bg.translate(0, 0, -.0025); bg.rotateX(-Math.PI / 2);
          const b = part(knife, bg, mB, mBE, 0, 0, -.04, .004); part(b, box(.002, .0062, .15), basic(COL.line), null, 0, 0, -.09);
        } else { part(knife, box(.022, .02, .1), mD, mE, 0, 0, .01, .005); part(knife, box(.06, .016, .014), mD, mE, 0, 0, -.045, .005); part(knife, box(.016, .007, .17), mB, mBE, 0, 0, -.135, .005); }
      }
      H[side] = { s, arm, wrist, fingers, th, knife };
    }
    const Z = new THREE.Vector3(0, 0, -1), D = new THREE.Vector3(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), A = new THREE.Vector3();
    return { g,
      light(on) { if (clay) { mD.color.setHex(on ? COL.clay : SKIN); return; } mD.color.setHex(on ? COL.clay : COL.dark); mE.color.setHex(on ? COL.line : COL.edge); mL.color.setHex(on ? COL.line : COL.edge); },
      set(side, q) {
        const h = H[side]; P.set(q.p[0], q.p[1], q.p[2]); if (P.length() > REACH) P.setLength(REACH);
        A.set(h.s * SHOULDER.x, SHOULDER.y, SHOULDER.z); D.copy(P).sub(A).normalize(); h.arm.position.copy(P); Q.setFromUnitVectors(Z, D); h.arm.quaternion.copy(Q);
        h.wrist.rotation.set(q.wrist || 0, (q.yaw || 0) * -h.s, (q.roll || 0) * -h.s);
        const c = q.curl || 0; for (const [a, b] of h.fingers) { a.rotation.x = -c * 1.35; b.rotation.x = -c * 1.5; }
        h.th.rotation.set(-c * .5, h.s * (.75 - c * .55), 0); if (h.th.tip) h.th.tip.rotation.x = -c * .7;
        if (h.knife) { h.knife.visible = q.knife !== false; h.knife.rotation.x = q.blade || 0; }
      } };
  }

  // ---- 衛兵（米白人形、紅披風、羽冠、圓盾、長矛）----
  function guard(T) {
    THREE = T; const fill = basic(COL.cream), hull = basic(COL.line, THREE.BackSide), red = basic(COL.red, THREE.DoubleSide), dark = basic(COL.dark);
    const root = new THREE.Group(), hip = new THREE.Group(), torso = new THREE.Group(), head = new THREE.Group(), spear = new THREE.Group(); root.add(hip); hip.add(torso);
    const legs = [limb(hip, -.12, 0, 0, .14, .14, .4, .4, fill, hull), limb(hip, .12, 0, 0, .14, .14, .4, .4, fill, hull)];
    part(torso, new THREE.CylinderGeometry(.26, .32, .8, 6), fill, hull, 0, .4, 0); part(torso, box(.6, .3, .32), fill, hull, 0, .68, 0);
    const cloak = new THREE.Mesh(new THREE.PlaneGeometry(.5, 1.05), red); cloak.position.set(0, .28, .34); cloak.rotation.x = -.12; torso.add(cloak);
    const arms = [limb(torso, -.36, .72, 0, .1, .1, .28, .27, red, hull, .012), limb(torso, .36, .72, 0, .1, .1, .28, .27, red, hull, .012)];
    const sh = part(torso, new THREE.CylinderGeometry(.34, .34, .05, 12), fill, hull, -.47, .38, -.05); sh.rotation.z = Math.PI / 2;
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(.25, .25, .06, 12), red); sh.add(ring); ring.add(new THREE.Mesh(new THREE.CylinderGeometry(.16, .16, .07, 12), fill));
    head.position.y = .98; torso.add(head); part(head, new THREE.SphereGeometry(.17, 6, 4), fill, hull, 0, 0, 0); part(head, box(.16, .035, .04), dark, null, 0, .02, -.15); part(head, box(.04, .22, .42), red, hull, 0, .2, .02, .012);
    spear.position.set(.42, .3, -.12); torso.add(spear); part(spear, new THREE.CylinderGeometry(.022, .022, 2.6, 4), fill, hull, 0, .5, 0, .012); part(spear, new THREE.CylinderGeometry(0, .05, .22, 4), fill, hull, 0, 1.9, 0, .012);
    return { root, hip, torso, head, spear, legs, arms, cloak,
      /** o：{hipY, lean, head, thigh:[l,r], shin:[l,r], arm:[l,r], fore:[l,r], spear, pitch, fade} 缺的用站姿 */
      pose(o) {
        o = o || {}; hip.position.y = o.hipY == null ? .8 : o.hipY; torso.rotation.x = o.lean || 0; head.rotation.x = o.head || 0; head.rotation.y = o.headYaw || 0;
        legs.forEach((l, i) => { l.a.rotation.x = (o.thigh || [0, 0])[i]; l.b.rotation.x = (o.shin || [0, 0])[i]; });
        arms.forEach((l, i) => { l.a.rotation.x = (o.arm || [0, .5])[i]; l.b.rotation.x = (o.fore || [0, .9])[i]; });
        spear.rotation.x = o.spear || 0; root.rotation.x = o.pitch || 0; root.position.y = o.y || 0;
        const f = o.fade || 0; fill.color.setHex(COL.cream).lerp(new THREE.Color(COL.dark), f); hull.color.setHex(COL.line).lerp(new THREE.Color(COL.edge), f); red.color.setHex(COL.red).lerp(new THREE.Color(0x2a0e0a), f * .8);
      } };
  }

  // ---- 主角（只在瓶畫帶裡出現：陶土色、黑線，皮帽）----
  function hero(T) {
    THREE = T; const fill = basic(COL.clay), hull = basic(COL.line, THREE.BackSide), cream = basic(COL.cream), dark = basic(COL.line);
    const root = new THREE.Group(), hip = new THREE.Group(), torso = new THREE.Group(), head = new THREE.Group(); root.add(hip); hip.add(torso);
    const legs = [limb(hip, -.1, 0, 0, .13, .14, .43, .42, fill, hull), limb(hip, .1, 0, 0, .13, .14, .43, .42, fill, hull)];
    part(torso, box(.36, .56, .2), fill, hull, 0, .3, 0); part(torso, box(.42, .2, .26), fill, hull, 0, -.02, 0); part(torso, box(.4, .05, .24), dark, null, 0, .1, 0);
    head.position.y = .6; torso.add(head); part(head, box(.2, .22, .22), fill, hull, 0, .12, 0); part(head, box(.16, .1, .1), dark, null, 0, .03, -.1);     // 鬍子
    part(head, box(.23, .1, .25), fill, hull, 0, .26, 0); for (const y of [.235, .275]) part(head, box(.235, .012, .255), cream, null, 0, y, 0);                // 皮帽與兩排牙片
    const arms = [limb(torso, -.23, .52, 0, .09, .1, .3, .28, fill, hull, .012), limb(torso, .23, .52, 0, .09, .1, .3, .28, fill, hull, .012)];
    const blade = part(arms[1].b, box(.02, .3, .045), cream, hull, 0, -.4, 0, .01);
    return { root, hip, torso, head, legs, arms, blade,
      pose(o) {
        hip.position.y = o.hipY == null ? .85 : o.hipY; torso.rotation.x = o.lean || 0; head.rotation.x = o.head || 0;
        legs.forEach((l, i) => { l.a.rotation.x = (o.thigh || [0, 0])[i]; l.b.rotation.x = (o.shin || [0, 0])[i]; });
        arms.forEach((l, i) => { l.a.rotation.x = (o.arm || [0, 0])[i]; l.b.rotation.x = (o.fore || [0, 0])[i]; });
        blade.visible = o.blade !== false; blade.rotation.x = o.bladeRot || 0;
      } };
  }
  window.Fig = { hands, guard, hero, COL, SHOULDER };
})();
