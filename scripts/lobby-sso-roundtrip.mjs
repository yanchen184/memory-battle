// 大廳統一帳號 round-trip：大廳登入 → 進記憶翻牌線上模式 → 伺服器驗票入座 → 對手加入開局
// → 同帳號第二分頁被擋、接手、關掉重開自動回座 → 打完一局 → 竄改、別款、重用票證被拒 → 登出後以訪客入座。
// 用法：LOBBY=http://localhost:8787 GAME=http://localhost:5294/memory-battle/ SERVER=http://localhost:3104 SHOT_DIR=docs/screenshots/lobby-sso node scripts/lobby-sso-roundtrip.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const LOBBY = process.env.LOBBY ?? 'http://localhost:8787';
const GAME = process.env.GAME ?? 'http://localhost:5294/memory-battle/';
const SERVER = process.env.SERVER ?? 'http://localhost:3104';
const ONLINE = `${GAME}#/online`;
const SHOT_DIR = process.env.SHOT_DIR ?? 'docs/screenshots/lobby-sso';
mkdirSync(SHOT_DIR, { recursive: true });

const stamp = Date.now();
const account = { name: '尊上記憶測試', email: `memory-sso-${stamp}@example.test`, password: `pw-${stamp}-ok` };
const results = [];
const check = (name, pass, detail) => {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name} — ${detail}`);
};

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: 'zh-TW' });
let page = await context.newPage();
const shot = (file, p = page) => p.screenshot({ path: join(SHOT_DIR, file) });
const status = () => page.getByTestId('lobby-account').getAttribute('data-status');
const waitStatus = (s, p = page) => p.waitForSelector(`[data-testid="lobby-account"][data-status="${s}"]`, { timeout: 15000 });
const waitError = (code, p) => p.waitForSelector(`[data-testid="online-error"][data-code="${code}"]`, { timeout: 15000 });
const board = (p) => p.locator('[data-card-id]').first();
const again = (p) => p.getByRole('button', { name: '再玩一次' });

// 記住翻開過的牌，輪到自己就翻牌，直到出現結算畫面（同 tests/e2e/game.spec.ts）。
async function playToEnd(pages) {
  const seen = new Map();
  for (;;) {
    for (const p of pages) {
      if (await again(p).isVisible()) return;
      if (!(await p.getByText('▶ 你的回合！').isVisible())) continue;
      const shown = (await p.locator('.card-front').allInnerTexts()).map((t) => t.trim());
      shown.forEach((t, i) => { if (t && t !== '...') seen.set(i, t); });
      const hidden = shown.flatMap((t, i) => (t ? [] : [i]));
      const single = shown.findIndex((t) => t && shown.filter((x) => x === t).length === 1);
      const mate = hidden.find((i) => i !== single && seen.get(i) === shown[single]);
      const known = hidden.find((i) => seen.has(i) && hidden.some((j) => j !== i && seen.get(j) === seen.get(i)));
      const unseen = hidden.find((i) => !seen.has(i));
      const pick = single >= 0 ? (mate ?? unseen) : (known ?? unseen);
      if (pick !== undefined) {
        await p.locator('[data-card-id]').nth(pick).click({ timeout: 3000 }).catch(async (error) => {
          if (!(await again(p).isVisible())) throw error;
        });
      }
      await p.waitForTimeout(450);
    }
  }
}

try {
  // 1. 訪客進線上模式
  await page.goto(ONLINE);
  await waitStatus('guest');
  await shot('01-game-guest.png');
  check('未登入時顯示訪客', (await status()) === 'guest', 'LobbyAccountBar data-status=guest');

  // 2. 按「用大廳帳號登入」→ 大廳登入頁
  await page.getByRole('button', { name: '用大廳帳號登入' }).click();
  await page.waitForURL((u) => u.href.startsWith(`${LOBBY}/login`));
  check('登入鈕導向大廳', page.url().startsWith(`${LOBBY}/login`), page.url().replace(/return=.*/, 'return=…'));

  // 3. 在大廳註冊（本機 Durable Object，非正式資料）
  await page.getByRole('tab', { name: '註冊' }).click();
  const form = page.locator('#form-register');
  await form.locator('input[name=name]').fill(account.name);
  await form.locator('input[name=email]').fill(account.email);
  await form.locator('input[name=password]').fill(account.password);
  await shot('02-lobby-register.png');
  await form.locator('button[type=submit]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 });
  await page.waitForLoadState('networkidle');
  await shot('03-lobby-signed-in.png');
  const lobbySession = await page.evaluate(async (o) => (await fetch(`${o}/api/session`, { credentials: 'include' })).json(), LOBBY);
  check('大廳 session 已建立', lobbySession.user?.name === account.name, `user.name=${lobbySession.user?.name}`);

  // 4. 回遊戲：對戰伺服器驗證大廳票證
  const meResponse = page.waitForResponse((r) => r.url() === `${SERVER}/api/lobby/me`);
  await page.goto(ONLINE);
  const me = await (await meResponse).json();
  await waitStatus('verified');
  await shot('04-game-verified.png');
  check('對戰伺服器驗證身分', me.user?.name === account.name && me.issuer === LOBBY, `GET ${SERVER}/api/lobby/me → ${JSON.stringify(me)}`);

  // 5. 建房：名稱欄換成帳號名稱，WebSocket JOIN_GAME 帶票證
  await page.getByRole('button', { name: '創建房間' }).click();
  const joinText = await page.getByTestId('join-with-account').innerText();
  await shot('05-create-with-account.png');
  check('建房表單改用帳號名稱', joinText.includes(account.name), joinText);
  await page.locator('form').getByRole('button', { name: '創建房間' }).click();
  const code = (await page.getByTestId('room-code').innerText()).trim();
  await page.getByTestId('seat-verified').waitFor();
  await shot('06-room-seated-verified.png');
  const waitingText = await page.locator('body').innerText();
  check('以驗證過的帳號入座', waitingText.includes(account.name) && (await page.getByTestId('seat-verified').count()) === 1, `房號 ${code}，座位顯示「${account.name}」與「✓ 大廳帳號」`);

  // 6. 訪客以房號加入，開局（訪客流程不變）
  const guestContext = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: 'zh-TW' });
  const guest = await guestContext.newPage();
  await guest.goto(ONLINE);
  await waitStatus('guest', guest);
  await guest.getByRole('button', { name: '加入房間' }).click();
  await guest.getByPlaceholder('輸入名字...').fill('訪客乙');
  await guest.getByLabel('房間代碼').fill(code);
  await guest.locator('form').getByRole('button', { name: '加入房間' }).click();
  await Promise.all([page, guest].map((p) => p.locator('[data-card-id]').first().waitFor({ timeout: 15000 })));
  await page.waitForTimeout(1000); // 等翻牌進場動畫結束再截圖
  await shot('07-match-started.png');
  await shot('08-guest-view.png', guest);
  const guestBoard = await guest.locator('body').innerText();
  check('訪客加入後開局，對手看到帳號名稱', guestBoard.includes(account.name), `訪客畫面含「${account.name}」`);

  // 6a. 同帳號開第二個分頁：自動問伺服器有沒有座位 → 座位仍連在第一個分頁，不自動搶走
  const tab2 = await context.newPage();
  await tab2.goto(ONLINE);
  await waitStatus('verified', tab2);
  await waitError('ACCOUNT_SEATED_ELSEWHERE', tab2);
  await shot('13-second-tab-seated-elsewhere.png', tab2);
  const elsewhereText = await tab2.getByTestId('online-error').innerText();
  check('第二分頁提示帳號正在別處對戰', elsewhereText.includes(code) && (await tab2.getByTestId('resume-seat').count()) === 1, elsewhereText.replace(/\s+/g, ' '));

  // 6b. 第二分頁硬要再建房 → 伺服器拒絕（一個帳號只坐一席）
  await tab2.getByRole('button', { name: '創建房間' }).click();
  await tab2.locator('form').getByRole('button', { name: '創建房間' }).click();
  await waitError('ACCOUNT_ALREADY_SEATED', tab2);
  await shot('14-second-tab-create-rejected.png', tab2);
  check('同帳號第二分頁不能再入座', (await tab2.getByTestId('room-code').count()) === 0, (await tab2.getByTestId('online-error').innerText()).replace(/\s+/g, ' '));

  // 6c. 按「在這裡繼續對局」→ 第二分頁接手同一席，第一分頁收到 SEAT_TAKEN_OVER
  await tab2.getByTestId('resume-seat').click();
  await board(tab2).waitFor({ timeout: 15000 });
  await waitError('SEAT_TAKEN_OVER', page);
  await page.waitForTimeout(1000); // 等翻牌進場動畫結束再截圖
  await shot('15-takeover-resumed.png', tab2);
  await shot('16-old-tab-taken-over.png');
  const tab2Footer = await tab2.locator('body').innerText();
  check('接手後回到同一房間', tab2Footer.includes(`房間：${code}`), `第二分頁顯示「房間：${code}」`);
  check('舊分頁被告知座位已移走', (await page.locator('[data-card-id]').count()) === 0, (await page.getByTestId('online-error').innerText()).replace(/\s+/g, ' '));

  // 6d. 關掉正在對戰的分頁，再開新分頁 → 對手看到斷線，新分頁自動以帳號找回座位
  await tab2.close();
  await guest.getByTestId('opponent-offline').waitFor({ timeout: 15000 });
  const tab3 = await context.newPage();
  await tab3.goto(ONLINE);
  await board(tab3).waitFor({ timeout: 15000 });
  await guest.getByTestId('opponent-offline').waitFor({ state: 'detached', timeout: 15000 });
  await page.waitForTimeout(1000); // 等翻牌進場動畫結束再截圖
  await shot('17-reopen-auto-resumed.png', tab3);
  await shot('18-guest-sees-reconnected.png', guest);
  check('關掉重開自動回到原座位', (await tab3.locator('body').innerText()).includes(`房間：${code}`), `新分頁沒有 reconnect token，以大廳帳號回到房間 ${code}`);
  check('對手看到帳號玩家重新連線', (await guest.getByTestId('opponent-offline').count()) === 0, '訪客畫面的「對手斷線」提示消失');

  // 6e. 帳號玩家與訪客把這一局打完，雙方都看到結算
  await playToEnd([tab3, guest]);
  await Promise.all([tab3, guest].map((p) => p.getByRole('heading', { name: /勝利！|平手！/ }).waitFor({ timeout: 15000 })));
  await tab3.waitForTimeout(2000); // 等結算動畫
  await shot('20-match-finished.png', tab3);
  await shot('21-guest-match-finished.png', guest);
  const endText = await tab3.locator('body').innerText();
  const endHeading = (await tab3.getByRole('heading', { name: /勝利！|平手！/ }).innerText()).trim();
  check('完整一局打到結算', (await again(tab3).isVisible()) && (await again(guest).isVisible()) && endText.includes(account.name), `結算標題「${endHeading}」，雙方都出現「再玩一次」`);

  // 離開對局，讓後面的步驟從沒有座位開始
  await tab3.getByRole('button', { name: '返回選單' }).click();
  await tab3.close();
  await guestContext.close();

  // 7. 負向：沒票、竄改、別款遊戲的票證都被拒
  const negatives = await page.evaluate(async ({ lobby, server }) => {
    const sdk = await import(`${lobby}/sdk/yc-game-auth.js`);
    const good = (await sdk.ticket('memory')).ticket;
    const [h, p, s] = good.split('.');
    const fromB64 = (v) => new TextDecoder().decode(Uint8Array.from(atob(v.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));
    const toB64 = (v) => btoa(String.fromCharCode(...new TextEncoder().encode(v))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const payload = JSON.parse(fromB64(p));
    const forged = toB64(JSON.stringify({ ...payload, sub: 'u_admin', name: '冒名者' }));
    const other = (await sdk.ticket('cheaty-mages')).ticket;
    const call = async (label, ticket) => {
      const r = await fetch(`${server}/api/lobby/me`, { headers: ticket ? { authorization: `Bearer ${ticket}` } : {} });
      return { label, status: r.status, body: await r.json() };
    };
    const first = await call('正確票證', good);
    return [
      first,
      await call('沒帶票證', null),
      await call('竄改 sub/name', `${h}.${forged}.${s}`),
      await call('給詐賭巫師的票證', other),
      await call('同一張票證再用一次', good),
    ];
  }, { lobby: LOBBY, server: SERVER });
  const [good, none, forged, other, replayed] = negatives;
  check('正確票證 200', good.status === 200, JSON.stringify(good.body));
  check('沒帶票證 401', none.status === 401, JSON.stringify(none.body));
  check('竄改票證 401', forged.status === 401, JSON.stringify(forged.body));
  check('其他遊戲票證 401', other.status === 401, JSON.stringify(other.body));
  check('重用票證 401', replayed.status === 401 && replayed.body.error === '票證已使用過', JSON.stringify(replayed.body));

  // 8. 手機版
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'zh-TW' });
  await mobile.addCookies(await context.cookies());
  const mpage = await mobile.newPage();
  await mpage.goto(ONLINE);
  await waitStatus('verified', mpage);
  await mpage.screenshot({ path: join(SHOT_DIR, '09-mobile-verified.png') });
  const scrollWidth = await mpage.evaluate(() => document.documentElement.scrollWidth);
  check('手機版顯示已驗證且不橫向捲動', scrollWidth <= 390, `scrollWidth=${scrollWidth}`);
  await mobile.close();

  // 9. 從遊戲登出 → 遊戲與大廳都回訪客（新分頁，對局重連 token 只存在原分頁的 sessionStorage）
  await page.close();
  page = await context.newPage();
  await page.goto(ONLINE);
  await waitStatus('verified');
  await page.getByTestId('lobby-account').getByRole('button', { name: '登出' }).click();
  await waitStatus('guest');
  await shot('10-game-signed-out.png');
  check('遊戲內登出後為訪客', (await status()) === 'guest', 'LobbyAccountBar data-status=guest');
  await page.goto(LOBBY);
  await page.waitForLoadState('networkidle');
  await shot('11-lobby-signed-out.png');
  const after = await page.evaluate(async () => (await fetch('/api/session')).json());
  check('大廳 session 已清除', after.user === null, `GET /api/session → user=${JSON.stringify(after.user)}`);

  // 10. 登出後以訪客建房：不帶票證，座位沒有「✓ 大廳帳號」
  await page.goto(ONLINE);
  await waitStatus('guest');
  await page.getByRole('button', { name: '創建房間' }).click();
  await page.getByPlaceholder('輸入名字...').fill('登出後訪客');
  await page.locator('form').getByRole('button', { name: '創建房間' }).click();
  await page.getByTestId('room-code').waitFor({ timeout: 15000 });
  await shot('19-guest-join-after-logout.png');
  const guestSeat = await page.locator('body').innerText();
  check('登出後以訪客入座', guestSeat.includes('登出後訪客') && (await page.getByTestId('seat-verified').count()) === 0, '座位顯示「登出後訪客」，沒有「✓ 大廳帳號」');
} finally {
  writeFileSync(join(SHOT_DIR, 'results.json'), `${JSON.stringify({ lobby: LOBBY, game: GAME, server: SERVER, email: account.email, results }, null, 2)}\n`);
  await browser.close();
}

const failed = results.filter((r) => !r.pass);
console.log(`${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
