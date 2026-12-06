# 雙盲洞穴審查修正報告（2026-12-06，分支 api/cave-fix-1206）

> **提交狀態**：這個工作階段裡 `git add`／`git commit` 和 `node` 都被權限擋下（需要人工核准），所以**改動都還沒提交**，下表的 commit 欄先空著。請核准後依下面「建議提交分組」逐項提交，或交給主對話處理。
> Unity 沒辦法在這裡跑，C# 只做了靜態修改和人工編譯檢查；網頁的 `tools/blind-cave-web-check.mjs` 也沒能執行。

## 高、中嚴重度

| # | 問題 | 結果 | 改了哪裡 | commit |
|---|---|---|---|---|
| 1 | [高] F1 除錯小地圖在正式版預設開啟 | 已修：預設關閉，只有 `PlaytestDriver.ManualEnabled`（編輯器或開發版）時 F1 才能切換；正式版每幀強制關閉。**作者如果想讓試玩者也能用，把 `showDebug` 改回 `true`，並拿掉 `Update` 裡的 `ManualEnabled` 判斷。** | `Assets/Odyssey/Echo/DebugPanel.cs` | （未提交） |
| 2 | [中] 衝鋒旗標 `Charging` 在丟岩石、吃人、遊走後不會清掉 | 已修：`ResumeAfterPause()` 和 `Wander()` 都把 `Charging` 清掉。既有測試（`Charge_*`）的流程不受影響 | `Assets/Odyssey/Core/CyclopsBrain.cs` | （未提交） |
| 3 | [中] 插著或放著木樁時，在巨石旁按 E 推，會先拔起木樁 | 已修：`AtBoulder`（面向巨石、可以推）為真時，E 不撿木樁；世界提示「E 拿起木樁」也加上同一個條件，提示和行為一致。要拿樁就先轉開 | `Assets/Odyssey/Echo/EchoPlayer.cs`、`Assets/Odyssey/Echo/WorldPrompts.cs` | （未提交） |
| 4 | [中] 聲音提示的狀況文字和必要引導那一行重疊 | 已修：狀況文字從 0.72H 移到 0.78H，落在必要引導區（`HudZones.EssentialZone`，0.63～0.77H）下方、體力與石子區（0.85H 起）上方 | `Assets/Odyssey/Echo/SoundCueOverlay.cs` | （未提交） |
| 5 | [中] 岸邊結束時 CSV 可能記到已重置的數值（待驗證） | 屬實並已修：沒有 `LoopFailScreen` 時 `QuickFade` 會同步執行 `EndRun`→`ResetRun`。改成先 `Log` 再 `QuickFade` | `Assets/Odyssey/Echo/BlindGameLoop.cs` | （未提交） |
| 6 | [中] 沒有音量設定與「減少動態」選項 | 不改：這是新功能（選單項目、設定儲存、多個系統要接音量基準），超出「只修問題、不加功能」的範圍。列入下面「要作者決定的事」 | — | — |
| 7 | [中] 失敗畫面播放中再呼叫會被丟掉，出錯時永遠卡黑畫面（待驗證） | 屬實並已修：播放中收到新請求時不再默默丟掉，回呼直接執行（和 `BlindGameLoop.Show` 原本的處理一致）；`onBlackout` 用 try/catch 包起來，例外只記錄、轉場照樣播完；新增 `OnDisable`，中途被停用時收起遮罩、`IsPlaying` 歸零。目前呼叫點（岸邊轉場、岸邊結局）都是單次呼叫，不會重複執行回呼 | `Assets/UI/LoopFail/LoopFailScreen.cs` | （未提交） |
| 8 | [中] Esc 關暫停選單時游標同時被解鎖（待驗證） | 屬實並已修：腳本執行順序沒有固定，選單先跑 `Resume()` 鎖住游標，`FirstPersonPlayer` 接著看到同一下 Esc 又把它解鎖。改成記下輸入重新開啟的那一幀，那一幀的 Esc 不拿來解鎖。其他情況的 Esc 行為不變。WebGL 瀏覽器本身按 Esc 也會放掉滑鼠鎖定，這部分改不到 | `Assets/Odyssey/FirstPersonPlayer.cs` | （未提交） |
| 9 | [中] 程序合成音效每次呼叫都新建 AudioClip（待驗證） | 不改（不成立）：查過全部 `ProceduralAudio.*()` 的呼叫點，都在 `Init`、`Awake` 時建一次存起來重複使用（對準音在 `SoundCueOverlay.Init` 建一次）；每次播放都會呼叫的 `Lyre` 本來就有快取 | — | — |

