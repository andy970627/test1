# 審查：api/proto-1208（只讀，審查員）

範圍：`01d8905..origin/api/proto-1208`（730f5fa），worktree `~/Projects/api-wt/proto-1208`，未改任何檔、未 commit。
測試：`node --test prototypes/*/*.test.js prototypes/odyssey-series/*.test.js tools/telemetry/*.test.js`（同 CI 的 glob）→ 509 項，508 過、1 失敗。失敗是 `tools/telemetry/troy-offline.test.js` 字體涵蓋，缺「詞」一字（7 個字體檔各缺 1 字），來源 5f797d8（#18）已在本分支、修它的 a4a8a66 不在本分支：**確認是已知原因**。

## 總評

六個修正都成立、測試都真的會在修之前失敗（見下面「修前失敗」逐項）。沒有發現會弄壞舊存檔的問題。最值得作者判斷的兩件：
1. #17 補償值 −3.42 dB 在真 Chrome 上算多了，實測自動補償約 +2.72 dB（差 0.7 dB，扣過頭，整體變小聲約 0.7 dB），報告寫的「膝部誤差 0.3 dB 內」不成立。
2. #23 live 存檔在「儲存空間全滿」和「兩個分頁同時玩」兩個角落有資料遺失窗口（作者已承認後者）。

## 逐項

### #19 大廳復仇（ee962fc）— 通過（小問題 2 項）
- 結論：通過。重試與 suspend/resume 時序的邏輯我手推過幾種交錯（暫停→繼續→再暫停、suspend 完成前繼續），音訊最後狀態都和 `paused` 一致。
- 修前失敗：把 ee962fc 的原始碼退回父版、保留 HEAD 的測試，vengeance 測試 2 項失敗（739、757 行附近），和報告「新增 5 項、修前 2 項失敗」一致；其餘 3 項是回歸護欄（本來就會過），不算問題。
- 小問題 `prototypes/vengeance/index.html` mouseup 處（約 936 行）：重試鎖定的那一下點擊，`mousedown` 呼叫了 `lockPointer()`，但鎖定是非同步的，`mouseup` 時 `locked` 還是 false、`lockFailed` 仍是 true，會同時 `shootNow()`。結果是「用來重新鎖定的那一下點擊」也放了一箭。嚴重度：小問題（體驗）。
- 小問題：1.5 秒是估的（作者已寫），沒有在真瀏覽器量過。嚴重度：小問題。
- 範圍：只動 vengeance 輸入／暫停段，加 #23 的 telCount 改動（屬 #23），沒有越界。

### #22 連作存檔只往前（c77a66c）— 通過，有行為取捨要作者知道
- 修前失敗：退回父版後 beggar-hall 3 項、odyssey-series 3 項失敗，和報告「7 項、修前 6 項」吻合。
- 存檔相容：`series.js` 只新增 `passed()`，沒動欄位與 `normalize`；舊存檔 step 不在 STEPS 內時 `normalize` 會落回 `cave`，`passed` 因此回傳 false（照舊會寫）；宮門頁 `writeSave` 對未知 step 的 `indexOf` 是 -1，也不會擋。舊存檔讀得進來。
- 取捨（需作者判斷，嚴重度：小問題）：
  - `prototypes/beggar-hall/index.html:221-228` `writeSave` 在存檔走得更遠時「整筆」不寫，連 `ledger`、`knowers` 也不更新。玩家走到比箭後回大廳想刷更好的帳，進度不會存。這是報告寫的設計，但等於把「重打大廳換結果」功能關掉，要和設計確認是否預期。
  - `odyssey-series/ending/index.html:171、175` 結局頁的「再拉一次弓」仍會 `S.advance(save, 'bow')` 把 `ending` 退回 `bow`，是另一個「往回」的寫入。報告說是設計，我同意是刻意的，但「只往前不往回」的說法要加註這個例外。
- 小問題：`SERIES_STEPS` 在宮門頁抄了一份，有測試比對（sim.test.js 的「步驟順序和 series.js 一致」），可接受。
- 小問題：岸邊、冥府、卡呂普索只用「寫存檔前 3 行內有 replay 字樣」的靜態文字檢查，沒有實際跑頁面；這是 `S.save(` 周邊的字串比對，改了排版就可能誤判，但目前沒有漏。嚴重度：風格。
- 小問題：`replay` 時 shore 頁仍會呼叫 `S.ensureShoreRoll`（只改記憶體副本），沒寫回，OK。

