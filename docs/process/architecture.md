# 架構總覽：木馬之夜（網頁版）

> [!IMPORTANT]
> 第 4 節 7 點裡，第 1～6 點 12/08 都已決定或處理，標 ✅；只剩第 7 點「舊開關可刪清單」還沒做。12/08 之後多了什麼看第 8 節；還在草稿、沒進遊戲的東西看第 9 節。

狀態：🟢 依進度分支 `claude/gracious-bardeen-vwo4rr` f40058b 實際程式查證（2026-12-25；第一版 2026-12-07）。架構有變動時更新本檔（專案規則）。
一句話結論：**規則、聲音、畫面三塊分得很乾淨，靠「規則丟事件、畫面轉給聲音」溝通；最大的問題是畫面檔一個檔 7164 行，什麼都塞在裡面；12/08 起新功能改開新檔（第 6 節），但主檔仍比 12/07 多了約 1000 行。**
專有詞：**模組**＝一個獨立的程式檔，負責一件事；**介面**＝兩個模組約好的呼叫方式（函式名稱與參數）；**事件**＝規則每幀丟出的一張「發生了什麼」小紙條；**UMD**＝同一個 .js 檔在瀏覽器和 Node 都能載入的寫法，讓規則能不開瀏覽器就測試；**網址參數**＝網址後面 `?map=final` 這種開關。

---

## 1. 遊戲由哪幾塊組成

```mermaid
flowchart LR
  subgraph DATA["資料"]
    LV["關卡資料<br/>level-troy*.js<br/>（規則角色）"]
    ED["關卡編輯器<br/>level-editor/"]
  end
  subgraph PAGE["遊戲頁 index.html（畫面角色）"]
    UI["介面<br/>選單、設定、提示、字卡"]
    IN["輸入<br/>鍵盤滑鼠"]
    OP["開場與教學<br/>序字卡、腹中三步、鏡頭"]
    VW["畫面與燈號<br/>three.js、陶瓶畫、火把、飾帶"]
    LOOP(("每幀主迴圈<br/>loopFrame"))
  end
  CAL["開場校準<br/>calibration.js（規則）"]
  RU["規則<br/>risset.js（規則）"]
  AU["聲音<br/>audio.js（聲音）"]
  TEL["試玩數據<br/>telemetry.js"]
  BOT["程式玩家<br/>troy-bots.js（量測）"]
  REC["錄影與分析工具<br/>tools/playtest-recorder（量測）"]
  CI["自動檢查與打包<br/>CI、build-itch（量測）"]

  ED -- 存成 --> LV
  LV -- createLevel --> RU
  IN -- 按鍵 --> LOOP
  LOOP -- "game.step(時間, 按鍵)" --> RU
  RU -- "事件 game.out" --> LOOP
  LOOP -- "audio.update / cue / setIntroStep / storyCue" --> AU
  AU -- "audio.now() 音訊時鐘" --> LOOP
  LOOP --> VW
  LOOP --> UI
  OP -- "setIntroStep" --> AU
  CAL -- 延遲補正 --> RU
  LOOP -- "TEL.event / input / tick" --> TEL
  BOT -- "直接驅動，不開畫面" --> RU
  BOT -- 送進頁面 --> REC
  REC -- "錄影、截圖" --> LOOP
  CI -- 跑測試 --> RU
  CI -- 跑測試 --> AU
```

每幀的順序（`index.html` 的 `loopFrame`）：讀音訊時鐘 `audio.now()` → 規則 `game.step(t, 按鍵)` → 聲音 `audio.update(game)` → 把規則事件分送出去 `drain()` → 試玩數據 → 畫面同步與繪圖。**時間一律以聲音的時鐘為準，不用畫面幀時間**，所以畫面卡頓不會讓節拍判定跑掉。

## 2. 各塊在做什麼

