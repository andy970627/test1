# test1 api/cave-1208：Unity C# 人工編譯審查（只讀）

- 審查日期：2026-12-08
- 分支／worktree：`api/cave-1208` @ d0ab1d1（`~/Projects/api-wt/cave-1208`），基底 cave-fix 987fccf
- 環境：Unity 6000.3.14f1（C# 9）、`apiCompatibilityLevel: 6`（.NET Standard 2.1）、`com.unity.ugui 2.0.0`（內含 TextMeshPro，manifest 沒有另外的 TMP 套件）、`com.unity.test-framework 1.6.0`
- 做法：逐檔讀 diff 跟周圍程式，對照 asmdef、套件版本、ugui 2.0 的 TMP API 文件，查 GitHub CI。沒有改檔、沒有 commit。

## 結論
**沒找到會讓 Unity 編譯失敗的地方，也沒找到執行期一定會出錯的地方。** 編譯這部分我有把握：Core 和測試在 CI 上實際編譯過、測試全過；Unity 那邊的檔案是人工檢查的，把握程度中高。
要注意的有兩點。第一，**Unity 編譯從來沒有真的跑過**：CI 只有推到 main 或手動觸發時才跑 Unity 那幾個工作。第二，下面 F1 的建置副作用。

## 改過的 .cs 檔（987fccf..HEAD -- Assets）
| 檔案 | 組件 | 來源 |
|---|---|---|
| Assets/Odyssey/Core/TransitionQueue.cs（新） | Odyssey.Core（noEngineReferences） | #3 |
| Assets/Odyssey/Core/CyclopsBrain.cs | Odyssey.Core | #2 |
| Assets/Odyssey/Core/ZeusLaw.cs | Odyssey.Core | #2 |
| Assets/Odyssey/Echo/BlindGameLoop.cs | Assembly-CSharp | #3、d437116 |
| Assets/Odyssey/Echo/BlindGameLoop.Zeus.cs | Assembly-CSharp | #2 |
| Assets/UI/LoopFail/LoopFailScreen.cs | Assembly-CSharp | #3、d437116 |
| Assets/UI/LoopFail/Editor/LoopFailScreenBuilder.cs | Assembly-CSharp-Editor | #4（TMP 字型） |
| Assets/Odyssey/Tests/Editor/TransitionQueueTests.cs（新） | Odyssey.Core.Tests | #3 |
| Assets/Odyssey/Tests/Editor/ZeusThunderRedeemTests.cs（新） | Odyssey.Core.Tests | #2 |
| Assets/Odyssey/Tests/Editor/ZeusLawTests.cs | Odyssey.Core.Tests | #2 |
（另有 LoopFailScreen.prefab 和 3 個 .meta）

