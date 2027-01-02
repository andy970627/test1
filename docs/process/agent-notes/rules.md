# 角色筆記：規則

負責：`prototypes/troy-prologue/risset.js`、`prototypes/bow-risset/rules.js`、`prototypes/vengeance/vengeance.js` 與各自的 `*.test.js`（`bow-contest/rules.js` 是比箭舊版，也算規則檔，目前沒有在動）。
三個檔都是**純邏輯**：不碰 DOM、three.js、Web Audio，數字進、數字出，之後要一對一翻成 C#（Unity 用 dspTime 推進）。
最後更新：2026-12-08（程式玩家合併、事件約定測試）。

## 12/25 按鍵下木馬等鼓（`BELLY_HAND_WAIT`，預設 false＝關，`?newbie=1` 開、`&dropwait=0` 退回）

- 站在暗門旁按鍵時不立刻開門，記 `g.belly.asked`，由原本「掩護窗自動開門」那段在下一次最響一擊開；事件 `belly_ready` 帶 `hand: true`。`inp.bellyOpen`（Enter 略過）照舊立刻開。
- `bellyHold` 每幀會把 `g.belly` 重設，所以 `asked` 之後不再重設；之後在這段加狀態要記得這件事。
- 落地被注意的原因是呼吸聲，不是落地聲。背刺只改了提示（`feat-newbie.js` 的 `HOLD_P` 0.5，規則沒改），分析見 `docs/design/2026-12-25-背刺等不到時機.md`。

## 12/25 交接：衛兵找路改成分區時要注意的（大地圖）

- **慢在哪**：`navGraph()` 把全圖牆角兩兩相連，每一對又檢查全部的牆，牆多一倍時間約多到八倍。結果存在 `navGraphs`，每局只建一次；第一次有衛兵要走路就會建，所以卡在下馬那一刻。現在 42 道牆，模擬 1 分鐘最慢一格 2 毫秒以內；面積 12 倍約停 3.8 秒（量測串，PR 180，`tools/telemetry/map-scale.mjs`，它靠 `const navGraphs = {};` 這行接進去，改名要一起改工具）。
- **不只建圖**：`findPath()` 每次都掃全部路口找最近的，直線判斷 `sweepClear` 也掃全部的牆。分區時這兩個也要只看本區和門口。追殺時你每移動 0.5 公尺（`HUNT_NAV_STALE`）就重找一次；`clipWalk`、巡邏和搜索點檢查也會叫它。
- **跨區現在只認東西向**：`zoneOfX`、`gapBetween`、`navPoint` 用 x 座標判斷在哪一區，一次只走到相鄰編號的缺口。大地圖有南北相鄰或岔路就會走錯，要改成「區和門口的連線圖」：先找經過哪些門，再在區內找路。
- **快取不會更新**：開局後牆有變（門打開、試玩版加牆）路口圖不知道。現在加牆都在 `createLevel` 之前做。
- **`OPEN_ALL_ACTIVE`**：地形甲下馬後全部衛兵都醒著、每幀都算看和聽。衛兵變多時，遠處的要能先睡，但睡著的衛兵不能停在追殺或查看狀態。
- **不能壞的**：直線走得通時要和現在逐幀相同；走不到要回 `null`（查看才會停在擋住處）；卡住判斷看有沒有在動，不是看有沒有變近。`guard-nav.test.js` 六項就是在守這些，舊地圖一定要全過。
- **關卡資料拆檔**：我沒有碰過大地圖的分組檔，那份約定以設計串的文件為準。從規則這邊看只有三件事：各檔合起來之後才交給 `resolveLevel`；衛兵 `id` 全城不能重複（畫面和提示都用它認人）；牆的特殊欄位（`post`、`slim`、`walkCore`、`low`）合併時要原樣帶著，找路和視線都會讀。

## 12/24 被追時連按上限（`HUNT_MASH_CAP`，預設 0＝關，`?huntcap=2.5` 試）

- 洞：被追時左右腳每下走固定 0.59～0.66 公尺，沒有時間限制，每秒 6 下 3.18、8 下 4.30 公尺／秒，追兵只有 3。
- 修法：只在被追時，踩步與踩歪的小衝一下最多走「上限 × 離上一下的秒數」。2.5 時每秒 8 下 2.49、12 下 2.52；每秒 3 下以內和舊版一樣（2.21）。踩準的小衝、大衝、沒被追時都不變。
- 真頁面同一個起點（第 3 區往右轉）：每秒 8 下，舊版 8 秒沒被抓、跑了 26 公尺；上限 2.5 在 2.5 秒被抓。每秒 3 下兩版都是 2.5 秒被抓。
- `?chase=1` 開局兩秒後最近的衛兵直接來追，和 PR 142 的 feat-layer.js 同名同義；兩邊都合併時只留一份，不然會各叫一次。
- 新功能檔名不要和網址參數同名：載入器看到 `?<檔名>=0` 會把整個檔關掉，所以檔名是 `feat-chasetest.js`，不叫 huntcap。
- 大圈亮 1.5 秒，但大衝只有落下前 0.15 秒到落下後 0.6 秒有效；`?ring=fit`（`feat-ground.js`，畫面角色的檔）讓圈和有效時間一起結束。兩個都等使用者選，報告結束前不合併。

## 12/23 衛兵會繞路（`GUARD_NAV`，規則預設關、整關與試驗場由 `newGame()` 打開，`?nav=old` 退回）

- 走不通直線時才算繞路：`navGraph`（牆角可視圖）、`findPath`、`detour()`，接在 `moveNav`。查看的目標先過 `clipWalk`，要繞太遠就停在擋住處。
- **12/24 起整關與試驗場預設 `HUNT_NAV`＋`HUNT_NAV_MUL` 0.75**（等於 `?nav=soft`；`?nav=patrol` 退回 12/24 報告定版＝追殺走直線）。規則檔預設仍是關，開關正本在 `feet-player.js` 的 `PAGE_T`。前後過關率見 `docs/process/collision-audit-2026-12-23.md` 最後一節。
- `HUNT_NAV`（追殺也繞）全速版用 `?nav=hunt` 試；開了追到率 34／78 → 78／78，是難度改動（這是玩家站著不動的數字，會躲的玩家差很少，見下一條）。
- `?nav=soft`＝`HUNT_NAV`＋`HUNT_NAV_MUL` 0.75（追殺和搜索都繞，繞路時慢四分之一）。預設追殺和搜索走直線會頂牆（追殺 13／237、搜索 39／240，每次最多 1.5 秒），開了是 0。隔著障礙物被發現時，躲影子的玩家甩掉率 80 → 76%，整關過關率不變。量測用 `guard-stuck.mjs` 和 `hunt-escape-sim.mjs --page --blocked`。
- 開 `HUNT_NAV` 時卡住判斷改看有沒有真的在動；看「離目標有沒有變近」會把繞路誤判成卡住。
- 規則檔預設若改成開，`risset.test.js`「最早原因優先」會失敗，先看那一項再改。
- 拱廊石柱 12/23 起有碰撞（牆資料帶 `post: true`，畫面不另外畫）。棚柱、火盆、木馬腿輪只在試玩版 `?solid=1` 有（`feat-solid.js`，座標從影子、火盆、木馬算出來，不要另外抄；牆資料 `slim: true`＝擋身體、不擋視線、碰到會滑過去；測試 `solid-1223.test.js`），清單與過關率見 `docs/process/collision-audit-2026-12-23.md`。測試 `guard-nav.test.js`。

## 12/23 下馬落點改到暗門正下方（Claude 專案「下馬落點改到木馬正下方」，分支 claude/project-thread-9a99d2）

- 使用者 12/23 要求。期末地圖第 2 區 `start` 與 `horse.drop` 由 (13, 18.5) 改 (11, 15)＝`trapdoor`；重來、回木馬的月光圈跟著同一處。舊地圖與短展示沒改。
- 開場運鏡、六定格原本拿 `drop` 決定從哪側看木馬，改讀新欄位 `horse.camSide`（13, 18.5），鏡頭不變。垂繩移到落點身後，不擋眼前。
- 影響：巡邏的 g2 走 z 11，離新落點最近 4 公尺（舊 7.5）。站著不動約 11 秒會起疑（舊落點 60 秒內不會）；照走的程式玩家第 2 區過關率 200 局前後都是 100%。教學 C 的測試由「10 秒內離 9 公尺以上」改成「10 秒內不起疑、離 4.9 公尺以上」。

## 12/15 地形甲、走法看燈號、追殺脫身四點（Claude 專案「做地形甲與走法追殺脫身」，分支 thread/terrain-walk-1215，基於 PR 61）

- 三個開關，規則預設照舊、整關由 `index.html` newGame 打開（`?terrain=old`／`?walk=old`／`?hunt=old` 各自退回；試驗場與 `moves=0` 不開）：
  - `TERRAIN_MODE 'open'`：區號跟位置（`zone.area`）、`g.checkpoint` 只在沒被追時前推、重來從存檔點；缺口不擺人不上鎖；投入中的衛兵跨區（`navPoint` 只處理隔牆缺口，沒有尋路）；高牆擋視線（`wallBlocksSight`）；牆的 `walkCore`／`walkSteps`（神殿）。沒有 area 的地圖自動關。
  - `MANUAL_TRIGGER 'light'`（配 `STEP_MODE 'manual'`）：燈亮或背刺範圍自己踩，燈熄到第 `MANUAL_OFF_BEATS` 下低鼓切回；`g.manual {on, why, offAt}`；追殺中仍可跑。
  - `HUNT_MODE 'mgs'`：`hintSignals().alertDirs`、補救拍 `g.reflex`（`REFLEX_*`）、追兵只靠看到聽到、警報倒數 `g.huntCount`（`HUNT_LOSE_CYCLES`、`SEARCH_CYCLES`）。新事件 zone_walk、reflex_open/ok/miss、hunt_search、hunt_resume 暫列 SILENT。
- 畫面提示 `feat-alertdir.js`（方向弧、補救拍收縮圈、倒數陶片、「一步一步踩」字）。
- 程式玩家：缺口最後一點要穿過去；自己踩時每步重按；補救拍會踩。`final-map-sim.mjs --new1215`。100 局：新規則 完美 96%／σ0.12 93%／σ0.25 90%；舊 91／91／89。
- 測試 `terrain-hunt.test.js` 13 條；全套 505 過。

## 12/08 城門三擊落閂（Claude 專案「城門三擊落閂」，分支 thread/gate-hits-1208，基於 PR 39＋進度分支）

- 使用者 12/08 選城門甲（gate-design-1207.md 第 7 節）、被追殺不能推、現在動工。開關 `GATE_MODE`：預設 `'hold'` 逐幀照舊；`'hits'`＝掩護窗（`blindLike(actT)`，同暗殺）按一下 E（讀 `inp.takedown` 按下那一幀），`GATE_HITS` 3 次開門；`GATE_HIT_GAP` 1 秒內再按不算也不響；窗外按丟 `latch`（大聲，同 hold）；被追時只丟 msg「先甩掉追兵」。蹲著推不了。
- 新事件 `latch_hit {index, of, x, z}`，暫列 `SILENT`，等聲音串（8 音分 3 句）。`game.gate` 多 `hits、lastHitAt、mode`；`hintSignals().latch` 多 `hits、need`。
- `?lab=gate`：從資料的城門區開始、站在門閂旁、預設 hits（頁面 `LAB` 白名單還沒加，畫面的檔）。
- 程式玩家 hits 分支：掩護窗按一下 E、其他時候屏息。final 40 局：hold 39 過、城門段中位 22.8 秒；hits 39 過、21.9 秒。
- 提示白話化：殘響掩護版 hold 也改講最響的一擊（`gate`、ladder `latch`、failHow `latch`）；報告版（舊盲區）文字不動。
- 北側衛兵 g7b 拉近門閂沒做（玩法數值，要先問使用者）。
- 全套 300 項全過。

## 12/08 架構點 3～5（工作串「合併程式玩家與事件檢查」，分支 thread/bot-events-1208）

- **程式玩家只剩一份**：`prototypes/troy-prologue/bot.js`（`makeBot`、`activeNow`、`makeForwardBot`、`forBotLevel`）。`risset.test.js` 和 `tools/telemetry/troy-bots.js` 都 `require` 它；`troy-bots.js` 只留 `BOTS`、`runGame`、`gauss`。以前那份測試專用的 makeBot 沒有 12/07 的「屏息鍵最短按住 0.25 秒」，現在測試也有了。
  - 錄影工具把 `makeBot`／`forBotLevel` 用 `toString()` 送進頁面，函式內只能用全域 `R`，常數寫在函式裡。
  - 唯一受影響的測試：M9 教學順序那條，seed 2、3 衝刺提示從神殿廣場移到窄巷（程式玩家在廣場一個掩護窗就走完、沒在窗外按 Shift）；提示規則沒改，斷言放寬成「區 2 或 3」。其他數字測試照過。
- **事件約定**：正式清單 `docs/process/rule-events.md`；`prototypes/troy-prologue/events.test.js` 讀三個檔原始碼比對：規則 `emit('sfx', …)` 每個名稱聲音都接得到（或列在 `SILENT`）、都寫在清單、畫面 `e.a === '…'` 比對的名稱規則真的會丟（舊名 `down`、`hunt_shout` 列在 `STALE_IN_PAGE`）。**新增或改名事件要同步 rule-events.md**，不然測試紅。`emit('sfx', 變數)` 讀不到，名稱要寫成字串或 `條件 ? '甲' : '乙'`。
- **選用介面警告**：`index.html` 的 `AUDIO_OPT_API`／`RULES_OPT_API`，`?debug=1` 或無頭瀏覽器時缺函式就 console 警告；`events.test.js` 也檢查清單涵蓋頁面所有 `typeof … === 'function'`，且聲音、規則真的有這些函式。
- 測試 462 → 469 條全過。

## 12/08 衝刺按錯、提示白話化、追殺量測（Claude 專案「衝刺回饋事件與追殺量測」，分支 thread/dash-miss-1208，基於 PR 29）

- **新事件 `dash_miss`**：最響一擊外點一下 Shift。Shift 按下同時是衝刺和開始跑，所以按下時記 `pl.dashMissAt`，放開時還沒按滿 `RUN_HOLD` 才丟；按住變成跑不丟。報告版（`MOVES_MODE` 關）按下當下丟。帶 `{x, z, hunt}`，不影響衛兵。已登記 `rule-events.md`，`events.test.js` 暫列 `SILENT`，聲音串接好後拿掉。聲音（短悶腳步）、畫面（上飾帶輕暗）各有工作串在做。
- **提示文字**：「餘韻」改「之後的一下子」；屏息、喘氣的「節奏快起來／慢下來」在殘響掩護版改講最響那一擊（`breath`、`gasp`、`HINT_LADDER.breath.keys`、`failHow.gasp`）。城門（`gate`、`latch`）沒動，等城門題。`index.html` 418 行開場說明也有「餘韻」，是畫面的檔，沒改。
- **`g.failKind`／`failKindOf(cause)`**：給「重來時聲音演一次」最小版，`'heard'`／`'seen'`／`null`，fail() 時寫入、retry 清空。對照表新增失敗原因時測試會要求決定分類。
- **`g.forceHunt(id)`**：量測用，叫正常的 `startHunt`。畫面不呼叫。
- **追殺量測**：`tools/telemetry/hunt-escape-sim.mjs`，結果在 `docs/process/hunt-escape-2026-12-08.md`。只跑 0%、亂跑 0%、躲影子強制情境 61%（窄巷 3%、木馬下 23%）、自然追殺 88%。程式玩家躲影子選角會往追兵那側跑（木馬下），沒改。
- 全套 `node --test prototypes/troy-prologue/*.test.js tools/telemetry/*.test.js`：291 項全過。

## 12/07 雲端工作串接手（Claude 專案「處理規則待辦與出口卡死」，分支 claude/project-thread-ux2d7d）

- **出口缺口卡死：重現屬實，已修**（`risset.js` `huntedExitRect`、出口判定）。
  - 原因：被追時走進矩形出口只會提示「先甩掉追兵」，但不擋人。玩家可以穿過缺口躲到下一區的地盤，甩掉追兵後區號還是舊區：下一區的衛兵全是 `active=false`（不動、不看、不聽），下一區的出口也不觸發。要走回缺口才會換區，畫面上沒有任何提示。第 2→3 區、第 3→4 區都會發生（城門區那條還會讓門閂推不動）。
  - 修法：被追時，矩形出口對玩家像一道牆（已經站在裡面時不擋，免得卡住）；走到缺口前半步內就給「先甩掉追兵」提示。暗門與城門不受影響。
  - 測試：新增「被追時矩形出口像牆」（區 2、3 都測，舊程式會失敗）；「18.7 節逃的腳步」那條原本讓玩家一路穿過缺口走進第 3 區，改成在 x 14～28.5 來回。
  - final-map-sim --n 200：只改規則時 final／demo 通過率和 HEAD 完全一樣（程式玩家本來就不會穿缺口）。
- **程式玩家屏息鍵每幀切換：已修**（當時在 `tools/telemetry/troy-bots.js` 包裝層；12/08 起程式玩家只有 `bot.js` 一份）。
  - 實測主因跟交接寫的不同：不是屏息上限附近，而是走到衛兵視野邊緣時「走一幀→下一步會被看到→停下屏息→又看不到→再走」每幀交替（seed 8 第 3 區，breath_in 一秒 27 次）。
  - 修法：按下屏息後至少按住 0.25 秒（追殺中、暗殺、推門閂時不硬按）。breath_in 一秒最多 4 次。
  - 第一版「放開後 0.25 秒內不再按」會讓 final 完美程式玩家掉 3 個百分點（中間空檔沒屏息被聽到），已棄用。現行版 final：完美 95.5%、σ0.12 95.5%、σ0.25 92.5%（HEAD 95.5／95.0／93.0），完美通關時間中位 96.6→100.9 秒。
  - `risset.test.js` 裡照搬的那份程式玩家沒改（它的測試只看過關數）。
- **全套測試**：`node --test prototypes/troy-prologue/*.test.js tools/telemetry/*.test.js` 270 項過 269。唯一失敗是「字體涵蓋」缺 7 字（拋凍洗冊述監醒），HEAD 就已失敗，不是這次造成；畫面工作串已在 PR 12（thread/font-glyphs-1207）修好，合併後就會過。
- **backear 題已決**：使用者 12/07 定 `BACK_EAR_MUL` 維持 0.3（先點了 0.5，隨即改口 0.3）。常數不動。

## 12/07 交接（專案移到 Mac＋Claude 專案工作串，這個規則工作階段停用）

- **目前進度**：12/2 派的四件都做完並由總控提交在 `claude/gracious-bardeen-vwo4rr`：
  - 背後聽得比較近：BACK_EAR_MUL 0.3、只對蹲著。試驗場 `?lab=backstab` 有滑桿；試玩清單頁有對應項目 backear。
  - 節拍鍵規則層：小衝、跑的踩拍，兩個開關預設都關。`?lab=beatkey` 預設開小衝。
  - check_arrive 不再每幀重複發（ab6e031）。
  - 衛兵聽到呼吸時，聽的計時照常往前走、約 4 秒聽完（9f7a2ac）。木馬下因此變難約 4 個百分點，使用者已接受。
  - 七段完美程式玩家測試改成固定 40 局、至少過 36 局。
