# 12/08 未收修正（`api/troy-1208`／`api/proto-1208`）現況核對報告（2026-12-23）

對照目標：目前工作樹分支 `claude/gracious-bardeen-vwo4rr`（只讀核對，未執行 shell 與測試指令；凡需實跑確認或未逐行掃全檔的細節均明寫「未確認」）。  
依指示略過 #11（巡邏點）。


> **Claude 覆核（12/23 05:40，進度分支 9a83a81）**：逐項抽查證據行號與程式片段，都對得上。實際試挑 commit：#13、#18 無衝突，兩項一起套上後全套 678 項通過；#9 只在 risset.test.js 檔尾衝突；#12 在 calibration.js、calibration.test.js、risset.js 衝突；#23 在 playtest-report.mjs／.test.js 衝突（缺 #24）。和本文判斷一致。本文由 agy 撰寫、只讀，沒有改任何程式。

## 總表

| 編號 | 主題 | 問題還在嗎 | 建議 | 大小 |
|---|---|---|---|---|
| #9 | 巡邏起疑原因照實際來源記（被看見不再講成沒屏息） | 有 | 收（解測試檔尾行號衝突即可） | 小（2 檔，約 45 行） |
| #12 | 校準離群值改以中位數為中心、上限集中、截斷告知玩家 | 部分 | 改寫（以 12/19 `calib-outlier` 為底整合） | 中（4 檔，約 70–100 行） |
| #13 | 屏息聆聽與 `?lab=flash` 控制列比對不存在的 `'over'` | 有 | 收（2 個 commit 直接挑／微調行號） | 小（4 檔，約 45 行） |
| #18 | 試玩數據問卷送出後的謝詞依版本切換 | 有 | 收（2 個 commit 合併一起挑） | 小（4 檔，約 105 行） |
| #23 | 試玩數據存檔改獨立 live key、安全合併、丟局持久化與顯示 | 有 | 改寫（核心近乎可挑，報告工具需避開 #24 改寫） | 中大（6 檔，約 250–280 行） |

> **共通提醒（字體子集）**：`tools/telemetry/troy-offline.test.js` 會掃描 `make-fonts.py` `SRC` 清單中的所有字（含註解；包含 `troy-prologue/index.html`、`risset.js`、`audio.js`、`calibration.js`、`telemetry.js`）。本輪未執行測試，以下各項新增註解與介面字是否全在現版 `vendor/fonts/` 子集內皆屬「未確認」，實作後務必跑 `node --test tools/telemetry/troy-offline.test.js`。

---

## #9 失敗原因：巡邏起疑時「被看見」被記成「沒屏息」

### 1. 修什麼
巡邏中的衛兵因看見玩家或聽到呼吸而累積疑心時，原本不管有沒有被看見，只要沒屏息且 `p > HIGH_P` 就一律把起疑原因記成 `'breath'`（反之 `p <= HIGH_P` 只被聽到呼吸時又會漏記、退回 `'seen'`）。#9 改為照實際觸發來源記：腳步（`'step'`）照舊優先，其餘有被看見就記 `'seen'`、只被聽到呼吸才記 `'breath'`（不分快慢）。

### 2. 最新版還有沒有這個問題：**有**
- 證據：`prototypes/troy-prologue/risset.js:2644-2656`
  ```js
  } else if (seen || heardBreath) {
    if (q.grace <= 0) q.susp += (p > K.HIGH_P ? K.SUSP_SEEN_HIGH : K.SUSP_SEEN_LOW) * dt;
    if (!pl.breathing && p > K.HIGH_P) why = 'breath';
  }
  ```
  接著第 2652–2655 行在 `q.susp >= 1` 時拿 `why` 去叫 `hintFail(why)`、設 `suspWhy = why || 'seen'` 並呼叫 `makeSuspicious(q, t)`；在預設 `MOVES_MODE = true` 下，`makeSuspicious`（第 1677 行）轉進 `enterCheck(q, t, ..., 'susp')`，第 1714 行立刻執行 `slip(cause === 'susp' ? (suspWhy || 'seen') : cause)`，把錯因塞進 `slipChain[0]`。
