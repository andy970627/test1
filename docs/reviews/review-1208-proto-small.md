# 審查：api/proto-1208-small（只讀，審查員）

範圍：9e8a079（#19）、abe8ed3（#24）、591cbe4（#23）、報告 afbac25。worktree `~/Projects/api-wt/proto-1208s`，未改檔、未 commit；修前驗證在 scratchpad 的 `git archive` 複本做。

## 全套測試
CI glob：520 項，519 過、1 失敗＝`tools/telemetry/troy-offline.test.js` 字體涵蓋缺「詞」（已知，a4a8a66 不在本分支）。其他全過。新增的字、註解沒有出現新的缺字。

## 合併
`git merge-tree --write-tree origin/api/troy-1208 HEAD`：**不是乾淨合併**。唯一衝突 `prototypes/troy-prologue/round2.test.js`（content）。原因：兩邊都在檔尾追加新測試（origin 側是 #11 的 45 行，本分支是 #23 第二次審查的 45 行），加上 origin 在檔案前段另改了 validateLevel 的一個測試（自動合併成功）。這是檔尾「兩邊都追加」型衝突，解法＝兩段都保留，不涉及邏輯。其餘檔案（index.html、telemetry.js、playtest-report.*、vengeance.*）自動合併無衝突。合併時要手動解這一檔，解完要重跑全套。

## #19（9e8a079）— 通過
- 正常已鎖定：mousedown 在 `if (locked)` 就 return，不碰 drag.relock，行為沒變（每下直接 shootNow）。
- 失敗後重試：lockFailed 且超過 1500ms → lockPointer 送出請求回 true → drag.relock=true → mouseup 不放箭；鎖定成功後 locked 為 true 也不放箭；重試又失敗 → lockFail 重設 lockFailedAt，之後 1500ms 內的點擊 lockPointer 回 false → relock=false → 放箭。測試涵蓋這兩條。
- 不支援 requestPointerLock：回 false 且 lockFailed=true，整場拖曳模式、點一下放箭，沒變。
- 首次鎖定（lockFailed 還是 false）：本來 mouseup 條件就要求 lockFailed，不放箭，沒變。
- 修前失敗：複本還原 index.html 後，兩個新測試都斷言失敗（含「重試又失敗」那個）。
- 小備註（非缺陷）：重試被瀏覽器拒絕時（Chrome 在 Esc 後約 1 秒內拒絕再鎖）那一下點擊既不鎖定也不放箭，玩家要再點一次；這是這條修法的設計取捨，可接受。

## #24（abe8ed3）— 通過，2 項小風險
- 指紋 runPrint 取：結果行（含總時間）、走出木馬行、每區行「名稱＋時間」（切在第一個「，」前，排除基準、被抓次數）、被抓行（切在「（」前，排除座標近似）。我對照 reportMd 的實際格式確認各 regex 抓得到，也確認版本、基準、備註、影片不入指紋。
- 兩局數值相同會不會誤合併：要「結果、總時間、各區時間、每筆被抓的時間與原因」全部在 fmt 精度下相同才合併。真人局幾乎不可能；程式玩家（--demo）是確定性的，同日同代號重跑得到相同指紋，這時合併等於覆蓋成同樣的數據，資訊不會遺失。風險：低。
- 合併時舊資料夾的 summary.md 被整份重寫：舊報告若有人手動加的註解、或當時帶的備註／影片行，新報告沒帶就消失（zones.svg、catches.svg 也重生）。補標籤本身只在檔首加一行註解，不會弄壞格式；資料夾裡 summary.md 以外的檔案不動。建議在文件或 --help 提一句「寫回舊資料夾會重寫 summary.md」。風險：小。
- 沒有「結果」那行或沒有 summary.md 的資料夾 → 不覆蓋、照樣另存、記進 unknown，舊的不動（有測試）。這一側保守，OK。
- 小瑕疵（文字）：unknown 是整個迴圈共用的陣列。若 -1 是認不出的手寫資料夾、-2 才是同一局，會寫回 -2，但報告仍寫「所以這份另存不覆蓋」，說法不精確。只影響說明文字。
- 另一個行為：同一局「開到一半匯出」與「結束後匯出」總時間、結果不同，會被當成不同局另存 -2（舊標籤時代的資料夾才會這樣）；偏保守，不會丟資料。
- 修前失敗：還原 playtest-report.mjs 後，「同一局寫回原資料夾」與「認不出另存並說明」兩個新測試失敗；「別局不覆蓋」本來就過（回歸保護，不算缺陷）。

## #23（591cbe4）— 通過
- mergeLive 條件：整串那一局有 result 而 live 沒有才不採用 live；其餘（整串是開局版本、live 是進度）仍用 live。正常流程檢查：
  - 遊玩中：整串只有開局版本（result:null），live 有進度 → 採用 live，不丟。
  - 正常結束：persist 成功後 removeItem(live)，之後沒有 live 可合併。
  - 結束後 persist 失敗：整串仍是開局版本、live 被放回、兩者都沒有 result → live 採用，記憶體的 lastRun 之後 save() 再寫（上一輪已驗過）。
  - 結束後 removeItem 丟例外：整串有 result、live 沒有 → 不採用 live，修了上一輪指出的問題。
  - 上次沒結束那一局：整串 result:null → live 優先，不倒退（有測試）。
  - 同一局結束後再補問卷（persist(lastRun)）：整串版本帶 result，live 已被刪或同樣不採用，沒有倒退。
- 沒找到會丟掉「該採用的 live」的流程。
- console.warn：live 放不回去時會出聲，文字無字體問題；測試用 console.warn 替換並還原。
- 修前失敗：還原 telemetry.js 後，「放不回去要 warn」「removeItem 失敗不蓋掉已結束版本」兩個新測試斷言失敗；第三個（live 優先）本來就過，是回歸保護。

## 結論
三項都通過；唯一要處理的是合併進 api/troy-1208 時 round2.test.js 的檔尾衝突（保留兩邊、重跑全套）。上述 #24 的小項（重寫 summary.md 會丟手寫註解、「另存說明」措辭）可記下來之後再改，不擋合併。
