// 新功能檔：必經路上有人（「暫選」試玩版，12/25，預設關）。約定：docs/process/architecture.md 第 6 節。
//   ?beat=road＝較寬容的踩拍（?beat=soft）＋這份的衛兵路線；?road=1＝只換衛兵路線，給對照用。沒帶＝什麼都不做。只用在整關（?map=final）。
//   為什麼：慢慢亂按約 56% 的步子碰巧踩在拍上，踩拍判定分不出來；原本第 2、4 區出口前幾乎沒有衛兵，踩歪了也沒人聽到。
//   做法：各讓一名原有的衛兵在出口前來回走一條長路線。走遠時照鼓聲過得去，走近時亂踩會被聽到。
//   兩塊影子跟著讓開，免得躲在影子裡被巡邏的人撞到。數字與比較：docs/design/2026-12-25-暫選-踩拍加擋路衛兵.md
(function (root) {
  'use strict';
  const ROUTES = {
    g2: [{ x: 7.5, z: 8.9 }, { x: 15.8, z: 8.9 }],                       // 第 2 區：木馬北邊到出口南邊，東西向
    g4b: [{ x: 48, z: 8 }, { x: 48, z: 6 }, { x: 48, z: 17 }]            // 第 4 區：原本在街尾站著不動，改成沿出口前的走道南北走
  };
  const SHADOWS = {
    '木馬前腳的影子': { x1: 6.6 },            // 原本到 x 8
    '車後': { x0: 43.9, x1: 46.4 }            // 原本 x 46.5～49；移到翻倒的車正南邊
  };
  /** 回傳換好路線與影子的新關卡；原本的資料不動。 */
  function apply(level) {
    return Object.assign({}, level, {
      guards: level.guards.map((q) => {
        if (!ROUTES[q.id]) return q;
        const o = Object.assign({}, q, { route: ROUTES[q.id].map((p) => Object.assign({}, p)) });
        delete o.yaw;   // 站崗的朝向；開始走動後由路線決定
        return o;
      }),
      shadows: level.shadows.map((s) => (SHADOWS[s.name] ? Object.assign({}, s, SHADOWS[s.name]) : s))
    });
  }
  /** 網址參數有沒有要開。 */
  const wants = (q) => q.get('beat') === 'road' || q.get('road') === '1';
  const API = { ROUTES, SHADOWS, apply, wants };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.TroyRoadGuard = API;
})(typeof window !== 'undefined' ? window : this);
