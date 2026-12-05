# 記憶翻牌現況基線

程式基準 `2451479`，2026-12-05 建立基線；2026-12-06 在分支 `yanchen184/openspec-memory-battle-baseline` 修正。

**HEAD 已可建置並打開，本地、AI、線上（repo 內 server）三種模式都能玩到結算並存戰績，線上支援房號加入與斷線重連。正式環境仍是 404，未部署。**

## 來源與部署

| 項目 | 結果 |
|---|---|
| 歸屬 | `yanchen184/memory-battle`，尊上帳號下的私有 repo，非 fork。commit 作者都是「Claude Code」，無法從作者欄確認是誰主導開發 |
| 線上前端 | `https://yanchen184.github.io/memory-battle/` 回 404 |
| 最後成功部署 | `ec62b21`（2026-02-09）；之後 `6a67160`、`2451479` 部署失敗 |
| 前端指向的後端 | `love-letter-server`（Game Hub），`/health` 回 404「Application not found」 |
| 舊的獨立後端 | `memory-battle-server`，`/health` 回 404；`index.js` 內容與 repo 內 `server/index.js` 相同（忽略行尾） |
| 遊戲入口站 | `game-portal` 的 `src/data/games.js` 沒有這款遊戲 |

Hub 的 Railway 開關機排程已停用，2026-04-22 至 04-25 查到的 8 次執行都失敗。log 已過期，原因無法確認。

## 規則與版本差異

共同規則：翻兩張，相同得 1 分續翻，不同換人；每回合 30 秒；配完後高分者勝，同分平手。

| 項目 | repo 內 server | Game Hub（只讀碼） |
|---|---|---|
| 未翻開的牌 | 不送出牌面 | 送出全部牌面，玩家可從網路訊息看到 |
| 配對者欄位 | 沒有 `matchedBy` | 有 |
| 輸入房號加入 | 2026-12-06 起支援私人房與錯誤回應（SRV-7） | 當成配對代碼，兩人輸入同一字串會彼此配對，但進不了畫面上的房間 |
| 斷線重連 | 2026-12-06 起 30 秒寬限期 + reconnectToken（SRV-6、SRV-10、SRV-11） | 後端有 30 秒重連，前端沒有使用 |

版本標示不一致：選單 v3.0.0、大廳 v2.0.0、`package.json` 0.0.0、`server/package.json` 1.0.0、`server/index.js` 1.1.0。

既有文件與現況不符：

- `README.md` 的線上網址是 404，列出的 `JOIN_ROOM`、`START_GAME` 目前沒有使用。
- `RAILWAY-DEPLOY.md` 寫前端連 `memory-battle-server`，程式實際連 Game Hub。
- `TEST-REPORT.md` 寫全部通過，但 repo 原本沒有可重跑的測試。

## 驗證結果

2026-12-06，分支 HEAD：

| 檢查 | 結果 |
|---|---|
| OpenSpec 嚴格驗證 | ✅ 5 份通過 |
| `npx tsc -b` | ✅ 0 錯誤 |
| `npm test` | ✅ 41 條通過 |
| `npm run test:e2e` | ✅ 5 條通過（HEAD 正式建置 + 本機 server，含手機 390×844） |
| `npm run build` | ✅ 成功；`src/index.css:6` 的 Google Fonts `@import` 排在 `@tailwind` 之後，建置警告該行被忽略（既有問題，未改） |
| `npx eslint .` | ✅ 0 錯誤、3 個既有警告 |
| `npm audit --omit=dev` | ❌ 3 個弱點（1 高、2 中），來自 react-router-dom 6.x 依賴的 `@remix-run/router`；只有升到 7.x 才修，屬破壞性升級，未改 |

原基線的 8 個缺口都已修正，對應測試改為斷言正確行為：

| # | 缺口 | 測試 |
|---|---|---|
| 1 | HEAD 打不開、無法建置 | UI-1、`npm run build` |
| 2 | 三種模式不存戰績；玩家 2 獲勝記錯人 | HIS-2、HIS-3、UI-2～UI-4 |
| 3 | 判定前剛好逾時算錯分或換兩次人 | LOC-8、LOC-9、SRV-12 |
| 4 | 判定中離開再開局，第一次點牌無效 | LOC-10 |
| 5 | 無法用房號加入 | SRV-7、UI-4 |
| 6 | 同一連線可與自己配對 | SRV-8 |
| 7 | PORT=7080 時 server 無法啟動 | SRV-9 |
| 8 | 開發模式一次配對計 2 分 | LOC-11 |

新增：斷線重連（SRV-6、SRV-10、SRV-11、UI-4 重新整理後回到原局）、手機版面（UI-5，含回合標籤不壓到玩家卡）。

## 後端選型

選 repo 內 `server/`，依據：

| 比較項 | repo 內 server | Game Hub |
|---|---|---|
| 隱藏資訊 | 不送未翻開的牌面（SRV-2） | 送出全部牌面（讀碼） |
| 可隔離測試 | 本機啟動，單元與 E2E 都連它 | 無法本機隔離；正式站 `/health` 回 404 |
| 維運現況 | 與 `memory-battle-server` 的 `index.js` 相同 | Railway 排程已停用，近 8 次執行失敗 |

## 重跑

需要 Node 22 以上，且 `server/` 已安裝依賴。

```bash
npm test
npm run test:e2e
npx -y @fission-ai/openspec@2.3.0 validate --specs --strict --no-interactive
```

E2E 會以 `VITE_WS_URL=ws://localhost:3102` 建置到 `dist/e2e`，並在 3102 啟動 repo 內 server；截圖在 `dist/test-results/`。測試只連本機。

本次未附資料庫截圖，原因：本專案沒有資料庫，server 狀態在記憶體，戰績在瀏覽器 localStorage。

## 跨遊戲教訓

| 原則 | 本專案證據 | 其他遊戲 |
|---|---|---|
| 推上 master 不等於上線，要開網址確認 | 最後兩次部署失敗，網址是 404 | 永恆山谷、詐賭巫師也有 |
| 前後端版本分開核對，測試前確認連到哪個後端 | 前端改連 Hub，文件仍寫舊後端 | 海鹽、永恆山谷也有 |
| 要測到終局，並檢查終局後的資料 | 結算畫面正常，但戰績沒有存檔 | 測到終局：其他遊戲也有；檢查存檔：只有本專案證據 |
| 隱藏資訊要看網路訊息，不能只看畫面 | Hub 會送出未翻開的牌面（讀碼） | 只有本專案證據 |
| 驗 AI 不偷看：改掉隱藏資料，動作應不變 | AI-3 | 海鹽、詐賭巫師也有 |
| 倒數與延遲判定會互相干擾，要測同時發生的情況 | LOC-8、LOC-9 | 只有本專案證據 |

## 未驗

- 正式環境的線上對戰：前後端都是 404，本次不部署。
- Game Hub 的實際行為：只讀碼，沒有執行。
- 音效。

## 待決

1. 正式後端位址：未設 `VITE_WS_URL` 時前端仍連 Game Hub（`src/hooks/useWebSocket.ts:10-13`）。要部署 repo 內 server 時，需決定主機並設定 `VITE_WS_URL`。
2. 是否合併並重新部署。合併到 `master` 會觸發 GitHub Pages 部署。
3. react-router-dom 是否升到 7.x 以消除 audit 弱點。
