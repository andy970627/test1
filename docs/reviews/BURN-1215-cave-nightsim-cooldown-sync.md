# BURN-1215 cave-nightsim-cooldown-sync：模擬器與遊戲的「助推喘氣」與「彈弓過場命中」逐行核對

只讀核對，沒有改任何程式。對象是 `origin/api/cave-1208`（da63834），用 `git show` 讀檔：

- 模擬器：`tools/NightSim/Sim/Night.cs`（`SimCrew.PantTimer` 28、`HelperPantSeconds` 113、`Sling` 336-387、`AddFloorStone` 402-407、助推喘氣 `UpdateBoulder` 484-500）
- 遊戲：`Assets/Odyssey/Echo/CrewLine.cs`（`Update` 142-，喘氣 168-180）、`BlindGameLoop.Zeus.cs`（`OnCyclopsHit` 134-155、`Ambush` 158-182）、`LooseStone.cs`（`OnTriggerEnter` 85-93）、`BlindGameLoop.cs:538`（`SetPushHelp`）

## 一、助推者喘氣計時（PantTimer）

| 項目 | 模擬器 Night.cs | 遊戲 CrewLine.cs | 一致？ |
|---|---|---|---|
| 計時器存放 | `SimCrew.PantTimer`，每人一個（28） | `pantTimers` 字典，每人一個（37、172） | 一致 |
| 週期常數 | `HelperPantSeconds = 2f`（113） | `HelpPantSeconds = 2f`（34） | 一致 |
| 累加與觸發 | `PantTimer += dt`；`>= 2` 歸零、`Emit(Pant, f.Pos)`（494-498） | `pant += Time.deltaTime`；`>= 2` 歸零、`Emit(Pant, 自己位置)`（173-177） | 一致（`>=`、歸零寫 0 不留餘數，兩邊相同） |
| 不助推時是否歸零 | 不歸零，值留著 | 不歸零，`pantTimers[m]` 留著（179），只有 `Remove` 才清（125） | 一致 |
| 誰算助推者：玩家在推 | `Pushing != PushMode.None`（489） | `pushHelp = PushMode != None`（BlindGameLoop.cs:538 → CrewLine 159） | 一致 |
| 距離上限 | 跟隨者到玩家 ≤ 3 m（491） | `HelpReach = 3` m，量的是**移動前**的位置（159） | 一致（模擬器的跟隨者位置在 UpdateCrew 之後，量的是當幀移動後；差一幀以內，可忽略） |
| 人數上限 | `helpers < MaxHelpers`（4，PushContact.cs:13） | `slot < HelpSlots.Length`（4） | 一致；超過 4 人時「前 4 名」都是依清單順序：模擬器是 `Crew` 生成順序（藏身點順序），遊戲是 `followers` 招募順序，**誰是前 4 名不同**（見下差異 3） |
| 喘氣的前提 | **只要在 3 m 內就算**，立刻開始累加 | 還要「走到自己的位置」：`FlatV(位置 - goal) ≤ HelpArrive(0.3 m)` 才累加（168） | **不一致（差異 1）** |
| 助推人數回傳給推力 | `helpers` 是 3 m 內的人數（上限 4），直接餵 `PushContact.Evaluate(0, 1, helpers)`（501） | `Helpers++` 只算「已到位」的（170）；`PushContact.Evaluate(..., Crew.Helpers)`（BlindGameLoop.cs:539-540） | **不一致（差異 1 的延伸）** |
| 蹲下（F） | 模擬器沒有蹲下這回事（`grep crouch` 在 Night.cs 無結果） | `crouching` 為真時 `Update` 在 148-149 直接 return：不排位、不喘、`Helpers = 0` | **不一致（差異 2）**；機器人沒有按 F 的行為，所以目前不影響數字 |

結論：週期、歸零規則、聲音位置、人數上限這四個語意一致（2/4 聲每 2 秒的結論成立，`NightRuleParityTests` 的兩個測試也是在驗這個）。差異在「開始喘的時間點」：

1. **到位前模擬器就開始喘、也算進助推人數**。遊戲裡跟隨者要從隊伍位置走到 ±1.2 m、±2.4 m 的槽（速度 `CrouchSpeed 1.5 × 1.2 = 1.8 m/s`，最遠約 1.3 秒），到 0.3 m 內才開始累加。結果：每次開始推石，模擬器的第一聲喘比遊戲早約 0～1.3 秒、推力的助推人數也提早算滿。對「推石噪音被巨人聽見」的模擬是偏嚴（多聲、多推力 1 到 1.3 秒），方向上對機器人不利；影響量小，但推石很多次的夜晚會累積。
2. 蹲下時遊戲完全不喘；模擬器沒有這個狀態。機器人不蹲，目前無影響；日後若加蹲下行為要同步。
3. 超過 4 名跟隨者時，前 4 名的選法不同（見上表）。目前機器人帶的人數若 ≤ 4（`crewCount` 的設定）就不會觸發；要確認 `SimConfig` 的人數上限再下結論，本次沒有展開。

