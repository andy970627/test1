# 木馬之夜 修正報告（2026-12-06，分支 api/troy-fix-1206，基準 514e7b3）

## 先講結論
- 高、中嚴重度共 20 項：**已修 12 項**，不改 8 項（5 項查證後不成立、3 項要作者決定）。另順手修了 1 項低嚴重度的問題。
- **沒有提交，也沒有跑測試**：這個工作環境裡 `git add`／`git commit` 和 `node` 都要人工核准，自動執行時沒辦法核准。所以改動都還沒提交，留在工作區（4 個檔案），下面「commit」欄全部寫「未提交」。請主對話先跑測試，通過再提交（可以一次提交，或照下表的位置分項提交）。
- 要跑的測試：`node --test prototypes/troy-prologue/audio.test.js prototypes/troy-prologue/calibration.test.js prototypes/troy-prologue/risset.test.js`。risset 的改動在「沒傳 moveAt、校準偏差 0」時結果和原本一模一樣，測試檔也沒有設定 inputOffsetMs 的案例，照理不會影響現有測試；但實際沒跑過。

## 逐項結果（行號是修改後的位置）
| # | 問題 | 結果 | 改在哪 | commit |
|---|---|---|---|---|
| 1 | 錄影換局時共用 `REC.chunks` | 已修：每個 MediaRecorder 用自己的陣列（`mr.__chunks`），`recSave` 只讀自己的；拿掉全域 `REC.chunks` | index.html `recStart`／`recSave` | 未提交 |
| 2 | 主迴圈一出例外就凍結；`g.panic.active` | 已修前半：`requestAnimationFrame(loop)` 移到 loop 開頭。後半不改：risset.js:997 `createLevel` 一定建立 `panic`，4201 行不會出錯 | index.html `loop()` | 未提交 |
| 3 | 結尾「任意鍵跳過」吃到自動重複鍵 | 已修：只認 `!e.repeat && !was`（新按下、之前沒按住的鍵）。推門閂按住 E、走路按住 W 都不會跳過 | index.html keydown（win 那行） | 未提交 |
| 4 | 推門閂按住一直用按下那一刻的相位 | 不改（不成立）：`readInput` 最後 `pend = {}`（index.html 約 3747 行），`actAt` 只在按下那一幀給，之後幾幀 `actT = t`，相位每幀重算 | — | — |
| 5 | claude.ai 試玩頁自動上傳，和「只存本機」的告知矛盾 | 不改（產品決定，見最後一節） | — | — |
| 6 | 換場景不釋放幾何、材質；移除衛兵也不釋放 | 已修：新增 `disposeTree()`，`build()` 重建前釋放舊 world，衛兵移除時也釋放；`matCache` 共用的材質跳過。（`buildLevel` 每局都回傳新物件，所以 build 確實每局重跑） | index.html `disposeTree`、`build`、sync 移除衛兵那行 | 未提交 |
| 7 | 錄影的聲音只接最近 12 個節點 | 不改（不成立）：troy 的 audio.js 只有 `comp` 一個節點接喇叭（audio.js:607），一次性音效都經過它，最新的 comp 一定在清單裡 | — | — |
| 8 | 字卡、校準、腹中「聽」、鏡頭動畫攔下所有按鍵 | 已修：新增 `passKey()`，Tab 與 F1～F12 放行給瀏覽器（遊戲本身仍收不到），其他鍵照舊攔 | index.html 4 個 capture 監聽 | 未提交 |
| 9 | 分頁切走回來規則時間大跳 | 已修：`visibilitychange` 隱藏時，若已開局、遊玩中（play／intro）、沒開字卡或校準，就呼叫 `pause()`（`pause` 本來就會 `actx.suspend()`），回來停在暫停畫面 | index.html blur 監聽之後 | 未提交 |
| 10 | `dispose` 沒停終章風聲、人群，`comp` 沒斷 | 已修：`dispose` 裡停 `story.wind`、`story.crowd`、`hm.glide`，最後 `comp.disconnect()`（確認過 index.html 的 `audio.stop` 會呼叫 `dispose`） | audio.js `dispose` | 未提交 |
| 11 | 60 秒保險計時器沒清除 | 已修前半：id 存進 `CIN.safety`，`cinReset` 清掉（開局都會呼叫 `cinReset`，index.html 3039、5925 行，所以「CIN.done 跨局殘留」那半不成立）。註解「保險 20 秒」改成和程式一致的 60 秒，**數值沒改** | index.html `cinReset`、`showOver` | 未提交 |
| 12 | 結尾倒下的衛兵用 `-=` 累減高度 | 不改（不成立）：同一個 sync 每幀先 `F.up.position.y = …` 重設（約 3854 行），cinFrame 在之後才減，不會累積 | — | — |
| 13 | 期末地圖的暗區不能調亮度、讀不到存好的暗度 | 已修：存好的暗度、`?dark=` 一律套用，`[ ]` 鍵一律註冊，按下當下才檢查 `flashOn()`（順便排除在快問輸入框打字的情況）。按鍵說明與滑桿照舊只在試驗場、`?reveal=1` 顯示 | index.html `flashInit` | 未提交 |
| 14 | 城門進度條、人群聲寫死舊地圖 | 已修：進度條改用 `gateZoneOf(g.level, z)`（看 `exit.kind === 'gate'`）；人群聲、號角位置改從 `level.gate` 算（gate.x1＋3／＋15、z 取中線），原地圖算出來仍是 (63, 15)、(75, 15) | index.html hud；audio.js route 更新 | 未提交 |
| 15 | 紅色閃爍約 4 Hz、沒有減少動態選項 | 不改：使用者 12/05 選「等決定題答完再一起做」（docs/design/2026-12-05-ui-audit.md 第 65 行，commit 514e7b3）。見最後一節 | — | — |
| 16 | 走路起步的合拍判定沒套用校準、沒用按鍵時間 | 已修：畫面層在方向鍵新按下時給 `moveAt`；規則新增 `moveT = moveAt − 校準偏差`（沒給就用幀時間扣偏差），glide 起步、stride 站定起步與圈內都改用它。沒傳 moveAt 時：圈內照舊用 actT、其他用 t，偏差 0 時結果和原本逐位元相同 | risset.js 輸入整理、`actT` 下一行、stride 的 judgeT、起步 stepMasked；index.html keydown、`readInput` | 未提交 |
| 17 | 每 5 秒整包讀出、序列化、寫回 localStorage | 已修（縮小版）：定期存檔時其他局沿用上次序列化好的字串，只序列化目前這一局，不再每 5 秒 parse 整個存檔。開局、結束、快問、手動存檔照舊走完整流程（同時更新快取）。目前這一局本身還是整包序列化，要再降得改存檔格式，沒做 | telemetry.js `persist`／`maybeSave` | 未提交 |
| 18 | localStorage 滿了默默刪最舊的局 | 已修（最小版）：丟局時 `console.warn` 並累計，新增 `api.droppedRuns()` 給頁面讀。**畫面提示還沒做**（算新 UI，見最後一節） | telemetry.js `writeRuns`、api | 未提交 |
| 19 | 蹲用 Alt：Alt+Shift 切輸入法、Firefox 選單 | 不改：keydown 已對 AltLeft／AltRight `preventDefault()`（Firefox 選單已擋）；Alt+Shift 切輸入法是系統層級，網頁擋不了，只能改鍵，屬設計決定 | — | — |
| 20 | 視覺輔助後段自動歸零 | 不改（不成立）：選項面板已有「視覺輔助」下拉選單（`oAid`），可手動設成開，遊玩中改也立刻生效（index.html 約 3962 行）。desync 畫面抖動和減少動態的關係歸第 15 項那批 | — | — |
| 低 | `lag()` 延遲計時器跨局 | 已修（順手）：記下呼叫當下的 `game`，換局就不顯示 | index.html `lag` | 未提交 |

