# 修正報告 2026-12-08：雙盲洞穴 #2（雷罰定身後補打贖回眷顧）

分支 `api/cave-1208`，從 `api/cave-fix-1206` 的 `987fccf` 切出。修正提交：`d16df40`。

## 問題

偷襲後，巨人被雷鳴定身 2.5 秒（`CyclopsBrain.StaggerSeconds`），遊戲端的命中防護（`thunderFrozenUntil`）也剛好 2.5 秒。定身一結束，舊程式把它當普通僵直處理：聽見計時（`SecondsSinceHeardPlayer`，宙斯法則用來判斷「剛聽到你」的秒數）歸零、目標設成玩家聲音、轉去追查。所以玩家完全不出聲，補打一下就被判正面（Fair），雅典娜的眷顧被贖回。

複核補充：過場協程呼叫 `Charge` 和定身結束是同一幀的兩件事，誰先跑不一定。定身先結束：一定有窗口；衝刺先到：玩家完全不出聲時仍判偷襲，但衝刺途中只要出一點聲（例如彈弓空扣、弓弦聲）就判正面。兩條路徑都要修。

作者決定：這不算正常玩法，雷罰／定身剛結束的那段不能算「聽見你」，偷襲後補打不能贖回。

## 改了什麼

| 檔案 | 改動 |
|---|---|
| `Assets/Odyssey/Core/CyclopsBrain.cs` | 新增 `ThunderStun(playerAt)`：跟僵直一樣不動、聽不到，但結束時**不歸零聽見計時**，直接 `Charge` 衝向雷鳴時玩家站的地方。新增 `ThunderDriven` 旗標：定身與之後的衝刺期間為 true；衝刺摸索完、換目標（例如聽到巨石）、丟石、吃人、遊走、被正面打中的僵直、`Reset` 都會清掉。外部再呼叫 `Charge` 不會清旗標，所以兩種先後順序最後狀態相同。 |
| `Assets/Odyssey/Core/ZeusLaw.cs` | `Judge` 多一個 `thunderDriven` 參數（原本五個參數的版本保留），雷鳴驅動中一律判偷襲（Ambush）；新增 `Judge(brain, lawOn)`，直接從巨人讀所有欄位，遊戲端不會漏傳旗標。法則關閉時照舊一律 Fair。 |
| `Assets/Odyssey/Echo/BlindGameLoop.Zeus.cs` | 偷襲改呼叫 `ThunderStun`（原本是 `Stagger`）；命中判定改用 `ZeusLaw.Judge(brain, Flags.ZeusLaw)`。過場內不判定（`thunderFrozenUntil`）與過場後的 `ChargeAfterThunder` 協程都保留；協程晚到時只是重設同一個衝刺目標。 |
| `Assets/Odyssey/Tests/Editor/ZeusThunderRedeemTests.cs`（新，含 `.meta`） | 10 條回歸測試，見下表。 |
| `Assets/Odyssey/Tests/Editor/ZeusLawTests.cs` | 加 4 條：雷鳴驅動中的追查、僵直判偷襲；法則關閉仍 Fair；旗標 false 時跟以前一樣。 |

**規則上的取捨（請作者知道）**：衝刺途中就算玩家出聲、巨人也確實聽見（聽見計時照樣歸零，追殺配樂照舊），命中仍判偷襲。理由：衝刺的目標是雷鳴時你站的地方，他不會因為你的聲音換目標，所以不算「循著你的聲音而來」。因為判的是偷襲，衝刺中打他會**再降一次雷**（這跟修前「衝刺先到、玩家不出聲」那條路徑的結果一樣）。衝刺摸索完就回到一般規則：之後出聲讓他循聲而來，正面出手照樣能贖回（有測試鎖住）。如果作者希望衝刺中出手「不判定」而不是「判偷襲」，要另外改遊戲端。

## 回歸測試（ZeusThunderRedeemTests）

| 測試 | 驗什麼 | 修前 | 修後 |
|---|---|---|---|
| StunEndsBeforeCharge_SilentFollowUpHit_DoesNotRedeem | 定身先結束、協程晚到，不出聲補打 | 失敗（判 Fair、贖回） | 通過 |
| ChargeBeforeStunEnds_SilentFollowUpHit_DoesNotRedeem | 衝刺先到，不出聲補打 | 通過（本來就判偷襲，留作守門） | 通過 |
| StunEndsBeforeCharge_SoundDuringCharge_StillDoesNotRedeem | 定身先結束，衝刺中出聲再補打 | 失敗 | 通過 |
| ChargeBeforeStunEnds_SoundDuringCharge_StillDoesNotRedeem | 衝刺先到，衝刺中出聲再補打 | 失敗 | 通過 |
| ThunderStunEnd_DoesNotCountAsHearingYou | 定身結束不歸零聽見計時 | 失敗 | 通過 |
| ThunderStunEnd_ChargesByItself_SameAsCoroutine | 定身先結束時自己就衝刺，跟協程先到的狀態一樣 | 失敗 | 通過 |
| DuringThunderStun_HitIsNotFair | Core 層也不把雷鳴定身判正面 | 通過 | 通過 |
| AfterChargeEnds_HeardAgain_FairHitCanRedeem | 衝刺結束後真的循聲而來，正面出手照樣贖回 | 通過 | 通過 |
| NormalStagger_ClearsThunderDriven／Reset_ClearsThunderDriven | 旗標會清掉 | 通過 | 通過 |

