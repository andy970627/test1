# 12/08 原型群修正報告（#19、#22、#24、#17）

分支 `api/proto-1208`（從 `api/troy-1208` @ 01d8905 切出）。只修核對（`verify-1208-troy-proto.md`、`-xr.md`）判為「確認」，或「部分」裡確認成立的那幾點。每項都先寫測試、確認會失敗，再修。

## 結果總表

| # | 改了什麼 | 提交 | 測試（修前 → 修後） |
|---|---|---|---|
| 19 vengeance | 滑鼠鎖定失敗後，過 1.5 秒再點畫面就重試，成功就回到鎖定模式（瀏覽器根本不支援鎖定時才整場拖曳）。暫停後太快按繼續：記下 suspend 的 promise，完成後再檢查一次，要是還停著就 resume，音訊時鐘不會停住。 | ee962fc | 新增 5 項，修前 2 項失敗；`node --test prototypes/vengeance/` 42／42 |
| 22 系列存檔 | `series.js` 加 `passed(save, 章)`。洞穴（首頁）、岸邊、冥府、卡呂普索重開舊章時改成唯讀重看，不寫存檔。宮門頁的 `writeSave` 只往前不往回：存檔已經走得更遠時整筆不寫（step 和帳都不覆寫）。 | c77a66c | 新增 7 項，修前 6 項失敗；odyssey-series 25／25、beggar-hall 40／40 |
| 24 試玩報告工具 | 多局匯出檔預設挑最新的一局（`startedAt` 最晚的），以前挑的是事件最多的。兩支工具都加了 `--run latest|第幾局|runId`。同日同代號遇到別局，另存 `-2`、`-3`，不覆蓋；同一局重跑寫回原資料夾（summary.md 第一行用註解記 runId）。 | bdb32c1 | 新增 3 項，修前 3 項失敗；報告與摘要測試 6／6 |
| 17 layer-ride | ① 限幅器後面接補償增益，扣回規格的自動補償（約 −3.4 dB），門檻以下整體增益回到約 0 dB。② `RIDE_BOOST_DB`、`ENTER_KNOCK_GAIN` 從 `||` 改成數字檢查，拉到 0 就是 0。③ 拍子改排進每局一條的匯流排；重來時舊的那條 8 ms 內拉到 0，排程從現在起算，舊局已預排的拍子不會疊進新局。「回前景恢復暫停」不成立，沒有動。 | 67d6f8e | 新增 3 項，修前 3 項失敗；`node --test prototypes/layer-ride/` 28／28 |

`node --check`：四個原型與 tools/telemetry 的 .js／.mjs 全部通過。改過的 HTML，內嵌 script 逐段用 `vm.Script` 編譯檢查，也都通過。

## 已知失敗（不是這次造成的）

`tools/telemetry/troy-offline.test.js` 的「字體涵蓋」失敗：字體子集裡缺「詞」。這是 5f797d8（#18，問卷謝詞改寫）加進來的字，切出點 01d8905 本來就會失敗，我把 #24 的改動暫存起來實測過。要修得重跑 `python -I prototypes/troy-prologue/vendor/make-fonts.py`，那需要網路，這次沒做。#24 自己的測試（playtest-report、playtest-summary）全部通過，所以照樣提交了。

## 限制

- #19、#17 跟音訊有關的部分，只用假的 AudioContext 從程式流程判斷，**沒有實聽**。#17 的補償值是照 Web Audio 規格公式、用硬膝近似推算的（膝部 4 dB 的誤差估計在 0.3 dB 內），實際音量差多少要戴耳機聽過才算數。
- #19 的重試間隔 1.5 秒是估的（Chrome 在 Esc 解鎖後會短暫拒絕重新鎖定），沒有在真的瀏覽器裡量過。
- #22 岸邊、冥府、卡呂普索三頁要載 three.js，沒辦法在 Node 裡整頁跑，只用靜態檢查確認每個寫存檔的地方前面都有 replay 判斷；宮門頁的 `writeSave` 是切出來在 vm 裡實際跑。
- 沒處理的：#17 的耗時少算（`t0` 多加了 rng×CYCLE）不在這次指定範圍內。結局頁輸掉時寫回 `bow` 本來就是設計，沒有動。

---

# 12/08 原型群修正報告・第二批（#20、#23）