| 塊 | 檔案（行數） | 負責角色 | 怎麼跟別人溝通 | 玩法數值放哪 |
|---|---|---|---|---|
| 🟢 規則 | `troy-prologue/risset.js`（3213） | 規則 | 被畫面每幀呼叫 `game.step()`；把發生的事寫進 `game.out`（種類 `sfx`／`hint`／`msg`／`freeze`）；另外匯出約 60 個純函式（如 `beatsBetween` 拍點表）給聲音、畫面、工具讀 | 常數表 `T`（197 個，凍結不能在執行中改），例如循環 3～12 秒、盲區 0.6 秒、判定窗 |
| 🟢 關卡資料 | `level-troy.js`（4 區）、`level-troy-final.js`（期末七段，`?map=final`）、`level-troy-demo.js`（短展示） | 規則 | 純資料，規則用 `createLevel` 讀；編輯器存同樣格式 | 牆、影子、衛兵路線、每區難度階與 DRIVE 段落 |
| 🟢 開場校準 | `calibration.js`（102） | 規則 | 量玩家裝置的延遲，交給規則扣掉 | 校準拍數與門檻 |
| 🟢 聲音 | `audio.js`（3653） | 聲音 | 對外只有 `createAudio()` 回傳的 `api`：`update(game)` 每幀讀規則狀態、`cue(名稱)` 播事件聲、`raw.setIntroStep(n)` 腹中低鼓、`raw.storyCue()` 序的聲音、`killFreeze` 背刺定格 | 常數表 `C`（約 250 個）；循環、盲區長度等以規則值為準，`C` 只當沒給時的預設 |
| 🔴 畫面、燈號、介面、輸入 | `troy-prologue/index.html`（7164） | 畫面 | 主迴圈在這裡，負責呼叫規則與聲音；`drain()` 把規則事件轉成聲音 `audio.cue` 和畫面效果（腳印、白閃、披風掀角） | 散在檔內：大寫常數約 137 個，加上 `A3`（陶瓶畫）、`SIG`（燈號）等設定物件；網址參數約 55 個（12/25 用搜尋數的） |
| 🟢 開場與教學 | 同在 `index.html`：`STORY`（序與終字卡）、`INTRO`（腹中三步）、`CIN`（城門後回頭看木馬） | 畫面（聲音掛點由聲音做） | `setIntroStep(n)` 同時通知聲音；`storyCue(名稱)` 叫序的聲音 | 字卡文字與秒數在 `index.html` |
| 🟡 試玩數據 | `prototypes/telemetry.js`（469） | 畫面（角色表寫的）；分析工具歸量測 | 頁面呼叫 `TEL.event`／`input`／`tick`／`endRun`；規則事件原樣記下 | 存瀏覽器 localStorage 最近 20 局；只有在 claude.ai 試玩頁才自動上傳到該頁資料庫（`runs/局號`），本機與 itch.io 只能手動匯出 |
| 🟢 程式玩家 | `troy-prologue/bot.js`（唯一一份，12/08 合併）；`tools/telemetry/troy-bots.js` 轉匯出並加整夜驗證的 `runGame` | 規則（本體）、量測（整夜驗證） | 直接 `require` 規則檔，不開瀏覽器跑幾百局；錄影工具也把它送進頁面 | 路線點寫在關卡資料的 `botRoute` |
| 🟢 錄影與分析 | `tools/playtest-recorder/`（`record.mjs`、`analyze.mjs` 等） | 量測 | 用無頭瀏覽器開遊戲頁、錄下遊戲實際送出的聲音與畫面；期望拍由規則檔算，不抄公式 | 錄影參數（如合成留 1.5 dB 餘量） |
| 🟢 自動檢查與打包 | `.github/workflows/ci.yml`、`tools/build-itch.*`、`tools/smoke-full.mjs`、`tools/playtest-scan/ghost-scan.mjs`、`tools/flow-smoke.mjs`（含 `flow-full.mjs`） | 量測 | 改到網頁時跑：網頁測試（`node --test`）、打包 itch.io 版、每頁開 3 秒的冒煙測試、找「看得到卻穿得過」的東西；流程冒煙（從大廳真的按鍵走到過關）也會跑，但目前失敗不擋合併 | — |
| 🟢 風格檢查 | `tools/telemetry/style-check.js`（PR 169） | 量測 | 對照風格正本 `docs/design/style-bible.md` 查色碼、字體、故事字句；**只警告、不擋** | 色票與白名單照正本 |
| 🟢 離線備援 | `tools/build-offline.mjs`、`tools/offline/`（PR 128） | 量測 | 打包成斷網也能開的版本，附出問題對照頁 | — |
| 🟢 新功能檔 | `troy-prologue/feat-*.js`（11 個，清單見第 8.2 節） | 畫面為主；`alertdir`、`hop` 由規則串寫，`hear` 由聲音串寫 | 主檔載入後叫 `init(host)`，之後叫 `start`／`frame`／`event`／`menu`；不直接碰規則與聲音（第 6 節） | 各檔內常數 |
| ⚪ 共用小元件 | `prototypes/nav.js`、`beatstrip.js`（拍帶）、`ui-tokens.css` | 畫面 | 各原型頁共用 | — |

