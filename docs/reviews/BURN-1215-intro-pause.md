# BURN-1215 intro-pause：腹中第 1 步計時器在暫停時照跑

審查方式：只讀（A 級），基底 api/troy-1208 ea5fb1e。未改任何檔案。無頭瀏覽器重現沒有做（只走程式碼路徑），所以「畫面上暫停層與校準面板的上下蓋法」未實測。

## 結論：成立（程式碼路徑確認，計時器不理暫停）

## 程式碼路徑

1. 序結束後進腹中：`introAfterPrologue`（index.html 3311 起）→ `setIntroStep(1)`，並 `INTRO.timer = setTimeout(introTap, INTRO_LISTEN_MS)`（3317，4000 毫秒，用牆鐘計時）。
2. `pause()`（6139）只做：`paused = true`、顯示暫停層、`actx.suspend()`。**沒有清掉也沒有凍結 INTRO.timer**。
3. 4 秒到時 `introTap`（3319）執行。它的守衛只有 `!game || INTRO.step !== 1`，**沒有看 `paused`**（對照 3336 的 keydown 守衛有寫 `|| paused`，說明作者知道暫停要擋，漏了計時器）。
4. 於是在暫停畫面底下：`setIntroStep(2)` → `hintFadeOut` → `calibShowBelly()`（3375）：`unlockPointer()`、顯示校準面板、`calibDuck(true)`、`calibBegin()`。
5. `calibBegin`（3427 起）看到 `actx.state === 'suspended'`（剛被 pause 停的）會直接 `actx.resume()`，並用這個 actx 排 8 下校準鼓。結果：遊戲顯示暫停，聲音層卻恢復在跑；而 pause 的註解寫明「暫停＝音訊時鐘也停，規則的時間不會跳」，這個保證被破壞。玩家按空白鍵會被校準攔走（calibTap 不看 paused）。
6. 按「繼續」`resume()`（6147）時 actx 已在跑；game.step 隔了一段才恢復，音訊時鐘多走的時間會走 risset 的 CLOCK_MAX_GAP 大跳躍處理（risset.js 1590），循環相位被重排。

## 觸發方式（重現步驟）

1. 用 `?map=final`（STORY_ON 為真、INTRO_NEW 為真，沒帶 calib=0、mute=1）開頁，按開始，看完或略過序，進腹中，畫面出現「聽。」。
2. 在 4 秒內暫停：切走分頁（visibilitychange，6133）、或按 Esc 讓指標鎖解除（6061）。
3. 在暫停畫面停留超過 4 秒。
4. 預期（正確）：停在暫停；實際：校準面板（「跟著他敲。」）出現在暫停層底下或上面，聽得到校準鼓聲，鼓聲持續到校準結束，回來後第 2 步已經在進行或已結束。

自動化重現（建議，需無頭 Chrome、`--mute-audio`）：開頁後以 `TroyDebug.intro.step === 1` 為條件呼叫暫停（TroyDebug 無 pause，可用 `document.dispatchEvent(new Event('visibilitychange'))` 搭配 `Object.defineProperty(document,'hidden',{value:true})`），等 4.5 秒，讀 `TroyDebug.intro.step`（預期 1，實際 2）與 `TroyDebug.calib.open`（預期 false，實際 true）。我沒有跑這段。

## 同類風險（同一個模式，建議一起處理）

- 序的翻頁計時 `STORY.timer`（3512）、`hintTimer`（提示換字）、校準的 `CAL.poll`／`CAL.auto`（3447、3473）都是牆鐘計時器，pause 時也不停。校準 `CAL.auto` 若在暫停時到點，會 `calibClose(true)`。
- 序期間暫停：`storyNext` 自動換頁照走。

## 建議修法（交畫面角色，index.html 屬 C）

- 最小改法：`introTap` 開頭加 `if (paused) { INTRO.pendingTap = true; return; }`，`resume()` 末尾若 `INTRO.pendingTap && INTRO.step === 1` 就重新排一次（建議重排完整 4 秒，才有「聽」的時間）。
- 較根本：pause 時 `clearTimeout(INTRO.timer)` 並記下剩餘毫秒，resume 時重排；同法處理 STORY.timer、CAL.auto。
- 驗證：寫無頭測試，暫停 5 秒後確認 `intro.step` 仍為 1、`calib.open` 為 false；再 resume，確認 4 秒後才進第 2 步。

## 要作者判斷

- 暫停時序（prologue）要不要也一起停：影響 12/24 展示（短展示 `?map=demo` 的 STORY_ON 為 false，不走這條，所以此 bug 只在期末七段版 `?map=final` 出現）。
