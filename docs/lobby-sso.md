# 遊戲王大廳帳號實測（本機）

2026-12-07，`node scripts/lobby-sso-roundtrip.mjs`，23/23 通過（`docs/screenshots/lobby-sso/results.json`）。

| 環境 | 位置 |
|------|------|
| 大廳 | game-lobby `main` ad2d1fa（正式站部署的版本），`npx wrangler dev --port 8787`，http://localhost:8787，本機 Durable Object |
| 對戰伺服器 | 本分支，`PORT=3104 LOBBY_ORIGIN=http://localhost:8787 node server/index.js` |
| 前端 | 本分支，`VITE_WS_URL=ws://localhost:3104 VITE_LOBBY_ORIGIN=http://localhost:8787 npx vite build --outDir dist/sso`，`npx vite preview --outDir dist/sso --port 5294` |

沒有用正式大廳：正式大廳只發 `memory` 票證給 `https://memory.yanchen.app`（尚無 DNS），cookie 屬於 `.yanchen.app`，從 localhost 拿不到票證；而且註冊會寫正式資料庫。未寫入正式站資料：帳號建在本機大廳 `.wrangler/state` 的 SQLite。記憶翻牌本身沒有資料庫（房間狀態只在對戰伺服器記憶體）。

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
| 8a | 同帳號開第二個分頁 | 自動以帳號問座位，伺服器回 `ACCOUNT_SEATED_ELSEWHERE`：顯示「正在其他分頁或裝置對戰」、房號與「在這裡繼續對局」，不自動搶座 | ![](screenshots/lobby-sso/13-second-tab-seated-elsewhere.png) |
| 8b | 第二分頁硬要再建房 | 伺服器回 `ACCOUNT_ALREADY_SEATED`，沒有入座 | ![](screenshots/lobby-sso/14-second-tab-create-rejected.png) |
| 8c | 第二分頁按「在這裡繼續對局」 | 接手同一席，回到同一房間 | ![](screenshots/lobby-sso/15-takeover-resumed.png) |
| 8d | 同上，第一分頁 | 收到 `SEAT_TAKEN_OVER`，顯示「此座位已在其他分頁或裝置繼續」，不會自動搶回 | ![](screenshots/lobby-sso/16-old-tab-taken-over.png) |
| 8e | 關掉對戰中的分頁，再開新分頁 | 新分頁沒有 reconnect token，以大廳帳號自動回到原座位 | ![](screenshots/lobby-sso/17-reopen-auto-resumed.png) |
| 8f | 同上，訪客畫面 | 先出現「對手斷線」，重開後提示消失 | ![](screenshots/lobby-sso/18-guest-sees-reconnected.png) |
| 8g | 第三分頁（接手後）與訪客打完一局 | 雙方都進結算畫面，房主「🎉 勝利！」，雙方都有「再玩一次」 | ![](screenshots/lobby-sso/20-match-finished.png) |
| 8h | 同上，訪客畫面 | 訪客結算畫面 | ![](screenshots/lobby-sso/21-guest-match-finished.png) |
| 9 | 手機 390 寬，同帳號 | 帳號列與按鈕不破版，`scrollWidth=390` | ![](screenshots/lobby-sso/09-mobile-verified.png) |
| 10 | 遊戲內按登出 | 帳號列回訪客 | ![](screenshots/lobby-sso/10-game-signed-out.png) |
| 11 | 回大廳 | `/api/session` 回 `user: null` | ![](screenshots/lobby-sso/11-lobby-signed-out.png) |
| 11a | 登出後建房 | 以自填名稱「登出後訪客」入座，沒有「✓ 大廳帳號」 | ![](screenshots/lobby-sso/19-guest-join-after-logout.png) |
| 12 | 查本機大廳資料庫 | `users` 1 筆，id 與步驟 4 相同；登出後該帳號 `sessions` 0 筆；`plays` 0 筆（大廳只在首頁按「開始遊戲」時記錄） | ![](screenshots/lobby-sso/12-db-local-account.png) |

## 負向檢查（`/api/lobby/me`）

