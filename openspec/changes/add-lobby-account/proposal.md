## Why

遊戲王大廳（game.yanchen.app）提供統一帳號。記憶翻牌線上對戰目前只有訪客自填名稱，伺服器無法確認玩家身分。

## What Changes

- 對戰伺服器驗證大廳簽發的 ES256 票證（`aud: memory`），公鑰取自大廳 `/.well-known/jwks.json`。
- 新增 `GET /api/lobby/me`，回傳伺服器驗證過的帳號。
- `JOIN_GAME` 可帶 `lobbyTicket`：驗證成功以帳號名稱入座並標記 `isVerified`；失敗回 `LOBBY_TICKET_INVALID`，不入座。
- 一個帳號同時只坐一席：重複入座回 `ACCOUNT_ALREADY_SEATED`；`RECONNECT` 可帶票證以帳號找回座位，並可接手其他分頁的座位（`SEAT_TAKEN_OVER`）。
- 線上對戰頁新增帳號列（訪客／已驗證／錯誤），可登入、登出；未登入照舊以訪客遊玩。
- 前端 `base` 可由 `VITE_BASE` 設定，部署流程帶入 `VITE_BASE`、`VITE_LOBBY_ORIGIN`，供改用 memory.yanchen.app。

## Impact

- 新能力：`lobby-account`
- 程式：`server/lobby-auth.js`、`server/index.js`、`src/hooks/useLobbyAccount.ts`、`src/components/LobbyAccountBar.tsx`、`src/components/OnlineLobby.tsx`、`src/components/WaitingRoom.tsx`、`src/screens/OnlineMatch.tsx`
- 設定：`LOBBY_ORIGIN`（伺服器）、`VITE_LOBBY_ORIGIN`（前端），預設 `https://game.yanchen.app`；`VITE_BASE`（前端），預設 `/memory-battle/`
- 部署：正式站需改用 memory.yanchen.app，見 `docs/lobby-domain.md`
