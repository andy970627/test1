# 覆核：cave-deathcause-1208（獨立覆核，12/08）

## 1. 因果鏈對照正式程式（~/Projects/api-wt/cave-1208，worktree 乾淨）
- 打中巨人，石子放在巨人腳下：`tools/NightSim/Sim/Night.cs:351` `AddFloorStone(Brain.Position)`（雷鳴定身中打中同樣 :382）；沒打中放旁邊 1.5 m：`Night.cs:345`。`AddFloorStone`（:402）直接加進 `Know.KnownStones`，機器人立刻「知道」。成立。
- 撿石距離 0.8 m：`CaveMap.cs:25` `PickupReach = 0.8f`，判定在 `Night.cs:393`。撞上距離 1 m：`Assets/Odyssey/Core/CyclopsBrain.cs:50` `BumpDistance = 1f`，判定在 `CyclopsBrain.cs:270`，在 Tick 最前面，連定身中也先檢查。走向腳下石子必先穿過 1 m 圈。成立（唯一例外是巨人自己先移開，定身中不會）。
- 機器人只在「逼近」時退或停：`Bots.cs:89` approaching、:136、:139；定身不動就不算逼近。「5 m 內有石就順路撿」：`Bots.cs:162-164`，`NearestStone`（:218）不排除巨人腳邊。成立。
- 另查：`RevealsPlayer`（`CyclopsBrain.cs:519-520`）排除 SnapShot，彈弓的啪不算聽見你；`Hear` 在 Stagger 中直接 return（:`Hear` 開頭），支持方案 1a 的推理。

## 2. 暫存複本 vs 正式程式（diff）
- 改動檔只有 4 個：`Core/CyclopsBrain.cs`、`tools/NightSim/Program.cs`、`Sim/Bots.cs`、`Sim/Night.cs`，另新增 `Sim/Diag.cs`。
- `CyclopsBrain.cs`：只加靜態 `Variant`、`RandomChargeRadius`，且只在 `Variant == 3` 才走新分支；預設 0 時行為與正式相同。
- `Night.cs`：Variant 預設 0 時，`driven` 取 `Brain.ThunderDriven`，`ZeusLaw.Judge(6 參數)` 與正式的 `Judge(Brain, true)`（`ZeusLaw.cs:16-17` 就是轉呼叫同一個 6 參數版）等價；其餘新增的是計數與診斷欄位（FrozenHits、DeathXxx 等），不影響規則與亂數順序。
- `Bots.cs`：只加 `AvoidGiantStones`（預設 false）。
- `Program.cs`：只加 `--diag` 入口。
- 結論：「現行規則」那組沒有改到規則，只加印出。（複本 Variant 9/1/2/4/3 與 `--avoid` 才是方案，與現行分開。）

## 3. 重跑結果（輸出在 /private/tmp/claude-501/s/420346347573/scratchpad/cave-verify/）
指令：`dotnet run -c Release --project <複本>/tools/NightSim -- --diag --variant V --seeds 1,2,3 --runs 200`（現行 V=0；1a V=1；方案 2 V=2；舊規則 V=9；現行加對照加 `--avoid`）。每組約 6 秒。
- V=0、V=1、V=2、V=9、V=0 --avoid 共 5 組：除了我這次多了「目標」那一行（原始輸出檔是較早的版本，沒有這行），所有數字逐行與 cave-out 完全相同；也同時符合報告表格（現行熟悉 34/66、普通 26/68、困難 22/69；方案 2 熟悉 71/29、65% 整場；舊規則 93/7、52% 撞上）。可重現。

## 4. 方案 1a「沒有效果」
- 數字：1a 偷襲 3332（現行 3379），連鎖 0 但「超過 3 秒」2864；死因、勝率與現行相同（熟悉 34/66、60%；普通 26/68、20% vs 19%；困難 22/69、4%）。
- 推理成立：定身中 Hear 直接 return（聽不到），彈弓啪被排除在 RevealsPlayer 外，所以衝刺開始時 `SecondsSinceHeardPlayer` 已超過 `HeardWindow = 3`（`ChaseState.cs:11` / `ZeusLaw.cs:13`）；一般宙斯法則 `ZeusLaw.cs:34` 本來就判偷襲。雷鳴驅動旗標對衝刺中的命中沒有多帶來任何偷襲。1a 只讓 1 個旗標改標籤，不改結果。
- 附帶：1a 把連鎖「改名」成「超過 3 秒」，所以報告說偷襲數幾乎不變是對的。

## 5. 小出入（不影響主結論）
- 報告寫「撞上發生在衝刺中只佔 11～13%」：實測熟悉 12%、普通 10%、困難 5%（困難低於 11%）。
- 報告寫摸到「熟悉 75%」多在衝刺中：實測 72%（V=0）。報告在別處也寫 93%，是舊規則的數字，沒有混用錯誤，只是引用要分清。
- 「撿石必撞」是對機器人而言幾乎恆成立；實際撞上有 87/83/80%（熟/普/困）是走向腳邊石，其餘是退開／繞開或其他目標，不是 100%。
- 對照組「撞上變少」：重跑 --avoid 與報告一致；剩餘撞上多是撿遠石路徑經過巨人，此點我只看到分布（目標欄），未另行驗證 61～69% 的精確值。
- 這些全是模擬器內的結論；機器人策略與石子落點的限制報告自己已說明，我同意。