## 低嚴重度（只做順手、零風險的）

| 問題 | 結果 |
|---|---|
| 網頁原型 innerHTML 拼接 localStorage／BroadcastChannel 資料 | 已修：拼進 innerHTML 的數字欄位（秒數、撞牆、最近距離）先用 `Number()` 轉成數字（`prototypes/blind-cave-web/index.html`） |
| 網頁旁白 `#say` 沒有 `aria-live` | 已修：加上 `aria-live="polite"`。Unity 主線的鍵盤轉向是新功能，不改 |
| 天亮那一夜多算一名被吃的同伴（待驗證） | 不改（設計刻意）：`State.Fail` 天亮時也會扣一名同伴，死亡卡片也寫「巨人吃掉了一名同伴」，紀錄和實際扣人一致 |
| 其他低嚴重度（GC 配置、乳酪架上限、`?playtest=` 網址參數、雷聲削波、CSV 跳脫與例外、CI PlayerSettings） | 沒時間／不在本輪範圍：都不是零風險的一行修正，留給後續 |

## 建議提交分組（每組一個 commit，訊息「修正：…」）

1. `Assets/Odyssey/Echo/DebugPanel.cs`：修正：F1 除錯小地圖預設開啟，正式版也能看到巨人位置
2. `Assets/Odyssey/Core/CyclopsBrain.cs`：修正：衝鋒旗標在丟岩石、吃同伴、遊走後沒清掉
3. `Assets/Odyssey/Echo/EchoPlayer.cs`、`Assets/Odyssey/Echo/WorldPrompts.cs`：修正：面向巨石按 E 推時會先拔起木樁
4. `Assets/Odyssey/Echo/SoundCueOverlay.cs`：修正：聲音提示文字和必要引導重疊
5. `Assets/Odyssey/Echo/BlindGameLoop.cs`：修正：岸邊結束的 CSV 記到已重置的數值
6. `Assets/UI/LoopFail/LoopFailScreen.cs`：修正：失敗畫面播放中再呼叫會丟掉回呼、出錯時卡黑畫面
7. `Assets/Odyssey/FirstPersonPlayer.cs`：修正：Esc 關暫停選單後游標被解鎖
8. `prototypes/blind-cave-web/index.html`：修正：網頁原型 innerHTML 拼接外部資料、旁白沒有 aria-live
9. `FIX-REPORT-1206.md`

## 要作者決定的事

1. **F1 小地圖**：正式版已完全關閉。要給班展或試玩者當輔助，就改回預設開啟或另做開關。
2. **音量與「減少動態」**：要不要在暫停或實驗選單加主音量、減少動態（關掉鏡頭晃動、雷光閃白、顆粒動畫），以及 Esc 要不要也能暫停。這是新功能，需要排進開發。
3. **拿木樁的操作**：現在面向巨石時 E 只能推，拿插在縫口的木樁要先轉開再按 E。如果覺得不直覺，可以改成長按 E 或用 G 拔。
4. **失敗畫面重疊請求**：目前做法是轉場中收到的新請求直接執行回呼（不再播第二次畫面）。如果希望兩段轉場都完整播出，要改成排隊播放。
5. **需要在 Unity 實機驗證**：第 1、3、4、7、8 項（F1、木樁、文字位置、失敗畫面、Esc 游標），並跑一次 EditMode 測試（`CyclopsBrainTests`）和 `node tools/blind-cave-web-check.mjs`。

## 第二輪

> **執行狀態**：這個工作階段裡 `dotnet`、`node`、`git add`／`git commit` 都被權限擋下（需要人工核准），所以**新測試沒跑過、改動也還沒提交**。C# 只做了人工檢查。請主對話核准後執行下面的指令，全部通過再依「第二輪提交分組」提交。
> - `dotnet test tools/CoreTests`（Core 規則＋全部 EditMode 測試，含新增的 11 項）
> - `bash tools/unity-compile-check.sh`（Echo、Editor 端改動的編譯檢查）
> - `node tools/blind-cave-web-check.mjs`（網頁原型，本輪沒改，但上一輪也沒跑過）

