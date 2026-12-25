/*
 * 大廳復仇「踩拍射手」：規則模組（純邏輯）
 *
 * 不碰 DOM、不碰 Web Audio，只有數字進、數字出。瀏覽器：全域 HallArcherRules；Node：module.exports。
 * 規格：docs/design/2026-12-25-hall-archer.md 第 4、5.1 節。
 *
 * 座標（公尺、秒、弧度）：
 *   地面 x（向右）× z（向南），y 向上。玩家固定站在門檻 (0, 0)（game.player），大廳往 −z 延伸到 −20。
 *   朝向 yaw：正前方 forward(yaw) = (−sin yaw, −cos yaw)，和 three.js 相機 rotation.y 一致。pitch：往上為正。
 *
 * 時間：一律是音訊時鐘的絕對秒數。拍點表逐拍往後算、算過就定案；局中改 game.T.BEAT_START／BEAT_RATIO
 *   只影響還沒算到的拍，已經排出去的鼓不會跳。
 *
 * step 把上一幀到這一幀之間發生的事（過拍、按鍵、攻擊結算）照時間先後逐件處理，所以幀間隔多大都不漏。
 *   按鍵用 shootAt／parryAt（按下當下的音訊時間），沒給才用幀時間。
 *
 * 編號：hit、board_hit、down 的 id 是求婚者；attack_warn、attack_cancel、parry_ok、hurt 的 id 是攻擊，出手者放在 by。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HallArcherRules = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- 常數（createGame 的 tune 可覆寫） ----------
  const T = Object.freeze({
    LEAD_IN: 1.0,          // 開局到第 0 拍
    BEAT_START: 0.60,      // 第一個拍間隔
    BEAT_RATIO: 0.996,     // 每拍乘這個數（越打越快）
    BEAT_MIN: 0.36,        // 最短拍間隔
    BAR: 8,                // 一輪幾拍
    ON_EARLY: 0.07, ON_LATE: 0.09,        // 踩拍窗
    COVER_EARLY: 0.08, COVER_LATE: 0.6,   // 掩護窗（相對重擊）
    SHOT_COOL: 0.25,       // 兩箭最短間隔
    SPREAD_ON: 0.015,      // 踩拍箭偏差（弧度）
    SPREAD_OFF: 0.2, PITCH_SPREAD_OFF: 0.1,   // 亂射偏差
    DMG_COVER: 2, DMG_ON: 1, DMG_OFF: 1,
    AIM_ASSIST: 0.03,      // 命中判定多給的角度（規格先給 0.05；理由見 rules.test.js 開頭）
    BODY_R: 0.32, BODY_BOTTOM: 0.2, BODY_TOP: 1.8,   // 求婚者身體
    EYE_Y: 1.6, CHEST_Y: 1.2,             // 玩家眼高、瞄準胸口的高度
    HP: 6,                 // 玩家生命（規格先給 4；理由見 rules.test.js 開頭）
    STEP: 0.6,             // 求婚者一步幾公尺
    CLOSE: 2.6,            // 一般求婚者停在離玩家幾公尺
    LEADER_STOP: 8,        // 頭目停在離門檻幾公尺
    LEADER_STEP_BEATS: 2,  // 頭目每幾拍走一步
    LEADER_HP: 6,         // 規格先給 3；理由見 rules.test.js 開頭
    OFF_HURTS_LEADER: false, // 亂射的箭傷不傷得到頭目（false：只有踩拍箭和掩護箭傷得到）
    BOARD_HP: 2,
    WARN_BEATS: 2,         // 預備提前幾拍
    THROW_BEATS: Object.freeze([5]),          // 例行擲矛命中的 beatInBar（0 起算；5 = 第 6 拍）
    THROW_BEATS_LATE: Object.freeze([4, 6]),  // 第 LATE_WAVE 波上場後（第 5、第 7 拍）
    LATE_WAVE: 3,
    STRIKE_FIRST: 2, STRIKE_EVERY: 4,         // 近身出手：到位後幾拍、之後每幾拍
    EXPOSE_LEAD: 1.0,      // 亂射後至少幾秒矛才到
    EXPOSE_MAX: 2,         // 同時最多幾支暴露矛
    PARRY_EARLY: 0.25, PARRY_LATE: 0.12, PARRY_COOL: 0.3,
    INPUT_LAG: 0,          // 結算再多等幾秒：按鍵時刻要扣輸出延遲時，畫面層把那段延遲填進來，剛好趕上的撥矛才不會先被判受傷
    LAB: false             // 試驗場：求婚者站著不動、不出手
  });

  // 頭目名字【原典】，只當名字；稱號方便記人。第 2、4 波拿桌板。
  const LEADERS = Object.freeze([
    { id: 'antinous', name: '安提諾俄斯', title: '傲慢的', board: false, color: 0x8a3a2e },
    { id: 'eurymachus', name: '歐律馬科斯', title: '油嘴的', board: true, color: 0x3e5c8a },
    { id: 'ctesippus', name: '克特西波斯', title: '擲牛蹄的', board: false, color: 0x6e5232 },
    { id: 'agelaus', name: '阿革勞斯', title: '領頭的', board: true, color: 0x5a3a6a }
  ].map(Object.freeze));
  const COLORS = [0x4a5a3a, 0x3e5a5e, 0x6a3a52, 0x58603a, 0x7a5a3a, 0x44486a];
  // 每波的上場位置：第一個是頭目，後三個是一般求婚者（各走各的方向，不會排成一直線）
  const SPAWNS = [
    [[-1.5, -17], [-4.6, -12.5], [1.0, -14], [4.8, -13]],
    [[2.4, -17], [-5.2, -13], [-1.2, -14.5], [5.4, -12.5]],
    [[-2.8, -17], [-5.8, -12.5], [0.4, -13.5], [3.6, -14.5]],
    [[1.6, -17], [-3.8, -13.5], [-0.8, -12.5], [5.0, -14.5]]
  ];

  // ---------- 小工具 ----------
  const EPS = 1e-9;
  const pmod = (a, b) => ((a % b) + b) % b;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const wrapAngle = (a) => pmod(a + Math.PI, Math.PI * 2) - Math.PI;
  /** 世界方向 (dx, dz) 的 yaw（forward 的反函數）。 */
  function yawTo(dx, dz) { return Math.atan2(-dx, -dz); }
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
  function createGame(opts) {
    opts = opts || {};
    const K = Object.assign({}, T, opts.tune);
    const t0 = opts.t0 != null ? +opts.t0 : 0;
    const seed = opts.seed != null ? opts.seed : 7;
    const rng = makeRng(seed);
    const enemies = [];
    LEADERS.forEach((L, w) => SPAWNS[w].forEach((s, i) => {
      const leader = i === 0;
      const x = s[0] + (rng() - 0.5) * 0.6, z = s[1] + (rng() - 0.5) * 0.8;
      enemies.push({
        id: leader ? L.id : 'w' + (w + 1) + 's' + i, wave: w + 1,
        name: leader ? L.name : '求婚者', title: leader ? L.title : '',
        leader, color: leader ? L.color : COLORS[(w * 3 + i) % COLORS.length],
        board: leader && L.board, boardHp: leader && L.board ? K.BOARD_HP : 0,
        hp: leader ? K.LEADER_HP : 1, down: false, downAt: null, surrender: false,
        entered: false, enterBeat: null,
        x, z,                                   // 這一步的終點；畫面用 enemyPos 取平滑位置
        fromX: x, fromZ: z, moveAt: -1e9, moveDur: 1,
        nextStrike: null                        // 下一次近身出手的命中拍；null = 還沒到位
      });
    }));
    return {
      T: K, t0, seed, rng, time: t0, player: { x: 0, z: 0 }, yaw: 0, pitch: 0,
      beats: [t0 + K.LEAD_IN], lastBeat: -1,
      hp: K.HP, over: null, wave: 0, waveDue: 1, enemies,
      attacks: [], attackSeq: 0, coverBar: -1, lastShotAt: -1e9, lastParryAt: -1e9,
      streak: 0, bestStreak: 0,
      stats: { shots: 0, cover: 0, on: 0, off: 0, hits: 0, parries: 0, hurts: 0 },
      events: []
    };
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
  /** t 落在哪一輪的掩護窗；不在窗裡回傳 −1。 */
  function coverBarAt(g, t) {
    const K = g.T, bar = Math.floor(beatIndexAt(g, t) / K.BAR);
    for (let b = Math.max(0, bar); b <= bar + 1; b++) {
      const off = t - beatTime(g, b * K.BAR);
      if (off >= -K.COVER_EARLY - EPS && off <= K.COVER_LATE + EPS) return b;
    }
    return -1;
  }
  function beatInfo(g, t) {
    const K = g.T, i = beatIndexAt(g, t), a = beatTime(g, i), b = beatTime(g, i + 1);
    const k = Math.max(0, t - a <= b - t ? i : i + 1);      // 第 0 拍之前一律算離第 0 拍最近
    const cb = coverBarAt(g, t), bar = Math.floor(k / K.BAR);
    return {
      k, offset: t - beatTime(g, k), interval: beatTime(g, k + 1) - beatTime(g, k),
      bar, beatInBar: k % K.BAR, accent: k % K.BAR === 0,
      cover: cb >= 0, coverUsed: g.coverBar >= (cb >= 0 ? cb : bar), phase: clamp((t - a) / (b - a), 0, 1)
    };
  }
  /** 這個時刻放箭算哪一種（不改狀態）。 */
  function classifyShot(g, at) {
    const K = g.T, cb = coverBarAt(g, at);
    if (cb >= 0 && g.coverBar < cb) return 'cover';
    const off = beatInfo(g, at).offset;
    return off >= -K.ON_EARLY - EPS && off <= K.ON_LATE + EPS ? 'on' : 'off';
  }

  // ---------- 求婚者位置與命中 ----------
  /** 畫面插值用的位置：每一步在一拍內平滑走完；倒下的停在倒下處。 */
  function enemyPos(g, e, t) {
    const f = clamp((t - e.moveAt) / e.moveDur, 0, 1), s = f * f * (3 - 2 * f);
    return { x: e.fromX + (e.x - e.fromX) * s, z: e.fromZ + (e.z - e.fromZ) * s };
  }
  const alive = (g) => g.enemies.filter((e) => e.entered && !e.down);
  const distOf = (g, q) => Math.hypot(q.x - g.player.x, q.z - g.player.z);
  /** 沿 (yaw, pitch) 射出，回傳最近被碰到的 {e, dist} 或 null。 */
  function traceShot(g, yaw, pitch, t) {
    const K = g.T;
    let best = null;
    for (const e of g.enemies) {
      if (!e.entered || e.down) continue;
      const q = enemyPos(g, e, t), d = distOf(g, q);
      if (d < 0.1) continue;
      if (Math.abs(wrapAngle(yawTo(q.x - g.player.x, q.z - g.player.z) - yaw)) > Math.atan(K.BODY_R / d) + K.AIM_ASSIST) continue;
      if (pitch < Math.atan((K.BODY_BOTTOM - K.EYE_Y) / d) - K.AIM_ASSIST) continue;
      if (pitch > Math.atan((K.BODY_TOP - K.EYE_Y) / d) + K.AIM_ASSIST) continue;
      if (!best || d < best.dist) best = { e, dist: d };
    }
    return best;
  }
  /** 瞄準某人胸口的 {yaw, pitch, dist}。 */
  function aimAt(g, e, t) {
    const q = enemyPos(g, e, t), d = distOf(g, q);
    return { yaw: yawTo(q.x - g.player.x, q.z - g.player.z), pitch: Math.atan((g.T.CHEST_Y - g.T.EYE_Y) / d), dist: d };
  }

  // ---------- 內部：事件、攻擊 ----------
  function emit(g, type, t, data) { g.events.push(Object.assign({ type, t }, data)); }

  /** 排一個攻擊：同一拍已經有人命中就往後順延。 */
  function schedule(g, kind, e, beat) {
    while (g.attacks.some((A) => A.impactBeat === beat)) beat++;
    const A = { id: ++g.attackSeq, kind, by: e.id, from: null, impactBeat: beat, impactAt: beatTime(g, beat),
      warnBeat: beat - g.T.WARN_BEATS, warnAt: beatTime(g, beat - g.T.WARN_BEATS), warned: false };
    g.attacks.push(A);
    return A;
  }
  /** 挑丟矛的人：頭目或還沒走到近身的人，頭目機率加倍，盡量不挑已經要出手的。 */
  function pickThrower(g) {
    let pool = alive(g).filter((e) => e.leader || e.nextStrike == null);
    const idle = pool.filter((e) => !g.attacks.some((A) => A.by === e.id));
    if (idle.length) pool = idle;
    if (!pool.length) return null;
    let r = g.rng() * pool.reduce((s, e) => s + (e.leader ? 2 : 1), 0);
    for (const e of pool) { r -= e.leader ? 2 : 1; if (r < 0) return e; }
    return pool[pool.length - 1];
  }
  function dropAttack(g, A) { g.attacks.splice(g.attacks.indexOf(A), 1); }

  function onBeat(g, k, t) {
    const K = g.T, inBar = k % K.BAR, interval = beatTime(g, k + 1) - t;
    g.lastBeat = k;
    emit(g, 'beat', t, { k, bar: Math.floor(k / K.BAR), beatInBar: inBar, accent: inBar === 0, interval });

    // 新的一波在重擊上場（第 0 輪是暖身）
    if (inBar === 0 && k > 0 && g.waveDue > g.wave) {
      g.wave = g.waveDue;
      const group = g.enemies.filter((e) => e.wave === g.wave);
      for (const e of group) { e.entered = true; e.enterBeat = k; }
      emit(g, 'enter', t, { wave: g.wave, ids: group.map((e) => e.id) });
    }
    if (K.LAB) return;

    // 例行擲矛
    const hitBeat = k + K.WARN_BEATS;
    const slots = g.wave >= K.LATE_WAVE ? K.THROW_BEATS_LATE : K.THROW_BEATS;
    if (hitBeat >= K.BAR && slots.indexOf(hitBeat % K.BAR) >= 0) {
      const e = pickThrower(g);
      if (e) schedule(g, 'spear', e, hitBeat);
    }
    // 近身出手：到位後 STRIKE_FIRST 拍命中，之後每 STRIKE_EVERY 拍；順延過的從實際命中拍起算
    for (const e of alive(g)) {
      if (e.leader) continue;
      if (e.nextStrike == null && distOf(g, e) <= K.CLOSE + 1e-6) e.nextStrike = k + K.STRIKE_FIRST;
      if (e.nextStrike != null && e.nextStrike - K.WARN_BEATS <= k) {
        e.nextStrike = schedule(g, 'strike', e, Math.max(e.nextStrike, hitBeat)).impactBeat + K.STRIKE_EVERY;
      }
    }
    // 預備
    for (const A of g.attacks.slice()) {
      if (A.warned || A.warnBeat > k) continue;
      let e = g.enemies.find((x) => x.id === A.by);
      if (e.down) e = pickThrower(g);            // 還沒舉矛就倒下：換人丟（近身出手在倒下時就取消了）
      if (!e) { dropAttack(g, A); continue; }
      A.by = e.id; A.warned = true; A.from = enemyPos(g, e, t);
      emit(g, 'attack_warn', t, { id: A.id, by: A.by, kind: A.kind, from: A.from, impactAt: A.impactAt, impactBeat: A.impactBeat });
    }
    // 走一步
    for (const e of alive(g)) {
      const since = k - e.enterBeat, d = distOf(g, e), stop = e.leader ? K.LEADER_STOP : K.CLOSE;
      if (since <= 0 || (e.leader && since % K.LEADER_STEP_BEATS) || d <= stop + 1e-6) continue;
      const go = Math.min(K.STEP, d - stop) / d;
      e.fromX = e.x; e.fromZ = e.z; e.moveAt = t; e.moveDur = interval;
      e.x += (g.player.x - e.x) * go; e.z += (g.player.z - e.z) * go;
    }
  }

  function summary(g, t) {
    const S = g.stats;
    return { time: t - g.t0, shots: S.shots, onRate: S.shots ? (S.cover + S.on) / S.shots : 0, bestStreak: g.bestStreak, hurts: S.hurts };
  }

  function knockDown(g, e, t) {
    const q = enemyPos(g, e, t);
    e.down = true; e.downAt = t; e.x = e.fromX = q.x; e.z = e.fromZ = q.z;
    emit(g, 'down', t, { id: e.id, leader: e.leader, name: e.name });
    // 出手者倒下：近身出手取消；矛在命中前一拍離手，還舉在手上的取消，已經飛出來的照樣會到
    for (const A of g.attacks.slice()) {
      if (A.by !== e.id) continue;
      if (!A.warned) { if (A.kind === 'strike') dropAttack(g, A); continue; }
      if (t < (A.kind === 'strike' ? A.impactAt : beatTime(g, A.impactBeat - 1))) {
        dropAttack(g, A);
        emit(g, 'attack_cancel', t, { id: A.id, by: A.by, kind: A.kind });
      }
    }
    if (!e.leader) return;
    if (e.wave < LEADERS.length) { g.waveDue = e.wave + 1; return; }
    g.over = 'win'; g.attacks = [];
    const rest = alive(g);
    for (const r of rest) r.surrender = true;
    emit(g, 'surrender', t, { count: rest.length });
    emit(g, 'win', t, summary(g, t));
  }

  function shoot(g, at) {
    const K = g.T, S = g.stats;
    if (at - g.lastShotAt < K.SHOT_COOL - EPS) { emit(g, 'bow_busy', at); return; }
    const kind = classifyShot(g, at);
    g.lastShotAt = at;
    S.shots++; S[kind]++;
    let yaw = g.yaw, pitch = g.pitch;
    if (kind === 'cover') g.coverBar = coverBarAt(g, at);
    else {
      const on = kind === 'on';
      yaw += (g.rng() * 2 - 1) * (on ? K.SPREAD_ON : K.SPREAD_OFF);
      pitch += (g.rng() * 2 - 1) * (on ? K.SPREAD_ON : K.PITCH_SPREAD_OFF);
    }
    g.streak = kind === 'off' ? 0 : g.streak + 1;
    g.bestStreak = Math.max(g.bestStreak, g.streak);
    emit(g, 'shot', at, { kind, offset: beatInfo(g, at).offset, streak: g.streak, yaw, pitch });

    const hit = traceShot(g, yaw, pitch, at);
    if (!hit) emit(g, 'miss', at);
    else {
      const e = hit.e;
      if (e.leader && kind === 'off' && !K.OFF_HURTS_LEADER) {
        // 亂射的箭力道散了：射得倒一般求婚者，傷不到頭目（頭目側身讓過）
        emit(g, 'glance', at, { id: e.id });
      } else if (e.boardHp > 0 && kind !== 'cover') {
        e.boardHp--;
        emit(g, 'board_hit', at, { id: e.id, boardHp: e.boardHp });
      } else {
        const dmg = kind === 'cover' ? K.DMG_COVER : kind === 'on' ? K.DMG_ON : K.DMG_OFF;
        e.hp = Math.max(0, e.hp - dmg);
        S.hits++;
        emit(g, 'hit', at, { id: e.id, dmg, hp: e.hp });
        if (e.hp <= 0) knockDown(g, e, at);
      }
    }
    if (kind === 'off' && !g.over && !K.LAB && g.attacks.filter((A) => A.kind === 'exposed').length < K.EXPOSE_MAX) {
      const e = pickThrower(g);
      if (!e) return;
      // 至少 EXPOSE_LEAD 秒後的第一拍；預備那一拍也要還沒過，才能完整提前 2 拍
      let beat = g.lastBeat + 1 + K.WARN_BEATS;
      while (beatTime(g, beat) < at + K.EXPOSE_LEAD - EPS) beat++;
      emit(g, 'exposed', at, { impactAt: schedule(g, 'exposed', e, beat).impactAt });
    }
  }

  function parry(g, at) {
    const K = g.T;
    if (at - g.lastParryAt < K.PARRY_COOL - EPS) return;
    g.lastParryAt = at;
    let best = null;
    for (const A of g.attacks) {
      const off = at - A.impactAt;
      if (A.warned && off >= -K.PARRY_EARLY - EPS && off <= K.PARRY_LATE + EPS && (!best || A.impactAt < best.impactAt)) best = A;
    }
    if (!best) { emit(g, 'parry_miss', at); return; }
    dropAttack(g, best);
    g.stats.parries++;
    emit(g, 'parry_ok', at, { id: best.id, by: best.by, kind: best.kind });
  }

  function settle(g, A, t) {
    dropAttack(g, A);
    g.hp--; g.stats.hurts++;
    emit(g, 'hurt', t, { id: A.id, by: A.by, kind: A.kind, hp: g.hp });
    if (g.hp > 0) return;
    g.over = 'fall'; g.attacks = [];
    emit(g, 'fall', t, summary(g, t));
  }

  // ---------- 主迴圈 ----------
  function step(g, t, input) {
    input = input || {};
    g.events = [];
    t = Math.max(t, g.time);
    g.time = t;
    if (input.yaw != null) g.yaw = input.yaw;
    if (input.pitch != null) g.pitch = input.pitch;
    let shootAt = input.shoot ? Math.min(input.shootAt != null ? input.shootAt : t, t) : Infinity;
    let parryAt = input.parry ? Math.min(input.parryAt != null ? input.parryAt : t, t) : Infinity;
    while (!g.over) {
      const beatAt = beatTime(g, g.lastBeat + 1);
      let A = null;
      for (const x of g.attacks) if (!A || x.impactAt < A.impactAt) A = x;
      const settleAt = A ? A.impactAt + g.T.PARRY_LATE + g.T.INPUT_LAG : Infinity;
      const next = Math.min(beatAt, parryAt, shootAt, settleAt);
      if (next > t) break;
      // 同一瞬間：過拍 → 撥矛 → 放箭 → 結算
      if (beatAt === next) onBeat(g, g.lastBeat + 1, beatAt);
      else if (parryAt === next) { parryAt = Infinity; parry(g, next); }
      else if (shootAt === next) { shootAt = Infinity; shoot(g, next); }
      else settle(g, A, next);
    }
    return g;
  }

  /** 已經預備、還沒結算的攻擊（照命中先後）。 */
  function upcomingAttacks(g, t) {
    return g.attacks.filter((A) => A.warned && A.warnAt <= t).sort((a, b) => a.impactAt - b.impactAt)
      .map((A) => ({ id: A.id, by: A.by, kind: A.kind, from: A.from, warnAt: A.warnAt, impactAt: A.impactAt, impactBeat: A.impactBeat }));
  }

  // ---------- 程式玩家 ----------
  /**
   * st 是程式玩家自己的記憶（傳一個空物件、跨幀沿用）；它的亂數從 seed 另外種，不動遊戲的亂數。
   *   active：每拍放一箭，先射最近的人；cover：每輪只在重擊放一箭；mash：隨機間隔亂按；idle：什麼都不按。
   *   前三種都會撥矛，按在命中那一拍上，帶同樣的時機誤差。
   * 選項：timingSd（秒）、aimSd（弧度）、seed，
   *   lapse：每次攻擊沒注意到、完全沒撥的機率；turn：換目標後要多久才瞄得準（秒）。
   */
  function botInput(g, t, st, opts) {
    const o = Object.assign({ style: 'active', timingSd: 0.04, aimSd: 0.035, lapse: 0.1, turn: 0.5 }, opts);
    const inp = { yaw: g.yaw, pitch: g.pitch };
    if (g.over || o.style === 'idle') return inp;
    if (!st.rng) {
      st.rng = makeRng((o.seed != null ? o.seed : g.seed) * 7919 + 13);
      st.beat = 0; st.shotAt = null; st.target = null; st.readyAt = 0; st.parries = {};
    }
    // 撥矛：看到預備就決定何時按
    for (const A of upcomingAttacks(g, t)) {
      if (st.parries[A.id] === undefined) st.parries[A.id] = st.rng() < o.lapse ? null : A.impactAt + gauss(st.rng) * o.timingSd;
      const at = st.parries[A.id];
      if (at != null && t >= at && !inp.parry) { inp.parry = true; inp.parryAt = at; st.parries[A.id] = null; }
    }
    // 目標：最近的人；換人要花時間轉過去
    let tgt = null, best = Infinity;
    for (const e of alive(g)) { const d = distOf(g, enemyPos(g, e, t)); if (d < best) { best = d; tgt = e; } }
    if (tgt && tgt.id !== st.target) { st.target = tgt.id; st.readyAt = t + o.turn; }
    if (!tgt) st.target = null;
    if (tgt) { const a = aimAt(g, tgt, t); inp.yaw = a.yaw; inp.pitch = a.pitch; }
    // 下一箭的時刻
    if (st.shotAt == null) {
      if (o.style === 'mash') st.shotAt = t + g.T.SHOT_COOL + 0.01 + st.rng() * 0.34;
      else {
        st.shotAt = beatTime(g, st.beat) + gauss(st.rng) * o.timingSd;
        st.beat += o.style === 'cover' ? g.T.BAR : 1;
      }
    }
    if (t >= st.shotAt) {
      const at = st.shotAt;
      st.shotAt = null;
      if (o.style === 'mash' || (tgt && at >= st.readyAt)) {
        inp.shoot = true; inp.shootAt = at;
        inp.yaw += gauss(st.rng) * o.aimSd; inp.pitch += gauss(st.rng) * o.aimSd;
      }
    }
    return inp;
  }

  return {
    T, LEADERS, createGame, beatTime, beatInfo, classifyShot, step, enemyPos, upcomingAttacks, botInput,
    traceShot, aimAt, yawTo, forward, wrapAngle, makeRng
  };
});
