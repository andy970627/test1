// 像真人的程式玩家（12/25，規劃見 PR 151 的 realistic-player-plan-2026-12-23.md；這裡只做和按鍵、走法無關的前半）。
//   舊玩家 feet-player.js 原封不動當「腦」，這裡在它前後各加一層：
//     眼睛耳朵：它看到的衛兵換成「真人現在知道的」——鏡頭視野內、沒被牆擋住的才看得到，晚 REACT 秒才反應過來；
//               看不到的只記得最後看到的位置，超過 FORGET 秒就忘掉；很近的聽得到，但位置不準；亮燈的衛兵畫面兩側會變紅，只知道大概在哪一側。
//     手：滑鼠轉頭有速度與加速度上限，沒轉到想走的方向就先不踩；屏息有最短按住與最短放開；踏腳一律朝鏡頭前方。
//   踩拍（對準鼓點、誤差、補救拍）一律沿用舊玩家，等走法定案再改。
//   makeHumanWorld(R, level, makePlayer) → (seed, P) → (g) => 這一幀的輸入（多帶 yaw）；回傳的函式上有 .know＝現在以為衛兵在哪，給 human-range.js 檢查。
// 注意：和 feet-player.js 一樣可能用 toString() 送進頁面，函式裡不能用模組層的東西。
'use strict';
function makeHumanWorld(R, level, makePlayer) {
  const H0 = {
    // 手。轉頭速度沒有查到現成的最高值，先取「半圈約 0.8 秒」，等試玩數據校正
    TURN_V: 5.2, TURN_A: 40,          // 弧度／秒、弧度／秒²（約每秒 300 度）
    STEP_TOL: 0.35, HUNT_TOL: 1.0,    // 差幾弧度以內才肯踩（平常約 20 度；被追時約 57 度，邊轉邊跑）
    BACKSTEP: false,                  // true＝要退時會按住 S 或 ↓ 倒著踩，不轉身（操作說明沒教，預設不會；拿來看上下限）
    STICK: 0.14, SWITCH: 0.2,         // 目標方向差不到 8 度就不修；差很多的新方向要持續 0.2 秒才真的轉過去（不然會左右抖）
    BR_HOLD: 0.6, BR_GAP: 0.6,        // 屏息最短按住、放開後最短隔多久再按
    E_GAP: 0.3,                       // E 鍵兩下之間最短間隔
    // 眼睛耳朵。反應 0.35 秒：玩家單純反應平均 0.325～0.35 秒（Claypool 等，WPI），這裡不另外加選擇時間，算偏快
    REACT: 0.35, REACT_SD: 0.05,
    HFOV: 0.913, SEE_R: 22,           // 直向 72 度、16:9 畫面的橫向半角 52.3 度；霧裡大約看得到這麼遠
    HEAR_R: 5, HEAR_ERR: 0.25,        // 腳步聲聽得出有人的距離、位置誤差（占距離的比例）【暫定】
    OMNI: false,                      // true＝照舊什麼都知道，只給拆開比較用（哪一項讓過關率掉最多）
    FORGET: 8,                        // 看不到以後記得幾秒【暫定】
    SCAN: 0.9                         // 進新的一區先往左右各看這麼多弧度
  };
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const yawOf = (x, z) => Math.atan2(-x, -z);   // 規則的前方是 (−sin yaw, −cos yaw)
  const solid = level.walls.filter((w) => !w.low && !w.slim).flatMap((w) => w.walkCore || [w]);
  const hit = (ax, az, bx, bz, r) => {
    let a = 0, b = 1;
    for (const [p, d, lo, hi] of [[ax, bx - ax, r.x0, r.x1], [az, bz - az, r.z0, r.z1]]) {
      if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) return false; continue; }
      const u = (lo - p) / d, v = (hi - p) / d; a = Math.max(a, Math.min(u, v)); b = Math.min(b, Math.max(u, v));
    }
    return a <= b;
  };
  /** 站在 pl、鏡頭朝 yaw 時，看不看得到 q。 */
  function sees(pl, yaw, q, H = H0) {
    if (H.OMNI) return true;
    if (pl.inBelly) return false;
    const dx = q.x - pl.x, dz = q.z - pl.z, d = Math.hypot(dx, dz);
    if (d > H.SEE_R) return false;
    if (d > 0.5 && Math.abs(wrap(yawOf(dx, dz) - yaw)) > H.HFOV) return false;
    return !solid.some((w) => hit(pl.x, pl.z, q.x, q.z, w));
  }

  function makeHuman(seed, P) {
    const H = Object.assign({}, H0, P.human === true ? {} : P.human), brain = makePlayer(seed, P);
    const rng = R.mulberry32(seed * 977 + 5), gauss = () => Math.sqrt(-2 * Math.log(Math.max(1e-12, rng()))) * Math.cos(2 * Math.PI * rng());
    const react = H.REACT <= 0 ? 0 : Math.max(0.25, H.REACT + gauss() * H.REACT_SD);
    let yaw = null, vel = 0, aim = null, cand = null, candT = 0, lastT = null, foot = null, zone = null, scanT = -9, scanDir = 0;
    let brOn = false, brT = -9, dash = null, huntSeen = null, eT = -9;
    const mem = new Map(), pipe = [], asked = new Map();   // mem：衛兵編號 → 以為他現在怎樣；pipe：看到了、還沒反應過來的

    function perceive(g, t) {
      const pl = g.player;
      for (const q of g.guards) {
        if (!q.active) { if (mem.has(q.id)) mem.delete(q.id); continue; }
        const d = Math.hypot(q.x - pl.x, q.z - pl.z), alert = q.state !== 'patrol' && q.state !== 'down';
        if (sees(pl, yaw, q, H)) pipe.push({ t, id: q.id, x: q.x, z: q.z, yaw: q.yaw, state: q.state, susp: q.susp || 0, src: 'see' });
        else {
          const m = mem.get(q.id), due = t - (asked.has(q.id) ? asked.get(q.id) : -9) > 0.6;
          if (due && !pl.inBelly && d <= H.HEAR_R && q.state !== 'down' && (!m || m.src !== 'see' || t - m.t > 1)) {   // 聽到腳步：知道附近有人，位置不準
            const e = () => 1 + gauss() * H.HEAR_ERR, a = Math.atan2(q.x - pl.x, q.z - pl.z) + gauss() * H.HEAR_ERR, r = d * e();
            pipe.push({ t, id: q.id, x: pl.x + Math.sin(a) * r, z: pl.z + Math.cos(a) * r, yaw: m ? m.yaw : q.yaw + gauss(), state: q.state, susp: alert ? 0.5 : 0, src: 'hear' });
            asked.set(q.id, t);
          } else if (alert && (!m || m.state !== q.state)) {   // 畫面側邊變紅：知道燈亮了、大概在哪一側
            const side = Math.round(wrap(yawOf(q.x - pl.x, q.z - pl.z) - yaw) / (Math.PI / 2)) * Math.PI / 2 + yaw, r = 6;
            pipe.push(m ? Object.assign({}, m, { t, state: q.state, susp: 0.5, src: 'edge' })
              : { t, id: q.id, x: pl.x - Math.sin(side) * r, z: pl.z - Math.cos(side) * r, yaw: side + Math.PI, state: q.state, susp: 0.5, src: 'edge' });
          } else if (!alert && m && m.state !== 'patrol') pipe.push(Object.assign({}, m, { t, state: 'patrol', susp: 0, src: 'edge' }));   // 紅色退了
        }
      }
      while (pipe.length && pipe[0].t <= t - react) {
        const m = pipe.shift(), old = mem.get(m.id);
        m.active = true;
        // 查看：只知道他是衝著我剛才的位置來的
        if (m.state === 'checking') m.check = old && old.check ? old.check : { target: { x: pl.x, z: pl.z }, walkTo: { x: pl.x, z: pl.z } };
        mem.set(m.id, m);
      }
      for (const [id, m] of mem) if (t - m.t > H.FORGET + react) mem.delete(id);
      if (g.hunted) { if (huntSeen == null) huntSeen = t; } else huntSeen = null;
    }

    /** 沒有要走的時候看哪裡：進新區先看左右；附近有顧忌的人就盯著他。 */
    function idleLook(g, t, look) {
      if (t - scanT < 1.4) return scanDir + (t - scanT < 0.7 ? 1 : -1) * H.SCAN;
      if (look) return yawOf(look.x - g.player.x, look.z - g.player.z);   // 12/25 腦袋說正在等誰，就看著他
      const pl = g.player; let best = null, bd = 9;
      for (const m of mem.values()) if (m.state !== 'down') { const d = Math.hypot(m.x - pl.x, m.z - pl.z) - (m.state === 'patrol' ? 0 : 4); if (d < bd) { bd = d; best = m; } }
      return best ? yawOf(best.x - pl.x, best.z - pl.z) : null;
    }
    function turn(target, dt, t, urgent) {
      if (target != null) {
        if (aim == null) aim = target;
        const diff = Math.abs(wrap(target - aim));
        if (diff > H.STICK) {
          if (cand == null || Math.abs(wrap(target - cand)) > 0.5) { cand = target; candT = t; }
          if (diff < 0.8 || t - candT >= (urgent ? H.SWITCH / 2 : H.SWITCH)) { aim = target; cand = null; }
        } else cand = null;
      }
      const err = aim == null ? 0 : wrap(aim - yaw);
      const vWant = Math.sign(err) * Math.min(H.TURN_V, Math.sqrt(2 * H.TURN_A * 0.5 * Math.abs(err)), Math.abs(err) / Math.max(dt, 1e-3));
      vel += Math.max(-H.TURN_A * dt, Math.min(H.TURN_A * dt, vWant - vel));
      yaw = wrap(yaw + vel * dt);
    }

    const human = (g) => {
      const t = g.time, pl = g.player, K = g.T, dt = lastT == null ? 1 / 60 : Math.max(1e-4, Math.min(0.1, t - lastT)); lastT = t;
      if (yaw == null) { yaw = pl.yaw || 0; aim = yaw; }
      if (g.zone !== zone) { zone = g.zone; if (!pl.inBelly && H.SCAN > 0) { scanT = t; scanDir = yaw; } }
      perceive(g, t);
      const view = Object.create(g, {
        guards: { value: [...mem.values()] },
        hunted: { value: !!g.hunted && huntSeen != null && t - huntSeen >= react }
      });
      const o = brain(view) || {};
      const hunted = view.hunted, blind = g.cycle.blind;
      const out = { yaw: 0, mx: 0, mz: 0 };
      for (const k of ['run', 'calm', 'interact']) if (o[k]) out[k] = o[k];
      if (o.takedown && t - eT >= H.E_GAP) { eT = t; out.takedown = true; }
      // 想往哪走
      const go = o.mx || o.mz ? o : o.want && o.next - t < 0.9 ? o.want : null;
      if (o.dash) dash = { mx: o.mx, mz: o.mz, until: t + 0.6 };
      if (dash && (t > dash.until || !blind)) dash = null;
      const scanning = t - scanT < 1.4 && !hunted && !g.panic.active;
      const w = dash || (scanning ? null : go);
      // 會倒退的人：要去的方向在背後就不轉身，眼睛留在原來的方向，按住 S 踩
      const rear = H.BACKSTEP && w && !dash && Math.abs(wrap(yawOf(w.mx, w.mz) - yaw)) > Math.PI / 2 + 0.3;
      const sgn = rear ? -1 : 1;
      turn(w ? yawOf(w.mx * sgn, w.mz * sgn) : idleLook(g, t, o.look), dt, t, hunted);
      out.yaw = yaw;
      const fx = -Math.sin(yaw) * sgn, fz = -Math.cos(yaw) * sgn, off = w ? Math.abs(wrap(yawOf(w.mx * sgn, w.mz * sgn) - yaw)) : 9;
      // 屏息：按下去至少撐一段，放開也至少隔一段；馬上要踩步就不按
      const soon = o.next != null && o.next - t < H.BR_HOLD;
      if (!brOn) { if (o.breath && !soon && t - brT >= H.BR_GAP) { brOn = true; brT = t; } }
      else if (t - brT >= H.BR_HOLD && (!o.breath || pl.breathT >= K.BREATH_MAX - 0.15)) { brOn = false; brT = t; }
      const locked = brOn && t - brT < H.BR_HOLD;   // 才剛憋住，這一下就不踩
      if (dash && off <= H.STEP_TOL && !locked) { out.dash = true; out.mx = fx; out.mz = fz; dash = null; brOn && (brOn = false, brT = t); }
      else if (o.foot && !dash && !locked && off <= (hunted ? H.HUNT_TOL : H.STEP_TOL)) {
        foot = foot === 'L' ? 'R' : 'L'; out.foot = foot; out.footAt = t; out.mx = fx; out.mz = fz;
        if (brOn) { brOn = false; brT = t; }
      } else if ((o.mx || o.mz) && !o.foot && !o.dash && !locked && off <= H.HUNT_TOL) {
        out.mx = fx; out.mz = fz; if (brOn) { brOn = false; brT = t; }   // 被追、退開時按住往前
      }
      out.breath = brOn;
      return out;
    };
    human.know = () => [...mem.values()];
    human.react = react;
    return human;
  }
  makeHuman.sees = sees;
  return makeHuman;
}
module.exports = { makeHumanWorld };
