# 原型審查修正報告（2026-12-06）

依 `~/.claude/orchestration/api-runs/code-review-prototypes-1206.md` 修高、中嚴重度問題。分支 `api/proto-fix-1206`（從 `claude/gracious-bardeen-vwo4rr` 開出）。每條都先回原始碼確認過；低嚴重度沒動。沒開瀏覽器，下面「已修」都是讀程式加語法檢查、規則測試，**沒有實機聽過或玩過**。

## 驗證
- `node --test`：layer-ride 25/25、vengeance 35/35、bow-risset 23/23 全過（修前修後一樣）。
- `node tools/bard-table-check.mjs --rules`：24 項全過（瀏覽器那段沒跑）。
- 改過的 js 都過 `node --check`；改過的 html 內嵌腳本另外抽出來做語法檢查，全過。

## 換層試驗場 layer-ride（commit b836ea5）
| # | 嚴重度 | 結果 | 說明 |
|---|---|---|---|
| 1 | 高 | 屬實已修 | `audio.js` 補排前把 `lastScheduledT` 夾到 `now − 0.05`，背景回來不補排已經過去的拍。 |
| 2 | 中 | 屬實已修 | master 後接 `DynamicsCompressor` 當限幅器（門檻 −6 dB、比例 20、起音 2 ms），平常聽不出差別，只壓疊音尖峰。要實際聽一次確認音色沒變。 |
| 3 | 中 | 屬實已修 | 切到背景時 `audioCtx.suspend()`，遊戲時間跟著音訊時鐘停住；回前景已開始才 `resume()`，從原處接著玩。 |

## 大廳復仇 vengeance（commit 83474f0）
| # | 嚴重度 | 結果 | 說明 |
|---|---|---|---|
| 1 | 中 | 屬實，需作者決定 | 標準難度＋「越危險越快」：兩次出手 p 0.88／0.97 在 4.8 秒循環只差 0.43 秒，小於標準冷卻 0.6 秒。設計文件只替殘酷寫了數值（冷卻 0.4），動態＋標準沒有數字，所以沒改。可選：動態模式縮到最短循環時冷卻跟著縮、限制兩下相位間距 ≥ 冷卻，或接受「這組只能靠盾或屏息」。另外 `vengeance.js` 第 115 行註解寫「兩下相隔 0.65 秒」，只在標準 3 拍（7.2 秒）成立。 |
| 2 | 中 | 屬實已修 | `blur` 與 `visibilitychange`（隱藏）時呼叫既有的 `pause(false)`（會 suspend 音訊）。 |
| 3 | 中 | 屬實已修 | 箭落地聲、擲矛聲改用 `Rules.cycleOf(game, at)`；`cycleAt` 註解標明動態模式不可用（`gapsBetween`、`beatsBetween` 目前畫面與聲音層都沒用到，只加註）。 |

## 比箭 Risset 版 bow-risset（commit b835858）
| # | 嚴重度 | 結果 | 說明 |
|---|---|---|---|
| 1 | 中 | 屬實已修 | `blur`／`visibilitychange` 時：一般情況呼叫 `pauseGame(false)`（會放開弓、suspend 音訊）；結果畫面時只放開。 |
| 2 | 中 | 屬實已修 | `nextClock` 記住上一幀音訊是否在跑；從沒在跑變回在跑時重算 `offset` 並 `snd.setOffset()`。自己的暫停期間迴圈不走、時鐘不動，所以不會誤觸發。iOS 中斷沒實測。 |

## 吟遊詩人敲桌 bard-table（commit 25f15b7）
| # | 嚴重度 | 結果 | 說明 |
|---|---|---|---|
| 1 | 中 | 屬實已修 | 無聲備援時提示列顯示「聲音沒開：點一下畫面再試，或檢查音量」（`?mute=1` 不顯示）；局中敲擊時若音訊沒在跑就再 `resume()`；音訊後來開了就換回音訊時鐘、鼓接上。 |
| 2 | 中 | 屬實已修（做法和建議不同） | 新增 `syncClock()`：音訊離開 running 就換成備援時鐘（遊戲時間連續，不卡住），恢復時換回。建議是「暫停並提示」，這裡改成照走＋上面那行無聲提示；若作者偏好暫停，再改。 |

## 需作者決定
1. vengeance 標準＋動態的兩次出手間距 < 閃避冷卻（見上表）。
2. bard-table 音訊中途斷掉時，要「照走＋提示」（現在）還是「暫停等聲音回來」。

## 整份審查後

範圍：兩段各自「期末前最該處理的 3 件事」第 1 件，加上所有「嚴重度：高」（第 1 段第 1 件＝第 1 段唯一的高；第 2 段第 1 件＝第 2 段第一個高）。中、低嚴重度這輪沒動。

- 【高】bow-risset three.js 走 CDN，離線無法開（index.html:208）：屬實已修。改載 repo 內已有的 `../troy-prologue/vendor/three.min.js`（同為 r128，troy-prologue 11/27 起就用它），載不到才用 `document.write` 退回 CDN。
- 【高】vengeance three.js 走 CDN（index.html:244）：屬實已修，做法同上；保留 CDN 退路是因為 claude.ai 沙盒沒有上一層資料夾（同檔 telemetry.js 已有同樣的考量）。字型仍走 Google Fonts，有系統字備援，沒動。
- 【高】vengeance 放箭「是否空檔」用按鍵時刻 `at`、「打到誰」卻用幀時間 `t`（vengeance.js:515、520）：屬實已修。`suitorPos`／`traceShot` 是時間的純函式，改成都傳 `at`；事件時間戳仍用 `t`。`at` 沒帶 `shootAt` 時等於 `t`，所以既有測試路徑行為不變。
- 驗證：**這個環境擋下了 node 指令，`node --check` 與 `node --test prototypes/vengeance/vengeance.test.js` 都沒跑到**；也沒開瀏覽器確認本地 three.js 實際載入。請在本機補跑這兩項，並斷網開 bow-risset、vengeance 各一次。`git add`／`git commit` 同樣被擋，改動留在工作區未提交。
- 需作者決定：交件包要帶 `troy-prologue/vendor/three.min.js`（bow-risset 本來就依賴 `../troy-prologue/risset.js`，跨資料夾相依已是現況；若要每個原型自給自足，得把檔案複製進各資料夾，屬打包決定）。
