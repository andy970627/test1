// 新功能檔：按 E 的雙手動作（1/1，畫面角色；docs/decisions/2027-01-01-按E的雙手動作先擺好再出手.md）。約定：docs/process/architecture.md 第 6 節。
//   使用者 1/1：「背刺和把城門打開等互動，應該要有相應的畫面上的呈現，像是手的動作等等。無法執行時，應該也要有相應的動作。」選「乙 先擺好再出手」。
//   走到按得到的地方，手先擺好姿勢；按 E 出手；做不了時依原因有不同動作。原型頁：prototypes/hands-0101/。
//   只讀規則的事件與狀態，不改判定、不加聲音。蹲著、太遠、說完了這幾種規則沒有事件：由「按了 E 卻什麼事件都沒來」推出來（judge）。
//   1/2 使用者選「H3 粗壯・黑色」：手腕收進去、前臂中段最粗、護腕一圈回紋帶、葉形短劍（docs/decisions/2027-01-02-雙手改粗壯黑色版.md）。只換模型，動作不變。
//   只在陶瓶畫美術出現。?handlook=box 換回 1/1 的方塊手；?hands=0 整個關掉，退回主檔原本不會動的手。
(function () {
  'use strict';
  const TF = window.TroyFeatures = window.TroyFeatures || {};
  // 座標都是鏡頭座標（公尺）：+x 右、+y 上、−z 前方。用「手掌要到的點」擺手，前臂自動從肩膀下方連過來。
  const SHOULDER = { x: .24, y: -.62, z: .12 }, REACH = .8, NEAR = .45;   // 肩膀、手掌離眼睛最遠與最近
  const VIEW = { yaw: .5, lo: -.5, hi: .5 }, FACE = 1;                    // 手最多往旁、往下、往上伸幾弧度（超過就看不到）；人轉開超過 FACE 就不先擺
  const COL = { dark: 0x0a0705, lit: typeof TroyLook !== 'undefined' && TroyLook.on ? TroyLook.PAL.C_WALL : 0xe2682a, edgeD: 0xd8c4a0, edgeL: 0x1a0e08, blade: 0xe6dcc4 };   // 同主檔 a3Init、C_WALL
  const IDLE = { L: { p: [-.27, -.3, -.6], curl: .55, roll: 0, wrist: 0, blade: 0, knife: false }, R: { p: [.27, -.3, -.6], curl: 1, roll: 0, wrist: 0, blade: 0, knife: true } };
  const AWAY = { L: { ...IDLE.L, p: [-.27, -.85, -.5] }, R: { ...IDLE.R, p: [.27, -.85, -.5], knife: false } };   // 腹中沒事時：收到畫面外
  const FAR_R = 3.2, LATCH_FAR = 2.6, MATE_R = 1.5, ROPE_R = 1.7;          // 多近按了沒成才演「搆不到」；同伴、繩子多近手才先擺（只管畫面，不是規則）

  // ---- 純計算（測試直接呼叫）----
  const ease = { out: x => 1 - (1 - x) ** 3, io: x => x * x * (3 - 2 * x), in: x => x * x, lin: x => x };
  const NUM = ['curl', 'roll', 'wrist', 'blade'];
  function mix(a, b, u, step) {
    const o = { p: a.p.map((v, i) => v + (b.p[i] - v) * u), knife: u < (step || .5) ? a.knife : b.knife };
    for (const k of NUM) o[k] = (a[k] || 0) + ((b[k] || 0) - (a[k] || 0)) * u;
    return o;
  }
  /** keys：[{t, p, curl, roll, wrist, blade, knife, e}]，缺的沿用前一格 */
  function sample(keys, t, base) {
    let a = base, ta = 0;
    for (const k of keys) {
      const b = { ...a, ...k };
      if (t < k.t) return mix(a, b, ease[k.e || 'io'](Math.max(0, (t - ta) / Math.max(1e-4, k.t - ta))));
      a = b; ta = k.t;
    }
    return a;
  }
  /** 鏡頭座標的點 → 手伸得到、看得到的點。off＝人轉開了 */
  function reach(v) {
    const yaw = Math.atan2(v[0], -v[2]), pit = Math.atan2(v[1], Math.hypot(v[0], v[2])), l = Math.min(REACH, Math.max(NEAR, Math.hypot(...v)));
    const y = Math.max(-VIEW.yaw, Math.min(VIEW.yaw, yaw)), q = Math.max(VIEW.lo, Math.min(VIEW.hi, pit));
    return { p: [Math.sin(y) * Math.cos(q) * l, Math.sin(q) * l, -Math.cos(y) * Math.cos(q) * l], off: Math.abs(yaw) > FACE, k: l / Math.max(l, Math.hypot(...v)) };
  }
  /** 按下 E 的那一刻周圍有什麼（規則處理之前） */
  function look(g, rules, talk, mate) {
    const pl = g.player, K = rules.T, s = { belly: !!pl.inBelly, crouch: !!pl.crouching, hunted: !!g.hunted };
    if (s.belly) { s.door = typeof g.nearTrapdoor === 'function' && g.nearTrapdoor(); s.talk = talk; s.mate = mate; return s; }
    s.back = typeof g.canReturnHorse === 'function' && g.canReturnHorse();
    const H = g.level && g.level.horse;
    s.horse = !!(H && H.drop && Math.hypot(pl.x - H.drop.x, pl.z - H.drop.z) <= (K.HORSE_RETURN_R || 0));
    const L = g.level && g.level.gate && g.level.gate.latch, hits = !!(g.gate && g.gate.mode === 'hits' && !g.gate.open);
    s.latch = hits && L ? Math.hypot(pl.x - L.x, pl.z - L.z) : Infinity; s.latchR = K.LATCH_R;
    let best = null, d = FAR_R;
    for (const q of g.guards || []) { if (!q.active || q.state === 'down') continue; const e = Math.hypot(q.x - pl.x, q.z - pl.z); if (e < d) { d = e; best = q; } }
    s.guard = best ? best.id : null; s.guardD = best ? d : Infinity; s.killR = K.TAKEDOWN_R;
    return s;
  }
  /** 按了 E 之後這一幀的事件 → 要演哪一種：{scene, out, id}；沒有東西可演＝null。blind＝玩家聽到的是不是最響一擊 */
  function judge(s, evs, blind) {
    const has = n => evs.some(e => e.type === 'sfx' && e.a === n);
    if (s.belly) {
      if (has('trapdoor_open')) return { scene: 'door', out: 'ok' };
      if (s.door) return { scene: 'door', out: 'wait' };
      if (s.talk === 'say') return { scene: 'talk', out: 'ok' };
      return s.talk === 'done' && s.mate ? { scene: 'talk', out: 'no' } : null;
    }
    if (has('horse_return')) return { scene: 'horse', out: 'ok' };
    if (has('takedown')) return { scene: 'kill', out: 'ok', id: s.guard };
    if (has('takedown_fail')) return { scene: 'kill', out: 'early', id: s.guard };
    if (has('latch_hit')) return { scene: 'gate', out: 'ok' };
    if (has('latch')) return { scene: 'gate', out: 'early' };
    if (s.latch <= s.latchR) return s.crouch ? { scene: 'gate', out: 'crouch' } : s.hunted ? { scene: 'gate', out: 'hunted' } : blind ? null : { scene: 'gate', out: 'early' };
    if (s.guardD <= s.killR && s.crouch) return { scene: 'kill', out: 'crouch', id: s.guard };
    if (s.horse && !s.back) return { scene: 'horse', out: 'no' };
    if (s.guard != null) return { scene: 'kill', out: 'far', id: s.guard };
    return s.latch <= LATCH_FAR ? { scene: 'gate', out: 'crouch' } : null;
  }

  // ---- 動作表（時間單位秒，0＝按下 E）----
  const add = (p, x, y, z) => [p[0] + x, p[1] + y, p[2] + z];
  const READY = {
    kill: () => ({ L: { ...IDLE.L, p: [-.2, -.17, -.66], curl: .15, roll: .5, wrist: .35 }, R: { ...IDLE.R, p: [.3, -.12, -.48], roll: .3, wrist: .1 } }),
    latch: at => ({ L: { ...IDLE.L, p: add(at.L, -.03, -.2, .17), curl: .12, wrist: .8 }, R: { ...IDLE.R, p: add(at.R, .03, -.2, .17), curl: .12, wrist: .8, knife: false } }),
    door: at => ({ L: { ...IDLE.L, p: [-.28, -.34, -.58] }, R: { ...IDLE.R, p: add(at.bolt, .02, .07, .05), curl: .35, roll: .2, wrist: -.3, knife: false } }),
    hold: at => ({ L: { ...IDLE.L, p: [-.1, -.2, -.5], curl: .1, roll: .2, wrist: 1.1 }, R: { ...IDLE.R, p: at.bolt, curl: .95, roll: .2, wrist: -.3, knife: false } }),   // 握著木栓等最響一擊
    horse: at => ({ L: { ...IDLE.L, p: add(at.rope, -.02, -.02, .05), curl: .4, roll: 1.2, wrist: .2 }, R: { ...IDLE.R, knife: false } }),
    talk: () => ({ L: { ...IDLE.L, p: [-.22, -.2, -.64], curl: .25, roll: .3, wrist: .1 }, R: { ...AWAY.R } }),
  };
  /** at：這一刻各個點的鏡頭座標。回傳 {L, R, dur}；最後一格之後回到平常或預備的姿勢（由呼叫的人補） */
  function make(scene, out, at, still) {
    const sh = still ? 0 : .007, r = { L: [], R: [], dur: .9 }, noK = { knife: false };
    const shake = (t0, n, k) => Array.from({ length: n }, (_, i) => ({ t: t0 + i * .05, ...k, p: add(k.p, 0, (i % 2 ? -1 : 1) * sh, (i % 2 ? 1 : -1) * sh), e: 'lin' }));
    if (scene === 'kill' && out === 'ok') {                         // 左手搭肩、右手出刀
      const b = at.back, n = at.neck;
      r.R.push({ t: .1, p: add(b, .03, 0, .1), curl: 1, roll: 0, wrist: 0, e: 'out' }, { t: .34, p: add(b, .03, -.02, .08), e: 'lin' }, { t: .55, p: [.26, -.2, -.5] });
      r.L.push({ t: .09, p: add(n, 0, 0, .05), curl: .75, roll: 1.1, wrist: .1, e: 'out' }, { t: .4, p: add(n, 0, -.1, .02), e: 'lin' });
      r.dur = .85;
    } else if (scene === 'kill' && out === 'early') {               // 刀停在半路，收手，左手張開往後退
      const b = add(at.back, .06, .02, .3);
      r.R.push({ t: .1, p: b, curl: 1, roll: 0, wrist: 0, e: 'out' }, { t: .26, p: b }, { t: .42, p: [.25, -.36, -.4], wrist: .5, e: 'out' }, { t: .75, p: [.25, -.38, -.4] });
      r.L.push({ t: .2 }, { t: .38, p: [-.12, -.24, -.5], curl: .1, roll: .2, wrist: 1.1, e: 'out' }, { t: .75, p: [-.12, -.25, -.5] });
      r.dur = 1.05;
    } else if (scene === 'kill' && out === 'crouch') {              // 蹲著：刀舉到一半抖一下，落回去
      r.R.push({ t: .16, p: [.2, -.1, -.6], curl: 1, wrist: .5, e: 'out' }, ...shake(.2, 4, { p: [.2, -.09, -.6] }), { t: .55, p: [.27, -.36, -.55], wrist: 0 });
      r.L.push({ t: .2, p: [-.24, -.34, -.55], curl: .1, roll: 0, wrist: .9 }, { t: .55, p: [-.24, -.36, -.55] });
      r.dur = .85;
    } else if (scene === 'kill') {                                  // 太遠：往前揮空
      r.R.push({ t: .12, p: [.12, -.17, -.84], curl: 1, e: 'out' }, { t: .24, p: [.04, -.2, -.82], e: 'lin' });
      r.L.push({ t: .14, p: [-.2, -.28, -.6], curl: .2 });
      r.dur = .6;
    } else if (scene === 'gate' && out === 'crouch') {              // 蹲著或差一步：手往上伸，差一截
      const u = { curl: .15, wrist: .5, ...noK };
      r.L.push({ t: .2, p: [-.12, .16, -.7], ...u, e: 'out' }, { t: .4, p: [-.12, .14, -.7] });
      r.R.push({ t: .2, p: [.16, .1, -.7], ...u, e: 'out' }, { t: .4, p: [.16, .08, -.7] });
      r.dur = .75;
    } else if (scene === 'gate') for (const [k, s] of [['L', -1], ['R', 1]]) {
      const p = at[k], on = { curl: .08, wrist: .95, ...noK }, grip = { curl: .8, wrist: .5, ...noK };
      if (out === 'ok') { r[k].push({ t: .1, p, ...on, e: 'out' }, { t: .32, p: add(p, at.slide, -.01, 0), e: 'out' }, { t: .5, p: add(p, at.slide, -.02, 0) }); r.dur = .85; }   // 貼上橫木往旁邊推一格
      else if (out === 'early') { r[k].push({ t: .1, p, ...on, e: 'out' }, { t: .2, p: add(p, s * .06, -.07, .14), e: 'out' }, { t: .34, p, curl: .5, wrist: .7, e: 'in' }, { t: .8, p }); r.dur = 1.05; }   // 彈開後趕快按住
      else { r[k].push({ t: .12, p, ...grip, e: 'out' }, ...shake(.17, 8, { p }), { t: .6, p }, { t: .72, p: add(p, s * .04, -.12, .16), curl: .1, e: 'out' }); r.dur = 1.05; }   // 被追：用力但推不動
    } else if (scene === 'door') {
      const b = at.bolt, hold = READY.hold(at);
      r.R.push({ t: .14, p: b, curl: .95, roll: .2, wrist: -.3, ...noK, e: 'out' });
      if (out === 'ok') {                                           // 右手拉開木栓，左手把門板往前推
        r.R.push({ t: .36, p: add(b, .05, .03, .15), e: 'out' }, { t: .5, p: add(b, .05, .03, .15) });
        r.L.push({ t: .3, p: add(at.lid, 0, .04, 0), curl: .1, roll: 0, wrist: .6, e: 'out' }, { t: .75, p: add(at.lid, 0, .2, -.06), wrist: .9 });
        r.dur = 1.05;
      } else { r.L.push({ t: .35, ...hold.L }); r.dur = .5; }       // 之後由 hold 姿勢接手，握到門開
    } else if (scene === 'horse' && out === 'ok') {                 // 規則一按就換到腹中：演最後那一段，雙手輪流把自己拉上來
      const o = [.02, .02, -.62], grip = { curl: 1, roll: 1.2, wrist: .2, ...noK };
      r.L.push({ t: .05, p: add(o, -.03, .1, 0), ...grip, e: 'out' }, { t: .34, p: add(o, -.03, -.26, .05) }, { t: .52, p: [-.24, -.5, -.5] });
      r.R.push({ t: .16, p: add(o, .03, 0, .02), ...grip }, { t: .34, p: add(o, .03, .16, 0), e: 'out' }, { t: .66, p: add(o, .03, -.26, .05) });
      r.dur = .95;
    } else if (scene === 'horse') {                                 // 有衛兵起疑：拉一下就放手，右手壓低
      const o = at.rope, grip = { curl: 1, roll: 1.2, wrist: .2 };
      r.L.push({ t: .12, p: o, ...grip, e: 'out' }, { t: .28, p: add(o, 0, -.04, .02) }, { t: .42, p: add(o, -.07, -.1, .14), curl: .1, e: 'out' });
      r.R.push({ t: .4 }, { t: .55, p: [.1, -.24, -.5], curl: .1, roll: .2, wrist: 1.1, ...noK, e: 'out' }, { t: .95, p: [.1, -.25, -.5] });
      r.dur = 1.25;
    } else if (scene === 'talk' && out === 'ok') {                  // 手搭上同伴的肩
      r.L.push({ t: .18, p: at.mate, curl: .35, roll: .1, wrist: -.2, e: 'out' }, { t: .26, p: add(at.mate, 0, -.02, 0) }, { t: .95, p: add(at.mate, 0, -.02, 0) });
      r.dur = 1.3;
    } else {                                                        // 說完了：手抬到一半放下
      const s = at.mate, h = [s[0] * .8, s[1] - .06, s[2] * .75];
      r.L.push({ t: .16, p: h, curl: .3, wrist: 0, e: 'out' }, { t: .45, p: add(h, 0, -.01, 0) });
      r.dur = .8;
    }
    return r;
  }

  // ---- 手的模型：每個會動的部位一個網格（面、描邊、線合成一份，靠頂點色），兩手共二十幾個 ----
  // 零件寫法：[寬, 高, 深, x, y, z, 種類]，種類：不寫＝黑底有描邊、'line'＝只有線、'blade'＝刀身；{ taper: [前寬, 前高, 後寬, 後高, 長], z }＝前細後粗；{ leaf: 1, z }＝葉形刀身。單位公尺
  /** 護腕的回紋帶：上下各一道邊線、每面兩格回紋。w、h、d＝護腕的寬高深，z＝中心 */
  function meander(w, h, d, z) {
    const out = [], T = .0034, U = .0016, seg = [[6, 47, 6, 17], [6, 17, 54, 17], [54, 17, 54, 47], [54, 47, 22, 47], [22, 47, 22, 31], [22, 31, 40, 31]];   // 一格 64×64
    for (const [n, flat, off] of [[w, true, h / 2], [w, true, -h / 2], [h, false, w / 2], [h, false, -w / 2]]) {
      const line = (x0, y0, x1, y1) => {                              // 0～128 沿著手腕繞、0～64 沿著前臂
        const cu = ((x0 + x1) / 2 / 128 - .5) * n, lu = Math.abs(x1 - x0) / 128 * n + (x0 === 0 ? 0 : T), cv = z + ((y0 + y1) / 2 / 64 - .5) * d, lv = Math.abs(y1 - y0) / 64 * d + T;
        out.push(flat ? [lu, U, lv, cu, off, cv, 'line'] : [U, lu, lv, off, cu, cv, 'line']);
      };
      for (const y of [5, 59]) line(0, y, 128, y);
      for (const x of [0, 64]) for (const [x0, y0, x1, y1] of seg) line(x + x0, y0, x + x1, y1);
    }
    return out;
  }
  const LOOK = {
    stout: {                                                          // 1/2 H3 粗壯・黑色（預設）
      pad: .0045, edgeL: 0x120804, arm: [[.066, .056, .1, 0, 0, .05], { taper: [.066, .056, .114, .1, .24], z: .1 }, { taper: [.114, .1, .1, .09, .72], z: .34 }, [.082, .07, .078, 0, 0, .062], ...meander(.082, .07, .078, .062), [.003, .002, .26, .02, .0495, .5, 'line']],
      palm: [[.09, .04, .094, 0, 0, -.044], [.08, .0018, .004, 0, .0212, -.088, 'line']],
      fingers: { gap: .0222, y: .003, z: -.091, len: [.92, 1, .96, .8], a: [.0195, .023, .045], b: [.018, .021, .039] },
      thumb: { x: .048, y: -.003, z: -.028, a: [.024, .026, .05], b: [.021, .022, .038] },
      knife: { y: -.018, z: -.058, k: 1.22, parts: [[.018, .018, .085, 0, 0, .012], [.04, .013, .011, 0, 0, -.034], { leaf: 1, z: -.04 }, [.002, .0062, .15, 0, 0, -.13, 'rib']] },
    },
    box: {                                                            // 1/1 方塊手（?handlook=box）
      pad: .005, edgeL: COL.edgeL, arm: [[.056, .054, 1, 0, 0, .54], [.066, .064, .05, 0, 0, .1]], palm: [[.078, .034, .085, 0, 0, -.035]],
      fingers: { gap: .0205, y: .003, z: -.077, len: [1, 1, 1, 1], a: [.017, .02, .042], b: [.016, .018, .036] },
      thumb: { x: .04, y: -.002, z: -.02, a: [.02, .022, .055], b: null },
      knife: { y: -.016, z: -.085, k: 1, parts: [[.022, .02, .1, 0, 0, .01], [.06, .016, .014, 0, 0, -.045], [.016, .007, .17, 0, 0, -.135, 'blade']] },
    },
  };
  function rig(THREE, camera, look) {
    const M = LOOK[look] || LOOK.stout, g = new THREE.Group(); g.visible = false; camera.add(g);
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true }), sets = [], c = new THREE.Color();
    function shape(q, pad) {                                          // 一個零件的形狀；pad＝往外撐多少（描邊）
      if (q.taper) {
        const [w0, h0, w1, h1, len] = q.taper, b = new THREE.BoxGeometry(1, 1, len + pad * 2), P = b.attributes.position;
        for (let i = 0; i < P.count; i++) { const u = P.getZ(i) > 0 ? 1 : 0; P.setX(i, P.getX(i) * (w0 + (w1 - w0) * u + pad * 2)); P.setY(i, P.getY(i) * (h0 + (h1 - h0) * u + pad * 2)); }
        return b.translate(0, 0, q.z + len / 2);
      }
      if (q.leaf) {                                                   // 中段最寬的葉形
        const sh = new THREE.Shape(), pt = [[0, 0], [.011, .02], [.017, .085], [.011, .15], [0, .2], [-.011, .15], [-.017, .085], [-.011, .02]];
        pt.forEach(([x, y], i) => sh[i ? 'lineTo' : 'moveTo'](x * (1 + pad / .017), y + (y - .1) * pad / .1)); sh.closePath();
        const d = .005 + pad * 2; return new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2).rotateX(-Math.PI / 2).translate(0, 0, q.z);
      }
      return new THREE.BoxGeometry(q[0] + pad * 2, q[1] + pad * 2, q[2] + pad * 2).translate(q[3], q[4], q[5]);
    }
    function part(to, list, pad = M.pad) {
      const pos = [], tone = [];
      for (const q of list) {
        const kind = q.leaf ? 'blade' : q[6], solo = kind === 'line' || kind === 'rib';
        for (const out of solo ? [0] : [0, pad]) {
          const b = shape(q, out), P = b.attributes.position, I = b.index ? b.index.array : Array.from({ length: P.count }, (_, i) => i), t = kind === 'line' ? 1 : kind === 'rib' ? 3 : kind === 'blade' ? (out ? 3 : 2) : out ? 1 : 0;
          for (let i = 0; i < I.length; i += 3) for (const j of out ? [0, 2, 1] : [0, 1, 2]) { const n = I[i + j]; pos.push(P.getX(n), P.getY(n), P.getZ(n)); tone.push(t); }   // 描邊那層面朝內
          b.dispose();
        }
      }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      const paint = on => { const k = [on ? COL.lit : COL.dark, on ? M.edgeL : COL.edgeD, COL.blade, M.edgeL], a = new Float32Array(tone.length * 3); tone.forEach((t, i) => { c.setHex(k[t]); a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }); return new THREE.BufferAttribute(a, 3); };
      const A = [paint(false), paint(true)]; geo.setAttribute('color', A[0]); sets.push(on => geo.setAttribute('color', A[on ? 1 : 0]));
      const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; to.add(m); return m;
    }
    const hands = {}, fp = look === 'box' ? M.pad : M.pad * .8, bone = ([w, h, d], k = 1) => [[w, h, d * k, 0, 0, -d * k / 2]];
    for (const side of ['L', 'R']) {
      const s = side === 'L' ? -1 : 1, arm = new THREE.Group(), wrist = new THREE.Group(), F = M.fingers, H = M.thumb; g.add(arm); arm.add(wrist);
      part(arm, M.arm); part(wrist, M.palm);
      const fingers = F.len.map((k, i) => {
        const a = new THREE.Group(), b = new THREE.Group(); a.position.set((i - 1.5) * F.gap, F.y, F.z); wrist.add(a); b.position.z = -F.a[2] * k; a.add(b);
        part(a, bone(F.a, k), fp); part(b, bone(F.b, k), fp); return [a, b];
      });
      const th = new THREE.Group(); let tip = null; th.position.set(-s * H.x, H.y, H.z); wrist.add(th); part(th, bone(H.a), fp);
      if (H.b) { tip = new THREE.Group(); tip.position.z = -H.a[2]; th.add(tip); part(tip, bone(H.b), fp); }
      let knife = null;
      if (s > 0) { const K = M.knife; knife = new THREE.Group(); knife.position.set(0, K.y, K.z); knife.scale.setScalar(K.k); wrist.add(knife); part(knife, K.parts, look === 'box' ? M.pad : .004); }
      hands[side] = { s, arm, wrist, fingers, th, tip, knife };
    }
    const Z = new THREE.Vector3(0, 0, -1), D = new THREE.Vector3(), T = new THREE.Vector3(), A = new THREE.Vector3(); let lit = false;
    return {
      g,
      light(on) { if (on !== lit) { lit = on; sets.forEach(f => f(on)); } },
      set(side, q) {
        const h = hands[side]; T.set(q.p[0], q.p[1], q.p[2]); A.set(h.s * SHOULDER.x, SHOULDER.y, SHOULDER.z); D.copy(T).sub(A).normalize();
        h.arm.position.copy(T); h.arm.quaternion.setFromUnitVectors(Z, D); h.wrist.rotation.set(q.wrist, 0, q.roll * -h.s);
        for (const [a, b] of h.fingers) { a.rotation.x = -q.curl * 1.35; b.rotation.x = -q.curl * 1.5; }
        h.th.rotation.set(-q.curl * .5, h.s * (.75 - q.curl * .55), 0); if (h.tip) h.tip.rotation.x = -q.curl * .7;
        if (h.knife) { h.knife.visible = q.knife !== false; h.knife.rotation.x = q.blade; }
      },
    };
  }

  TF.hands = {
    sample, reach, look, judge, make, READY, IDLE, LOOK, meander,
    init(host) {
      const ST = { act: null, ready: null, last: null, n: 0 };        // 自動驗證讀
      window.TroyHands = ST;
      let R = null, tmp = null, seen = null, evs = [], cur = null, turn = null, wasTalk = false, holding = false, clock = 0, tight = 0;
      const bt = () => window.TroyBellyTalk || {};
      const talkState = () => { const b = bt(); return b.talking ? (wasTalk ? null : 'say') : b.used ? 'done' : b.shown ? 'can' : null; };
      const toCam = p => { const v = host.view(); tmp = tmp || new v.THREE.Vector3(); tmp.set(p.x, p.y, p.z); v.camera.worldToLocal(tmp); return [tmp.x, tmp.y, tmp.z]; };
      function mateNear(S) { const P = host.game().player; let b = null, d = Infinity; for (const m of S.mates) { const e = Math.hypot(m.x - P.x, m.z - P.z); if (e < d) { d = e; b = m; } } return b && { m: b, d }; }
      function face() { if (turn) turn.head.rotation.y = turn.y0; turn = null; }
      function reset() { ST.act = ST.ready = null; seen = null; evs = []; cur = null; holding = false; wasTalk = false; face(); }

      /** 場景裡各個點的鏡頭座標。act＝正在演的那一個（門閂記住按下時手在橫木的哪裡） */
      function points(scene, id, act) {
        const S = host.spots(), at = {}, v = host.view(), put = (n, p) => { const q = reach(p ? toCam(p) : [0, -.2, -.7]); at[n] = q.p; if (q.off || !p) at.off = true; return q; };
        if (scene === 'kill') {
          const G = S.guard(id); if (!G) { at.off = true; at.neck = [-.2, -.05, -.75]; at.back = [.08, -.2, -.7]; return at; }
          const C = v.camera.position, dx = C.x - G.x, dz = C.z - G.z, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l;
          put('neck', { x: G.x + ux * .15 - uz * .24, y: 1.55, z: G.z + uz * .15 + ux * .24 }); put('back', { x: G.x + ux * .3 + uz * .06, y: 1.3, z: G.z + uz * .3 - ux * .06 });
        } else if (scene === 'latch' || scene === 'gate') {
          const B = S.bar; if (!B) { at.off = true; at.L = [-.2, .2, -.7]; at.R = [.2, .2, -.7]; at.slide = -.26; return at; }
          const x = act && act.x != null ? act.x : Math.max(-1.5, Math.min(1.5, B.near(v.camera.position))); if (act) act.x = x;
          const a = put('L', B.at(x - .36)), b = put('R', B.at(x + .36));
          if (b.p[0] - a.p[0] < .28) { const m = (a.p[0] + b.p[0]) / 2; a.p[0] = m - .14; b.p[0] = m + .14; }   // 斜著看時兩手不疊在一起
          at.slide = -B.step * a.k;
        } else if (scene === 'door') { put('bolt', S.bolt); put('lid', S.lid); }
        else if (scene === 'horse') { put('rope', S.horse && { x: S.horse.x, y: 1.55, z: S.horse.z }); at.rope = at.rope.map(x => x * .93); }   // 握在繩子靠自己這一側
        else if (scene === 'talk') { const m = mateNear(S); put('mate', m && { x: m.m.x, y: m.m.y + .34, z: m.m.z }); }
        return at;
      }
      function readyOf(g) {                                           // 現在該先擺哪一種姿勢
        if (ST.act && ST.act.scene === 'horse') return null;
        const S = host.spots(), P = g.player, nb = TF.newbie && TF.newbie.api;
        if (P.inBelly && holding && !(g.belly && g.belly.open)) return { k: 'hold', scene: 'door' };
        let t = TF.etip && TF.etip.target ? TF.etip.target(g, host.rules, talkState() === 'can') : null;
        if (!t || g.gate && t.kind === 'latch' && g.gate.mode !== 'hits') return null;
        if (t.kind === 'horse' && ((nb && nb.landed()) || !S.horse || Math.hypot(S.horse.x - P.x, S.horse.z - P.z) > ROPE_R)) return null;
        if (t.kind === 'talk') { const m = mateNear(S); if (!m || m.d > MATE_R) return null; }
        return { k: t.kind, scene: t.kind, id: t.id };
      }
      function begin(a) {
        ST.act = { ...a, t: 0, from: cur, dur: 1 }; ST.last = a.scene + '-' + a.out; ST.n++;
        if (a.scene === 'door') holding = a.out === 'wait';
        if (a.scene === 'talk') { const m = mateNear(host.spots()); face(); if (m && m.m.head) turn = { head: m.m.head, y0: m.m.head.rotation.y, m: m.m }; }
      }

      return {
        start: reset, menu() { reset(); if (R) R.g.visible = false; },
        act() { const g = host.game(); if (!g || g.phase !== 'play' || !g.player) return; const S = host.spots(), m = g.player.inBelly && mateNear(S); seen = look(g, host.rules, talkState(), !!m && m.d <= MATE_R); evs = []; },
        event(e) { if (seen) evs.push(e); else if (holding && e.type === 'sfx' && e.a === 'trapdoor_open') begin({ scene: 'door', out: 'ok' }); },
        view({ dt, playing }) {
          const g = host.game(), H = host.hands(), v = host.view(), still = host.reduced();
          if (!H || !g || !g.player) { if (R) R.g.visible = false; return; }
          if (!R) { R = rig(v.THREE, v.camera, host.query.get('handlook') === 'box' ? 'box' : 'stout'); H.take(true); }
          if (seen) {
            const a = judge(seen, evs, host.heard().blind), busy = ST.act && ST.act.t < .25; seen = null;
            if (a && (!busy || evs.length)) begin(a);
            evs = [];
          }
          wasTalk = !!bt().talking;
          if (!playing) { if (g.phase !== 'play') { R.g.visible = false; face(); ST.act = null; } else if (R.g.visible && !H.shown && !g.player.inBelly && !ST.act) R.g.visible = false; return; }
          clock += dt;
          const A = ST.act, belly = !!g.player.inBelly, idle = belly ? AWAY : IDLE;
          if (A) { A.t += dt; if (A.t >= A.dur + .02) { ST.act = null; face(); } }
          // 爬回木馬：人從洞口升上來
          if (A && A.scene === 'horse' && A.out === 'ok' && !still) { const u = Math.min(1, A.t / .7); v.camera.position.y -= .55 * (1 - ease.io(u)); }
          v.camera.updateMatrixWorld();
          const rd = readyOf(g); let rest = idle; ST.ready = null;
          if (rd) { const at = points(rd.scene, rd.id); if (!at.off || rd.k === 'hold') { rest = READY[rd.k](at); ST.ready = rd.k; } }
          tight += ((ST.ready === 'kill' || ST.ready === 'latch') && host.heard().blind ? 1 - tight : -tight) * Math.min(1, dt * 12);
          const q = {}, f = 1 - Math.exp(-11 * dt), act = ST.act, M = act && make(act.scene, act.out, points(act.scene, act.id, act), still);
          if (act) act.dur = M.dur;
          for (const k of ['L', 'R']) {
            const to = { ...rest[k] };
            if (act) q[k] = sample(M[k].concat({ ...to, t: M.dur }), act.t, (act.from || rest)[k]);
            else if (!cur) q[k] = to;
            else { q[k] = mix(cur[k], to, f); q[k].knife = Math.abs(cur[k].p[1] - to.p[1]) + Math.abs(cur[k].p[0] - to.p[0]) < .12 ? to.knife : cur[k].knife; }
          }
          cur = q;
          if (turn && act) { const w = turn.head.getWorldPosition(new v.THREE.Vector3()), y = Math.atan2(-(v.camera.position.z - w.z), v.camera.position.x - w.x); let d = y - turn.y0; d = Math.atan2(Math.sin(d), Math.cos(d)) * (act.out === 'ok' ? 1 : -.35); turn.head.rotation.y = turn.y0 + d * ease.io(Math.min(1, act.t / .3)) * (1 - ease.io(Math.max(0, Math.min(1, (act.t - act.dur + .4) / .4)))); }   // 他轉過來看你；說完了就別開頭
          R.g.visible = H.shown || (act ? act.scene !== 'kill' || act.out === 'ok' : false) || (belly && (q.L.p[1] > -.7 || q.R.p[1] > -.7));
          if (!R.g.visible) return;
          if (H.shown && !belly) R.g.position.copy(H.pos); else R.g.position.set(0, 0, 0); R.light(H.lit && !belly);
          for (const k of ['L', 'R']) { const b = still ? 0 : Math.sin(clock * 1.7 + (k === 'L' ? .4 : 0)) * .003; R.set(k, { ...q[k], p: add(q[k].p, 0, b + .018 * tight, -.02 * tight) }); }
        },
      };
    },
  };
})();