- **與 12/22 PR 96 的差異與關聯**：
  - **PR 96** 改的是**被追上抓住那一刻**的三處 `fail(...)` 呼叫（`prototypes/troy-prologue/risset.js:2740, 2781, 2787`）：
    ```js
    if (dist2(q, pl) < K.CATCH_R) { fail((CZ[slipChain[0]] || CZ[huntCause] || CZ.seen) + '，之後被追上、抓住了。', 'caught_' + (huntCause || 'seen')); return g; }
    ```
    它把 `g.failReason` 的前段從只看 `CZ[huntCause]` 改為優先看 `CZ[slipChain[0]]`（與 `fail()` 第 1662 行 `g.failCause = slipChain[0] || fromCode || 'seen'` 對齊），目的是讓被抓說法講「最早的那個失誤」。
  - **#9** 改的是**更上游**：巡邏起疑時到底把什麼代號寫進 `suspWhy` → `slipChain[0]`（以及 `hintFail(why)`）。
  - 兩者不是重複修正，而是**上下游互補**。正因為 PR 96 讓 `g.failReason` 也改讀 `slipChain[0]`，沒收 #9 反而讓錯誤更顯眼：現在 `p > HIGH_P` 站在衛兵前方被看見（距離在貼臉圈 2 公尺外、最大感知半徑 13 公尺內）進查看再被抓時，不只 `g.failCause`／`g.failLine`／`g.failHowLine`／`g.failKind` 會錯報為沒屏息（並把重來聲音演成 `heard`），連 PR 96 剛改好的 `g.failReason` 也會跟著說成「衛兵過來查看時，聽見你的呼吸，之後被追上、抓住了。」
- 另註：12/22 的貼身例外（`index.html:3582` 整關預設 `CONTACT_MODE: 'mix'`、`CONTACT_FACE_R: 2`）只攔截正面 2 公尺內（`risset.js:2524` 直接進追殺、記 `'face'`），超過 2 公尺到 `r(p)`（`p > 0.6` 時為 6.6–13 公尺）仍照走巡邏起疑，一樣會踩到第 2646 行。

### 3. 跟現在的程式衝突在哪
- `prototypes/troy-prologue/risset.js`：目標行從原本的 `:2169` 移到 `:2646`（偏移約 +475 行），但第 2643–2649 行的上下文程式與 diff 完全一致，沒有邏輯衝突。
- `prototypes/troy-prologue/risset.test.js`：檔尾從原本的 `:5012` 移到 `:5422` 之後（中間新增三擊落閂、試驗場搬家、節拍試驗場等測試），直接 `cherry-pick` 在測試檔尾會有上下文衝突。
- 測試相容性：`risset.test.js` 頂端的輔助函式 `solo`、`place`、`K`、`DT` 均仍在原位（`:8-37`）；`createLevel({ startZone: 2, T: { DYNAMIC: false } })` 預設 `CONTACT_MODE = 'off'`、`FEET_MODE = false`、`BACK_EAR_CROUCH = true`（站著時 `backEarMul` 仍回傳 `1`），diff 裡的兩項測試條件推論上仍成立，但實際跑過與否屬**未確認**。

### 4. 建議：**收**（直接挑 `1f45147`，只需解 `risset.test.js` 檔尾上下文衝突）
- 理由：原問題完整存在，與 PR 96 直接互補，實作只改 1 行且邏輯乾淨；不收會讓 PR 96 在「高速被看見」與「低速只被聽到呼吸」兩種情境下都輸出錯誤的第一失誤。
- 補充建議：收進測試時可順手加上 `g.failReason` 斷言（驗證與 PR 96 聯動正確），以及 `CONTACT_MODE: 'mix'` 下在 2.5 公尺（貼臉圈外）被看見的檢核。

### 5. 預估多大
- **改 2 個檔**：`prototypes/troy-prologue/risset.js`、`prototypes/troy-prologue/risset.test.js`。
- **約 45 行**：`risset.js` 改 1 行程式＋2 行註解；`risset.test.js` 補 2 項回歸測試（若加驗 `failReason` 與貼臉圈外案例約多 5–10 行）。
- **要補／跑的測試**：沿用 #9 兩項測試並加測 `g.failReason`；跑 `node --test prototypes/troy-prologue/risset.test.js` 與 `tools/telemetry/troy-offline.test.js`。

