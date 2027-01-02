// 每個場景、每種結果、每個方案的動作（時間單位秒，0＝按下 E 的那一刻）。
//   at(名字) 給出場景裡那個點的鏡頭座標；回傳 {L, R, dur, hit（碰到的時刻）, cam（鏡頭跟著動多少）}
//   甲 short：平常不變，按了才伸手。乙 ready：靠近就先擺好，做不了時依原因有不同動作。丙 full：同乙，鏡頭也跟著前傾、收手較慢。
(function () {
  'use strict';
  const I = Hands.IDLE, add = (p, x, y, z) => [p[0] + x, p[1] + y, p[2] + z];
  const back = (t, side, base) => ({ t, ...base[side], e: 'io' });

  // 乙、丙：人在互動範圍內、還沒按 E 時的預備姿勢
  const READY = {
    kill: () => ({ L: { p: [-.2, -.17, -.66], curl: .15, roll: .5, wrist: .35 }, R: { p: [.3, -.12, -.48], curl: 1, roll: .3, wrist: .1 } }),
    gate: at => ({ L: { p: add(at('L'), -.03, -.2, .17), curl: .12, roll: 0, wrist: .8 }, R: { p: add(at('R'), .03, -.2, .17), curl: .12, roll: 0, wrist: .8, knife: false } }),
    door: at => ({ L: { ...I.L, p: [-.28, -.34, -.58] }, R: { p: add(at('bolt'), .02, .07, .05), curl: .35, roll: .2, wrist: -.3, knife: false } }),
    horse: at => ({ L: { p: add(at('rope'), -.02, -.02, .05), curl: .4, roll: 1.2, wrist: .2 }, R: { ...I.R, knife: false } }),
    talk: () => ({ L: { p: [-.22, -.2, -.64], curl: .25, roll: .3, wrist: .1 }, R: { ...I.R, knife: false } }),
  };

  function make(scene, out, v, at, still) {
    const base = v === 'short' ? { L: { ...I.L }, R: { ...I.R } } : READY[scene](at);
    const full = v === 'full', w = full ? 1.35 : 1, cam = full ? 1 : 0, sh = still ? 0 : .007;
    const noK = scene !== 'kill';
    const put = noK ? { knife: false } : {};                        // 推、拉、抓之前把刀收起來
    const shake = (t0, n, k) => Array.from({ length: n }, (_, i) => ({ t: t0 + i * .05, ...k, p: add(k.p, 0, (i % 2 ? -1 : 1) * sh, (i % 2 ? 1 : -1) * sh), e: 'lin' }));
    const r = { base, L: [], R: [], dur: .9, hit: .1, cam: null };
    const end = t => { r.L.push(back(t, 'L', base)); r.R.push(back(t, 'R', base)); r.dur = t; };

    if (scene === 'kill') {
      const n = at('neck'), b = at('back');
      if (out === 'ok') {
        r.hit = .1;
        r.R.push({ t: .1, p: add(b, .03, 0, .1), curl: 1, roll: 0, wrist: 0, e: 'out' }, { t: .34 * w, p: add(b, .03, -.02, .08), e: 'lin' }, { t: .55 * w, p: [.26, -.2, -.5] });
        if (v !== 'short') r.L.push({ t: .09, p: add(n, 0, 0, .05), curl: .75, roll: 1.1, wrist: .1, e: 'out' }, { t: .4 * w, p: add(n, 0, -.1, .02), e: 'lin' });
        if (full) r.cam = [{ t: .1, z: -.14, y: -.03 }, { t: .5, z: -.14, y: -.1 }, { t: .9, z: 0, y: 0 }];
        end(.85 * w);
      } else if (out === 'early') {                                 // 太早：刀停在半路，衛兵回頭，收手
        r.hit = .1;
        r.R.push({ t: .1, p: add(b, .06, .02, .3), curl: 1, roll: 0, wrist: 0, e: 'out' }, { t: .26, p: add(b, .06, .02, .3) }, { t: .42, p: [.25, -.36, -.4], wrist: .5, e: 'out' }, { t: .75 * w, p: [.25, -.38, -.4], wrist: .5 });
        if (v !== 'short') r.L.push({ t: .2, ...base.L }, { t: .38, p: [-.12, -.24, -.5], curl: .1, roll: .2, wrist: 1.1, e: 'out' }, { t: .75 * w, p: [-.12, -.25, -.5] });
        if (full) r.cam = [{ t: .1, z: -.08 }, { t: .42, z: .16, y: -.04 }, { t: 1, z: 0, y: 0 }];
        end(1.05 * w);
      } else if (out === 'crouch') {                                // 蹲著：刀舉不到那個高度，往下落回去
        r.R.push({ t: .16, p: [.2, -.1, -.6], curl: 1, wrist: .5, e: 'out' }, ...(v === 'short' ? [] : shake(.2, 4, { p: [.2, -.09, -.6], wrist: .5 })), { t: .55, p: [.27, -.36, -.55], wrist: 0 });
        if (v !== 'short') r.L.push({ t: .2, p: [-.24, -.34, -.55], curl: .1, roll: 0, wrist: .9 }, { t: .55, p: [-.24, -.36, -.55] });
        end(.85);
      } else {                                                      // 構不到：刀伸到底揮空，收回
        r.R.push({ t: .12, p: [.12, -.17, -.84], curl: 1, e: 'out' }, { t: .24, p: [.04, -.2, -.82], e: 'lin' });
        if (v !== 'short') r.L.push({ t: .14, p: [-.2, -.28, -.6], curl: .2 });
        end(.6);
      }
    }
    if (scene === 'gate') {
      const l = at('L'), q = at('R'), on = { curl: .08, wrist: .95, ...put };
      if (out === 'ok') {                                           // 雙手掌貼上橫木，往旁邊推一格
        r.hit = .1; const dx = at('slide');
        r.L.push({ t: .1, p: l, ...on, e: 'out' }, { t: .32, p: add(l, dx, -.01, 0), e: 'out' }, { t: .5 * w, p: add(l, dx, -.02, 0) });
        r.R.push({ t: .1, p: q, ...on, e: 'out' }, { t: .32, p: add(q, dx, -.01, 0), e: 'out' }, { t: .5 * w, p: add(q, dx, -.02, 0) });
        if (full) r.cam = [{ t: .1, z: -.1 }, { t: .34, z: -.14, x: dx * .5, roll: -.02 }, { t: .9, z: 0, x: 0, roll: 0 }];
        end(.85 * w);
      } else if (out === 'early') {                                 // 太早：門閂響了。甲彈回；乙丙彈回後趕快按住，不讓它繼續響
        r.hit = .1;
        r.L.push({ t: .1, p: l, ...on, e: 'out' }, { t: .2, p: add(l, -.06, -.07, .14), e: 'out' });
        r.R.push({ t: .1, p: q, ...on, e: 'out' }, { t: .2, p: add(q, .06, -.07, .14), e: 'out' });
        if (v !== 'short') for (const [k, p] of [['L', l], ['R', q]]) r[k].push({ t: .34, p, curl: .5, wrist: .7, e: 'in' }, { t: .8 * w, p });
        if (full) r.cam = [{ t: .1, z: -.06 }, { t: .22, z: .1 }, { t: .4, z: -.04, y: -.05 }, { t: 1.1, z: 0, y: 0 }];
        end((v === 'short' ? .5 : 1.05) * w);
      } else if (out === 'hunted') {                                // 被追：抓住橫木使力，它不動，手放開
        r.hit = .12;
        const grip = { curl: .8, wrist: .5, ...put };
        r.L.push({ t: .12, p: l, ...grip, e: 'out' }); r.R.push({ t: .12, p: q, ...grip, e: 'out' });
        if (v !== 'short') { r.L.push(...shake(.17, 8, { p: l })); r.R.push(...shake(.17, 8, { p: q })); }
        r.L.push({ t: .6, p: l }, { t: .72, p: add(l, -.04, -.12, .16), curl: .1, e: 'out' }); r.R.push({ t: .6, p: q }, { t: .72, p: add(q, .04, -.12, .16), curl: .1, e: 'out' });
        if (full) r.cam = [{ t: .12, z: -.1 }, { t: .58, z: -.1 }, { t: .75, z: .08 }, { t: 1.05, z: 0 }];
        end(1.05);
      } else {                                                      // 蹲著：手往上伸，差一截
        const u = { curl: .15, wrist: .5, ...put };
        r.L.push({ t: .2, p: [-.12, .16, -.7], ...u, e: 'out' }, { t: .4, p: [-.12, .14, -.7] }); r.R.push({ t: .2, p: [.16, .1, -.7], ...u, e: 'out' }, { t: .4, p: [.16, .08, -.7] });
        end(.75);
      }
    }
    if (scene === 'door') {
      const b = at('bolt');
      r.hit = .14;
      r.R.push({ t: .14, p: b, curl: .95, roll: .2, wrist: -.3, ...put, e: 'out' });
      if (out === 'ok') {                                           // 握住木栓往自己拉開，另一手把門板往前推
        r.R.push({ t: .36, p: add(b, .05, .03, .15), e: 'out' }, { t: .5, p: add(b, .05, .03, .15) });
        if (v !== 'short') r.L.push({ t: .3, p: add(at('lid'), 0, .04, 0), curl: .1, wrist: .6, e: 'out' }, { t: .75 * w, p: add(at('lid'), 0, .2, -.06), curl: .1, wrist: .9 });
        if (full) r.cam = [{ t: .14, y: -.12, pitch: -.08 }, { t: .7, y: -.2, z: -.1, pitch: -.14 }, { t: 1.2, y: 0, z: 0, pitch: 0 }];
        end(1.05 * w);
      } else {                                                      // 先握著等下一次最響一擊
        r.R.push(...(v === 'short' ? [] : shake(.5, 3, { p: b })), { t: 1.2, p: b });
        if (v !== 'short') r.L.push({ t: .35, p: [-.1, -.2, -.5], curl: .1, roll: .2, wrist: 1.1 }, { t: 1.2, p: [-.1, -.2, -.5] });
        end(1.5);
      }
    }
    if (scene === 'horse') {
      const o = at('rope'), grip = { curl: 1, roll: 1.2, wrist: .2 };
      r.hit = .12;
      r.L.push({ t: .12, p: o, ...grip, e: 'out' });
      if (out === 'ok') {                                           // 一手接一手往上拉
        r.R.push({ t: .2, ...I.R, ...put }, { t: .34, p: add(o, .05, .14, 0), ...grip, knife: false, e: 'out' }, { t: .62, p: add(o, .05, -.16, .04) });
        r.L.push({ t: .36, p: add(o, 0, -.14, .03) }, { t: .5, p: add(o, 0, .18, 0), e: 'out' }, { t: .8, p: add(o, 0, -.1, .04) });
        r.cam = [{ t: .14, y: 0 }, { t: .4, y: full ? .3 : .16 }, { t: .8, y: full ? .75 : .36 }, { t: .95, y: full ? .75 : .36 }, { t: 1.25, y: 0 }];
        end(1.2);
      } else {                                                      // 有衛兵起疑：拉了一下就放手
        r.L.push({ t: .28, p: add(o, 0, -.04, .02) }, { t: .42, p: add(o, -.07, -.1, .14), curl: .1, e: 'out' });
        if (v !== 'short') r.R.push({ t: .4, ...base.R }, { t: .55, p: [.1, -.24, -.5], curl: .1, roll: .2, wrist: 1.1, knife: false, e: 'out' }, { t: .95, p: [.1, -.25, -.5] });
        end(v === 'short' ? .7 : 1.25);
      }
    }
    if (scene === 'talk') {
      const s = at('mate');
      if (out === 'ok') {                                           // 手搭上同伴的肩，留一下再收回
        r.hit = .18;
        r.L.push({ t: .18, p: s, curl: .35, roll: .1, wrist: -.2, e: 'out' }, { t: .26, p: add(s, 0, -.02, 0) }, { t: .95, p: add(s, 0, -.02, 0) });
        if (full) r.cam = [{ t: .3, z: -.12, y: -.06 }, { t: .95, z: -.12, y: -.06 }, { t: 1.35, z: 0, y: 0 }];
        end(1.3);
      } else {                                                      // 說完了：手抬到一半，他把頭轉開，手放下
        r.L.push({ t: .16, p: [s[0] * .8, s[1] - .06, s[2] * .75], curl: .3, wrist: 0, e: 'out' }, { t: .45, p: [s[0] * .8, s[1] - .07, s[2] * .75] });
        end(.8);
      }
    }
    return r;
  }
  window.Gestures = { make, READY };
})();