## 逐項檢查（都通過）
- **組件參照**：TransitionQueue 只用 `System`、`System.Collections.Generic`，符合 Odyssey.Core 的 `noEngineReferences: true`。LoopFailScreen 和 BlindGameLoop 在 Assembly-CSharp，Odyssey.Core 設了 `autoReferenced: true`，`using Odyssey.Core` 可以用。Builder 放在 Editor 資料夾，屬於 Assembly-CSharp-Editor，可以引用 Assembly-CSharp 的 LoopFailScreen，也可以用引擎模組 `UnityEngine.TextCore.LowLevel`（TextCore 是核心模組，TMP 本身就依賴它）。測試 asmdef 只參照 Odyssey.Core，新測試也只用到 Core 的型別（CyclopsBrain、AthenaFavor、DecoyMemory）。
- **名稱衝突**：把 Odyssey.Core 所有公開型別列出來，跟 LoopFailScreen 用到的 UnityEngine／TMPro 型別（CanvasGroup、TMP_Text、Mathf、Debug、Coroutine、WaitForSecondsRealtime、Time）比對，沒有同名的。ZeusThunderRedeemTests 只 `using System.Numerics`，Vector2 不會有歧義。Builder 的 `GlyphRenderMode` 在 UnityEngine.TextCore.LowLevel，`AtlasPopulationMode` 在 TMPro。`UnityEngine.TextCore.Text` 裡也有同名型別，但檔案沒有 using 那個命名空間，所以不會衝突。
- **TMP API（ugui 2.0）**：官方 API 頁列出 `TMP_FontAsset.CreateFontAsset(Font, int samplingPointSize, int atlasPadding, GlyphRenderMode, int atlasWidth, int atlasHeight, AtlasPopulationMode = Dynamic, bool enableMultiAtlasSupport = true)`，參數和 LoopFailScreenBuilder.cs:102 對得上。`atlasTextures` 是公開屬性。`material` 是 TMP_Asset 的公開欄位：API 頁只把它列成繼承成員，看不到存取修飾詞，這點是照 TMP 原始碼的印象判斷，沒有實際查證。`GlyphRenderMode.SDFAA` 存在。
- **C# 版本**：Unity 6 只支援 C# 9。我掃過所有新增行，沒有 C# 10 以後的語法（file-scoped namespace、collection expression、primary constructor、擴充屬性模式、record struct、raw string、required 等都沒有）。有用到的 `new(...)`、`is X or Y`、插值字串裡的巢狀三元運算，C# 9 都支援。
- **.NET API**：`HashCode.Combine`（5 個參數）在 .NET Standard 2.1 有，apiCompatibilityLevel 6 可以用。`Equals(OnBlackout, other.OnBlackout)` 呼叫的是 `object.Equals(object, object)`，多載解析沒有問題，dotnet 在 CI 上也編譯過。
- **方法多載**：`ZeusLaw.Judge(CyclopsBrain, bool)`、6 參數版和原本的 5 參數版參數個數都不同，不會互相搶。BlindGameLoop.Zeus.cs 的 `playerAt` 是 `System.Numerics.Vector2`，和 `CyclopsBrain.ThunderStun(Vector2)` 的型別一致（Core 用的是 System.Numerics）。
- **definite assignment（使用前必須先賦值）／流程**：LoopFailScreen.StartRun 的 `Coroutine started` 在 try 和 catch 兩邊都有賦值。`RunNow`、`SafeInvoke` 都是 static，互相呼叫沒問題。
- **序列化與 Inspector**：拿掉的 `stage`、`pendingBlackout` 等欄位原本就不會被序列化，prefab 裡沒有殘留。新的 `readonly TransitionQueue queue` 不會被序列化，是正確的。prefab 的 `titleText`、`subtitleText` 等參照都還在（prefab:135-136），`cjkFont: {fileID: 0}`（prefab:145）本來就是空的，執行期會退回 `OdysseyFonts.Cjk`。prefab 的 TitleText 改成 `"被吹回島上"`（被吹回島上），YAML 格式正確。三個場景（OdysseyPlaytest、CyclopsCave、BlindCave）沒有覆寫 TitleText 的 m_text，Awake 讀到的 `defaultTitle` 會是新的預設標題。
- **.meta GUID**：TransitionQueue.cs.meta（5473cf79…）、TransitionQueueTests.cs.meta（74525238…）、ZeusThunderRedeemTests.cs.meta（371b779c…）在 Assets 裡各只出現一次，沒有重複。
- **字型來源**：`Assets/Odyssey/Resources/Fonts/NotoSansTC-Regular.otf` 存在，meta 是 `includeFontData: 1`，動態 TMP 字型在執行期可以載入字形。

