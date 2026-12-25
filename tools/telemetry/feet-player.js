// 左右腳程式玩家（12/23 從 zone-difficulty.mjs 抽出來，走法一字未改）：難度量測和整關流程檢查共用同一位玩家。
//   makeFeetWorld(R, makeBot, level, BO) → makePlayer(seed, P) → (g) => 這一幀的輸入
//   P＝{ sigma 踩拍誤差秒數, avoid 會避人, kill 第 5 區會從背後下手, waitP 節奏多快以後附近有人就站住, hz 有給就不聽鼓、每秒亂按幾下,
//     deaf 不靠鼓聲判斷（不管節奏快慢、不等最響一擊衝刺，看多遠一律當 5.5 公尺）,
//     timing 走進「衛兵照拍子看」（關卡 guards 的 watch）的範圍前怎麼等：'ear' 聽到最響一擊落下就走；'eye' 看到他剛轉開才走 }
// 注意：流程檢查把 makeFeetWorld 用 toString() 送進頁面，函式裡不能用模組層的東西，要用的都從參數進來。
'use strict';
function makeFeetWorld(R, makeBot, level, BO) {
  const solids = level.walls.flatMap((w) => w.walkCore || [w]);
  const blocked = (x, z) => x < 0.3 || z < 0.3 || x > level.size.w - 0.3 || z > level.size.h - 0.3 || solids.some((w) => x > w.x0 - 0.3 && x < w.x1 + 0.3 && z > w.z0 - 0.3 && z < w.z1 + 0.3);
  const hidden = (x, z) => level.shadows.some((s) => x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1);

  const clear = (ax, az, bx, bz) => { const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.25)); for (let k = 1; k <= n; k++) if (blocked(ax + (bx - ax) * k / n, az + (bz - az) * k / n)) return false; return true; };

  // 走的路線：botRoute 的最後一點換成「缺口前 1 公尺」和「缺口後 1.6 公尺」兩點，才會先對準缺口再穿過去
  const ROUTES = level.zones.map((z) => {
    const w = (z.botRoute || []).slice(), e = z.exit;
    if (!e || e.kind !== 'rect') return w;
    const gz = (e.rect.z0 + e.rect.z1) / 2, wx = e.rect.x0 + 0.5;
    return w.filter((q) => q.x < wx - 0.8).concat([{ x: wx - 1, z: gz }, { x: wx + 1.6, z: gz }]);
  });

  // 找路：每個路線點一張「走到那裡還有多遠」的格子圖（0.25 公尺一格），不管人在哪都知道往哪走，不會頂著牆或在兩點間來回
  const GS = 0.25, GW = Math.ceil(level.size.w / GS), GH = Math.ceil(level.size.h / GS), WALL = new Uint8Array(GW * GH), FIELD = new Map();
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) WALL[j * GW + i] = blocked((i + 0.5) * GS, (j + 0.5) * GS) ? 1 : 0;
  const cell = (x, z) => Math.min(GH - 1, Math.max(0, Math.floor(z / GS))) * GW + Math.min(GW - 1, Math.max(0, Math.floor(x / GS)));
  function field(x, z) {
    const key = x + ',' + z; if (FIELD.has(key)) return FIELD.get(key);
    const D = new Float32Array(GW * GH).fill(1e9), B = [[cell(x, z)]]; D[B[0][0]] = 0;
    for (let b = 0; b < B.length; b++) for (const c of B[b] || []) {   // 分桶的最短路（一桶一格）
      if (Math.floor(D[c]) !== b) continue;
      const i = c % GW, j = (c - i) / GW;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj || i + di < 0 || j + dj < 0 || i + di >= GW || j + dj >= GH) continue;
        const n = c + dj * GW + di; if (WALL[n] || (di && dj && (WALL[c + di] || WALL[c + dj * GW]))) continue;
        const d = D[c] + (di && dj ? Math.SQRT2 : 1); if (d < D[n] - 1e-4) { D[n] = d; (B[Math.floor(d)] = B[Math.floor(d)] || []).push(n); }
      }
    }
    FIELD.set(key, D); return D;
  }
  // 往目標走時現在該朝哪：沿最短路往前看，取 3 公尺內直線走得到的最遠一點
  function toward(x, z, w) {
    if (clear(x, z, w.x, w.z)) return [w.x - x, w.z - z];
    const D = field(w.x, w.z); let c = cell(x, z), best = null;
    for (let k = 0; k < 14; k++) {
      let n = c; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const q = c + dj * GW + di; if (D[q] < D[n]) n = q; }
      if (n === c) break; c = n;
      const cx = (c % GW + 0.5) * GS, cz = (Math.floor(c / GW) + 0.5) * GS;
      if (!best || clear(x, z, cx, cz)) best = [cx - x, cz - z];
    }
    return best || [w.x - x, w.z - z];
  }

  // 12/25 照拍子看的衛兵：站崗的那種才算得出他會盯到的範圍（9 公尺內、視野角內、不在影子裡）
  const WATCHERS = level.guards.filter((q) => q.watch && q.route.length === 1).map((q) => ({ id: q.id, zone: q.zone, x: q.route[0].x, z: q.route[0].z, a: Math.atan2(q.watch.x - q.route[0].x, q.watch.z - q.route[0].z), away: q.yaw }));
  const watched = (q, x, z) => !hidden(x, z) && Math.hypot(q.x - x, q.z - z) < 9 && R.angDiff(Math.atan2(x - q.x, z - q.z), q.a) < R.T.FOV + 0.1;

  const TK = BO.takedown || BO.tk || null;

  /* 平常：照關卡的 botRoute 走，每一步對準下一個踩得到的鼓點（人聽得出節奏，會預先對），加上誤差；
   *   等待時若衛兵在聽得到呼吸的距離就屏息，最響一擊的掩護窗裡路夠長就衝一次。
   * 被查看、被追、起疑安撫、補救拍：交給規則測試共用的程式玩家（bot.js makeBot），它想踏步時一樣要經過腳鍵和誤差。
   * 不用 makeBot 走平常那一段，因為它在衛兵背後 2.5 公尺內就不敢踩拍、只會站著憋氣到被聽見，人不會這樣玩。 */
  function makePlayer(seed, P) {
    const bot = makeBot(Object.assign({ cover: true }, BO));
    const rng = R.mulberry32(seed * 131 + 17);
    const gauss = () => Math.sqrt(-2 * Math.log(Math.max(1e-12, rng()))) * Math.cos(2 * Math.PI * rng());
    let foot = 'R', press = null, src = '', lastPress = -9, lat = null, bd = 1, wi = 0, zone = -1, dashT = -9, hitT = -9, wary = false, src2 = '', turned = -9, wasAway = null, waitFrom = null;
    const aimRoute = (g, t) => {
      if (P.hz) return Math.max(t, lastPress + (1 / P.hz) * (1 + 0.12 * gauss()));   // 12/25 亂按：不聽鼓，每秒踩 hz 下（快慢差約一成二）
      if (g.cycle.blind) return Math.max(t, lastPress + 0.3);
      let a = null; const from = Math.max(t, lastPress + 0.4);
      for (let u = from; u < from + 1.5; u += 0.02) {
        const ok = R.stepMasked(u, g);
        if (ok && a == null) a = u;
        if (a != null && (!ok || u - a > 0.4)) return Math.max(t, (a + u) / 2 + gauss() * P.sigma);
      }
      return a == null ? null : Math.max(t, a + gauss() * P.sigma);
    };
    return (g) => {
      const t = g.time, pl = g.player, K = g.T;
      if (pl.inBelly) {   // 腹中：前後走到同伴開門，再走到暗門
        if (g.belly && !g.belly.open && !g.belly.ready) { if (pl.x > 9.6) bd = -1; if (pl.x < 7) bd = 1; lat = { mx: bd, mz: 0 }; }
        else { const d = 11 - pl.x; lat = Math.abs(d) > 0.3 ? { mx: Math.sign(d), mz: 0 } : null; }
        if (!lat) return {};
        if (press == null) press = aimRoute(g, t);
        return fire(g, t, { mx: lat.mx, mz: 0 });
      }
      const act = g.guards.filter((q) => q.active && q.state !== 'down');
      if (g.zone !== zone) { zone = g.zone; const w = ROUTES[zone]; wi = 0; if (pl.x > level.zones[zone].start.x + 2) wi = w.length - 1; }   // 被趕回上一區時已在出口旁，直接再走出口
      const b = bot(g);   // 每幀都問，讓它自己的狀態跟得上
      if (g.hunted || g.panic.active || g.reflex || act.some((q) => q.state !== 'patrol')) {
        if (src !== 'bot') { src = 'bot'; press = null; }
        if (b.mx || b.mz) { lat = { mx: b.mx, mz: b.mz }; if (press == null && t - lastPress >= 0.28) press = g.cycle.blind || g.hunted ? t : t + K.STEP_WIN + Math.abs(gauss()) * P.sigma; }
        return fire(g, t, b);
      }
      if (src !== 'route') { src = 'route'; press = null; }
      const W = ROUTES[zone], gate = zone === level.zones.length - 1;
      const near = Math.min(1e9, ...act.map((q) => Math.hypot(q.x - pl.x, q.z - pl.z)));
      const breath = () => (pl.breathT < K.BREATH_MAX - 0.4 && t - lastPress > 0.6 && act.some((q) => Math.hypot(q.x - pl.x, q.z - pl.z) <= R.radiusAt(Math.min(1, g.cycle.p + 0.05), false, K) * K.BREATH_HEAR + 0.8));
      // 一步約 0.9 公尺，踩不到正中間：離路線點 1.1 公尺內就算到了（門閂那點要到 0.8 公尺內）
      while (wi < W.length - 1 && Math.hypot(W[wi].x - pl.x, W[wi].z - pl.z) < 1.1) wi++;
      if (gate && wi === W.length - 1 && Math.hypot(W[wi].x - pl.x, W[wi].z - pl.z) < 0.8) wi = W.length;
      if (P.human && wi >= W.length && Math.hypot(W[wi - 1].x - pl.x, W[wi - 1].z - pl.z) > 1.3) wi = W.length - 1;   // 12/25 被趕離門閂要走回去；只給像真人的版本，舊玩家的數字才不會變
      if (wi >= W.length) {   // 門閂旁：每個最響一擊推一下，其他時候等
        if (g.cycle.blind && t - hitT > 1.2) { hitT = t; return { takedown: true }; }
        press = null; return { breath: breath() };
      }
      let [dx, dz] = toward(pl.x, pl.z, W[wi]);
      let m = Math.hypot(dx, dz) || 1; dx /= m; dz /= m;
      // 第 5 區教「致命一擊」：會玩的人在站崗衛兵背後 4.2 公尺等最響一擊，一響就衝過去下手（不避人的那種直接走過去）
      const tg = P.kill && TK && TK.zone === zone ? act.find((q) => q.id === TK.id) : null;
      if (tg && tg.x > pl.x - 1) {
        const d = Math.hypot(tg.x - pl.x, tg.z - pl.z), ux = (tg.x - pl.x) / d, uz = (tg.z - pl.z) / d;
        if (g.cycle.blind && d < 5) {
          if (d <= K.TAKEDOWN_R) { press = null; return { takedown: true }; }
          if (d >= 3.8 && t - dashT > 3 && clear(pl.x, pl.z, tg.x - ux, tg.z - uz)) { dashT = t; lastPress = t; press = null; return { mx: ux, mz: uz, dash: true }; }
          lat = { mx: ux, mz: uz }; if (press == null || src2 !== 'kill') { src2 = 'kill'; press = Math.max(t, lastPress + 0.3); }
          return fire(g, t, {});
        }
        src2 = '';
        if (d < 4.7) { press = null; return { breath: breath() }; }
      }
      if (P.avoid) {
        // 看火把燈號：有人起疑過半就停下憋氣，等他降回兩成五再走（掩護窗裡照走）
        const su = Math.max(0, ...act.map((q) => q.susp)); if (su > 0.5) wary = true; else if (su < 0.25) wary = false;
        if (wary && (P.deaf || !g.cycle.blind)) { press = null; return { breath: pl.breathT < K.BREATH_MAX - 0.4 }; }
        const see = P.deaf ? 5.5 : Math.max(2.6, R.radiusAt(Math.min(1, g.cycle.p + 0.05), false, K) + 0.6);   // 衛兵現在看得到多遠（畫面上的圈），再留 0.6 公尺
        const bad = (x, z) => act.some((q) => {
          const d = Math.hypot(q.x - x, q.z - z); if (d < 1.1) return true; if (d > see || hidden(x, z)) return false;
          const f = R.forward(q.yaw); return R.angDiff(Math.atan2(x - q.x, z - q.z), Math.atan2(f.x, f.z)) < K.FOV + 0.15;
        });
        if (bad(pl.x, pl.z)) {   // 已經太近：往最空的方向退
          let best = null, bs = -1e9;
          for (let k = 0; k < 12; k++) {
            const a = k * Math.PI / 6, x = pl.x + Math.sin(a) * 1.2, z = pl.z + Math.cos(a) * 1.2;
            if (!clear(pl.x, pl.z, x, z)) continue;
            const v = Math.min(...act.map((q) => Math.hypot(q.x - x, q.z - z))) + (hidden(x, z) ? 0.8 : 0) - (bad(x, z) ? 1 : 0);
            if (v > bs) { bs = v; best = [Math.sin(a), Math.cos(a)]; }
          }
          if (best) { dx = best[0]; dz = best[1]; m = 1.2; }
        } else if (near < see + 2 && [0.7, 1.4].some((k) => bad(pl.x + dx * k, pl.z + dz * k))) { press = null; return { breath: breath() }; }   // 前面會被看到：等他走開
      }
      const wq = P.timing ? WATCHERS.find((q) => q.zone === zone) : null;
      if (wq) {   // 要走進他會盯到的範圍之前，先等時機；已經在裡面就一口氣走完
        const m0 = act.find((q) => q.id === wq.id), away = m0 ? R.angDiff(m0.yaw, wq.away) < 0.3 : null;
        if (away != null) { if (away && wasAway === false) turned = t; wasAway = away; }
        const go = P.timing === 'ear' ? g.cycle.blind || g.cycle.p < 0.15 + 0.04 * Math.sin(seed + g.cycle.index * 2.4) : t - turned < 1.2;
        if (!watched(wq, pl.x, pl.z) && [0.5, 1].some((k) => watched(wq, pl.x + dx * k, pl.z + dz * k)) && !go) {
          if (waitFrom == null) waitFrom = t;
          if (t - waitFrom < 40) { press = null; return { breath: breath(), look: { x: wq.x, z: wq.z } }; }   // 等超過 40 秒就不等了
        } else waitFrom = null;
      }
      if (P.avoid && !P.deaf && !g.cycle.blind && g.cycle.p > P.waitP && near < 5) { press = null; return { breath: breath() }; }   // 節奏快到衛兵耳朵最尖、附近又有人：站住憋氣，等最響一擊
      if (!P.deaf && g.cycle.blind && m > 3.2 && t - dashT > 3 && clear(pl.x, pl.z, pl.x + dx * 3, pl.z + dz * 3) &&
        act.every((q) => [1, 2, 3].every((k) => Math.hypot(q.x - pl.x - dx * k, q.z - pl.z - dz * k) > (P.avoid ? 2 : 0)))) { dashT = t; lastPress = t; press = null; return { mx: dx, mz: dz, dash: true }; }
      lat = { mx: dx, mz: dz };
      if (press == null) press = aimRoute(g, t);
      return fire(g, t, { mx: 0, mz: 0, breath: press != null && press - t > 0.15 && breath() });
    };
    function fire(g, t, inp) {
      if (press != null && lat && t >= press) {   // 決定要踏了就踏下去；當下若正在屏息就放開
        foot = foot === 'L' ? 'R' : 'L'; inp.mx = lat.mx; inp.mz = lat.mz; inp.breath = false;
        if (!inp.dash) { inp.foot = foot; inp.footAt = t; }
        lastPress = t; press = null;
      }
      if (press != null && lat) { inp.want = lat; inp.next = press; }   // 12/25 只給 human-player.js 看：下一步想往哪走、打算什麼時候踩（人要先轉頭才踩得過去）；規則和頁面都不讀
      return inp;
    }
  }
  return makePlayer;
}

// 正式整關的規則開關：index.html 開新局沒帶網址參數時的樣子。
// 難度量測、規則測試（prototypes/troy-prologue/night-1223.test.js）都用這一份；
// 整關流程檢查（tools/flow-full.mjs）會拿真頁面跑起來的值逐項對，頁面改了預設、這裡沒跟著改就會失敗。
const PAGE_T = { COVER_MODE: true, GATE_MODE: 'hits', TERRAIN_MODE: 'open', STEP_MODE: 'manual', MANUAL_TRIGGER: 'light', HUNT_MODE: 'mgs', HOP_MODE: true, HOP_HUNT_ONLY: true,
  HUNT_NO_RUN: true, MANUAL_MASH: true, HUNT_HOLD_WALK: true, CONTACT_MODE: 'mix', FEET_MODE: true, HORSE_MODE: true,
  GUARD_NAV: true, HUNT_NAV: true, HUNT_NAV_MUL: 0.75 };   // 12/24 衛兵繞路：巡邏、查看、走回，加上追殺與搜索（?nav=patrol 退回報告定版）
module.exports = { makeFeetWorld, PAGE_T };