### #24 試玩報告工具（bdb32c1）— 通過（小問題 2 項）
- 修前失敗：退回後 playtest-report 4 項失敗（報告寫 3 項，多算到一個衍生測試，不衝突）。
- `pickRun`（playtest-summary.mjs）：挑 `startedAt` 最大、缺時間就取檔案最後一筆；`--run` 數字／runId 兩種解析都有測。`--demo` 不吃 `--run`，合理。
- 小問題 `tools/telemetry/playtest-report.mjs:119-128` `reportDir`：這次之前產生的舊資料夾 summary.md 沒有 `<!-- run: … -->` 標籤，所以同一局重跑會被當成別局，多出 `-2` 資料夾與 README 索引多一列（不覆蓋是安全的方向）。嚴重度：小問題。
- 小問題：summary.md 第一行改成 HTML 註解，凡是以第一行當標題讀取 summary.md 的工具或索引會受影響；我查了 `updateIndex` 沒讀第一行，沒有發現實際受影響者。嚴重度：風格。

### #17 換層試驗場聲音（67d6f8e）— 有問題（需作者判斷，沒有實聽）
- 修前失敗：退回後 layer-ride 3 項失敗，和報告吻合。
- **增益數學（會偏）**：`prototypes/layer-ride/audio.js:44` `limiterMakeupDb = -0.6 × threshold × (1 − 1/ratio)` = 3.42 dB，用「硬膝」近似。我用無頭 Chrome 開 `OfflineAudioContext`，設定同樣的 DynamicsCompressor（threshold −6、knee 4、ratio 20、attack 0.002、release 0.2），量門檻以下的實際增益：**+2.72 dB**（振幅 0.01～0.5 都一樣），套上本分支的 −3.42 dB 修剪後整體增益 **−0.70 dB**，不是 0。我另外照 Chromium 的膝部曲線公式手算也得到約 +2.65 dB，兩者吻合。所以：
  - 報告「膝部 4 dB 的誤差估計在 0.3 dB 內」不成立，實際差約 0.7 dB（修剪過頭，平常音量比修正前小約 0.7 dB，比「應該不變」略小聲）。
  - 測試 ① `rules.test.js` 的 `specMakeupDb` 和實作用同一條公式，是循環驗證，它只證明「有接修剪節點且數值等於公式」，不能證明和瀏覽器實際行為一致。這是為什麼沒抓到 0.7 dB 的原因。
  - 嚴重度：小問題（0.7 dB 約略可聽差，不是爆音）。建議：把膝部算進公式（約 2.7 dB），或更穩的做法是不依賴自動補償公式，改在 OfflineAudioContext 量測後定值；或至少把註解改成「約 +2.7 dB（Chrome 實測）」。
  - 邊界：振幅 1.0（0 dBFS）時實測 −1.66／修剪後 −5.08 dB，限幅功能本身沒壞。
- ② `num()`（`audio.js` 約 48 行）修好 `|| 2` 把 0 換回預設：正確；`index.html` 的滑桿 `parseFloat` 讀進來是數字，0 會傳到。範圍內其他 `||` 預設（不在這次指定）我沒再追。
- ③ 重來靜音：`update()` 以物件身分判斷換局，`index.html` 的 `restartGame` 每次 `createGame` 建新物件、平常 `game` 是同一個被原地改的物件，不會每幀誤觸發。`switchGame` 把舊 `beatBus` 8 ms 拉到 0、0.5 秒後斷開，新建一條，正確。`dispose()` 沒有斷開 `beatBus` 與 `retiredBuses`（只斷 master／limiter／limiterTrim），但 master 斷開後整條鏈不通，不影響。嚴重度：風格。
- 範圍外：作者承認沒處理「耗時少算（`t0` 多加 rng×CYCLE）」，確實不在指定範圍。
- 作者沒實聽，這三項（尤其音量）要戴耳機聽一次。

### #20 three.js 先載本地（5d5c66a）— 通過
- 修前失敗：退回後 vendor-three 測試 4 項失敗，和報告吻合。
- `prototypes/troy-prologue/vendor/three.min.js` 是真檔（603 KB、r128 頭）。六頁都是「本地 → `if (!window.THREE) document.write(CDN)`」，模式和 bow-risset 一致。
- `tools/build-itch.mjs` 只把 CDN 字串換成 `lib/three.min.js`，所以打包後本地路徑 `../troy-prologue/vendor/three.min.js` 若打包站台沒有 troy-prologue，會出現「找不到的相對連結」警告，但還有 lib 退路可用，和 bow-risset 現況相同。嚴重度：風格。
- 沒在真瀏覽器開四頁（作者已說明），我也只做了靜態檢查。

