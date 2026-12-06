# 登入返回網域：限制與方案

結論：記憶翻牌要放在 `https://memory.yanchen.app/`，大廳帳號才用得了。放在 `yanchen184.github.io` 不只是登入後回不來，連 session 都讀不到。本文件只準備方案，下表「待執行」的步驟都還沒做。

## 證據（2026-12-06）

| 檢查 | 結果 |
|------|------|
| `curl -H 'Origin: https://yanchen184.github.io' https://game.yanchen.app/api/session` | 200，沒有 `Access-Control-Allow-Origin`：瀏覽器擋下 SDK 的 `session()`／`ticket()`，帳號列會顯示「連不上遊戲王大廳」 |
| `curl -H 'Origin: https://memory.yanchen.app' https://game.yanchen.app/api/session` | 200，`Access-Control-Allow-Origin: https://memory.yanchen.app`、`Access-Control-Allow-Credentials: true` |
| `curl https://yanchen184.github.io/memory-battle/` | 404 |
| `gh api repos/yanchen184/memory-battle/pages` | 404：此 repo 沒有啟用 GitHub Pages |
| `nslookup memory.yanchen.app 1.1.1.1` | Non-existent domain |

大廳程式（game-lobby `feat/lobby` 5d959d6）：

| 位置 | 行為 |
|------|------|
| `src/validate.js:44-58` `isTrustedHost`／`isAllowedOrigin` | 只信任 `yanchen.app`、`*.yanchen.app`；大廳自己跑在 localhost 時另外信任 localhost。非 localhost 必須 https |
| `src/worker.js:25-36` `corsHeaders` | 來源不被信任就不回 CORS 標頭 |
| `src/worker.js:21-22` session cookie | `HttpOnly; Secure; SameSite=Lax; Domain=.yanchen.app` |
| `src/validate.js:62-72` `safeReturnUrl` | 伺服器端返回網址檢查，與 `isAllowedOrigin` 一致 |
| `public/login.html:60-69` `safeReturn` | 前端登入後實際導回用的檢查：只接受同源或 https `*.yanchen.app`，**沒有** localhost 例外，所以本機測試登入後會停在大廳首頁 |
| `src/games.json` `memory` | 已列為遊戲（票證 `aud: memory` 可簽發），但沒有 `url`，狀態 `preparing` |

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
6. game-lobby `src/games.json` 的 `memory` 補 `url: https://memory.yanchen.app/`、更新狀態。

## 建議另開的大廳修正（未改 game-lobby）

`public/login.html` 的 `safeReturn` 與伺服器端 `safeReturnUrl` 規則不一致。建議改成同一套規則，讓本機大廳也能導回 localhost 的遊戲：

```diff
-        if (url.protocol === 'https:' && (url.hostname === 'yanchen.app' || url.hostname.endsWith('.yanchen.app'))) return url.href;
+        const trusted = url.hostname === 'yanchen.app' || url.hostname.endsWith('.yanchen.app');
+        const local = ['localhost', '127.0.0.1'].includes(location.hostname) && ['localhost', '127.0.0.1'].includes(url.hostname);
+        if ((url.protocol === 'https:' && trusted) || local) return url.href;
```

正式站（`game.yanchen.app`）的行為不變：`local` 只在大廳本身跑在 localhost 時成立。

## 戰績同步：目前狀態（只列證據，未實作）

| 項目 | 現況 |
|------|------|
| 記憶翻牌戰績 | `src/utils/gameHistory.ts:60` 存在瀏覽器 `localStorage` 的 `memory_battle_history`，規格 `openspec/specs/match-history` |
| 大廳資料表 | `src/account-store.js:34` `plays(user_id, game_id, at)`，主鍵 `(user_id, game_id)`：每個帳號每款遊戲只留最後開始時間，沒有勝負欄位 |
| 大廳寫入點 | 只有 `POST /api/plays`（`src/worker.js:105`），由大廳首頁按「開始遊戲」時呼叫（`public/app.js:127`） |
| 對戰結果 API | 大廳沒有；對戰伺服器也不保存結果（房間只在記憶體） |

要把戰績寫回帳號，需要先決定：結果由誰寫（對戰伺服器以服務身分寫，才不會被玩家竄改）、大廳要新增哪張表與 API、既有 localStorage 戰績要不要匯入。這些都是大廳與規格層的決定，本次不動。