其他低嚴重度項目沒動。

## 要作者決定的事
1. **試玩數據上傳的告知（第 5 項，建議發表前定案）**：在 claude.ai 開試玩頁時會自動上傳每局紀錄（含快問自由填寫的 note、網址參數、環境資訊），但畫面上寫「只存在本機」。三種做法：開場改寫成「會上傳到專題資料庫」；讓玩家勾選同意才上傳；或至少上傳前拿掉 note 欄位。
2. **紅色閃爍約 4.2 次／秒（第 15 項，安全性）**：`huntShouting` 的 `|sin(t/75)|` 超過光敏安全建議的每秒 3 次。目前照 12/05 的選擇延後到決定題之後，但 12/24 要給陌生觀眾玩，建議至少閃爍頻率在發表前降下來（例如改 `t/120`，約每秒 2.6 次）。
3. **蹲的按鍵（第 19 項）**：要不要把 Alt 改成別的鍵（例如 C），或做改鍵設定；改的話規則的提示文字（risset.js 約 86、685 行）要一起改。
4. **存檔空間（第 18 項）**：要不要在畫面上提示「儲存空間快滿，請先匯出」（讀 `Telemetry.droppedRuns()` 就能做），或改成本機只存精簡版。
5. **城門區被追殺時仍能推門閂（低嚴重度）**：要跟其他出口一樣「先甩掉追兵」，還是刻意保留。
6. **需要實機確認**：第 9 項（切分頁會自動暫停）、第 13 項（期末地圖暗區 `[ ]` 鍵有作用）、第 16 項（藍牙耳機校準後起步比較容易合拍）都沒有在瀏覽器實測。

