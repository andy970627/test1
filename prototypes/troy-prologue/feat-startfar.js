// 新功能檔：第 2、6 區起點旁的衛兵提早折返（試玩版，12/25）。約定：docs/process/architecture.md 第 6 節。
//   網址帶 ?startfar=1 才開；沒帶＝什麼都不做，巡邏和以前完全一樣。只用在整關（?map=final）。
//   為什麼：站在起點不動（第一次玩的人常停下來看字）會被聽見呼吸，第 2 區 60 局有 39 局被抓、第 6 區 10 局。
//   只縮短原本的巡邏線，不換位置：往別處移會穿過「木馬前腳的影子」，等於少一個躲的地方。
(function (root) {
  'use strict';
  const ROUTES = {
    g2: [{ x: 8, z: 11 }, { x: 1, z: 11 }, { x: 9, z: 11 }],   // 第 2 區：東端 x 13 → 9，早 4 公尺回頭
    g5b: [{ x: 63.5, z: 18.5 }, { x: 63.5, z: 24 }]            // 第 5 區巷尾，就在第 6 區起點的牆外：南端 z 26.5 → 24
  };
  /** 回傳換好巡邏路線的新關卡；原本的資料不動。 */
  function apply(level) {
    return Object.assign({}, level, {
      guards: level.guards.map((q) => (ROUTES[q.id] ? Object.assign({}, q, { route: ROUTES[q.id].map((p) => Object.assign({}, p)) }) : q))
    });
  }
  const API = { ROUTES, apply };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.TroyStartFar = API;
})(typeof window !== 'undefined' ? window : this);
