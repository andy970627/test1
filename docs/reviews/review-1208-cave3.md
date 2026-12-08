# 審查：test1 洞穴 api/cave-1208 追修 d437116 + d0ab1d1（只讀）

結論：**通過**。B 段原問題（停用時佇列卡死、Show 失去保險）已修，找不到新的會出錯點；剩幾個小問題與一個仍待作者判斷的窗口。

## 驗證
- 借用 scratchpad 的 NUnit 替身（複製到 `scratchpad/rev3/sim`，未動作者目錄）對目前 worktree 重跑：Core＋NightSim「通過 372，失敗 0」，與報告一致。
- 替身 Unity 型別模擬（`scratchpad/rev3/lfs`，原樣編 TransitionQueue.cs＋LoopFailScreen.cs）：13 項全過、ALL PASS，含停用中送請求、StartCoroutine 丟例外、回 null、播完接下一段失敗、排隊順序與去重不變。
- 新測試是否修前失敗：6 項 TransitionQueue 測試有 4 項用到新的 `Submit(req, canPlay)`／`Unavailable`，修前是編譯失敗（pre-fix-3b.log），不是斷言失敗，算弱證據；語意上修前 `Submit(req)` 會回 Start 並設 Current，這 4 項確實會失敗。去重範圍 2 項是固定現況的測試，修前也會過（報告有說是「固定行為」）。真正的修前失敗證據來自 LoopFailScreen 替身（修前 9 項失敗後崩潰）。
- git status 乾淨，未改任何檔。

## 逐項檢查
1. 不能播時是否會留下 Current／卡住佇列
   - Submit：`queue.Submit(req, CanPlay)`，不能播回 Unavailable、不設 Current，並 Clear()，之後 RunNow 同步跑 onBlackout→onComplete。OK。
   - StartRun：StartCoroutine 丟例外（記錄後當 null）或回 null → `queue.Clear()` ＋ RunNow。Current 不殘留。OK。
   - 播完接下一段：改走 StartRun(next)，失敗同樣清空＋同步跑 next。條件仍含 `queue.Current == next && isActiveAndEnabled`，onComplete 中停用物件時 OnDisable 已清空，不會再開。OK。
   - Clear() 吞掉後面排隊請求的回呼：有，但只發生在兩種情況。(a) Submit 的 Unavailable：物件未作用中時 OnDisable 早已清空，殘留幾乎不可能，Clear 只是保險。(b) StartRun 失敗：isActiveAndEnabled 為 true 時 Unity 的 StartCoroutine 不會失敗，這條實務上近乎死路；若真發生，排在 next 之後的請求（例如結局的 QuickFade(EndRun)）回呼會被丟掉，不補跑。報告已承認這點。小問題，可接受；若想更穩，失敗時可把剩下的 pending 也同步跑（見建議）。
   - 與既有行為相同但值得知道：OnDisable 清空時，排隊中的請求（含結局 EndRun）回呼也不補跑，是 3464826 刻意的取捨，非此次引入。
2. 同步跑回呼的重入
   - RunNow 在呼叫端堆疊內依序 SafeInvoke(onBlackout)、SafeInvoke(onComplete)。回呼內再 Submit：物件仍不能播 → 再走 Unavailable → 再 RunNow，巢狀同步跑，內層在外層 onComplete 之前完成。這和沒有 LoopFailScreen 時 BlindGameLoop 的原保險完全一致；StartRun 失敗路徑先 Clear 再 RunNow，所以重入不會看到殘留 Current。只有回呼無條件再送出自己才會無限遞迴，原保險同樣有，不算新問題。SafeInvoke 吞例外，不會讓前一個回呼的例外擋住後一個。OK。
   - 能播時 onBlackout 內再 Submit：Queued 或 Duplicate，不同步，沒變。
3. Show()/QuickFade() 保險是否與原 BlindGameLoop 一致
   - Show：原本是「`Instance != null && !IsPlaying` 才交給畫面，否則同步跑」；現在是 `Instance != null && CanPlay`。條件有意改變：播放中不再同步（#3 要的排隊），畫面停用時同步（找回保險）。語意合理，不是逐字相同，報告也這樣寫。
   - QuickFade：原本只判 `Instance != null`，沒有停用保險；現在多了 CanPlay，屬新增的保護而非「照原本」。報告第 2 點說「照原本保險」對 Show 成立，對 QuickFade 是新增，不影響正確性。
   - BlindGameLoop 的 CanPlay 檢查與 LoopFailScreen.Submit 內的 CanPlay 判斷同一個屬性、同一影格，沒有檢查後狀態改變的空隙。
   - `Show()` 目前無呼叫端（grep 只有 QuickFade 在 :817、:909 使用），與報告相符。
4. Unity API 使用
   - `isActiveAndEnabled`（Behaviour 屬性）正確。`StartCoroutine(IEnumerator)` 回傳 `Coroutine`，未作用中的物件上 Unity 是記錄錯誤並回傳 null（舊版可能丟例外），兩種都處理；但因為先用 CanPlay 擋住，正常不會觸發 Unity 的錯誤訊息。`Debug.LogException`、`using System` 都在。
   - 小提醒：CanPlay 為 false 的時機包含 Awake 到 OnEnable 之間（Instance 在 Awake 設定）；此時送請求會同步跑回呼而不是播。實務上別的腳本很少在這個空隙呼叫，視為可接受。
   - 全部仍未經 Unity 編譯，替身只能保證語法與邏輯。

## 小問題與建議
- 去重窗口（原 B 段第 3 點／報告第 4 點）：仍未處理，維持待作者判斷。正在淡回階段送來相同請求（重置回呼）會被丟掉。這次沒有惡化。
- 4 項「不能播」測試對修前是編譯失敗而非斷言失敗；若要更有說服力，可補一個只用舊 API 就能失敗的測試（例如連續 Submit 後驗證 Busy），不必要。
- 可選強化：StartRun 失敗時把剩下 pending 也依序同步跑，而不是丟掉，避免結局被吞。實務上近乎不會發生，不建議為此加複雜度。
- 測試檔 `TransitionQueueTests.cs` 新區段上一個測試的右大括號後少一行空行，純排版。

## 風險
低。改動面小（TransitionQueue 加多載與列舉值、LoopFailScreen 提交路徑、BlindGameLoop 兩處條件）。需在 Unity 編譯並手動確認：停用 LoopFailScreen 後死亡／結局流程能走完。
