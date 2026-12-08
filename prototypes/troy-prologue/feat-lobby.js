// 新功能檔：城牆火把大廳（開場選單）（畫面角色）。約定：docs/process/architecture.md 第 6 節「新功能檔怎麼接主檔」。
// 現在是空殼：主檔已經載入並接好鉤子，接手的串只改這個檔，不必動 index.html。
//   關掉對照：網址加 ?lobby=0；只開這個：?feat=lobby。
//   常數寫在這個檔裡；玩法數值（會影響難度的）不放這裡，照可調數值清單由規則角色管。
(function () {
  'use strict';
  const TF = window.TroyFeatures = window.TroyFeatures || {};
  TF.lobby = {
    init(host) {
      // host 能用的東西見約定第 6.3 節；回傳的鉤子都可以省略
      return {
        // start(game) {},                 開新局、重來
        // frame({ dt, nowMs, playing }) {}, 每幀，算圖前（開場選單也叫）
        // event(e) {},                    規則事件，唯讀
        // menu() {},                      回到開場
      };
    },
  };
})();
