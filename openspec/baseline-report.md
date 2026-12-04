# 記憶翻牌現況基線

程式基準 `2451479`，驗證日期 2026-12-05。產品程式碼沒有修改。

**目前沒有可玩的線上版，HEAD 也打不開；最後成功部署的 `ec62b21` 可在本機玩完三種模式。**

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
| 輸入房號加入 | 沒有回應 | 當成配對代碼，兩人輸入同一字串會彼此配對，但進不了畫面上的房間 |
| 斷線重連 | 沒有 | 後端有 30 秒重連，前端沒有使用 |

版本標示不一致：選單 v3.0.0、大廳 v2.0.0、`package.json` 0.0.0、server 1.0.0。

既有文件與現況不符：

- `README.md` 的線上網址是 404，列出的 `JOIN_ROOM`、`START_GAME` 目前沒有使用。
- `RAILWAY-DEPLOY.md` 寫前端連 `memory-battle-server`，程式實際連 Game Hub。
- `TEST-REPORT.md` 寫全部通過，但 repo 原本沒有可重跑的測試。

## 驗證結果

| 檢查 | 結果 |
|---|---|
| OpenSpec 嚴格驗證 | ✅ 5 份通過 |
| `npm test` | ✅ 29 條通過，其中 9 條重現缺口 |
| `npm run test:e2e` | ✅ 4 條通過；UI-1 重現 HEAD 打不開 |
| `npm run build` | ❌ 4 個 TypeScript 錯誤（`src/App.tsx`、`src/hooks/useWebSocket.ts`） |
| `npx eslint .` | ❌ 15 個錯誤、4 個警告，都在既有的 `src/` |
| `npm audit --omit=dev` | ❌ 3 個弱點（1 高、2 中），來自 React Router |

名稱含「缺口」的測試斷言目前的錯誤行為；通過代表錯誤仍在，修正後要改寫。

已重現的缺口：

1. HEAD 打不開，也無法建置（UI-1）。
2. 三種模式都不存戰績（HIS-2、UI-2～UI-4）；補齊欄位後，玩家 2 獲勝仍會記錯人（HIS-3）。
3. 判定前剛好逾時，會算錯分數或換兩次人（LOC-8、LOC-9）。
4. 判定中離開再開局，第一次點牌無效（LOC-10）。
5. 無法用房號加入朋友的房間（SRV-7）。
6. 同一連線可與自己配對（SRV-8）。
7. 以環境變數設定 PORT 時，健康檢查的 port 算錯，7080 會讓 server 無法啟動（SRV-9）。
8. 開發模式下，一次配對計 2 分（LOC-11）。

## 重跑

需要 Node 22 以上、`server/` 已安裝依賴，以及含 `ec62b21` 的 git 歷史。

```bash
npm test
npm run test:e2e
npx -y @fission-ai/openspec@2.3.0 validate --specs --strict --no-interactive
```

E2E 截圖在 `dist/test-results/`，每次執行會重新產生。測試只連本機 server。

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

- 正式環境的線上對戰：前後端都是 404。
- Game Hub 的實際行為：只讀碼，沒有執行。
- 手機版面、音效、斷線重連。
- 各規格「讀碼得出、未實測」列出的問題。

## 待決

1. 線上對戰要用 Game Hub 還是 repo 內 server。
2. 是否修好 HEAD 並重新部署。合併到 `master` 會觸發部署。