---

## #12 校準離群值改以中位數為中心、上限集中成 `INPUT_OFFSET_MAX_MS`、截斷時告知玩家

### 1. 修什麼
(1) `calibration.js` 的離群值剔除原本用絕對值 `|差| > 200 ms`，導致藍牙耳機高延遲時偏晚那一側被單邊截斷（算偏低）或整批剔光變成失敗；#12 改成先取全部差的中位數，離中位數超過 200 ms 才剔除。  
(2) 把 ±150 ms 上限集中成 `risset.js` 的 `INPUT_OFFSET_MAX_MS`，`calibration.js` 與 `inputOffsetSec` 共用同一份，並讓 `estimate` 回傳 `clamped` 讓 `index.html` 在偏差被截斷時告知玩家（一般校準＋腹中校準皆有文案）。

### 2. 最新版還有沒有這個問題：**部分**
- **已被 12/19 另一套修正處理的部分**：
  - `prototypes/troy-prologue/calibration.js:69-80, 92` 已有 12/19 `calib-outlier`：當原本 `|差| <= 200` 有效下數不夠（`!ok`）時，會另外計算全部敲擊的中位數 `m`，若 `|m| > 200` 且落在 `m ± 50 ms`（`STABLE_MS`）內達 ≥ 5 下且 ≥ 3/4（`STABLE_SHARE`），改判 `ok: true`、`tooLarge: true`、`offsetMs` 照舊夾在 ±150。這解決了「延遲 > 200 ms（如 250–260 ms）整批被剔光、靜默失敗」的問題。
- **最新版仍然存在的問題**：
  1. **150–200 ms 邊界延遲的單側截斷偏差還在**：`prototypes/troy-prologue/calibration.js:64-68` 仍先做絕對值截斷：
     ```js
     const d = (t - nearest(beats, t)) * 1000;
     if (Math.abs(d) <= OUTLIER_MS + 1e-9) diffs.push(d);
     ```
     當延遲在 160–195 ms 且抖動 ±50 ms 時，早的那側有 ≥ 5 下落在 ≤ 200 ms 內，於是 `ok` 為 `true`，第 73 行的 `if (!ok ...)` 不會執行，偏晚那側（> 200 ms）仍被單邊丟掉，拉低中位數（對 190 ms 重現資料仍會從 192.5 拉低到 167.5，雖超過 150 都會被夾成 150，但對接近 150 ms 的真實延遲或未來放寬上限時會讓 `offsetMs` 實際偏低）。
  2. **上限 150 ms 仍硬寫在兩處**：
     - `prototypes/troy-prologue/risset.js:641`：`return Math.max(-150, Math.min(150, v)) / 1000;`（第 3130 行匯出清單無 `INPUT_OFFSET_MAX_MS`）。
     - `prototypes/troy-prologue/calibration.js:37`：`const MAX_MS = 150;`。
  3. **偏差被截掉時畫面仍完全沒提醒玩家**：`prototypes/troy-prologue/index.html:4028-4031` 仍固定顯示一般成功訊息，沒讀 `tooLarge` 也沒有 `clamped`：
     ```js
     calibUi(CAL.mode === 'belly' ? '他點點頭。' : '已校準 ' + (o >= 0 ? '+' : '−') + Math.abs(o) + ' 毫秒', CAL.mode === 'belly' ? null : '開始（空白鍵）', false);
     ```
     （`calibration.js:92` 的註解也明寫 `畫面可顯示「延遲過大」；顯示屬畫面工作`，表示畫面端尚未接上。）
  4. **151–200 ms 被夾到 150 ms 時連 `tooLarge` 都沒有**：因為 `tooLarge` 只在 `|m| > 200` 才附帶，延遲 180 ms 被截掉 30 ms 時，規則層完全沒給旗標讓畫面辨識。

