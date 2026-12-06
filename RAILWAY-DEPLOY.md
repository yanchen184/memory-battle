# 部署方案：repo 內 server（Railway）＋ 前端（GitHub Pages）

把 `server/` 部署成 Railway 服務，前端建置時用 `VITE_WS_URL` 指向它。**本文件是待審方案，尚未執行；寫這份文件時兩個正式網址都回 404。**

```
瀏覽器 ──HTTPS──▶ GitHub Pages（dist/）
   └────wss://<railway 網域>/ws/memory-battle──▶ Railway：server/index.js（WebSocket 與 GET /health 同一個 $PORT）
```

## 現有設定

| 檔案 | 內容 |
|---|---|
| `server/index.js` | 讀 `PORT`（預設 3001）。同一個 port 提供 WebSocket（任意路徑）和 `GET /health` |
| `server/package.json` | `npm start` = `node index.js`，依賴只有 `ws` |
| `server/Procfile` | `web: node index.js` |
| `server/railway.json` | NIXPACKS、`numReplicas: 1`、`healthcheckPath: /health` |
| `.github/workflows/deploy.yml` | push master → Node 20 → `npm ci` → `npm run build`（帶 `VITE_WS_URL: ${{ vars.VITE_WS_URL }}`，變數沒設時印 warning）→ Pages |
| `.github/workflows/ci.yml` | PR 與 push master：Node 20 → lint（不准有警告）→ build → 單元 → E2E |
| `src/utils/online.ts` 的 `resolveWsUrl` | `VITE_WS_URL` 有值就用；沒有值時，開發模式連 `ws://localhost:3001`，正式建置不連線，線上大廳顯示「線上模式尚未開放」 |

`numReplicas` 必須維持 1：房間與重連座位都存在記憶體，開多台的話，兩個玩家可能連到不同台。

## 本機驗證（已實跑，Node 20.20.2）

照 Railway 的啟動方式，在 `server/` 目錄安裝並啟動：

```bash
cd server
npm ci
PORT=8080 npm start
```

```bash
curl -s localhost:8080/health
# {"status":"ok","version":"1.1.0","rooms":0,"connections":0}
```

兩個 `ws` 客戶端連到 `ws://localhost:8080/ws/memory-battle`，各送一次 `JOIN_GAME`：雙方都收到 `GAME_STARTED`，16 張牌都沒有送出牌面；此時 `/health` 回 `rooms: 1, connections: 2`。

前端正式建置連本機 server 的完整流程由 `npm run test:e2e` 驗證：它以 `VITE_WS_URL=ws://localhost:3102` 建置，再玩到結算。

不設 `VITE_WS_URL` 的正式建置（等同還沒做步驟 5 就合併）：`npx vite build --outDir dist/prod-nows` 後 bundle 內沒有 `love-letter` 字串；`npx vite preview --outDir dist/prod-nows` 打開 `#/online`，頁面沒有建立 WebSocket，建立／加入房間按鈕停用。

## 上線步驟（待尊上核准）

1. Railway 新建服務，來源選 `yanchen184/memory-battle`，Root Directory 設 `server`。
2. Config-as-code 路徑設 `/server/railway.json`。Railway 讀這份設定時不會套用 Root Directory，所以要寫完整路徑（[Railway monorepo 文件](https://docs.railway.com/deployments/monorepo)）。Railway 的 IaC 參考文件把 `railway.json` 標為 Deprecated，新的設定檔是 `.railway/railway.ts`（[參考](https://docs.railway.com/infrastructure-as-code/reference)）。
3. 不要手動設 `PORT`，由 Railway 注入。在 Networking 產生公開網域。
4. 驗證後端：`https://<網域>/health` 回 `status: ok`。
5. GitHub repo → Settings → Secrets and variables → Actions → Variables，新增 `VITE_WS_URL` = `wss://<網域>/ws/memory-battle`。
6. Settings → Pages → Source 設為 GitHub Actions。寫這份文件時 `gh api repos/yanchen184/memory-battle/pages` 回 404。
7. 合併 PR 到 `master`，觸發 `deploy.yml`。
8. 驗證前端：打開 `https://yanchen184.github.io/memory-battle/`，在 DevTools Network 確認 WebSocket 連的是步驟 5 的網址；用兩個瀏覽器以房號加入並玩到結算。

## 回滾

| 情況 | 做法 |
|---|---|
| 後端有問題 | Railway 的 Deployments 頁 redeploy 前一版 |
| 前端連錯後端 | 改 `VITE_WS_URL` 後，對 `deploy.yml` 執行 workflow_dispatch 重建 |

## 不做的事

- 不部署 `yanchen184/memory-battle-server`：它的 `index.js` 是本 PR 之前的版本。
- 不改 Game Hub（`love-letter-server`）。
