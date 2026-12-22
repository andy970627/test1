# 音訊時間倒退時循環時鐘凍結（A 級只讀，12月19日）

底：`support/1218-all`（PR 77）。行號以這條分支為準。只讀，沒改程式。

## 結論：不成立

同一個 game 底下，`index.html` 不會重建 AudioContext，所以傳給 `game.step(t)` 的音訊時間不會倒退，循環時鐘不會因此凍結。不升 B，不寫修法。

## 資料流

- 音訊環境 `actx` 整頁只建一次：`index.html` 第 2789 行宣告 `let actx = null`；建立點全部是 `if (!actx) actx = new AC()`（第 2798 行 makeAudio、第 3156 行載入自備音檔、第 3663 行校準）。整個檔案沒有 `actx.close()`，也沒有把 `actx` 設回 null。
- 聲音層（`audio`）會重建，但都用同一個 `actx`：`makeAudio` 第 2796–2821 行先 `audio.stop()` 再 `AudioMod.createAudio(actx, …)`。校準的聲音層（第 3670 行 `CAL.inst`）也用同一個 `actx`。
- 時間來源：主迴圈第 4195 行 `const t = audio.now()`，聲音層的 `now()` 是 `ctx.currentTime`（`audio.js` 第 3287 行）。`AudioContext.currentTime` 只會停（分頁休眠、suspended），不會倒退。
- `makeAudio` 只在兩處呼叫：`startFromTop` 第 3460 行（緊接著 `newGame` 建新的 game，新 game 的時鐘 `clockT` 從 null 開始，第一幀 `snapClock`）；`retryZone` 第 3799 行 `if (!actx) makeAudio(curT)`，`actx` 建過之後不會成立。
- `backToIntro`（第 6545 行）停掉聲音層但留著 `actx`（第 6544 行註解），下次開始照樣走 `startFromTop` → 新 game。

## 規則端行為（給以後參考）

`risset.js` `advanceClock`（第 1830 行起）：`el = t − clockT`，`el <= 0` 直接 return，`clockT` 不更新。所以「如果」同一個 game 收到比之前小的時間，相位會停在原地，直到時間追過舊的 `clockT` 才再走。目前畫面層不會送這種時間。

## 以後要注意

如果將來改成「回開場時 `actx.close()`、下一局重建」或「同一局換音訊環境」，而 game 沒跟著重建，就會碰到這個凍結。那時可以在 `advanceClock` 加一條：`t` 比 `clockT` 小超過 1 秒就 `snapClock(t)` 重新對齊（屬規則修改，要先寫會失敗的測試）。
