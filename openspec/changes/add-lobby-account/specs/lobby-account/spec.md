## ADDED Requirements

### Requirement: 驗證大廳票證
對戰伺服器 SHALL 只接受大廳簽發給本遊戲的有效票證：ES256 簽章、`iss` 等於 `LOBBY_ORIGIN`、`aud` 含 `memory`、未過期、有 `sub` 與 `jti`，且同一個 `jti` 只接受一次。

#### Scenario: 正確票證（LOBBY-1、SSO-1）
- **WHEN** 以有效票證呼叫 `GET /api/lobby/me`
- **THEN** 回 200 與 `{ user: { id, name }, issuer }`

#### Scenario: 無效票證（LOBBY-5～14、SSO-2）
- **WHEN** 沒帶票證、內容遭竄改、給其他遊戲、過期或格式錯誤
- **THEN** 回 401 與錯誤訊息

#### Scenario: 重用票證（LOBBY-18～21、SSO-19）
- **WHEN** 同一張票證第二次用於 `GET /api/lobby/me`、`JOIN_GAME` 或 `RECONNECT`
- **THEN** HTTP 回 401 `票證已使用過`，WebSocket 回 `ERROR LOBBY_TICKET_INVALID` 且不入座；驗證失敗的票證不消耗 `jti`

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

### Requirement: 一個帳號只坐一席
伺服器 SHALL 以大廳帳號 `sub` 追蹤座位：帳號已在進行中或等待中的房間有座位時，再以 `JOIN_GAME` 入座 SHALL 回 `ACCOUNT_ALREADY_SEATED` 並附 `roomId`，不入座；原房間已結束時 SHALL 移除舊座位、通知舊連線 `SEAT_TAKEN_OVER` 後入座。

#### Scenario: 同帳號第二次入座（SSO-7、SSO-8）
- **WHEN** 已入座的帳號從另一條連線建房，或以房號加入自己的房間
- **THEN** 收到 `ERROR` `ACCOUNT_ALREADY_SEATED` 與原房號，不會收到 `JOINED_ROOM`

#### Scenario: 原房間已結束（SSO-11）
- **WHEN** 對局結束後，同帳號從新連線建房
- **THEN** 新連線入座新房間，舊連線收到 `SEAT_TAKEN_OVER`，原房對手收到 `PLAYER_LEFT`

### Requirement: 以帳號找回座位
伺服器 SHALL 接受 `RECONNECT` 帶 `lobbyTicket`：驗票後找回該帳號的座位。座位仍連在其他連線時，沒帶 `takeover: true` SHALL 回 `ACCOUNT_SEATED_ELSEWHERE`；帶 `takeover: true` SHALL 把座位移到新連線，並通知舊連線 `SEAT_TAKEN_OVER` 後關閉。帳號沒有座位時 SHALL 回 `NO_ACCOUNT_SEAT`。

#### Scenario: 斷線後以帳號回座（SSO-12、docs/lobby-sso.md 步驟 8e）
- **WHEN** 帳號玩家斷線，在保留時間內從沒有 reconnect token 的新分頁進入線上對戰
- **THEN** 前端自動送出 `RECONNECT` 帶票證，回到同一房間同一座位，對手收到 `PLAYER_RECONNECTED`

#### Scenario: 座位仍在其他分頁（SSO-13、步驟 8a、8c、8d）
- **WHEN** 同帳號第二個分頁進入線上對戰
- **THEN** 顯示「正在其他分頁或裝置對戰」與「在這裡繼續對局」；按下後第二分頁接手，第一分頁顯示「此座位已在其他分頁或裝置繼續」且不自動搶回

#### Scenario: 沒有座位或無效票證（SSO-14～16）
- **WHEN** 帳號沒有座位、保留時間已過，或票證無效
- **THEN** 分別回 `NO_ACCOUNT_SEAT`（前端不顯示）或 `LOBBY_TICKET_INVALID`，都不入座

#### Scenario: 訪客不受影響（SSO-18）
- **WHEN** 帳號玩家以帳號回座
- **THEN** 同房訪客的座位與 reconnect token 不變

### Requirement: 登出後為訪客
玩家在遊戲內登出後，線上對戰 SHALL 以訪客身分入座，不帶票證。

#### Scenario: 登出後建房（docs/lobby-sso.md 步驟 11a）
- **WHEN** 登出後以自填名稱建房
- **THEN** 座位為自填名稱，沒有「✓ 大廳帳號」
