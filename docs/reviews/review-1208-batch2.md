# 12/08 第二批只讀審查（審查員未改任何檔、未提交）

## A. 木馬之夜 test1（api/troy-1208）

實測：`node --test prototypes/troy-prologue/` 282/282；`node --test tools/telemetry/` 24/24。與報告數字一致。
另把 64959b0 的新測試放到 01d8905 的舊程式（scratchpad 解出的副本）跑：#11 5 項失敗、#12 8 項失敗、#13 1 項失敗；telemetry 字體測試修前 23/24 失敗。報告「修前失敗項數」全部屬實，測試確實會在修之前失敗。

### eeec722 #11：通過（附一項需作者判斷）
- 修的是根因：g5b 南端 z27→26.5、g6a 整條 z16→17.2 脫離掩體；validateLevel 加巡邏點撞牆、guards 必須陣列、至少兩區。`createLevel` 把 K 傳進去，BODY_R 覆寫也算（risset.js:~885、~1012）。
- 「至少兩區」理由屬實：risset.js:1218 `makePlayer(Math.max(1,startZone))` 讀 zones[1]。
- 需作者判斷（報告已誠實寫出，不算隱瞞）：平衡變化。程式玩家期末地圖 40 局 36 過，剛好壓在門檻 36（risset.test.js:4387 註解「掉到 90% 以下代表整關明顯變難」），200 局 89% 已低於註解自己寫的 90% 線。測試是確定性種子，不會時過時不過，但之後任何小改動就可能紅；註解與現實不符（建議作者決定調第 6 區或改註解／門檻）。嚴重度：小問題（平衡決策）。
- 小問題：validateLevel 只檢查 walls，不查 shadows 之類；巡邏點檢查只看點、不看線段（作者註明刻意，並舉 g3b 擦角為例，合理）。
- 範圍：只動 level-troy-final.js、risset.js、round2.test.js，無範圍外改動。原本「guards 可省略」的測試被改成要報錯，屬行為變更但有說明（createLevel 原本就會崩潰）。

### a4a8a66 字體註解：通過
- 只改 index.html 一行註解（「謝詞」→「問卷送出後那句謝謝」），讓 telemetry 字體測試通過。屬實：修前該測試失敗。風格：靠改註解避開字體子集缺字是治標，但報告已說明沒重做字體（要上網）。

### 202d6bc #12：通過
- 修法正確：中位數為中心剔離群、上限集中為 `INPUT_OFFSET_MAX_MS`（risset.js:~540，已匯出）、`clamped` 旗標、畫面提示。calibration.js 的 MAX_MS 改成 lazy getter 讀 RissetRules（index.html:576 先載 calibration、582 後載 risset，因 lazy 無影響）。
- 小問題（風格）：`maxMs()` 每次呼叫都 `typeof/require`，瀏覽器與測試都沒問題；若頁面沒載 risset.js 會丟錯（有明確訊息，index.html 已有「載入失敗」檢查）。
- 小問題：延遲超過半個拍距時量法本身失效，報告已列為限制；上限 150 仍只補一部分（現在會告訴玩家，符合目標）。
- 畫面：calibDoneText 兩種文案已有測試（vm 切出函式）；`CAL_AUTO_MS + 1600` 的停留時間無測試，風險低。
- 報告數字（修前 8 項失敗、修後 14/14）與實測一致。

### 64959b0 #13：通過
- 唯一呼叫點 audio.js:3383，改 `'over'`→`'fail'`，規則確實只設 play/fail/win。注意：phase 為 'win' 時仍沿用原行為（聆聽維持開），與修前一致，不算新問題，但作者若想勝利後也關可順手改成 `s.phase === 'play'`（需作者判斷，小問題）。
- 測試用假 AudioContext 且斷言 risset.js 內不含 `phase = 'over'`，確實修前失敗。

### index.html:5421 試驗場：確認有同樣錯誤
- `ctl.hidden = !(LAB === 'flash' && game && game.phase !== 'over');` 仍在，phase 永遠不是 'over'，所以被抓（fail）／贏了之後控制列仍顯示。只影響 `?lab=flash` 試驗場，嚴重度：小問題。全專案 prototypes/troy-prologue 內 `'over'` 只剩這一處與測試斷言。報告 FIX-REPORT-1208.md 有如實提到。

### 報告 f098082 對照：一致
- 提交編號、測試數（273→282、24/24）、各項失敗數、g5b/g6a 座標、15/0 與 36/40、89% 都與 diff／實測相符（200 局 178/200 與修前 95.5% 為作者自己的量測，我只確認 40 局測試通過，未重跑 200 局）。無誇大。
- 注意報告開頭的「第一批」段落（#21/#9/#18）不在本次審查範圍。

## B. 獨眼巨人洞穴 test1（api/cave-1208）

實測：借用作者 scratchpad 的 NUnit 替身（cave-1208-check/sim）對目前 worktree 重跑：Core 全部測試＋NightSim 測試「通過 366，失敗 0」，與報告一致。Unity 無法編譯，C# 的 Unity 層（LoopFailScreen、Builder、BlindGameLoop）仍未被任何編譯器驗證。替身語意與 NUnit 可能有差異（報告已承認）。