## 驗證方式與結果

這台 Mac 有 dotnet 10，但沒有 NUnit 套件，照規定不安裝。做法：

1. 在 scratchpad 寫一個最小的 NUnit 替身（`[Test]`、`[TestCase]`、`[SetUp]`、`Assert`、`StringAssert` 這些 repo 測試用到的部分）和反射執行器，把 `Assets/Odyssey/Core/**/*.cs` 與 `Assets/Odyssey/Tests/Editor/**/*.cs` **原樣**編成主控台程式執行。位置：`/private/tmp/claude-501/s/420346347573/scratchpad/cave-1208-check`（`check.csproj`、`NUnitShim.cs`、`Runner.cs`）。
2. 基準：`987fccf` 原本的 Core 與測試 → **332 項全過**（確認替身能跑）。
3. 修前：`987fccf` 的 Core 加上不改行為的替身 API（`ThunderStun` 等於原本的 `Stagger`、`ThunderDriven` 永遠 false、`Judge(brain)` 走原本五個參數的版本，也就是 987fccf 遊戲端實際的流程），配新測試 → **339 過、7 失敗**（上表 5 條＋ZeusLawTests 2 條），紀錄 `pre-fix.log`。
4. 修後：本分支 → **346 項全過、0 失敗**，紀錄 `post-fix.log`。
5. `dotnet build tools/NightSim` 可編譯（0 個錯誤），新增的是多載，舊呼叫不受影響。

## 沒驗證到的部分

- **NUnit 版未在 Mac 執行**：`dotnet test tools/CoreTests` 要在有 NUnit／Microsoft.NET.Test.Sdk 套件的機器跑。替身只實作 repo 用到的 Assert，語意跟 NUnit 可能有細微差異（例如數值比較）。
- **Unity 編譯與實機都沒驗證**：`BlindGameLoop.Zeus.cs` 的改動只有兩行呼叫，沒經過 Unity 編譯；偷襲 → 過場 → 衝刺 → 補打的實際手感與過場畫面要在 Unity 試一次。
- **新測試檔的 `.meta` 是手寫的**（隨機 guid），Unity 打開後若重產也沒關係。
- **NightSim 沒改**：模擬的偷襲仍直接 `Charge`、沒有定身（總表 #5②，不在這次範圍），所以模擬數字不反映這次修正。

## 提交

- `d16df40` 修正 #2：雷罰定身後補打不能被判正面、贖回眷顧
- 本報告另一個提交（見 `git log`）

---

# #3、#4 修正（2026-12-08 續）

## #3 重疊的黑幕轉場（`3464826`）

**問題**：`LoopFailScreen.Defer` 在全黑階段直接在呼叫端堆疊裡跑第二個 `onBlackout`；淡黑／全黑階段只併回呼、丟掉第二則文字；沒有去重。`BlindGameLoop.Show()` 在轉場中根本不進 `Defer`，畫面還沒黑就同步跑回呼。

**改法**：
- 新增 `Assets/Odyssey/Core/TransitionQueue.cs`（`TransitionQueue`、`TransitionRequest`，不碰 Unity）：一次只播一個；播放中收到的請求排到後面，依序完整播放，回呼在它自己那次畫面全黑時才跑，文字跟著請求走。跟正在播或已排隊的請求完全相同（種類、文字、速度、兩個回呼都是同一個委派）就丟掉；回呼不同就不算相同，重置不會被吞。
- `LoopFailScreen` 改用這個排隊（拿掉 `Defer` 與 `Stage`），收尾先取下一個再跑 `onComplete`，`onComplete` 裡再要轉場不會卡住；`OnDisable` 清空排隊、不補跑回呼（跟原本一樣）。
- `BlindGameLoop.Show()` 有 `LoopFailScreen` 時一律交給 `ShowMessage` 排隊，不再同步跑回呼。
- 語意變化：原本「淡黑中又來一個請求 → 回呼併進這次黑場」改成「排到後面再黑一次」。呼叫端（`:817`、`:909`）有 phase／`onShore` 守門，實際很少重疊。

**測試**：`Assets/Odyssey/Tests/Editor/TransitionQueueTests.cs` 12 項（排隊不同步跑回呼、文字保留、依序、去重三種、回呼或文字或速度不同不算重複、`onComplete` 裡再要轉場、Clear）。
- 修前：測試檔先寫，Core 沒有這兩個型別 → 編譯失敗（紅）。
- 修後：Core 全部測試在 NUnit 替身下 **358 過、0 失敗**（`cave-1208-check/post-fix-3.log`）。
- 另外用替身 Unity 型別（`scratchpad/cave-1208-lfs`）把 `LoopFailScreen.cs` 編過並模擬：連送 A、B、A（不同 onComplete）、QuickFade×2（相同）→ 呼叫當下 0 個回呼執行；之後依序 `A黑:A | A完 | B黑:B | B完 | A黑:A | A完 | Q完`，相同的 QuickFade 只播一次，播完 `IsPlaying=false`。