### 上一輪「沒時間」的低嚴重度項目

| 問題 | 結果 |
|---|---|
| OnGUI 每次 `new GUIStyle`（BlindGameLoop） | 已修：岸邊三選一的樣式快取起來，字級變了才重建；選項字串改成靜態陣列 |
| `CrewLine.Positions()` 每幀新建 List | 已修：重用同一個清單（唯一呼叫端是巨人大腦當幀用完） |
| `EchoPlayer` 每幀複製 LooseStone 清單 | 已修：改成倒序迴圈（`Take` 會把石子移出清單） |
| `EchoField`、`SoundBus` 的 RemoveAll lambda | 已修：改成手寫倒序迴圈 |
| `DeathScreen.Outline` 每次 `new[]` | 已修：五個方向各畫一次 |
| `SoundPlayer.SetMuffle` 每幀 GetComponent | 已修：Init 時把 17 個 AudioLowPassFilter 存起來 |
| `SheepRush.Tick` 每次 `new List<int>()` | 已修：重用同一個清單；`RushTick.Jostled` 只在下一次 Tick 前有效（唯一呼叫端當幀走訪完） |
| `HudZones.PushOut` 每個保護區 `new[]` | 已修：上、下兩個候選直接寫兩次判斷 |
| `SoundCues.Line` 每次拼新字串 | 已修：`DirectionName` 改回傳常數字串；方位與遠近區間沒變就沿用上一句 |
| 乳酪架無限掉乳酪 | 已修：一夜最多 6 塊（`CheeseRack.MaxWheelsPerNight`，換夜歸零）。數字是審查建議值，見下方作者決定 |
| `?playtest=` 網址參數正式版也能用 | 部分修：`Mark` 停住 20 秒結束時，如果玩家正在暫停選單（`AudioListener.pause`）就不還原 timeScale。**自動模式本身不擋**：CI 的畫面測試（`.github/workflows/ci.yml`、`tools/playtest/playtest.js`）就是用正式網頁版加 `?playtest=`，擋掉會讓 CI 失效，列入作者決定 |
| 雷聲削波破音 | 已修：先疊完低頻重擊再統一夾到 ±1。沒有整段正規化（會讓雷聲整體變小聲，屬於音效調整，列入作者決定） |
| 實測 CSV 欄位沒跳脫、例外只接兩種 | 已修：`outcome`、`flags` 含逗號、引號、換行時用雙引號包起來（一般欄位照舊，既有 CSV 格式不變）；`TryAppend` 改成攔截所有例外 |
| CI 建置的 PlayerSettings 存回專案 | 已修：建置前記下壓縮設定，`finally` 還原 |
| 天亮那一夜多算一名被吃的同伴 | 不改：上一輪已確認是設計刻意（天亮也扣一名同伴） |
| Unity 主線鍵盤轉向、轉身靈敏度 | 不改：新功能，列入作者決定 |

### 新增測試（全部在 `Assets/Odyssey/Tests/Editor/`，由 `tools/CoreTests` 在命令列跑；**尚未執行**）

| 檔案 | 新增測試 | 數量 |
|---|---|---|
| `CyclopsBrainTests.cs` | `Charge_ClearedAfterThrowingRock`、`Charge_ClearedAfterEatingCrew`、`Wander_AfterCharge_UsesNormalSpeed`（上一輪修的衝鋒旗標） | 3 |
| `PlaytestCsvTests.cs` | `Line_QuotesFieldsWithCommaQuoteOrNewline`、`Escape_LeavesPlainFieldsAndHandlesNull`、`TryAppend_InvalidPath_ReturnsFalseWithoutThrowing` | 3 |
| `HudZonesTests.cs` | `SoundCueLine_SitsBelowEssentialZone`（上一輪修的文字重疊）、`PushOut_CanPickSpotAboveOrBelowZone` | 2 |
| `SoundCuesTests.cs` | `Line_CachedWhileNothingChanges_UpdatesWhenItDoes`、`DirectionName_CoversAllSectors` | 2 |
| `SheepRushTests.cs` | `Jostled_ClearedEachTick` | 1 |
| 合計 | | **11** |

