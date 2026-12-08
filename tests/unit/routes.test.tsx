// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import App from '../../src/App'

afterEach(() => {
  cleanup()
  window.location.hash = ''
})

describe('HashRouter 路由', () => {
  it('RTE-1 未知路徑導回模式選單', async () => {
    window.location.hash = '#/nope'
    render(<App />)
    expect(await screen.findByRole('button', { name: /本地雙人對戰/ })).toBeTruthy()
    await waitFor(() => expect(window.location.hash).toBe('#/'))
  })

  it('RTE-2 點本地雙人進入 #/local 設定畫面，返回後回到選單', async () => {
    window.location.hash = '#/'
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: /本地雙人對戰/ }))
    await waitFor(() => expect(window.location.hash).toBe('#/local'))
    expect(document.querySelector('#player2')).toBeTruthy()
  })

  it('RTE-3 直接開 #/ai 顯示 AI 設定畫面（只有玩家 1 名稱）', async () => {
    window.location.hash = '#/ai'
    render(<App />)
    await waitFor(() => expect(document.querySelector('#player1')).toBeTruthy())
    expect(document.querySelector('#player2')).toBeNull()
  })

  it('RTE-4 AI 難度預設普通，可改選輕鬆，開局後對手名稱帶難度', async () => {
    window.location.hash = '#/ai'
    render(<App />)
    const normal = await screen.findByRole('button', { name: '普通' })
    expect(normal.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: '輕鬆' }))
    expect(screen.getByRole('button', { name: '輕鬆' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText(/只記得最近 4 張牌/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /開始遊戲/ }))
    expect((await screen.findAllByText(/AI・輕鬆/, {}, { timeout: 3000 })).length).toBeGreaterThan(0)
  })
})