> [!NOTE]
> 第三方程式只有 three.js r128（3D 繪圖，放在 `vendor/`，註明不要升版）和自己切的中文字體子集。改了遊戲文字就要重跑 `vendor/make-fonts.py`，否則缺字測試會紅。

## 3. 溝通方式的重點（白話）

- **規則不知道畫面和聲音存在。** 它只收「現在幾秒、按了什麼」，回「狀態＋事件小紙條」。這是整個專案最健康的地方：規則能在 Node 裡跑幾百局驗證，之後也能翻成別的語言。
- **畫面是總機。** 規則的事件都先到 `index.html` 的 `drain()`，再由它決定播哪個聲音、亮哪個效果。新增一種事件通常要動三個角色的檔（規則丟、畫面轉、聲音播）。
- **聲音自己排時間。** 聲音不是每幀才播，而是提前半秒預排好每一拍，所以要靠規則提供「之後的拍點」的函式；這也是規則必須純計算的原因。
- **城門有兩種玩法，用規則常數切換（12/08）。** `GATE_MODE: 'hold'`（預設，按住推、累積秒數，`latch_step` 每 1/8 一聲）或 `'hits'`（三擊落閂：最響一擊的掩護窗按一下 E，`latch_hit` 帶 `index`／`of`，第 3 次接 `gate_open`）。兩種都寫在 `game.gate.progress ÷ need`，畫面、聲音畫進度不必分；要分時看 `game.gate.mode === 'hits'`。規則檔預設 `'hold'`，但**整關由頁面打開 `'hits'`**（12/18 起，`?gate=hold` 退回）。試驗場 `?lab=gate`。事件細節見 `rule-events.md`。
- **選用介面都包了保護。** 畫面呼叫 `setIntroStep`、`storyCue` 前先檢查聲音有沒有這個函式，沒有就略過、不報錯。好處是一邊先做完不會讓遊戲壞掉；壞處見 4.5。

## 4. 目前架構上的風險與值得你決定的點

> [!WARNING]
> 以下只是建議，本串沒有改任何程式。標「架構決定」的，照專案規則要先開設計串給你方案比較再決定。

1. ✅ **主畫面檔太大（架構決定）**。`index.html` 一個檔 6188 行：畫面、輸入、介面、開場、試玩數據、錄影，以及至少 7 個試驗場（節拍鍵、背刺、敲暗號、走法、最響一擊照亮、火跟鼓變急、腹中練習）全在同一段腳本裡。12/24 前畫面還有燈號收尾、介面飾帶、開場六定格、城牆火把大廳四件事，全部改這個檔，只能一件接一件做，兩條串同時改就會衝突。
   **建議**：12/24 前不大拆（風險高、沒有玩法收益），但**新功能開新檔**：大廳、飾帶介面、開場六定格各自一個 .js，由 `index.html` 載入。1/8 上傳後再評估把試驗場搬出正式頁。
   **✅ 12/08 使用者決定**：照建議做（選 A）。約定已寫在第 6 節（PR 32）。12/25 現況：主檔 7164 行，試驗場仍在主檔裡，1/8 後再評估搬出。見 `docs/design/2026-12-08-architecture-decisions.md` 第 1 節。
