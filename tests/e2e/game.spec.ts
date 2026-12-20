import { expect, test, type Browser, type BrowserContextOptions, type Page } from '@playwright/test'

const APP = 'http://localhost:5292/memory-battle/'
const SHOTS = 'dist/test-results'

const faces = (page: Page) => page.locator('.card-front').allInnerTexts()
const again = (page: Page) => page.getByRole('button', { name: '再玩一次' })
const history = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('memory_battle_history') ?? '[]') as { mode: string }[])

// 記住翻開過的牌，輪到自己就翻牌，直到出現結算畫面。
async function playToEnd(pages: Page[]): Promise<void> {
  const seen = new Map<number, string>()
  for (;;) {
    for (const page of pages) {
      if (await again(page).isVisible()) return
      if (pages.length > 1 && !(await page.getByText('▶ 你的回合！').isVisible())) continue
      const shown = (await faces(page)).map((text) => text.trim())
      shown.forEach((text, i) => { if (text && text !== '...') seen.set(i, text) })
      const hidden = shown.flatMap((text, i) => (text ? [] : [i]))
      const single = shown.findIndex((text) => text && shown.filter((t) => t === text).length === 1)
      const mate = hidden.find((i) => i !== single && seen.get(i) === shown[single])
      const known = hidden.find((i) => seen.has(i) && hidden.some((j) => j !== i && seen.get(j) === seen.get(i)))
      const unseen = hidden.find((i) => !seen.has(i))
      const pick = single >= 0 ? (mate ?? unseen) : (known ?? unseen)
      if (pick !== undefined) {
        await page.locator('[data-card-id]').nth(pick).click({ timeout: 3000 }).catch(async (error) => {
          if (!(await again(page).isVisible())) throw error
        })
      }
      await page.waitForTimeout(450)
    }
  }
}

async function shootResult(page: Page, name: string): Promise<void> {
  await expect(page.getByRole('heading', { name: /勝利！|平手！|落敗/ })).toBeVisible()
  await page.waitForTimeout(2000)
  await page.screenshot({ path: `${SHOTS}/${name}.png` })
}

async function startLocal(page: Page, mode: '本地雙人對戰' | '挑戰 AI'): Promise<void> {
  await page.goto(APP)
  await page.getByRole('button', { name: mode }).click()
  await page.locator('#player1').fill('甲')
  if (mode === '本地雙人對戰') await page.locator('#player2').fill('乙')
  await page.getByRole('button', { name: '開始遊戲' }).click()
  await expect(page.locator('[data-card-id]')).toHaveCount(16)
}

async function openRoom(browser: Browser, options: BrowserContextOptions = {}): Promise<[Page, Page]> {
  const [host, guest] = await Promise.all([0, 1].map(async () => (await browser.newContext(options)).newPage()))
  await host.goto(APP)
  await host.getByRole('button', { name: '線上對戰' }).click()
  await host.getByRole('button', { name: '創建房間' }).click()
  await host.getByPlaceholder('輸入名字...').fill('甲')
  await host.getByRole('button', { name: '創建房間' }).click()
  const code = (await host.getByTestId('room-code').innerText()).trim()
  expect(code).toMatch(/^[A-Z0-9]{8}$/)
  await host.screenshot({ path: `${SHOTS}/${options.isMobile ? 'mobile-' : ''}online-waiting.png` })

  await guest.goto(APP)
  await guest.getByRole('button', { name: '線上對戰' }).click()
  await guest.getByRole('button', { name: '加入房間' }).click()
  await guest.getByPlaceholder('輸入名字...').fill('乙')
  await guest.getByLabel('房間代碼').fill(code)
  await guest.getByRole('button', { name: '加入房間' }).click()
  for (const page of [host, guest]) await expect(page.locator('[data-card-id]')).toHaveCount(16)
  return [host, guest]
}

test('UI-1 HEAD 首頁打得開，三種模式與戰績區都在', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(APP)
  for (const name of ['本地雙人對戰', '挑戰 AI', '線上對戰']) {
    await expect(page.getByRole('button', { name })).toBeVisible()
  }
  await expect(page.getByTestId('history-panel')).toContainText('還沒有戰績')
  await page.screenshot({ path: `${SHOTS}/home.png` })
  expect(errors).toEqual([])
})

test('UI-6 正式建置的 CSS 以字型 @import 開頭，瀏覽器實際載入 Press Start 2P', async ({ page }) => {
  await page.goto(APP)
  const href = await page.locator('link[rel="stylesheet"]').first().getAttribute('href')
  const css = await (await page.request.get(new URL(href!, APP).href)).text()
  expect(css.startsWith('@import"https://fonts.googleapis.com/css2?family=Press+Start+2P')).toBe(true)
  await expect.poll(() => page.evaluate(async () => {
    await document.fonts.ready
    return [...document.fonts].some((face) => face.family.includes('Press Start 2P') && face.status === 'loaded')
  })).toBe(true)
})

