# 節拍鍵試驗場 `?lab=beatkey`：畫面驗收（2026-12-02，畫面角色）

依據：`docs/design/2026-12-02-beatkey-contract.md` 第 5、6 節。規則是 236f9b3 的 `beatGrid`、`tapJudge`，事件 `hop`、`run_tap`、`run_miss`，狀態 `g.hop`、`g.runBind`。
只改 `prototypes/troy-prologue/index.html`，另外重切了字型。

## 做了什麼

- **輸入欄位**：`readInput()` 補了四個欄位。
  - `beatTap`、`beatUp`：空白鍵按下、放開的那一幀。
  - `beatTapAt`：按下的時間，算法和 `actAt` 一樣。
  - `breathNow`：右鍵按著。
- **場景**：照規則設好的起點，第 2 區東西向大街西端 (14, 20)，面朝東，衛兵都放倒。
- **按鍵**：
  - `1`：小衝開關（`HOP_MODE`）。
  - `2`：跑的踩拍輪流切 off、mask、need（`RUN_BIND_MODE`）。
  - `3`：小衝踩一拍或半拍（`HOP_DIV` 1 或 2）。
- **右上滑桿**（即時改 `game.T`）：小衝判定寬、踩準滑多遠、踩歪滑多遠、滑完要幾秒、點和屏息的分界（`TAP_MAX`）、跑的判定寬、漏拍速度（`RUN_MISS_MUL`）。
- **面板**：
  - 小衝：踩準或踩歪、離拍幾毫秒（早或晚）、滑幾公尺、連段。
  - 跑：連續踩準次數、現在跑步出不出聲、上一下的結果。
  - 空白鍵：這次按了幾秒、判成點還是屏息，以及點、按住、右鍵各幾次。
- **小衝的呈現**：
  - 滑動照規則，`HOP_SLIDE` 秒內滑過去，鏡頭照原本的速度追上。
  - 踩準：速度線（沿用衝刺的），腳下一圈冷色，聲音借 `stepMasked` 的輕聲。
  - 踩歪：腳下一圈橘色；出聲由規則的 `step_loud` 負責，等於一步離拍的腳步。
  - 跑的踩拍也有同樣顏色的腳下圈。

## 量測（`art3-check.mjs bk`；無頭、`--mute-audio`、`?nolock=1`）

在頁面裡用 `RissetRules.beatGrid` 算下一個拍點，到點時直接送 keydown 和 keyup。

| 項目 | 結果 |
|---|---|
| 開局常數 | HOP_MODE 開、HOP_DIV 1、RUN_BIND_MODE off、MOVES_MODE 開、TAP_MAX 0.18 |
| 拍點上點三下 | 三下都踩準，離拍 1 毫秒，滑 1.5 公尺，連段累加 |
| 兩拍中間點一下 | 踩歪，滑 0.6 公尺 |
| 窗外按住 0.45 秒 | 判成屏息，沒有小衝 |
| 按 3、按 2 | HOP_DIV 變 2，RUN_BIND_MODE 變 mask |
| 主控台例外 | 0 |

## 截圖與錄影

- `bk-1-起點.png`、`bk-2-踩準小衝.png`、`bk-3-踩歪.png`、`bk-4-面板.png`
- 錄影：`prototypes/playtest-assets/beatkey-2026-12-02/beatkey-2026-12-02.mp4`
  - 16 秒、無聲。
  - 錄影來源是 b7e2e4c 匯出，疊上這版 index.html 和字型，用 8771 埠。

## 要人看

- 腳下的圈在一般視角（略往前看）時幾乎看不到，低頭才看得到。踩準主要靠速度線，踩歪主要靠聲音。要不要加更顯眼的提示，試過再說。
- 試驗場的街上，往東滑幾次就會撞到東邊的矮掩體，要轉向。