2. ✅ **玩法數值散在四個地方**。規則 `T`（約 150）、關卡資料、聲音 `C`（約 250）、畫面常數（約 137 加上 `A3`、`SIG`），另有 30 個網址參數會改行為。目前沒有一張表告訴你「想讓遊戲變難／變亮／變大聲，該改哪個數字、誰能改」。
   **建議**：先不搬程式，請各角色合寫一份「可調數值清單」（只列你會想調的 20～30 個：名稱、現值、白話作用、檔案、負責角色），放 `docs/design/`。之後你要調數字只看這張表。
   **✅ 12/08 使用者決定**：照建議做（選 A），不做集中設定檔；各角色只改自己那幾列，改前先問使用者。集中成設定檔等 1/8 後再評估。清單已寫好：[`docs/design/tunables.md`](../design/tunables.md)（36 列，規則 22、聲音 9、畫面 5）。
3. ✅ **（12/08 已處理：合成 `troy-prologue/bot.js`，測試與工具共用）程式玩家抄了兩份，已經走樣**。`troy-bots.js` 的 `makeBot` 是逐字照搬 `risset.test.js` 的；12/07 修了「屏息鍵每幀切換」只改了 `troy-bots.js`，測試裡那份沒改（見規則筆記）。之後兩份量出的通過率可能對不上。
   **建議**：把程式玩家抽成一個獨立檔（例如 `troy-prologue/bot.js`），測試和工具都去讀它。屬於檔案切分，但範圍小、不影響玩法，可以交規則串做，做完一句話回報。
4. ✅ **（12/08 已處理：正式清單 `docs/process/rule-events.md`，`troy-prologue/events.test.js` 檢查規則、畫面、聲音三邊名稱）事件名稱清單只寫在規則筆記裡**。規則丟的事件名稱（`step_loud`、`takedown`…）、畫面怎麼轉、聲音有沒有對應的聲音，分在三個檔，靠人記得對齊。
   **建議**：加一條自動測試「規則會丟的每個 `sfx` 名稱，聲音都有對應」，並把清單搬進 `docs/` 當正式約定。修 bug 等級，量測或規則串可直接做。
5. ✅ **（12/08 已處理：`?debug=1` 或無頭瀏覽器時 console 警告；`events.test.js` 也檢查清單與兩個模組對得上）選用介面接錯不會報錯**。4.4 的保護讓「聲音還沒做 `setIntroStep`」時遊戲照跑，但名稱打錯也同樣靜悄悄。12/07 腹中低鼓是靠無頭瀏覽器實測才確認有接上。
   **建議**：在 `?debug` 或測試模式下，找不到介面就在 console 印一行警告。小改動，畫面串順手做即可。
6. ✅ **試玩數據的去處（架構決定）**。開場文字（第 7 題）要寫「會上傳到專題資料庫」，但程式只在 claude.ai 試玩頁會上傳；itch.io 版和本機版只存在玩家瀏覽器裡。1/8 上傳 itch.io 後，若要收別人的數據，需要另找存放處（新增外部服務）。
   **建議**：先決定 1/8 後要不要收 itch.io 玩家的數據。不收，就把開場文字改成依平台顯示；要收，再開設計串比較存放方式。
   **✅ 12/08 使用者決定**：不收 itch.io 數據、不加外部服務；告知文字依版本顯示（claude.ai 版寫會上傳，itch.io 與本機版寫只存本機）。文字已改（PR 32）。見同文件第 3 節。
