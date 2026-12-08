# 各專案自行派工 第 1 階段（木馬之夜試行，12/08）

分支：`api/burn-contract-1208`。只進分支，沒有合併。

## 做了什麼
- `tools/burn/burn-status.mjs`（node 內建模組，不依賴 `~/.claude`）：讀 `.claude/burn.json`、`.claude/burn-queue.json`，判斷環境後印最多 6 行摘要。
  - 環境：`CLAUDE_CODE_REMOTE=true` 視為雲端（依據：官方文件 code.claude.com/docs/en/cloud-environments.md 的 SessionStart 範例用這個變數判斷雲端）；darwin→Mac、win32→恩PC；其他平台且家目錄下沒有 `~/.claude/orchestration` 也視為雲端（保守備案）；`BURN_ENV` 可手動指定。
  - 可認領＝grade A／B、status `runnable`、machine 是這台或 `any`、沒有人認領（認領超過 2 小時視為放棄）。`candidate` 另列「待總控挑」數量。
  - 列項目時顯示 `模型/effort`；項目缺欄位用契約 `defaults`（依 grade），契約也沒有就用內建預設。
  - 陷阱：契約 `top_traps`（短句或 knowledge id），沒有就取 `environment.knowledge` 前 3 條。
  - 用量：`~/.claude/orchestration/usage-snapshot.json` 存在才印（第 2 階段才會產生），超過 30 分鐘標「舊」。
  - 缺檔、壞 JSON、其他例外都只印一行、結束碼 0。
- `tools/burn/burn-status.test.js`：12 項（各環境過濾、已認領與過期認領、C 項計數、model/effort 預設、陷阱、快照新舊、缺檔、壞 JSON、真契約輸出長度）。
- `.github/workflows/ci.yml`：node --test 只加 `tools/burn/*.test.js`。
- `.claude/settings.json`：加 SessionStart hook（matcher `startup|resume|clear|compact`，timeout 15 秒），保留原本的 Stop（zh-check）。
- 契約加 `defaults`、`top_traps`，測試指令加 tools/burn；佇列每項加 `model`、`effort`（依 dispatch-work「思考程度與模型應變」起始配置）。
- `CLAUDE.md`「背景用量」段補：摘要說明、認領規則、C 項交給寫的角色、審查摘要放 `docs/reviews/`、怎麼關掉。

## 驗證
- `node --test tools/burn/*.test.js`：12 項全過。
- CI 全套（含 tools/burn）：543 項全過（原 531＋12），Mac、Node v26。
- 字體涵蓋測試只掃 `prototypes/troy-prologue/vendor/make-fonts.py` 的 SRC 與 index.html 引用的檔，不掃 tools/burn，新字串不受字體子集限制。

## 實際輸出（Mac，12/08）
```
【背景派工】木馬之夜｜這台：Mac｜可認領 A×0、B×0（另有 20 項待總控挑）
先做：目前沒有可認領的項目（佇列 status 要是 runnable 才算）
等作者判斷：C×24（只列不做，交給寫的角色）
要換機器：pc 項目 9 項要回恩PC
陷阱：1) 字體涵蓋：新字不在 vendor/fonts 子集就讓測試紅（font-coverage） 2) 期末地圖過關率 36/40 剛好卡門檻，碰關卡或速度就停、列 C（balance-threshold） 3) Mac 沒有 Unity、Electron，Unity 驗證回恩PC 或手動 CI（mac-no-unity）
```
共 571 字元，遠低於 10,000。目前沒有 `runnable` 項目，所以可認領是 0；總控把項目改成 `runnable` 後才會列出。快照檔還不存在，所以沒有用量那行。

## 怎麼關掉 hook
- 整個專案：刪掉 `.claude/settings.json` 的 `SessionStart` 那一段（Stop 的 zh-check 要留）。
- 只關自己：在 `.claude/settings.local.json` 設 `"disableAllHooks": true`（會連 zh-check 一起關），或用 `/hooks` 檢視。

## 待驗證
- **雲端是否執行 repo hook**：官方文件寫 Anthropic 託管環境會跑 repo 的 hook，但只限「不在 project 工作串裡」；Claude Projects 的工作串會不會跑 repo 的 `.claude/settings.json`，文件寫法看起來是不會，要實測。木馬之夜的工作串在 Projects 裡，若不跑，就要靠 CLAUDE.md 這段叫工作串自己執行 `node tools/burn/burn-status.mjs`。
- 恩PC（win32）實跑：`$CLAUDE_PROJECT_DIR` 在 Windows hook 指令中的展開還沒實測。
- 子代理會不會觸發 SessionStart：文件沒寫，不依賴。
- 用量快照的格式（第 2 階段）：腳本目前接受 `{updated_at, rate_limits:{five_hour:{used_percentage}, seven_day:{used_percentage}}}`，第 2 階段寫快照時照這個格式，或改腳本。

## 12/08 夜試跑紀錄（glossary-terms）
- 流程：標 18 項 runnable（5cd5203）→ 認領 glossary-terms（f7d3174）→ Sonnet/low 子代理寫稿、用量總控審查 → 交卷改 review（e098fa7）。
- 卡點與處理：
  1. **分析檔在別的分支**：第 6 區量測 `docs/reviews/troy-zone6-1208.md` 只在 `api/troy-1208`（ea5fb1e），契約分支沒有。契約分支要讀別的分支的檔時，用 `git fetch origin && git show origin/<分支>:<路徑>`，不要切分支或另開 worktree。
  2. **A 項看不到**：「先做」原本只照佇列順序，前 3 項都是 B。已改成 A 先於 B、同等級照佇列順序（有測試）。
  3. **認領時的 status 沒寫清楚**：CLAUDE.md、契約 `claim`、佇列說明補上「認領改 running、交卷改 review」；running 超過 2 小時沒推，摘要列成「逾時認領」（有測試）。
  4. **A 整理類用量偏高**：glossary-terms 這種小稿，子代理一項約 12.7 萬 token（5 次工具呼叫、30 秒）。主因推測是子代理一啟動就載入全域規則與專案 CLAUDE.md，固定成本占大半，實際工作很少。建議之後這類小稿改派 agy，或在同一個子代理內連做多項（用 SendMessage 接下一項），把啟動成本攤掉。