## #4 失敗畫面 prefab（`c066e83`）

- `Odyssey/UI/Create Loop Fail Screen` 改用 `EnsurePrefab()`，已有 prefab 不再被 `BuildPrefab()` 覆寫。
- `EnsurePrefab()` 遇到既有 prefab 只補空欄位：標題空白補「被吹回島上」、`cjkFont` 沒指定就補；其他欄位不動。新建的 prefab 也帶這兩個值。
- `cjkFont` 用專案內附的 `Assets/Odyssey/Resources/Fonts/NotoSansTC-Regular.otf` 建動態 TMP 字型，存在 `Assets/UI/LoopFail/NotoSansTC-Regular SDF.asset`（字圖與材質存成子資產）。
- 既有 `LoopFailScreen.prefab` 的 TitleText 直接補上「被吹回島上」（YAML 改一行）。

## 這兩項沒驗證到的部分（需要在 Unity 開專案確認）

- **Unity 編譯沒跑**：`LoopFailScreen.cs`、`BlindGameLoop.cs`、`LoopFailScreenBuilder.cs` 都沒經過 Unity 編譯；Builder 用到的 `TMP_FontAsset.CreateFontAsset(Font, 90, 9, GlyphRenderMode.SDFAA, 1024, 1024, AtlasPopulationMode.Dynamic, true)` 多載是照 ugui 2.0 寫的，要確認存在。
- **字型資產還沒產生**：要在 Unity 執行一次 `Odyssey/UI/Create Loop Fail Screen`（或建試玩場景的選單，它也走 `EnsurePrefab()`），才會建 `NotoSansTC-Regular SDF.asset` 並填進 prefab 的 `cjkFont`，產生的檔案要提交。
- **實機**：轉場重疊時「黑兩次」的觀感、結局字幕與岸邊轉場的順序，要在 Unity 試一次；WebGL 動態字型未實機驗證。
- 新檔的 `.meta` 是手寫的（隨機 guid）。

## 提交

- `3464826` 修正 #3
- `c066e83` 修正 #4
- 本段報告另一個提交（見 `git log`）

## #5 NightSim 與遊戲規則落差（`d63db36`）

核對（`verify-1208-cave-town-garden.md`）成立的兩點已修；「DecoyMemory 每夜重建」不成立（遊戲端 `ResetNight` 也每夜 `Decoys.Reset()`），沒動。

**改法**（`tools/NightSim/Sim/Night.cs`）：
- 偷襲：原本 `Brain.Charge(Player)` 直接衝刺，改成 `Brain.ThunderStun(Player)`，跟本分支 #2 改過的遊戲端一致：定身 2.5 秒、聽不到；結束時不歸零聽見計時、直接衝向偷襲時的位置；定身與衝刺期間 `ThunderDriven`。命中判定改用 `ZeusLaw.Judge(Brain, true)`，雷鳴驅動中一律判偷襲。
- 雷鳴過場中（偷襲後 2.5 秒）打中巨人不判定，對齊遊戲端 `thunderFrozenUntil`；石子落在巨人腳邊。
- 喘氣：原本 `helperPant += dt / helpers` 共用一個計時（4 人約 2.08 倍速）、只在玩家旁發一聲；改成 `SimCrew.PantTimer` 每人各自計時，滿 2 秒在自己的位置喘一聲（`CrewLine.cs:170-177`），4 人＝每 2 秒 4 聲。離開助推不歸零，跟遊戲一樣。
- 新增 `Night.Emitted` 事件，測試用來數聲音。

**測試**：`tools/NightSimTests/NightRuleParityTests.cs` 4 項（偷襲先定身、定身中不動、結束後衝刺仍是雷鳴驅動且不算聽見；過場中命中不判定；4 位助推者 2 秒各喘一聲且位置各自不同；1 位助推者每 2 秒一聲）。
- 修前：3 項失敗（巨人直接 Investigate 衝刺；過場中補打又判一次偷襲；4 人 2 秒只喘 2 聲）。`cave-1208-check/pre-fix-5.log`
- 修後：Core 全部測試＋NightSim 測試在 NUnit 替身下 **366 過、0 失敗**（`cave-1208-check/post-fix-5.log`，專案 `cave-1208-check/sim/check-sim.csproj`）。`dotnet build tools/NightSim` 0 錯誤。

**沒做的**：
- ~~`sim-report.md` 的數字沒有重跑~~ → 已於 46d7cef 重跑（`dotnet run -c Release --project tools/NightSim`，200 場、種子 1，兩次結果相同），見 `docs/playtest/sim-report.md` 開頭的新舊對照。勝率幾乎不變；正面出手的失敗死因從「摸到」大量轉成「撞上」，偷襲次數約增 50%。
- NUnit 版 `dotnet test tools/NightSimTests` 沒在 Mac 跑（NuGet 快取沒有 NUnit，照規則不下載）。
