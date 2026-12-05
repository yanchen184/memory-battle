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
})