## 發現
| # | 位置 | 類型 | 把握 | 說明與建議（只建議，沒改） |
|---|---|---|---|---|
| F1 | LoopFailScreenBuilder.cs:56-82、OdysseyPlaytestSceneBuilder.cs:52、OdysseyCiBuild.cs:16 | 建置副作用（不會擋編譯） | 確定（會發生）／可能（會出問題） | CI 的 WebGL 建置流程是 `OdysseyCiBuild.BuildWebGL` → `BuildScene` → `EnsurePrefab` → `FillMissingDefaults`。prefab 的 cjkFont 是空的，`NotoSansTC-Regular SDF.asset` 也沒有 commit，所以**每次 CI 建置、每次本機按「建立實測場景」選單，都會在批次模式下現場建一次 TMP 字型資產並改寫 prefab**。可能的問題：① game-ci 在 batchmode（可能加 -nographics）下建材質和字圖，風險低但沒驗證過；② 本機按完選單後，工作區會多出沒 commit 的 prefab 和 .asset；③ 網頁版改用這個資產，不再用執行期的 OdysseyFonts.Cjk。兩者來源是同一支字型，畫面應該一樣，但要看過才算數。建議：在恩PC 的 Unity 跑一次「Odyssey/UI/Create Loop Fail Screen」，把產生的 `.asset` 和 prefab 一起 commit；或在 `FillMissingDefaults` 開頭加 `if (Application.isBatchMode) return;`，讓 CI 不動資產。 |
| F2 | LoopFailScreenBuilder.cs:62、75-79 | 小問題 | 確定 | 找不到原始字型時 `EnsureCjkFontAsset()` 回傳 null，cjkFont 還是空的，所以每次呼叫 `EnsurePrefab` 都會重開 prefab、存檔，還印出「已補上…中文字型」這種不實的紀錄。建議先取得字型，結果是 null 而且也不缺標題時就直接 return。紀錄只在真的有補上時才印。 |
| F3 | LoopFailScreenBuilder.cs:59、69 | 小問題 | 確定 | `new SerializedObject(...)` 沒有 Dispose，編輯器會留一點原生記憶體。建議改用 `using var so = ...`（C# 8 起支援）。 |
| F4 | LoopFailScreen.cs:97-200（相對於舊版的 Defer） | 行為改變（設計使然，要在 Unity 看一次） | 確定 | 舊版在「正在淡黑」時收到請求會併進同一次黑場，在「全黑」時收到的 onBlackout 會馬上執行。新版一律排隊，等前一段播完再完整播一次（文字轉場一段約 6.6 秒）。在 onBlackout 裡再呼叫 Show／QuickFade，也會排到後面，不會在同一次黑場裡執行。另外 `IsPlaying` 在還有排隊時一直是 true，`CanPause`（BlindGameLoop.cs:284-285）不能暫停的時間會跟著變長。這不是錯誤，但建議在 Unity 裡實際看一次死亡、逃脫、岸邊這幾段的連續轉場。 |
| F5 | ZeusThunderRedeemTests.cs.meta | 小問題 | 確定 | meta 只有 `fileFormatVersion` 和 `guid` 兩行。Unity 讀得懂，但第一次匯入時會自動補完整的 MonoImporter 區塊，到時候會多出一個 diff，順手 commit 掉就好。 |
| F6 | TransitionQueue.cs:16-19、48-54 | 說明（不是錯誤） | 確定 | 去重靠比對委派是否相等。捕捉區域變數的 lambda（例如 `QuickFade(() => EndRun(endTitle, endSubtitle), null)`，BlindGameLoop.cs:909）每次都是新的閉包，永遠不會被判成相同。作者已經在註解寫明這是有意的取捨，不需要改。 |

## CI
- `gh run list --branch api/cave-1208`：共 5 次，最新一次 48062064579（d0ab1d1，跟 HEAD 一致）**success**。前面 4 次是 3 次 success、1 次 cancelled（被下一次推送取消，`cancel-in-progress`）。
- 最新那次：「規則測試（Odyssey.Core）」裡，`dotnet test tools/CoreTests` 通過 364、失敗 0；`dotnet test tools/NightSimTests` 通過 8、失敗 0。paths-filter 有偵測到 TransitionQueue、ZeusThunderRedeemTests 等檔案。沒有失敗的工作，所以 `--log-failed` 沒有內容。
- **Unity EditMode、網頁版建置、自動畫面測試三個工作都是 skipped**，原因是 ci.yml 的條件 `needs.changes.outputs.unity == 'true' && (github.event_name != 'push' || github.ref == 'refs/heads/main')`：推到非 main 的分支只跑 dotnet。CoreTests 是 net10.0，用最新的 C#，所以抓不到「Unity 的 C# 9 不支援」這類錯誤，Editor 腳本和 MonoBehaviour 也完全不在它的範圍。
- `tools/unity-compile-check.sh`（UnityCompileCheck）不在 CI 裡。這台 Mac 有 dotnet 10.0.404，但 `~/.nuget/packages` 是空的，要跑得先從 NuGet 下載 UnityEngine.Modules 2021.3.33，我沒有自行下載。而且它不涵蓋 Editor 資料夾，抓不到 F1、F2 那些 Builder 的問題。

## 建議的驗證順序
1. 最便宜：恩PC 開 Unity 讓它重新編譯，看 Console 有沒有錯誤；接著跑一次「Odyssey/UI/Create Loop Fail Screen」，把產生的字型資產和 prefab commit 進去（順便解決 F1、F5）。
2. 或在 GitHub 對這條分支手動觸發 CI（workflow_dispatch），跑 Unity EditMode 和 WebGL，約 25 分鐘以上的 Actions 額度。
3. 不開 Unity 的話：使用者同意 NuGet 下載後，在副本裡跑 `bash tools/unity-compile-check.sh`，只檢查執行期程式。