Unity 端（Echo、Editor、LoopFailScreen、FirstPersonPlayer）依賴 MonoBehaviour，命令列跑不了，沒有補測試。

### 第二輪提交分組（每組一個 commit，訊息「第二輪：…」）

1. `Assets/Odyssey/Core/{PlaytestCsv,HudZones,SheepRush,SoundCues}.cs` ＋ `Assets/Odyssey/Tests/Editor/{CyclopsBrain,PlaytestCsv,HudZones,SoundCues,SheepRush}Tests.cs`：第二輪：Core 規則的 CSV 跳脫、每幀配置，並補 11 項測試
2. `Assets/Odyssey/Echo/{BlindGameLoop,CrewLine,EchoPlayer,EchoField,SoundBus,DeathScreen,SoundPlayer}.cs`：第二輪：Unity 端每幀配置記憶體的幾處改成重用
3. `Assets/Odyssey/Echo/{CheeseRack,PlaytestDriver}.cs`、`Assets/Odyssey/ProceduralAudio.Zeus.cs`、`Assets/Odyssey/Editor/OdysseyCiBuild.cs`：第二輪：乳酪上限、實測停格不蓋掉暫停、雷聲削波、CI 設定還原
4. `FIX-REPORT-1206.md`：第二輪：報告

### 需要作者決定（第二輪新增）

1. **乳酪一夜上限 6 塊**：乳酪也是誘餌聲源，上限會影響玩法。想多一點或少一點，改 `CheeseRack.MaxWheelsPerNight`。
2. **`?playtest=` 自動模式**：要擋掉正式版，得先讓 CI 改用開發版建置（`BuildOptions.Development`）或另加編譯旗標，否則畫面測試會壞。
3. **雷聲音量**：現在只把削波移到最後。想徹底去掉破音，要整段正規化到峰值約 0.9，雷聲會整體變小聲，需要真耳朵試聽。
4. **鍵盤轉向**：Unity 主線要不要加 Q／E 或方向鍵轉身與靈敏度設定（新功能）。

## Fable 審查後
（2026-12-06，子代理逐條對原檔確認。驗證：`dotnet test tools/CoreTests`（用本機 NuGet 快取離線還原）332 個全過，含本輪新改的測試；`LoopFailScreen.cs` 以 Roslyn C# 9 對最小 Unity 介面樁編譯通過；`node tools/blind-cave-web-check.mjs` 全部通過。**Unity 執行期整體編譯沒跑**：`unity-compile-check.sh` 需要的 `UnityEngine.Modules` 套件不在本機快取，不能連網下載）

