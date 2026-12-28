/*
 * 大廳復仇近戰段「門檻三攻位」：規則模組（純邏輯）
 *
 * 不碰 DOM、不碰 Web Audio，只有數字進、數字出。瀏覽器：全域 HallMeleeRules；Node：module.exports。
 * 規格：docs/design/2026-12-25-hall-melee.md 第 4、5.1 節。時鐘與亂數從射箭段複製過來，不 require（這包要能整包刪）。
 *
 * 座標（公尺、秒、弧度）：
 *   地面 x（向右）× z（向南），玩家固定站在 (0, 0)，看向 −z。forward(yaw) = (−sin yaw, −cos yaw)，左邊是正的 yaw。
 *
 * 時間：一律是音訊時鐘的絕對秒數。step 把上一幀到這一幀之間發生的事（過拍、按鍵、出手結算）
 *   照時間先後逐件處理，所以幀間隔多大都不漏。按鍵用 thrustAt／parryAt，沒給才用幀時間。
 *
 * 編號：attack_warn、attack_cancel、parry_ok、parry_wrong、hurt 的 id 是出手編號，出手的人放在 by；
 *   其他事件的 id 都是敵人。game.slots 放的是敵人的 id（還在走上來的也算占住），沒人是 null。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HallMeleeRules = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- 常數（createGame 的 tune 可覆寫） ----------
  const T = Object.freeze({
    LEAD_IN: 1.0,          // 開局到第 0 拍
    BEAT_START: 0.54,      // 第一個拍間隔
    BEAT_RATIO: 0.997,     // 每拍乘這個數（越打越快）
    BEAT_MIN: 0.38,        // 最短拍間隔
    BAR: 8,                // 一輪幾拍
    ON_EARLY: 0.07, ON_LATE: 0.09,        // 踩拍窗
    BASH_EARLY: 0.08, BASH_LATE: 0.3,     // 盾撞窗（相對重擊）
    BASH_CONE: 0.95,       // 盾撞撞得到的角度（面向的左右各多少）：面向中間時三個攻位都撞得到
    THRUST_COOL: 0.25,     // 兩次出手最短間隔
    THRUST_COOL_OFF: 0.5,  // 亂刺之後的冷卻
    YAW_LIMIT: 1.3,        // 轉身範圍
    SLOT_YAW: Object.freeze([0.87, 0, -0.87]),   // 左、中、右
    SLOT_DIST: 1.9,        // 攻位離玩家幾公尺
    SPAWN_DIST: 5.5,       // 從多遠走上來
    FACE_CONE: 26 * Math.PI / 180,        // 面向：角度差上限
    ENEMIES: 28,           // 總人數（規格先給 14；這一段改過的數字理由都在 rules.test.js 開頭）
    BOARD_ORDER: Object.freeze([7, 28]),  // 第幾個上場的人拿桌板（1 起算）
    GUARD: 2, GUARD_BOARD: 4,             // 架勢
    FIRST_BEAT: 4,         // 第一個人走上來的拍
    WALK_BEATS: 2,         // 走幾拍到位
    OPEN_ALL_AFTER: 8,     // 倒下幾人後開三個攻位，之前只開中＋一側（規格先給 4）
    STRIKE_FIRST: 7,       // 到位後第幾拍第一次命中（規格先給 3）
    STRIKE_EVERY: 7, STRIKE_EVERY_BOARD: 6,      // 之後每幾拍命中（規格先給 5、4）
    WARN_BEATS: 2,         // 預備提前幾拍
    STAGGER_BEATS: 3,      // 踉蹌幾拍
    CANCEL_LATE: 0.09,     // 命中後幾秒內打倒或撞開出手的人還算取消：和踩拍窗的晚邊一樣，命中拍上踩拍刺倒他就不會受傷
    HP: 6,
    PARRY_EARLY: 0.25, PARRY_LATE: 0.12, PARRY_COOL: 0.3, PARRY_CONE: 0.6,
    INPUT_LAG: 0,          // 受傷再晚幾秒結算（畫面把輸出延遲＋校準偏差填進來）
    LAB: false             // 試驗場：敵人不出手，倒下後下一拍原地換一個人上來，沒有輸贏
  });

  // ---------- 小工具 ----------
  const EPS = 1e-9, NEVER = -1e9;
  const pmod = (a, b) => ((a % b) + b) % b;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const wrapAngle = (a) => pmod(a + Math.PI, Math.PI * 2) - Math.PI;
  function forward(yaw) { return { x: -Math.sin(yaw), z: -Math.cos(yaw) }; }
  /** 可重現的亂數（mulberry32）。 */
  function makeRng(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  /** 平均 0、標準差 1 的常態亂數（Box–Muller）。 */
  function gauss(rng) { return Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng()); }

  // ---------- 開局 ----------
  function makeEnemy(g) {
    const n = g.enemies.length + 1, K = g.T;
    const board = K.BOARD_ORDER.indexOf((n - 1) % K.ENEMIES + 1) >= 0;
    const guardMax = board ? K.GUARD_BOARD : K.GUARD;
    const e = {
      id: 'm' + n, board, guard: guardMax, guardMax, slot: null,
      entered: false, enterAt: null, arriveBeat: null, arriveAt: null, arrived: false,
      staggerUntil: NEVER, down: false, downAt: null,
      nextStrike: null                     // 下一次命中拍；null = 還沒到位
    };
    g.enemies.push(e);
    return e;
  }
  function createGame(opts) {
    opts = opts || {};
    const K = Object.assign({}, T, opts.tune);
    const t0 = opts.t0 != null ? +opts.t0 : 0;
    const seed = opts.seed != null ? opts.seed : 7;
    const rng = makeRng(seed);
    const g = {
      T: K, t0, seed, rng, time: t0, yaw: 0,
      beats: [t0 + K.LEAD_IN], lastBeat: -1,
      hp: K.HP, over: null, enemies: [], entered: 0, slots: [null, null, null],
      slotOrder: rng() < 0.5 ? [1, 0, 2] : [1, 2, 0],     // 先開中間和一側，哪一側由種子決定
      downCount: 0, attacks: [], attackSeq: 0, bashBar: -1,
      thrustReadyAt: NEVER, lastParryAt: NEVER,
      streak: 0, bestStreak: 0,
      stats: { thrusts: 0, on: 0, off: 0, bashes: 0, parries: 0, counters: 0, hurts: 0 },
      events: []
    };
    for (let i = 0; i < K.ENEMIES; i++) makeEnemy(g);
    return g;
  }

  // ---------- 時鐘 ----------
  /** 第 k 拍的絕對時間。k < 0 往前用起始間隔推（開場倒數的畫面用）。 */
  function beatTime(g, k) {
    const K = g.T, B = g.beats;
    if (k < 0) return B[0] + k * K.BEAT_START;
    while (B.length <= k) B.push(B[B.length - 1] + Math.max(K.BEAT_MIN, K.BEAT_START * Math.pow(K.BEAT_RATIO, B.length - 1)));
    return B[k];
  }
  /** t 之前（含）最後一拍的序號；第 0 拍之前是負的。 */
  function beatIndexAt(g, t) {
    const B = g.beats;
    if (t < B[0]) return Math.floor((t - B[0]) / g.T.BEAT_START);
    while (B[B.length - 1] <= t) beatTime(g, B.length);
    let lo = 0, hi = B.length - 1;               // B[lo] ≤ t < B[hi]
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (B[m] <= t) lo = m; else hi = m; }
    return lo;
  }
  /** t 落在哪一輪的盾撞窗；不在窗裡回傳 −1。 */
  function bashBarAt(g, t) {
    const K = g.T, bar = Math.floor(beatIndexAt(g, t) / K.BAR);
    for (let b = Math.max(0, bar); b <= bar + 1; b++) {
      const off = t - beatTime(g, b * K.BAR);
      if (off >= -K.BASH_EARLY - EPS && off <= K.BASH_LATE + EPS) return b;
    }
    return -1;
  }
  function beatInfo(g, t) {
    const K = g.T, i = beatIndexAt(g, t), a = beatTime(g, i), b = beatTime(g, i + 1);
    const k = Math.max(0, t - a <= b - t ? i : i + 1);      // 第 0 拍之前一律算離第 0 拍最近
    const bb = bashBarAt(g, t), bar = Math.floor(k / K.BAR);
    return {
      k, offset: t - beatTime(g, k), interval: beatTime(g, k + 1) - beatTime(g, k),
      bar, beatInBar: k % K.BAR, accent: k % K.BAR === 0,
      bashOpen: bb >= 0, bashUsed: g.bashBar >= (bb >= 0 ? bb : bar), phase: clamp((t - a) / (b - a), 0, 1)
    };
  }
  /** 這個時刻刺出去算哪一種（不改狀態）。 */
  function classifyThrust(g, at) {
    const K = g.T, bb = bashBarAt(g, at);
    if (bb >= 0 && g.bashBar < bb) return 'bash';
    const off = beatInfo(g, at).offset;
    return off >= -K.ON_EARLY - EPS && off <= K.ON_LATE + EPS ? 'on' : 'off';
  }

  // ---------- 面向與位置 ----------
  const slotDiff = (g, yaw, s) => Math.abs(wrapAngle(yaw - g.T.SLOT_YAW[s]));
  /** 面向哪個攻位（不管上面有沒有人）；都差太遠是 null。 */
  function facingSlot(g, yaw) {
    let best = null;
    for (let s = 0; s < 3; s++) {
      if (slotDiff(g, yaw, s) <= g.T.FACE_CONE + EPS && (best == null || slotDiff(g, yaw, s) < slotDiff(g, yaw, best))) best = s;
    }
    return best;
  }
  const enemyById = (g, id) => g.enemies.find((e) => e.id === id) || null;
  /** 攻位上已經到位、可以打的人。 */
  function enemyAt(g, s) {
    const e = s == null || g.slots[s] == null ? null : enemyById(g, g.slots[s]);
    return e && e.arrived ? e : null;
  }
  const staggered = (e, t) => t <= e.staggerUntil + EPS;
  /** 畫面用的位置：從後面平滑走到攻位；倒下的停在倒下處。還沒上場的在起點（沒分配攻位時當中間）。 */
  function enemyPos(g, e, t) {
    const K = g.T, dir = forward(K.SLOT_YAW[e.slot == null ? 1 : e.slot]);
    let s = 0;
    if (e.arrived) s = 1;
    else if (e.entered) { const f = clamp((t - e.enterAt) / (e.arriveAt - e.enterAt), 0, 1); s = f * f * (3 - 2 * f); }
    const d = K.SPAWN_DIST + (K.SLOT_DIST - K.SPAWN_DIST) * s;
    return { x: dir.x * d, z: dir.z * d };
  }

  // ---------- 內部：事件、出手排程 ----------
  function emit(g, type, t, data) { g.events.push(Object.assign({ type, t }, data)); }

  /** 排一次出手：同一拍已經有人命中就往後順延。 */
  function schedule(g, e, beat) {
    while (g.attacks.some((A) => A.impactBeat === beat)) beat++;
    const w = beat - g.T.WARN_BEATS;
    g.attacks.push({ id: ++g.attackSeq, by: e.id, slot: e.slot, from: null, impactBeat: beat, impactAt: beatTime(g, beat),
      warnBeat: w, warnAt: beatTime(g, w), warned: false });
    return beat;
  }
  function dropAttack(g, A) { g.attacks.splice(g.attacks.indexOf(A), 1); }
  /** 取消這個人還沒命中的出手；已經命中、只是還沒結算的不取消。 */
  function cancelAttacks(g, e, t) {
    for (const A of g.attacks.slice()) {
      if (A.by !== e.id || t >= A.impactAt + g.T.CANCEL_LATE) continue;
      dropAttack(g, A);
      if (A.warned) emit(g, 'attack_cancel', t, { id: A.id, by: A.by });
    }
  }
  /** 踉蹌：從第 beat 拍起算 STAGGER_BEATS 拍，最後一拍的踩拍窗也算在內；站穩後的下一拍才能重新預備。 */
  function stagger(g, e, beat, t) {
    const K = g.T, end = beat + K.STAGGER_BEATS;
    cancelAttacks(g, e, t);
    e.staggerUntil = Math.max(e.staggerUntil, beatTime(g, end) + K.ON_LATE);
    e.nextStrike = end + 1 + K.WARN_BEATS;
    emit(g, 'stagger', t, { id: e.id, until: e.staggerUntil });
  }

  function onBeat(g, k, t) {
    const K = g.T, inBar = k % K.BAR;
    g.lastBeat = k;
    emit(g, 'beat', t, { k, bar: Math.floor(k / K.BAR), beatInBar: inBar, accent: inBar === 0, interval: beatTime(g, k + 1) - t });

    // 到位
    for (const id of g.slots) {
      const e = id == null ? null : enemyById(g, id);
      if (e && !e.arrived && e.arriveBeat <= k) { e.arrived = true; e.nextStrike = k + K.STRIKE_FIRST; }
    }
    // 補人：一拍最多上來一個，先補中間
    if (k >= K.FIRST_BEAT) {
      const open = K.LAB || g.downCount >= K.OPEN_ALL_AFTER ? 3 : 2;
      const s = g.slotOrder.slice(0, open).find((x) => g.slots[x] == null);
      if (s !== undefined && (g.entered < g.enemies.length || K.LAB)) {
        const e = g.enemies[g.entered] || makeEnemy(g);
        g.entered++;
        e.slot = s; e.entered = true; e.enterAt = t;
        e.arriveBeat = k + (K.LAB ? 0 : K.WALK_BEATS); e.arriveAt = beatTime(g, e.arriveBeat);
        e.arrived = K.LAB;                                 // 試驗場直接站在攻位上
        g.slots[s] = e.id;
        emit(g, 'enter', t, { id: e.id, slot: s });
      }
    }
    if (K.LAB) return;

    // 排出手：順延過的從實際命中拍起算下一次
    for (const s of g.slotOrder) {
      const e = enemyAt(g, s);
      if (!e || staggered(e, t) || e.nextStrike - K.WARN_BEATS > k) continue;
      e.nextStrike = schedule(g, e, Math.max(e.nextStrike, k + K.WARN_BEATS)) + (e.board ? K.STRIKE_EVERY_BOARD : K.STRIKE_EVERY);
    }
    // 預備
    for (const A of g.attacks) {
      if (A.warned || A.warnBeat > k) continue;
      A.warned = true; A.from = enemyPos(g, enemyById(g, A.by), t);
      emit(g, 'attack_warn', t, { id: A.id, by: A.by, slot: A.slot, from: A.from, impactAt: A.impactAt, impactBeat: A.impactBeat });
    }
  }

  function finish(g, type, t) {
    const S = g.stats;
    g.over = type; g.attacks = [];
    emit(g, type, t, { time: t - g.t0, thrusts: S.thrusts, onRate: S.thrusts ? (S.bashes + S.on) / S.thrusts : 0,
      bestStreak: g.bestStreak, parries: S.parries, counters: S.counters, bashes: S.bashes, hurts: S.hurts });
  }

  function knockDown(g, e, t) {
    const counter = staggered(e, t);
    e.down = true; e.downAt = t;
    g.slots[e.slot] = null;
    g.downCount++;
    if (counter) g.stats.counters++;
    emit(g, 'down', t, { id: e.id, slot: e.slot, counter });
    cancelAttacks(g, e, t);
    if (!g.T.LAB && g.downCount >= g.enemies.length) finish(g, 'win', t);
  }

  function thrust(g, at) {
    const K = g.T, S = g.stats;
    if (at < g.thrustReadyAt - EPS) { emit(g, 'busy', at); return; }
    const kind = classifyThrust(g, at), slot = facingSlot(g, g.yaw), info = beatInfo(g, at);
    const e = enemyAt(g, slot);
    const bashed = kind === 'bash' ? [0, 1, 2].filter((s) => slotDiff(g, g.yaw, s) <= K.BASH_CONE + EPS).map((s) => enemyAt(g, s)).filter(Boolean) : [];
    g.thrustReadyAt = at + (kind === 'off' ? K.THRUST_COOL_OFF : K.THRUST_COOL);
    S.thrusts++;
    S[kind === 'bash' ? 'bashes' : kind]++;
    if (kind === 'off') g.streak = 0;
    else if (kind === 'bash' ? bashed.length : e) g.streak++;      // 沒打到任何人：連珠不變
    g.bestStreak = Math.max(g.bestStreak, g.streak);
    // 盾撞的偏差從重擊那一拍算起（盾撞窗晚邊會超過半拍，離最近一拍算會變成「早」）
    emit(g, 'thrust', at, { kind, offset: kind === 'bash' ? at - beatTime(g, bashBarAt(g, at) * K.BAR) : info.offset, streak: g.streak, slot });

    if (kind === 'bash') {
      g.bashBar = bashBarAt(g, at);
      emit(g, 'bash', at, { ids: bashed.map((x) => x.id) });
      // 已經踉蹌的人被盾撞直接倒下（反擊剛好落在重擊拍時，不會變成「明明該倒卻只是再晃一下」）
      for (const x of bashed) { if (staggered(x, at)) knockDown(g, x, at); else stagger(g, x, g.bashBar * K.BAR, at); }
      if (!bashed.length) emit(g, 'whiff', at);
    } else if (!e) emit(g, 'whiff', at);
    else if (kind === 'off') {
      e.guard = e.guardMax;
      g.parryLockUntil = at + K.THRUST_COOL_OFF;          // 被格開的這段時間來不及舉盾：亂按的人擋不到
      emit(g, 'deflect', at, { id: e.id });
    } else if (e.guard <= 0 || staggered(e, at)) knockDown(g, e, at);
    else {
      e.guard--;
      emit(g, 'guard_hit', at, { id: e.id, guard: e.guard });
    }
  }

  function parry(g, at) {
    const K = g.T;
    if (at - g.lastParryAt < K.PARRY_COOL - EPS) return;
    if (at < (g.parryLockUntil || 0) - EPS) { emit(g, 'busy', at); return; }
    g.lastParryAt = at;
    const inWindow = g.attacks.filter((A) => A.warned && at - A.impactAt >= -K.PARRY_EARLY - EPS && at - A.impactAt <= K.PARRY_LATE + EPS)
      .sort((a, b) => a.impactAt - b.impactAt);
    if (!inWindow.length) { emit(g, 'parry_miss', at); return; }
    const A = inWindow.find((x) => slotDiff(g, g.yaw, x.slot) <= K.PARRY_CONE + EPS);
    if (!A) { const w = inWindow[0]; emit(g, 'parry_wrong', at, { id: w.id, by: w.by, slot: w.slot }); return; }
    dropAttack(g, A);
    g.stats.parries++;
    emit(g, 'parry_ok', at, { id: A.id, by: A.by, slot: A.slot });
    const e = enemyById(g, A.by);
    if (!e.down) stagger(g, e, A.impactBeat, at);
  }

  function settle(g, A, t) {
    dropAttack(g, A);
    g.hp--; g.stats.hurts++;
    emit(g, 'hurt', t, { id: A.id, by: A.by, slot: A.slot, hp: g.hp });
    if (g.hp <= 0) finish(g, 'fall', t);
  }

  // ---------- 主迴圈 ----------
  function step(g, t, input) {
    input = input || {};
    g.events = [];
    t = Math.max(t, g.time);
    g.time = t;
    if (input.yaw != null) g.yaw = clamp(input.yaw, -g.T.YAW_LIMIT, g.T.YAW_LIMIT);
    let thrustAt = input.thrust ? Math.min(input.thrustAt != null ? input.thrustAt : t, t) : Infinity;
    let parryAt = input.parry ? Math.min(input.parryAt != null ? input.parryAt : t, t) : Infinity;
    while (!g.over) {
      const beatAt = beatTime(g, g.lastBeat + 1);
      let A = null;
      for (const x of g.attacks) if (!A || x.impactAt < A.impactAt) A = x;
      const settleAt = A ? A.impactAt + g.T.PARRY_LATE + g.T.INPUT_LAG : Infinity;
      const next = Math.min(beatAt, parryAt, thrustAt, settleAt);
      if (next > t) break;
      // 同一瞬間：過拍 → 招架 → 刺 → 結算
      if (beatAt === next) onBeat(g, g.lastBeat + 1, beatAt);
      else if (parryAt === next) { parryAt = Infinity; parry(g, next); }
      else if (thrustAt === next) { thrustAt = Infinity; thrust(g, next); }
      else settle(g, A, next);
    }
    return g;
  }

  /** 已經預備、還沒結算的出手（照命中先後）。 */
  function upcomingAttacks(g, t) {
    return g.attacks.filter((A) => A.warned && A.warnAt <= t).sort((a, b) => a.impactAt - b.impactAt)
      .map((A) => ({ id: A.id, by: A.by, slot: A.slot, from: A.from, warnAt: A.warnAt, impactAt: A.impactAt, impactBeat: A.impactBeat }));
  }

  // ---------- 程式玩家 ----------
  /**
   * st 是程式玩家自己的記憶（傳一個空物件、跨幀沿用）；它的亂數從 seed 另外種，不動遊戲的亂數。
   *   active：每拍刺面向的人（重擊那下自然變盾撞），有人出手就轉過去招架，那一拍不刺，下一拍反擊；
   *   counter：只招架，只刺踉蹌中的人；mash：隨機間隔亂按，轉身和招架跟 active 一樣；idle：什麼都不按。
   * 選項：timingSd（時機誤差，秒）、lapse（每次出手完全沒注意到的機率）、turnRate（轉身上限，弧度／秒）、seed。
   */
  function botInput(g, t, st, opts) {
    const o = Object.assign({ style: 'active', timingSd: 0.04, lapse: 0.1, turnRate: 4 }, opts);
    const inp = { yaw: g.yaw };
    if (g.over || o.style === 'idle') return inp;
    if (!st.rng) {
      st.rng = makeRng((o.seed != null ? o.seed : g.seed) * 7919 + 13);
      st.lastT = t; st.beat = Math.max(0, beatIndexAt(g, t) + 1); st.thrustAt = null; st.target = null; st.parries = {};
    }
    // 看到預備就決定何時按；沒注意到的記成 null
    const seen = [];
    for (const A of upcomingAttacks(g, t)) {
      if (st.parries[A.id] === undefined) {
        const lapse = st.rng() < o.lapse, err = gauss(st.rng) * o.timingSd;
        st.parries[A.id] = lapse ? null : { at: A.impactAt + err, done: false };
      }
      const p = st.parries[A.id];
      if (!p || p.done) continue;
      if (t >= p.at && !inp.parry) { inp.parry = true; inp.parryAt = p.at; p.done = true; }
      seen.push(A);
    }
    // 要面向哪個攻位：快命中的出手 → 踉蹌的人 → 正在預備的人 → 原本在打的人 → 最近的人
    const S = g.T.SLOT_YAW, turnTo = (s) => Math.abs(S[s] - g.yaw);
    const here = [0, 1, 2].map((s) => enemyAt(g, s)).filter(Boolean).sort((a, b) => turnTo(a.slot) - turnTo(b.slot));
    const A = seen[0], weak = here.find((e) => staggered(e, t));
    let want = null;
    if (A && A.impactAt - t <= turnTo(A.slot) / o.turnRate + 0.3) want = A.slot;
    else if (weak) want = weak.slot;
    else if (A) want = A.slot;
    else if (o.style !== 'counter' && here.length) want = (here.find((e) => e.id === st.target) || here[0]).slot;
    if (want != null) {
      const e = enemyAt(g, want);
      st.target = e ? e.id : null;
      const max = o.turnRate * Math.max(0, t - st.lastT);
      inp.yaw = g.yaw + clamp(S[want] - g.yaw, -max, max);
    }
    st.lastT = t;
    // 下一次刺的時刻
    if (st.thrustAt == null) {
      if (o.style === 'mash') st.thrustAt = t + g.T.THRUST_COOL + 0.01 + st.rng() * 0.34;
      else { st.thrustBeat = st.beat++; st.thrustAt = beatTime(g, st.thrustBeat) + gauss(st.rng) * o.timingSd; }
    }
    if (t >= st.thrustAt) {
      const at = st.thrustAt, e = enemyAt(g, facingSlot(g, inp.yaw));
      st.thrustAt = null;
      const busy = seen.some((x) => x.impactBeat === st.thrustBeat);       // 這一拍要招架，不刺
      if (o.style === 'mash' || (e && !busy && (o.style === 'active' || staggered(e, at)))) { inp.thrust = true; inp.thrustAt = at; }
    }
    return inp;
  }

  return {
    T, createGame, beatTime, beatInfo, classifyThrust, facingSlot, step, enemyPos, upcomingAttacks, botInput,
    forward, wrapAngle, makeRng
  };
});