### 3. 跟現在的程式衝突在哪
- **`prototypes/troy-prologue/calibration.js`（直接邏輯衝突）**：
  - 現版已加入 `STABLE_MS = 50`、`STABLE_SHARE = 0.75`、`tooLarge` 備援分支（`:39-40, 69-80, 92, 101`）；#12 則改為單段「以中位數為中心 ±200 ms 篩選」並永遠輸出 `clamped` 欄位。
  - **會直接撞壞現版測試的兩點**：
    1. `prototypes/troy-prologue/calibration.test.js:108-116` 的 `calib-outlier：亂敲仍判失敗` 裡有一組 `[230, 290, 215, 270, -250, 205]`，中位數約 222.5 ms，其中 5 筆（205～290）全都落在 `222.5 ± 200` 內；若直接套 #12 的 `±200 ms` 會把這組亂敲判成 `ok: true`，導致現版測試失敗。
    2. `calibration.test.js:61` 用 `assert.deepEqual(e, { offsetMs: 0, spreadMs: null, ok: false, used: 0, medianMs: null, total: 0 })` 檢查空輸入；#12 無條件加 `clamped: false` 會讓該條既有斷言失敗（需決定改測試或比照 `tooLarge` 只在為 `true` 時附帶）。
  - 另外 #12 的 `maxMs()` 在找不到 `RissetRules` 時直接 `throw new Error`；雖 `index.html:685, 691` 先載 `calibration.js` 再載 `risset.js`（lazy lookup 可行）且 Node 下會自動 `require('./risset.js')`，但若有獨立頁只載 `calibration.js`（未確認全 repo 是否還有他頁引用）會拋錯。
- **`prototypes/troy-prologue/calibration.test.js`**：第 80–116 行已新增 `calib-outlier` 測試，且第 82 行已經宣告同名常數 `const BEATS6 = ...`，直接套 #12 diff 第 199 行的 `const BEATS6` 會語法錯誤。
- **`prototypes/troy-prologue/risset.js`**：`inputOffsetSec` 從 `:534` 移到 `:638`，匯出從 `:2501` 移到 `:3130`（中間多了 `failKindOf`），diff 上下文已偏移。
- **`prototypes/troy-prologue/index.html`**：`calibFinish` 從 `:3451` 移到 `:4021`（偏移 +570 行），但函式本體幾乎沒變，無邏輯衝突。

### 4. 建議：**改寫**（以現版 12/19 為底重做，不直接挑 `202d6bc`）
- 理由：不能把 12/19 剛補上的「亂敲防護（`STABLE_MS`／`STABLE_SHARE`）」和 `tooLarge` 契約直接覆蓋掉，但 #12 剩下的三件事都仍有實際價值：
  1. **上限集中**：在 `risset.js` 抽出並匯出 `INPUT_OFFSET_MAX_MS = 150`，`calibration.js` 優先讀 `RissetRules.INPUT_OFFSET_MAX_MS`（讀不到時可退回預設 `150` 或維持顯式報錯，視需求決定）。
  2. **補截斷提示**：`estimate` 補 `clamped`（或讓 `calibDoneText` 同時看 `clamped || tooLarge`），把 #12 的 `calibDoneText(est, belly)` 與延長 `autoMs` 接進 `index.html:4028-4031`，讓一般與腹中校準在被截斷時都明確告知玩家（目前 12/19 留下來的 `tooLarge` 畫面工作也能一次收尾）。
  3. **150–200 ms 單側截斷偏差**：若要一併修掉，需在「以中位數為中心剔除離群」之上保留離散度門檻（例如沿用 `STABLE_MS` 或對大延遲要求低 `spreadMs`），才能同時通過 190 ms 不偏低與 12/19 的亂敲測試；若評估 ±150 上限下影響極小，也可只收前兩項。

### 5. 預估多大
- **改 4 個檔**：`prototypes/troy-prologue/risset.js`、`prototypes/troy-prologue/calibration.js`、`prototypes/troy-prologue/index.html`、`prototypes/troy-prologue/calibration.test.js`。
- **約 70–100 行**（只做上限集中＋`clamped`＋`calibDoneText` 約 65 行；若一併重做離群演算法兼顧 12/19 亂敲測試約 90–100 行）。
- **要補／跑的測試**：`calibration.test.js` 補「上限單一來源」、「180 ms／250 ms 的 `clamped`（並與現有 `tooLarge` 與亂敲測試相容）」、「`calibDoneText` 一般與腹中兩種畫面文案」；跑 `node --test prototypes/troy-prologue/calibration.test.js tools/telemetry/demo-checks.test.js tools/telemetry/troy-offline.test.js`。

