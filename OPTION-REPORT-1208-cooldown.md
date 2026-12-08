# 選項：降雷後冷卻 8 秒（12/08，作者未定案，不合併）

分支 `api/cave-1208-cooldown`，從 `api/cave-1208`（`d0ab1d1`）開出。只是給作者比較的選項，沒有合併到任何分支。

背景：12/08 死因分析（`~/.claude/orchestration/api-runs/cave-deathcause-1208.md`，覆核 `cave-deathcause-1208-verify.md`）指出，#2 的雷鳴定身讓「正面出手」的主要死因從「摸到」變成「撞上」，主因是機器人去撿巨人腳邊的石子；規則方案裡只有「降雷後冷卻」明顯把死因拉回「摸到」。這個分支把它做進 Core、遊戲端與模擬器。機器人撿石邏輯沒動（另一個問題）。

## 提交

| 提交 | 內容 |
|---|---|
| `41fc874` | A：Core 規則＋遊戲端接事件＋Core 測試 |
| `a2f0330` | B：NightSim 同步規則＋測試＋`docs/playtest/sim-report-cooldown-option.md` |
| （本檔所在提交） | 這份報告 |

## 規則與做法

**一般命中規則（沒改，冷卻中照用）**：打中巨人先用 `ZeusLaw.Judge` 判定。剛聽到你（3 秒內）而且正循著你的聲音找（Investigate／Search／Throw 且目標是你的聲音），或他正在僵直中 → 正面；守石中、超過 3 秒沒聽到你、禱告／吃人／聆聽／守石狀態、雷鳴驅動中（#2）→ 偷襲。正面：巨人僵直 2.5 秒、之後去查來襲方向，遊戲端 `Favor.OnFair()` 可贖回眷顧。偷襲：降雷（有跟隨者就劈死一個，沒有就巨石滑回）、雷鳴定身 2.5 秒後衝向你出手的位置、失去眷顧。雷鳴過場（2.5 秒）中的命中不判定。

**加的冷卻**：降雷後 8 秒內再打中巨人，宙斯法則照常判定：

- 判正面 → 照一般的正面出手處理（僵直、可贖回）。
- 判偷襲 → **不降雷**；巨人照原本的定身或衝刺（不僵直、不換目標），同伴、巨石、眷顧都不變；發出事件 `ZeusThunder.ThunderCooldownHit`。
- 冷卻從真正降雷那一刻算起（2.5 秒過場在內），冷卻中的命中不延長冷卻；下一記真正的雷重新起算；換夜清掉。

**程式**：

- `Assets/Odyssey/Core/ZeusLaw.cs`：`ThunderCooldownSeconds = 8f`（唯一一處常數）、新列舉 `ZeusHitOutcome { Fair, Ambush, CooldownHit }`。
- `Assets/Odyssey/Core/ZeusThunder.cs`：建構子可帶冷卻秒數（預設取上面的常數）、`Strike(followers, now)` 記降雷時間、`InCooldown(now)`、`Resolve(verdict, now)`（冷卻中把偷襲轉成 `CooldownHit` 並發事件）、`ThunderCooldownHit` 事件。舊的 `Strike(followers)` 保留（不啟動冷卻）。
- `Assets/Odyssey/Echo/BlindGameLoop.Zeus.cs`：`OnCyclopsHit` 正面之後接 `Thunder.Resolve(verdict, Time.time)`，`CooldownHit` 就直接 return；`Ambush` 改用 `Strike(…, Time.time)`；`InitZeus` 訂閱事件到 `OnThunderCooldownHit()`，**內容刻意留空**，回饋音效由作者決定。
- `tools/NightSim`：`Night.Sling` 用同一個 `Resolve`；`SimConfig.ThunderCooldown`、命令列 `--thunder-cooldown 秒`；報告加冷卻說明與「冷卻中命中」欄。

## 數字對照（正面出手，200 場 × 種子 1、2、3）

