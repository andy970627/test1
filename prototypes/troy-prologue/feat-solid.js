// 新功能檔：棚柱、火盆、木馬的腿和輪子會擋路（試玩版，使用者 12/23：有風險的先試作）。約定：docs/process/architecture.md 第 6 節。
//   網址帶 ?solid=1 才開；沒帶＝什麼都不做，地圖和以前完全一樣。只用在整關（?map=final）。
//   位置不另外抄一份：照 index.html 畫這些東西的同一套規則，從影子、火盆、木馬的座標算出來，畫面和碰撞不會對不上。
//   每一塊都標 post: true（只給碰撞，不再畫一次）和 slim: true（細的東西：擋身體、不擋視線，也不能蹲在後面躲）。
//   木馬兩側的底樑、暗門的繩子照舊穿得過：從馬腹下走出來一定會經過。
(function (root) {
  'use strict';
  const POST = 0.06, FIRE = 0.3, LEG = 0.28;               // 半邊寬（公尺）：柱子畫 0.1 見方；火盆算三隻腳的範圍；馬腿底部半徑 0.28
  const AWNING = ['屋簷', '廊下', '角', '後', '旁'];         // 名字有這些字的影子，畫面會搭布篷、四角立柱
  const ROUTES = {                                         // 會走進新擋路物的巡邏路線，開著時換這一條
    g3a: [{ x: 23.6, z: 11.4 }, { x: 32, z: 11.4 }, { x: 32, z: 15.5 }, { x: 23.6, z: 15.5 }]   // 原本 z 12，會穿過廣場兩個火盆；南邊是雕像台座，所以往北讓；離神殿柱廊的影子 0.9 公尺
  };
  const sq = (name, x, z, hx, hz) => ({ x0: x - hx, z0: z - hz, x1: x + hx, z1: z + hz, name, post: true, slim: true });

  /** 從關卡資料算出這些東西的碰撞塊。 */
  function props(level) {
    const out = [];
    for (const s of level.shadows || []) {
      const n = String(s.name || '');
      if (/腹中|拱道|拱廊/.test(n) || !AWNING.some((k) => n.includes(k))) continue;
      for (const x of [s.x0, s.x1]) for (const z of [s.z0, s.z1]) out.push(sq('棚柱', x, z, POST, POST));
    }
    for (const zone of level.zones || []) for (const f of zone.fires || []) if (!f.torch && !f.small) out.push(sq('火盆', f.x, f.z, FIRE, FIRE));
    const dark = (level.zones || []).find((z) => z.dark && z.exit && z.exit.rect);   // 後街出口外那個指路的火盆（index.html 的 a3Details 另外畫的）
    if (dark) out.push(sq('火盆', dark.exit.rect.x1 + 0.6, dark.exit.rect.z0 - 0.8, FIRE, FIRE));
    const h = level.horse, bz = (level.zones || []).find((o) => o.belly);
    if (h && bz) {
      for (const x of [bz.belly.x0 + 0.1, bz.belly.x1 - 0.1]) for (const z of [h.z0 + 0.5, h.z1 - 0.5]) out.push(sq('馬腿', x, z, LEG, LEG));
      for (const x of [h.x0 + 0.6, h.x1 - 0.6]) for (const z of [h.z0 + 0.2, h.z1 - 0.2]) out.push(sq('馬輪', x, z, 0.6, 0.15));
    }
    return out;
  }
  /** 回傳加上碰撞、換好巡邏路線的新關卡；原本的資料不動。 */
  function apply(level) {
    return Object.assign({}, level, {
      walls: level.walls.concat(props(level)),
      guards: level.guards.map((q) => (ROUTES[q.id] ? Object.assign({}, q, { route: ROUTES[q.id].map((p) => Object.assign({}, p)) }) : q))
    });
  }
  const API = { props, apply };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.TroySolid = API;
})(typeof window !== 'undefined' ? window : this);
