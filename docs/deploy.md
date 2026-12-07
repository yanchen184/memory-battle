# 部署：Cloudflare Worker（memory.yanchen.app）

前端靜態檔與對戰伺服器部署在同一個 Cloudflare Worker，網址 https://memory.yanchen.app/。

```
瀏覽器 ──https──▶ memory.yanchen.app（Worker memory-battle，worker/index.js）
                   ├─ 其他路徑 → 靜態檔 dist/（SPA fallback）
                   └─ /ws、/api/lobby/me、/health → Durable Object GameHub（單一實例 "global"）
```

## 東西放哪

| 檔案 | 內容 |
|---|---|
| `server/game-core.js` | 房間、配對、回合、斷線重連、大廳帳號入座。不依賴 Node 或 Cloudflare API |
| `server/lobby-auth.js` | 大廳票證（ES256 JWT）驗章與 jti 一次性檢查，只用 Web Crypto |
| `worker/index.js` | 正式環境入口：Worker 轉送 + Durable Object `GameHub` |
| `server/index.js` | Node 版（`ws`），本機開發、單元測試與 E2E 使用 |
| `wrangler.toml` | Worker 名稱、custom domain、assets、Durable Object 綁定、`LOBBY_ORIGIN` |
| `.github/workflows/deploy.yml` | push master → Node 22 → `npm ci` → 建置 → `wrangler deploy` → `/health` 冒煙測試 |

## 設定對照

| 項目 | 值 | 設在 |
|---|---|---|
| `VITE_BASE` | `/` | deploy.yml 建置步驟 |
| `VITE_WS_URL` | `wss://memory.yanchen.app/ws` | deploy.yml 建置步驟 |
| `LOBBY_ORIGIN` | `https://game.yanchen.app` | wrangler.toml `[vars]` |
| `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` | — | GitHub repo secrets |
| 大廳登記 | `memory`：`origins: ["https://memory.yanchen.app"]`、`url: https://memory.yanchen.app/` | game-lobby `src/games.json` |

前端與對戰伺服器同源，`/api/lobby/me` 不需要 CORS；大廳 session cookie 屬於 `.yanchen.app`，`memory.yanchen.app` 讀得到。

## 手動部署

```bash
npm ci
VITE_BASE=/ VITE_WS_URL=wss://memory.yanchen.app/ws npm run build
npx wrangler@4.171.1 deploy
curl -s https://memory.yanchen.app/health
```

## 本機跑 Worker

```bash
VITE_BASE=/ VITE_WS_URL=ws://localhost:8799/ws npm run build
npx wrangler@4.171.1 dev --port 8799 --local
curl -s localhost:8799/health
```

## 限制

- 所有房間在同一個 Durable Object 的記憶體。Worker 重新部署或物件被回收時，進行中的房間、座位與用過的 jti 紀錄都會消失。
- 兩位玩家都斷線時，物件可能在保留時間（30 秒）結束前被回收，座位隨之消失。
