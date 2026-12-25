/*
 * 比箭開場「一箭」：規則模組（純邏輯）
 *
 * 不碰 DOM、不碰 three.js、不碰 Web Audio，只有數字進、數字出。
 * 瀏覽器：全域 BowOpeningRules；Node：module.exports。
 * 規格：docs/design/2026-12-25-hall-archer.md 第 7 節；定神窗的來由：docs/design/2026-11-10-illusion-hall-bow.md 第 2 節。
 * 底本：prototypes/bow-risset/rules.js（彈道、飛行慢動作、起鬨、主題原樣搬過來；兩邊不互相引用，要改兩邊都要改）。
 *
 * 流程：story（四句故事，可跳過）→ string（按住上弦）→ aim（瞄準、拉弓）→ flight（箭飛）
 *   → 穿過十二孔：card（結束字卡）；沒穿過：直接回到 aim 再拉一次，不計分、沒有失敗畫面。
 *
 * 座標（公尺、秒、弧度）：奧德修斯在 z = 0 面向 −z；十二把斧頭 z = −6 … −17；yaw > 0 往左、pitch > 0 往上。
 * 時間：stepRound 的 input.now 是音訊時鐘換算來的秒數；給了就以它為準，沒給才用 dt。
 *   心跳時刻全部由這裡算（heartBeatsBetween），聲音層照著排、畫面照著演。
 *
 * 心跳【改編】：整段只有一條心跳，從頭到尾不中斷。
 *   每 barBeats（4）下的第一下特別重；重的那一下之後 holdLen（0.5 秒）是「定神窗」，手最穩。
 *   拉弓時間隔真的一下比一下短（× drawRatio，最短 drawMin），放開後慢慢回到平靜。
 *   底本的四層 Risset 心跳（一直加速的錯覺）整組拿掉，heart.urgent 和 heart.tensionLo 造成的接縫也就不存在。
 *   heart.coverMode = false 會讓定神窗裡的心跳不出聲（＝底本「突然安靜」的做法），只留給對照用。
 *
 * 晃動：定神窗裡 ampHold、心跳推手 × draw.coverKick、起鬨 × 0；窗外從 ampLow 漲到 ampHigh，加上心跳推手和起鬨。
 *   拉滿之後每錯過一次定神窗，晃動多 cycleGrow（撐太久手會抖）。
 *
 * 出處：比箭、上弦、十二把斧頭、扮成乞丐、弦聲像燕子、宙斯打雷【經典】；求婚者起鬨、定神窗、拉弓上升音、慢動作奏主題【改編】。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BowOpeningRules = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------------------------------------------------------------- 調整值
  var TUNING = {
    gravity: 9.8,
    shootHeight: 1.1,
    axeCount: 12,
    axeFirst: 6,
    axeSpacing: 1,
    plateHalf: 0.32,
    holeRadius: 0.14,        // 只有一種難度，用底本的「寬鬆」
    doorZ: -26,
    speedMin: 20,
    speedMax: 60,
    minFirePower: 0.15,

    storyLine: 4.5,          // 故事每一句停幾秒
    missHold: 1.0,           // 沒穿過：箭停下來之後幾秒可以再拉
    cardDelay: 0.4,          // 主題最後一個音奏完之後幾秒出字卡

    string: {
      fillTime: 4.0,         // 按住幾秒上好弦
      decay: 0.15,           // 放開時每秒退多少（不會失敗，只是慢慢鬆回去）
      shepardOctaves: 3
    },

    aim: { drawSensitivity: 0.55, yawLimit: 0.7, pitchLimit: 0.35, startYaw: 0.02, startPitch: 0.012 },
    fullDrawRemark: 0.8,

    draw: {
      fillTime: 1.6,         // 拉滿幾秒（底本 1.0；拉長讓上升音聽得出來）
      pitchLow: 146.83,      // 拉弓上升音：起點 D3
      pitchSemis: 19,        // 拉滿時升幾個半音（D3 → A4）
      ampRest: 0.0015,
      ampDraw: 0.006,
      ampLow: 0.013,         // 定神窗剛過
      ampHigh: 0.021,        // 下一下重心跳之前
      ampExp: 1.6,
      ampHold: 0.0005,       // 定神窗裡
      ampEase: 0.04,         // 幅度換檔的平滑時間（秒）
      ampMax: 0.036,
      cycleGrow: 0.18,       // 拉滿後每錯過一次定神窗，晃動多 18%
      growMax: 2,
      coverKick: 0,          // 定神窗裡心跳推手乘這個
      kick: 0.006,
      kickAttack: 0.02,
      kickDecay: 0.09,
      lever: 5,
      freqLow: 1.3,
      freqHigh: 7.5
    },

    heart: {
      firstBeat: 0.3,        // 開場後幾秒第一下
      restPeriod: 0.9,       // 平靜時的間隔
      drawRatio: 0.97,       // 拉弓時每一下的間隔乘這個（真的變快）
      drawMin: 0.62,         // 最短間隔（要比 holdLen 長）
      relaxRatio: 1.05,      // 放開後每一下的間隔乘這個，直到回到 restPeriod
      barBeats: 4,           // 每幾下有一下特別重
      holdLen: 0.5,          // 定神窗
      coverMode: true,
      gainRest: 0.45, gainDraw: 0.6, gainFlight: 0.3,
      gainHeavy: 1, gainHeavyFlight: 0.4
    },

    // 起鬨【改編】：在兩下重心跳中間偏後推手，定神窗裡不推
    heckle: {
      cueP: 0.45, hitP: 0.7,
      jolt: 0.0055, shake: 0.5, shakeHz: 9, attack: 0.06, decay: 0.2,
      kinds: {
        pound: { label: '拍桌子', size: 0.8, weight: 0.4 },
        jeer:  { label: '噓聲',   size: 0.6, weight: 0.35 },
        bone:  { label: '丟骨頭', size: 1.0, weight: 0.25 }
      }
    },
    crowd: { rest: 0.18, draw: 0.6, rise: 6, flight: 0.05 },   // 求婚者人聲（0..1）；定神窗裡照舊

    flight: {
      preScale: 0.15,
      slowFrom: 1.5,
      leadIn: 0.6,
      themeUnit: 0.3,        // 主題一個時值單位的真實秒數（底本 0.18；只有一箭，放慢讓人聽清楚）
      postScale: 0.12
    }
  };

  // 主題動機【改編】：木馬之夜的「回家的動機」（D 多利安：D A B A F E D），延伸成 12 音——
  // 前 7 音照原樣，後 5 音把開頭的短句往上推到高八度的 D 收尾（穿過第 12 孔＝回到家）。
  // midi 音高、units 時值（第 i 孔到第 i+1 孔之間的長度）。
  var THEME12 = {
    name: '回家的動機（12 孔版）', source: 'prototypes/troy-prologue/audio.js THEME', mode: 'D 多利安',
    notes: [
      { midi: 62, name: 'D4', units: 2 },
      { midi: 69, name: 'A4', units: 1 },
      { midi: 71, name: 'B4', units: 1 },
      { midi: 69, name: 'A4', units: 2 },
      { midi: 65, name: 'F4', units: 1 },
      { midi: 64, name: 'E4', units: 1 },
      { midi: 62, name: 'D4', units: 2 },
      { midi: 69, name: 'A4', units: 1 },
      { midi: 71, name: 'B4', units: 1 },
      { midi: 74, name: 'D5', units: 2 },
      { midi: 76, name: 'E5', units: 1 },
      { midi: 74, name: 'D5', units: 4 }
    ]
  };
  // ---------------------------------------------------------------- 工具
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function smooth(u) { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); }

  function createRng(seed) {
    var a = (seed === undefined ? 1 : seed) >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function createNoise(rng) {
    var N = 256, table = new Array(N);
    for (var i = 0; i < N; i++) table[i] = rng() * 2 - 1;
    return function (x) {
      var i0 = Math.floor(x), f = x - i0;
      var a = table[((i0 % N) + N) % N], b = table[(((i0 + 1) % N) + N) % N];
      var u = (1 - Math.cos(f * Math.PI)) * 0.5;
      return a + (b - a) * u;
    };
  }
  // 整數雜湊 → 0..1（每一拍的推手方向固定，不吃亂數，測試可重現）
  function hash01(a, b, c) {
    var h = (Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663) ^ Math.imul(c | 0, 83492791)) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function axeZ(i) { return -(TUNING.axeFirst + i * TUNING.axeSpacing); }

  // ---------------------------------------------------------------- 心跳【改編】
  // heart = { mode: 'rest'|'draw'|'flight', since, seq, beats: [{ t, n, iv, heavy }] }；iv＝和上一下的間隔
  var heartSeq = 0;
  function createHeart(t0) {
    var H = TUNING.heart;
    return { mode: 'rest', since: t0, seq: ++heartSeq, beats: [{ t: t0 + H.firstBeat, n: 0, iv: H.restPeriod, heavy: true }] };
  }
  function nextInterval(iv, mode) {
    var H = TUNING.heart;
    return mode === 'draw' ? Math.max(H.drawMin, iv * H.drawRatio) : Math.min(H.restPeriod, iv * H.relaxRatio);
  }
  function pushBeat(h) {
    var L = h.beats[h.beats.length - 1], iv = nextInterval(L.iv, h.mode), n = L.n + 1;
    h.beats.push({ t: L.t + iv, n: n, iv: iv, heavy: n % TUNING.heart.barBeats === 0 });
  }
  function extendHeart(h, t) { while (h.beats[h.beats.length - 1].t <= t) pushBeat(h); }
  /** 換狀態：已經約好的下一下照跳，之後的間隔照新狀態重算，所以換狀態時心跳不會斷。 */
  function setHeartMode(h, mode, now) {
    if (h.mode === mode) return;
    extendHeart(h, now);
    var i = h.beats.length - 1;
    while (i > 0 && h.beats[i - 1].t > now) i--;
    h.beats.length = i + 1;
    h.mode = mode; h.since = now; h.seq = ++heartSeq;
  }
  /**
   * 時刻 t 的心跳：{ mode, n（最近一下是第幾下，−1＝還沒開始）, inBar, iv, bar（第幾個重心跳）,
   *   p（上一下重心跳到下一下重心跳走了多少 0..1）, hold（在不在定神窗）, holdT（重心跳後幾秒）, nextHeavy }
   */
  function heartAt(h, t) {
    var H = TUNING.heart, B = h.beats;
    extendHeart(h, t);
    var i = B.length - 1;
    while (i >= 0 && B[i].t > t) i--;
    if (i < 0) return { mode: h.mode, n: -1, inBar: -1, iv: H.restPeriod, bar: -1, p: 0, hold: false, holdT: 0, nextHeavy: B[0].t };
    var a = i, b = i + 1;
    while (!B[a].heavy) a--;
    for (;;) {
      while (b >= B.length) pushBeat(h);
      if (B[b].heavy) break;
      b++;
    }
    var u = t - B[a].t;
    return { mode: h.mode, n: B[i].n, inBar: B[i].n % H.barBeats, iv: B[i].iv, bar: B[a].n / H.barBeats,
             p: u / (B[b].t - B[a].t), hold: u < H.holdLen, holdT: u, nextHeavy: B[b].t };
  }
  /** [a, b) 內的心跳：[{ t, n, heavy, gain }]。 */
  function heartBeatsBetween(h, a, b) {
    var H = TUNING.heart, out = [];
    if (!(b > a)) return out;
    extendHeart(h, b);
    for (var i = 0; i < h.beats.length; i++) {
      var x = h.beats[i];
      if (x.t < a || x.t >= b) continue;
      if (!H.coverMode && x.heavy) continue;       // 對照用：定神窗沒有聲音（窗比拍短，窗裡只有重的那一下）
      var g = h.mode === 'flight' ? (x.heavy ? H.gainHeavyFlight : H.gainFlight)
        : x.heavy ? H.gainHeavy : h.mode === 'draw' ? H.gainDraw : H.gainRest;
      out.push({ t: x.t, n: x.n, heavy: x.heavy, gain: g });
    }
    return out;
  }
  /** 求婚者的人聲（0..1）：拉弓後慢慢變吵；箭在飛時屏息；定神窗不影響它。 */
  function crowdLevel(h, t) {
    var C = TUNING.crowd;
    if (h.mode === 'flight') return C.flight;
    if (h.mode === 'rest') return C.rest;
    return C.rest + (C.draw - C.rest) * smooth((t - h.since) / C.rise);
  }

  // ---------------------------------------------------------------- 上弦：按住就好，不會失敗
  function stepString(s, dt, down) {
    var P = TUNING.string;
    s.tension = clamp(s.tension + (down ? dt / P.fillTime : -dt * P.decay), 0, 1);
    if (s.tension >= 1) s.done = true;
    return s;
  }
  function shepardPos(tension) { return clamp(tension, 0, 1) * TUNING.string.shepardOctaves; }

  // ---------------------------------------------------------------- 拉弓與晃動
  function createDrawState(rng) {
    var n = [];
    for (var i = 0; i < 8; i++) n.push(createNoise(rng));
    return { drawing: false, power: 0, fullTime: 0, fullBar: null, missed: 0, phLow: rng() * 100, phHigh: rng() * 100,
             noise: n, amp: TUNING.draw.ampRest, sway: { yaw: 0, pitch: 0, x: 0, y: 0 }, stage: 'idle' };
  }
  /** 拉弓上升音的頻率（Hz）：拉得越滿越高。 */
  function drawPitch(power) {
    var D = TUNING.draw;
    return D.pitchLow * Math.pow(2, clamp(power, 0, 1) * D.pitchSemis / 12);
  }
  /** 這一刻該有的晃動幅度（弧度）。stage：idle｜drawing（還沒拉滿）｜hold（定神窗）｜loose（窗外）。missed＝拉滿後錯過幾次定神窗。 */
  function swayAmplitude(drawing, power, hb, missed) {
    var D = TUNING.draw;
    if (!drawing) return { amp: D.ampRest, stage: 'idle', grow: 1 };
    if (power < 1) return { amp: D.ampDraw, stage: 'drawing', grow: 1 };
    var grow = Math.min(D.growMax, 1 + D.cycleGrow * (missed || 0));
    if (hb.hold) return { amp: D.ampHold * (1 + (grow - 1) * 0.5), stage: 'hold', grow: grow };
    return { amp: Math.min(D.ampMax, (D.ampLow + (D.ampHigh - D.ampLow) * Math.pow(hb.p, D.ampExp)) * grow), stage: 'loose', grow: grow };
  }
  /** 心跳推手：最近 0.5 秒內每一下的推力總和（方向由雜湊決定，可重現）。 */
  function heartKick(h, t, p, grow) {
    var D = TUNING.draw, yaw = 0, pitch = 0, beats = heartBeatsBetween(h, t - 0.5, t + 1e-9);
    for (var i = 0; i < beats.length; i++) {
      var b = beats[i], u = t - b.t;
      var env = u < D.kickAttack ? u / D.kickAttack : Math.exp(-(u - D.kickAttack) / D.kickDecay);
      var A = D.kick * b.gain * (0.4 + p) * env * grow, ang = hash01(b.n + 7, 3, b.n) * Math.PI * 2;
      yaw += A * Math.cos(ang); pitch += A * Math.sin(ang);
    }
    return { yaw: yaw, pitch: pitch };
  }
  function stepDraw(s, dt, down, heart, now) {
    var D = TUNING.draw, hb = heartAt(heart, now);
    if (down) {
      if (!s.drawing) { s.drawing = true; s.power = 0; s.fullTime = 0; s.fullBar = null; s.missed = 0; }
      s.power = Math.min(1, s.power + dt / D.fillTime);
      if (s.power >= 1) {
        s.fullTime += dt;
        if (s.fullBar === null) s.fullBar = hb.bar;
        s.missed = Math.max(0, hb.bar - s.fullBar - (hb.hold ? 1 : 0));   // 正在進行的這一次還不算錯過
      }
    }
    var a = swayAmplitude(s.drawing, s.power, hb, s.missed);
    s.stage = a.stage;
    s.amp += (a.amp - s.amp) * Math.min(1, dt / D.ampEase);
    s.phLow += dt * D.freqLow; s.phHigh += dt * D.freqHigh;
    var kick = s.drawing ? heartKick(heart, now, hb.p, a.grow) : { yaw: 0, pitch: 0 }, km = hb.hold ? D.coverKick : 1;
    var n = s.noise, L = D.lever, fast = s.stage === 'loose' ? 0.35 : 0;
    function ch(i) { return s.amp * (n[i](s.phLow) + fast * n[i + 4](s.phHigh)); }
    s.sway.yaw = ch(0) + kick.yaw * km; s.sway.pitch = ch(1) + kick.pitch * km;
    s.sway.x = ch(2) * L; s.sway.y = ch(3) * L;
    return hb;
  }
  function releaseDraw(s) {
    var out = { fire: s.power >= TUNING.minFirePower, power: s.power, stage: s.stage,
                sway: { yaw: s.sway.yaw, pitch: s.sway.pitch, x: s.sway.x, y: s.sway.y } };
    s.drawing = false; s.power = 0; s.fullTime = 0; s.stage = 'idle';
    return out;
  }

  // ---------------------------------------------------------------- 彈道（同 bow-risset）
  function speed(power) {
    var p = clamp(power, 0, 1);
    return TUNING.speedMin + (TUNING.speedMax - TUNING.speedMin) * p * p;
  }
  function aimDir(yaw, pitch) {
    var cp = Math.cos(pitch);
    return { x: -Math.sin(yaw) * cp, y: Math.sin(pitch), z: -Math.cos(yaw) * cp };
  }
  function makeShot(aim) {
    var sw = aim.sway || { yaw: 0, pitch: 0, x: 0, y: 0 };
    var d = aimDir(aim.yaw + (sw.yaw || 0), aim.pitch + (sw.pitch || 0)), v = speed(aim.power);
    return { origin: { x: sw.x || 0, y: TUNING.shootHeight + (sw.y || 0), z: 0 },
             vel: { x: d.x * v, y: d.y * v, z: d.z * v }, power: aim.power };
  }
  function positionAt(shot, t) {
    var o = shot.origin, v = shot.vel, g = TUNING.gravity;
    return { x: o.x + v.x * t, y: o.y + v.y * t - 0.5 * g * t * t, z: o.z + v.z * t };
  }
  function velocityAt(shot, t) { return { x: shot.vel.x, y: shot.vel.y - TUNING.gravity * t, z: shot.vel.z }; }
  function floorTime(shot) {
    var g = TUNING.gravity, a = -0.5 * g, b = shot.vel.y, c = shot.origin.y;
    return (-b - Math.sqrt(b * b - 4 * a * c)) / (2 * a);
  }
  function simulate(shot) {
    var r = TUNING.holeRadius, H = TUNING.shootHeight, events = [];
    var tf = floorTime(shot), vz = shot.vel.z;
    for (var i = 0; i < TUNING.axeCount; i++) {
      var t = vz < 0 ? (axeZ(i) - shot.origin.z) / vz : Infinity;
      if (tf < t) {
        return { win: false, passed: i, events: events, endT: tf, power: shot.power,
                 stop: { kind: 'short', axe: i, dir: 'low', t: tf, pos: positionAt(shot, tf) } };
      }
      var p = positionAt(shot, t), dx = p.x, dy = p.y - H;
      if (dx * dx + dy * dy <= r * r) { events.push({ axe: i, t: t, dx: dx, dy: dy }); continue; }
      var dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'high' : 'low');
      var wide = Math.abs(dx) > TUNING.plateHalf || Math.abs(dy) > TUNING.plateHalf;
      if (wide && dir === 'low') {
        return { win: false, passed: i, events: events, endT: tf, power: shot.power,
                 stop: { kind: 'short', axe: i, dir: dir, t: tf, pos: positionAt(shot, tf) } };
      }
      if (wide) {
        var td = vz < 0 ? (TUNING.doorZ - shot.origin.z) / vz : Infinity;
        return { win: false, passed: i, events: events, endT: Math.min(tf, td), power: shot.power,
                 stop: { kind: 'wide', axe: i, dir: dir, t: t, pos: p, dx: dx, dy: dy } };
      }
      return { win: false, passed: i, events: events, endT: t, power: shot.power,
               stop: { kind: 'hit', axe: i, dir: dir, t: t, pos: p, dx: dx, dy: dy } };
    }
    var tDoor = (TUNING.doorZ - shot.origin.z) / vz, end = Math.min(tf, tDoor);
    return { win: true, passed: TUNING.axeCount, events: events, endT: end, power: shot.power,
             stop: { kind: 'door', axe: TUNING.axeCount, t: end, pos: positionAt(shot, end) } };
  }

  // ---------------------------------------------------------------- 箭飛行的慢動作【改編】
  // 回傳分段線性對照 [{a（箭的時間）, r（真實秒數，從射出算）}]，最後一段之後用 postScale。
  function flightTimeline(shot) {
    var F = TUNING.flight, vz = shot.vel.z, pts = [{ a: 0, r: 0 }];
    if (!(vz < 0)) return { pts: pts, post: F.preScale };
    var sp = Math.abs(vz), te = [];
    for (var i = 0; i < TUNING.axeCount; i++) te.push((axeZ(i) - shot.origin.z) / vz);
    var tA = Math.max(0, te[0] - F.slowFrom / sp);
    pts.push({ a: tA, r: tA / F.preScale });
    var r = tA / F.preScale + F.leadIn;
    pts.push({ a: te[0], r: r });
    for (i = 0; i < TUNING.axeCount - 1; i++) {
      r += THEME12.notes[i].units * F.themeUnit;
      pts.push({ a: te[i + 1], r: r });
    }
    return { pts: pts, post: F.postScale };
  }
  function realTimeAt(tl, a) {
    var P = tl.pts;
    for (var i = 1; i < P.length; i++) {
      if (a <= P[i].a) return P[i - 1].r + (a - P[i - 1].a) * (P[i].r - P[i - 1].r) / Math.max(1e-9, P[i].a - P[i - 1].a);
    }
    var L = P[P.length - 1];
    return L.r + (a - L.a) / tl.post;
  }
  function arrowTimeAt(tl, r) {
    var P = tl.pts;
    for (var i = 1; i < P.length; i++) {
      if (r <= P[i].r) return P[i - 1].a + (r - P[i - 1].r) * (P[i].a - P[i - 1].a) / Math.max(1e-9, P[i].r - P[i - 1].r);
    }
    var L = P[P.length - 1];
    return L.a + (r - L.r) * tl.post;
  }

  // ---------------------------------------------------------------- 起鬨【改編】
  function pickKind(rng) {
    var K = TUNING.heckle.kinds, r = rng(), acc = 0, last = 'pound';
    for (var k in K) { acc += K[k].weight; last = k; if (r < acc) return k; }
    return last;
  }
  function heckleEnvelope(u) {
    var K = TUNING.heckle;
    if (u < 0) return 0;
    if (u < K.attack) return u / K.attack;
    return Math.exp(-(u - K.attack) / K.decay);
  }
  // 這一刻的起鬨偏移；定神窗裡不推（乘 0）
  function heckleOffset(list, t, hb) {
    var K = TUNING.heckle, yaw = 0, pitch = 0;
    if (hb && hb.hold) return { yaw: 0, pitch: 0 };
    for (var i = 0; i < list.length; i++) {
      var e = list[i], u = t - e.hitAt, env = heckleEnvelope(u);
      if (env <= 0.002) continue;
      var A = K.jolt * e.size * env, w = 2 * Math.PI * K.shakeHz * u;
      yaw += A * (e.dir.x + K.shake * Math.sin(w + e.ph));
      pitch += A * (e.dir.y + K.shake * Math.cos(w * 1.3 + e.ph));
    }
    return { yaw: yaw, pitch: pitch };
  }

  // ---------------------------------------------------------------- 一局（狀態機）
  var TEXT = {
    story: [
      '奧德修斯離家二十年，扮成乞丐，回到自己的大廳。',
      '一群求婚者占住他的家，逼他的妻子改嫁。',
      '她說：誰拉得開這把弓，一箭穿過十二把斧頭的孔，她就嫁給誰。',
      '求婚者沒有一個拉得開。現在輪到乞丐。'
    ],
    string: '按住，把弦掛上去。',
    strung: '弦掛上了。他撥了一下，聲音像燕子叫。',
    again: {
      cancel: '弓還沒拉開就放手了。再拉一次。',
      power: '弓沒有拉滿，箭往下掉了。再拉一次。',
      timing: '手在晃。等重的那一下，聽到就放。',
      aim: '放得正是時候，只是沒對準。十二個孔連成一道光時再放。'
    }
  };

  // options.phase：從哪一段開始（'story'｜'string'｜'aim'，預設 'story'）
  function createRound(options, rng, now) {
    options = options || {}; rng = rng || Math.random; now = now || 0;
    var A = TUNING.aim, w = aimWindow(), heart = createHeart(now);
    return {
      phase: options.phase || 'story',
      clock: now, startedAt: now,
      story: { i: -1, t: 0 },
      str: { tension: 0, done: false },
      heart: heart, hb: heartAt(heart, now), crowd: TUNING.crowd.rest,
      draw: createDrawState(rng),
      aim: { yaw: w.yawMid + (rng() * 2 - 1) * A.startYaw, pitch: w.pitchMid + (rng() * 2 - 1) * A.startPitch },
      waitRelease: false,
      heckles: [], heckleSeq: 0,
      shots: 0, flight: null,
      over: null,             // 穿過十二孔之後 { passed, shots, time }
      rng: rng
    };
  }
  /** 字卡上的「再射一次」：弓已上弦，直接回到瞄準。 */
  function shootAgain(round) {
    round.phase = 'aim'; round.flight = null; round.over = null; round.shots = 0; round.startedAt = round.clock;
    round.waitRelease = true;
    setHeartMode(round.heart, 'rest', round.clock);
  }
  function aimSensitivity(round) { return round.draw.drawing ? TUNING.aim.drawSensitivity : 1; }

  // rel：放手那一刻 { power, sway, stage }
  function fireRound(round, rel) {
    var F = TUNING.flight, shot = makeShot({ yaw: round.aim.yaw, pitch: round.aim.pitch, power: rel.power, sway: rel.sway });
    var res = simulate(shot), tl = flightTimeline(shot);
    var notes = res.events.map(function (e) {
      var nt = THEME12.notes[e.axe];
      return { axe: e.axe, at: realTimeAt(tl, e.t), midi: nt.midi, units: nt.units, name: nt.name };
    });
    var stopAt = realTimeAt(tl, res.endT), last = notes[notes.length - 1];
    round.shots++;
    round.flight = {
      shot: shot, res: res, t: 0, real: 0, tl: tl, nextEvent: 0, done: false, notes: notes, stopAt: stopAt,
      inHold: rel.stage === 'hold', deviation: Math.hypot(rel.sway.yaw, rel.sway.pitch),
      why: res.win ? null : rel.power < TUNING.fullDrawRemark ? 'power' : rel.stage === 'hold' ? 'aim' : 'timing',
      endAt: res.win ? Math.max(stopAt, last.at + last.units * F.themeUnit) + TUNING.cardDelay : stopAt + TUNING.missHold
    };
    round.phase = 'flight'; round.heckles = [];
    setHeartMode(round.heart, 'flight', round.clock);
    return res;
  }

  // input: { now（可省）, down（按住）, skip（故事：跳到下一句）, look: { yaw, pitch } }
  // 事件：'story'{i,text}｜'stringStart'{text}｜'strung'{text}｜'drawStart'｜'cancel'{text}｜'fire'{flight,at}｜'heavy'{at,bar}
  //      ｜'heckleCue'｜'heckleHit'｜'pass'{axe,note}｜'stop'{kind}｜'again'{why,text}｜'card'{over}
  function stepRound(round, dt, input) {
    input = input || {};
    if (input.now !== undefined && input.now !== null) { dt = Math.max(0, input.now - round.clock); round.clock = input.now; }
    else round.clock += dt;
    var pdt = Math.min(dt, 0.25), now = round.clock, ev = [], down = !!input.down, d = round.draw;
    if (round.waitRelease && !down) round.waitRelease = false;
    var pull = down && !round.waitRelease;

    if (round.phase === 'story') {
      var S = round.story;
      S.t += dt;
      if (S.i < 0 || S.t >= TUNING.storyLine || input.skip) {
        S.i++; S.t = 0;
        if (S.i < TEXT.story.length) ev.push({ type: 'story', i: S.i, text: TEXT.story[S.i] });
        else { round.phase = 'string'; round.waitRelease = down; ev.push({ type: 'stringStart', text: TEXT.string }); }
      }
    } else if (round.phase === 'string') {
      if (stepString(round.str, pdt, pull).done) {
        round.phase = 'aim'; round.waitRelease = down;
        ev.push({ type: 'strung', text: TEXT.strung });
      }
    } else if (round.phase === 'aim') {
      if (input.look) {
        var k = aimSensitivity(round), A = TUNING.aim;
        round.aim.yaw = clamp(round.aim.yaw + (input.look.yaw || 0) * k, -A.yawLimit, A.yawLimit);
        round.aim.pitch = clamp(round.aim.pitch + (input.look.pitch || 0) * k, -A.pitchLimit, A.pitchLimit);
      }
      if (d.drawing && !pull) {
        var rel = releaseDraw(d);
        if (rel.fire) { fireRound(round, rel); ev.push({ type: 'fire', flight: round.flight, at: now }); }
        else { setHeartMode(round.heart, 'rest', now); round.heckles = []; ev.push({ type: 'cancel', text: TEXT.again.cancel }); }
      } else {
        if (pull && !d.drawing) { setHeartMode(round.heart, 'draw', now); round.heckles = []; ev.push({ type: 'drawStart', at: now }); }
        var hb = stepDraw(d, pdt, pull, round.heart, now);
        if (d.drawing && d.power >= 1) stepHeckle(round, hb, now, ev);
        var off = heckleOffset(round.heckles, now, hb);
        d.sway.yaw += off.yaw; d.sway.pitch += off.pitch;
      }
    } else if (round.phase === 'flight') {
      var f = round.flight;
      f.real += dt;
      f.t = Math.min(f.res.endT, arrowTimeAt(f.tl, f.real));
      while (f.nextEvent < f.res.events.length && f.res.events[f.nextEvent].t <= f.t + 1e-9) {
        var e = f.res.events[f.nextEvent++];
        ev.push({ type: 'pass', axe: e.axe, note: f.notes[e.axe] });
      }
      if (!f.done && f.t >= f.res.endT) { f.done = true; ev.push({ type: 'stop', kind: f.res.stop.kind }); }
      if (f.done && f.real >= f.endAt) {
        if (f.res.win) {
          round.phase = 'card';
          round.over = { passed: f.res.passed, shots: round.shots, time: now - round.startedAt };
          ev.push({ type: 'card', over: round.over });
        } else {
          round.phase = 'aim'; round.flight = null; round.waitRelease = down;
          setHeartMode(round.heart, 'rest', now);
          ev.push({ type: 'again', why: f.why, text: TEXT.again[f.why] });
        }
      }
    }

    var hbNow = heartAt(round.heart, now);
    if (hbNow.bar >= 0 && hbNow.bar !== round.hb.bar) ev.push({ type: 'heavy', at: now - hbNow.holdT, bar: hbNow.bar });
    round.hb = hbNow;
    round.crowd = crowdLevel(round.heart, now);
    return ev;
  }

  // 兩下重心跳之間：p 到 cueP 預告、hitP 推手
  function stepHeckle(round, hb, now, ev) {
    var K = TUNING.heckle, rng = round.rng, key = hb.bar;
    if (hb.p >= K.cueP && hb.p < K.hitP && !round.heckles.some(function (x) { return x.bar === key; })) {
      var kind = pickKind(rng), ang = rng() * Math.PI * 2, C = hb.holdT / hb.p;
      var e = { id: ++round.heckleSeq, bar: key, kind: kind, size: K.kinds[kind].size, hitAt: now + (K.hitP - hb.p) * C,
                dir: { x: Math.cos(ang), y: Math.sin(ang) }, ph: rng() * 6.28, who: Math.floor(rng() * 14), hit: false };
      round.heckles.push(e);
      ev.push({ type: 'heckleCue', kind: kind, label: K.kinds[kind].label, who: e.who, lead: e.hitAt - now });
    }
    round.heckles.forEach(function (x) {
      if (!x.hit && now >= x.hitAt) { x.hit = true; ev.push({ type: 'heckleHit', kind: x.kind, who: x.who }); }
    });
    round.heckles = round.heckles.filter(function (x) { return x.bar === key || now < x.hitAt + 2; });
  }

  // ---------------------------------------------------------------- 解算（測試、程式玩家、開始時的瞄準位置用）
  var windowCache = null;
  /** 拉滿、不晃時能穿過十二孔的瞄準範圍。 */
  function aimWindow() {
    if (windowCache) return windowCache;
    var step = 0.00005, a = null, b = null, y = 0, v;
    function ok(yaw, pitch) { return simulate(makeShot({ yaw: yaw, pitch: pitch, power: 1 })).win; }
    for (v = -0.05; v <= 0.12; v += step) { if (ok(0, v)) { if (a === null) a = v; b = v; } else if (a !== null) break; }
    var mid = (a + b) / 2;
    while (ok(y + step, mid)) y += step;
    windowCache = { pitchMin: a, pitchMax: b, pitchMid: mid, yawMin: -y, yawMax: y, yawMid: 0 };
    return windowCache;
  }

  /*
   * 程式玩家：回傳 next(round) → input。
   *   release：'hold'（預設，重心跳後 holdAt 秒放）｜'loose'（窗外，走到兩下重心跳之間 looseP 時放）
   *   listenBars：上好弦後先聽幾個重心跳再拉（預設 1）；holdIndex：拉滿後等第幾次定神窗（預設 0）；aimError：瞄準誤差（弧度）
   *   skipStory：故事直接跳過
   */
  function createBot(opts) {
    opts = opts || {};
    var holdAt = opts.holdAt !== undefined ? opts.holdAt : 0.2, looseP = opts.looseP !== undefined ? opts.looseP : 0.8;
    var listen = opts.listenBars !== undefined ? opts.listenBars : 1, idx = opts.holdIndex || 0, err = opts.aimError || { yaw: 0, pitch: 0 };
    var aimBar = null;
    return function next(round) {
      var inp = { down: false, skip: !!opts.skipStory, look: { yaw: 0, pitch: 0 } }, hb = round.hb, d = round.draw;
      if (round.phase === 'string') inp.down = !round.waitRelease;
      if (round.phase !== 'aim') { aimBar = null; return inp; }
      if (aimBar === null) aimBar = hb.bar;
      var w = aimWindow(), k = aimSensitivity(round);
      inp.look.yaw = (w.yawMid + err.yaw - round.aim.yaw) / k;
      inp.look.pitch = (w.pitchMid + err.pitch - round.aim.pitch) / k;
      if (round.waitRelease || hb.bar < aimBar + listen) return inp;
      inp.down = true;
      if (d.drawing && d.power >= 1 && hb.bar - d.fullBar >= idx) {
        if (opts.release === 'loose') { if (!hb.hold && hb.p >= looseP) inp.down = false; }
        else if (d.stage === 'hold' && hb.holdT >= holdAt) inp.down = false;
      }
      return inp;
    };
  }
  /** 用程式玩家跑到字卡（或 maxTime 秒），回傳 { round, events }。 */
  function playThrough(options, seed, botOpts, dt, maxTime) {
    dt = dt || 1 / 60;
    var round = createRound(options, createRng(seed), 0), bot = createBot(botOpts), events = [];
    while (round.phase !== 'card' && round.clock < (maxTime || 300)) {
      stepRound(round, dt, bot(round)).forEach(function (e) { e.time = round.clock; events.push(e); });
    }
    return { round: round, events: events };
  }

  return {
    TUNING: TUNING, THEME12: THEME12, TEXT: TEXT,
    createRng: createRng, clamp: clamp, axeZ: axeZ,
    createHeart: createHeart, setHeartMode: setHeartMode, heartAt: heartAt, heartBeatsBetween: heartBeatsBetween, crowdLevel: crowdLevel,
    stepString: stepString, shepardPos: shepardPos, drawPitch: drawPitch, swayAmplitude: swayAmplitude, heckleOffset: heckleOffset,
    makeShot: makeShot, positionAt: positionAt, velocityAt: velocityAt, simulate: simulate, aimWindow: aimWindow,
    flightTimeline: flightTimeline, realTimeAt: realTimeAt, arrowTimeAt: arrowTimeAt,
    createRound: createRound, stepRound: stepRound, fireRound: fireRound, shootAgain: shootAgain, aimSensitivity: aimSensitivity,
    createBot: createBot, playThrough: playThrough
  };
}));