7. ⚪ **舊開關與角色筆記越積越多**。很多預設關掉的實驗開關（`?sig=old`、`?lit=circle`、`?moves`、`?horse` 等）仍在正式頁；角色筆記也有過時數字（規則筆記寫 `risset.js` 1219 行，實際 2477 行；規則筆記拿來當函式介紹那段寫 `g.drain()`，實際由畫面自己清 `game.out`），且多份超過 300 行上限。repo 裡還有停用的 Unity 專案與 CI 的 Unity 工作（沒授權時自動略過）。
   **12/25 現況**：還沒做，而且網址參數又從 30 個增加到約 55 個。
   **建議**：12/24 發表後開一條審查串列「可刪清單」給你勾（刪功能要你核准）；角色筆記請各角色下次接手時順手校正。

## 5. 待確認

- 關卡編輯器 `level-editor/` 由哪個角色負責：角色表沒列，量測筆記說編輯器頁的競態問題「屬畫面角色」，待確認。
- `beatstrip.js`（拍帶）的負責角色：畫面筆記有記錄，但角色表沒列，暫歸畫面。
- 試玩數據 `telemetry.js` 在角色表歸畫面，實際維護多由量測做，待你或協調者確認。

---

## 6. 新功能檔怎麼接主檔（12/08 約定，畫面角色）

起因：使用者 12/08 決定第 4.1 點選 A（12/24 前不大拆 `index.html`，新功能各開新檔）。這節定「新檔怎麼接」，讓城牆火把大廳、介面飾帶、開場六定格三條串能同時做、互不衝突。
**規則與聲音的介面完全沒改**：新檔不直接碰它們，一律經過主檔提供的 `host`，主檔仍是總機（第 3 節）。

### 6.1 一句話

新功能寫在 `troy-prologue/feat-<名稱>.js`，檔裡只登記 `TroyFeatures.<名稱> = { init(host) { … return 鉤子 } }`；主檔在固定時機叫鉤子。**各串只改自己的 feat 檔，不改 `index.html`。**

### 6.2 檔名、載入、開關

| 項目 | 約定 |
|---|---|
| 放哪 | `prototypes/troy-prologue/`，和 `index.html` 同層（claude.ai 試玩頁載不到上一層的檔） |
| 檔名 | `feat-<名稱>.js`，名稱全小寫英數、一個字：`lobby`（城牆火把大廳）、`frieze`（介面飾帶）、`stills`（開場六定格）、`bellytalk`（12/18 腹中「按 E 聽同伴說」三句，`?bellytalk=0` 關）。其餘見第 8.2 節。`review`（12/22 暫停時試看試聽素材）只在 `?report=1` 出現，借用 `feat-report.js` 的 `TroyFeatures.report.api`（同一個面板、同一份紀錄） |
| 載入 | `index.html` 在 `risset.js` 之後、主程式之前用 `<script src="feat-….js">` 載入。每多一個功能，在那段加一行 |
| 全域名稱 | 只准用 `window.TroyFeatures.<名稱>`；其餘變數包在檔內的 `(function(){ 'use strict'; … })()` |
| 開關 | `?<名稱>=0` 只關這一個（對照用）；`?feat=lobby,stills` 只開這幾個；`?feat=0` 全關 |
| 樣式 | 檔內自己插 `<style>`，選擇器一律以 `.feat-<名稱>` 開頭；顏色、字體用 `ui-tokens.css` 的變數，不另訂色 |
| 文字 | 字體工具 `make-fonts.py` 自動掃 `feat-*.js`；改了文字照舊重跑 |
| 打包 | itch.io 打包會複製整個資料夾，不用改；**claude.ai 試玩頁重新發布時 `files` 要多帶 feat 檔**（沒帶：瀏覽器報 404，該功能不出現，遊戲照玩） |

### 6.3 新檔能用的東西（`host`，第 3 版，12/23）