---

## #13 被抓時屏息聆聽、試驗場 flash 控制列比對不存在的 `'over'`

### 1. 修什麼
規則 `risset.js` 的 `phase` 只有 `'intro'`／`'play'`／`'fail'`／`'win'`，從沒設過 `'over'`。  
- Commit 1（`64959b0`）：`audio.js` 的 `setListen` 原本條件寫 `s.phase !== 'over'`，永遠成立，導致被抓（`'fail'`）時還按著屏息不會關掉屏息聆聽效果；改成 `s.phase !== 'fail'`。  
- Commit 2（`3046ad4`）：`index.html` 的 `flashFrame` 原本寫 `game.phase !== 'over'`，導致 `?lab=flash` 的暗度控制列在被抓、過關後也不會收起來；改成 `game.phase !== 'fail' && game.phase !== 'win'`，並在 `events.test.js` 加一條全域約定測試防呆。

### 2. 最新版還有沒有這個問題：**有**（兩處皆原樣存在）
- 證據 1（`prototypes/troy-prologue/audio.js:3478`）：
  ```js
  var mv = movesOn(), pl = s.player;
  setListen(!!(mv && pl && pl.breathing && s.phase !== 'over'), now);
  ```
  （備註：12/08 報告指出 `setListen` 全檔僅此一處呼叫；本輪未逐行掃完 `audio.js` 全檔 3653 行，是否另有新增呼叫點屬**未確認**。）
- 證據 2（`prototypes/troy-prologue/index.html:6090`）：
  ```js
  dk.hidden = true;                               // 舊的黑幕不用了（火光也會被蓋暗，規格要火光照舊）
  ctl.hidden = !(LAB === 'flash' && game && game.phase !== 'over');
  ```
- 規則端確認：`prototypes/troy-prologue/risset.js` 實際只會設 `'intro'`（`:1198`）、`'play'`（`:1198, 2880, 2912`）、`'fail'`（`:1659`）、`'win'`（`:2844, 2861`），確實沒有 `'over'`。
- `index.html` 其他區段是否還有別處誤比對 `game.phase`：**未確認**（本輪未逐行掃完 `index.html` 7134 行；收進 `events.test.js` 的 phase 約定測試後跑測試即可自動抓出）。

### 3. 跟現在的程式衝突在哪
- `prototypes/troy-prologue/audio.js`：行號從 `:3380` 移到 `:3478`（偏移 +98 行），前後上下文完全一致，無衝突。
- `prototypes/troy-prologue/audio-batch2.test.js`：檔尾仍在第 138 行，與 diff 上下文逐行一致，**零衝突**。
- `prototypes/troy-prologue/index.html`：`flashFrame` 從 `:5418` 移到 `:6090`（偏移 +672 行），但 `function flashFrame(` 到 `function flashSetDark(`（`:6078-6153`）的結構、相依符號與控制列這一行完全沒變，diff 中 `events.test.js` 切函式進 `vm` 的測試邏輯仍對得上（實際執行結果**未確認**）。
- `prototypes/troy-prologue/events.test.js`：檔尾仍在第 127 行，與 diff 上下文逐行一致，**零衝突**。

### 4. 建議：**收**（直接挑 `64959b0` 與 `3046ad4` 兩個 commit）
- 理由：兩處都是明確的殘留 bug，現版零衝突、改動極小，而且 `events.test.js` 補上的 `game.phase` 約定測試能自動把關 `index.html` 全檔以後不再打錯狀態名。
- 順手可評估的小細節：`audio.js:3478` 若改成 `s.phase !== 'fail' && s.phase !== 'win'`（或 `s.phase === 'play'`），連過關時按著空白鍵也會一併收掉聆聽；若希望直接無痛 cherry-pick，照原 commit `s.phase !== 'fail'` 亦可。

