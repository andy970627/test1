# 審查：api/cave-1208-cooldown（降雷後冷卻 8 秒選項）

審查範圍：41fc874、a2f0330、d79b7cb（worktree cave-1208o，HEAD d79b7cb）。只讀；建置與測試輸出都放 scratchpad `rev-cooldown/`，repo 沒動（git status 乾淨）。

## 結論：通過，可當選項給作者比較。沒有擋合併的問題，5 點小提醒。

## 實跑結果
- Core＋NightSim 測試（NUnit 替身，加 `-p:LangVersion=9`）：385 過、0 失敗；C# 9 可編。
- `dotnet build tools/NightSim`：0 錯誤。
- `--thunder-cooldown 0`（種子 1、200 場）對 `d0ab1d1` 的 sim-report.md：只差新加的說明行與全 0 的「冷卻中命中」欄，其餘數字逐行相同 → 設 0 完全等於現行。
- 預設 8 秒的輸出與 `docs/playtest/sim-report-cooldown-option.md` 附錄逐行相同（標題降級除外），報告數字可重現。
- 修前失敗：pre-fix 紀錄 Core 6 項失敗（其餘 6 項在行為不變的替身下本來就過，屬預期）、NightSim 1 項失敗（「又降了一次雷」）。新測試確實咬得住規則。

## 與宙斯法則其他規則是否一致
- 順序正確：`thunderFrozenUntil` 過場閘門 → `Judge` → Fair 先處理（僵直、`Favor.OnFair()` 可贖回）→ 才 `Resolve`。冷卻只攔「判偷襲」，所以冷卻中的正面出手與贖回完全不受影響。
- 冷卻中偷襲不降雷：不扣同伴、不推巨石、`Favor.OnAmbush()` 不呼叫（眷顧不變、`EverAmbushed` 不設）、巨人不重新定身，維持原本衝刺。與報告「巨人同伴眷顧不變」的描述一致。
- 偷襲來源不只衝刺中：冷卻 8 秒內若巨人已回到禱告／吃人／守石，打中他一樣免罰。這是設計的副作用（報告只講衝刺中），作者要知道；若不想要，可改成只對 `brain.ThunderDriven` 的偷襲免雷。
- `ShoreAmbush`（岸邊射睡著的巨人）不走 Resolve、也不啟動冷卻，與「冷卻只計真正降雷」一致，不衝突。
- `BlindGameLoop.Playtest.cs:42` 直接呼叫 `Ambush()`，會啟動冷卻，可接受（測試驅動）。

## 時間來源
- 遊戲端：`Time.time`（受 timeScale 影響）。`Pause()` 設 timeScale=0，冷卻跟 `thunderFrozenUntil`、`WaitForSeconds` 一起凍結，暫停不會偷吃冷卻。
- 雷鳴過場不改 timeScale，冷卻從降雷那一刻算起、含 2.5 秒過場，與模擬器（`Night.Time` 同一時刻 `Strike(followers, Time)`）一致；兩邊都是「滿 8 秒才結束」（`now - last < cooldown`）。
- 換夜：`ResetNight → ZeusNewNight → Thunder.NewNight()` 清 `struckWithTime`，`Time.time` 跨夜不歸零也沒影響。
- 小提醒：舊的 `Strike(int)` 不帶時間，若同一夜先帶時間降過雷再呼叫它，`lastStrikeAt` 會是舊值。目前沒有呼叫端這樣用（遊戲端只走帶時間版），僅 Core 測試使用，風險低。

## Unity API／事件
- 只用到 `Time.time`、`System.Action`；`using System;` 與 `Math.Max` 在 Core（非 Unity 組件）沒問題。`new()` 目標型別推斷屬 C# 9，原本就有。
- 事件：`InitZeus` 訂閱 `Thunder.ThunderCooldownHit`，`Thunder` 是 BlindGameLoop 自己的 `{ get; } = new()` 實例，與訂閱者同生命週期，不會洩漏。`OnDestroy` 只退訂 static `CyclopsHits.Hit`（原本如此）。該檔沒有 OnDisable／OnEnable 成對訂閱。建議（非必要）在 `OnDestroy` 補 `Thunder.ThunderCooldownHit -= OnThunderCooldownHit;` 求對稱，之後作者在回饋音效裡碰 static 物件時才不會踩到。
- `OnThunderCooldownHit` 目前是空方法；玩家聽不到任何回饋，這是報告已寫明的待作者決定項。

## 沒驗證
- `BlindGameLoop.Zeus.cs` 沒法在這台 Unity 編譯，只靠程式審查（改動只有一個訂閱、一個 if、`Strike` 多帶 `Time.time`），看起來正確。
- NUnit 正式版沒跑（沒有套件，不下載）；替身語意與 NUnit 可能有細微差異。
