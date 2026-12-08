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