完整表格見 `docs/playtest/sim-report-cooldown-option.md`；`sim-report.md`（現行規則）沒動。

| 難度 | 整場逃出 | 失敗時撞上 | 偷襲 | 冷卻中命中 | 雷殛死的同伴 |
|---|---|---|---|---|---|
| 熟悉 | 60% → 65% | 66% → 29% | 3379 → 2223 | 1100 | 1565 → 1309 |
| 普通 | 19% → 20% | 67% → 44% | 3247 → 2220 | 1110 | 1469 → 1242 |
| 困難 | 4% → 3% | 69% → 60% | 1493 → 1054 | 462 | 660 → 575 |

- 其他 6 種策略不用彈弓打巨人，數字完全不變。每夜失去同伴幾乎不變（0.92→0.91、0.85→0.85、0.73→0.73）。
- 核對：冷卻設 0 跑出的報告跟 `d0ab1d1` 逐行相同（只多說明行與全 0 的新欄）；三個種子的加總跟分析者實驗碼的方案 2 完全相同。
- 代價：冷卻中命中目前完全沒反應，玩家會覺得「打中了卻什麼都沒發生」，要靠回饋音效讓人聽懂。困難仍有六成撞上，那是正面命中僵直後撿腳邊石子，要另外處理。

## 作者要關掉或改秒數

- **改秒數或關掉**：改 `Assets/Odyssey/Core/ZeusLaw.cs` 的 `ThunderCooldownSeconds`（例如 15f；**0f＝關掉**，每次偷襲都降雷，等於現行規則）。遊戲與模擬器都從這裡取值，不必改別處。
- **只在模擬器試別的秒數**：`dotnet run -c Release --project tools/NightSim -- --thunder-cooldown 15 --seed 1 --out <檔名>`（不加 `--out` 會覆寫 `docs/playtest/sim-report.md`）。分析者試過 15 秒，結果跟 8 秒幾乎一樣。
- **接回饋音效**：寫在 `BlindGameLoop.Zeus.cs` 的 `OnThunderCooldownHit()`（例如在巨人位置播一聲悶響或遠雷低鳴）。
- **整個不要**：不合併這個分支即可；它沒有動到其他分支。

## 測試

- Core：新增 `Assets/Odyssey/Tests/Editor/ZeusThunderCooldownTests.cs` 12 項（預設 8 秒來自常數、未降雷前照常偷襲、冷卻中不降雷且發事件、滿 8 秒恢復、正面照舊不發事件、命中不延長冷卻、下一記雷重新起算、0 秒關掉、自訂秒數、換夜清掉、帶時間的 Strike 照亮與懲罰規則不變、跟巨人大腦一起跑：衝刺中命中後巨人仍衝刺、眷顧不變）。修前（只有 API、行為不變的替身）6 項失敗；修後通過。
- NightSim：`tools/NightSimTests/NightRuleParityTests.cs` 新增 1 項（雷鳴後衝刺中再打中：冷卻 8 秒只記冷卻中命中、巨人不僵直；同種子冷卻 0 再降雷、再定身）。修前失敗（又降了一次雷）；修後通過。
- 全部：Core＋NightSim 測試在 NUnit 替身下（做法同 FIX-REPORT-1208.md 的 #5、#3 段，這次的替身專案複製在 `scratchpad/cave-cooldown-check/sim`）**385 過、0 失敗**；另用 `-p:LangVersion=9` 編過一次，確認 Core、測試、模擬器沒用到 C# 9 以後的語法。`dotnet build tools/NightSim` 0 錯誤。
- **沒驗證的**：Unity 沒法在這台編譯，`BlindGameLoop.Zeus.cs` 的改動只靠程式審查（改動只有一個事件訂閱、一個 if、一個空方法、`Strike` 多帶 `Time.time`）。NUnit 正式版（`dotnet test`）沒跑（沒有 NUnit 套件，照規定不下載）。
