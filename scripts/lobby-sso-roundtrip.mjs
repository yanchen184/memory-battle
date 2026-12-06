// 大廳統一帳號 round-trip：大廳登入 → 進記憶翻牌線上模式 → 伺服器驗票入座 → 對手加入開局 → 竄改票證被拒 → 登出。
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
  await shot('07-match-started.png');
  await shot('08-guest-view.png', guest);
  const guestBoard = await guest.locator('body').innerText();
  check('訪客加入後開局，對手看到帳號名稱', guestBoard.includes(account.name), `訪客畫面含「${account.name}」`);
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
    return [
      await call('正確票證', good),
      await call('沒帶票證', null),
      await call('竄改 sub/name', `${h}.${forged}.${s}`),
      await call('給詐賭巫師的票證', other),
    ];
  }, { lobby: LOBBY, server: SERVER });
  const [good, none, forged, other] = negatives;
  check('正確票證 200', good.status === 200, JSON.stringify(good.body));
  check('沒帶票證 401', none.status === 401, JSON.stringify(none.body));
  check('竄改票證 401', forged.status === 401, JSON.stringify(forged.body));
  check('其他遊戲票證 401', other.status === 401, JSON.stringify(other.body));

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
} finally {
  writeFileSync(join(SHOT_DIR, 'results.json'), `${JSON.stringify({ lobby: LOBBY, game: GAME, server: SERVER, email: account.email, results }, null, 2)}\n`);
  await browser.close();
}

const failed = results.filter((r) => !r.pass);
console.log(`${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