test('UI-2 本地雙人玩到結算存一筆戰績，再玩一局後回選單看得到', async ({ page }) => {
  await startLocal(page, '本地雙人對戰')
  await playToEnd([page])
  await shootResult(page, 'local-end')
  expect((await history(page)).map((r) => r.mode)).toEqual(['local'])
  await again(page).click()
  await expect(page.locator('[data-card-id]')).toHaveCount(16)
  await expect.poll(async () => (await faces(page)).join('').trim()).toBe('')
  await page.getByRole('button', { name: '返回選單' }).click()
  await expect(page.getByTestId('history-row')).toHaveCount(1)
  await expect(page.getByTestId('history-row')).toContainText('本地')
  await page.screenshot({ path: `${SHOTS}/home-history.png` })
})

test('UI-3 與 AI 對戰玩到結算，戰績記為 AI 模式', async ({ page }) => {
  await startLocal(page, '挑戰 AI')
  await playToEnd([page])
  await shootResult(page, 'ai-end')
  expect((await history(page)).map((r) => r.mode)).toEqual(['ai'])
  await page.getByRole('button', { name: '🏠 返回選單' }).click()
  await expect(page.getByTestId('history-row').first()).toContainText('AI')
})

test('UI-4 線上以房號加入，中途重新整理會回到原座位，打完雙方各存一筆戰績', async ({ browser }) => {
  const [host, guest] = await openRoom(browser)
  await host.screenshot({ path: `${SHOTS}/online-start.png` })

  await guest.reload()
  await expect(host.getByTestId('opponent-offline')).toBeVisible()
  await host.screenshot({ path: `${SHOTS}/online-opponent-offline.png` })
  await expect(guest.locator('[data-card-id]')).toHaveCount(16)
  await expect(guest.getByText('房間：').filter({ visible: true })).toBeVisible()
  await expect(host.getByTestId('opponent-offline')).toBeHidden()

  await playToEnd([host, guest])
  await shootResult(host, 'online-end')
  const titles = await Promise.all([host, guest].map(async (p) => (await p.getByRole('heading', { level: 1 }).innerText()).trim()))
  expect(titles.every((t) => t.includes('平手')) || (titles.includes('😢 落敗') && titles.some((t) => t.includes('勝利')))).toBe(true)
  for (const page of [host, guest]) {
    await expect.poll(async () => (await history(page)).map((r) => r.mode)).toEqual(['online'])
  }
  await again(host).click()
  for (const page of [host, guest]) {
    await expect(again(page)).toBeHidden()
    await expect.poll(async () => (await faces(page)).join('').trim()).toBe('')
  }
})

const MOBILE: BrowserContextOptions = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }

test.describe('手機版 390×844', () => {
  test.use(MOBILE)

  const noHorizontalScroll = (page: Page) =>
    expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

  test('UI-5 首頁、本地棋盤、結算與線上對局都不會橫向捲動', async ({ page, browser }) => {
    await page.goto(APP)
    await noHorizontalScroll(page)
    await page.screenshot({ path: `${SHOTS}/mobile-home.png`, fullPage: true })

    await startLocal(page, '本地雙人對戰')
    await noHorizontalScroll(page)
    await page.screenshot({ path: `${SHOTS}/mobile-local.png`, fullPage: true })
    await playToEnd([page])
    await shootResult(page, 'mobile-local-end')

    const [host] = await openRoom(browser, MOBILE)
    await noHorizontalScroll(host)
    const footer = host.locator('footer')
    const [footerBox, card, label, info] = await Promise.all([
      footer.boundingBox(),
      footer.locator('.player-info').boundingBox(),
      footer.getByText('▶ 你的回合').boundingBox(),
      host.getByText(/^房間：/).filter({ visible: true }).boundingBox(),
    ])
    // 手機版回合標籤在自己的玩家列內；房號列在分數條下方，不被底部玩家列蓋住
    expect(label!.x).toBeGreaterThanOrEqual(card!.x)
    expect(label!.x + label!.width).toBeLessThanOrEqual(card!.x + card!.width)
    expect(label!.y).toBeGreaterThanOrEqual(card!.y)
    expect(label!.y + label!.height).toBeLessThanOrEqual(card!.y + card!.height)
    expect(info!.y + info!.height).toBeLessThanOrEqual(footerBox!.y)
    await host.screenshot({ path: `${SHOTS}/mobile-online.png`, fullPage: true })
  })
})