### 5. 預估多大
- **改 4 個檔**：`prototypes/troy-prologue/audio.js`、`prototypes/troy-prologue/audio-batch2.test.js`、`prototypes/troy-prologue/index.html`、`prototypes/troy-prologue/events.test.js`。
- **約 45 行**（兩處實作各改 1 行；兩個測試檔共補 3 項測試約 42 行）。
- **要補／跑的測試**：沿用原 diff 的 3 項測試；跑 `node --test prototypes/troy-prologue/audio-batch2.test.js prototypes/troy-prologue/events.test.js tools/telemetry/troy-offline.test.js`。

---

## #18 試玩數據告知文字（問卷謝詞依版本切換）

### 1. 修什麼
PR #32 已讓開場 `.telPrivacy` 依有沒有資料庫能力（`window.claude.use('db')`）切換「只存本機」或「每局自動上傳」，但問卷送出後的 `#surveyThanks` 仍寫死「只存在這台電腦」，與 `telemetry.js` 會在送出問卷後自動上傳的實際行為矛盾。#18 在木馬之夜與大廳復仇兩頁加上 `TEL_THANKS`，讓 `telNoteSet` 同步切換 `#surveyThanks`（第二個 commit `a4a8a66` 修掉註解裡的缺字「詞」）。

### 2. 最新版還有沒有這個問題：**有**（兩頁皆還在）
- 證據 1（`prototypes/troy-prologue/index.html`）：
  - `:646`：`<p class="thanks" id="surveyThanks" hidden>謝謝！已記下（只存在這台電腦）。</p>`
  - `:2975-2977`：
    ```js
    const TEL_NOTE = { local: '本頁會在你的瀏覽器裡記錄試玩數據，只存在本機，按「匯出」才會產生檔案。不記姓名、帳號或任何個人資料。',
      upload: '本頁會記錄試玩數據，每局結束時自動上傳到這個試玩頁的資料庫，給專題分析用；也可以按「匯出」存成檔案。不記姓名、帳號或任何個人資料。' };
    function telNoteSet(up) { document.querySelectorAll('.telPrivacy').forEach(el => { el.textContent = up ? TEL_NOTE.upload : TEL_NOTE.local; el.dataset.mode = up ? 'upload' : 'local'; }); }
    ```
  - `prototypes/troy-prologue/tel-notice.test.js` 目前不存在。
- 證據 2（`prototypes/vengeance/index.html`）：
  - `:238`：`<p class="dim" id="surveyThanks" hidden>謝謝！已記下（只存在這台電腦）。</p>`
  - `:430-432`：`telNoteSet(up)` 同樣只改 `.telPrivacy`，沒改 `#surveyThanks`。
- 行為確認：`prototypes/telemetry.js:396` 仍在 `survey()` 後呼叫 `sink(api.compact(r))`；兩頁仍在 `window.claude.use('db')` 成立時呼叫 `TEL.setSink(...)`，矛盾照舊存在。

### 3. 跟現在的程式衝突在哪
- `prototypes/troy-prologue/index.html`：`const TEL_NOTE` ～ `const BUILD =` 從 `:2633` 移到 `:2975-2986`（偏移 +342 行），內容完全沒變。
- `prototypes/vengeance/index.html`：`const TEL_NOTE` ～ `const BUILD =` 從 `:428` 移到 `:430-441`（偏移 +2 行），內容完全沒變。
- `prototypes/vengeance/vengeance.test.js`：檔尾仍在第 640 行，上下文完全吻合，**零衝突**。
- `prototypes/troy-prologue/tel-notice.test.js`：新檔，且它切頁面的錨點 `const TEL_NOTE` ～ `const BUILD =` 在現版兩頁都完整保留。
- 關聯檢查：12/22 火把大廳（`feat-lobby.js`）不動 `#surveyThanks`（問卷掛在失敗／勝利／開場的 `.surveySlot`），無衝突。
- **字體子集注意**：必須把 `5f797d8` 與 `a4a8a66` **兩個 commit 一起收**（不可只收第一個），否則註解裡的「詞」字會讓 `tools/telemetry/troy-offline.test.js` 失敗（12/08 當時兩個合起來過了字體檢查；現版子集未實測，屬**未確認**）。