| 名稱 | 作用 | 限制 |
|---|---|---|
| `host.game()` | 目前這局的規則狀態（沒開局時 `null`） | **只讀**：不改欄位、不呼叫 `step` |
| `host.rules` | 規則的純函式與常數 `T`（例如 `beatsBetween` 拍點表） | 只讀 |
| `host.view()` | `{ THREE, scene, camera, renderer }` | 自己的 3D 物件掛 `host.group`；不碰 `world`（換局會整個重建） |
| `host.group` | 這個功能專屬的 3D 群組（第一次用到才建，掛在 `scene`） | 換局不會被清；自己的東西自己收 |
| `host.layer` | 這個功能專屬、疊在畫面上的 `<div>`（`#featLayer .feat-<名稱>`） | 預設不吃滑鼠，要點的元素自己設 `pointer-events:auto` |
| `host.$(id)` | 讀主檔既有元素 | 要把東西放進主檔的面板，先在 6.5 登記接點 |
| `host.query` | 網址參數（`URLSearchParams`） | 只讀 |
| `host.art3()`／`host.reduced()` | 陶瓶畫美術開著嗎／「減少動態」開著嗎 | 減少動態開時，不做跟拍晃動、閃爍 |
| `host.now()` | 音訊時鐘（秒），和規則同一個時鐘 | 沒開局時 `null` |
| `host.cue(名稱, 資料)` | 播聲音已有的事件聲（經主檔包裝） | 只能用聲音已有的名稱；要新聲音找聲音角色加 |
| `host.storyCue(名稱, 秒)` | 序的聲音（聲音角色 `storyCue` 的包裝） | 沒有就略過 |
| `host.msg(文字)` | 畫面中間的短訊息 | — |
| `host.warn(…)` | console 警告，前面自動標 `[feat:名稱]` | — |
| `host.cam` | 開場鏡頭動畫（`?intro=cam`）：`active()` 在演嗎、`elapsed()` 演了幾秒、`end()` 提早收掉（等於按略過）。第 2 版加，六定格用 | 鏡頭要覆寫請在 `view` 鉤子做 |
| `host.bars()` | 陶瓶畫上下回紋節拍條的兩張 canvas `{ top, bot }`（沒開陶瓶畫時 `null`）。第 2 版加，回紋帶用 | 只改位置，不改畫法 |
| `host.hint` | 底部提示列：`say(文字, 還有效嗎的函式, 要不要先清掉前面的)`、`state()` 目前這則與排隊、`taughtReturn()`。第 3 版加，互動鍵用 | 文字別和規則的教學句重複 |
| `host.spots()` | 能按 E 的物件在世界的哪裡：`door`、`horse`、`latch`、`mates`（陣列）、`guard(id)`；沒有就 `null`。第 3 版加 | 只讀位置；能不能按由規則說 |

### 6.4 主檔什麼時候叫鉤子

`init(host)` 回傳一個物件，下面四個鉤子都可以省略：

| 鉤子 | 時機 |
|---|---|
| `start(game)` | 開新局、重來（`newGame()` 最後） |
| `frame({ dt, nowMs, playing })` | 每幀，在算圖之前；開場選單沒開局時也叫 |
| `view({ dt, nowMs, playing })` | 每幀，在畫面同步（`sync`，含開場鏡頭動畫）之後、算圖之前；要覆寫鏡頭位置的功能用這個（第 2 版加） |
| `event(e)` | 規則每個事件（`sfx`／`hint`／`msg`／`freeze`），主檔處理完才給；唯讀 |
| `menu()` | 回到開場（`backToIntro()`） |

**出錯不拖垮遊戲**：任何鉤子丟例外，console 印一次、停掉那個功能，遊戲照跑。`TroyDebug.feats()` 列出目前開著的功能（自動驗證用）。

### 6.5 碰到規則或聲音時

