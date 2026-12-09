// @vitest-environment jsdom
import { StrictMode } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HistoryPanel } from '../../src/components/HistoryPanel'
import { VictoryScreen } from '../../src/components/VictoryScreen'
import { buildGameRecord, gameHistory } from '../../src/utils/gameHistory'
import { toVictoryData } from '../../src/utils/victory'
import type { Player, VictoryData } from '../../src/types'

vi.mock('../../src/utils/sound', () => ({ soundManager: { playVictory: vi.fn() } }))

const player = (name: string, score: number): Player => ({
  id: name, name, score, avatar: '', isReady: true, isConnected: true, collectedCards: [],
})
const record = buildGameRecord({
  gameId: 'local-1000',
  mode: 'local',
  gridSize: '4x4',
  seats: [{ name: '甲', score: 3 }, { name: '乙', score: 5 }],
  startedAt: 1_000,
  endedAt: 61_000,
})
const show = (victoryData: VictoryData) =>
  render(
    <StrictMode>
      <VictoryScreen victoryData={victoryData} onPlayAgain={vi.fn()} onExit={vi.fn()} />
    </StrictMode>,
  )

beforeEach(() => localStorage.clear())
afterEach(cleanup)

describe('戰績', () => {
  it('HIS-1 只保留最近 50 場', () => {
    for (let i = 1; i <= 51; i++) {
      gameHistory.saveGame({
        mode: 'local', gridSize: '4x4', winner: 'player1', duration: i,
        player1: { name: '甲', score: 5 }, player2: { name: '乙', score: 3 },
      })
    }
    const saved = gameHistory.getHistory()
    expect(saved).toHaveLength(50)
    expect([saved[0].duration, saved[49].duration]).toEqual([51, 2])
  })

  it('HIS-2 結算畫面有紀錄才存檔', () => {
    show(toVictoryData(player('甲', 3), player('乙', 5)))
    expect(gameHistory.getHistory()).toEqual([])
    cleanup()
    show(toVictoryData(player('甲', 3), player('乙', 5), record))
    expect(gameHistory.getHistory()).toHaveLength(1)
  })

  it('HIS-3 玩家 2 獲勝時記成 player2 勝，分數依座位', () => {
    show(toVictoryData(player('甲', 3), player('乙', 5), record))
    expect(gameHistory.getHistory()[0]).toMatchObject({
      gameId: 'local-1000', mode: 'local', gridSize: '4x4', duration: 60,
      winner: 'player2', player1: { name: '甲', score: 3 }, player2: { name: '乙', score: 5 },
    })
  })

  it('HIS-4 同一局重複渲染或重新掛載只存一筆', () => {
    show(toVictoryData(player('甲', 3), player('乙', 5), record))
    cleanup()
    show(toVictoryData(player('甲', 3), player('乙', 5), record))
    expect(gameHistory.getHistory()).toHaveLength(1)
  })

  it('HIS-5 平手記成 draw', () => {
    const draw = buildGameRecord({ gameId: 'ai-1', mode: 'ai', gridSize: '4x6', startedAt: 0, endedAt: 0,
      seats: [{ name: '甲', score: 6 }, { name: 'AI 🤖', score: 6 }] })
    expect(draw).toMatchObject({ winner: 'draw', duration: 0 })
  })

  it('HIS-8 有觀看者視角時，輸家看到「落敗」、贏家看到「勝利」', () => {
    show(toVictoryData(player('我', 2), player('對手', 6), undefined, { viewerIsFirst: true }))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('落敗')
    cleanup()
    show(toVictoryData(player('我', 6), player('對手', 2), undefined, { viewerIsFirst: true }))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('勝利')
  })

  it('HIS-9 同機雙人（無視角）維持中性「勝利」標題', () => {
    show(toVictoryData(player('甲', 2), player('乙', 6)))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('勝利')
  })

  it('HIS-6 選單的戰績區顯示統計與最近對局', () => {
    gameHistory.saveGame(record)
    render(<HistoryPanel />)
    expect(screen.getByText(/共 1 場/)).toBeTruthy()
    expect(screen.getAllByTestId('history-row')).toHaveLength(1)
    expect(screen.getByText('乙 勝')).toBeTruthy()
  })

  it('HIS-10 AI 與線上戰績以本機玩家視角顯示勝／敗／平，最多 3 筆', () => {
    const game = (gameId: string, mode: 'ai' | 'online', a: number, b: number, at: number) =>
      buildGameRecord({ gameId, mode, gridSize: '6x6', startedAt: at, endedAt: at + 1000,
        seats: [{ name: '我', score: a }, { name: mode === 'ai' ? 'AI・輕鬆' : '對手', score: b }] })
    gameHistory.saveGame(game('o-1', 'online', 9, 9, 1))
    gameHistory.saveGame(game('o-2', 'online', 2, 7, 2))
    gameHistory.saveGame(game('a-1', 'ai', 8, 6, 3))
    gameHistory.saveGame(record)
    render(<HistoryPanel />)
    const rows = screen.getAllByTestId('history-row').map((row) => row.textContent)
    expect(rows).toHaveLength(3)
    expect(rows.find((t) => t?.includes('AI・輕鬆'))).toMatch(/8 對 6勝$/)
    expect(rows.find((t) => t?.includes('線上'))).toMatch(/2 對 7敗$/)
  })

  it('HIS-7 沒有戰績時顯示空狀態', () => {
    render(<HistoryPanel />)
    expect(screen.getByText(/還沒有戰績/)).toBeTruthy()
  })
})