### 3464826 #3 TransitionQueue：有問題（會出錯風險，需作者判斷）
1. 會出錯（中等）：LoopFailScreen.cs `Submit`：`queue.Submit` 回 Start 後直接 `StartCoroutine(Run(request))`。若 LoopFailScreen 物件被停用（SetActive false／元件 disabled）但 `Instance` 仍指著它（Instance 只在 OnDestroy 清，LoopFailScreen.cs:~66），Unity 的 StartCoroutine 在非作用中物件會丟 InvalidOperationException，此時 queue.Current 已被設成這個請求、永遠不會 Finish → `IsPlaying` 永遠 true，之後所有轉場都被當成「排隊」而不播，`CanPause`（BlindGameLoop.cs:285）也永遠 false。修前的 IsPlaying 是在協程裡才設，不會卡死。同時 Show() 刪掉了「`!IsPlaying` 才走 ShowMessage，否則同步跑回呼」的保險（BlindGameLoop.cs:~927），之前那條路徑就是為了「回主選單之類的流程卡住」而設，現在若佇列卡住，回呼不會跑、流程整個停住。建議：Submit 先檢查 `isActiveAndEnabled`，不行就同步跑回呼（或 try/catch 後 queue.Clear）。
2. 小問題：去重比較委派相等。帶捕獲變數的 lambda 每次都是新物件，永遠不相等，所以去重實際只對「方法群組／不捕獲的 lambda」有效；現有呼叫端若多用 lambda 則去重幾乎不會觸發。報告寫「相同請求去重」略樂觀。
3. 需作者判斷：與「正在播的請求」比對去重，包含已過全黑階段、正在淡回的那一次。此時第二個相同請求（例如淡回途中又死一次，onBlackout 是重置）會被丟掉，重置不會再跑一次。修前行為是「播完再完整播一次」。報告只說去重不會讓重置跑兩次，沒討論這個窗口。
4. 小問題：Run 收尾 `SetHidden()` 後下一個請求在同一幀開始，沒有視覺問題；`next != null && queue.Current == next && isActiveAndEnabled` 的邏輯正確。
- 測試：TransitionQueueTests 12 項屬實（只測 Core 佇列，不測 LoopFailScreen/Unity 層）。「修前」是編譯失敗（型別不存在），不算嚴格的行為性修前失敗，但合理。報告另用替身 Unity 型別模擬 LoopFailScreen，我沒重跑該模擬。
- 範圍：未見範圍外改動。

### c066e83 #4 Builder：需作者判斷（無法驗證）
- 邏輯合理：既有 prefab 不再覆寫，只補空標題與 cjkFont；prefab YAML 的 m_text 補上 `被吹回島上`（unicode escape 正確）。
- 未驗證風險：`TMP_FontAsset.CreateFontAsset(Font, 90, 9, GlyphRenderMode.SDFAA, 1024, 1024, AtlasPopulationMode.Dynamic, true)` 多載是否存在要在 Unity 確認（報告已寫）。`FillMissingDefaults` 用 `prefab.GetComponent` 取得資產內容後又 `LoadPrefabContents` 兩次載入，功能上可行但冗餘；`needTitle` 在 title 為 null 時為 false（不補），合理。
- 小問題：`Create()` 選單的訊息改成「已把…放進目前場景」但實際場景中建立的是 instance，沒問題。字型資產尚未產生（報告已寫），prefab 目前 cjkFont 仍為空，需在 Unity 跑一次選單並提交資產，否則 #4 的「中文字型」目標尚未達成（報告已承認）。

### d63db36 #5 NightSim：通過（附小問題）
- 偷襲改 ThunderStun、命中改 `ZeusLaw.Judge(Brain,true)`、過場 2.5 秒內命中不判定（`thunderFrozenUntil`，時長與遊戲端 ZeusThunderScene.Duration=2.5、CyclopsBrain.StaggerSeconds=2.5 一致）、助推者各自 PantTimer 每 2 秒在自己位置喘。確實與 BlindGameLoop.Zeus.cs 的結構對齊（遊戲端 :139/:165/:168）。
- 測試 NightRuleParityTests 4 項我重跑全過；Emitted 事件為新增 public API，僅供測試，無副作用。
- 小問題：`PantTimer` 只在「在 3 公尺內、前 4 名」的助推者累加，不助推時不歸零（報告說跟遊戲一致，我只對照了報告引用的 CrewLine.cs:170-177 結論，未逐行比對）。`Sling` 在過場中命中時 `AddFloorStone(Brain.Position)` 當作石子落地，合理但是否與遊戲端行為完全相同未驗證。
- 報告對照：「修前 3 項失敗」我沒重現（只重跑修後），log 在 cave-1208-check/pre-fix-5.log；`sim-report.md` 數字未重跑（報告已明說，模擬器結果目前不可當平衡依據）。

### 報告 FIX-REPORT-1208.md 對照
- 內容與 diff 大致一致，366 實測相符。報告沒有誇大，且列出未驗證項（Unity 編譯、NUnit 版、字型資產尚未產生、sim 數字未重跑）。需補充的是上面 #3 的兩個風險（停用物件卡死、去重丟掉淡回途中的重置），報告沒提。
