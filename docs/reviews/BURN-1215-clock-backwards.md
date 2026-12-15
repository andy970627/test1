# BURN-1215 clock-backwards：音訊時間倒退時循環時鐘凍結

審查方式：只讀（A 級），基底 api/troy-1208 ea5fb1e。未改任何檔案，未開瀏覽器。

## 結論：不成立（畫面層不會重建 AudioContext，時間不會倒退）

fable-full-review 4/4 的前提是「畫面層在重來或換場時重建 AudioContext（currentTime 歸 0）卻沿用同一個 game」。逐點查 index.html 後，這個前提不成立。

## AudioContext 建立點（全檔共 3 處，都是 `if (!actx)` 才建）

| 位置 | 情境 |
|---|---|
| index.html 2596 `makeAudio` | 每局開始（startFromTop）、retryZone 在 actx 不存在時 |
| index.html 2950 | 開始前載入自備音檔，先建環境解碼 |
| index.html 3427 `calibBegin` | 校準 |

全檔沒有 `actx = null`、沒有 `actx.close()`、沒有第二個 `new AudioContext`（只有一個 `let actx` 宣告在 2587）。actx 整頁壽命只建一次，之後一律沿用。backToIntro 的註解（約 6164）也明寫「音訊環境 actx 沿用」。

## 重來流程

- **再玩一次／從頭來（startFromTop，3229）**：`makeAudio` → `t0 = actx.currentTime + .1`，再 `newGame()` 走 `Rules.createLevel({ t0 })` 建全新 game。聲音層和 game 都是新的，clockT 從 null 起算；沒有「舊 game 配新時鐘」。
- **本區重來（retryZone，3567）**：沿用同一個 game 和同一個 actx，呼叫 `game.retry()`。actx.currentTime 只會往前，不會歸 0。
- **回開場（backToIntro，6164）**：`audio = null; game = null`，下一局由 startFromTop 重建。
- **暫停（pause，6139）**：`actx.suspend()` 讓 currentTime 停住，resume 後從原值往前。停住不等於倒退。

## 剩下的風險（都不是 bug 證據）

1. 瀏覽器自己把 AudioContext 搬到新的（例如 iOS Safari 系統中斷後 state 變 `interrupted`、`closed`）：currentTime 仍不會回到更小的值，`closed` 後頁面沒有重建邏輯，是另一類問題（聲音死掉），與時鐘凍結無關。本審查沒有實機驗證 iOS。
2. risset.js `advanceClock`（1583 起）遇到 `el <= 0` 直接 return 的防禦缺口仍在，但目前沒有任何程式路徑能餵進比 clockT 小的 t。屬於「防禦式加固」而非「修 bug」。

## 建議

- 不升 B。若作者想加固，才把「`t < clockT` 時走 snapClock」當 B 小項，要先寫失敗測試（餵倒退的 t）。優先度低，12/24 前不建議動。
- 要升也只動 risset.js（B 可改路徑內），不必碰 index.html。
