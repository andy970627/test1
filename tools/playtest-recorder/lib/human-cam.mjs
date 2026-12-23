/* --human-cam：在頁面裡執行，只換畫出來的視角、模仿真人轉頭。12/23 從 profiles/troy-prologue.mjs 抽出，內容未改。 */
export function humanCam(arg) {
  // 傳數字＝亂數種子（舊用法）；傳 { seed, los: true }＝只看得到的衛兵才轉頭看，牆後的不看（12/23 整關示範影片）
  const seed = typeof arg === 'object' ? arg.seed : arg, LOS = typeof arg === 'object' && !!arg.los;
  const wallBetween = (g, a, b) => { const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.2); for (let k = 1; k < n; k++) { const x = a.x + (b.x - a.x) * k / n, z = a.z + (b.z - a.z) * k / n; if (g.level.walls.some((w) => !w.low && x > w.x0 && x < w.x1 && z > w.z0 && z < w.z1)) return true; } return false; };
  let r = (Math.abs(seed | 0) * 7919 + 17) % 233280 || 1;
  const rnd = () => { r = (r * 9301 + 49297) % 233280; return r / 233280; };
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const lookYaw = (pl, x, z) => Math.atan2(-(x - pl.x), -(z - pl.z));   // 前方 (−sin yaw, −cos yaw)
  /* 示範影片的平穩轉頭（12/24）：踩一步走一下，每步之間會停約 0.2 秒，不能當成站住，不然每步都轉去看衛兵又轉回來。
     看最近 0.9 秒走了多遠來分「在走」和「站定」；看衛兵一次至少看 1.5 秒，走路時只偶爾瞄一眼。 */
  const calm = (g, pl, V, now, t, ty, tp) => {
    const P = H.hist || (H.hist = []); P.push([now, pl.x, pl.z]); while (P.length > 1 && now - P[0][0] > 0.9) P.shift();
    const go = Math.hypot(pl.x - P[0][1], pl.z - P[0][2]);
    if (H.still && go > 0.7) H.still = false; else if (!H.still && go < 0.25 && now - P[0][0] > 0.8) H.still = true;
    const see = (o) => o && o.active && !pl.inBelly && Math.hypot(o.x - pl.x, o.z - pl.z) < 14 && !wallBetween(g, pl, o);
    if (!(H.tg && H.tg.active) || (!see(H.tg) && now > H.tgUntil)) H.tg = null;
    if (!H.tg || now > H.tgUntil) {
      let b = null, bd = 14; for (const o of g.guards || []) if (see(o)) { const d = Math.hypot(o.x - pl.x, o.z - pl.z) + (o === H.tg ? -2 : 0); if (d < bd) { bd = d; b = o; } }
      if (b) { H.tg = b; H.tgUntil = now + 1.5; }
    }
    const q = H.tg;
    if (H.still) {
      const lt = g.level.gate && g.level.gate.latch;
      if ((pl.inBelly && pl.x > 9.5) || (lt && Math.hypot(lt.x - pl.x, lt.z - pl.z) < 2.2)) return pl.inBelly ? [ty, tp] : [lookYaw(pl, lt.x, lt.z), -0.12];
      return q ? [lookYaw(pl, q.x, q.z), V.pitch + 0.03] : [V.yaw + 0.1 * Math.sin(t * 0.4 + H.ph[1]), V.pitch];
    }
    if (q && now > (H.gl || 0) + 5 && Math.abs(wrap(lookYaw(pl, q.x, q.z) - V.yaw)) < 1) H.gl = now;   // 走路時瞄一眼衛兵，1.2 秒，隔 5 秒以上
    return [q && H.gl && now - H.gl < 1.2 ? lookYaw(pl, q.x, q.z) : V.yaw, V.pitch];
  };
  const H = window.__humanCam = { yaw: null, pitch: 0, vy: 0, vp: 0, last: 0, px: 0, pz: 0, gUntil: 0, gOff: 0, gGuard: false, next: 2 + rnd() * 3, ph: [0, 1, 2, 3].map(() => rnd() * 6.283) };
  // three r128 的 render 是渲染器物件自己的方法（攔原型攔不到），改用場景的 onBeforeRender：
  // 它在鏡頭矩陣更新之後、真正畫之前呼叫，所以改完角度要自己 updateMatrixWorld。下一幀遊戲會重設鏡頭角度，不必換回。
  const scene = window.TroyDebug.scene;
  const prev = scene.onBeforeRender;
  scene.onBeforeRender = function (ren, sc, cam) {
    if (prev) prev.apply(this, arguments);
    const D = window.TroyDebug, g = D && D.game, V = D && D.V;
    if (!g || !V || !cam || !cam.isPerspectiveCamera || g.phase !== 'play' || !g.player) { H.yaw = null; return; }
    H.frames = (H.frames || 0) + 1;
    const now = performance.now() / 1000, pl = g.player;
    if (H.yaw == null || Math.hypot(pl.x - H.px, pl.z - H.pz) > 2) { H.yaw = V.yaw; H.pitch = V.pitch; H.vy = H.vp = 0; H.last = now; H.px = pl.x; H.pz = pl.z; H.t0 = now; H.hist = []; H.tg = null; H.still = false; }
    const dt = Math.min(0.1, Math.max(0.001, now - H.last)); H.last = now;
    const moving = Math.hypot(pl.x - H.px, pl.z - H.pz) / dt > 0.3; H.px = pl.x; H.pz = pl.z;
    let q = null, qd = 14;
    for (const o of g.guards || []) if (o.active) { const d = Math.hypot(o.x - pl.x, o.z - pl.z); if (d < qd && !(LOS && (pl.inBelly || wallBetween(g, pl, o)))) { qd = d; q = o; } }
    const t = now - H.t0;
    let ty = V.yaw, tp = V.pitch;
    if (moving) {
      if (now > H.next && now > H.gUntil) {   // 走路時偶爾瞄一眼：附近有衛兵就瞄衛兵，不然往左右看一下
        H.gGuard = !!q && qd < 10 && Math.abs(wrap(lookYaw(pl, q.x, q.z) - V.yaw)) < 1.7;
        H.gOff = (rnd() < 0.5 ? -1 : 1) * (0.3 + rnd() * 0.3);
        H.gUntil = now + 0.5 + rnd() * 0.5; H.next = H.gUntil + 3 + rnd() * 3;
      }
      if (now < H.gUntil) ty = H.gGuard && q ? lookYaw(pl, q.x, q.z) : V.yaw + H.gOff;
      if (g.hunted && q && now < H.gUntil) ty = lookYaw(pl, q.x, q.z);
    } else if (q) { ty = lookYaw(pl, q.x, q.z) + 0.08 * Math.sin(t * 0.5 + H.ph[0]); tp = V.pitch + 0.05; }
    else ty = V.yaw + 0.3 * Math.sin(t * 0.9 + H.ph[1]);
    if (LOS && !moving) {   // 示範影片：站定時看該看的東西，不要盯著牆
      const lt = g.level.gate && g.level.gate.latch, p = g.cycle ? g.cycle.p : 0;
      if (pl.inBelly && pl.x > 9.5) { ty = lookYaw(pl, 6, 15) + 0.06 * Math.sin(t * 0.5); tp = -0.12; }        // 腹中等暗門：回頭看同伴
      else if (lt && Math.hypot(lt.x - pl.x, lt.z - pl.z) < 2.2 && (!q || p > 0.75 || p < 0.2 || g.cycle.blind)) { ty = lookYaw(pl, lt.x, lt.z); tp = -0.15; }   // 門閂旁：最響一擊前後看門閂，其他時候看衛兵
    }
    if (LOS) [ty, tp] = calm(g, pl, V, now, t, ty, tp);
    // 彈簧（臨界阻尼）追目標，限制轉速；再疊手持晃動
    const k = LOS ? 16 : 60, c = 2 * Math.sqrt(k), VM = LOS ? 2.4 : 4.5;
    H.vy += (k * wrap(ty - H.yaw) - c * H.vy) * dt; H.vy = Math.max(-VM, Math.min(VM, H.vy)); H.yaw = wrap(H.yaw + H.vy * dt);
    H.vp += (k * (tp - H.pitch) - c * H.vp) * dt; H.pitch += H.vp * dt;
    const jy = 0.012 * Math.sin(t * 0.7 + H.ph[2]) + 0.006 * Math.sin(t * 1.9 + H.ph[3]);
    const jp = 0.02 * Math.sin(t * 0.43 + H.ph[3]) + 0.006 * Math.sin(t * 1.3 + H.ph[0]);
    cam.rotation.x = cam.rotation.x - V.pitch + H.pitch + jp;   // 保留遊戲自己的跑步前傾
    cam.rotation.y = H.yaw + jy;
    cam.updateMatrixWorld();
    // 統計（錄影報告用）：一幀轉超過 0.3 弧度（約 17 度）的硬轉次數，原本視角對人類視角
    const S = H.stat || (H.stat = { n: 0, rawJumps: 0, camJumps: 0, lastV: V.yaw, lastC: cam.rotation.y });
    S.n++; if (Math.abs(wrap(V.yaw - S.lastV)) > 0.3) S.rawJumps++; if (Math.abs(wrap(cam.rotation.y - S.lastC)) > 0.3) S.camJumps++;
    S.lastV = V.yaw; S.lastC = cam.rotation.y;
  };
}
