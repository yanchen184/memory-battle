## Why

遊戲王大廳（game.yanchen.app）提供統一帳號。記憶翻牌線上對戰目前只有訪客自填名稱，伺服器無法確認玩家身分。

## What Changes

- 對戰伺服器驗證大廳簽發的 ES256 票證（`aud: memory`），公鑰取自大廳 `/.well-known/jwks.json`。
- 新增 `GET /api/lobby/me`，回傳伺服器驗證過的帳號。
- `JOIN_GAME` 可帶 `lobbyTicket`：驗證成功以帳號名稱入座並標記 `isVerified`；失敗回 `LOBBY_TICKET_INVALID`，不入座。
- 線上對戰頁新增帳號列（訪客／已驗證／錯誤），可登入、登出；未登入照舊以訪客遊玩。

## Impact

- 新能力：`lobby-account`
- 程式：`server/lobby-auth.js`、`server/index.js`、`src/hooks/useLobbyAccount.ts`、`src/components/LobbyAccountBar.tsx`、`src/components/OnlineLobby.tsx`、`src/components/WaitingRoom.tsx`、`src/screens/OnlineMatch.tsx`
- 設定：`LOBBY_ORIGIN`（伺服器）、`VITE_LOBBY_ORIGIN`（前端），預設 `https://game.yanchen.app`
