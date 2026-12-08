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

## #3 審查 B 段追修（`d437116`）

審查（`review-1208-batch2.md` B 段）對 `3464826` 指出的問題與處理：

**問題 1（會出錯）**：`LoopFailScreen.Submit` 先把請求設成 `Current` 再 `StartCoroutine`。物件被停用但 `Instance` 還在（`Instance` 只在 `OnDestroy` 清）時協程起不來，`Current` 永遠不會 `Finish`，`IsPlaying` 永遠 true，之後所有轉場只排隊不播，`CanPause` 也永遠 false。
**修法**：`TransitionQueue.Submit(request, canPlay)`：不能播時不設 `Current`、回新的 `Unavailable`，並清掉殘留的 `Current`／排隊。`LoopFailScreen` 用 `isActiveAndEnabled` 當 `canPlay`，`Unavailable` 就同步跑 `onBlackout`、`onComplete`。另外 `StartRun` 包住 `StartCoroutine`：丟例外或回傳 null 都清空佇列、改同步跑，播完接下一段時也走這條。

**問題 2（會出錯）**：`3464826` 刪掉了 `BlindGameLoop.Show()`「畫面不可用時同步跑回呼」的保險。
**修法**：`LoopFailScreen` 新增 `CanPlay`；`Show()` 與 `BlindGameLoop.QuickFade()` 改成 `Instance != null && Instance.CanPlay` 才交給畫面，否則同步跑回呼。播放中仍照 #3 排隊（不恢復舊的「播放中就同步跑」，那正是 #3 要修的）。註：`Show()` 目前沒有呼叫端，實際走的是 `QuickFade()`（`:817` 岸邊、`:909` 結局）。

**問題 3（小問題）**：去重用委派相等。查證後的實際範圍：委派相等＝同目標同方法，所以方法群組、只用到 `this` 的 lambda 每次建的委派都相等，去重有效（例：`:817` 的 `QuickFade(SetupShore, () => { ... })` 兩個回呼都屬這類）；捕獲區域變數的 lambda 每次是新閉包，永遠不相等（例：`:909` 的 `() => EndRun(endTitle, endSubtitle)`）。**沒改成用穩定的鍵去重**：只用請求種類當鍵會把岸邊與結局兩個不同的 QuickFade 當成同一個、吞掉結局；要呼叫端自帶鍵則要改呼叫端，也會擴大第 4 點的窗口。維持現狀，限制寫進 `TransitionRequest` 的註解，並加測試固定這個行為。

**第 4 點（需作者判斷，沒改）**：去重也會比對「正在播」的那一次，包含已過全黑、正在淡回的階段。這時送來完全相同的請求（例如淡回途中又死一次，`onBlackout` 是重置）會被丟掉，重置不會再跑；修前是「播完再完整播一次」。要不要改成「過了全黑就不再拿 `Current` 比對」，請作者決定。

**測試**：
- Core：`TransitionQueueTests` 新增 6 項（不能播時不設 `Current`、之後能正常開始、殘留狀態被清掉不卡死、不能播時不當重複；去重範圍兩項：方法群組／只用 `this` 的 lambda 會去重，捕獲區域變數的不會）。修前：新 API 不存在，編譯失敗（`cave-1208-check/pre-fix-3b.log`）。修後：Core＋NightSim 測試在 NUnit 替身下 **372 過、0 失敗**（`cave-1208-check/post-fix-3b.log`）。`dotnet build tools/NightSim` 0 錯誤。
- LoopFailScreen（MonoBehaviour，NUnit 替身跑不到）：用替身 Unity 型別把 `TransitionQueue.cs`、`LoopFailScreen.cs` 原樣編起來模擬（`scratchpad/cave-1208-lfs2`，替身的 `StartCoroutine` 在未作用中時跟 Unity 一樣失敗）。**修前（`3464826` 的兩個檔）9 項失敗後崩潰**：停用中送請求丟例外、回呼沒跑、`IsPlaying` 卡在 true，重新啟用後的轉場也只排隊不播（`pre-fix.log`）。**修後 13 項全過**，包含 #3 原本的排隊順序與去重不變（`post-fix.log`）。
- `BlindGameLoop.cs` 只能靠程式審查：檔案依賴整套 Unity 場景物件，替身編不起來。

