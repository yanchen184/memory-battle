## ADDED Requirements

### Requirement: 驗證大廳票證
對戰伺服器 SHALL 只接受大廳簽發給本遊戲的有效票證：ES256 簽章、`iss` 等於 `LOBBY_ORIGIN`、`aud` 含 `memory`、未過期且有 `sub`。

#### Scenario: 正確票證（LOBBY-1、SSO-1）
- **WHEN** 以有效票證呼叫 `GET /api/lobby/me`
- **THEN** 回 200 與 `{ user: { id, name }, issuer }`

#### Scenario: 無效票證（LOBBY-5～14、SSO-2）
- **WHEN** 沒帶票證、內容遭竄改、給其他遊戲、過期或格式錯誤
- **THEN** 回 401 與錯誤訊息

### Requirement: 以帳號入座
伺服器 SHALL 在 `JOIN_GAME` 帶 `lobbyTicket` 時先驗票，成功後以帳號名稱（最多 12 字）入座並把座位標記為已驗證；失敗時不入座。

#### Scenario: 帶有效票證入座（SSO-4）
- **WHEN** 玩家帶有效票證建房
- **THEN** 收到 `IDENTITY`，房間狀態中該玩家 `isVerified` 為 true，名稱為帳號名稱

#### Scenario: 帶無效票證（SSO-5）
- **WHEN** 玩家帶無效票證加入
- **THEN** 收到 `ERROR` `LOBBY_TICKET_INVALID`，不會收到 `JOINED_ROOM`

#### Scenario: 訪客（SSO-6）
- **WHEN** 玩家不帶票證加入
- **THEN** 以自填名稱入座，`isVerified` 為 false，不收到 `IDENTITY`

### Requirement: 帳號列
線上對戰頁 SHALL 顯示大廳帳號狀態，讓玩家登入、登出，並在已驗證時以帳號名稱入座。

#### Scenario: 登入到登出（docs/lobby-sso.md 步驟 1～11）
- **WHEN** 訪客按「用大廳帳號登入」、在大廳登入後回到線上對戰並建房，再按登出
- **THEN** 帳號列依序為訪客、已驗證；座位顯示「✓ 大廳帳號」；登出後遊戲與大廳都回訪客