## 第二輪
**先講結論**：低嚴重度 12 項（含上一輪順手修的 `lag()`）：已修 7 項、不改 5 項；新增測試檔 `prototypes/troy-prologue/round2.test.js`，11 個測試。**沒有跑測試、也沒有提交**：這個環境裡 `node`（連 `git diff`）都要人工核准，自動執行時無法核准；全域規則「測試沒全過不提交」，所以改動留在工作區，請主對話跑下面的指令，全過再提交（建議訊息「第二輪：低嚴重度修正與補測試」）。

要跑的測試：`node --test prototypes/troy-prologue/audio.test.js prototypes/troy-prologue/calibration.test.js prototypes/troy-prologue/risset.test.js prototypes/troy-prologue/round2.test.js prototypes/level-editor/core.test.js tools/telemetry/telemetry.test.js`

- 已修｜a3Proxy 每幀遍歷整個場景：點光源清單快取（world 換了、衛兵數變了或每 0.5 秒才重掃），暫存向量重用（index.html `a3Lights`／`a3Proxy`）
- 已修｜規則沒給拍點表時每幀重建：記下試過的規則物件與常數（`tabTried`／`tabTriedT`），沒變就不重試；`setIllusion` 回到現行時清掉（audio.js）
- 已修（部分）｜每幀 DOM 寫入與強制重排：HUD 的區號、區名、屏息字、相位數字沒變就不寫（`setText`）；`labUnder` 只在面板內容（`__ver`）、按鈕列顯示或視窗大小變了才重排。**`shadowBlur` 光暈不改**：換成預畫圖或粗線會改外觀，屬美術決定
- 已修｜全域按鍵沒排除快問／暫停：腹中試驗場的 L 移到快問檢查之後、暫停時不處理；drive 試驗場的數字鍵、`, . K U` 排除快問與暫停。`[ ]` 暗度上一輪已排除快問，暫停時保留（暫停中調亮度是合理用法）
- 已修｜拍帶每幀讀 CSS 變數、監聽器不移除：顏色快取 1 秒；`stop()` 移除 resize 與 matchMedia 監聽（beatstrip.js）
- 已修｜CSV 公式注入：文字欄開頭是 `= + - @`、Tab、換行時前面加 `'`，數字（含負數）照原樣（telemetry.js `csvCell`）。innerHTML 那半**不成立**：index.html 的 msg、hint、failLine 都用 `textContent`／`createElement` 顯示，沒有 innerHTML 帶這些文字
- 已修｜關卡資料完全不檢查：新增 `validateLevel`（zones／walls／shadows 是陣列、衛兵 route 至少一點、暗門出口的區要有 belly），`createLevel` 開頭呼叫，錯誤訊息寫明哪一欄（risset.js，並匯出）。三張既有地圖都符合
- 不改｜「減少動態」只套用部分晃動：和第 15 項同一批，使用者 12/05 選「等決定題答完再一起做」
- 不改｜城門區被追殺仍能推門閂：設計決定（見上一節第 5 點）
- 上一輪已修｜`lag()` 延遲計時器跨局
- 不改（上一輪留下）｜第 17 項目前這一局仍整包序列化：要再降得改存檔格式（每局分開 key），屬資料格式變更，沒做
- 不改（上一輪留下）｜第 18 項存檔快滿的畫面提示：新 UI，作者決定（見上一節第 4 點）
- 新增測試｜`round2.test.js` 11 個：`validateLevel` 4 個（既有地圖通過、route 空、暗門缺 belly、缺陣列欄位）、起步判定 3 個（第 16 項：沒給 moveAt 照舊、校準偏差 120 毫秒、moveAt 在拍上）、CSV 防注入 1 個、存檔丟局計數 1 個（第 18 項）、定期存檔不再解析整個存檔 1 個（第 17 項）、拍帶顏色快取與移除監聽 1 個

