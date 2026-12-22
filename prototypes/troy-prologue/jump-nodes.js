// 影子跳點的資料格式與觸發判斷（12/22 支援）。純函式：不改遊戲狀態、不移動玩家、不讀鍵盤，也不用畫面，Node 可直接測。
//   跳的操作（按什麼鍵、怎麼移動、聲音畫面）由「方案 B 影子跳點」那條分支做；它在按下跳的那一刻問這裡「現在能不能跳、跳去哪」。
//   接法（docs/design/2026-12-22-feet-shadow-route.md 第 4 節）：
//     const st = JumpNodes.createState();                     // 開局、重來各建一次
//     JumpNodes.onEvent(st, e);                               // 規則每個事件都餵進來（數連續踩準幾步）
//     const j = JumpNodes.best(game, st);                     // 鏡頭最對準的那個目標；沒站在跳點上＝null
//     if (j && j.ok) { 把玩家移到 j.to.x、j.to.z；JumpNodes.jumped(st); }  else 用 j.why 決定提示
//   觸發條件（level.jumpNodes.when；起跳點的 when 蓋過預設；override 再蓋過全部，網址 ?jump=beat:any,charge:0）：
//     reach   離起跳點幾公尺內算站上去        maxDist 最遠跳幾公尺
//     aim     鏡頭和目標差幾度以內（360＝不看）  beat    'loud' 最響一擊的掩護窗（同衝刺、暗殺）｜'any' 隨時
//     charge  要先連續踩準幾步（跳完歸零、踩歪歸零）  hidden  true＝人要在影子裡
//     hunted  true＝被追殺時也能跳            clear   目標幾公尺內不能有醒著的衛兵（0＝不看）
//     sight   true＝中間不能有高牆（矮攤子、木箱不擋）
(function (root, api) {
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.JumpNodes = api;
})(typeof self !== 'undefined' ? self : this, (function () {
  'use strict';
  const DEFAULTS = { reach: 1.6, maxDist: 9, aim: 20, beat: 'loud', charge: 0, hidden: true, hunted: false, clear: 2, sight: true };
  // 沒過的原因 → 給人看的短句（試驗面板用；之後的提示也可以用同一份）
  const WHY = { dist: '太遠', aim: '沒對準', beat: '等最響一擊', charge: '踩準的步數不夠', hidden: '人不在影子裡', hunted: '被追殺中', clear: '目標旁有衛兵', sight: '中間有牆' };

  const dataOf = (level) => (level && level.jumpNodes && Array.isArray(level.jumpNodes.nodes) ? level.jumpNodes : null);
  const nodeOf = (level, id) => { const D = dataOf(level); return D ? D.nodes.find((n) => n.id === id) || null : null; };
  function whenOf(level, node, override) {
    const D = dataOf(level);
    return Object.assign({}, DEFAULTS, D && D.when, node && node.when, override);
  }
  /** 資料檢查：回傳問題清單（空陣列＝沒問題）。 */
  function validate(level) {
    const D = dataOf(level), bad = [];
    if (!D) return ['沒有 jumpNodes.nodes'];
    const ids = new Set(), known = new Set(Object.keys(DEFAULTS));
    const chk = (w, who) => { for (const k of Object.keys(w || {})) if (!known.has(k)) bad.push(who + ' 有不認得的條件 ' + k); if (w && w.beat != null && w.beat !== 'loud' && w.beat !== 'any') bad.push(who + ' 的 beat 只能是 loud 或 any'); };
    chk(D.when, '預設');
    for (const n of D.nodes) {
      if (ids.has(n.id)) bad.push('跳點 ' + n.id + ' 重複'); ids.add(n.id);
      if (!Number.isFinite(n.x) || !Number.isFinite(n.z)) bad.push('跳點 ' + n.id + ' 缺 x、z');
      if (!level.zones[n.zone]) bad.push('跳點 ' + n.id + ' 的區不存在');
      chk(n.when, '跳點 ' + n.id);
    }
    for (const n of D.nodes) for (const to of n.links || []) if (!ids.has(to)) bad.push('跳點 ' + n.id + ' 連到不存在的 ' + to);
    return bad;
  }
  /** 網址 ?jump=beat:any,charge:0,aim:30 → 條件物件；不認得的欄位丟掉。 */
  function parseWhen(text) {
    const out = {};
    for (const part of String(text || '').split(',')) {
      const i = part.indexOf(':'); if (i < 0) continue;
      const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
      if (!(k in DEFAULTS) || !v) continue;
      if (k === 'beat') { if (v === 'any' || v === 'loud') out.beat = v; }
      else if (typeof DEFAULTS[k] === 'boolean') out[k] = v === '1' || v === 'true';
      else if (Number.isFinite(+v)) out[k] = +v;
    }
    return out;
  }

  const createState = () => ({ charge: 0 });
  /** 餵規則事件：踩準一步 +1，出聲的一步、跑步歸零。 */
  function onEvent(st, e) {
    if (!e || e.type !== 'sfx') return;
    if (e.a === 'step_masked') st.charge++;
    else if (e.a === 'step_loud' || e.a === 'run_step') st.charge = 0;
  }
  function jumped(st) { st.charge = 0; }

  function segHits(ax, az, bx, bz, r) {
    let u0 = 0, u1 = 1;
    for (const [a, d, lo, hi] of [[ax, bx - ax, r.x0, r.x1], [az, bz - az, r.z0, r.z1]]) {
      if (Math.abs(d) < 1e-12) { if (a < lo || a > hi) return false; continue; }
      let s0 = (lo - a) / d, s1 = (hi - a) / d; if (s0 > s1) { const k = s0; s0 = s1; s1 = k; }
      u0 = Math.max(u0, s0); u1 = Math.min(u1, s1); if (u0 > u1) return false;
    }
    return true;
  }
  const wallBetween = (level, a, b) => (level.walls || []).some((w) => !w.low && (w.walkCore || [w]).some((r) => segHits(a.x, a.z, b.x, b.z, r)));
  /** 現在算不算最響一擊：掩護窗裡，或窗開始前的寬限（BLIND_LEAD_GRACE，和衝刺、暗殺同一個寬限）。 */
  function loudNow(game) {
    const c = game.cycle || {}, lead = (c.blindFrom || 0) - (game.time || 0);
    return !!c.blind || (lead >= 0 && lead <= ((game.T && game.T.BLIND_LEAD_GRACE) || 0) + 1e-9);
  }

  /** 玩家現在站在哪個跳點上（這一區、reach 公尺內最近的）；沒有 = null。 */
  function nodeAt(game, override) {
    const D = dataOf(game && game.level), P = game && game.player; if (!D || !P) return null;
    let best = null, bd = Infinity;
    for (const n of D.nodes) {
      if (n.zone !== game.zone) continue;
      const d = Math.hypot(n.x - P.x, n.z - P.z);
      if (d <= whenOf(game.level, n, override).reach + 1e-9 && d < bd) { bd = d; best = n; }
    }
    return best;
  }
  /** 從 from 跳到 to 行不行：{from, to, ok, why: [沒過的條件], ready（只差等最響一擊）, dist, aim（度）, charge, need}。 */
  function check(game, from, to, st, override) {
    const L = game.level, P = game.player, W = whenOf(L, from, override), why = [];
    const dx = to.x - P.x, dz = to.z - P.z, dist = Math.hypot(dx, dz);
    const yaw = P.yaw || 0, dot = dist > 1e-6 ? (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) / dist : 1;
    const aim = Math.acos(Math.max(-1, Math.min(1, dot))) * 180 / Math.PI, charge = (st && st.charge) || 0;
    if (dist > W.maxDist + 1e-9) why.push('dist');
    if (aim > W.aim + 1e-9) why.push('aim');
    if (charge < W.charge) why.push('charge');
    if (W.hidden && !P.hidden) why.push('hidden');
    if (!W.hunted && game.hunted) why.push('hunted');
    if (W.clear > 0 && (game.guards || []).some((q) => q.active && q.state !== 'down' && Math.hypot(q.x - to.x, q.z - to.z) < W.clear)) why.push('clear');
    if (W.sight && wallBetween(L, P, to)) why.push('sight');
    const ready = !why.length;
    if (W.beat === 'loud' && !loudNow(game)) why.push('beat');
    return { from, to, ok: !why.length, ready, why, dist, aim, charge, need: W.charge };
  }
  /** 腳下跳點能去的每個目標的判斷結果，鏡頭越對準的排越前面。 */
  function options(game, st, override) {
    const from = nodeAt(game, override); if (!from) return [];
    return (from.links || []).map((id) => nodeOf(game.level, id)).filter(Boolean)
      .map((to) => check(game, from, to, st, override)).sort((a, b) => a.aim - b.aim);
  }
  const best = (game, st, override) => options(game, st, override)[0] || null;

  return { DEFAULTS, WHY, validate, parseWhen, whenOf, nodeOf, createState, onEvent, jumped, loudNow, nodeAt, check, options, best };
})());