同一分支 `api/proto-1208`，接在上一批（488137d）之後。一樣先寫測試、確認會失敗，再修。

## 結果總表

| # | 改了什麼 | 提交 | 測試（修前 → 修後） |
|---|---|---|---|
| 20 three.js 走 CDN | 宮門（beggar-hall）、比箭（bow-contest）、岸邊（odyssey-series/shore）、冥府（odyssey-series/underworld）四頁，比照 bow-risset 改成先載進版控的 `troy-prologue/vendor/three.min.js`，`window.THREE` 不存在才用 `document.write` 退回 cdnjs。 | 5d5c66a | 新增 `prototypes/troy-prologue/vendor-three.test.js` 7 項（vendor 是真檔，加上六頁都是本地優先）。修前 4 項失敗，修後 7／7；beggar-hall、bow-contest、odyssey-series 合計 101／101 |
| 23 telemetry 整串寫入、丟局沒顯示 | ① 遊玩中的定期存檔改寫到 `odyssey.telemetry.v1.live`，只存進行中這一局，不讀也不重寫其他局；整串的 `odyssey.telemetry.v1` 只在開局、結束、快問時寫，寫的時候會把 live 那份收進來再刪掉。② 用 `dirty` 旗標記有沒有變化，沒有新事件就不寫：`save()` 連按、分頁切走都不重寫。③ 分頁被關、沒跑到 endRun 時，下次開頁的 `runs()` 讀得回那一局的進度，下一次整串寫入也會把它收進存檔。④ 丟局計數改存進 `odyssey.telemetry.v1.dropped`，跨頁面保留，`clear()` 歸零；超過 20 局被截掉的也算，以前不算。⑤ 顯示：`exportJSON` 多帶 `droppedRuns`；木馬之夜和復仇的「這台電腦已存 N 局」後面加「已丟掉 d 局最舊的紀錄，請先匯出」；`playtest-report.mjs` 讀匯出檔的 `droppedRuns`，大於 0 就在 summary.md 加一行警告。 | 0449558 | 新增 5 項（round2.test.js 4 項、playtest-report.test.js 1 項），修前 5 項全部失敗。round2 裡兩項舊測試原本直接讀遊玩中的整串存檔，改成用新開的實例 `runs()` 讀，或結束後再讀，要驗的內容沒變。修後 round2、tel-notice、events、vengeance、tools/telemetry 合計 101 項，只有「字體涵蓋」失敗 |

`node --check`：telemetry.js、playtest-report.mjs、兩個改過的測試檔都通過。改過的六個 HTML，內嵌 script 用 `vm.Script` 逐段編譯檢查，也都通過。

全部相關測試一起跑（troy-prologue、vengeance、tools/telemetry、beggar-hall、bow-contest、odyssey-series、bow-risset、layer-ride）：499 項，498 項通過，1 項失敗。

## 已知失敗（不是這次造成的）

還是 `tools/telemetry/troy-offline.test.js` 的「字體涵蓋」，缺的字跟切出點時一樣，只缺「詞」。這項測試也會掃 telemetry.js 和頁面的註解。我第一次寫的註解帶進了子集裡沒有的兩個字，讓缺字變成 3 個，已經改用子集裡有的字，現在又回到只缺「詞」。

## 限制與注意

- #20：只做了靜態檢查（第一個 three.js 是本地檔、路徑指得到 vendor、有 CDN 退路），沒有在瀏覽器裡實際開這四頁。`tools/build-itch.mjs` 會把 CDN 網址換成 `lib/three.min.js`，這四頁現在只剩退路字串裡有 CDN 網址，處理方式和 bow-risset 一樣。
- #23：live 存檔只有一個 key。同時開兩個分頁玩時，兩邊的定期存檔會互相蓋掉，只影響「分頁被關時救回最後進度」這件事；每一局開局和結束時的整串寫入會先讀回再合併，不會丟局。
- #23：localStorage 的容量是整個網域共用，live 那份會佔掉一局的空間。寫不進 live 時，退回整串寫入：先刪掉 live、丟掉最舊的局再試，丟掉的局照樣計數。
- 「清單」那邊（`playtest-2026-11-28.html`）不讀試玩數據，所以丟局數只顯示在遊戲頁的存檔數提示和試玩報告，沒有加到清單上。