**沒驗證到**：三個 Unity 檔都沒經過 Unity 編譯。Unity 在物件未作用中時 `StartCoroutine` 是丟例外還是記錯誤並回 null，兩種情況都處理了，但沒在實機確認。播完接下一段時若 `StartCoroutine` 失敗，後面還在排隊的請求會跟著清掉、不補跑回呼（跟 `OnDisable` 一致）。

## 人工編譯審查小問題追修（F2、F3、F5）

依 `review-1208-cave-unity.md` 的發現修了三個小問題，F1、F4、F6 沒動。

**改了什麼**：
- **F2**（`Assets/UI/LoopFail/Editor/LoopFailScreenBuilder.cs` 的 `FillMissingDefaults`）：先取中文字型，再決定要不要開 prefab。取不到字型時不算要補；標題也不缺就直接 return，不再每次重存 prefab。紀錄只寫真的補上的項目（`fillTitle`／`fillFont`），兩樣都沒補上也不存檔。`EnsureCjkFontAsset` 的兩則警告改成實話：找不到哪個檔（或讀得到但建不出 TMP 字型）、prefab 的 cjkFont 維持空的、執行期改用 `OdysseyFonts.Cjk`，以及怎麼補（放回 `NotoSansTC-Regular.otf`、或用 Font Asset Creator 手動建到 `NotoSansTC-Regular SDF.asset`，再跑一次「Odyssey/UI/Create Loop Fail Screen」）。
- **F3**（同檔）：三個 `SerializedObject` 都會 Dispose：`FillMissingDefaults` 讀既有 prefab 的那個用 `using (...) { }` 區塊、改 prefab 內容的那個用 `using var`、`BuildPrefab` 的那個用 `using` 區塊，在 `DestroyImmediate(root)` 之前就釋放。
- **F5**：`ZeusThunderRedeemTests.cs.meta` 補成同資料夾 `BoulderMilestonesTests.cs.meta` 的完整 MonoImporter 格式，guid 沿用 `371b779c6e994f4cb8b7ea930293e9db`（全 Assets 只出現一次）。

**為何沒法實測**：Builder 是 Editor 腳本，要 Unity 編輯器才能編譯和執行，這台 Mac 沒有 Unity；CI 推到非 main 分支也會跳過 Unity 工作。能做的檢查：
- 逐行對過 Unity API：`SerializedObject` 實作 `IDisposable`；其餘呼叫（`PrefabUtility.LoadPrefabContents`／`SaveAsPrefabAsset`／`UnloadPrefabContents`、`AssetDatabase`、`TMP_FontAsset.CreateFontAsset`）都是原本就在用的，簽章沒變。
- C# 9：用到的只有 `using` 區塊、`using var`（C# 8）、`is` 型別模式、條件運算子配 `null`。另外用替身 Unity 型別把 Builder 原檔以 `LangVersion 9.0` 編譯，0 錯誤（`scratchpad/builder-check`）。這只證明語法和型別解析沒問題，不代表在 Unity 裡的行為正確。
- 沒受影響：`dotnet build tools/NightSim` 0 錯誤；Core＋NightSim 測試在 NUnit 替身下 **372 過、0 失敗**（`cave-1208-check/post-fix-f2f3f5.log`），跟上一輪相同。

**F1 待作者決定（沒改）**：CI 的 WebGL 建置會走 `EnsurePrefab` → `FillMissingDefaults`，prefab 的 cjkFont 是空的、字型資產也沒 commit，所以每次批次建置都會現場建 TMP 字型並改寫 prefab。兩條路請作者選：① 在恩PC 的 Unity 跑一次「Odyssey/UI/Create Loop Fail Screen」，把產生的 `NotoSansTC-Regular SDF.asset` 和 prefab 一起 commit；② 在 `FillMissingDefaults` 開頭加 `if (Application.isBatchMode) return;`，CI 不動資產，網頁版繼續用執行期的 `OdysseyFonts.Cjk`。
