// 新功能檔：衛兵照拍子看（「暫選」試玩版，12/25，預設關）。約定：docs/process/architecture.md 第 6 節。
//   ?watch=1 開；可以和 ?beat=soft、?beat=road 一起開。只用在整關（?map=final）。規則在 risset.js 的 WATCH_MODE，這裡只說誰要盯哪裡。
//   第 2 區 g2 改成站在木馬北邊、背對出口；第 4 區 g4b 照舊站在街尾、背對來路。鼓密起來他們就轉過來盯著路口，最響的一擊落下才轉回去。
//   和 ?beat=road 一起開時，兩人照那份的路線走，鼓密了就停下來盯。量測：docs/design/2026-12-25-暫選-衛兵照拍子看.md
(function (root) {
  'use strict';
  const WATCH = { g2: { x: 15.5, z: 10.5 }, g4b: { x: 43.5, z: 16 } };              // 盯著哪一點
  const POST = { g2: { x: 10, z: 9, yaw: Math.PI / 2 } };                            // 站哪裡、平常朝哪（面朝西）
  /** 回傳加上「盯哪裡」的新關卡；原本的資料不動。road＝衛兵已經換成出口前的巡邏線，就不改站的位置。 */
  function apply(level, road) {
    return Object.assign({}, level, {
      guards: level.guards.map((q) => {
        if (!WATCH[q.id]) return q;
        const o = Object.assign({}, q, { watch: Object.assign({}, WATCH[q.id]) }), P = POST[q.id];
        if (P && !road) { o.route = [{ x: P.x, z: P.z }]; o.yaw = P.yaw; }
        return o;
      })
    });
  }
  const wants = (q) => q.get('watch') === '1';
  const API = { WATCH, POST, apply, wants };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.TroyWatchBeat = API;
})(typeof window !== 'undefined' ? window : this);
