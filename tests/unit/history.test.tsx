// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { VictoryScreen } from '../../src/components/VictoryScreen'
import { gameHistory } from '../../src/utils/gameHistory'
import type { Player, VictoryData } from '../../src/types'

vi.mock('../../src/utils/sound', () => ({ soundManager: { playVictory: vi.fn() } }))

const player = (name: string, score: number): Player => ({
  id: name, name, score, avatar: '', isReady: true, isConnected: true, collectedCards: [],
})
const secondPlayerWins: VictoryData = {
  winner: player('乙', 5), loser: player('甲', 3), finalScores: [3, 5], isDraw: false,
}
const show = (victoryData: VictoryData) =>
  render(<VictoryScreen victoryData={victoryData} onPlayAgain={vi.fn()} onExit={vi.fn()} />)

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

  it('HIS-2 缺口：App 傳入的結算資料沒有模式、棋盤與時間，不會存檔', () => {
    show(secondPlayerWins)
    expect(gameHistory.getHistory()).toEqual([])
  })

  it('HIS-3 缺口：補齊欄位後，玩家 2 獲勝仍記成 player1 勝且分數對錯人', () => {
    show({ ...secondPlayerWins, gameMode: 'local', gridSize: '4x4', duration: 60 })
    expect(gameHistory.getHistory()[0]).toMatchObject({
      winner: 'player1', player1: { name: '乙', score: 3 }, player2: { name: '甲', score: 5 },
    })
  })
})
