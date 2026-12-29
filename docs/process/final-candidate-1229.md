# 1月8日最終候選版：接手筆記（12月29日 15:12 停下，等使用者說續做）
- **做到哪**：`thread/final-candidate-1229`＝班展版（PR 194）＋直溝石柱（PR 175）；`feat-basics.js` 只載入一次；新增 `?pack=jan8`、`jan8.html`；展場行為改成可分項開（`booth=idle,next,keys,ask,wake`，候選版只開 keys、ask、wake）。
- **測試**：Node 798 項，797 過、1 失敗：`troy-links.js` 新加的 jan8 那題不合「待試清單」的格式檢查。整關、班展檢查還沒跑。
- **下一步**：修那一題 → 跑整關與 `tools/expo-check.mjs` → 比較加石柱前後畫面速度 → 試算和進度分支合併的衝突 → 開草稿 PR 標「候選」，並列出展場行為請使用者決定。
