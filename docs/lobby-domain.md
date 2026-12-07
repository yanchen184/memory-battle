# 登入返回網域：限制與方案

結論：記憶翻牌要放在 `https://memory.yanchen.app/`，大廳帳號才用得了。放在 `yanchen184.github.io` 不只是登入後回不來，連 session 都讀不到。本文件只準備方案，下表「待執行」的步驟都還沒做。

## 證據（2026-12-07）

| 檢查 | 結果 |
|------|------|
| `curl -H 'Origin: https://yanchen184.github.io' https://game.yanchen.app/api/session` | 200，沒有 `Access-Control-Allow-Origin`：瀏覽器擋下 SDK 的 `session()`／`ticket()` |
| `curl -H 'Origin: https://memory.yanchen.app' https://game.yanchen.app/api/session` | 200，`Access-Control-Allow-Origin: https://memory.yanchen.app`、`Access-Control-Allow-Credentials: true` |
| `curl https://yanchen184.github.io/memory-battle/` | 404 |
| `gh api repos/yanchen184/memory-battle/pages` | 404：此 repo 沒有啟用 GitHub Pages |
| `dns.resolve('memory.yanchen.app')` | `ENOTFOUND` |
| `gh variable list -R yanchen184/memory-battle` | 空的：`VITE_BASE`、`VITE_WS_URL` 都沒設 |

大廳程式（game-lobby `main` ad2d1fa，正式站部署的版本）：

| 位置 | 行為 |
|------|------|
| `src/validate.js:63-75` `createOriginPolicy` | 只有 `games.json` 各遊戲 `origins` 列出的來源可跨站讀 session；某款遊戲的票證只發給它自己的 origins。大廳本身跑在 localhost 時另外允許 localhost |
| `src/cors.js:9-28` `corsHeaders`／`mayIssueTicket` | 來源不在名單就不回 CORS 標頭、不發票證 |
| `src/worker.js:22-24` session cookie | `HttpOnly; Secure; SameSite=Lax`，主機是 `*yanchen.app` 時加 `Domain=.yanchen.app` |
| `public/return-url.js:5-18` `safeReturnTarget`（`public/login.html:59-69` 使用） | 登入後只導回大廳同源，或登記過的 https 遊戲 origin；**沒有** localhost 例外，所以本機測試登入後停在大廳首頁 |
| `src/account-store.js:204` 票證 payload | 每張票證帶 `jti: crypto.randomUUID()`，效期 `TICKET_TTL_SECONDS` |
| `src/games.json:146-165` `memory` | `origins: ["https://memory.yanchen.app"]`，狀態 `preparing`，沒有 `url` |

票證的一次性由收票的一方負責：本分支對戰伺服器 `server/lobby-auth.js` `createReplayGuard` 記下用過的 `jti`，同一張票證第二次使用回 401／`LOBBY_TICKET_INVALID`「票證已使用過」（`tests/unit/lobby-auth.test.ts` LOBBY-18～21、`tests/unit/server-lobby.test.ts` SSO-19）。紀錄只在伺服器記憶體，保留到票證過期後 30 秒。

## 為什麼不改大廳去信任 github.io

- `SameSite=Lax` 的 cookie 不會隨跨站 `fetch` 送出。`github.io` 對 `yanchen.app` 是跨站，要讀 session 得改成 `SameSite=None`，而 Safari 與 Chrome 的第三方 cookie 限制仍會擋。
- `github.io` 是公開共用網域，信任 `*.github.io` 等於讓任何人的 Pages 都能拿到使用者的大廳票證。
- 改用自訂網域後，`memory.yanchen.app` 與 `game.yanchen.app` 同站，`SameSite=Lax` 的 cookie 正常送出，大廳完全不用改。

## 本分支已備好

| 檔案 | 改動 |
|------|------|
| `vite.config.ts` | `base` 讀 `VITE_BASE`，沒設時仍是 `/memory-battle/` |
| `.github/workflows/deploy.yml` | build 帶入 repo 變數 `VITE_BASE`、`VITE_LOBBY_ORIGIN` |

已驗：`VITE_BASE=/ npx vite build` 產出 `src="/assets/index-….js"`；不設時為 `src="/memory-battle/assets/index-….js"`。

## 待執行（需要尊上決定或權限，本次未做）

1. Cloudflare DNS 新增 `memory` CNAME → `yanchen184.github.io`（DNS only，由 GitHub 簽憑證）。
2. repo Settings → Pages：來源選 GitHub Actions，Custom domain 填 `memory.yanchen.app`，勾 Enforce HTTPS。
3. repo 變數：`VITE_BASE=/`、`VITE_WS_URL=wss://<Railway 對戰伺服器>`；`VITE_LOBBY_ORIGIN` 不設即用 `https://game.yanchen.app`。
4. Railway 對戰伺服器設 `LOBBY_ORIGIN=https://game.yanchen.app`（預設值相同，可不設）並部署本分支。
5. 合併後觸發 Deploy，確認 `https://memory.yanchen.app/#/online` 帳號列為「伺服器已驗證大廳帳號」。
6. game-lobby `src/games.json` 的 `memory` 補 `url: https://memory.yanchen.app/`、狀態改為上線（`origins` 已登記）。

## 本機測試的登入返回

`safeReturnTarget` 只接受 https 的登記來源，本機大廳登入後不會導回 `http://localhost:5294`。`scripts/lobby-sso-roundtrip.mjs` 在大廳登入完成後直接開遊戲網址；session cookie 由本機大廳發出，遊戲頁照樣讀得到。正式站以 `https://memory.yanchen.app` 登記，不受影響，所以不需要改大廳。

## 戰績同步：目前狀態（只列證據，未實作）

| 項目 | 現況 |
|------|------|
| 記憶翻牌戰績 | `src/utils/gameHistory.ts:60` 存在瀏覽器 `localStorage` 的 `memory_battle_history`，規格 `openspec/specs/match-history` |
| 大廳資料表（ad2d1fa） | `src/account-store.js:34-39` `plays(user_id, game_id, at)`，主鍵 `(user_id, game_id)`：每個帳號每款遊戲只留最後開始時間，沒有勝負欄位 |
| 大廳寫入點 | 只有 `POST /api/plays`（`src/worker.js:94`），由大廳首頁按「開始遊戲」時呼叫（`public/app.js:130`） |
| 對戰結果 API | 大廳沒有；對戰伺服器也不保存結果（房間只在記憶體） |

要把戰績寫回帳號，需要先決定：結果由誰寫（對戰伺服器以服務身分寫，才不會被玩家竄改）、大廳要新增哪張表與 API、既有 localStorage 戰績要不要匯入。這些都是大廳與規格層的決定，本次不動。
