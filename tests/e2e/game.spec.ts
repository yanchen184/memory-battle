import { expect, test, type Page } from '@playwright/test'

const HEAD = 'http://localhost:5291/memory-battle/'
const DEPLOYED = 'http://localhost:5292/memory-battle/'

const faces = (page: Page) => page.locator('.card-front').allInnerTexts()
const again = (page: Page) => page.getByRole('button', { name: '再玩一次' })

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
  await expect(page.getByRole('heading', { name: /勝利！|平手！/ })).toBeVisible()
  await page.waitForTimeout(2000)
  await page.screenshot({ path: `dist/test-results/${name}.png` })
}

const history = (page: Page) => page.evaluate(() => localStorage.getItem('memory_battle_history'))

test('UI-1 缺口：目前的 HEAD 畫面打不開', async ({ page }) => {
  const failed = page.waitForResponse((r) => r.url().includes('useWebSocket.ts') && r.status() === 500)
  await page.goto(HEAD)
  await failed
  await expect(page.getByText('本地雙人對戰')).toHaveCount(0)
  await expect(page.locator('#root')).toBeEmpty()
})

test('UI-2 已部署版：本地雙人可玩到結算並再玩一局，戰績沒有存檔', async ({ page }) => {
  await page.goto(DEPLOYED)
  await page.getByRole('button', { name: '本地雙人對戰' }).click()
  await page.locator('#player1').fill('甲')
  await page.locator('#player2').fill('乙')
  await page.getByRole('button', { name: '開始遊戲' }).click()
  await expect(page.locator('[data-card-id]')).toHaveCount(16)
  await playToEnd([page])
  await shootResult(page, 'local-end')
  expect(await history(page)).toBeNull()
  await again(page).click()
  await page.getByRole('button', { name: '開始遊戲' }).click()
  await expect(page.locator('[data-card-id]')).toHaveCount(16)
  await expect.poll(async () => (await faces(page)).join('').trim()).toBe('')
  await page.waitForTimeout(1500)
  await page.screenshot({ path: 'dist/test-results/local-again.png' })
})

test('UI-3 已部署版：與 AI 對戰可玩到結算', async ({ page }) => {
  await page.goto(DEPLOYED)
  await page.getByRole('button', { name: '挑戰完美 AI' }).click()
  await page.locator('#player1').fill('甲')
  await page.getByRole('button', { name: '開始遊戲' }).click()
  await expect(page.locator('[data-card-id]')).toHaveCount(16)
  await playToEnd([page])
  await shootResult(page, 'ai-end')
  expect(await history(page)).toBeNull()
})

test('UI-4 已部署版搭配 repo 內 server：兩人線上對戰可玩到結算，一人按再玩就開新局', async ({ browser }) => {
  const pages = await Promise.all([0, 1].map(async () => (await browser.newContext()).newPage()))
  for (const [i, page] of pages.entries()) {
    await page.goto(DEPLOYED)
    await page.getByRole('button', { name: '線上對戰' }).click()
    await page.getByRole('button', { name: '創建房間' }).click()
    await page.getByPlaceholder('輸入名字...').fill(['甲', '乙'][i])
    await page.getByRole('button', { name: '創建房間' }).click()
  }
  await expect(pages[0].locator('[data-card-id]')).toHaveCount(16)
  await pages[0].screenshot({ path: 'dist/test-results/online-start.png' })
  await playToEnd(pages)
  await shootResult(pages[0], 'online-end')
  expect(await history(pages[0])).toBeNull()
  await again(pages[0]).click()
  for (const page of pages) {
    await expect(again(page)).toBeHidden()
    await expect.poll(async () => (await faces(page)).join('').trim()).toBe('')
  }
  await pages[0].waitForTimeout(1500)
  await pages[0].screenshot({ path: 'dist/test-results/online-again.png' })
})
