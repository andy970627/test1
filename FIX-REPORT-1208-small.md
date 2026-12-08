# 12/08 原型群小修正（api/proto-1208-small）

來源：`~/.claude/orchestration/api-runs/review-1208-proto.md` 的 #19、#24 小問題，以及 `review-1208-proto2.md` 對 #23 的第 3、4 點。
分支從 `origin/api/proto-1208`（5526329）開出，每個問題一個提交，先寫修前會失敗的測試再修。

## 1. #19 大廳復仇：重新鎖定的那一下點擊也放箭（9e8a079）
- 問題：滑鼠鎖定失敗後過 1.5 秒再點畫面會重試鎖定，但鎖定是非同步的，放開滑鼠時 `locked` 還是 false、`lockFailed` 還是 true，`mouseup` 照「拖曳模式點一下＝放箭」放了一箭。
- 改法（`prototypes/vengeance/index.html`）：`lockPointer()` 回傳這次有沒有送出鎖定要求；`mousedown` 記在 `drag.relock`，`mouseup` 看到就不放箭。重試又失敗後，等待期間的點擊照樣放箭。
- 測試（`prototypes/vengeance/vengeance.test.js`）：假 canvas 加 `lockAsync`（鎖定結果等一下才出來，像真的瀏覽器），新增 2 項。
- 修前：2 項失敗（「重新鎖定的那一下點擊不能放箭」「重試那一下不放箭」）。修後：vengeance 44 項全過。

## 2. #24 試玩報告工具：沒有 run 標籤的舊資料夾，同一局重跑多出 -2（abe8ed3）
- 問題：#24 之前產生的 summary.md 沒有 `<!-- run: … -->`，`reportDir` 一律當成別局。
- 判斷依據：舊報告裡沒有開始時間或局 id（只有日期），所以改用報告內只由這局事件決定的幾行當指紋（`runPrint`）：結果與總時間、走出木馬、各段時間、被抓時間與原因。版本、基準、座標寫法、影片、備註不算，換版本會變。
- 改法（`tools/telemetry/playtest-report.mjs`）：
  - 有標籤：照舊比 runId／開始時間。
  - 沒有標籤、指紋對得上：寫回原資料夾，補上標籤，總表那一行換掉不重複。
  - 沒有標籤、指紋對不上：確定是別局，照常另存 -2。
  - 沒有標籤、認不出（沒有 summary.md 或沒有「結果」那行）：另存，並在新報告加一行「另存說明」，列出可能重複的舊資料夾。
- 測試（`tools/telemetry/playtest-report.test.js`）新增 3 項：同一局寫回、別局另存、認不出時另存並說明。
- 修前：2 項失敗（寫回、說明）；「別局另存」本來就會過，是回歸護欄。修後：9 項全過。
- 限制：指紋到秒；同日同代號、每段時間與被抓紀錄都一模一樣的兩局會被當成同一局（機率很低）。關卡區名改過的舊報告會被當成別局另存（安全的方向）。

## 3. #23 試玩數據存檔：第二次審查第 3、4 點（591cbe4）
- 問題 (a)：整串寫不進去、把 live 放回也失敗時，例外被吞掉，沒有任何警告。
- 問題 (b)：persist 成功後 `removeItem(LIVE_KEY)` 若丟例外，舊 live 留著；下次載入時 `loadRuns` 以 live 為準，會把整串裡已結束（有 result）的版本換回沒 result 的舊 live，下一次 persist 合併也一樣。
- 改法（`prototypes/telemetry.js`）：
  - (a) live 放不回去時 `console.warn`（「上次沒結束那一局的進度也放不回去，只剩這一頁記憶體裡的」）。
  - (b) 新增 `mergeLive`：整串裡那一局已有 result 而 live 沒有，就不採用 live；`loadRuns` 與 `persist` 的合併都改用它。上次沒結束那一局（整串只有開局版本）仍以 live 為準。沒有加新欄位，舊存檔不受影響。
- 測試（`prototypes/troy-prologue/round2.test.js`）新增 3 項：放不回去要警告、刪 live 失敗後讀到已結束版本（重開頁面與下一局開局合併都驗）、沒結束那一局 live 仍優先。
- 修前：2 項失敗（警告、已結束版本被蓋掉）；第 3 項是回歸護欄。修後：round2 27 項全過。

## 全套測試
`node --test prototypes/*/*.test.js prototypes/odyssey-series/*.test.js tools/telemetry/*.test.js`（同 CI）：520 項，519 過、1 失敗。失敗的是 `tools/telemetry/troy-offline.test.js` 字體涵蓋缺「詞」，已知原因（修它的 a4a8a66 不在這條分支）。這次新增的註解與字串沒有帶進新的缺字（`telemetry.js` 在字體掃描範圍內，已確認缺字仍只有「詞」）。
全部是 node 測試，沒有開瀏覽器。