## 二、彈弓在雷鳴過場中命中：`AddFloorStone(Brain.Position)`

模擬器 `Sling`（336-387）的分支順序，與遊戲對照：

| 情境 | 模擬器 | 遊戲 | 一致？ |
|---|---|---|---|
| 沒打中（距離 > 8 m 或 30% 失手） | 石子落在巨人旁 +1.5 m，發 `Stone` 聲（343-348） | 沒進巨人的觸發範圍就不回報命中，石子自己飛、落地時 `ImpactEmitter` 照撞擊力道發聲 | 語意相近；落點與聲量是抽象，數值不逐行對 |
| **過場中打中**（`Time < thunderFrozenUntil`） | 不判定、`AddFloorStone(Brain.Position)`、不發聲（349-353） | `OnCyclopsHit` 139-140 `Time.time < thunderFrozenUntil` 直接 return，不判定；石子由 `LooseStone` 89-92 掉在觸發位置（巨人腳邊），不是特地放在巨人座標 | 判定一致（不判定）。石子落點：模擬器精確在 `Brain.Position`，遊戲是「石子碰到觸發範圍那一點」往下掉，差不到巨人半徑；撿石頭的距離是 `PickupReach`，影響極小 |
| 過場長度 | `thunderFrozenUntil = Time + CyclopsBrain.StaggerSeconds`（2.5，CyclopsBrain.cs:68） | `Time.time + ZeusThunderScene.Duration`（2.5，ZeusThunderScene.cs:13；Zeus.cs:165） | 一致（兩個常數目前都是 2.5；若有人改其中一個就會分叉，Zeus.cs:185 的註解已提醒同長） |
| 過場結束後的衝刺中出手 | `ZeusLaw.Judge(Brain, true)` 讀 `ThunderDriven`，判偷襲（355） | `Judge(brain, Flags.ZeusLaw)`，同一個 `ThunderDriven`（Zeus.cs:143） | 一致；差別只在 `Flags.ZeusLaw` 關掉時遊戲不判（模擬器寫死 true），預設值要看 Flags |
| 正面命中（Fair） | `Brain.Stagger(Player)`、`FairHits++`（357-361） | `brain.Stagger(from)`，`from` 是玩家位置；另有 `Hint`、`Favor.OnFair()`、`OnFavorRegained`（146-152） | 判定一致；**模擬器沒有「眷顧」狀態**，遊戲打中會恢復眷顧（`Layout.Boulder.SetFavor` 影響巨石），這是模擬器沒有的系統 |
| 偷襲（Ambush） | 雷鳴懲罰：殺最後一名跟隨者或 `Slide.Jolt(FullOpen)`（約 363-380）；`Brain.ThunderStun(Player)`（372） | `Ambush`：同樣 `Thunder.Strike(Crew.Followers.Count)`、殺 `Followers[Count-1]` 或 `Jolt`、`ThunderStun(playerAt)`（Zeus.cs:158-177） | 一致（都是最後一名） |
| 偷襲後的落石 | `AddFloorStone(Brain.Position)`（382） | 石子同樣掉在觸發位置 | 同上，一致到落點精度 |
| 偷襲後是否發聲 | 命中三個分支都沒有 `Emit(Stone)` | 落地時 `ImpactEmitter` 照 `ImpactSound.Loudness(最大, 相對速度)` 算，低速可能為 0（`LooseStone` 92 把速度設成 -1 m/s） | 要看 `ImpactSound.Loudness` 的門檻才知道；本次沒有展開（**待作者／Unity 端確認**） |
| 偷襲不再次降雷 | 以 `thunderFrozenUntil` 擋 | 以 `thunderFrozenUntil` 擋（139） | 一致 |
| 下一夜重置 | 新 `Night` 物件，欄位為初值 -1 | Zeus.cs:72 設回 -1 | 一致 |

## 三、可能的後續（都不是本次要改的）

- 差異 1（到位前就喘）是兩邊目前唯一會影響數字的差。若要對齊，模擬器需要加「槽位與到位時間」，或把喘氣累加延後約 `距離槽 / 1.8` 秒；這會動 NightSim 規則，屬 B，需要作者同意要不要這麼精細。
- 模擬器沒有「眷顧」系統：正面命中恢復眷顧對巨石有影響，目前模擬器的正面命中只有踉蹌，沒有後續。如果巨石開度的平衡要靠模擬器判斷，這個差異值得註記。
- `Sling` 命中後在遊戲裡有沒有聲音，取決於 `ImpactSound.Loudness`，需要 Unity 端實測。

沒有驗證到的：沒有在 Unity 內實跑過任何一段（Mac 沒有 Unity）；以上都是讀程式比對。
