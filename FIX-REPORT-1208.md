# 修正報告 2026-12-08（api/troy-1208）

從開發線 `claude/gracious-bardeen-vwo4rr` 的 2e166b1 切出。核對報告看的是 a186d2f，之後開發線多了 PR #29、#32、#33（以及 origin 上更新的 #35～#37，只動報告、聲音工具與素材，不碰這三項）。開工前逐項確認：#21、#9 原樣還在；#18 的開場告知已被 PR #32 改成依版本換字，只剩問卷謝詞沒跟著換。

## 測試總結

| 範圍 | 修前（2e166b1） | 修後 |
|---|---|---|
| `node --test prototypes/troy-prologue/` | 258 項全過（新測試還沒加） | 273／273 通過 |
| `node --test prototypes/vengeance/` | 35 項全過 | 37／37 通過 |
| `node --check` | — | risset.js、vengeance.js、telemetry.js，以及三個 HTML 抽出的 9 段內嵌腳本，全部通過 |

沒開瀏覽器（可用記憶體約 5.6 GB，但三項都能用 node 測到，不需要）。

## #21 試玩清單「複製結果」拋錯 — 提交 59801cc

- 改了什麼：`prototypes/playtest-2026-11-28.html` 的 `ITEM_CAT` 補上 `beatkey`、`backear`、`art3`，三項都是開試驗場或遊戲實際玩，歸 `game`。`catOf` 查不到分類時退回 `'game'`，新項目忘了登記也不會讓 `CAT[undefined].split` 拋錯。
- 測試：新增 `prototypes/troy-prologue/playtest-sheet.test.js`（把頁面裡 LAYERS～catOf 那段切出來在 vm 跑）。4 項測試：每題都查得到分類、每個項目都有登記、未知 id 給預設、三項分類正確。修前 0／4，修後 4／4。

## #9 失敗畫面講錯原因 — 提交 1f45147

- 改了什麼：`prototypes/troy-prologue/risset.js` 巡邏分支（約 :2170）。原本 `if (!pl.breathing && p > HIGH_P) why = 'breath'` 不管有沒有被看見，改成 `if (!why) why = seen ? 'seen' : 'breath'`：被看見記 seen（屏息也沒用），只被聽到呼吸才記 breath，不分快慢；腳步（step）照舊優先。
- 測試：`risset.test.js` 檔尾加兩項。快的時候站在衛兵正前方被看見：修前記成 `breath`，修後 `seen`。慢的時候躲在背後只被聽到呼吸：修前記成 `seen`，修後 `breath`。兩項都檢查 `failLine` 跟著對。修前 0／2，修後 2／2。
- 行為差異：快的時候被看見，不再觸發屏息的暗示階梯（hintFail('breath')）；慢的時候被聽到呼吸會觸發。

## #18 告知「只存在本機」卻會上傳 — 提交 5f797d8

- 現況：PR #32（dc7ba04）已讓開場的 `.telPrivacy` 依版本換字。claude.ai 試玩頁寫「每局結束時自動上傳到這個試玩頁的資料庫」，本機和 itch.io 版不上傳，照舊寫只存本機。兩種都屬實，所以沒有改成一律寫會上傳（那樣本機版反而不屬實）。
- 剩下的矛盾：問卷送出後的謝詞固定寫「謝謝！已記下（只存在這台電腦）。」，但 claude.ai 上問卷答案會跟著這局上傳（telemetry.js 的 survey 會呼叫 sink）。
- 改了什麼：`prototypes/vengeance/index.html`、`prototypes/troy-prologue/index.html` 加 `TEL_THANKS`，`telNoteSet` 同時換謝詞。會上傳時寫「謝謝！已記下，會連同這局紀錄一起上傳。」，不上傳照舊。只改文字，上傳行為不變。
- 測試：`vengeance.test.js` 檔尾、新增 `troy-prologue/tel-notice.test.js`，各 2 項，把 HTML 裡 TEL_NOTE～自動上傳那段切出來，配假的 document 與 window.claude 跑。會上傳的版本：告知和謝詞都要寫上傳、不能寫只存。不上傳的版本：要寫只存本機。修前各 1 項失敗（謝詞），修後全過。
- 沒動的：troy `index.html:521`「只在你的瀏覽器播放，不會上傳」講的是玩家自備音檔，屬實。HTML 裡寫死的預設字還是本機版，載入時 JS 會依版本換掉。