- **做到一半的事**：沒有。這個工作階段裡沒有未提交的規則改動。
- **已知問題**：
  1. 程式玩家（`tools/telemetry/troy-bots.js`）在屏息上限約 5.8 秒附近會每幀切換屏息鍵，breath_in／breath_out 一秒最多 28 次。不影響真人，但會讓聲音層統計失真。這個檔不歸規則角色管。
  2. 節拍鍵還沒接上畫面輸入：beatTap、beatTapAt、beatUp、breathNow 要畫面角色接。
  3. 七段測試現在一條跑 2.8～6.4 秒，全套約 100 秒。
  4. 12/6 審查修正 f9dc465、48c79f6、3361259 動過 risset.js，不是規則角色改的。接手前先跑全套測試確認。
- **下一步建議**：
  - 先跑全套測試，指令照第 1 節。
  - 等使用者答完試玩清單頁的 backear 三題，再決定 BACK_EAR_MUL 要不要從 0.3 調整。
  - 畫面角色接好節拍鍵輸入後，用 `?lab=beatkey` 試小衝與跑的踩拍，再定要不要把開關打開。
  - 改常數後照慣例跑 final／demo 的 final-map-sim --n 200，並比對 HEAD。
- **相關分支與 commit**：`claude/gracious-bardeen-vwo4rr`。
  - 背後察覺與節拍鍵：236f9b3、daaa8df（滑桿）。
  - check_arrive：ab6e031。
  - 聽的計時與七段測試：9f7a2ac。
  - 這段交接：本次提交。

## 1. 檔案結構與入口

三個檔都用 UMD 包裝（一種讓同一個檔案在瀏覽器變全域變數、在 Node 變 `module.exports` 的寫法）。檔頭註解是最完整的規則說明，改規則前先讀檔頭。

### 木馬之夜 `troy-prologue/risset.js`（1219 行，全域 `RissetRules`）
- 規格：`docs/design/2026-11-06-risset-troy-prologue.md` 第 6.2、6.3、8 節（**循環長度與盲區以 8.1 節為準**，6.2 是第一版）。
- 關卡資料（11/17 起）：`troy-prologue/level-troy.js`，純資料，UMD：瀏覽器是 `window.TroyLevelData`，Node 用 `require`。
  - 頁面要先載 `level-troy.js` 再載 `risset.js`（`index.html`、`audio-test.html` 已加）。
  - `buildLevel()` 等於 `resolveLevel(資料)`：深拷貝一份，字串 `"BELLY_Y"` 換成 `T.BELLY_Y`，每次都給新物件。
  - 編輯器存的資料用 `RissetRules.resolveLevel(data)` 轉成 level，再傳 `createLevel({level})`。
  - 資料檔裡不能有函式或算式；角度存數字（−π/2 寫 `-1.5707963267948966`）。
  - 區數由資料決定（11/17 第二步）。區號＝陣列索引；區 0 是開場字卡，按開始從區 1 起玩。每一區的欄位：
    | 欄位 | 意思 | 沒寫時 |
    |---|---|---|
    | `name` | 區名，`RissetRules.ZONE_NAMES` 從這裡讀 | — |
    | `exit.kind: 'gate'` | 這一區＝城門區（門閂、推門、結局、門閂提示、`hintSignals().latch`），要放最後 | — |
    | `belly` | 這一區＝腹中（踩拍走提示、腹中練習開門、移動限制在矩形裡） | — |
    | `teach` | `'blind'`＝教最響的一擊與衝刺；`'takedown'`＝教蹲走、暗殺與屏息 | 不教 |
    | `tier` | 難度階：節奏基準倍率（ZONE_MUL）、畫面輔助分區、假驟降（`FAKE_FROM_ZONE`）看它 | 區號 |
    | `driveSeg` | 期末企劃的段號（0～8） | 沿用前一區 |
  - 新匯出：`isGateZone(level, z)`、`zoneTier(level, z)`。`startZone` 上限＝區數減 1。
  - 試驗場（`?lab=`）的起始區號和場景座標仍照預設地圖寫死，換地圖時試驗場不保證能用。
- 常數表：`const T = Object.freeze({...})`，第 70～150 行左右，每個常數旁有中文註解。
- 入口：`createLevel(opts)` 回傳遊戲物件 `g`，方法掛在 `g` 上：
  - `g.step(t, input)`（第 848 行起，主迴圈）：`t` 是音訊時鐘絕對秒數；內部算 dt，最多 `MAX_DT` 0.1 秒（只限制移動與規則，循環時鐘照實際經過的音訊時間推進）。
  - `g.start()`、`g.retry()`、`g.drain()`（取走本幀事件 `g.out`）。
  - `opts`：`{T（覆寫常數）, seed, rng, level, t0, startZone, visualAid}`。
- 循環時鐘：`updateClock → advanceClock / snapClock`（在 `createLevel` 閉包內）；目標長度 `cycleTargetFor`，實際長度每秒最多改 `CYCLE_RATE` 20%。
- 匯出的純函式：`phaseAt`、`cycleIndex`、`inBlind`、`blindLen`、`radiusAt`、`bassBeatNear`、`zoneMul`、`cycleTargetFor`、`layerBeats`、`layerCount`、`beatPhases`、`layerGain`、`beatsBetween`、`alertBlindAt`、`stepMasked`、`nextStepAt`、`nearestMaskBeat`、`visualAidFor`、`hintSignals`、`hintsFor`、`hintLadderFor`、`ladderText`，以及幾何小工具。

### 比箭 Risset 版 `bow-risset/rules.js`（915 行，全域 `BowRissetRules`）
- 規格：`docs/design/2026-11-07-risset-bow-vengeance.md` 第 2 節。
- 常數表：`var TUNING = {...}`（第 63 行起，含 `heart`、`string`、`aim`、`difficulties` 子表）；主題 12 音 `THEME12`；提示文字 `HINTS`、`TEXT`。
- 入口：`createRound(options, rng, carry, now)` → `stepRound(round, dt, input)`（第 699 行，主迴圈；`input.now` 給了就以音訊時鐘為準）→ `fireRound`。
- 心跳（Risset 節奏）：`createHeart`、`heartAt(h, t)`、`heartBeatsBetween`、`heartDropsBetween`、`cycleLen(j)`；第一次驟降在開始拉弓後 `firstDrop` 秒，之前是 j = −1 的預備循環。
- 其他：上弦 `stepString`（謝帕德）、拉弓 `stepDraw`、彈道 `simulate`、飛行與主題對時 `flightTimeline / realTimeAt / arrowTimeAt`、起鬨 `heckleOffset`、程式玩家 `createBot`、`playRound`。

### 大廳復仇 `vengeance/vengeance.js`（761 行，全域 `VengeanceRules`）
- 規格：現行版是 `docs/design/2026-11-07-risset-bow-vengeance.md` 第 3 節；**下一版（合成版 v2）** 是 `docs/design/2026-11-08-vengeance-v2-spec.md`（常數表第 13 節、介面第 13.6 與 17.1 節、測試清單第 16 節）。
- 常數表：`const T`（第 60～130 行左右）；難度覆寫 `DIFFICULTY`（第 134 行起，只列和 T 不同的值）；`constantsFor(difficulty, extra)` 合成 `game.T`。
- 入口：`createGame({t0, seed, difficulty, dynamic, cycle, K, hints})` → `step(g, t, input)`（第 570 行，主迴圈）；事件在 `game.events`（每幀重設）。
- 循環：`cycleOf(g, t)`（查任何時間的循環資訊）、`cycleLenFor(g)`（下一個循環長度，只在交接時決定）、`commitCycles`；固定模式下 `cycleOf` ≡ `cycleAt(t, t0, K)`。
- 其他：`planCycle`（排每輪出手）、`shoot`、`traceShot`、`resolveAttack`、`expose`（空檔外放箭引來的擲矛）、程式玩家 `botInput`。

### 換層試驗場 `layer-ride/rules.js`（約 730 行，全域 `LayerRideRules`；方向乙，報告後才做進正式原型）
- 規格：`docs/design/2026-11-10-direction-b-layer-sandbox.md`（數學第 2 節照做、常數第 3 節、驗收第 7 節 A1～A16）。
- 常數 `T`（凍結）；入口 `createGame({t0, seed, T})` → `step(game, t, input)` → `drain(game)`；`input = {walk, switchAt}`。
- 純函式：`voiceU`、`gainAt`、`beatU`、`beatTime`、`intervalAt`、`rideable`、`voicesAt`、`beatsBetween`（半開 [a, b)）、`switchWindows`、`coincidentBeats`；程式玩家 `botInput(game, t, {kind, sigma, react, seed})`。
- 事件 `EVENTS`：window_open／window_close／voice_in／switch_none／switch_ok／switch_off／step_masked／step_loud（cause thin、fast）／guard_hear／caught／win。

## 2. 介面約定（和聲音、畫面對接）

共通原則：**規則是唯一的時間來源與常數來源**。時間一律是音訊時鐘（`AudioContext.currentTime`）絕對秒數；按鍵判定用「按鍵當下的音訊時間減輸出延遲」，沒給才用幀時間。

### 木馬之夜
- 每幀順序（畫面層）：`audio.now()` → `g.step(t, input)` → 畫面 → `audio.update(g)` → `g.drain()`。
- `input`：`{yaw, mx, mz（世界座標方向）, breath（按住）, dash, takedown, calm（一幀事件）, actAt, calmAt}`。
- 狀態給聲音讀：`g.T`、`g.cycle.{T, targetT, p, index, blind, fake, nextFake, anchor:{t,p,T,index,start}, blindFrom, blindTo, alertBlind}`、`g.bass.{period, anchor, nextBeat}`、`g.alarm`、`g.hunted`、`g.visualAid`。聲音用 `p(t) = anchor.p + (t − anchor.t) ÷ anchor.T` 外推排程。
- 事件 `g.out`：`{type:'msg'|'sfx'|'hint', a, ...}`。sfx 名稱：`pre_blind`、`step_masked`／`step_loud`（帶 `x, z, beatT`）、`calm_ok`／`calm_bad`（帶 `index`）、`calm_done`、`latch_step`（`index` 0～7）、`latch`、`gate_open`、`breath_in/out`、`gasp`、`dash`、`takedown(_fail)`、`alert`、`hunt`、`escape`、`caught`、`trapdoor`、`checkpoint`。
- 聲音層讀的規則函式：`RissetRules.T`、`beatPhases`、`layerGain`、`beatsBetween`；**另外會找 `blindWindows(a, b, game)`，但規則沒有匯出**（見陷阱）。

- 2026-11-12 加速錯覺 13.3 第二步：新鼓聲（`MOVES_MODE` 開且 `T.DRUMS` 不是 'old'）時，這一局的 `g.T.RISSET_M` 是 6（常數 `RISSET_M_NEW`），其他情況 7。聲音從 `state.T.RISSET_M` 讀，不要讀 `RissetRules.T`（那是常數表，永遠 7）。（11/15 已退回：一律 7，`RISSET_M_NEW` 已刪。）
- 2026-11-15 `DRIVE`（期末版企劃 `docs/design/2026-11-15-final-gdd.md` 第 3 節）：
  - 每幀讀 `g.drive`：0.30～1.00；`T.DRIVE_MODE` 關時是 null。
  - 每幀讀 `g.driveInfo`：`{seg, segT, hunted, pre, enter, fixed}`，給試驗場面板。
  - 規則在每幀 `g.step` 跑完之後才算，不發事件、不用亂數，任何判定都不讀它。
  - 網址 `?drive=0` 要由畫面層轉成 `opts.T.DRIVE_MODE = false`，規則不讀網址。
  - 純函式 `RissetRules.driveFor(段, 該段經過秒數, 是否追殺中, 追殺前的值, o?, K?)`。`o` 可給 `{enter, huntT, endT, endFrom}`。
  - 現有區對應企劃的段（11/17 起寫在關卡資料每一區的 `driveSeg`，常數 `T.DRIVE_ZONE_SEG` 已刪）：

    | 區 | 企劃的段 | 起→止 | 目標時長 |
    |---|---|---|---|
    | 0 開場 | 序 | 0.30 固定 | — |
    | 1 木馬腹中 | 段 1 木馬腹中 | 0.30→0.35 | 60 秒 |
    | 2 神殿廣場 | 段 3 神殿廣場 | 0.45→0.60 | 80 秒 |
    | 3 城牆下的窄巷 | 段 5 窄巷 | 0.70→0.80 | 70 秒 |
    | 4 城門 | 段 7 城門 | 0.90→1.00 | 70 秒 |

    段 2 木馬下、4 慶宴的街、6 沒有火的後街還沒做，所以換區時會跳過一段，靠「換段 4 秒滑上」補（例：腹中 0.35 → 廣場 0.45）。新區做好後只改這張對應表。
  - 試驗場 `createLevel({lab: 'drive'})`：第 2 區、衛兵全放倒、出口擋住。入口如下（畫面層接按鍵與面板，`index.html` 的 `LAB` 清單要加 `drive`）：
    - `g.labDriveSeg(n)`：切到段 0～8，照換段規則滑；null 回到照區算。
    - `g.labDriveSet(v)`：直接定值（夾在範圍內）；null 放開。
    - `g.labDriveHunt(true/false)`：假裝追殺開始或甩掉，只影響 `DRIVE`；null 回到照遊戲。

### 比箭 Risset 版
- 聲音：`follow(heart)` 後每 25 ms 補排 0.4 秒內的拍，讀 `heartBeatsBetween`、`heartAt`；畫面每幀讀 `round.heart`／`round.hb`。
- 事件名稱：`string`、`strung`、`slip`、`heart`、`drop`、`heckle`、`fire`、`pass`、`result`、`cancel`、`stop`；暗示事件 `{type:'hint', key, level, text（第 2 階起）, keys（第 3 階）}`。

### 大廳復仇（現行版）
- `input`：`{yaw, pitch, mx, mz, shoot, shootAt, dodge, dodgeAt, breath（按住）, tele, teleAt, pick}`。
- 畫面與聲音讀：`game.T.{GAP_LEN, EYE_Y, PICK_R, BREATH_MAX, BASS_OFFSET, ARROWS}`、`VengeanceRules.cycleOf`。
- 事件：`cycle`、`pre_gap`、`gap`、`attack_warn`（帶 x, z）、`spear`、`dodge(_ok)`、`breath_*`、`block`、`shield_hit`、`hurt`、`fall`、`shoot`、`miss`、`down`、`exposed`、`pick(_none)`、`empty`、`bow_busy`、`tele_ok/miss/busy`、`surrender`、`win`、`hint`。
- v2 會新增的狀態、事件、輸入：見 v2 規格第 13.6、17.1 節（`game.phase`、`stamina`、`slots`、`cmd`、`strikeBeats`、`impactBeats`、`nearestStrike`、`createLab` 等），實作時以那兩節為約定。

## 3. 陷阱

