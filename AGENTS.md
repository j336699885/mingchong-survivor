# 鳴蟲倖存者：夏夜大合奏 — Antigravity 專案開發指引

本文件提供 Antigravity 在任何新對話或接續對話開啟本資料夾時，立即掌握專案架構、規範、測試與部署流程。

## 專案概覽
- **名稱**：鳴蟲倖存者：夏夜大合奏（彰化縣平和國民小學製作，廣達《游於藝》鳴蟲展延伸教育遊戲）
- **線上版本**：`https://j336699885.github.io/mingchong-survivor/`（GitHub Pages，`main` 分支）
- **雲端後端**：Google Sheets + Google Apps Script（原始碼位於 `cloud/google-apps-script.gs`，部署 `/exec` 網址設定於 `js/cloud-config.js`）
- **本機伺服器（選配）**：`npm start`（執行 `server/index.js` 與 SQLite `server/db.js`）

## 核心技術規範
1. **零外部相依・離線即玩**：前端純 HTML / CSS / Vanilla JS（IIFE 掛載於 `window.MCS`），禁止在瀏覽器端引入外部 CDN、npm 執行期套件或 `type="module"`，確保雙擊 `index.html` 即可離線遊玩。
2. **快取版本更新**：修改 `css/style.css` 或 `js/*.js` 後，記得同步更新 `index.html` 引用處的 `?v=...` 查詢參數。
3. **絕對不可刪除檔案**：遵循全域規則，除非使用者明確同意，否則不執行任何刪除檔案操作。
4. **Google Apps Script 同步提醒**：若有修改 `cloud/google-apps-script.gs`，推送 GitHub 後仍需提醒使用者到 Google 試算表 Apps Script 貼上覆蓋並「管理部署作業 → 建立新版本」。

## 主要模組與資料結構不變量
- `js/data.js` (`MCS.Data`)：
  - 28 位角色（8 位 `band` + 20 位 `champion`）、14 種武器與金色進化、8 種被動、6 項永久強化、10 項成就、5 篇百科主題、10 題問答（`QUIZZES` 維持 10 題）、每日任務池（`DAILY_MISSIONS`）、問答里程碑與連戰闖關（`QUIZ_MILESTONES`、`QUIZ_CHALLENGE_TIERS`）。
- `js/storage.js` (`MCS.Storage`)：
  - 多帳號隔離存檔、精簡裝備編碼、每日任務跨日重置（`getDayKey`）與全勤禮包、圖鑑問答闖關獎勵。
  - **裝備規則**：7 部位、5 稀有度（N/R/SR/SSR/UR）、強化上限 `+10`、背包上限 `1000`；獲得更高級裝備會自動穿上（同級／較低級不替換），已穿戴裝備鎖定不可脫下、不可降級替換、不可分解。
- `js/auth.js` (`MCS.Auth`) / `server/index.js` / `server/db.js`：
  - 支援 5 位數班級座號與管理員帳號（統一密碼 `0000`），管理員不計入排行榜；雲端同步支援 `forceResetAt` 強制重設機制。
- `index.html` / `css/style.css` / `js/ui.js`：
  - `.screen` 使用 `align-items: flex-start` 搭配 `.menu-shell { margin: auto 0 }`，確保頂端 `#account-bar` 不被垂直置中裁切。
  - `index.html` 內所有被 `js/auth.js`、`js/ui.js`、`js/main.js` 以 `$('id')` 或 `getElementById('id')` 存取的 ID 必須存在於靜態 HTML 中。

## 驗證與測試指令（修改後必跑）
```powershell
node --no-warnings tests/verify.mjs
node --no-warnings tests/auth.test.mjs
```
若修改了 `cloud/google-apps-script.gs`，另外執行語法檢查：
```powershell
node -e "const fs=require('fs'),vm=require('vm');new vm.Script(fs.readFileSync('cloud/google-apps-script.gs','utf8'));console.log('GAS_SYNTAX_OK');"
```
