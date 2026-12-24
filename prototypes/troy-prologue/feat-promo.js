// 新功能檔：40 秒預告片，遊戲當場演（畫面角色，12/24 原型）。約定：docs/process/architecture.md 第 6 節。
// 只在 ?promo=1 開，預設關；沒帶參數時整個檔什麼都不做。
//   鏡頭、時間表、字卡照有聲版 2 的影片（鏡頭定義來自 tools/promo-v1/shots.cjs），但畫面是遊戲現在的樣子：遊戲改了，預告片跟著變。
// 做法：
//   1. 每個鏡頭是一局獨立的規則狀態。開演前先把每一局算到「開拍那一刻」停好，換鏡頭只是換一局，不必重開關卡，所以沒有空檔。
//   2. 規則固定每 1/60 秒走一步，走幾步看片子的時間。電腦慢、掉格時畫面張數變少，動作和聲音不會走慢。
//   3. 片子的時間跟著聲音走。聲音只從 SOUND 這張表來，換音檔、拆成好幾軌、關掉都只改這裡（遊戲自己的鼓在演出時不出聲）。
(function () {
  'use strict';
  const W = typeof window !== 'undefined' ? window : {}, TF = W.TroyFeatures = W.TroyFeatures || {};   // Node 測試也讀得進來

  // ---- 聲音：換配樂改這裡 ----
  //   tracks 可以放好幾軌（例如遊戲聲一軌、配樂一軌）：src 檔案、at 從片子第幾秒開始放、gain 音量倍率。?promosnd=0 不放聲音。
  const SOUND = { tracks: [{ src: 'media/promo/promo-v1-sound2.mp3', at: 0, gain: 1 }] };

  const DT = 1 / 60, END = 40, TITLE_AT = 34.6;

  // ---- 走位小工具；c＝這個鏡頭自己的一份狀態：g 規則、V 視角、S 暫存、t 秒數、rec 開拍了沒 ----
  const go = (g, tx, tz) => { const x = tx - g.player.x, z = tz - g.player.z, l = Math.hypot(x, z) || 1; return { mx: x / l, mz: z / l, d: l }; };
  const lookAt = (g, x, z) => Math.atan2(-(x - g.player.x), -(z - g.player.z));
  const turn = (c, y, k) => { c.V.yaw += Math.atan2(Math.sin(y - c.V.yaw), Math.cos(y - c.V.yaw)) * (k || .06); };
  const pitch = (c, v, k) => { c.V.pitch += (v - c.V.pitch) * (k || .05); };
  const put = (c, x, z, y) => { c.g.player.x = x; c.g.player.z = z; if (y != null) c.V.yaw = y; };
  const Q = (g, id) => g.guards.find(q => q.id === id);
  const along = (c, pts, o = {}) => {
    const { g, S } = c; S.i = S.i || 0;
    while (S.i < pts.length && Math.hypot(pts[S.i][0] - g.player.x, pts[S.i][1] - g.player.z) < (o.r || .5)) S.i++;
    if (S.i >= pts.length) return {};
    const m = go(g, ...pts[S.i]), a = pts[Math.min(pts.length - 1, S.i + (m.d < (o.ahead || 1.2) ? 1 : 0))];
    turn(c, lookAt(g, a[0], a[1]), o.k || .07); return { mx: m.mx, mz: m.mz, run: !!o.run };
  };
  const feet = (c, r) => {   // 左右腳踩拍走：每一下都落在鼓點上
    const { g, S, t } = c; r.run = false;
    if ((r.mx || r.mz) && t - (S.last || 0) > .3 && c.R.stepMasked(g.time + DT, g)) { S.last = t; S.f = S.f === 'L' ? 'R' : 'L'; r.foot = S.f; r.footAt = g.time + DT; }
    return r;
  };
  const watch = (id, hit) => c => { const x = Q(c.g, id).x, ok = c.S.w != null && hit(x, c.S.w, c); c.S.w = x; return ok; };   // 等那名衛兵走到定點才開拍

  // ---- 鏡頭 ----
  //   zone 從哪一區開始；ctl 'old' 按住走（鏡頭順）、'feet' 左右腳；wait 算到哪一刻才開拍（函式）、pre 或先走幾秒；
  //   phi 這一局從第幾秒開始（讓鼓的循環跟影片同一刻一樣，p0＝影片開拍時循環走到哪，測試會比）；drive 每步的操作；cam 電影鏡位；close 有第一人稱但鏡頭另外擺
  const SHOTS = {
    s06: { zone: 1, ctl: 'old', pre: 2.5, drive: c => { c.V.yaw = -1.5708 + .16 * Math.sin((c.t - 2.5) * .55); c.V.pitch = -.06 + .1 * Math.min(1, Math.max(0, (c.t - 2.5) / 6)); return {}; } },
    s07a: { zone: 2, ctl: 'feet', pre: 1.2, phi: 2.5, p0: .328, setup: c => put(c, 13.4, 20.6, 1.2), drive: c => { const r = along(c, [[10.6, 21.2], [6, 20.4], [3.4, 18], [2.6, 12]], { ahead: 1.6, k: .04 }); pitch(c, .02, .03); return feet(c, r); } },
    s08: { zone: 3, ctl: 'old', phi: 3.25, p0: .302, setup: c => put(c, 20.6, 9.8, -1.5708), wait: watch('g3a', (x, w, c) => Q(c.g, 'g3a').z < 12.3 && x > 23.2 && x < 24 && w < x),
      drive: c => { if (!c.rec) return {}; const q = Q(c.g, 'g3a'), m = go(c.g, 32, 9.9); turn(c, lookAt(c.g, q.x + .3, q.z), .05); pitch(c, -.03); return q.x - c.g.player.x > 2.6 ? { mx: m.mx, mz: m.mz } : {}; } },
    s09: { zone: 4, ctl: 'old', phi: 3.75, p0: .434, setup: c => put(c, 44.5, 2.6, Math.PI), wait: watch('g4a', (x, w) => x > 39.6 && x < 40.2 && w < x),
      drive: c => { const q = Q(c.g, 'g4a'); turn(c, lookAt(c.g, 44.5 + (q.x - 44.5) * .75, q.z), .05); pitch(c, -.03); return { breath: c.rec && q.x > 40.6 && q.x < 46 }; } },
    s10: { zone: 3, ctl: 'feet', phi: 3.25, p0: .466, setup: c => put(c, 22.7, 9.2, 0), wait: watch('g3b', (x, w) => x < 29.4 && x > 28.6 && w > x),
      drive: c => {
        if (!c.rec) return {};
        const { g, S } = c, q = Q(g, 'g3b');
        if (!S.put) { S.put = 1; put(c, 32.6, 20.6); c.V.yaw = lookAt(g, q.x, q.z); }
        S.n = (S.n || 0) + 1; turn(c, lookAt(g, q.x, q.z), .1); pitch(c, -.03); const m = go(g, q.x, q.z);
        if (g.hunted) { S.h = (S.h || 0) + 1; if (S.h > 95) { turn(c, lookAt(g, 34.5, 12), .16); const e = go(g, 33, 12); return feet(c, { mx: e.mx, mz: e.mz }); } return feet(c, { mx: -m.mx, mz: -m.mz }); }
        const X = m.d < 4.4 ? { mx: -m.mz, mz: m.mx } : { mx: m.mx, mz: m.mz };
        if (q.state === 'patrol') { if (S.n > 45 && S.n % 13 === 0) { S.f = S.f === 'L' ? 'R' : 'L'; return { ...X, foot: S.f, footAt: g.time }; } return X; }
        S.c = (S.c || 0) + 1; return S.c > 75 ? { mx: -m.mz, mz: m.mx, run: true, foot: S.c % 10 === 0 ? (S.c % 20 ? 'L' : 'R') : null, footAt: g.time } : {};
      } },
    s12: { zone: 4, ctl: 'old', pre: .4, phi: 3.5, p0: .324, setup: c => put(c, 36.6, 20.5, 0), drive: c => { pitch(c, -.06); return along(c, [[38.2, 17.4], [43, 15], [47.4, 16.2], [48.2, 19.7], [53, 20]], { run: true, ahead: 2 }); } },
    s13: { zone: 5, ctl: 'old', pre: .3, phi: 3, p0: .294, setup: c => put(c, 46.9, 16.2, -2.6), drive: c => { pitch(c, -.05); return along(c, [[47.9, 19.8], [51.4, 20], [54, 22.2], [57, 21.2], [62, 22.4], [64, 24]], { run: true, ahead: 1.6, k: .1 }); } },
    s14: { zone: 6, ctl: 'old', setup: c => put(c, 67, 14, -2.6), wait: c => c.g.cycle.p > .86, drive: c => { turn(c, lookAt(c.g, 73, 22), .03); pitch(c, .02); return { breath: c.g.cycle.p > .8 || c.g.cycle.p < .06 }; } },
    s14b: { zone: 6, ctl: 'old', setup: c => put(c, 74, 2.6, 0), wait: c => c.g.cycle.p > .86, drive: c => { turn(c, lookAt(c.g, 72.5, 16), .05); pitch(c, .02); return {}; } },
    s15: { zone: 7, ctl: 'old', pre: .3, phi: 2.25, p0: .231, setup: c => put(c, 79.6, 7.2, -2.2), drive: c => { pitch(c, .02); return along(c, [[82.2, 10.6], [85, 12.6], [87.6, 14.9], [88.3, 15]], { run: true, ahead: 1.5, r: .4 }); } },
    i04: { zone: 4, ctl: 'feet', pre: .3, phi: 2.25, p0: .224, setup: c => put(c, 38.6, 17.2, -1), drive: c => { const r = along(c, [[43, 14.9], [47.2, 16.4], [47.6, 20]], { ahead: 1.2, k: .04 }); pitch(c, -.95, .2); return feet(c, r); } },
    i01: { like: 's10', close: (k, cam, c) => { const q = Q(c.g, 'g3b'), S = c.S; if (S.vx == null || q.state === 'patrol') { S.vx = q.x; S.vz = q.z; } cam.position.set(S.vx + 2.1, 1.75, S.vz + 1); cam.lookAt(q.x, 1.75, q.z); } },
    // 電影鏡位：沒有手、沒有介面。len 這支素材的全長（k 0～1）；sky 天色在開場鏡頭動畫的第幾秒（0 黃昏，25 全黑）
    c1: { cine: 1, len: 5.2, sky: k => .5 + 3 * k, cam: (k, m) => { const e = k * k * (3 - 2 * k); m.position.set(89.9 + 24 - 9 * e, 2.4, 15 + .6 * (1 - k)); m.lookAt(89.9, 2.4, 15); } },
    c2: { cine: 1, len: 5, sky: () => 2.8, cam: (k, m) => { const n = Math.hypot(4.5, 3.5), r = 8.4 - 1.2 * k, a = .1 - .16 * k, x = 4.5 / n, z = 3.5 / n; m.position.set(8.5 + (x * Math.cos(a) - z * Math.sin(a)) * r, .7 + .15 * k, 15 + (x * Math.sin(a) + z * Math.cos(a)) * r); m.lookAt(8.5, 3.2, 15); } },
    c3: { cine: 1, len: 5.5, sky: () => 12, cam: (k, m, c) => { const q = Q(c.g, 'g5a'); m.position.set(q.x - 4 + .9 * k, 1.75, q.z + .9); m.lookAt(q.x + 2, 1.35, q.z); } },
    c4: { cine: 1, len: 5.5, sky: () => 19.8, cam: (k, m) => { m.position.set(84.4 + 1.2 * k, 1.9 + .1 * k, 15.5 - .3 * k); m.lookAt(89.9, 3.2 - .5 * k, 15); } },
    i03: { cine: 1, len: 4, sky: () => 25, cam: (k, m) => { m.position.set(86.6 + .9 * k, 1.9, 15.2); m.lookAt(89.8, 2.05, 15); } },
    i05: { cine: 1, len: 4, sky: () => 25, cam: (k, m) => { m.position.set(15.6 - .9 * k, .9, 18.6 - .5 * k); m.lookAt(9.5, 3.6, 15); } },
    i06: { cine: 1, len: 4, sky: () => 25, cam: (k, m) => { m.position.set(21 + .6 * k, 2.1, 8 - .5 * k); m.lookAt(22.85, 2.5, 6.5); } },
  };
  for (const k in SHOTS) if (SHOTS[k].like) SHOTS[k] = { ...SHOTS[SHOTS[k].like], ...SHOTS[k] };

  // ---- 剪輯表：片子第幾秒、哪個鏡頭、從那支素材的第幾秒開始（和有聲版 2 一樣）----
  const CUTS = [
    [0, 'c1', .5], [3.5, 'c2', .5], [5.5, 'c3', .8], [8.5, 'c4', .8], [11, null, 0], [13.5, 's06', 1], [15.5, 's07a', 3], [18, 's08', .5], [20.5, 's09', 3],
    [22, 's10', 1.7333], [23, 's10', 3.5], [24.5, 's12', .8], [26, 's13', .9], [27.2, 's14', 1.4], [28.4, 's15', 1.5],
    [29.4, 's14b', 1.6], [30.1, 'i01', 2], [30.7667, 's13', 2.2], [31.3667, 'i06', .5], [31.9, 'i03', 1], [32.4, 's12', 2.4], [32.8667, 'i04', 2], [33.2667, 'i05', 1], [TITLE_AT, null, 0],
  ].map(([at, shot, from], i, a) => ({ at, shot, from, end: i + 1 < a.length ? a[i + 1][0] : END }));
  // 字卡：文字用 12/20 遊戲開場的定案句
  const CARDS = [
    { at: 0, end: 3.5, lines: ['三千多年前，有一座城收下了一匹木馬，', '說是獻給女神的。'] },
    { at: 3.5, end: 5.5, lines: ['沒有人問，它是誰送的。'] },
    { at: 5.5, end: 8.5, lines: ['他們以為仗打完了。', '喝酒、唱歌，鬧到半夜。'] },
    { at: 8.5, end: 11, lines: ['最後一個守門的，也睡著了。'] },
    { at: 11, end: 13.5, mid: 1, lines: ['木馬肚子裡。你睜開眼睛。'] },
  ];
  const cutAt = f => { let i = 0; while (i + 1 < CUTS.length && f >= CUTS[i + 1].at - 1e-6) i++; return i; };

  // ---- 規則常數：和整關預設同一套，只差走法（舊的按住走，鏡頭才順）----
  function ruleT(ctl) {
    const T = { CYCLE: 10, COVER_MODE: true, GATE_MODE: 'hits', TERRAIN_MODE: 'open', HUNT_MODE: 'mgs', HOP_MODE: true, HOP_HUNT_ONLY: true, MANUAL_MASH: true, HUNT_HOLD_WALK: true, GUARD_NAV: true, CONTACT_MODE: 'mix', HORSE_MODE: true };
    if (ctl === 'feet') Object.assign(T, { STEP_MODE: 'manual', MANUAL_TRIGGER: 'light', HUNT_NO_RUN: true, FEET_MODE: true });
    return T;
  }
  const STILL = () => ({ mx: 0, mz: 0, breath: false, dash: false, takedown: false, calm: false, interact: false, run: false, crouch: false });
  function step1(c) {
    const inp = Object.assign(STILL(), c.shot.drive ? c.shot.drive(c) : null); inp.yaw = c.V.yaw;
    c.t += DT; c.clock += DT; if (c.rec) c.k++; c.step(c.clock, inp);
  }
  /** 開一局、算到這一刀的開拍點停住。回傳 c；ready 之後每叫一次 step1 就往前 1/60 秒 */
  function prepare(R, level, cut, phi) {
    const shot = SHOTS[cut.shot], g = R.createLevel({ t0: 0, startZone: shot.zone || 1, level, visualAid: 'on', T: ruleT(shot.ctl) });
    if (g.phase === 'intro' && typeof g.start === 'function') g.start();
    const c = { R, g, shot, cut, V: { yaw: Number.isFinite(g.player.yaw) ? g.player.yaw : Math.PI, pitch: -.1 }, S: {}, t: 0, k: 0, rec: false, clock: phi == null ? shot.phi || 0 : phi, step: g.step.bind(g) };
    c.clock += .1;
    if (shot.setup) shot.setup(c);
    if (shot.wait) { let n = 0; do { step1(c); } while (!shot.wait(c) && ++n < 60 * 120); c.late = n >= 60 * 120; } else for (let i = Math.round((shot.pre || (shot.cine ? 1 : 0)) * 60); i > 0; i--) step1(c);
    c.rec = true; c.p0 = g.cycle.p;
    for (let i = Math.round(cut.from * 60); i > 0; i--) step1(c);
    g.out.length = 0;   // 開拍前的事件不演
    g.step = () => g;   // 主檔每幀叫的 step 不動作，走幾步由片子的時間決定
    return c;
  }
  const API = TF.promo = { SOUND, SHOTS, CUTS, CARDS, END, TITLE_AT, cutAt, prepare, step1, init };

  function init(host) {
    if (host.query.get('promo') !== '1') return {};   // 預設關
    const st = host.stage, { THREE, camera } = host.view();
    const css = document.createElement('style');
    css.textContent = `
body.promo { cursor: none; }
body.promo.promoIdle { cursor: auto; }
body.promo #zone, body.promo #msgs, body.promo #hint, body.promo #telHud, body.promo #whisper, body.promo #labPanel, body.promo #labBtns, body.promo #driveBtns, body.promo #breath, body.promo #recDot, body.promo #lockHint, body.promo #knockFx, body.promo #stepRing span, body.promo #feetKeys, body.promo #featLayer *:not(canvas), body.promo .odnav, body.promo #horseTip, body.promo #cross, body.promo #camSkip, body.promo #behind, body.promo #fail, body.promo #win, body.promo #pause, body.promo #intro { visibility: hidden !important; }
body.promo.promoFilm canvas:not(#cv), body.promo.promoFilm #stepRing, body.promo.promoFilm .hud { visibility: hidden !important; }
.feat-promo-root { position: fixed; inset: 0; z-index: 9500; overflow: hidden; font-family: "Noto Sans TC", sans-serif; font-weight: 900; color: #f2ecdd; touch-action: none; }
.feat-promo-root > * { position: absolute; }
.feat-promo-root .fp-black { inset: 0; background: #000; }
.feat-promo-root .fp-end { inset: 0; opacity: 0; }
.feat-promo-root .fp-card { left: 50%; bottom: 10.2vh; transform: translateX(-50%); width: max-content; max-width: 92vw; padding: 3.4vh 3.4vw 3vh; background: rgba(0, 0, 0, .45); border-radius: 6px; font-size: min(6.1vh, 3.44vw); line-height: 1.5; letter-spacing: .06em; text-align: center; }
.feat-promo-root .fp-card.mid { bottom: auto; top: 50%; transform: translate(-50%, -50%); background: none; }
.feat-promo-root .fp-title { left: 0; right: 0; top: 50%; transform: translateY(-50%); text-align: center; font-size: min(15vh, 13vw); letter-spacing: .1em; text-indent: .1em; opacity: 0; }
.feat-promo-root .fp-btns { left: 0; right: 0; bottom: 14vh; display: flex; gap: 14px; justify-content: center; flex-wrap: wrap; }
.feat-promo-root button { min-height: 48px; padding: 10px 26px; font: inherit; font-weight: 700; font-size: 18px; color: #f2ecdd; background: rgba(0, 0, 0, .5); border: 2px solid #b8643a; border-radius: 4px; cursor: pointer; }
.feat-promo-root button:hover, .feat-promo-root button:focus-visible { background: #b8643a; outline: none; }
.feat-promo-root button[disabled] { opacity: .75; cursor: default; background: none; }
.feat-promo-root [hidden] { display: none !important; }
`;
    document.head.appendChild(css); document.body.classList.add('promo', 'promoIdle');
    const root = document.createElement('div'); root.className = 'feat-promo-root';
    root.innerHTML = '<div class="fp-end"></div><div class="fp-black"></div><div class="fp-card" hidden></div><div class="fp-title">木馬之夜</div><div class="fp-btns"><button type="button" class="fp-go" disabled>準備中</button><button type="button" class="fp-play" hidden>開始玩</button></div>';
    document.body.appendChild(root);
    const $ = s => root.querySelector(s), black = $('.fp-black'), endFx = $('.fp-end'), card = $('.fp-card'), title = $('.fp-title'), btns = $('.fp-btns'), goBtn = $('.fp-go'), playBtn = $('.fp-play'), cv = host.$('cv');
    for (const n of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'mousemove', 'wheel', 'contextmenu']) root.addEventListener(n, e => e.stopPropagation());   // 點擊不傳給遊戲

    // ---- 聲音 ----
    let ac = null, bufs = [], nodes = [];
    const wantSnd = host.query.get('promosnd') !== '0' && host.query.get('mute') !== '1';
    const loading = wantSnd ? Promise.all(SOUND.tracks.map(k => fetch(k.src).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).catch(e => { host.warn('音檔讀不到，這一軌不放', k.src, e); return null; }))) : Promise.resolve([]);
    async function soundReady() {
      if (!wantSnd) return;
      if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
      ac.resume();   // 要在點擊當下叫
      if (!bufs.length) bufs = await Promise.all((await loading).map(b => (b ? ac.decodeAudioData(b).catch(() => null) : null)));
    }
    function soundStop() { for (const n of nodes) try { n.stop(); } catch (e) {} nodes = []; }
    function soundStart(when) {
      soundStop();
      bufs.forEach((b, i) => { if (!b) return; const k = SOUND.tracks[i], s = ac.createBufferSource(), v = ac.createGain(); s.buffer = b; v.gain.value = k.gain == null ? 1 : k.gain; s.connect(v).connect(ac.destination); s.start(when + (k.at || 0)); nodes.push(s); });
    }

    // ---- 演出 ----
    const P = API.state = { mode: 'load', f: 0, i: -1, cur: null, frames: 0, slow: 0, worst: 0, switchMs: [], gaps: [], drift: 0 };
    let level = null, games = [], warm = 0, t0Ms = 0, t0Ac = null, hands = [];
    const clock = () => (P.cur ? P.cur.clock : 0);
    function showHands() { for (const o of hands) o.visible = true; hands = []; }
    function take(i) {   // 換到第 i 刀：換一局，不重建場景
      const n0 = performance.now(); P.i = i; showHands();
      const c = CUTS[i].shot ? games[i] : null;
      if (c) { P.cur = c; const film = !!(c.shot.cam || c.shot.close); document.body.classList.toggle('promoFilm', film); st.put(c.g, c.V); st.sky(c.shot.cine ? c.shot.sky(kOf(c)) : null); st.settle(); }
      black.hidden = !!c;
      P.switchMs.push(+(performance.now() - n0).toFixed(1));
    }
    const kOf = c => Math.min(1, c.k * DT / (c.shot.len || 1));
    function drawCard(f) {
      const d = CARDS.find(k => f >= k.at && f < k.end) || null;
      if (d !== drawCard.on) { drawCard.on = d; card.hidden = !d; if (d) { card.className = 'fp-card' + (d.mid ? ' mid' : ''); card.replaceChildren(...d.lines.map(t => { const e = document.createElement('div'); e.textContent = t; return e; })); } }
      title.style.opacity = f < TITLE_AT ? 0 : Math.min(1, (f - TITLE_AT) / .3);
    }
    function drawEnd(f) {   // 33.6～34.6：火光亮一下，光圈往木馬收，慢慢熄到全黑（不切白）
      const u0 = f - 33.6;
      if (u0 < 0 || f >= TITLE_AT) { if (drawEnd.on) { drawEnd.on = false; cv.style.filter = cv.style.transform = ''; endFx.style.opacity = 0; } return; }
      drawEnd.on = true;
      const n = u0 * 30, k = Math.exp(-n / 4); let u = Math.min(1, Math.max(0, (n - 3) / 24)); u = u * u * (3 - 2 * u);
      cv.style.transformOrigin = '59% 52%'; cv.style.transform = `scale(${(1 + .06 * Math.exp(-n / 3.5)).toFixed(4)})`;
      cv.style.filter = `brightness(${((1 + .9 * k) * (1 - u * u * u)).toFixed(3)})`;
      const R = 105 * (1 - u) - 6, soft = 50 * (1 - u) + 14;
      endFx.style.opacity = 1; endFx.style.background = `radial-gradient(ellipse 100vw 80vw at 59% 52%, transparent ${Math.max(0, R - soft / 2).toFixed(1)}%, #000 ${Math.max(.5, R + soft / 2).toFixed(1)}%)`;
    }
    function prepAll() { games = CUTS.map(() => null); warm = 0; P.mode = 'load'; goBtn.disabled = true; goBtn.textContent = '準備中'; }
    function loadFrame() {   // 開演前：一格準備一個鏡頭，順便在黑幕後面各畫一次，著色器先編好
      if (!level) { level = st.level(ruleT()); st.open(clock); }
      while (warm < CUTS.length && !CUTS[warm].shot) warm++;
      if (warm >= CUTS.length) { P.mode = 'ready'; goBtn.disabled = false; goBtn.textContent = API.played ? '再看一次' : '開始播放（40 秒，有聲）'; if (API.played) begin(); return; }
      games[warm] = prepare(host.rules, level, CUTS[warm]); if (games[warm].late) host.warn('等不到開拍時機', CUTS[warm].shot);
      take(warm); black.hidden = false; goBtn.textContent = '準備中 ' + Math.round((warm + 1) / CUTS.length * 100) + '%'; warm++;
    }
    async function begin() {
      if (P.mode !== 'ready') return; P.mode = 'wait'; goBtn.textContent = '聲音載入中'; goBtn.disabled = true;
      try { await soundReady(); } catch (e) { host.warn('聲音開不了，改成無聲播放', e); }
      st.open(clock); btns.hidden = true; document.body.classList.remove('promoIdle');
      Object.assign(P, { f: 0, frames: 0, slow: 0, worst: 0, switchMs: [], gaps: [], drift: 0 });
      const lead = .15; t0Ms = performance.now() + lead * 1000;
      if (ac && ac.state === 'running') { t0Ac = ac.currentTime + lead; soundStart(t0Ac); } else t0Ac = null;
      P.mode = 'play'; take(0);
    }
    function finish() {
      P.mode = 'end'; P.f = END; API.played = true; showHands(); st.sky(null); black.hidden = false; drawCard(END); drawEnd(END);
      document.body.classList.add('promoIdle'); goBtn.disabled = false; goBtn.textContent = '再看一次'; playBtn.hidden = false; btns.hidden = false;
    }
    goBtn.onclick = () => { if (P.mode === 'end') { if (ac) ac.resume(); title.style.opacity = 0; prepAll(); } else begin(); };
    playBtn.onclick = () => { const q = new URLSearchParams(location.search); q.delete('promo'); q.delete('promosnd'); location.search = q.toString(); };
    window.addEventListener('keydown', e => {   // 演出時鍵盤不進遊戲；Esc 直接到片名
      if (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.key)) return;
      if (e.key === 'Tab' || ((e.key === 'Enter' || e.key === ' ') && root.contains(document.activeElement))) { e.stopImmediatePropagation(); return; }
      e.stopImmediatePropagation(); e.preventDefault();
      if (e.key === 'Escape' && P.mode === 'play') { soundStop(); finish(); } else if (e.key === 'Enter' && (P.mode === 'ready' || P.mode === 'end')) goBtn.click();
    }, true);
    document.addEventListener('visibilitychange', () => {   // 切走分頁：片子和聲音一起停，回來接著演
      if (P.mode !== 'play') return;
      if (document.hidden) { P.hidAt = performance.now(); if (ac) ac.suspend(); }
      else if (P.hidAt) { t0Ms += performance.now() - P.hidAt; P.hidAt = 0; if (ac) ac.resume(); st.open(clock); }
    });
    /** 片子現在第幾秒：畫面用平滑的 performance 時鐘，再慢慢往聲音的時鐘靠（聲音的時鐘一塊一塊跳，直接用會抖） */
    function filmTime(now) {
      if (P.hold != null) return P.hold;   // 檢查用：TroyFeatures.promo.state.hold = 秒數，片子停在那一刻
      if (t0Ac != null && ac.state === 'running' && !P.hidAt) {
        const d = (ac.currentTime - (ac.outputLatency || 0) - t0Ac) - (now - t0Ms) / 1000;
        P.drift = d; t0Ms -= 1000 * (Math.abs(d) > .12 ? d : d * .02);
      }
      return (now - t0Ms) / 1000;
    }
    prepAll();
    if (cv) cv.style.willChange = 'transform';
    return {
      frame({ nowMs, dt }) {
        if (P.mode === 'load') { loadFrame(); return; }
        if (P.mode !== 'play' || P.hidAt) return;
        const f = P.f = Math.max(0, filmTime(nowMs)); if (f >= END) { finish(); return; }
        P.frames++; if (dt > .034) P.slow++; P.worst = Math.max(P.worst, dt);
        const i = cutAt(f); if (i !== P.i) { P.gaps.push(+(f - CUTS[i].at).toFixed(3)); take(i); }
        const c = CUTS[i].shot ? P.cur : null;
        if (c) {
          const want = Math.min(Math.round((f - CUTS[i].at) * 60), Math.round((CUTS[i].end - CUTS[i].at) * 60)), base = Math.round(CUTS[i].from * 60);
          while (c.k - base < want) step1(c);
          st.look(c.V); st.sky(c.shot.cine ? c.shot.sky(kOf(c)) : null);
        }
        else if (P.cur && P.cur.shot.cine) st.sky(P.cur.shot.sky(kOf(P.cur)));   // 黑畫面時天色停住，不然開場動畫會在黑幕後演完、換一次燈，卡一下
        drawCard(f); drawEnd(f);
      },
      view() {
        const c = P.cur; if (!c || P.mode === 'end') return;
        const fn = c.shot.cam || c.shot.close; if (!fn) return;
        if (c.shot.close) for (const o of camera.children) if (o.type === 'Group' && o.visible) { o.visible = false; hands.push(o); }
        camera.up.set(0, 1, 0); fn(kOf(c), camera, c); camera.updateMatrixWorld();
      },
    };
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})();