### 4. 建議：**收**（將 `5f797d8` 與 `a4a8a66` 合併一起挑）
- 理由：告知與實際上傳行為不符的問題原樣存在，兩頁幾乎零衝突、範圍小，且附帶完整回歸測試。

### 5. 預估多大
- **改 4 個檔**：`prototypes/troy-prologue/index.html`、新增 `prototypes/troy-prologue/tel-notice.test.js`、`prototypes/vengeance/index.html`、`prototypes/vengeance/vengeance.test.js`。
- **約 105 行**（兩頁實作各改 ~5 行；測試各補 2 項約 93 行）。
- **要補／跑的測試**：沿用原 diff 共 4 項測試；跑 `node --test prototypes/troy-prologue/tel-notice.test.js prototypes/vengeance/vengeance.test.js tools/telemetry/troy-offline.test.js`。

---

## #23 試玩數據存檔（`LIVE_KEY`、`mergeLive`、`droppedRuns` 持久化與顯示，三個 commit）

### 1. 修什麼
把遊玩中每 5 秒的定期存檔從「整串重寫 `odyssey.telemetry.v1`（最多 20 局）」改成只寫進行中這一局到獨立 key（`.live`），並加 `dirty` 旗標（只有新事件／輸入才寫，`tick()` 不設）減少寫入；開局、結束、送出快問時才安全合併 `.live` 進整串存檔並於寫入成功後才刪 `.live`（`mergeLive` 防止刪檔失敗時舊 `.live` 蓋掉已結束的局）。同時把丟局計數（含超過 20 局被截掉的）寫進 `.dropped` 跨頁保留、帶進 `exportJSON`，並在兩款遊戲的存檔數提示與 `playtest-report.mjs` 報告中顯示。

### 2. 最新版還有沒有這個問題：**有**（全部未收）
- 證據 1（`prototypes/telemetry.js`）：
  - `:27-32`：只有 `STORE_KEY`、`DEVICE_KEY`，無 `LIVE_KEY`、`DROP_KEY`。
  - `:253-294`：`droppedRuns` 仍是記憶體變數（重開頁歸零）、`:259` `list = list.slice(-MAX_RUNS)` 超過 20 局被截斷不計數、`:292-293` 定期存檔仍是整串寫入 `STORE_KEY`：
    ```js
    const s = '[' + others.json.concat(JSON.stringify(run)).join(',') + ']';
    try { storage.setItem(STORE_KEY, s); lastWritten = s; } catch (e) { persist(run); }
    ```
  - `:409, 423`：`save()` 無條件整串寫入 `persist(run || lastRun)`；`exportJSON` 未帶 `droppedRuns`。
- 證據 2（遊戲頁存檔數提示）：
  - `prototypes/troy-prologue/index.html:3183-3187` 與 `prototypes/vengeance/index.html:486-490` 的 `telCount()` 都只讀 `TEL.runs().length`，沒讀也沒顯示 `TEL.droppedRuns()`：
    ```js
    let n = 0; try { n = TEL.runs().length; } catch (e) {}
    document.querySelectorAll('.telCount').forEach(el => { el.textContent = n ? `這台電腦已存 ${n} 局（最多 ${TEL.MAX_RUNS} 局）` : '還沒有紀錄'; });
    ```
- 證據 3（試玩報告工具）：
  - `tools/telemetry/playtest-report.mjs:80-100, 113-125, 142-147` 未讀 `J.droppedRuns`，`writeReport` 與 `reportMd` 也沒有丟局警告行。

### 3. 跟現在的程式衝突在哪
- **近乎零衝突的四個檔**：
  - `prototypes/telemetry.js`：現版與三個 commit 的基底只差 2 行行號（如 `:27` vs `:26`、`:249` vs `:248`），程式碼內容完全一致。
  - `prototypes/troy-prologue/round2.test.js`：第 87–106 行多了 12/19 的 `horse-check` 測試（偏移約 +20 行），但 `:180-255` 的存檔測試區段與 diff 上下文完全一致，沒有邏輯衝突。
  - `prototypes/troy-prologue/index.html`：`telCount()` 從 `:2846` 移到 `:3183`（偏移 +337 行），函式內容一字未變。
  - `prototypes/vengeance/index.html`：`telCount()` 從 `:489` 移到 `:486`（偏移 -3 行），函式內容一字未變。