### 第二輪需要作者決定
1. `shadowBlur` 衛兵光暈要不要換成預畫圖（效能 vs. 外觀）。
2. 前一節第 1～5 點仍未定案（上傳告知、紅閃頻率、蹲的按鍵、存檔提示、城門被追殺）。
3. 第二輪所有改動都**沒在瀏覽器實測**，特別是 `?art=3` 的代理光源（快取最多晚 0.5 秒反映新增的火源）與試驗場面板下方按鈕列的位置。

## Fable 審查後
（2026-12-06，主對話子代理逐條對原檔確認；測試 `node --test prototypes/troy-prologue/*.test.js` 245 過，另跑 telemetry、level-editor 共 262 過）

- 屬實已修｜1 高 定期存檔用舊快照覆寫：記下上次寫入的整串字串，快取路徑寫入前比對，存檔被別處改過就走完整讀回合併（telemetry.js `maybeSave`、`lastWritten`）；補測試「別處寫進的局不被蓋掉」
- 不屬實｜2 高 `gateZoneOf`、`lockBlocked` 不存在：原檔 index.html 第 594、5810 行都有定義
- 部分屬實已修｜3 高 dispose 中途拋例外：`storyStop` 開頭就擋 null、`story`／`hm` 同一作用域，實際不會拋；仍把兩個 storyStop 各包 try，保證 disconnect 一定執行
- 不屬實（測試）｜4 中 validateLevel 擋掉既有關卡：risset、level-editor、telemetry 測試全過，三張地圖與 demo 皆通過。**未確認**：編輯器本機存的半成品關卡（`LEVEL_LOCAL`）若缺陣列會開不了局，需實機試一次
- 屬實已修｜5 中 flashInit 每次載入都寫 localStorage：沒存過也沒給 `?dark=` 時不呼叫 `flashSetDark`（預設值本來就同為 0.7，亮度不變）
- 屬實已修｜6 中 拍點表失效偵測只比物件參照：鍵加入試聽模式、層數、V4、每圈拍數、層數；`setIllusion` 一律重設，進入試聽模式也會重建（原本進 U 版後改層數不會重建）
- 屬實已修｜7 中 丟局計數膨脹：只有真的寫進去才把這輪丟掉的局數加進去，警告合成一行；全部寫不進去改警告「這一局沒有存到」；補測試
- 屬實已修｜8 中 持續例外每秒 60 次：`loop` 包一層，連續 30 幀出錯自動暫停並提示，只拋前 3 次與每 600 次一次
- 屬實已修｜9 中 暫停中 Esc 觸發跳過導覽：第 1 步「聽」的攔鍵在暫停時不處理
- 不屬實｜10 中 comp 斷開切掉尾音與錄影：`audio.stop()` 只在開新局（`makeAudio`）與回開場（先 `recStop`）時呼叫，過關／失敗流程不呼叫
- 部分已修｜15 中 passKey：Ctrl／Cmd 組合鍵放行。**焦點在按鈕時 Enter／Space 不放行**（滑鼠點過按鈕焦點會留在上面，放行會讓 Space 變成再按一次按鈕），見作者決定
- 部分已修｜16 中 沒有 moveAt 時扣偏差：改成和 `actT` 同慣例不扣；原測試改成給 moveAt，另補「沒 moveAt 不扣」測試。實機所有人起步提早一個 outputLatency 屬手感變更，見作者決定
- 順手修（低）｜13 區名 null 顯示「null」→ 空字串；18 CSV 防注入補 `\n`
- 未處理（低）｜11、12、14、17、19、21、23、24：多為「需看原檔」的推測或覆蓋缺口，不影響功能，留待之後

### Fable 審查後需要作者決定
1. 起步判定（第 16 項）：實機會扣 `outputLatency`，所有玩家起步判定提早約一個輸出延遲（藍牙耳機差最多），要實機試手感。
2. 鍵盤使用者 Tab 到按鈕後按 Enter／Space 要不要觸發按鈕（第 15 項）；要的話需同時處理「滑鼠點完焦點留在按鈕」的情況。
3. 編輯器半成品關卡缺欄位時要擋（現況）還是補預設值（第 4 項）。