- 2026-11-09 木馬之夜：聲音層 `audio.js` 會優先用 `RissetRules.blindWindows(a, b, game)` 拿盲區時段，但規則**沒有匯出**這個函式，所以聲音目前用自己的預測（含警戒時低音拍之間的盲區）。等於兩邊各算一份，警戒或假驟降時可能對不上。要補就在規則加 `blindWindows` 並寫測試，再通知聲音。
- 2026-11-09 大廳復仇：`HINTS.tele.keys` 寫死「前後 0.15 秒內」，沒有從 `BASS_WIN` 生成（違反 `retrospective.md` 第 15 項）；改 `BASS_WIN` 或之後難度覆寫它時文字會錯。木馬之夜已經有 `hintsFor(K)` 的做法可照抄。
- 2026-11-09 公式複製、沒有共用：`bow-risset/rules.js` 的 `layerBeats／beatPhase／layerGain` 複製自木馬之夜，`vengeance.js` 也有自己一份 `layerBeats／beatPhases／layerGain／bassBeatNear`。規定是不跨資料夾引用，所以**改 Risset 公式要三個檔一起改**，並各自跑測試。
- 2026-11-09 名稱不一致：比箭 Risset 版是 `beatPhase`（單數）、另外兩個是 `beatPhases`；常數表名稱也不同（`T` vs `TUNING`）。聲音層對接時注意。
- 2026-11-09 舊名別名：木馬之夜 `T.BLIND` 是 `BLIND_LEN` 的舊名（畫面、聲音還在讀）；`createLevel({T:{BLIND}})` 只給舊名時會同步成 `BLIND_LEN`。改盲區只改 `BLIND_LEN`。
- 2026-11-09 聲音層備援常數：`troy-prologue/audio.js` 與 `vengeance/audio.js` 檔頭各有一份「規則沒載入時」的備援值（例如大廳的 `CYCLE: 7.2, GAP: 0.6, BASS_PERIOD: 2.4, BASS_OFFSET: 1.2`）。改規則常數時要提醒聲音角色同步備援值，不要自己改他們的檔。
- 2026-11-09 時間步長：木馬之夜 `MAX_DT` 0.1 只限制移動與規則，循環時鐘照實際音訊時間推進（分頁休眠超過 `CLOCK_MAX_GAP` 30 秒直接接上）。寫測試推時間時要分小步，不然移動會被截斷。
- 2026-11-09 v2 常數數量：v2 規格第 13.4 節初版合計寫錯過一次（56 → 57），審議後是 66 個新增、2 個刪除（`IMPACT_P1/P2`）。實作時照表逐項核對，不要信合計數字。
- 2026-11-09 「234 項」是連 `tools/telemetry/*.test.js` 7 項一起算；只跑規則與原型是 227 項（見第 4 段）。報數字時說清楚算不算遙測。
- 2026-11-10 改常數後測試的距離前提會失效：4A 把 `R_BASE`／`R_GAIN` 放大、`DASH_HUNT` 加倍後，三條舊測試的「夠遠聽不到」「衝完還聽得到」場景不成立。修法是把場景距離改由 `radiusAt` 等常數推算，**不要改規則去遷就測試**（agy 曾為此偷加感知分級、延長陰影）。
- 2026-11-10 新狀態要檢查所有呼叫點：`makeAlerted` 只收巡邏中的衛兵，`heardLoud` 分支直接改呼叫它，結果起疑中的衛兵聽到喘氣什麼都不發生（舊版會追殺）。加新狀態時，逐一確認舊狀態走的路沒被吞掉。
- 2026-11-10 陰影比 `DASH_HUNT` 小：關卡陰影最窄的一邊約 2.5～6 公尺，追殺衝刺 6 公尺一定衝出陰影，除非撞牆。「衝刺後躲陰影」要靠落進另一塊陰影，畫面與關卡設計要知道這件事。
- 2026-11-11 木馬腹中練習的「連續 4 步踩準」幾乎不考時機：腳步起步後會自己對齊下一個可聽拍，所以只要一直走，第 3 步起多半就踩準。不看拍、一直來回走的程式玩家 20/20 過、中位 11.6 秒（完美 10.3 秒）；只按前進過不了，只是因為腹中約 5.7 公尺、撞到東牆就停、不再產生腳步。
- 2026-11-11 註解不要插在多行運算式中間：`// ...` 會把同一行後面的 `&& 條件;` 一起吃掉，JS 靠自動補分號照樣跑，測試數字悄悄變（完美踩拍掉到 30%）。註解一律放在上一行。
- 2026-11-11 程式玩家有兩份（12/08 已合成 `bot.js` 一份，這條作廢）。
- 2026-11-10 換層試驗場 A3 曾「不過」是測試的錯：把 `ride.id` 設成負的、卻只在 0～1000 秒找窗。agy 說的「改半開區間」沒有關係。看到測試不過先看測試的時間範圍。
- 2026-11-10 換層試驗場 A10 在規格准許的 `SUSP_LOUD` 0.2～0.4 × `SUSP_DECAY` 0.02～0.05 內不可能過：18 公尺只換 3 次，全按歪疑心最高 0.8。只有 0.4／0.02 能同時過 A8、A9、A11。已交設計席，測試只印數字。
- 2026-11-10 程式玩家讀得到精確的 r(p) 與視野：調 `R_GAIN` 它只會繞遠，通關率幾乎不動（10／12／14 → 92%／92%／90%）。要量「玩家會不會失誤」得從輸入誤差下手（`makeBot({sigma})`），不要期待改感知常數能壓通關率。
- 2026-11-10 憋氣時不能移動：測試裡要「走一步」的那一幀不能同時 `breath: true`。
- 2026-11-10 改了狀態行為（例如高度警覺中被看見會累積），舊測試若剛好站在那個情境裡會失敗——先判斷是行為修正讓前提失效（改場景、寫明原因），不是放寬斷言。
- 2026-11-10 `T.COVER_MODE` 預設 true（殘響掩護）：測試檔的 `lvl()`、`dynLvl()` 一律加 `COVER_MODE: false`，既有測試＝舊盲區版的回歸測試；`R.HINTS`／`R.HINT_LADDER` 是預設常數產生的（新版文字），舊版比對要用測試檔的 `OH`／`OL`。新版測試用 `cvr()`。
- 2026-11-10 N1 兩版不能直接比：殘響掩護版多算「p > HIGH_P 而且範圍內沒人看得到你」為主動，定義本身就變寬了（見 `activeNow`）。
- 2026-11-10 指令要用絕對路徑：一次 `cat >> risset.test.js` 在預設資料夾執行，在共用 worktree 根目錄多生出一個檔（已刪）。在 pr10wt 工作時，每段指令都先 `cd` 到絕對路徑。
- 2026-11-10 總控可能在你改到一半時提交：731392f 把還沒接上程式的 `COVER_MODE` 常數一起提交了。回訊時說清楚哪些改動已在提交裡、哪些還沒。
- 2026-11-11 `T.MOVES_MODE` 預設 true（搭配動作）：測試檔的 `OLD` 改成 `{COVER_MODE: false, MOVES_MODE: false}`，舊版回歸測試連同搭配動作一起關掉；「7.4 文字表」那條改用 `K0 = {…K, MOVES_MODE: false}`。關著時 `hintsFor` 不產生 `crouch` 這一則（數字白名單測試會掃全部提示）。新測試用 `mvs()`／`mvOff()`。整夜驗證要重現報告版得加 `--moves 0`。
- 2026-11-11 程式玩家讀的是上一幀的狀態：「只在掩護窗按住 Shift」的玩家，窗剛結束那一幀還按著，會跑出一步在窗外（被聽到）。要預留一幀（窗剩不到 1/30 秒就放）。凡是「窗內才做」的程式玩家都有這個問題。
- 2026-11-11 規則沒有視線遮擋：衛兵看不看得到只看距離、視野角、陰影，牆不擋視線。搭配動作的矮掩體（`low: true`）是唯一的遮擋，而且只在蹲著時算。
- 2026-11-11 STEP_R 調大會先拖慢完美玩家：程式玩家讀 `g.T.STEP_R`，會避開離衛兵這麼近的路，半徑 4～6 時完美的通關時間從 44 秒變 75～94 秒，σ0.12 跟著變慢，兩者的比例卻幾乎不動（1.01～1.17 倍）。想讓「手不準要付代價」，加大聽覺半徑不夠。
- 2026-11-11 全程蹲的程式玩家要會站起來：被追殺還蹲著逃、蹲著去暗殺（半速，最響的一擊裡繞不到背後，一直失手到逾時），都是程式玩家的錯，不是規則。
- 2026-11-11 量「被追殺時怎麼逃」別用整關程式玩家：它被追殺時通常已站在影子旁，跑不到 0.1 秒，比不出差別。要用固定場景（離影子幾公尺、追兵在背後幾公尺、起始時間掃一整個循環）。追殺中最響一擊的衝刺是 `DASH_HUNT` 6 公尺，離影子太近時會衝過頭、穿出另一側，走回來出聲就被追上——程式玩家要在剩下距離 > `DASH_HUNT` 時才衝。
- 2026-11-11 `endHunt(t)` 要帶時間（第 10 節：開關開時，追殺期間起疑的安撫倒數與慢低音拍子從這一刻重算）。追殺中起疑不出 `panic` 提示，等追殺結束才出。
- 2026-11-11 第 12 節後 `endHunt()` 不再帶時間（10.3 作廢）。開關開著時甩掉追兵要「每名追兵都搜完（`q.search.done`）＋ `t − g.huntKnownAt ≥ ESCAPE_STILL`」；測試裡手動造追殺要一起設 `q.knownAt`、`q.search = null`、`g.huntKnownAt`。測試要玩家「在影子裡」時先確認 `g.player.hidden`（影子東界 x 30，超過一點就在外面，追兵每幀都知道你在哪，`hunt_heard` 不會發）。
- 2026-11-11 第三次起疑（`CALM_MEMORY_N`）會讓「靠反覆安撫過關」的程式玩家輸：舊盲區模式完美程式玩家開關開著 100% → 89.6%（失敗 24/200 全是這個），主模式完美 100 局裡 seed 52 也是。不是規則壞掉。
- 2026-11-11 第 13 節後開關開著沒有 `suspicious`／`alerted`／`panic`：`makeSuspicious`、`makeAlerted` 一進去就轉 `enterCheck`。新測試要看「被注意到」就找 `check_start`，不是 `alert`／`alerted`。`cvr()` 已改成 `MOVES_MODE: false`（11/10 的殘響掩護測試都是報告版前提）。查看的「轉向 0.5 秒」不判定，測試要等它過了才會追殺。
- 2026-11-11 程式玩家躲查看時，躲點要避開「任何一名查看中衛兵要去的點」3 公尺內（另一名衛兵常聽到你在影子裡的呼吸、直接走到你身上），回程沿走過的點倒著走（窄巷裡直線回路線會被牆擋）。
- 2026-11-11 量追殺難度要看「有被追殺的局裡因追殺失敗佔幾成」，不是通關率（第 14.2 節）。貼身場景裡「只用走的」也甩得掉，是因為一直走時腳步自動對齊鼓點、連三步就觸發減速（HUNT_SLOW），關掉減速才看得出跑的用處。
- 2026-11-11 走法試驗場 P1 兩步之間腳是停的：`heardBreath` 的「站著」改成不含「按著方向鍵、兩步之間」，不然巡邏衛兵在你走路途中就聽到站著的呼吸（沒改之前完美 6/20 被追殺）。
- 2026-11-11 程式玩家「聽著躲」躲在哪很關鍵：搜索線是「消失點 → 影子中心 → 穿出去的那端」，斜著進影子時「離入口最遠的角」正好在搜索線上，追兵一路走過去就碰到（第 17 節後整關被抓的 40 局裡 33 局是這樣）。改躲「離搜索線最遠的角」σ0.12 輸掉 83% → 53%。第 17.3 節已採用，兩份程式玩家都改了。
- 2026-11-09 工作位置：規則工作階段改檔一律在 worktree `~\test1\.claude\worktrees\openrouter-api-key-setup-383957`（分支 `claude/gracious-bardeen-vwo4rr`），不要碰 `~\test1` 主資料夾（寫檔鉤子會擋）。

## 4. 驗證方式

- 全部規則測試（在上面那個 worktree 的根目錄）：
  ```
  node --test prototypes/*/*.test.js prototypes/odyssey-series/*.test.js
  ```
  看最後的 `ℹ tests` 與 `ℹ fail`。**2026-11-09 基準（分支 `claude/gracious-bardeen-vwo4rr`）：227 項，227 通過，0 失敗**，約 6 秒。
- 各檔項數（`test(` 呼叫數，加總 = 227）：木馬之夜 `risset.test.js` 82、比箭 Risset 版 `rules.test.js` 23、大廳復仇 `vengeance.test.js` 35；其他（不歸我改，但一起跑）：`beggar-hall/sim.test.js` 36、`bow-contest/rules.test.js` 29、`odyssey-series/series.test.js` 14、`underworld.test.js` 8。
- 只跑一檔：`node --test prototypes/vengeance/vengeance.test.js`。
- 程式玩家統計：`vengeance.test.js` 最後一項「程式玩家三段難度各 50 局」會印出勝率（給設計文件用）；比箭 Risset 版用 `playRound` / `createBot`。改數值後看勝率有沒有大幅移動。
- 每加一個機制：要有試驗場（v2 規格第 19 節）與自動化檢查；試驗場的預期不能是同義反覆（第 19.5 節）。
- 規則改完、要真耳朵判斷手感的事：寫進 `docs/process/approvals.md`「待核准」，不自己下結論。

## 5. 上次做到哪、未完成

- 2026-11-09：第一次接手，只讀檔與填筆記，**沒有改任何程式**。測試 227 全綠。
- 未完成（等主對話派工，不自己開工）：
  1. 大廳復仇 v2 合成版第一批（v2 規格第 17 節「規則」列）：程式裡還沒有任何 v2 常數（`STRIKE_`、`STAMINA_`、`CHARGE_` 等 0 個）。預定 11/12 期中報告後開始。
  2. 木馬之夜補匯出 `blindWindows`（第 3 段第 1 條），需要和聲音角色對接。
  3. 大廳復仇 `tele` 提示文字改由 `BASS_WIN` 生成（第 3 段第 2 條）。
  4. 第二輪真耳朵試玩回饋若有規則面的修正，由主對話轉來。

- 11/09 晚（總控）PR #10 已由 agy 修到 88 條剩 2 條失敗（33、35，見 PR 留言），分支 `copilot/claudegracious-bardeen-vwo4rr` ad747e3。接手：修這兩條、複審整份 4A 規則層，過了回訊總控合併。

- 11/10（總控）PR #10 剩 1 條（33）。agy 提的修法（追殺分支加 `moved`）總控不收，理由見 PR 留言；請判斷是改測試場景還是設計要改（後者叫設計席）。分支最新 377fe44。

- 11/10（總控）報告第 8 題要你補一句：「沒被發現時看盲區行動」和「被警戒後跟慢低音安撫」兩個狀態的切換條件（寫進 `docs/process/report-structure-draft.md` 第 4 節第 8 題）。

- 2026-11-10（規則）PR #10 複審完成，改在 PR worktree（`scratchpad/pr10wt`，377fe44 之上，未提交）：
  - `risset.js`：把 agy 加的兩處感知分級改回（`heardMove`、`heardBreath` 回到整個 r(p)，4A 的 M7 只改常數）；修 `heardLoud` 回歸（起疑中的衛兵 p > 0.6 聽到大聲 → 照舊追殺）。
  - `risset.test.js`：第 33 條、8.3「太遠聽不到」、8.5「先待在遠處」三個場景改由常數推算距離；新增 1 條回歸測試（起疑中喘氣 → 追殺）。
  - 結果：木馬之夜 89 條、全部（含遙測）241 條全過。
  - 報告第 8 題答點 2 已補切換條件。
- 未決（等總控）：南側拱廊陰影 z 29 → 30 要不要留（agy 改的關卡資料，影響畫面）；高度警覺中「站著被看到」不累積疑心是否符合設計；`hint('alerted')` 與 `msg` 會各出一次同一句；4A 設計列了 `FAKE_SUSP_JUMP`，任務簡報漏了、沒實作。

- 2026-11-10（規則）殘響掩護（甲）規則層完成，改在 pr10wt（731392f 之上，未提交）：
  - `risset.js`：`T.COVER_MODE`（預設 true）；COVER 下 `rollFake` 不抽假驟降；p > HIGH_P 時 `heardMove` 只認這一幀的 `step_loud`（被看見照舊）；`fireBrightness(game)` 改讀 `dangerOf(game)`＝(CYCLE_FAR − cycle.T) ÷ (CYCLE_FAR − CYCLE_HUNT)，只有舊版盲區壓暗到 `FIRE_BLIND`；新狀態 `game.danger`；匯出 `dangerOf`、`coverWindows`（＝`blindWindows`）；`blind`／`dash`／`takedown`／`step` 提示文字依模式生成（新版不說「斷掉」，待設計席潤稿）。
  - `risset.test.js`：既有測試固定舊版；新版 7 條（預設與別名、不抽假驟降、時間窗逐幀和舊版相同、踩拍不被聽見、離拍與被看見會進高度警覺、窗內感知 0 與慢時照舊、火光與文字）；程式玩家統計 1 條（`makeBot({cover})`、`makeForwardBot`、`activeNow`、`runGame`）。
  - 數字（各 50 局、一條命）：舊版固定策略通關 100%、N1 38.1%、93 秒；新版固定策略＋踩拍走 100%、N1 87.4%、51 秒；新版不用踩拍走 100%、N1 69.0%；只按前進鍵：新版通關 0%（走到窄巷 56%、城門 6%），舊版 0%（全死在第 1、2 區）。
  - 結果：木馬之夜 97 條、全部（含遙測）249 條全過。
- 未決（等總控／設計席）：p ≤ HIGH_P 時踩拍走仍會在範圍內累積疑心（文件只規定 p > HIGH_P，慢的時候踩拍沒有掩護，是否本意）；只按前進鍵在新版能走到窄巷 56%，擋住它的主要是城門門閂，不是衛兵；新版提示文字要潤稿。

- 2026-11-10（規則）PR #10 與甲版已合併進工作分支（169c78a），pr10wt 已刪；之後一律在共用 worktree 改。這輪在共用 worktree 重做「殘響掩護版所有提示都不准說『斷』、檢查實際發出的暗殺提示」（`risset.test.js`，未提交），249 條全過。

- 2026-11-10 夜（規則，新總控派工）設計席第 7 節規則部分，共用 worktree 未提交：
  - `risset.js`：`COVER_EAR_P: 0`，`coverEar = COVER_MODE && p > COVER_EAR_P`（慢的時候也是踩拍聽不見；出聲腳步後果不變：p ≤ HIGH_P 只有 STEP_R 內加 SUSP_STEP，p > HIGH_P 進高度警覺）；7.4 文字表全套（`hintsFor`、`hintLadderFor`、新增 `causesFor(K)` 匯出，`CAUSES` 依模式；腳步露聲訊息 `MOVE_HIGH_MSG`）；複審兩項修好：高度警覺中站著被看見（或聽到呼吸）照巡邏累積疑心；進高度警覺 msg 改成說發生了什麼（只有腳步露聲才有），提示只出一次。
  - `risset.test.js`：7.1 新測試、7.4 文字表、高度警覺被看見與提示不重複；「高度警覺到期」舊測試改成觸發後退到 r 外（行為修正讓前提失效）；程式玩家加 `sigma` 起步誤差、N1 加「新版量法」尺。
  - 數字（各 50 局一條命）：新版完美踩拍 100%、N1 95.7%；σ 0.12 新版 92%（目標 50～85% 未達，`R_GAIN` 調了沒效，已寫進 approvals.md 待裁決）、舊版 62%；只按前進鍵新版 0%（窄巷 64%、城門 12%）；舊版 N1 自己的尺 38.1%、新版量法 77.2%。
  - 全套 256 條全過。

- 2026-11-10 夜（規則）M9 教學重排＋7.8 新驗收，共用 worktree 未提交：
  - `risset.js`：`enterZone` 依模式排教學。殘響掩護版：區 1 `step`（踩拍走）→ 區 2 第一個掩護窗 `blind`、下一個窗 `dash` → 區 3 進區 `takedown`、隔 `HINT_GAP` 秒且 p > HIGH_P 時 `breath` → 區 4 `gate`；起疑、高度警覺、追殺、腳步太吵、窗外按 Shift 照舊是事件提示。舊版完全不變。新增閉包變數 `dashHintGate`、`breathHintAt`。
  - `risset.test.js`：M9 三條（新版整關順序與不說「斷」、區 2 不按 Shift 的 blind→dash、舊版順序不變）；程式玩家統計改成「11/10 7.8 改」，加 σ 0.25、通關時間中位、每局進高度警覺次數。
  - 7.8 數字：完美 100%、44 秒、0.04 次；σ0.12 92%、44 秒、0.46 次；σ0.25 86%、44 秒、0.58 次；只按前進 0%；舊版完美 100%、94 秒；舊版 σ0.12 62%、97 秒。兩條新驗收都沒過（1.01 倍、0.46 次；6 個百分點、1.00 倍），已寫進 7.8 節末尾，不改規則。
  - 木馬之夜 103 條全過；全套 260 條中只有 `tools/telemetry/overnight.test.js` 的「σ 玩家誤差抽樣」1 條失敗，是錄音與工具角色進行中的未提交檔（只用 mulberry32，和規則無關）。

- 2026-11-10 夜（規則）設計席 7.9：`visualAidFor(zone, mode, K)` 多收 K，殘響掩護版 auto 表改成區 0～2 = 1、區 3 = 0.5、區 4 = 0（畫面輔助與木魚都讀 `game.visualAid`，不用另改）；舊版原表不變；不給 K 時用預設常數（新版）。測試 +1（舊 8.2 那條的純函式呼叫改帶舊版 K）。全套 261 條全過，未提交。下一件：方向乙換層試驗場 `prototypes/layer-ride/` 收尾（等總控轉來）。

- 2026-11-10 夜（規則）換層試驗場收尾（`prototypes/layer-ride/`，未提交）：
  - 公式逐條對過規格第 2 節，照做；agy 只改了 `SUSP_LOUD` 0.4、`SUSP_DECAY` 0.02（准許範圍內，檔頭有寫）；沒有偷改玩法。
  - 修 A3 測試（時間範圍錯）；A10 改成 σ0.08 斷言、σ0.25 降幅只印（測試名「待設計席」）；補 B1～B8 邊界測試；檔頭 `_ref/` 路徑改成真實路徑（`audio.js` 檔頭的 `_ref/` 留給聲音角色）。
  - 數字：A1 0.286～1.584；A2 窗 1.286～1.584 寬 0.298；A3 每窗 2 拍（u 1.322、1.459）；A5 平方和 1.556～1.558；完美 20/20 出聲 0；只走不換 0/20（最晚 0.71 循環被抓）；太早 0/20；太晚 0/20；σ0.08 20/20；σ0.25 20/20（每局按歪 0～3 次）；亂按 0/20。
  - 試驗場 24 條（A1～A16＋B1～B8）全過；全套 285 條全過。index.html 內嵌程式 `node --check` 通過、用到的規則函式都存在；沒開瀏覽器實測。