- **有直接衝突的兩個檔（依賴未收的 #24）**：
  - #23 是在 `api/proto-1208` 分支的 **#24**（`bdb32c1`，試玩報告工具 `--run` 與防覆蓋）之後做的，但現版 `claude/gracious-bardeen-vwo4rr` **沒收 #24**。
  - `tools/telemetry/playtest-report.mjs`：
    - 現版 `:118-120` 仍是直接寫 `const dir = `${date}-${who}`` 與 `reportMd(...)`，沒有 #24 的 `reportDir(...)`、`runKey(...)`、`<!-- run: ... -->`。
    - 現版 `:143` 仍是 `runs.filter((x) => x && x.events).sort((a, b) => b.events.length - a.events.length)[0]`，沒有 #24 的 `pickRun(runs, opt('run'))`。
    - 因此 `item-23.diff` 在 `playtest-report.mjs` 的三段 hunk 上下文全都對不上。
  - `tools/telemetry/playtest-report.test.js`：
    - 現版只有 54 行，沒有 #24 的測試與 `mkRun(...)` 輔助函式；`item-23.diff` 的測試掛在 `:98` 後面並直接呼叫 `mkRun(...)`，直接套用會失敗（找不到 `mkRun`）。
- **新功能相容性**：12/22 新增的 `prototypes/troy-prologue/feat-report.js` 走獨立 IndexedDB，只讀 `TD().telemetry.summary()`（`:84`）與 `T.current()`（`:237`），不碰 `localStorage` 存檔結構，無衝突。
- **字體子集注意**：`0449558` 的註解在 12/08 已避開缺字，但後續審查 commit（`dd31451`、`591cbe4`）在 `telemetry.js` 新增的註解與 `console.warn` 用字是否全在現版字體子集內屬**未確認**。

### 4. 建議：**改寫**（核心邏輯照三支 commit 合併套用，`playtest-report.mjs`／`playtest-report.test.js` 對現版重寫）
- 理由：#23 已經過兩輪完整審查（補齊了滿盤保 live、開局版不蓋 live、`tick` 不觸發無謂寫入、刪 live 失敗靠 `mergeLive` 不倒退、放回失敗要 `console.warn` 等邊界），品質成熟且核心檔案零衝突；只需要把 `playtest-report.mjs` 與 `playtest-report.test.js` 拿掉對 #24（`reportDir`／`pickRun`／`mkRun`）的相依、改對現版結構寫進 `droppedRuns`（約 15 行），就能整包乾淨收進進度分支。
- 若近期也有計畫把 #24 一起收進來，先收 #24 再收 #23 可減少一次對 `playtest-report.*` 的改寫。

### 5. 預估多大
- **改 6 個檔**：`prototypes/telemetry.js`、`prototypes/troy-prologue/index.html`、`prototypes/troy-prologue/round2.test.js`、`prototypes/vengeance/index.html`、`tools/telemetry/playtest-report.mjs`、`tools/telemetry/playtest-report.test.js`。
- **約 250–280 行**（`telemetry.js` 約 110 行改動；兩頁 `index.html` 各 3 行；`playtest-report.mjs` 約 8 行；`round2.test.js`＋`playtest-report.test.js` 約 175 行測試）。
- **要補／跑的測試**：
  - `round2.test.js`：保留三支 commit 新增的 8 項測試（live 分離與分頁關閉救回、無新事件不寫、只有 `tick` 不寫、滿盤保 live、live 放回失敗 warn、刪 live 失敗不蓋已結束局、超過 20 局計入 `droppedRuns` 與跨頁／匯出／清除、兩頁 `telCount` 讀 `droppedRuns`），並同步調整原有 2 項定期存檔測試。
  - `playtest-report.test.js`：補 1 項 `droppedRuns` 寫入／不寫入 `summary.md` 的測試（不依賴 #24 的 `mkRun`）。
  - 跑 `node --test prototypes/troy-prologue/round2.test.js tools/telemetry/playtest-report.test.js tools/telemetry/troy-offline.test.js prototypes/vengeance/vengeance.test.js`。
