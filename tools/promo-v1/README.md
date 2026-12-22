# 宣傳片 V1 錄影台（12/22）

一格一格算的錄影：`performance.now`、音訊時鐘、`requestAnimationFrame`、`setTimeout` 全部換成同一個虛擬時鐘，畫面多慢都不會頓格。輸出 1080p、30 fps、無聲、無字。規則和畫面都是遊戲本身，只有「從哪裡開始站、往哪走」是腳本排的。

- `shots.cjs`：每個鏡頭的起點、走法、鏡位（`c*` 開場鏡位、`s*` 遊玩、`i*` 快剪用）。
- `scout.cjs`：`NODE_PATH=$(npm root -g) node scout.cjs s08`，低解析度抽 8 格拼成一張，先看構圖。
- `rec.cjs`：`NODE_PATH=$(npm root -g) node rec.cjs s08`，正式錄，輸出在目前資料夾的 `clip/`。
- 腳本把輸出寫在目前資料夾，請在 repo 外的暫存資料夾執行；影片不進 repo。