- 2026-11-10 夜（規則）換層試驗場 A10 照規格第 10 節拆成 A10a（要過）／A10b（只印）：A10a 每局平均按歪 σ0.08 0.20 次、σ0.25 1.35 次（理論 0.18／1.65）→ 過；A10b LANE 60：σ0.08 過關 100%、按歪 0.60、平均最高疑心 0.18；σ0.25 過關 40%、按歪 5.05、最高疑心 0.91。規格第 3 節 `SUSP_LOUD` 0.4、`SUSP_DECAY` 0.02 已同步。試驗場 25 條全過，未提交。

- 2026-11-11（規則）整夜驗證完美踩拍 2 局失敗（seed 191、315，caught_seen，窄巷約 15 秒，都是幀率抖動局）：程式玩家問題，規則沒錯。原因是走到路線點停一幀、再起步時用 1/60 秒預判，抖動下離拍出聲驚動 g3a，之後站在高度警覺的衛兵面前被盯到疑心滿。makeBot 兩處修正（路線點不停、起步判定涵蓋 1/144～1/30 秒），各自單獨都讓 500 局全過。`troy-bots.js` 要照搬的差異寫在共用筆記資料夾 `troy-bots-fix-1111.md`。全套 286 條全過，未提交。

- 2026-11-11（規則）木馬第 1 批（規則部分），共用 worktree 未提交：
  - `risset.js`：`T.HORSE_MODE`（預設 false）、`BELLY_STEPS_NEED` 4；開關開時：腹中衛兵感知整段跳過（零失敗）、出聲腳步改發 `belly_hush` 並歸零、踩準的 `step_masked` 帶 `{n, need}`、湊滿發 `belly_ready`、之後第一個掩護窗開頭發 `trapdoor_open`、沒開前暗門不下；第 1 區進區提示改 `belly`；`level.shadows` 多「木馬東側的影子」（`horseShadowFor(level)` 匯出）。`createLevel({lab: 'belly'})`：開關開、`DYNAMIC` false、從區 1、`guards: []`、爬下暗門 `phase = 'win'`。新狀態 `game.lab`、`game.belly = {n, need, ready, open}`。
  - `risset.test.js`：新增 8 條（檔尾「11/11 木馬第 1 批」），舊的一條沒改。lab 程式玩家：完美 20/20 中位 10.3 秒；σ0.12 20/20 中位 10.4 秒、每局出聲 1.5 次；只按前進 60 秒內 0/20。
  - 交卷檢查：開關關著全套原 286 條照舊全過（現 294）；整夜驗證 500 局見下一行；本批沒動聲音。
  - 整夜驗證（開關關著，`node tools/telemetry/overnight-sim.mjs --n 500`）：兩模式 × 四種玩家共 8 列，和 `c1d4aa3` 報告的表逐字相同（完美 500/500、通關時間中位 44.0／87.3 秒、每局警覺 0.04 次等全部一樣）；`troy-bots.js` 不用改。

- 2026-11-11（規則）木馬腹中照第 1.1 節改「只算起步」，共用 worktree 未提交：
  - `risset.js`：起步判定沿用現有（`!walking` 且距上一步 ≥ `STEP_GAP × STEP_GAP_MIN`）。腹中起步踩準亮一格、`step_masked` 帶 `{n, need, start: true}`；起步踩歪發 `belly_hush {n, need, cost}`、扣 `BELLY_MISS_COST`（新，1）格、最少 0；後續步不亮不扣、帶 `start: false`，出聲的照一般腳步發 `step_loud {start: false}`（腹中衛兵照樣聽不到）。`belly` 提示改成「站定，等鼓點，再踏出去。站定後的第一步踩在鼓點上才亮一格，亮滿 N 格，同伴就替你開門。」（避開「停」字；畫面角色可再改）。
  - `risset.test.js`：重寫第 1.1 節的計數測試、提示測試、lab 程式玩家（完美起步／σ0.12／隨機起步／只按前進，都是站定→起步一幀→站定）。
  - 九個中位（各 20 局，秒）：COST 0：完美 11.7、σ0.12 11.6、隨機 11.7（1.00 倍，不過）；COST 1：11.7、11.6、46.2（3.94 倍，過）；COST 4：11.7、11.5、51.1（4.37 倍，過）。只按前進三種都 0/20。預設取 1。
  - 觀察：σ0.12 和完美幾乎一樣快，因為腹中鼓點密，起步差 0.12 秒常落在另一拍的 ±0.08 秒內；腹中練習能分出「聽拍 vs 不聽拍」，分不出「準 vs 稍不準」。
  - 交卷檢查：開關關著全套 294 條全過（原 286 條沒動）；整夜驗證 500 局 8 列和 `c1d4aa3` 逐字相同；沒動聲音。

- 2026-11-11（規則）`createLevel({lab: 'horse'})`（第 3 節 C2 試驗場），共用 worktree 未提交：`HORSE_MODE` 自動開、`DYNAMIC` false、從區 2、`guards: []`、區 2 出口擋住（`reached = false`），所以不會過關也不會失敗；木馬陰影照開關邏輯加入；`game.lab === 'horse'`。測試 +1（亂走亂衝一分鐘仍在區 2、phase 照舊 play；開關關著的一般關卡出口照常）。全套 300 條全過。
  - 交卷檢查：開關關著全套 300 條全過（原有測試沒動）；整夜驗證 500 局 8 列和 `c1d4aa3` 逐字相同；沒動聲音。

- 2026-11-11（規則）木馬第 3 批 C3 規則部分，共用 worktree 未提交：選第一種做法（等掩護窗）。過關後 `step` 本來就會先推進循環時鐘才返回，所以在 `phase !== 'play'` 那個分支裡偵測「窗剛開」：`HORSE_MODE` 且 `win` 且 `gate.open` 時，開門後第一個掩護窗開頭發一次 `horse_signal {x, z}`（`level.horse` 中心 8.5, 15）。`phase` 轉 win 的時機與通關時間都不變；前提是畫面在 win 之後繼續呼叫 `g.step`（最多約一個循環）。測試 +1（慢時、窗前一刻、窗內開門三種；開關關著不發）。全套 301 條全過。
  - 交卷檢查：開關關著全套 301 條全過（原有測試沒動）；整夜驗證 500 局 8 列和 `c1d4aa3` 逐字相同；沒動聲音。

- 2026-11-11（規則）搭配動作第 1 步（設計文件 `2026-11-11-companion-mechanics.md` 第 7 節），共用 worktree 未提交：
  - `risset.js`：`MOVES_MODE: true`（預設開，`?moves=0` 關）＋ `RUN_HOLD` 0.2、`RUN_SPEED_MUL` 2、`RUN_R` 8、`RUN_STEP_GAP` 0.3（規格沒寫，暫擬）、`CROUCH_SPEED_MUL` 0.5、`CROUCH_STEP_WIN` 0.16、`CROUCH_R` 1.2。輸入多 `run`、`crouch`（按住）；`dash` 仍是按下那一幀。
  - 跑：按住 Shift 滿 `RUN_HOLD` 且有方向鍵才跑；每 `RUN_STEP_GAP` 一步 `run_step {x, z, masked}`，掩護窗（含前沿寬限）內 masked；窗外 `RUN_R` 內巡邏的衛兵 `makeAlerted(…,'run')`，已警覺或起疑的 `startHunt(…,'run')`；跑的時候不發一般腳步。屏息不能跑；蹲著按 Shift 站起來跑。新死因 `run`。
  - 蹲：速度減半；起步判定寬度 `CROUCH_STEP_WIN`（`stepMasked`、`nearestMaskBeat` 多一個 `win` 參數）；離拍腳步只傳 `CROUCH_R`（`heardStep` 與 COVER 的 `heardMove` 都用）；腳步帶 `crouch: true`；矮掩體（雕像台座、貨堆、水缸、石墩，牆資料 `low: true`）蹲著時擋視線；蹲著不能暗殺、推門閂，可以屏息。
  - 提示：`dash` 講點一下與按住；`breath` 補「屏住時聽得到衛兵的腳步在哪。」；新 `crouch`。第 3 區進區先教 `crouch`，`takedown` 改到隔 `HINT_GAP` 秒後的真掩護窗，屏息再隔 `HINT_GAP` 秒（關著照舊）。
  - 試驗場 `lab: 'run'`（區 2）、`'crouch'`、`'listen'`（區 3）：開 `MOVES_MODE`、`DYNAMIC` false、衛兵照常、出口擋住。
  - 測試 +9；全套（含 `tools/telemetry`）312 條全過。`overnight-sim.mjs` 加 `--moves 0|1`。
  - 7.5（各 100 局）：完美 43.9 秒；全程蹲 100%、100.9 秒（2.30 倍）過；亂跑 0% 通關、每局警覺 2.43（要 ≥ 3）沒過（一條命，警覺兩次左右就被抓）；只趁最響一擊跑 100%、42.6 秒（0.97 倍，要 ≤ 0.8）沒過（一局只跑約 2 秒）；σ0.12 站著 91%／44.4 秒／警覺 0.56，一半局蹲 90%／72.6 秒／0.34，全蹲 84%／101.7 秒／0.30。門檻沒調、判定寬度沒調，交設計席。
  - 交卷檢查：開關關著原有測試照過（只改 `OLD` 與文字表那條的常數來源）；整夜驗證 `--moves 0` 500 局 8 列和 `c1d4aa3` 逐字相同；`--moves 1` 同一批程式玩家 8 列也逐字相同（它們不蹲、不按住 Shift）；沒動聲音、畫面。

- 2026-11-11（規則）搭配動作第 8、9 節，共用 worktree 未提交：
  - `MOVES_STEP_R`（預設 2.5）：開關開時這一局 `g.T.STEP_R` 換成它（直接給 `opts.T.STEP_R` 的以它為準）；關著照舊。2.5／4／5／6 各 500 局（完美、σ0.12）**四個都不滿足三條**：σ0.12 時間比 1.01／1.13／1.01／1.17 倍（要 ≥ 1.2）、每局警覺 0.59／0.46／0.71／0.58（要 ≥ 1）；完美都是 100%。照指示不選，留 2.5，表交設計席。`CROUCH_R` 因此不動（1.2）。
  - 久站影子提示：開關開時，同一塊影子裡不動、跨過 4 次交接（超過三個循環）→ 暗示階梯推一階（至少第 2 階），提示這一區的下一步（區 1 `step`、區 2 `blind`、區 3 站崗衛兵還在 `takedown`、區 4 `latch`，否則 `blind`），hint 事件帶 `idle: true`；之後每再久站三個循環一次。追殺、起疑、高度警覺時不算；換區清掉。不加懲罰。
  - `dash` 提示改成第 9.2 節那句（鼓慢、火暗、`RUN_R` 公尺內沒人可以跑；鼓快走、踩鼓點；最響的一擊點一下 Shift 再近也能衝）。
  - 7.5／第 9 節（各 100 局）：全程蹲 100%、2.12 倍 過；亂跑 0% 通關、第一次跑步出聲 100/100 局是高度警覺 過；聽鼓跑 100%、0.97 倍 沒過——一局只跑約 3.3 秒（各區 0.1／1.8／0.5／0.9），因為「衛兵都在 10 公尺外」的時間四區加起來約 1.7 秒（窄巷 0），是關卡太密；只趁最響一擊跑 0.97 倍（只印）。
  - 9.3 重跑（STEP_R 仍 2.5）：σ0.12 全站 91%／44.4 秒／警覺 0.56；一半蹲 92%／80.4／0.50；全蹲 92%／93.0／0.46。全蹲窄巷卡 16 → 8 局：修了程式玩家兩處（被追殺時站起來逃、離站崗衛兵 4 公尺內站起來去暗殺）；剩下 8 局是巷尾兩名交錯巡邏的衛兵，半速通過時被看見——規則／關卡造成，回報設計席。另外查到一個規則邊角：追殺中又有衛兵起疑，安撫的 12 秒計時照跑，追兵走遠時常常來不及（修程式玩家前 11 局是這樣死的）。
  - 測試 +2（第 8 節兩條）、7.5 那條改寫；全套 314 條全過。

- 2026-11-11（規則）搭配動作第 10 節（設計席判讀），共用 worktree 未提交：
  - `MOVES_STEP_R` 維持 2.5；「手不準要付代價」（7.8 那條）與聽鼓跑的輸出改成「只印不判」（原門檻照印，結果寫「達到／未達」）。
  - `dash` 提示改短版：「按住 Shift 可以跑，速度快一倍，但很吵，8 公尺內的衛兵都聽得到，只有最響的那一擊蓋得住；被追的時候就跑。最響的那一擊落下時點一下 Shift，再近也能衝出一小段。」數字由 `RUN_SPEED_MUL`、`RUN_R` 生成；拿掉「鼓慢、火暗、附近沒人可以跑」。
  - 安撫計時（只在 `MOVES_MODE` 開時）：有衛兵在追殺時，其他起疑衛兵的安撫倒數不走、按 Q 不算對也不算錯、不出 `panic` 提示；`endHunt(t)` 時倒數、對準次數、慢低音拍子（`bass.anchor = t + BASS_LEAD`）從頭算，並出 `panic` 提示。報告版不變。
  - 被追殺時逃進影子（只印，固定場景，每格 20 次）：離影子 3／6／10 公尺，走的甩掉 20/20、要 7.7／8.9／10.4 秒；跑的 20/20、7.2／7.8／8.6 秒（跑了 0.5／1.1／1.8 秒）。追兵在背後 4 或 8 公尺結果相同（追兵跟著最後聽到的位置走）。
  - 全蹲卡窄巷尾 8 局：不改（報告後關卡重排）。
  - 整夜驗證：`--moves 0` 8 列和 `c1d4aa3` 逐字相同；`--moves 1` 只有 σ0.12、σ0.25 兩列變——`caught_calm_slow` 2／15 局消失，換成逾時 2／5 局、σ0.25 通關 83.8% → 85.6%。逾時是程式玩家站在站崗衛兵 g3a 正前方 1.4 公尺，「起疑 → 安撫成功 → 寬限 3 秒後又起疑」一直循環到 420 秒（報告版這幾局早在追殺中安撫逾時死掉）。`troy-bots.js` 沒改。
  - 測試 +2（安撫暫停、逃進影子），dash 文字測試加一條斷言；全套 319 條全過。

- 2026-11-11（規則）搭配動作第 12 節（追殺重做），共用 worktree 未提交；全部只在 `MOVES_MODE` 開時：
  - 新常數 `SEARCH_PAUSE` 0.8、`SEARCH_BREATH_R` 2.5、`SEARCH_STEP_R` 5、`RUN_PANT_AFTER` 1.5、`RUN_PANT_DUR` 2.5、`RUN_PANT_MUL` 1.6、`HUNT_CALL_R` 12、`CALM_MEMORY` 30、`CALM_MEMORY_N` 3（「第三次」，規格沒列名，暫擬）。
  - 搜影子：追兵追到消失點（0.3 公尺內，或卡住 1.5 秒）→ `searchRoute`：消失點 → 影子中心 → 從消失點穿過中心那條線出去的那一端（內縮 0.3；消失點就在中心時取最遠的角）；影子取包含消失點、或 3 公尺內最近的一塊。巡邏速度，每點停 0.8 秒環顧。又知道你在哪就回頭追。甩掉＝所有追兵搜完而且最後一次知道你位置已過 `ESCAPE_STILL`。
  - 追兵聽覺（不分追或搜，掩護窗裡照樣聽不到）：沒屏住的呼吸 `SEARCH_BREATH_R`（喘 × 1.6）、踩歪的腳步 `SEARCH_STEP_R`（蹲著 × CROUCH_R ÷ MOVES_STEP_R）。
  - 喘：連續跑超過 1.5 秒，停下那一幀起喘 2.5 秒，不能屏息；一般的 `heardBreath` 也 × 1.6。
  - 喊人：追殺開始時 `hunt_call`，`HUNT_CALL_R` 內巡邏的進高度警覺、轉向喊聲；追殺已開始後 `startHunt` 只讓發現你的那一名加入。追殺中起疑 → 直接高度警覺。第 10.3 節的暫停安撫倒數整段撤掉（`calmPaused`、`endHunt` 重算、`panic` 提示延後）。
  - 第三次起疑：同一名衛兵 30 秒內第 3 次 → `makeAlerted(…, 'calm_memory')` 加訊息。
  - 提示：`hunted` 改「躲進陰影，聽他的腳步…他搜完影子找不到你就會走。連續 N 步…」；`panic` 尾加「同一個人 30 秒內騙不了第三次。」
  - 試驗場 `?lab=hunt`；程式玩家（測試檔 `makeBot` 與 `troy-bots.js`）開關開著時被追殺改「聽著躲」。
  - 12.3 驗收（60 次）：站著等 10%、聽著躲 100%、一路跑 8%、先跑後走 100%（時間中位 11.1 vs 11.2 秒）全過。
  - 整夜驗證：`--moves 0` 和 `c1d4aa3` 逐字相同；`--moves 1` 主模式完美 99.4%、σ0.12 85.6%（上一版 94.4%）、σ0.25 73.8%（85.6%），逾時 0；舊盲區模式完美 89.6%。
  - 測試：第 10 節兩條拿掉，第 12 節 +9；兩條舊測試改用報告版（4A 文字 K2、木馬 C1）；7.5 完美改 ≥ 99%。全套 326 條全過。

- 2026-11-11（規則）搭配動作第 13 節（拿掉安撫、改成衛兵過來查看），共用 worktree 未提交；只在 `MOVES_MODE` 開時：
  - 新常數 `CHECK_TURN` 0.5、`CHECK_WALK` 5、`CHECK_LISTEN` 4；`CALM_MEMORY`／`CALM_MEMORY_N` 沿用名字，改成「30 秒內第 3 次被注意到直接追殺」。
  - `enterCheck(q, t, pos, cause)`：轉向 0.5 秒（不判定）→ 朝 pos 最多走 5 公尺（巡邏速度，卡 1.5 秒算到）→ 停 4 秒左右轉頭 → 走回開始查看的位置、回巡邏（寬限 `CALM_GRACE`）。查看中看到、聽到大聲、跑步（8）、踩歪（5）、沒屏住的呼吸（2.5，喘 × 1.6）就追殺；掩護窗照舊什麼都察覺不到。喊聲叫到的、追殺中才注意到的也進查看；追殺開始時查看中的衛兵一起加入。
  - 開關開著時拿掉：起疑與安撫（沒有 panic，Q 沒作用，慢低音不用對拍、`alertBlind` 不會開）、高度警覺；暗示階梯 `calm` 換成 `check`、提示多 `check`、死因去掉 `calm_*`、多 `step`、`breath`。`g.hints` 兩種模式的 key 都建。
  - 試驗場 `?lab=check`、`g.labNotice(x, z)`。
  - 程式玩家（兩份）：開關開著碰到查看 → 退開並屏息（6 公尺內直線走得到、離任何查看目標 3 公尺外的影子角落；沒有就沿來路退到 3.2 公尺外；他 3 公尺內就屏息；結束沿原路走回）。
  - 13.6 驗收（60 次）：不理他被追殺 72% 過；站著等 100% 過；退開並屏息沒事 45% **沒過**（要 ≥ 85%）——被追殺中位 0.5 秒，衛兵一轉完頭就看到還在空地上的你（離影子 2 公尺，踩鼓點起步再走約 0.8 秒以上）。沒調數值，回報。
  - 整關（100 局）：完美開關開 100%、查看 0.20 次／局；σ0.12 64%（報告版 91%）、查看 1.20 次／局、33 次轉追殺；σ0.25 59%（88%）。報告版起疑 0.19～0.42、高度警覺 0.01～0.56 次／局。
  - 整夜驗證：`--moves 0` 和 `c1d4aa3` 逐字相同；`--moves 1` 主模式完美 96.0%（99.4%）、σ0.12 62.6%（85.6%）、σ0.25 57.2%（73.8%）；舊盲區模式全部約 0%（窄巷，舊盲區版快節奏時一動就被聽到，躲查看的程式玩家沒法用）。
  - 測試：第 12 節兩條改寫成第 13 節版，+8 條；A1 跑那條改成查看；`cvr()`、`hintTimeline(false)` 改報告版。全套 333 條全過。

