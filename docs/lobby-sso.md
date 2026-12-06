# 遊戲王大廳帳號實測（本機）

2026-12-06，`node scripts/lobby-sso-roundtrip.mjs`，14/14 通過（`docs/screenshots/lobby-sso/results.json`）。

| 環境 | 位置 |
|------|------|
| 大廳 | game-lobby `feat/lobby`，`npm run dev`，http://localhost:8787，本機 Durable Object |
| 對戰伺服器 | 本分支，`PORT=3104 LOBBY_ORIGIN=http://localhost:8787 node server/index.js` |
| 前端 | 本分支，`VITE_WS_URL=ws://localhost:3104 VITE_LOBBY_ORIGIN=http://localhost:8787 npx vite build --outDir dist/sso`，`npx vite preview --outDir dist/sso --port 5294` |

未寫入正式站資料：帳號建在本機大廳 `.wrangler/state` 的 SQLite。記憶翻牌本身沒有資料庫（房間狀態只在對戰伺服器記憶體）。

## 流程

| # | 步驟 | 結果 | 截圖 |
|---|------|------|------|
| 1 | 未登入進線上對戰 | 帳號列顯示訪客與「用大廳帳號登入」 | ![](screenshots/lobby-sso/01-game-guest.png) |
| 2 | 按登入，轉到大廳註冊 | 網址 `localhost:8787/login?return=…` | ![](screenshots/lobby-sso/02-lobby-register.png) |
| 3 | 註冊完成 | 大廳 `/api/session` 回 `尊上記憶測試` | ![](screenshots/lobby-sso/03-lobby-signed-in.png) |
| 4 | 回線上對戰 | 對戰伺服器 `GET /api/lobby/me` 回 `{user:{id,name:"尊上記憶測試"}, issuer:"http://localhost:8787"}`，帳號列「伺服器已驗證大廳帳號」 | ![](screenshots/lobby-sso/04-game-verified.png) |
| 5 | 創建房間 | 名稱欄換成「以大廳帳號「尊上記憶測試」入座」 | ![](screenshots/lobby-sso/05-create-with-account.png) |
| 6 | 建房入座 | WebSocket `JOIN_GAME` 帶票證，伺服器驗章後以帳號名入座、回 `IDENTITY`，座位顯示「✓ 大廳帳號」 | ![](screenshots/lobby-sso/06-room-seated-verified.png) |
| 7 | 訪客以房號加入 | 開局，房主畫面 | ![](screenshots/lobby-sso/07-match-started.png) |
| 8 | 同上 | 訪客畫面看到對手名稱「尊上記憶測試」；訪客流程不變 | ![](screenshots/lobby-sso/08-guest-view.png) |
| 9 | 手機 390 寬，同帳號 | 帳號列與按鈕不破版，`scrollWidth=390` | ![](screenshots/lobby-sso/09-mobile-verified.png) |
| 10 | 遊戲內按登出 | 帳號列回訪客 | ![](screenshots/lobby-sso/10-game-signed-out.png) |
| 11 | 回大廳 | `/api/session` 回 `user: null` | ![](screenshots/lobby-sso/11-lobby-signed-out.png) |
| 12 | 查本機大廳資料庫 | `users` 1 筆，id 與步驟 4 相同；登出後該帳號 `sessions` 0 筆；`plays` 0 筆（大廳只在首頁按「開始遊戲」時記錄） | ![](screenshots/lobby-sso/12-db-local-account.png) |

## 負向檢查（`/api/lobby/me`）

| 輸入 | 狀態 | 回應 |
|------|------|------|
| 正確票證 | 200 | 帳號與 issuer |
| 沒帶票證 | 401 | `缺少大廳票證` |
| 改 payload 的 sub／name，沿用原簽章 | 401 | `票證簽章無效` |
| 大廳發給 `cheaty-mages` 的票證 | 401 | `票證不是給這款遊戲的` |

WebSocket 入座走同一個驗證函式，無效票證回 `ERROR LOBBY_TICKET_INVALID` 且不入座（`tests/unit/server-lobby.test.ts` SSO-5）。`tests/unit/lobby-auth.test.ts` 另涵蓋過期、未來簽發、缺 sub、kid 不符、alg 非 ES256、格式錯誤、超長票證。

## 設定

| 變數 | 用在 | 預設 |
|------|------|------|
| `LOBBY_ORIGIN` | 對戰伺服器，驗票的 issuer 與 JWKS 來源 | `https://game.yanchen.app` |
| `VITE_LOBBY_ORIGIN` | 前端，載入大廳 SDK | `https://game.yanchen.app` |

## 限制

- 大廳登入頁只允許導回 `https://*.yanchen.app`。前端正式站在 GitHub Pages（不是 `*.yanchen.app`），從遊戲按登入後會停在大廳首頁，要自己再開遊戲；本機測試同樣停在大廳首頁，步驟 4 由腳本直接開遊戲網址。
- 尚未部署：Railway 對戰伺服器與 GitHub Pages 前端都還是不含大廳帳號的版本。
- 伺服器沒有以帳號去重座位：同一帳號可在兩個分頁各坐一席。
- 帳號只決定入座名稱與「✓ 大廳帳號」標記；斷線重連仍沿用原本的座位 token，不以帳號找回座位。
- 戰績仍存在瀏覽器 localStorage，沒有寫回大廳帳號。
