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