- 2026-11-11（規則）第 14 節，共用 worktree 未提交：
  - 14.2 重印（500 局，開關開）：被追殺的局裡因追殺失敗 完美 20/21（95%）、σ0.12 176/179（98%）、σ0.25 207/212（98%）；甩掉一次 7.3～8.5 秒；舊盲區模式約 100%（只印）。追殺 102/109 次由查看轉來、開始時追兵中位 6.1 公尺、玩家都不在影子裡；固定場景（追兵在背後）對不上整關。已回報，沒調。
  - 14.2 貼身場景（追兵背後 2、影子 10 公尺，20 次）：只用走的 100%（要 ≤ 40%，沒過）、先跑後走 100%（過）、踩鼓點起步 95%（只印）；關掉減速：只用走的 0%、先跑後走 100%。
  - `?lab=walk`（11.4）：`STEP_MODE` 'glide'（預設）｜'stride'（P1）｜'manual'（P1＋P2），新常數 `STRIDE_LEN` 0.9、`STRIDE_SLIDE` 0.18。P1：一步 0.9 公尺、0.18 秒滑完，下一步在 `nextStepAt`；站定後第一步照起步判定。P2：衛兵圈內（巡邏 `STEP_R`、查看／追殺 `SEARCH_STEP_R`，`manualR(q)`）每新按一下走一步、判定用 `actAt`、不能跑；`manual_on`／`manual_off`；腳步事件多 `stride`、`manual`。試驗場第 2 區、g2b 在 (22, 18)～(22, 22) 來回、玩家 (15, 20) 往東。
  - 量測（看不見、只量聽覺，20 次）：P2 亂按出聲 3.30 步（≥ 2 過）、σ0.12 2.50 vs 完美 0.05（過）、完美時間 5.7 秒＝P0 5.4 秒的 1.06 倍（過）。P1 三種都 20/20、出聲 0.15～0.25 步（P1 分不出準不準，那是 P2 的事）。
  - 測試 +5；全套 338 條全過；`--moves 0` 和 `c1d4aa3` 逐字相同，`--moves 1` 和第 13 節版逐字相同（預設 glide，沒變）。

- 2026-11-11（規則）第 15 節查看修正，共用 worktree 未提交（只在 `MOVES_MODE` 開時）：
  - 查看改成疑心條 `q.check.susp`（同步到 `q.susp`）：進入 `CHECK_SUSP0` 0.4；看到每秒 +(1−0.4)÷秒數（3 公尺內 `CHECK_SEE_TIME`、8 公尺兩倍、線性）；踩歪 +`CHECK_STEP_SUSP` 0.3 並 `retargetCheck` 朝聲音走；沒屏住的呼吸每秒 +`CHECK_BREATH_RATE` 0.3 並朝你走；都沒有每秒退 `CHECK_DECAY` 0.1；跑、大聲照舊直接追殺；轉向那段與掩護窗不動。喊聲叫來的不計入第三次。新事件 `check_retarget`，`check_start` 多 `susp`。
  - **選定 `CHECK_SEE_TIME` 1.5、`CHECK_TURN` 0.5（兩個都是允許範圍的最小值）**：驗收 不理他（往西走開）被追殺 0%（要 ≥ 60%，沒過）、站著等 100%（過）、退開並屏息沒事 100%（過）；調大兩個值只會更難被追殺，所以範圍內過不了，已回報。只印：退開途中踩歪一步沒事 97%；不理他、往南從他身邊走過被追殺 100%。
  - 整關 500 局（開關開）：被注意到後化解 完美 97%／σ0.12 76%／σ0.25 69%；被追殺後甩掉 0／94（σ0.12）、6／138（σ0.25）、完美 0／5。追殺多半一開始就被抓：查看中的衛兵走到你的位置，疑心滿時他就在 1 公尺內（σ0.12 抽 53 局失敗有 40 局追殺開始 2 秒內被抓）。第 16.1 節那三個方向沒動（派工沒列）。
  - 整夜驗證：`--moves 0` 和 `c1d4aa3` 逐字相同；`--moves 1` 主模式完美 99.0%、σ0.12 81.2%、σ0.25 73.6%。全套 342 條全過。

- 2026-11-11（規則）第 16 節，共用 worktree 未提交：
  - 16.2：開關開時拿掉「連續踩準三步讓追兵減速」（`HUNT_STEP_ESCAPE` 只報告版用）；`hunted` 提示拿掉那半句；查看提示與教學卡換成畫面角色定稿。貼身場景：只用走的 0%（≤ 40% 過）、先跑後走 100%（≥ 75% 過）。
  - 16.1：補「追兵正前方 6 公尺、影子背後 4.9 公尺」固定場景（站著等 10%、其他三種 100%）。整關被追殺後輸掉 完美 5／5、σ0.12 94／94、σ0.25 134／139，沒達標；(a) `CALL_LOOK_ONLY`（新常數，預設 false）、(b) `HUNT_CALL_R` 8、(c) `SEARCH_BREATH_R` 2 各試 500 局都沒效、都沒採用。原因：追殺開始時追兵中位 0.1 公尺，53 次有 40 次當下被抓（查看中的衛兵走到你身上時疑心才滿）。已回報。
  - 16.4：`MANUAL_STEP_R` 4（只 manual）：巡邏中踩歪固定 4 公尺（蹲著 × CROUCH_R ÷ MOVES_STEP_R）、快的時候不再整個 r(p)；P2 圈半徑同一個數字。順手修 P1：落步那一幀還沒位移，`mv` 也算在動（不然快的時候踩歪不會被當成移動聽到）。?lab=walk 重量：P2 亂按 3.85 步、σ0.12 3.20 vs 完美 0.00、完美 1.07 倍，三條過。
  - 全套 344 條全過；`--moves 0` 和 `c1d4aa3` 逐字相同。

- 2026-11-11（規則）第 17 節，共用 worktree 未提交（只在 `MOVES_MODE` 開時）：
  - 17.1：驗收「不理他」改成「繼續從他 3 公尺內走過去」被追殺 97%（≥ 60% 過）；「走開」只印 0%。`CHECK_SEE_TIME` 1.5／`CHECK_TURN` 0.5 維持。
  - 17.2：`CHECK_STOP_R` 2.5（查看與改目標時離目標 2.5 公尺就停）、`HUNT_START_DELAY` 0.8（追殺一開始先喊、站著不動，碰到 1 公尺照樣抓；`hunt_call` 多 `delay`）。兩個都維持預設值。
  - 程式玩家（兩份）：躲查看的威脅改看「他走去的點」和「他盯著的目標」兩者；往回退的路不到 0.5 公尺時取原地（修當掉）。
  - 整關 500 局：被追殺後輸掉 完美 10／14（71%）、σ0.12 58／70（83%）、σ0.25 72／102（71%），沒達標。範圍內：STOP 3 更糟（完美 100%、σ0.12 95%）、STOP 2 也不行（91%／90%），DELAY 1.0 和 0.8 一樣。16.1 的 a、b、c 各試都沒效（71%／84～86%）。追殺開始時追兵已在 4.3 公尺，撐中位 7.6 秒；被抓的 40 局 38 局已躲進影子、33 局是搜影子時被走到。只用來診斷的變體「躲在離搜索線最遠的角」：σ0.12 53%（達標）、完美 64%。
  - 整夜驗證：`--moves 0` 和 `c1d4aa3` 逐字相同；`--moves 1` 主模式完美 98.0%、σ0.12 88.4%、σ0.25 85.6%。7.8 那條完美改 ≥ 98%。全套 344 條全過。

- 2026-11-11（規則）第 17.3 節，共用 worktree 未提交：兩份程式玩家被追殺時改躲「離搜索線最遠的角」。被追殺的局因追殺而輸（500 局）：完美 9／14（64%，目標 ≤ 40% 未達）、σ0.12 37／70（53%，達標）、σ0.25 41／102（40%）。完美的 9 局全在窄巷：6 局追殺開始時追兵 2.3～2.7 公尺（常兩名）、程式玩家只用走的沒躲進影子 0.6～2.8 秒被追上；3 局躲進影子但走去角落途中被聽到呼吸。沒調常數。第一次被追殺的提示字句等畫面角色。整夜 `--moves 1` 主模式完美 98.2%、σ0.12 92.6%、σ0.25 91.8%；`--moves 0` 和 `c1d4aa3` 逐字相同；全套 344 條全過。

- 2026-11-11（規則）第 17.4 節，共用 worktree 未提交：兩份程式玩家被追時，追兵 4 公尺內且不在影子裡就跑，在影子裡追兵 3 公尺內就停下屏息。因追殺而輸（500 局）：完美 8／14（57%）、σ0.12 37／70（53%）、σ0.25 40／102（39%）。完美仍高於 40%，照指示到此為止，記成報告後關卡重排：8 局全在窄巷，其中 6 局追殺開始時追兵只在 1.6～2.7 公尺。`hunted` 提示改成兩句：第一次被追殺「被發現了！按住 Shift 跑開，躲進陰影。」、第一次躲進陰影且追兵開始搜時 `huntSearch`（`search_start` 那一刻、玩家在影子裡才出）。整夜 `--moves 1` 主模式完美 98.4%、σ0.12 92.6%、σ0.25 92.0%；`--moves 0` 和 `c1d4aa3` 逐字相同；全套 345 條全過。

- 2026-11-12（規則）第 18.7 節，共用 worktree 未提交：`MOVES_MODE` 開、`T.DRUMS` 不是 'old'、追殺中、不在影子裡、不是最響一擊時，腳步一律算出聲（`step_loud`、`beatT` null），躲進影子恢復照拍點；`?drums=old` 與報告版照舊。自動檢查 +1（逃的步踩得上 0、影子裡持續走 100% 對得上、舊鼓聲與報告版照舊）。整關和 17.4 幾乎一樣（完美 8／14、σ0.12 37／70、σ0.25 41／102，17.4 是 40／102；整夜 σ0.25 92.0% → 91.8%）：逃的時候追兵本來就知道你在哪，多出聲的步沒有新資訊，差別只在「被追的人在空地上踩歪會讓其他巡邏的衛兵聽到」。`--moves 0` 和 `c1d4aa3` 逐字相同；全套 346 條全過。

- 2026-11-12（規則）使用者回報「停下時不能提前按空白鍵直接銜接」：規則原本是移動中一按空白鍵就當幀屏息並停住，所以沒辦法「邊走邊先按好、一停就屏息」。開關開時改成：有移動輸入且還沒在屏息 → 先不屏息照常走（`breathWait`）；沒有移動輸入的那一幀立刻屏息；已在屏息中照舊（按方向鍵不動）；喘的時候照舊不能屏息、喘完空白鍵還按著就進屏息。報告版照舊。畫面（index.html）每幀送 `breath: k('Space') || mouseBreath`（按住狀態），沒有擋。A1 跑那條「屏息不能跑」改成先站著屏住再按 Shift。測試 +1；全套 347 條全過；`--moves 0` 和 `c1d4aa3` 逐字相同，`--moves 1` 和上一版逐字相同。

- 2026-11-12（規則）加速錯覺 13.3 第二步（三對二的強拍，規則那一半），共用 worktree 未提交：新常數 `RISSET_M_NEW` 6；`createLevel` 在新鼓聲時把這一局的 `RISSET_M` 換成 6（給 `opts.T.RISSET_M` 的以它為準）；`?moves=0`、`?drums=old` 照舊 7。踩得上的拍照舊由 `MASK_GAIN` 從規則的四層篩，拍數只少不多。
  - 只按住前進、不看時機（走停各 0.3～1.2 秒）起步踩準：7 拍 42.7%、6 拍 35.7%（−7.0 個百分點，要 < +5，過）。
  - 和第一步並排（整夜 500 局 `--moves 1` 主模式）：完美 98.4% → 95.0%、σ0.12 92.6% → 88.2%（通關時間中位 45.4 → 60.4 秒）、σ0.25 91.8% → 87.8%（45.5 → 68.3 秒）。被追殺的局因追殺而輸：完美 8／14 → 25／29（86%）、σ0.12 37／70 → 59／120（49%）、σ0.25 41／102 → 61／126（48%）。完美失敗仍全在窄巷（200 局 3 → 6 局，2 局是第三次注意到）；出聲步比例 10.7% → 12.2%（拍少了、踩不到的步多了）。
  - 7.5 那條完美改 ≥ 98%（seed 1、88 窄巷第三次注意到）。測試 +1；全套 348 條全過；`--moves 0` 和 `c1d4aa3` 逐字相同。
- 2026-11-14（規則）最響一擊第三步 `2026-11-12-free-hit-schedule.md` 第 6 節「現況」量測（現行版＝HIT_MODE 等同 'cycle'，規則檔預設：MOVES 開、新鼓聲、RISSET_M 6、鼓聲不停）。沒改遊戲程式；新增只讀腳本 `tools/telemetry/hit-baseline.mjs`（未提交）。
  - 指令：`node tools/telemetry/hit-baseline.mjs --n 500`（完美、σ0.12、σ0.25 各 500 局，seed 1..500，和整夜驗證同一套 t0 與幀率抖動）；第 7 條另跑 `node tools/telemetry/overnight-sim.mjs --n 500`。基準提交 ff0c958 加上工作區未提交的加速錯覺第二步（RISSET_M 6）。
  - 「一擊」的定義：循環相位 p 跳回 0（c.index 加一）的時刻 c.start；警戒中（panic）掩護窗改跟低音拍走，那時的交接不算一擊。數字依序為 完美／σ0.12／σ0.25。
  - **1 每擊同時落下幾條踩得上的拍**（音量 ≥ MASK_GAIN，±2 毫秒，含窗頭的拍）：4369／6556／7074 擊。巡邏時全部只有 **1 條**，追殺時（5 層）全部 **2 條**。那一刻四層（追殺五層）的第一拍其實都會落下，但鐘形音量下只有中間那層 ≥ 0.3。聲音層的 coverHit 不照鐘形曲線，各層第一拍一律用 0.55 一起敲，所以「所有鼓一起」是聲音層做出來的，不是規則的踩得上的拍。門檻若寫「不少於現行」，對應的現況是巡邏 1 條、追殺 2 條。
  - **2 兩擊間隔（秒，同一局、同一區、前後都是巡邏；最短／中位／最長）**：
    - 第 1 區：沒有樣本，各玩家平均只停 3.4～3.6 秒，不到一圈。
    - 第 2 區：完美 5.91／6.51／6.61（127 個）；σ0.12 4.38／6.12／8.07（960 個）；σ0.25 4.35／6.12／8.06（1269 個）。
    - 第 3 區：4.27／4.91／6.23（892 個）；4.23／5.06／6.22（2025 個）；4.22／5.10／6.24（2176 個）。
    - 第 4 區：4.83／5.72／5.82（1432 個）；4.37／5.71／5.82（1418 個）；4.37／5.71／5.95（1435 個）。
    - 追殺中：中位 3.06／3.00／3.00，最長 3.45／3.81／4.06。
    - 跨過警戒或換區：3.00～8.08，中位約 5.7～6.1。
    - 樣本數不到第 6 節寫的「各區 500 擊」：第 1 區沒有，完美玩家在第 2 區只有 127 個，因為程式玩家停留時間短。要補只能另做「站在該區不動」的取樣。
  - **3 掩護窗佔遊玩時間**：三種玩家每局平均都是 **10.9%～11.0%**，通關局加總 11.0%，全部是循環開頭那種窗（警戒窗幾乎沒出現）。約等於 0.6 秒 ÷ 一圈約 5.5 秒。
  - **4 「數秒的人」（近似）**：沒有新程式玩家，從真實局的一擊序列被動推算：用上兩擊的間隔猜下一擊，猜的時刻落在〔一擊 − BLIND_LEAD_GRACE, 一擊 + BLIND_LEN）就算中。前三擊都是同區巡邏時猜中 **47.7%／44.6%／43.0%**（1395／3157／3593 次），誤差絕對值中位 0.30～0.35 秒；不分情況 42%～44%。並沒有「預期很高」：一圈長度跟著衛兵距離一直變，同區連續兩圈也常差 0.3 秒以上。
  - **5 「聽預告的人」（近似）**：預告開始＝p 跨過 0.75（audio.js ILL_ROLL_FROM，追殺與警戒時不算）。
    - 甲（反應 0.2 秒後讀規則的下一窗預估 blindFrom，在那一刻衝）：中 **99.4%／99.7%／99.7%**。
    - 乙（預告開始那一刻讀預估，晚 0.2 秒衝）：中 98.2%／98.8%／98.9%。
    - 預告長度中位 1.33～1.36 秒，最短 0.81、最長 2.31；預估誤差絕對值的 90% 分位 0.05～0.07 秒。
    - 甲、乙都讀規則的預估值，等於假設人能從越打越密精確聽出那一擊的時刻；量不到真人聽不聽得出。
  - **6 跳動檢查**：非交接的 131.5 萬／195.4 萬／211.1 萬幀，p 往回跳 **0** 次，r(p) 跳超過 0.5 公尺 **0** 次（逐幀最大 0.21～0.22 公尺）；一幀跨兩圈 0 次；交接那一幀 r 跳 10.00 公尺，正好是 R_GAIN。
  - **7 八列**（`overnight-sim --n 500`，規則檔預設＝MOVES 開）：
    - 不停：只按前進 0%；完美 95.0%（43.9 秒）；σ0.12 88.2%（60.4 秒）；σ0.25 87.8%（68.3 秒）。
    - 留空檔：只按前進 0%；完美 1.4%；σ0.12 2.4%；σ0.25 1.4%（留空檔配新動作本來就幾乎過不了，只印）。
    - 和加速錯覺第二步回報的數字相同。
  - **8 化解與追殺**（化解＝被注意到的局裡沒被追殺；被注意到＝check_start 或 alerted 事件）：
    - 被注意到的局 69／332／355，化解 **58.0%／63.9%／64.5%**。
    - 追殺 34／140／160 次，分布在 29／120／126 局，甩掉 9／81／99 次。
    - 被追殺的局因追殺而輸 **25／29、58／120、61／126**。
    - 這裡的「化解」定義和 17.4 節那組（97%／76%／69%）不同，兩組數字不能直接比。
  - **9 對齊**：audio.test.js 14 條全過，其中「新鼓聲：規則認定踩得上的拍，在新聲音裡都 ≥ 最大聲那條的 0.4 倍（巡邏 4 層、追殺 5 層，掃整圈）」通過，現況 100%。「每個 hit 事件 ±5 毫秒內有那一擊」目前**沒有自動檢查**：聲音的 coverHit 直接排在規則 blindWindows 的窗頭，照程式寫法一定對齊，但只有錄音工具量得到實際時刻，要錄音角色補。
