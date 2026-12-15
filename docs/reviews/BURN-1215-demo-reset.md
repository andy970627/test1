# BURN-1215 demo-reset：短展示換下一位觀眾時，跨局狀態沒清

審查方式：只讀（A 級），基底 api/troy-1208 ea5fb1e。未改任何檔案，未開瀏覽器。

## 前提：短展示怎麼換人

`?map=demo`（DEMO_ON）下，結局或失敗後按空白鍵 → `backToIntro()`（6164）→ `demoCard()` → `demoStart()`（3359）→ `startFromTop()`。**整頁不重新載入**，所以頁面層級的 `const`／`let` 全部保留。backToIntro 只重設：paused、overShown、audio、game、keys、提示佇列、各畫面、`resetActionFx`、`cinReset`；newGame（3192）另外重設 HW 的一部分欄位與 DEMO.ringT。下面是沒被清的。

## 沒清的跨局狀態與影響

| 狀態 | 位置 | 誰會看到 | 影響 |
|---|---|---|---|
| `TRIM.seen`（提示出現次數） | 3627，只在 `trimHint` 累加，全檔沒有任何重設 | 第二位以後的觀眾 | 提示的「第一次版本」只給第一位。第二位起：`dash` 沒有後續句「Shift 最響一擊時點一下衝」；`HINT_MSG` 旁白「鼓聲蓋住了腳步，蓋不住身影。」「他憋不住，喘出了聲。」不再出現；`hunted` 已看過就改成只剩按鍵的短句。**這正是你寫的「第一次引導不再出現」**。 |
| `HW.pantTold` | 5696，設為 true 後無處重設（newGame 重設 HW 其他欄位，沒有這欄） | 第二位以後 | 「還在喘，屏不住氣。」旁白只出一次。 |
| `CAL.done`、`CAL.offsetMs`、`CAL.spreadMs` | 3354；demoStart 看 `CAL.done` | 第二位以後 | **不再做開場校準**，直接開局，沿用第一位的耳機延遲偏差（同一台機器、同一副耳機通常問題不大；換耳機或換音響就不準）。程式註解寫明是設計（「一頁只問一次」），但展示換人時是否要重做，作者判斷。 |
| `INTRO.seen` | 3240 | 不影響短展示 | `STORY_ON` 在 demo 為 false（972），不走序，不受影響。 |
| `A3.msgShown`、`KT`、`LABS` | — | 不影響 | 只在 `?map=final` 或試驗場。 |
| `music`、`PREFS`、選項（$('oAid')、難度等） | — | 若第一位動了 | 展示模式把 #opts 隱藏（167 行 `body.demoMode #opts`），觀眾動不到，不影響。 |

已確認會清的（不用管）：`STORY.outroDone`、`overShown`、`winT`、`DEMO.ringT／lastGT`、VIS、HW 多數欄位、提示佇列、CIN、錄影、`HS.hunted`（每幀重算）。

## 影響評估（12/24 展示）

- 第二位觀眾拿到的是「縮水版」提示：沒有第一次的補充句與旁白。展示場景若觀眾輪流玩，第一位最完整、之後逐位變少，體驗不一致。
- 校準沿用上一位，對同一台機器影響小；若展示用耳機輪流戴，可能偏差。

## 建議（交畫面角色，index.html 屬 C）

1. 在 `backToIntro` 的 `if (DEMO_ON)` 分支前（6182 附近）加一個 `demoResetSession()`：`TRIM.seen = {}`、`HW.pantTold = false`、`HINT_KEY.clear()`（非必要）。比 newGame 裡清更安全，因為一般模式（非展示）「第一次才講」是設計，不能每局重講。
2. 校準：作者決定是否在換人時 `CAL.done = false; CAL.offsetMs = null`（重做 8 拍約 10 秒，展示會多一段，同時改變 `inputOffsetMs`）；或保留，只在展示手冊寫「換耳機要重新整理頁面」。
3. 驗證：無頭測試，連跑兩局，確認第二局 `TroyDebug.hintState`（或 TRIM 換成可讀出的欄位）與第一局一致；TroyDebug 目前沒有曝露 TRIM，要順手加（屬 C 的 index.html 修改）。

## 要作者判斷

- 展示是否真的輪流給多位觀眾、是否要在換人時重做校準。