---

# 第二批：#11、#12、#13（同分支，接在 01d8905 之後）

## 測試總結（第二批）

| 範圍 | 修前（01d8905） | 修後（64959b0） |
|---|---|---|
| `node --test prototypes/troy-prologue/` | 273 項全過（新測試還沒加） | 282／282 通過 |
| `node --test tools/telemetry/` | 23／24：字體涵蓋測試失敗（見下面「順手修」） | 24／24 通過 |
| `node --check` | — | risset.js、calibration.js、audio.js、level-troy-final.js，以及 troy `index.html` 抽出的全部內嵌腳本，都通過 |

每項都是先寫測試、確認失敗，再改程式。三項測試全過才提交。

## #11 期末地圖巡邏卡住、validateLevel 漏檢查 — 提交 eeec722

- 改了什麼：
  - `level-troy-final.js`：g5b 南端 (63.5, 27) → (63.5, 26.5)，原本壓在「木箱」角上。g6a 整條 z 16 → z 17.2（x 69～76 不變），原本東端 (76, 16) 在「倒下的車」裡面。兩人以前走到 wp 1 就永久卡住（重現腳本：g5b 停在 63.50, 26.70；g6a 停在 74.20, 16.00）。
  - `risset.js` 的 `validateLevel`：① 巡邏點離牆或掩體不到 `BODY_R`（0.3 公尺）就報錯，會寫出衛兵、第幾點、哪道牆；② `guards` 一定要是陣列（沒有衛兵寫 `[]`）；③ 至少兩區。三種情況以前都放行，接著 `createLevel` 拋 TypeError。`createLevel` 把這局的 `K` 傳進去，`opts.T.BODY_R` 覆寫也照算。
  - 只檢查點，不檢查點和點之間的線段：短版地圖的 g3b 有一段斜線擦過「石階」角，實際模擬 60 秒會沿牆滑過去，不會卡住。查線段會把它誤判成錯。
- 測試：`round2.test.js` 加 4 項（缺 guards、只有一區、巡邏點壓牆、期末地圖每名巡邏衛兵 60 秒內走遍所有點）。原本的「guards 可省略」改成「缺 guards 要報錯」，因為省略時 createLevel 本來就會崩潰。修前 5 項失敗，修後全過。
- **要作者知道的平衡變化**：g6a 以前卡在東邊不動，等於站崗，程式玩家的過關率是照「卡住的 g6a」量的。現在他真的會來回走到 x 69，靠近程式玩家走的 x 67 那條路，第 6 區變難。
  - `risset.test.js` 的期末地圖程式玩家測試（40 局，門檻 36）：修前 39 局，修後 **36 局，剛好壓在門檻上**。
  - 200 局：修前約 95.5%（測試註解寫的），修後 89%（178／200）。
  - 試過其他位置（40 局）：留在 z 16、只縮到 x 69～74 是 31 局（不過門檻）；縮成 x 73～74 有 39 局，但只走 1 公尺，等於又變回站崗，所以沒選。最後選 z 17.2，保留原設計「後街中段東西巡」的整段 x 69～76。
  - 測試註解寫「掉到 90% 以下代表整關明顯變難，要回頭看」，200 局 89% 正好碰到這條線。要不要調第 6 區（衛兵路線、程式玩家路線或影子），請作者決定。

## #12 校準離群值與上限 — 提交 202d6bc