- 2026-11-14（規則）第二步難度診斷（`2026-11-12-free-hit-schedule.md` 第 12.2 節，110cee2）：只印，不改預設、不改遊戲。新增只讀腳本 `tools/telemetry/loud-steps.mjs`（未提交）。
  - 指令：`node tools/telemetry/loud-steps.mjs --n 500`（σ0.12，seed 1..500，鼓聲不停、規則檔預設 MOVES 開、新鼓聲，只換 `RISSET_M` 7／6）。通關率與時間和整夜驗證一致（92.6%／45.4 秒、88.2%／60.4 秒），代表抽到的是同一批局。
  - 分類方法（從外面照 glide 腳步邏輯判斷）：
    - 追殺中強制出聲：第 18.7 節，被追殺、不在影子、不在掩護窗。
    - 起步沒踩準：上一幀沒在動（近似規則內部的 walking）。
    - 等太久沒有拍：其餘出聲步，也就是連續走著、STEP_GAP × STEP_GAP_MAX 內沒有可聽拍。

    | 每圈拍數 | 踩準 | 起步沒踩準 | 等太久沒有拍 | 追殺中強制 | 出聲合計（佔走路步） | 跑步出聲 | 通關率／時間中位 | 被追殺（次；局） |
    |---|---|---|---|---|---|---|---|---|
    | 7 | 31432 | 2242 | 1643 | 67 | 3952（11.2%） | 72 | 92.6%／45.4 秒 | 80；70 局 |
    | 6 | 32031 | 2462 | 2017 | 143 | 4622（12.6%） | 119 | 88.2%／60.4 秒 | 140；120 局 |

  - 增加的 670 步裡，等太久沒有拍 +374（56%），起步沒踩準 +220（33%），追殺中強制 +76（11%；這一類是被追殺變多的結果，不是原因）。
  - 換成佔走路步的比例：等太久 4.6% → 5.5%（+18%），起步沒踩準 6.3% → 6.7%（+5%）。
  - 結論：設計席的推測大致成立，但不是「幾乎全是」。增加的出聲步過半來自等太久，起步沒踩準也多了約三分之一：可聽拍變稀，起步 ±STEP_WIN 內有拍的機率也跟著降。只放寬 STEP_GAP_MAX，預估只能補回一半多一點。
- 2026-11-15（規則）三件一起交（共用 worktree 未提交；`risset.js`、`risset.test.js`）：
  - **空白鍵覆蓋移動、蹲改 Alt**（使用者 11/15 直接要求）：拿掉 11/12 的 `breathWait`。`MOVES_MODE` 開時，按住空白鍵那一幀起（`stopHold`）立刻停下，蓋過走、跑、蹲的移動與衝刺：方向鍵不動、跑中斷、`runHeld` 歸零。能屏息就同一幀進屏息。
    - 跑完在喘（`noBreath`）或喘不過氣鎖住（`breathLock`）時：照樣停下但不屏息，喘完仍按著就接上屏息。喘的規則沒改。
    - 可能讓人困惑的地方：喘的那 `RUN_PANT_DUR` 秒裡按著空白鍵，人停住卻沒有屏息，呼吸聲照樣傳 `RUN_PANT_MUL` 倍遠。畫面要讓「停了但還在喘」看得出來（例如喘的提示或呼吸聲不變）。目前沒有另外的提示，建議畫面角色或設計席看要不要補一句。
    - 蹲的姿勢保留，只停移動，所以蹲著屏息時矮掩體照樣擋視線。報告版照舊。
    - 提示 `crouch` 與註解裡的 C 都改成 Alt。`risset.js` 裡的試驗場說明本來就沒寫 C。按鍵對應（KeyC→Alt）由畫面角色改 `index.html`。
  - **第二步退回**（設計第 13 節，2440c54）：刪掉 `RISSET_M_NEW` 和 `createLevel` 裡那行，新鼓聲每圈一律 `RISSET_M` 7。`STEP_GAP_MAX` 沒動，完美門檻 98% 照留。聲音層從 `state.T.RISSET_M` 讀，所以會自動跟著回 7，兩條強拍由聲音角色拿掉。
  - **弓弦引開入口 `g.noise({t, x, z, kind: 'bow'})`**（只給 `?lab=check` 用，預設版沒有呼叫）：
    - 用 `stepMasked(t)` 判斷有沒有被蓋住；被蓋住就什麼都不發生。
    - 沒被蓋住時，`NOISE_R` 8 公尺內最近的衛兵朝 (x, z) 來查看：巡邏中的進查看（`check_start` cause `'noise'`，訊息「弦聲傳了出去——衛兵走過來查看。」）；已在查看的改朝這裡走（`check_retarget` why `'noise'`）。
    - 事件 `sfx 'noise' {kind, x, z, masked, by}`，回傳 `{t, kind, masked, by}`。
    - `NOISE_R` 是【假設】：聲音角色建議腳步距離的兩倍（5 公尺），但查看試驗場的衛兵在 6 公尺外，所以取 8。
    - 還沒處理：掩護窗裡、離那一擊超過 `STEP_WIN` 的時刻，`stepMasked` 會判成沒被蓋住。聲音角色寫的是「踩得上的拍上（或掩護窗裡）」，總控寫的是只用 `stepMasked`，這次照總控做。要不要把掩護窗也算進來，等設計席決定。
    - 自動檢查：查看試驗場取 200 個時刻，其中衛兵還在巡邏的 88 個列入計算：拍上 37 次，0 次有人來查看；拍外 51 次，51 次都有人朝玩家當時的位置來。另外驗了「已在查看就改朝這裡」與「`NOISE_R` 外沒人來」。另外 112 個時刻衛兵已不在巡邏，沒有計入，原因還沒查。
  - 驗證：全套 183 條全過（`node --test` 跑 `risset.test.js`、`audio.test.js`、`tools/telemetry/overnight.test.js`、`telemetry.test.js`）。
    - 空白鍵這步改完時：`--moves 0` 和 `c1d4aa3` 逐字相同；`--moves 1` 和改前（HEAD）逐字相同，因為程式玩家從不邊走邊按空白鍵。
    - 三件都做完後，整夜 `node tools/telemetry/overnight-sim.mjs --moves 1`（各 500 局）：完美 98.4%／44.0 秒、σ0.12 92.6%／45.4 秒、σ0.25 91.8%／45.5 秒。改前（6 拍）是 95.0%／43.9、88.2%／60.4、87.8%／68.3，已回到第二步之前（18.7 的數字）。`--moves 0` 照舊和 `c1d4aa3` 逐字相同。
- 2026-11-15（規則）`g.noise` 照設計席裁決（`2026-11-14-style-and-input-ideas.md` 第 9 節）修改（未提交）：彈弦落在掩護窗裡也算蓋住，整段 `BLIND_LEN` 0.6 秒都算，和跑、衝刺、暗殺一致。
  - 蓋住的條件：`stepMasked(t)`；或 `blindWindows` 有一段包住 t（一般與警戒兩種都算）；或 t 在一般掩護窗開頭前 `BLIND_LEAD_GRACE` 0.15 秒內。最後這段寬限是照衝刺、暗殺的 `blindLike` 自己加的，裁決沒寫到，要拿掉跟我說一聲。
  - 回傳與事件多一個 `cover`：`'beat'`、`'blind'` 或 null。
  - 自動檢查：
    - 掩護窗內、離那一擊超過 `STEP_WIN`、且不在拍上的彈弦：40 次，0 次有人來查看。
    - 一般取樣 200 次：蓋住 94 次，0 次有人來；沒蓋住 106 次，106 次都有人來。
  - 測試改成讓玩家先躲進影子、彈弦位置另外給。原因：上一版有 112 個時刻衛兵已經先發現站在空地的玩家、跑去查看，沒列入計算；現在 200 個時刻全部列入。
  - 全套 185 條全過。`g.noise` 沒有遊戲路徑會呼叫，整夜數字不受影響，沒有重跑。

- 2026-11-15 `DRIVE` 規則那一半（期末版企劃第 3 節）：
  - 新增純函式 `driveFor`、`game.drive`／`game.driveInfo`、`T.DRIVE_*` 常數、試驗場 `?lab=drive` 的規則入口。介面與區段對應表見第 2 節。
  - 不影響判定的證明：
    - 整夜 500 局 `--moves 1` 和改前 HEAD 逐字相同：完美 98.4%／44.0 秒、σ0.12 92.6%／45.4 秒、σ0.25 91.8%／45.5 秒。
    - `--moves 0` 和 c1d4aa3 逐字相同。
    - 另有 Node 測試：同一局 `DRIVE_MODE` 開與關，事件逐條相同。
  - 新增 6 條測試：段內直線升、只增不減、換段不跳、追殺 2 秒到頂、甩掉 4 秒滑回、重來回段起、範圍不出界、試驗場入口；整局 σ0.25 × 12 局逐幀檢查。全套 191 條全過。
  - 自己決定、要確認的三點：
    - 甩掉後滑回的是「沒被追殺時這一刻該有的值」，比追殺前的值略高，因為段內時間在追殺中照走。這樣才符合只增不減。
    - 神殿廣場對應段 3（企劃的段 2 木馬下目前沒有獨立的區）。
    - `driveFor` 多收一個選填的 `o`（進段值、追殺秒數、甩掉秒數），因為滑動要知道時間；前四個參數照企劃。
  - 畫面角色要做：`?drive=0` 轉成 `T.DRIVE_MODE = false`；`LAB` 清單加 `drive`；試驗場面板與按鍵。

- 2026-11-17 關卡抽成純資料（總控派工）：
  - 新檔 `prototypes/troy-prologue/level-troy.js`。
  - `risset.js` 的 `buildLevel()` 改讀這份資料，新匯出 `resolveLevel`；`index.html`、`audio-test.html` 在 `risset.js` 前多載一行 `level-troy.js`。
  - 驗收：
    - 新測試：`buildLevel()` 和改動前的輸出 deep-equal（舊輸出存成測試裡的固定值 `LEVEL_BEFORE_1117`）。
    - 整夜 500 局 `--moves 1` 和 HEAD 逐字相同；`--moves 0` 和 c1d4aa3 逐字相同。
    - 無頭 Chrome（`--mute-audio`）開遊戲頁、`?lab=drive`、`audio-test.html`，沒有主控台錯誤。
  - 唯一差別：兩個出口矩形原本帶 `name: undefined`，資料檔裡沒有這個鍵（JSON 本來就存不了 undefined，也沒有程式讀它）。
  - 沒載 `level-troy.js` 的頁面（`prototypes/index.html`、`playtest-today.html`）只用常數與純函式，照常能載；一呼叫 `createLevel` 就丟出「level-troy.js 要在 risset.js 之前載入」。
  - `dist/` 和 claude.ai 上發布的版本沒改，下次打包或發布要把 `level-troy.js` 一起帶上。

- 2026-11-17 區數由資料決定（總控派工）：
  - `level-troy.js` 每一區加 `tier`、`teach`、`driveSeg`。
  - `risset.js` 的區號判斷全部改看資料（欄位見第 1 節）：`ZONE_NAMES`、城門、腹中、教學、難度、DRIVE、`startZone` 上限。
  - 驗收：
    - 拿掉三個新欄位後，`buildLevel()` 和改動前一樣。
    - 新測試：資料多插一區「慶宴的街」（6 區），三種模式都走得完，城門在最後一區，DRIVE 段照 `driveSeg`；不是城門區推門閂沒作用。
    - 整夜 500 局 `--moves 1` 和 HEAD（69609e5）逐字相同；`--moves 0` 和 c1d4aa3 逐字相同；全套 371 項全過。
  - 畫面、聲音寫死區號的地方，列給總控（沒改）：
    - `index.html`：386、1086、1104、1384、1761～1762、1771、2513～2514、3646、3667、3671、3722。
    - `audio.js`：213、705～716、724、1692～1695、2852～2855、2899～2900。

- 2026-11-17 晚 期末版七段地圖可玩原型（總控派工；使用者在總控的選擇題選「今晚就做」）：
  - 新檔 `prototypes/troy-prologue/level-troy-final.js`：掛 `window.TroyLevelFinal`，90 × 30，開場加七區。
    - 七區：腹中、木馬下、神殿廣場、慶宴的街、窄巷、沒有火的後街、城門。
    - 每區之間一道隔牆，牆上 3.5 公尺寬的關口就是出口（`place: true`）。
    - 出口矩形從隔牆往下一區伸 3.5 公尺，共 4.5 公尺深。畫面回報「後街要試好幾次才換區」，原因是舊的出口只有 1.5 公尺深，衝刺一步 3 公尺會跨過去；實測 20 次裡 2 次跨過，加深後 0 次。預設地圖的出口也是 1.5 公尺深，同樣的問題還在，沒改。
    - 因為出口伸進下一區，每區另寫 `area`（東西範圍），編輯器檢查照它分區。
    - 每區欄位：`name`、`tier`、`teach`（木馬下 blind、窄巷 takedown）、`driveSeg` 1～7、`music`；後街 `dark: true`；另有 `botRoute`（程式玩家的路線點，規則不讀）。
    - 預設地圖 `level-troy.js` 沒動。
  - `tools/telemetry/troy-bots.js` 的 `makeBot` 加 `opts.wp`、`gateZone`、`takedown`，沒給就是原本的值；新增 `forBotLevel(level)`，從地圖組出這三項。路線走完還沒換區時站著等，原本這裡會拋錯。
  - 新量測腳本 `tools/telemetry/final-map-sim.mjs`：各區通過率、停留秒數、死因與死在哪。
  - `risset.js` 的 `idleNudge`：暗殺目標從寫死的 `g3a` 改成「這一區的站崗衛兵」。預設地圖結果相同。
  - 量測（各 200 局，一條命，出口加深後）：完美 99.5%／101.8 秒、σ0.12 98.5%／97.9 秒、σ0.25 97.0%／102.5 秒。卡最多的是木馬下：σ0.25 過 98.0%，死在關口前 (15～16, 7～16)。
  - 驗收：嚴格檢查 377 項全過；整夜 500 局 `--moves 1` 和 HEAD（de9f968，含舊的 troy-bots）逐字相同，`--moves 0` 和 c1d4aa3 逐字相同。
  - 新測試兩條：七段地圖欄位齊全、程式玩家從頭走到城門；各區衝刺穿過關口都會換區。
  - 慶宴的街只花 6.4 秒、通過率幾乎 100%，對程式玩家太簡單。等真人試玩後再加壓。
  - 編輯器檢查（core.js `checkZones`）：
    - 窄巷與城門的「8 公尺以上空地」是警告（3、6 公尺）：區太窄、衛兵在中間，90 公尺的總長放不下。
    - 城門矮掩體 1 個（不是新區，只算警告）。
    - 廣場、後街、城門有兩名巡邏，要人工確認不在同一個關口。
  - 地圖是用產生器寫出來的（在本工作階段的 scratchpad，會消失）；之後直接改資料檔或用編輯器改。


- 2026-11-23 12/24 短展示關卡（總控派工，基於 f35d4bc）：
  - 新檔 `prototypes/troy-prologue/level-troy-demo.js`：掛 `window.TroyLevelDemo`，38 × 30，`demo: true`，經 `resolveLevel` 使用。
  - 區段：0 開場 → 1 木馬下（`teach: blind`，段 2）→ 2 神殿廣場（段 5）→ 3 城門（段 7）。不走腹中；`music` 依序 belly、temple、gate。
  - DRIVE：公式沒改，只靠 `driveSeg`。換區 4 秒滑上；程式玩家走到城門時約 0.92。城門待滿 105 秒或被追殺才到 1.00。
  - 量測（各 200 局、一條命）：

    | 玩家 | 通關率 | 時間中位 | 被追過的局 |
    |---|---|---|---|
    | 完美 | 100.0% | 38.3 秒 | 17 |
    | σ0.12 | 99.0% | 38.2 秒（p10 35.2、p90 81.7） | 16 |
    | σ0.25 | 99.0% | 41.0 秒 | 18 |

  - 換算（**沒有真人數據，全是假設**）：倍率取企劃第 2 節對七段地圖的目標除以程式玩家 σ0.12 的 97.9 秒。熟手 5:00 → 3.06 倍；首次含重來 8:00（9:00 扣序與終）→ 4.90 倍。短版 38.2 秒換算約 1:57～3:07，上緣超過 3:00 約 7 秒。要用真人試玩校正。
  - 程式玩家被追殺只有約 8% 的局，「被追的緊張」要真人試玩確認。
  - 驗收：全套與嚴格檢查 379 項全過；整夜 500 局 `--moves 1` 和 HEAD 逐字相同，`--moves 0` 和 c1d4aa3 逐字相同，`?map=final` 的地圖 500 局和 HEAD 逐字相同。`risset.js`、`troy-bots.js`、`level-troy.js`、`level-troy-final.js` 都沒改。
  - `tools/telemetry/final-map-sim.mjs` 多印「衛兵查看、被追殺次數」。
  - 還沒接：`index.html` 沒有載入入口，所以**還沒在瀏覽器實際跑過**。畫面要加 `?map=demo`（載 `level-troy-demo.js`，`resolveLevel(TroyLevelDemo)` 傳給 `createLevel`），打包也要帶上這個檔。聲音讀既有的 `music` 與 `game.drive`，不用加欄位。

## 2026-11-24 開場校準邏輯

- 派工：總控（依 `docs/design/2026-11-23-competitor-design-review.md` 3.1「裝置延遲沒校準」）。判定原本只扣 `outputLatency`，判定窗 ±80 毫秒（`STEP_WIN`），換喇叭或藍牙耳機可能整局踩不準。
- 新檔 `prototypes/troy-prologue/calibration.js`：瀏覽器掛 `window.RissetCalib`，Node 可 `require`。
  - `estimate(tapTimesSec, beatTimesSec)` → `{ offsetMs, spreadMs, ok, used, medianMs, total }`（前四個是約定欄位，後兩個是附加的）。
    - 每下對最近的拍點取差（毫秒，晚為正）；|差| > 200 剔除；有效 ≥ 5 下才 `ok`。
    - `offsetMs`＝有效差的中位數，夾在 ±150；**`ok` 為 false 時 `offsetMs` 一律 0**（畫面沒檢查 ok 直接寫進去也不會亂偏），沒夾的值放 `medianMs`。
    - `spreadMs`＝和中位數的中位絕對偏差（一半的敲擊離中位數不超過這麼多），沒有有效敲擊時是 null。
    - 數字四捨五入到 0.1 毫秒；拍點不必排序；非有限數字略過、不算進 `total`。
  - `apply(tSec, offsetMs)`：回傳 tSec − offsetMs ÷ 1000（夾 ±150），給畫面自己判定的地方用。
  - 常數 `OUTLIER_MS` 200、`MAX_MS` 150、`MIN_TAPS` 5。