- **新檔要規則多給一個狀態或事件**：找規則角色加（加在 `game` 或 `game.out`），新檔再用 `host.game()`／`event` 讀。新檔不自己算玩法。
- **新檔要新聲音**：找聲音角色在 `audio.js` 加 cue 名稱，新檔用 `host.cue` 叫。
- **新檔要的東西 host 沒有**：由畫面角色在主檔的 `FEAT` 區塊加一項，把 `host.version` 加 1，並更新 6.3 的表。一次只由一條串改主檔（同角色同時一條）。
- **主檔面板接點登記**：要把元素放進主檔既有面板（例如開場選單）時，在這裡列出元素 id 與誰在用。
  - `feat-frieze`（`?frieze=1`）：只用樣式搬動 `#zone`、`#msgs`、`#gateBar`、`#breath`、`#shade`、`#hint`、`#whisper` 的位置與字級（`<html>` 上掛 `feat-frieze-on` 時），不改內容；節拍條 canvas 經 `host.bars()` 改 `top`／`bottom`。
  - `feat-alertdir`（12/22）：兩側漸層的畫布用 `host.$('stage').after()` 插在 `#stage` 後面、介面文字前面，讓漸層在區名、屏息條底下；不改 `#stage` 內容。

### 6.6 範本

```js
(function () {
  'use strict';
  const TF = window.TroyFeatures = window.TroyFeatures || {};
  TF.lobby = {
    init(host) {
      const { THREE } = host.view();
      const torch = new THREE.PointLight(0xffaa55, 1, 6);   // 示意
      host.group.add(torch);
      return {
        frame({ dt }) { if (!host.reduced()) torch.intensity = 1 + Math.random() * .1; },
        start() { host.group.visible = false; },   // 開局後藏起來
        menu() { host.group.visible = true; },
      };
    },
  };
})();
```

## 7. 網頁之間怎麼串（12/14，量測角色）
- 試玩頁、測試入口、遊戲、試驗場、試玩清單之間的連法與參數傳法，串聯圖與「新增入口一次到位清單」見 `docs/process/page-map.md`。
- 入口唯一正本＝`prototypes/troy-links.js`；`prototypes/troy-prologue/entries.test.js` 檢查漏登記、漏連結、漏打包。
- claude.ai 試玩頁剛打開（沒參數）先到測試入口 `switch.html`。

## 8. 12/08 之後多了什麼（12/25 對照進度分支補）

### 8.1 整關預設由頁面打開，規則檔預設多半是舊版

規則檔 `risset.js` 的開關預設值多半維持舊行為，讓舊測試逐幀不變；**真正玩到的整關，是 `index.html` 開新局時把開關打開的**。只看規則檔會以為功能沒開。下表只適用整關（不是 `?lab=` 試驗場，也沒帶 `?moves=0`）。

| 功能 | 規則開關 | 整關實際值 | 退回 |
|---|---|---|---|
| 城門三擊落閂 | `GATE_MODE` | `hits` | `?gate=hold` |
| 地形開放 | `TERRAIN_MODE` | `open` | `?terrain=old` |
| 走法：衛兵燈亮時自己踩 | `STEP_MODE`＋`MANUAL_TRIGGER` | `manual`＋`light` | `?walk=old` |
| 左右腳：D 左腳、F 右腳 | `FEET_MODE` | 開 | `?ctl=old`；其他按鍵配置用 `?keys=` |
| 追殺脫身 | `HUNT_MODE` | `mgs` | `?hunt=old` |
| 被追時的小衝 | `HOP_MODE`＋`HOP_HUNT_ONLY` | 開 | `?hop=old` |
| 被追時不能跑、按住照拍子走 | `HUNT_NO_RUN`、`HUNT_HOLD_WALK` | 開 | `?huntrun=old`、`?huntwalk=old` |
| 衛兵走回崗位會繞路 | `GUARD_NAV` | 開（試驗場也開） | `?nav=old`；`?nav=hunt` 連追殺也繞 |
| 貼身例外：正面碰到被抓、背後碰到被追 | `CONTACT_MODE` | `mix` | `?contact=off` |

