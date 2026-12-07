// 檢查腳本共用的收尾：無頭 Chrome 每次在 %TEMP% 開一個約 100 MB 的設定資料夾（*-prof-*），
// 腳本結束時（正常結束、process.exit、出錯、Ctrl+C）一律先結束整個 Chrome 程序樹，再刪資料夾。
// 用法：import { autoCleanup } from '<repo>/tools/chrome-prof.mjs'; 在 spawn Chrome 之後呼叫 autoCleanup(chrome, prof)
// 12/3：C 槽曾被留下的 66 份資料夾塞滿，才加這支（總控）。
import fs from 'node:fs'; import { execSync } from 'node:child_process';
export function autoCleanup(chrome, prof) {
  let done = false;
  const clean = () => {
    if (done) return; done = true;
    try { if (chrome && chrome.pid && chrome.exitCode == null) execSync(`taskkill /pid ${chrome.pid} /T /F`, { stdio: 'ignore' }); } catch (e) {}
    for (let i = 0; i < 20; i++) {           // Chrome 子程序放掉檔案要一點時間：同步重試約 2 秒
      try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {}
      if (!fs.existsSync(prof)) return;
      const t = Date.now(); while (Date.now() - t < 100) {}
    }
  };
  process.on('exit', clean);
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.on(sig, () => process.exit(130));
  process.on('uncaughtException', e => { console.error(e); process.exit(1); });
  process.on('unhandledRejection', e => { console.error(e); process.exit(1); });
  return clean;
}