- 不屬實｜1 高 兩處可能編不過：`OnGUI` 刪掉 `style` 後全檔已無任何 `style` 參照；`LooseStone.All` 宣告為 `IReadOnlyList<LooseStone>`，`.Count` 與索引子都合法
- 屬實已修｜2 中 重疊請求立刻執行回呼、可能不在黑場：改成依目前轉場階段處理——還在淡黑就併進這次黑場；已全黑則 onBlackout 立刻、onComplete 等淡回後；已在淡回就排到這次結束後再完整播一次（文字保留）（LoopFailScreen `Defer`）
- 部分屬實｜3 中 `OnDisable` 丟掉回呼：排隊中的回呼在停用時清掉、不補跑（停用多半是換場景，補跑重置會碰到已銷毀物件），改成註解寫明；`SetHidden` 本來就有 null 檢查（Unity 物件的 `!= null` 涵蓋已銷毀），該點不屬實；全專案沒有 `enabled = false` 停用這個元件的地方
- 不屬實｜4 中 岸邊選項顏色變了：迴圈裡每次 `GUI.Label` 前都明確設 `textColor`（陰影色、羊皮紙色），原本的 DebugText 從沒被畫出來，快取也不會殘留
- 屬實已修｜5 中 面向巨石時拿不了木樁：條件收窄成「面向巨石而且還推得動（巨石沒全開）」才擋，EchoPlayer 與 WorldPrompts 提示同步
- 不屬實｜6 中 PlaytestDriver 永久凍結：`Resume()` 直接設 `timeScale = 1`，不是還原記下的值；`AudioListener.pause` 全專案只有 BlindGameLoop 的 Pause／Resume 會設
- 屬實已修｜12 中 回呼丟例外：所有回呼（含 onComplete、排隊的）逐一包 try，一個出錯不影響其他與收尾；onComplete 本來就排在 `IsPlaying = false` 之後，不會卡黑
- 屬實已修｜21 中 `Wander_AfterCharge_UsesNormalSpeed` 沒測到 Wander：原測試改名為實際測的內容；新增「衝鋒中禱告→聆聽→遊走」路徑（只有 `Wander()` 會清旗標），並斷言移動距離＝普通速度
- 屬實已修｜22 中 HudZones 測試用自己的數字：位置抽成 `HudZones.SoundCueLineY`／`SoundCueLineHeight`，SoundCueOverlay 與測試共用
- 報告更正｜11 中 雷聲：只把削波移到最後，**應標「未修」**（破音仍在，見第二輪作者決定第 3 點）
- 報告更正｜13 中 Esc 解鎖：前提成立（`EchoPlayer.InputEnabled` 同一幀設回 `FirstPersonPlayer.InputEnabled`），但 WebGL 上瀏覽器按 Esc 一定釋放滑鼠鎖定，**WebGL 上應標「部分」**
- 報告更正｜14 低 `?playtest=` 原問題沒動，**應標「未修」**（見第二輪作者決定第 2 點）
- 未處理｜28 中 LoopFailScreen、FirstPersonPlayer、EchoPlayer 木樁、PlaytestDriver、BlindGameLoop 沒有自動測試，要在 Unity 實機逐項試；其餘低嚴重度（7–10、15–20、23–27、29–31）未動

### Fable 審查後需要作者決定
1. 請在 Unity 開專案確認編譯（本機缺 Unity 參考組件），並實機試：死亡與轉場重疊時畫面是否在全黑時才重置、巨石全開時能拿木樁。
2. 轉場淡回途中又來新請求會「再播一次」黑場，觀感可接受嗎（另一種是直接丟掉，但會漏重置）。

## 整份審查後
（2026-12-06，只做三段各自的第 1 件與所有「嚴重度：高」。**測試沒跑**：這個環境不准執行 `node`、`dotnet`（`node tools/blind-cave-web-check.mjs` 被擋），C# 也沒編譯；Unity 未實機驗證。`git commit` 也被擋，改動留在工作區未提交）

- 屬實已修｜第 1 段 高 偷襲後補一下就贖回眷顧：`BlindGameLoop.Zeus.cs` 記下雷鳴定身結束時間（`thunderFrozenUntil` = 偷襲時刻 + `ZeusThunderScene.Duration`），期間打中巨人一律不判定（不贖回、也不再降雷）；ZeusLaw 本身沒改
- 屬實已修｜第 1 段 高 `ChargeAfterThunder` 不隨換夜取消：保存協程 handle，`ZeusNewNight`（`ResetNight`／`ResetRun` 都會走到）停掉並清定身時間；連續偷襲時先停舊的再開新的
- 不屬實｜第 2 段 高 必要引導詩句無限重播：`BardVerse.Finished` 只有在 `Complete()` 後淡出完才成立，而 `Complete()` 全專案只在按鍵行消失（`keys == null` 或不顯示詩句）時呼叫；按鍵行還在時詩句不會 Finished，不會每幀重建。只有「按鍵行消失後又以同一組出現」才重播一次，屬正常
- 屬實已修｜第 3 段 高 網頁版切回視窗鼾聲滴水疊播：`audioTick` 補排程前先把落後的 `nextSnore`／`nextDrip` 拉到現在，一次最多排一聲；`visibilitychange` 暫停沒加（新行為，見下）

### 整份審查後需要作者決定
1. 雷鳴定身期間的命中目前是「忽略」（審查另一個選項是判偷襲，但會再扣一名同伴、再降一次雷）。要哪種？
2. 網頁版切走視窗時要不要整個暫停（`visibilitychange`）。
3. 請在 Unity 編譯並實機試：偷襲後立刻再射一箭不會贖回眷顧；偷襲後馬上死亡重來，新一夜巨人不會衝鋒。網頁版跑 `node tools/blind-cave-web-check.mjs`，切走 40 秒再切回聽是否還爆音。