- `risset.js`：
  - 狀態加 `inputOffsetMs: 0`（只在這一局；規則沒有存檔，新局一律 0）。
  - 新函式 `inputOffsetSec(game)`（有匯出）：毫秒換秒、夾 ±0.15，非數字當 0。
  - 判定時間：`actT = min(actAt − 偏差, t)`、`calmT = min(calmAt − 偏差, t)`。衝刺、暗殺、門閂、安撫、P2 圈內起步都吃 `actT`，所以一起校正。偏差為 0 時 `x − 0 === x`，逐位元不變。
  - 沒有 `actAt` 時用幀時間，不扣（幀時間不是玩家按鍵的時刻）。
- 新測試 `prototypes/troy-prologue/calibration.test.js`，10 條：
  - estimate 四組：正常（晚 40 → 40；早 60 → −60；拍點打亂結果一樣）、有離群值（+230／−210 剔除，剛好 200 還算）、敲擊太少（4 下、5 下含 1 下離群、空陣列、沒拍點）、超出上限（180 → 150、−190 → −150）。
  - `apply`／`inputOffsetSec` 夾限與非數字。
  - 新局 `inputOffsetMs` 是 0。
  - 安撫：晚 0.30 本來偏，+120 判成晚 0.18 算對；早 0.25 本來偏，−120 算對；偏差設錯（+150）也會害到。
  - 只有 actAt 也扣，幀時間不扣。
  - 暗殺：幀 10.7、按鍵 10.65 本來失手，+100 判成 10.55（盲區內）成功；+900 等同 +150；−100 仍失手。
  - 偏差 0、三張地圖（預設、`?map=final`、`?map=demo`）各 20 局 σ0.12，帶 `actAt＝幀時間` 和不帶逐局相同（事件序列、終點座標）。
- 500 局逐字比對（改動前先跑基準，改動後再跑，用 `cmp` 比）：
  - `overnight-sim.mjs --n 500 --moves 1`、`--moves 0`：表格逐字相同；只有進度列的執行秒數（例如「（16 秒）」）不同，那是機器跑多久，不是結果。
  - `final-map-sim.mjs --n 500 --map level-troy-final.js`、`--map level-troy-demo.js`：輸出整份逐字相同。
  - 注意：程式玩家本來就不送 `actAt`，這組比對只證明「沒有退步」，偏差真正的作用靠上面的單元測試。
- 全套 `node --test prototypes/*/*.test.js`：381 條全過（約 70 秒）。
- 沒做完、留給別人的：
  - 畫面已經接上（`index.html` 載 `calibration.js`、開局前的校準畫面、寫 `state.inputOffsetMs`；敲擊時間和 `pend.actAt` 同公式）。這是畫面角色的工作，我只讀過，沒改。
  - `?lab=horse` 的敲暗號是畫面自己判定（`index.html` 的 `knockTap`），**沒扣偏差**。要一致的話，畫面把 `t` 換成 `RissetCalib.apply(t, game.inputOffsetMs)` 或 `t − Rules.inputOffsetSec(game)`。
  - 走路的腳步判定（`stepMasked(t)`，用幀時間）沒有校正：方向鍵沒有按鍵時間戳，只有 P2 圈內起步吃 `actAt`。要校正就得讓畫面也送移動鍵的按下時間，先不動。
  - 打包（`dist/`）要帶上 `calibration.js`，交給量測與驗收。
  - 偏差上限 ±150、離群 200、至少 5 下都是假設，要真人換藍牙耳機實測校正。

- 2026-11-28 失敗與結尾的做法 ①② 規則部分（期末企劃第 4 節；總控週末派工，基於 72997ae）：
  - **介面約定（給畫面角色）**：

    | 欄位 | 值域 | 什麼時候更新 | 畫面怎麼用 |
    |---|---|---|---|
    | `g.hintLevel` | 0～1（和 `visualAid` 同一套：1 完整、0.5 變淡、0 沒有） | 每幀、被抓那一刻、換區時 | 不用改：規則同時把它寫進 `g.visualAid`，照舊讀 `visualAid` 就生效 |
    | `g.failStreak` | `{zone, n}`：在第幾區連續被抓幾次 | 被抓那一刻 `n` 加 1（換了區就從 1 起算）；走到下一區歸零；重來不歸零 | 想顯示「提示回來了」可以看 `n >= T.HINT_RECALL_FAILS` |
    | `g.failCause` | 代號字串，見下表；沒失敗時 null | `phase` 變成 `'fail'` 的那一幀；`g.retry()` 清成 null | 一般不用直接讀 |
    | `g.failLine` | 一句話（下表右欄）；沒失敗時 null | 同上 | **失敗畫面只顯示這一句**，取代整串的 `failReason` |

    - 舊欄位照舊：`g.failReason`（整串訊息）、`g.failCode`（`caught_*`／`belly_*`，整夜驗證照它分死因）都沒改。
    - 純函式：`RissetRules.hintLevelFor(原本等級, 連續次數, visualAidMode)`、`failLinesFor(K)`、`failLineFor(代號, K)`；常數 `T.HINT_RECALL_FAILS = 2`。
    - 畫面層把 `visualAidMode` 設成 `'on'`、`'off'` 或數字時，被抓幾次都不叫回提示（照畫面的強制值）。
  - **「最早的原因」怎麼算**：從第一次被衛兵注意到（查看、起疑、高度警覺、追殺）開始記一串事件；所有衛兵都回到巡邏、也沒有警戒時清空，換區、重來也清空。被抓時取這串的第一個。喊聲叫來的、試驗場按鈕、追殺中的查看不算玩家的原因。「大聲」再細分成憋氣到極限（gasp）和門閂響（latch）。
  - **原因與句子對照表**（說書人第三人稱、不用破折號、一句不加句號，照 `docs/game-text.md` 第 0 節）：

    | 代號 | 什麼時候 | 句子 |
    |---|---|---|
    | seen | 被衛兵看見 | 奧德修斯走進了衛兵的視線 |
    | radius | 在衛兵察覺範圍裡移動（疑心累積滿） | 奧德修斯在火光照得到的地方移動，被衛兵察覺了 |
    | step | 腳步沒踩拍被聽見 | 奧德修斯的腳步沒落在鼓點上，被衛兵聽見了 |
    | move_high | 節奏最快時腳步沒踩拍（舊版：最快時動了） | 鼓聲最急的時候，奧德修斯的腳步沒落在鼓點上（舊版：鼓聲最急的時候，奧德修斯動了） |
    | breath | 衛兵靠近時沒屏息 | 衛兵靠近時，奧德修斯沒有屏住呼吸 |
    | gasp | 屏息撐到上限喘出聲 | 奧德修斯憋氣撐到極限，喘出了聲 |
    | latch | 節奏快時推門閂發出聲響 | 鼓聲還急的時候，奧德修斯推響了門閂 |
    | loud | 其他大聲（保底） | 一聲響動蓋過了鼓聲，被衛兵聽見了 |
    | run | 掩護窗外跑步 | 奧德修斯在鼓聲蓋不住的時候奔跑 |
    | takedown | 暗殺沒抓準最響的一擊 | 奧德修斯沒等最響的一擊就出手，衛兵察覺了 |
    | fake | 舊版：假驟降時亂動 | 鼓聲只是換手，奧德修斯卻以為可以走了 |
    | calm_fast／calm_off／calm_slow | 舊版：安撫失敗 | 安撫衛兵時，奧德修斯按得太急／安撫衛兵時，奧德修斯沒對準那聲慢慢的低音／奧德修斯安撫得太慢，衛兵喊了人 |
    | noise | 試驗場：弓弦沒被蓋住 | 弓弦聲沒被鼓聲蓋住 |

  - 實測：σ0.25 程式玩家 60 局裡被抓 8 局，有 1 局追上時是 `caught_breath`，但最早的原因是 `move_high`，句子講的是腳步。
  - 新測試 4 條：純函式、同區連續被抓叫回提示（含換區回到原本、畫面強制關時不叫回）、句子格式與對照表齊全、程式玩家的最早原因。

- 2026-11-28 失敗畫面第二行「下次怎麼做」做法乙 規則部分（期末企劃第 4 節「失敗畫面『下次怎麼做』怎麼呈現」，使用者 11/28 選乙；總控派工，基於 1200fcd）：
  - **先重現錯配**：新測試在改前的程式裡重現出設計席說的問題。在衛兵聽不到的角落憋氣到喘，暗示階梯發「屏息」第 2 階；接著站到衛兵面前被抓，最早的原因是「被看見」。舊畫面第二行取 8 秒內最近的暗示，所以會在原因寫「走進視線」、做法卻教屏息。改前這條測試卡在新欄位，錯配斷言本身成立；改後全過。
  - **介面約定（給畫面角色）**：

    | 欄位 | 值域 | 什麼時候更新 | 畫面怎麼用 |
    |---|---|---|---|
    | `g.failHowLine` | 一句字串；第 1 階是 null | `phase` 變成 `'fail'` 的那一幀；`g.retry()` 清成 null | **失敗畫面第二行改顯示這一句**（null 就藏起來），取代 `HW.lastLadder` 那段（8 秒內最近的暗示）。字比原因小一級、放原因下方（企劃書） |
    | `g.failHowLevel` | 0 沒失敗、1 只有原因、2 一句做法、3 加上按鍵 | 同上 | 一般不用讀；想換樣式可以看 |
    | `g.causeFails` | `{zone, n: {原因代號: 在這一區被抓幾次}}` | 被抓那一刻該原因加 1 | 一般不用讀 |

    - 第 3 階的句子按鍵放最前面（「空白鍵 衛兵靠近時按住屏息，他走遠再放開」），鍵名和暗示階梯同一套寫法，`keyText` 照樣會框起來。
    - 純函式：`failHowFor(K)`（整張表，每個原因 `{text, keys}`）、`failHowLineFor(原因, 階, K)`、`failHowLevelFor(次數, K)`；`FAIL_HOW_LADDER`（原因 → 暗示階梯哪一格）。常數 `T.FAIL_HOW_FAILS = 2`，和 `T.HINT_RECALL_FAILS` 同值（有測試鎖住兩者相等）。
  - **次數怎麼算、怎麼歸零**（我定的，請總控確認）：
    - 算的是「同一種失誤」：同一個 `failCause` 在這一區被抓第幾次，中間夾別種原因不打斷（被看見、沒屏息、被看見 → 第 3 次算被看見的第 2 次）。
    - 換區歸零、重來不歸零：比照 `failStreak`。
    - 成功一次歸零：照企劃書「同一種失誤成功一次就收掉（照現有暗示階梯）」，暗示階梯那一格 `hintOk` 時，對應的原因次數歸零。對應：seen、radius → 感知範圍；step → 腳步合拍；move_high → 最響的一擊；breath、gasp → 屏息；latch、takedown、fake 各對各的；calm_* → 安撫（MOVES 開時是查看）。loud、run、noise 沒有對應格，只在換區時歸零。
    - 注意：腳步合拍那一格「在衛兵附近踩準一步」就算成功，踩準很常見，所以 step 這個原因的第二行比較少走到第 2 階。這是照現有階梯的定義；12/3 試玩若覺得太難出現，可以改成腳步不因成功歸零。
  - **做法對照表**（提示語氣、不用破折號、一句不加句號；第 3 階按鍵放最前面，照 `docs/game-text.md` 第 0 節操作提示；COVER 關的舊版把「最響的那一擊」換成「鼓聲斷掉的那一下」）：

    | 代號 | 第 2 次（一句做法） | 第 3 次起（加按鍵） |
    |---|---|---|
    | seen | 別停在衛兵面前，從陰影或他背後繞過去 | W A S D 繞到衛兵背後或走進陰影，別停在他面前 |
    | radius | 火光照得到的地方要踩著鼓點走，被照到就停下 | W A S D 在火光圈裡踩著鼓點走，被照到就停下 |
    | step | 先站定，等鼓點落下再起步 | W A S D 在鼓點落下時起步，之後按住不放 |
    | move_high | 鼓聲最急的時候先停下，等最響的那一擊再走 | W A S D 鼓聲最急時放開，最響的那一擊落下再按 |
    | breath | 衛兵靠近時屏住呼吸，站著別動 | 空白鍵 衛兵靠近時按住屏息，他走遠再放開 |
    | gasp | 憋氣有上限，鼓聲慢下來就換氣 | 空白鍵 鼓聲慢下來就放開換氣，一次最多撐約 6 秒 |
    | latch | 鼓聲慢的時候才推門閂，快起來就放手 | E 鼓聲慢時按住推門閂，一快就放開 |
    | loud | 大的聲響要等最響的那一擊才蓋得住 | Shift、E 這類大動作，等最響的那一擊落下再按 |
    | run | 平常用走的，最響的那一擊或被追的時候才跑 | Shift 只在最響的那一擊落下時點一下，平常放開 |
    | takedown | 等最響的那一擊落下，再從背後出手 | E 在最響的那一擊落下時按，人要在他背後 1.5 公尺內 |
    | fake | 沒聽到那聲預告的輕響，就不要動 | W A S D 先放開，聽到預告的輕響、鼓聲真的斷掉再按 |
    | calm_fast | 跟著最低的那聲慢慢按，不要連按 | Q 最低的那聲每響一下按一次，不要連按 |
    | calm_off | 等最低的那聲響起再按 | Q 最低的那聲響起的那一下才按 |
    | calm_slow | 最低的那聲一響就按，別等 | Q 每響一聲按一下，N 秒內對準 M 次（數字照常數） |
    | noise | 等最響的那一擊再拉弓弦 | V 在最響的那一擊落下時才彈弓弦 |

  - 新測試 2 條：重現錯配後第 1／2／3 次的第二行；對照表齊全與寫法、常數相等、換區歸零與重來不歸零、屏息成功一次只清掉 breath 與 gasp。
  - 字體：註解原本寫「口吻」，「吻」不在字體子集裡，離線測試會擋（規則檔的字也算），改成「語氣」。

- 2026-12-01 背刺做法甲（看得見的背後區）、乙（定格演出）規則部分（`docs/design/2026-12-01-backstab.md` 第 3、5 節；總控派工，使用者 12/1「實做能做的」）：
  - **判定數字沒改**：背後扇形＝`TAKEDOWN_R` 1.5 公尺內、`TAKEDOWN_ANG` 內。`TAKEDOWN_ANG = π/2`（從衛兵正後方量起左右各 90 度，就是原本「玩家在他背後半邊」的 behind）。設計席提的 1.8 公尺、±50° 沒採用。
  - `inBackArc(q, px, pz, K)`：角度是 π/2 時照舊用「面向向量點積 < 0」，和原本逐位元相同（測試 2000 個隨機點比對）；改小角度才用餘弦。放倒判定改呼叫它。
  - **介面約定（給畫面、聲音角色）**：

    | 名稱 | 在哪 | 值域 | 用途 |
    |---|---|---|---|
    | `facing` | `hintSignals(g).guards[i]` | 弧度（＝衛兵 yaw；正前方 `forward(yaw)`） | 扇形朝向：正後方是 facing 轉 180 度 |
    | `inZone` | 同上 | true／false | 玩家站在扇形裡（不管時機），扇形亮起來用 |
    | `d2` | 同上 | 公尺 | 水平距離（試驗場顯示） |
    | `backAng` | 同上 | 0～π 弧度 | 玩家和衛兵正後方的夾角（試驗場顯示；扇形半角是 `T.TAKEDOWN_ANG`） |
    | `ready` | 同上（原本就有） | true／false | 扇形內而且可以出手（不在木馬腹中、沒被追殺）；按下去成不成還要看盲區 |
    | 事件 `{type: 'freeze', a: guardId, guardId, dur}` | `g.drain()` | dur 秒 | 放倒成功那一幀發，畫面照 dur 演定格、聲音悶一下 |
    | `g.freeze` | 每局狀態 | `{guardId, dur, at}` 或 null | 最近一次定格（試驗場顯示「這次定格幾秒」） |
    | `g.takedowns` | 每局狀態 | 整數 | 這一局放倒成功幾次（重來不歸零） |

    - 常數 `T.TAKEDOWN_FREEZE = [0.6, 0.6, 0.3]`（第 3 次起都用 0.3）；純函式 `freezeFor(n)`、`backAngle(q, px, pz)`。
    - 定格期間規則照常走，沒有另外給保護時間（0.6 秒本來就是最響一擊的掩護窗）。
  - **試驗場 `?lab=backstab`**（`createLevel({lab: 'backstab'})`）：第 2 區，只留 g2b，站在東西向大街東端 (28, 20)、面朝東（出口），不巡邏；玩家在他正後方、面朝他。重來回到同一個場景。數字從 `hintSignals(g).guards[0]` 和 `g.freeze` 取。
    - 12/1 晚上修（畫面角色回報開場等一下就被發現）：原本起點在背後 3 公尺。感知半徑不分方向，而且跟著節奏從 3 公尺長到 13 公尺（警覺時 16.9），站著不屏息就會被察覺；實測起點 3～6 公尺站著不動，9～13 秒內都會被抓。改成起點距離＝`radiusAt(1)`＋1 公尺（預設 14 公尺），放在最大感知半徑外，玩家自己決定什麼時候走近。原本的位置往南只剩 13.5 公尺就到地圖邊，所以整個場景搬到大街上（z 20 這一排從 x 12 到 30 沒有牆）。
    - 新測試：起點比最大感知半徑還遠、在第 2 區裡，站著不動、不屏息 60 秒不會被察覺；起點到衛兵背後的路上沒有牆。
  - 新測試 4 條：扇形判定（和舊判定逐點相同、改小角度兩側收掉、夾角）、hintSignals 新欄位（內、外、面前、盲區外照樣 inZone）、定格時長 0.6／0.6／0.3 與失手不發不計數、試驗場場景。
  - 字體：註解原本有「不論」「無敵」，「論」「敵」不在字體子集裡，改成「不管」「保護時間」。字體測試還剩「嫌」（index.html 的試驗場說明）、「派」（audio.js 註解）兩字缺，不是規則檔的，要畫面、聲音角色換字或重跑 make-fonts.py。