- **不帶參數就是正式畫面**（12/22，PR 97）：沒寫 `map`、`art` 時，頁面自動當成 `?map=final&art=3`；`?map=old`、`?art=0` 看舊版。
- **展示與測試分兩條路線**（12/23，PR 118）：帶 `from=test`、`lab`、`report=1`、`direct=1` 或 `level=local` 才看得到測試入口與工坊的連結，其他一律是展示路線。

### 8.2 新功能檔一覽

| 檔名 `feat-…` | 做什麼 | 什麼時候開 |
|---|---|---|
| `lobby` | 城牆火把大廳 | 預設開 |
| `stills` | 開場六定格 | `?stills=1`，要搭 `?intro=cam` |
| `frieze` | 字收進上下回紋帶 | `?frieze=1` |
| `bellytalk` | 腹中按 E 聽同伴說 | 預設開 |
| `alertdir` | 方向提示（兩側漸層）、補救拍 | 預設開；`?alertdir=arc` 看舊弧形 |
| `hop` | 小衝踩準時的回紋石板 | 預設開 |
| `ground` | 腳印、格子、聲圈 | 預設開 |
| `etip` | E 鍵貼在物件旁 | 預設開；`?etip=old` 退回 |
| `hear` | 衛兵腳步聲強弱試聽 | `?hear=1`～`3` |
| `report` | 試玩紀錄與問題標記 | `?report=1` |
| `review` | 暫停時試看試聽素材 | `?report=1` |

表裡沒寫退回方式的，照第 6.2 節用 `?<名稱>=0` 關掉。

### 8.3 量測用的程式玩家

- `troy-prologue/bot.js`：直接餵規則，跑很多局用。
- `tools/telemetry/feet-player.js`：會左右腳的玩家；難度量測和整關流程檢查用同一位。
- 兩者都還不像真人（例如一直抖鏡頭），過關率只適合比高低。像真人的版本在草稿 PR 177。

## 9. 草稿中，還沒進遊戲（12/25）

以下都是**草稿 PR，沒有合進進度分支**，也沒有更新正式網址。合併後才搬進上面的章節。這裡只列 PR 170～187；更早的草稿（例如整合版 PR 154、報告候選版 PR 157）請直接看 GitHub。

| PR | 內容 | 開關 | 對架構的影響 |
|---|---|---|---|
| 170 | 整關重跑、修疊字 | — | 171、172、175、177、178、180、181 都疊在它上面，本身疊在 PR 165 上 |
| 171 | 踩拍影響過關試玩版 | `?beat=`，預設關 | 規則加一組開關 |
| 172 | 低沉鼓聲與撥弦 | `?drum=`、`?lyre=`，預設關 | 聲音加兩組音色選擇 |
| 175 | 選單放大；結尾標題與字句改寫 | 放大用 `?read=1`；字句在這個 PR 裡預設生效 | 新增 `feat-read.js` |
| 177 | 像真人的程式玩家（前半） | — | 量測工具 |
| 178 | 測試入口：今晚待試 | — | 只動入口頁 |
| 179 | 新手卡關五項 | `?newbie=1`，預設關 | 新增 `feat-newbie.js`，疊在 175 上 |
| 180 | 地圖能放多大的測試頁 | — | 量測；結論是衛兵找路最先卡住 |
| 181 | 介紹影片錄影與粗剪工具 | — | 只動工具 |
| 182 | 下木馬等鼓、背刺提示 | 在 `?newbie=1` 內 | 規則加開關，疊在 179 上 |
| 183 | 大城總圖與灰模（只有方塊的粗略場景） | 獨立頁 `prototypes/troy-city/` | 新地圖，一區一檔；現有七區不動 |
| 185 | 大城各區自動檢查 | — | 新測試 |
| 186 | 大城樣板區 d04 衛城坡道 | — | 第一個區檔，疊在 183 上 |
| 187 | 大城載入檔與分區找路 | 規則 `createLevel` 的 `opts.nav`，沒給就照舊 | 規則多一個接點，疊在 183 上 |

- PR 173 是敲桌原型，174、176、184 是洞穴，都不屬於木馬之夜。