| 輸入 | 狀態 | 回應 |
|------|------|------|
| 正確票證 | 200 | 帳號與 issuer |
| 沒帶票證 | 401 | `缺少大廳票證` |
| 改 payload 的 sub／name，沿用原簽章 | 401 | `票證簽章無效` |
| 大廳發給 `cheaty-mages` 的票證 | 401 | `票證不是給這款遊戲的` |
| 同一張票證第二次使用 | 401 | `票證已使用過` |

WebSocket 入座與以帳號重連走同一個驗證函式，無效票證回 `ERROR LOBBY_TICKET_INVALID` 且不入座（`tests/unit/server-lobby.test.ts` SSO-5、SSO-15：竄改、過期、給詐賭巫師、非 JWT 字串、非字串；SSO-19：重用票證）。`tests/unit/lobby-auth.test.ts` 另涵蓋過期、未來簽發、缺 sub、kid 不符、alg 非 ES256、格式錯誤、超長票證，以及 LOBBY-18～21 的 `jti`：缺 `jti` 拒絕、重用拒絕、驗證失敗不消耗、過期 30 秒後才清除紀錄。

## 設定

| 變數 | 用在 | 預設 |
|------|------|------|
| `LOBBY_ORIGIN` | 對戰伺服器，驗票的 issuer 與 JWKS 來源 | `https://game.yanchen.app` |
| `VITE_LOBBY_ORIGIN` | 前端，載入大廳 SDK | `https://game.yanchen.app` |
| `VITE_BASE` | 前端，部署路徑 | `/memory-battle/`；改用 memory.yanchen.app 時設 `/` |
| `RECONNECT_GRACE_MS` | 對戰伺服器，斷線保留座位的時間 | `30000` |

## 座位與重連規則

| 情況 | 伺服器行為 | 測試 |
|------|-----------|------|
| 帳號已有座位，再用 `JOIN_GAME` 建房或加入 | `ACCOUNT_ALREADY_SEATED`（附房號），不入座 | SSO-7、SSO-8 |
| 同一連線換房 | 先離開原房再入座 | SSO-9 |
| 原房間已結束，同帳號新連線建房 | 舊座位移除，舊連線收 `SEAT_TAKEN_OVER`，對手收 `PLAYER_LEFT` | SSO-11 |
| `RECONNECT` 帶票證，座位斷線中 | 回到同一席，對手收 `PLAYER_RECONNECTED` | SSO-12 |
| `RECONNECT` 帶票證，座位仍連在別處 | 沒帶 `takeover` 回 `ACCOUNT_SEATED_ELSEWHERE`；帶 `takeover: true` 接手，舊連線收 `SEAT_TAKEN_OVER` 後被關閉 | SSO-13 |
| 帳號沒有座位或保留時間已過 | `NO_ACCOUNT_SEAT`（前端不顯示） | SSO-14、SSO-16 |
| 用 reconnect token 接手 | 舊連線同樣收 `SEAT_TAKEN_OVER` | SSO-17 |
| 訪客座位 | 不受帳號重連影響 | SSO-18 |

前端每條新連線在已驗證、沒有座位時問一次（`takeover: false`），所以換分頁、關掉重開都能回座，也不會兩個分頁互搶；收到 `SEAT_TAKEN_OVER` 的分頁不再自動問，由玩家按鈕接回。

## 限制

- 正式站還用不了：前端沒有部署（`yanchen184.github.io/memory-battle/` 404），而且 `github.io` 來源連大廳 session 都讀不到。方案與證據見 [lobby-domain.md](lobby-domain.md)。
- 本機大廳登入後停在大廳首頁（ad2d1fa `public/return-url.js` 只導回 https 的登記來源），步驟 4 由腳本直接開遊戲網址。正式站已登記 `https://memory.yanchen.app`，不受影響。
- 用過的票證 `jti` 只記在對戰伺服器記憶體；伺服器重啟後，重啟前發出、尚未過期（最多 5 分鐘）的票證可再用一次。
- 座位只在對戰伺服器記憶體，伺服器重啟後全部消失；斷線保留時間 `RECONNECT_GRACE_MS`，預設 30 秒。
- 戰績仍存在瀏覽器 localStorage，沒有寫回大廳帳號；現況證據見 lobby-domain.md「戰績同步」。