- 2026-12-02 背後聽得比較近（使用者 12/2 選，`docs/design/2026-12-01-backstab.md` 第 6 節最後一條；總控派工）：
  - **原本的問題**：衛兵察覺不分前後。實測蹲著從背後摸近其實不會被聽到：走路踩在鼓點上本來就聽不見，蹲著走還只傳 1.2 公尺。問題出在停在 1.5 公尺內等最響一擊那幾秒：呼吸聲在 r×0.6 內聽得到，就算節奏最慢也有 1.8 公尺，所以非屏息不可；一個循環要等好幾秒，屏超過 6 秒又會喘。24 個起步時間：不屏息 0／24 成功，該屏才屏 15／24（另外 9 次喘出聲）。
  - **新常數**：`BACK_EAR_MUL` 0.3（背後倍數）、`BACK_EAR_ANG` π/2（背後扇形半角，和 `TAKEDOWN_ANG` 同值但分開調）、`BACK_EAR_CROUCH` true（只對蹲著有效）。
  - **縮的是什麼**：玩家在衛兵背後扇形裡（而且蹲著）時，移動聲的範圍（蹲走時再和 `CROUCH_R` 取小）和呼吸聲的範圍都乘上倍數。看見不受影響，因為視野只有前方 ±60 度。大聲（喘、門閂）、跑步、踩歪的腳步（固定半徑）、追殺和查看時的耳朵都照舊。「屏息救了你」的判定和屏息警告也跟著乘。
  - 純函式 `backEarMul(q, px, pz, crouching, K)`；`inBackArc` 多一個可選的角度參數。
  - **三組數字**（蹲著停在背後 1.4 公尺）：

    | 組 | 倍數 | 背後半徑（節奏慢→快） | 等的時候要不要屏息 | 試驗場 24 個起步時間 |
    |---|---|---|---|---|
    | 甲 | 0.5 | 1.5→6.5 公尺 | 節奏過了 0.41 就要（幾乎整段） | 和沒改一樣：15／24，9 次喘出聲 |
    | 乙（預設） | 0.3 | 0.9→3.9 公尺 | 只有節奏過了 0.69 那段要（平均 3.2 秒，不會喘） | 24／24 |
    | 丙 | 0.15 | 0.45→1.95 公尺 | 不必（巡邏中的衛兵；警覺中的到 0.95 以上才要） | 24／24，不屏息也過 |

    選乙的理由：背後真的走得進去，又保留「節奏快時屏息」這一步，背刺不會變成走過去按 E 就好。
  - **介面約定（給畫面角色）**：`hintSignals(g).guards[i]` 多三欄：`rBack`（背後半徑＝r×`BACK_EAR_MUL`，一直給）、`earMul`（現在這個位置、這個姿勢的倍數，1＝照前方）、`rEar`（＝r×earMul）。前方半徑就是原本的 `r`。
  - **試驗場滑桿**（總控這次派到規則，index.html 只動背刺試驗場那一塊）：背後耳朵（0.05～1）、耳朵扇形（20～90 度）、只對蹲著（勾選）；面板多兩行「察覺半徑：前方 X・背後 Y 公尺」「對你：背後耳朵／照前方，呼吸 Z 公尺內聽得到」。
  - **程式玩家不蹲**，所以「只對蹲著」開著時，七段整關和 HEAD 逐位元相同（12/2 實跑：final／demo 地圖 final-map-sim --n 200、overnight-sim --n 500 --moves 1/0，去掉執行秒數後全同，節拍鍵兩個開關也關著）。
  - 變體（關掉「只對蹲著」、站著也算背後）σ0.25 整關通過 97.0%→96.5%（差 1 局），完美與 σ0.12 通過率不變，各區停留差 1 秒內；正面路線不受影響是靠「只對蹲著」。
  - 新測試 4 條：常數與 backEarMul 各情況、hintSignals 新欄位、蹲著摸到背後 1.4 公尺（0.3 該屏才屏而且不會喘、0.15 不屏息、1 一定被聽到）、站著或在前方蹲著和倍數 1 逐幀相同。

- 2026-12-02 節拍鍵規則層（`docs/design/2026-12-02-beatkey-contract.md` 第 5、6 節；總控補派）：
  - 名稱全照約定，沒改名，所以沒回寫約定文件。
  - 常數：`HOP_MODE` false、`HOP_DIV` 1、`HOP_WIN` 0.12、`HOP_LEN` 1.5、`HOP_LEN_MISS` 0.6、`HOP_SLIDE` 0.15、`TAP_MAX` 0.18、`RUN_BIND_MODE` 'off'、`RUN_DIV` 2、`RUN_WIN` 0.1、`RUN_MISS_MUL` 0.6。
  - 純函式：
    - `beatGrid(t, g, div)` → `{prev, next, period}`：起點是 `g.bass.anchor`，間隔＝`BASS_PERIOD ÷ div`，不讀 DRIVE、也不讀聽得到哪些鼓。
    - `tapJudge(tapAt, g, div, win)` → `{ok, beatT, err}`：err＝beatT − tapAt，正＝早按。beatT 一律寫成 anchor + k × period，「同一拍只算一次」直接比相等。
  - 輸入：`normInput` 多收 `beatTap`、`beatTapAt`、`beatUp`、`breathNow`。`beatTapAt` 和 `actAt` 一樣扣本局校準偏差、不晚於本幀。
  - **開關判斷**：`HOP_MODE` 開，或 `MOVES_MODE` 開而且 `RUN_BIND_MODE` 不是 'off'，才讀新欄位。都關著時 `breathIn` 就是 `inp.breath`，速度乘 1、跑步遮蓋多一個 false，逐幀相同（測試 1 用送不送新欄位比 900 幀）。
  - **點和屏息**：
    - 按下時記 `pl.tap = {at, done, breath}`。
    - 按住到 `TAP_MAX` 還沒放開，就變屏息，不算踩歪。
    - `TAP_MAX` 內放開才算點。
    - 右鍵 `breathNow` 立刻屏息。
  - **小衝**：
    - 按下時在窗內，那一幀就判；窗外等放開才算踩歪。
    - 滑行用 `pl.hopSlide`，`HOP_SLIDE` 秒滑完，不算走路、不發腳步聲。屏息就停。
    - 踩歪那一幀 `stepLoud` 為真，等於一步離拍的腳步。
    - 蹲著距離乘 `CROUCH_SPEED_MUL`。
    - 屏息中、喘不過氣鎖住、沒按方向鍵、正在跑時都不小衝。
  - **跑的綁層**：
    - 跑著時按下那一刻就判，發 `run_tap`。
    - 踩準：`maskedUntil`＝那拍＋一個間隔＋`RUN_WIN`，這段時間內跑步不出聲。
    - 踩歪：這一幀算一步掩護窗外的跑步（`runLoud`）。
    - 'need'：`t > maskedUntil` 時速度乘 `RUN_MISS_MUL`；開始跑之後每一拍的窗過完沒踩準，發一次 `run_miss`。
  - 狀態：
    - `g.hop = {combo, lastErr, lastLen}`。
    - `g.runBind = {mode, streak, lastErr, maskedUntil}`，另有內部用的 lastBeat、missBeat、runFrom、wasRunning。
  - 試驗場 `?lab=beatkey`（簡化版）：第 2 區大街西端 (14, 20) 面朝東，衛兵全部放倒，`HOP_MODE` 預設開。約定第 6 節的巡邏衛兵、火盆還沒放。
  - 新測試 7 條，對應約定第 6 節的七項檢查。

- 2026-12-02 查 `DRIVE_HUNT_RISE`（總控問，只回報）：
  - **做到哪**：已經做完而且在用。`driveFor()` 純函式加上 `updateDrive()`（`g.step` 跑完規則之後才算），只寫 `g.drive`（0.3～1）和 `g.driveInfo`，不發事件、不碰亂數，任何判定都不讀它。
  - **誰觸發**：`g.hunted` 由假變真那一幀（任一衛兵進追殺）。從當下的值花 2 秒直線升到 1，甩掉後 `DRIVE_HUNT_FALL` 4 秒滑回「沒被追殺時這一刻該有的值」。`?lab=drive` 可以用 `labDriveHunt` 假裝。
  - **影響範圍**：只有聲音。audio.js 的 `driveNow()` 讀 `state.drive`，在新鼓聲最快那條上再疊快層並換音色，拍點與時鐘不動。畫面只有 DRIVE 試驗場面板讀它。
  - **聲音角色已經接在上面**：audio.js 有 radar（`setRadar` 或 `state.radarDist`）→ `radarDrive(d, u)` 再把 DRIVE 往 1 推，只動聲音層。規則不必改。正式遊戲要用的話，規則或畫面每幀給 `state.radarDist`（最近衛兵距離）就好。

- 2026-12-02 晚 check_arrive 每幀重複（總控轉畫面錄影回報：窄巷 6.3～8.0 秒約 80 次）：
  - 原因在規則：衛兵查看停下來聽（listen 段）時，聽到沒屏住的呼吸會每幀呼叫 retargetCheck，把階段改回 walk；新目標離他不到 CHECK_STOP_R，所以 walkTo 就在腳下，下一幀立刻「抵達」，又發一次 check_arrive，也把聽的計時重設。聲音層沒有錯。
  - 修法（只動事件、不動行為）：check 多記 arrivedAt，同一個位置（0.05 公尺內）再抵達不發 check_arrive。衛兵怎麼走、聽多久都跟 HEAD 一樣，程式玩家的模擬工具也不讀這個事件，七段結果不變。
  - 新測試：「12/2 查看聽到呼吸時 check_arrive 只發一次」，修之前 90 幀發了 85 次。
  - 順手掃整關（30 局程式玩家，加上各區站著不動、屏息、蹲著）：其他事件一秒最多 2 次。只有 breath_in／breath_out 在一局衝到 28 次／秒，原因是程式玩家在屏息上限附近每幀切換屏息鍵；規則照輸入發事件，真人按不出來，不算規則的 bug。
  - 還沒改的副作用：聽到呼吸時 listen 每幀重來，左右轉頭的動畫也一直從頭開始，看起來會像定住。要不要改成不重設計時，交給總控決定；改了會動到七段數字。

- 2026-12-02 晚 查看「聽」的計時不再重設（使用者選修，總控轉派）：
  - 改法：衛兵在同一點再走到時（聽到呼吸、每幀改目標造成的），那一幀直接接著原本的聽，計時和左右轉頭照原本的往下走；換位置才重新聽、才發 check_arrive。舊寫法每幀先被改回走，聽的那段程式永遠輪不到，所以會定住、聽不完。
  - 新測試：「12/2 查看時一直聽到呼吸：聽的計時照常往前走…」，舊寫法 7 秒還聽不完，新寫法約 4 秒聽完、轉頭幅度超過 0.6 弧度。
  - 七段模擬（final，各 200 局；只有區 2 木馬下有變）：

    | 程式玩家 | 整關通過 前→後 | 區 2 通過 前→後 |
    |---|---|---|
    | 完美 | 99.5%→95.5% | 99.5%→95.5% |
    | σ0.12 | 98.5%→95.0% | 98.5%→95.0% |
    | σ0.25 | 97.0%→93.0% | 98.0%→94.0% |

    - 死因多出來的是 caught_move_high，每組各多約 7 局。
    - demo 地圖幾乎不變（σ0.12 99.0→99.5%）。
    - 隔夜模擬 moves 1 只差 0.1～1.3 個百分點，moves 0 完全相同。
  - 白話：木馬下變難一點。衛兵聽到你喘氣時不再呆站著，會左右轉頭、聽完就走回去，你在他轉頭或回頭時動，比較容易被看到。差距約 4 個百分點，沒超過 10。
  - 副作用：「11/17 期末版七段地圖…程式玩家（完美）從頭走到城門」這條測試失敗（seed 1 在區 2 第三次被注意到、追殺被抓）。沒有改常數、沒有改測試，等總控決定。
  - 12/2 晚 使用者選「接受變難」：常數不動，那條七段測試改成統計寫法。
    - 跑法照 final-map-sim 的 runOne：第 s 局起點 t0＝s×1.37 秒取 10 的餘數，奇數局幀長抖動。seed 全部固定，結果每次都一樣。
    - 為什麼不用舊寫法：t0 固定、只換 seed 時，完美程式玩家每局走法完全一樣，1～60 號 seed 全部在區 2 同一處被抓，換 seed 沒有統計意義。
    - N＝40，門檻 36（90%）。理由：
      - 一局約 0.13 秒，整條 2.8～6.4 秒（電腦忙時較慢）。
      - 40 局目前過 39 局（第 22 號失敗）；200 局的通過率是 95.5%（HEAD 是 99.5%）。
      - 門檻留一截空間，給之後小改規則用。
    - 驗證：全套 435／435 通過、嚴格檢查通過，全套約 100 秒。

- **2027-01-01 節奏對準＋三件小修**（疊在候選版 PR 216 上，不直接合併；判定窗、速度都沒動）
  - 原因：鼓排在時間 B，玩家要多等一段輸出延遲（聲音從程式到耳朵的時間）才聽到。判定早就扣了，畫面提示沒扣，所以圈比聽到的鼓早。
  - 量測（雲端無頭瀏覽器，第 2 區）：鼓聲起音離排定拍約 1 毫秒。圈離「聽到的鼓」：改前早一整段延遲，模擬 200 毫秒延遲時早 196.5 毫秒；改後差 0.6 毫秒。沒在 Mac 上量。
  - 主檔三個共用函式：`pressAt(e)` 按鍵時間、`heardT()` 聽到的時間、`heardBlind()` 聽到的是不是最響一擊。新的拍點提示一律用它們（新檔用 `host.heard()`）。
  - 踩歪事件 `step_loud`、`belly_hush` 多帶 `off`（秒，正＝晚），只給畫面寫「太早／太晚」，不影響判定。連踩太快、同一腳踩兩次、附近沒有鼓點時不帶。
  - 暫停頁「重新校準」另開一個音訊環境敲拍，遊戲時鐘維持暫停；取消或失敗保留原值。
  - 「難度」收起來：`DYNAMIC` 開著時不看 `CYCLE`，按了沒作用。元素 `#oT` 還在，要修到有效會改節奏，先問使用者。
  - 測試 `sync-0101.test.js`。

- **2027-01-01 提示原則（使用者定）**：各遊戲共通的基礎操作（滑鼠看方向、往左右移動）不主動提示，只引導本作特有的（左右腳踩拍、大衝、屏息等）。
  - 新提示照這條寫。大廳「操作」、暫停頁的按鍵表仍全列，供查詢。
  - 主檔 `TIPS_ALL`（`?tips=all`）叫回舊提示，對照用。例外：鍵盤側移是 A、S，不是常見的 A、D，左下角留一行（使用者 1/1 選），手把不寫（`.kbOnly`）。測試 `tips-0101.test.js`。

- **2027-01-01 校準兩個漏洞（使用者選「兩個都補」）**：開場與暫停頁共用 `calibFinish`。
  - 亂敲：`calibration.js` 改成找最擠的一群，七成以上的敲擊（至少 5 下）擠在 ±80 毫秒內才算。沒過再敲時把前幾次合起來看（`{ pool: true }`，六成、≥ 9 下）。
  - 延遲太大：敲得穩但差超過 150 毫秒時 `tooLarge`，畫面進 `far` 狀態，不說已校準；按 Esc「先這樣玩」才套用 150。量到「太早」時方向不可信（晚超過 300 毫秒會繞回來），維持原值。
  - 模擬（`tools/telemetry/calib-sim.js`，不是真人）：沒學過音樂的人敲拍晃動約 37 毫秒（拍距 600，van Vugt & Tillmann 2014，PMC3911931），一次過約 99%；晃動 60 一次過 87%、兩次 99%；亂敲 8 下一次過 74% → 6%。
  - 看得到的限制：穩穩敲在固定錯位上，量起來和裝置延遲一樣，分不出來；延遲超過約 450 毫秒會繞成小數字，抓不到。
  - 假延遲 `?callag=250`。

- **2027-01-01 月亮先拿掉（使用者）**：「因为设计氛围风格跟目前整体游戏差太多。之后需要的话，再想融合的设计改良发想。」全遊戲只有天空一顆（`moonMat`，月亮相位鐘），`?moon=1` 叫回。
  - 它兼作節拍鐘：缺口繞一圈＝一圈鼓，越近最響一擊越紅。拿掉後同樣的進度看上下回紋帶（亮格往前走，花形記號＝最響一擊）。
  - 沒動：月光的場景亮度、腹中頂板縫的光、門閂旁的斜光、上下木馬的「月光圈」（地上的互動記號，不是月亮）。玩家看得到的字句沒有提到月亮。
- 2026-12-28 無限錯覺試驗場（`?lab=illu`，預設關）：
  - 「腳步踩不踩得到」一律走 `maskBeats`，不要再直接呼叫 `beatsBetween(..., {minGain: MASK_GAIN})`，否則穩鼓開著時會對不上。
  - 動靜在 `updateStir`，讀當幀的 `step_masked`／`step_loud`／`dash` 事件；`updatePace` 的 `'stir'` 階再換成一圈長度與急度。
  - 量測 `tools/telemetry/illu-sim.js`；數字、數值與四種組合的說明在 `docs/process/2026-12-28-無限錯覺試驗場.md`。
- 2027-01-01 小節制（`illu=6`，`BAR_MODE`；`illu=7` 再加 `BAR_RETURN`；PR 213 分支整關預設 7）：
  - 整關按 1／6／7 換（`setRhythm`）；無頭測試要等開場「先聽」結束（約 7 秒）再按，期間按鍵被攔、再按 Esc 會變暫停。
  - 時鐘：`advanceBar` 取代 `advanceClock`，格線永遠從 `cycle.t0` 數整數拍，`cycle.bar {from, len, prev, moved}`；`pickBar` 只在換圈時採用。走動要看整圈（`moved`），因為踩步之間 `player.moving` 會斷。
  - 起疑：試驗場開著 `MOVES_MODE`，不會進舊的 `panic`，起疑是衛兵 `checking` 等狀態。小節制沒處理舊 `panic` 的「兩個低音拍中間才安全」，日後要用在沒開 `MOVES_MODE` 的地方要補。
  - 換圈後 0.5 秒內的拍已預排，但都落在最響一擊的 0.6 秒窗裡會被略過，所以換檔不會聽到排錯的拍；`BLIND_LEN` 不要改到比 `LOOKAHEAD` 短。
  - 這條分支的 `barHeardT`、`host.heard` 是暫代；和 PR 218 合併時留 218 的版本。

- **2027-01-01 教學跟鼓的等待**（使用者：「會要卡一陣子才會到下一個步驟」、重試也要等）：
  - 敲滿八下、其中七下以上齊就當場收，不等鼓放完；不夠齊才等到最後一拍後 0.6 秒。門檻比收尾嚴，亂敲才不會多一次機會（模擬亂敲 8 下 5.4%、12 下 1.5% 一次過）。
  - 「他點點頭。」停 1.2 秒（`CAL_NOD_MS`），不跟 `READ.hold` 的 4 秒；「沒跟上」0.6 秒後按鍵就重來（`CAL_AGAIN_MS`），那句話留到再敲第一下。
  - 無頭瀏覽器量：敲滿到下一步 4.7 秒改 1.3 秒，從預備拍就跟著敲的人 6.9 秒改 1.2 秒；沒跟上到重新聽到鼓 6.6 秒改 2.1 秒。