### #23 試玩數據存檔（0449558）— 有問題（小到中，要作者判斷）
- 修前失敗：退回後 round2 4 項、playtest-report 1 項失敗，和報告「5 項全失敗」一致。
- 相容性：舊的 `odyssey.telemetry.v1`（整串 list）我拿一份舊格式手動餵，`runs()` 讀得到；新 key（`.live`、`.dropped`）都是新增，舊資料不用遷移。匯出檔只新增 `droppedRuns` 欄位，schema 字串沒變，舊讀取端不受影響。
- 資料遺失風險（逐點）：
  1. `prototypes/telemetry.js` `persist()` 約 296-308 行：先 `removeItem(LIVE_KEY)` 再 `writeRuns(list)`。如果這次整串寫入全數失敗（回傳 false，儲存空間真的滿），live 已被刪掉，而上一局沒結束就被關掉的那一局（剛被收進 `list`、只在記憶體）也就一起消失。以前失敗時舊存檔還在。嚴重度：小問題（需要「空間全滿」且「上次有未結束的局」同時成立）。建議：寫成功才刪 live。
  2. 兩個分頁同時玩：`LIVE_KEY` 只有一個，A、B 互相覆蓋，關掉的那一頁最後幾秒的進度會被另一頁蓋掉（作者已承認）；另外 B 的 `persist()` 會把 A 進行中的 live 收進 stored 再刪掉 live，A 之後又寫回 live，資料不會重複也不會壞，但 B 收進去的是 A 較舊的快照。嚴重度：小問題。
  3. 「沒有新事件就不寫」的說法不完全成立：`tick()`（`telemetry.js:384`）每個畫面都把 `dirty = true`，所以 `save()`（切走分頁）幾乎一定會寫；`maybeSave()` 只在 event／input 時被呼叫，因此每 5 秒寫一次的行為沒變，只是沒再寫「整串」。實際收益（不再重寫最多 20 局）有達到，只是註解／報告的措辭偏樂觀。嚴重度：風格。
  4. 滿載測試：我造了 6000 字元上限的假 storage、預先放 3 局各約 900 字元，連續寫事件：live 寫不進去就退回 `persist` 丟最舊的局，丟 3 局、`droppedRuns()` 回報 3，最後 stored 只剩現在這一局，行為符合報告，但等於「為了留住進行中的一局把前面幾局全丟」，沒有在丟之前先提醒。這是原本就有的取捨。
- `droppedRuns` 語意變更：現在超過 `MAX_RUNS` 被截掉的局也算，並跨頁面保留。這和舊的「這一頁累計、不含截斷」不同，顯示端（木馬之夜、復仇、報告）有跟上。範圍內。
- `playtest-report.mjs` 讀 `J.droppedRuns` 後加一行警告，沒有越界。
- 範圍：round2.test.js 改了兩個舊測試的讀法（直接讀整串 → 用新實例 `runs()`），屬必要，內容沒放水。

## 兩份報告（488137d、730f5fa）對照
- 宣稱與 diff 一致：每個提交號、改動內容、新增測試數，我全部對上；修前失敗數我用「原始碼退回父版＋HEAD 測試」重跑，ee962fc 2、c77a66c 6、bdb32c1 4（報告 3）、67d6f8e 3、5d5c66a 4、0449558 5 都與報告相符或更多。
- 測試總數：報告寫「499 項 498 過」，是它挑的 8 個資料夾；CI 的完整 glob 我跑出 509 項、508 過、1 失敗（同一個字體涵蓋）。不矛盾，只是範圍不同。
- 報告對 #17 的「膝部誤差 0.3 dB 內」是唯一我實測後不成立的宣稱。
- 「只有『字體涵蓋』失敗」與我的結果一致，且缺字只有「詞」。

## 彙整
| 項 | 結論 | 最大問題 | 嚴重度 |
|---|---|---|---|
| #19 | 通過 | 重試點擊同時放箭 | 小問題 |
| #22 | 通過 | 回頭打大廳不再存帳（設計取捨）、結局頁仍會把 ending 退回 bow | 小問題 |
| #24 | 通過 | 舊報告資料夾無標籤，重跑會多出 -2 | 小問題 |
| #17 | 需作者判斷 | 補償應約 2.7 dB，不是 3.42 dB，整體小聲約 0.7 dB；測試用同一公式，驗不出來；未實聽 | 小問題 |
| #20 | 通過 | 打包站台無 troy-prologue 時有警告（和 bow-risset 同） | 風格 |
| #23 | 需作者判斷 | persist 先刪 live 再寫、全滿時可能丟掉未結束的局；雙分頁互蓋 | 小問題 |
| 範圍 | 未發現改到指定之外；#23 動到 vengeance／troy-prologue 的 telCount 屬該項顯示 | | |
