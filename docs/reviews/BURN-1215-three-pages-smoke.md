# BURN-1215 three-pages-smoke：宮門、比箭、岸邊、冥府四頁的瀏覽器冒煙

**結果：環境缺（記憶體不足，瀏覽器沒開）。** 0 錯誤的驗收條件沒有達成，也不能宣稱通過；下面只有「不開瀏覽器就能做」的部分。

## 為什麼沒跑

契約 `.claude/burn.json` 的 `limits.min_free_memory_gb = 1.5`（`vm_stat` 的 free＋speculative，保守算法）。開跑前連續取樣約 4 分鐘：0.15～0.28 GB（inactive 約 4 GB 但依 12/08 審查不算數）。同時有其他背景代理在跑，所以不是一時的尖峰。低於門檻不開 Chromium。

## 已完成的準備（可直接接著跑）

- 打包站台：`bash tools/build-itch.sh` 成功，120 個檔案、`dist/odyssey-series/`（`dist/` 在 .gitignore，不進版控）。three.js 快取用 `prototypes/troy-prologue/vendor/three.min.js`（r128，版控內）複製成 `dist/.cache/three-0.128.0.min.js`，沒有下載任何東西（`build-itch.sh` 缺快取時會 `npm pack` 下載，所以先放了本地副本）。
- Playwright：`~/.local/node-tools/node_modules/playwright` 1.65.2，對應 chromium-1255，`~/Library/Caches/ms-playwright/` 已有；不需安裝。
- 實跑指令（記憶體夠時）：
  ```
  bash tools/build-itch.sh
  NODE_PATH=$HOME/.local/node-tools/node_modules node tools/smoke-full.mjs --root dist/odyssey-series --wait 3 --md /tmp/smoke.md
  ```
  腳本本身就是無頭、`--mute-audio`，頁面逐支依序、跑完關瀏覽器；退出碼 1 代表有頁失敗。它會開 switch.html 上所有 `.html` 連結，四頁都在其中。

## 靜態檢查（沒開瀏覽器，只讀打包後的檔案）

對 `dist/odyssey-series/` 裡這幾頁，解析 `src=`／`href=` 的相對路徑是否存在，並找外部 .js：

| 頁 | 相對引用 | 缺檔 | 外部 .js |
|---|---|---|---|
| odyssey-series/index.html（宮門頁） | 4 | `cave/index.html`（Unity WebGL 建置還沒放進來，`build-itch.sh` 也提醒了；若 smoke 會把它當 404，這就是已知缺口，不是 three.js 問題） | 無 |
| bow-contest/index.html | 4 | 無 | 無 |
| odyssey-series/shore/index.html | 7 | 無 | 無 |
| odyssey-series/underworld/index.html | 8 | 無 | 無 |

三處 three.js 載入順序都是先 `../…/troy-prologue/vendor/three.min.js`、`window.THREE` 不存在才 `document.write` 退到 `lib/three.min.js`；`lib/three.min.js` 與 `vendor/three.min.js` 兩份都在 `dist/` 裡。打包後 cdnjs 網址已被換掉（外部 .js 為 0）。這只證明檔案和引用都在，**沒有證明頁面能在瀏覽器執行、沒有主控台錯誤**。

## 要作者判斷
- 要不要等記憶體寬裕時重跑上面那條指令；結果補在這份報告。
- `odyssey-series/index.html` 對 `cave/index.html` 的連結：smoke 腳本若會點開，會 404；實際是否算失敗要看腳本的頁面清單（它只開 switch.html 上的連結）。