- 改了什麼：
  - `calibration.js`：先取所有差的中位數，離中位數超過 200 毫秒的才剔除，剩下的再取一次中位數。以前是「|差| > 200」直接剔除，延遲大的時候偏晚那一側被剔掉。
  - 上限 150 只寫一處：`risset.js` 的 `INPUT_OFFSET_MAX_MS`（有匯出）。`inputOffsetSec`、`calibration.js` 的 `MAX_MS` 與 `apply`、測試都讀它。`calibration.js` 用到時才去讀 `RissetRules`（瀏覽器全域，Node 用 require），index.html 先載 calibration.js 再載 risset.js 也沒問題。
  - `estimate` 多回傳 `clamped`：成功而且中位數超過上限時是 true。
  - `index.html` 加 `calibDoneText(est, belly)`，沿用原本那句話的位置：一般校準寫「已校準 +150 毫秒（量到 +255，超過上限，只補到這裡）」，畫面多停 1.6 秒。腹中校準是劇情畫面，不放數字，改成「他點點頭。但這副耳機慢得太多，只能補上一部分。」。沒截掉時兩種都和以前一字不差。
- 測試：`calibration.test.js` 加 4 項，另把 4 項舊測試改成讀常數，或換成以中位數為準的資料（舊資料 +230 離中位數 40 只有 190，新規則不算離群）。重現資料（拍距 0.6 秒、抖動 ±50）：延遲 190 毫秒以前算成 167.5，現在 20 下全收，中位數 192.5（＝190＋這組抖動的中位數 2.5）。延遲 260 毫秒以前 ok:false、offset 0，現在 ok，中位數 255，偏差補到 150，clamped 為 true。修前 8 項失敗，修後 14／14。
- 限制：延遲超過半個拍距（0.6 秒拍距就是 300 毫秒）時，最近的拍會變成下一拍，這是量法本身的極限，這次沒動。

## #13 'over' 改 'fail' — 提交 64959b0

- 呼叫點：`setListen` 只在 `audio.js:3383` 被呼叫一次。規則的 `phase` 只會是 play、fail、win，全檔沒有 'over'。改成 `s.phase !== 'fail'` 之後，被抓時就算還按著屏息，聆聽也會關掉。
- 測試：`audio-batch2.test.js` 加 1 項（假 AudioContext，看 listen 紀錄：play 時打開、fail 時關掉），並確認 risset.js 只設 'fail'、沒有 'over'。修前失敗，修後通過。
- 沒動的：`index.html:5421` 試驗場 `?lab=flash` 的控制列也寫 `game.phase !== 'over'`，一樣永遠成立，只影響試驗場被抓時控制列還在。不在這次範圍，要改再說。`g.retry` 沒重設 freeze 等欄位，這次也沒做。

## 順手修：字體涵蓋測試 — 提交 a4a8a66

- 第一批 #18 在 troy `index.html` 的註解裡寫了「謝詞」，「詞」不在 vendor/fonts 的字體子集裡，`tools/telemetry/demo-checks.test.js` 的字體涵蓋測試因此失敗（第一批只跑了 troy-prologue，沒跑到這支）。只改註解用字，沒重做字體（重做要上網）。
- 第二批寫註解時也碰到兩次（「拘」「誰」），都已經換字，最後 24／24 通過。

## 補修：試驗場 flash 控制列的 'over' — 提交 3046ad4

- 改了什麼：`index.html` 的 `flashFrame`（約 5421 行）原本寫 `game.phase !== 'over'`，和 #13 同一個錯：規則的 phase 只有 intro、play、fail、win，這個條件永遠成立，`?lab=flash` 的暗度控制列在被抓、過關後也不會收起來。改成不是 fail 也不是 win 才顯示。過關也一起收，因為那時光圈畫面已經關掉，控制列沒有作用；開場（intro）照舊顯示，可以先調暗度。
- 測試：`events.test.js` 加 2 項。一是約定測試：`index.html` 裡比對的 `game.phase` 都要是規則真的會設的值，以後再打錯也會擋下。二是把 `flashFrame` 切出來在 vm 跑，play／intro 顯示、fail／win 收起來。修前這 2 項失敗，修後全部 490／490 通過（含字體涵蓋）。
