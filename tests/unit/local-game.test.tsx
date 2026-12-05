// @vitest-environment jsdom
import { StrictMode } from 'react'
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useGameState } from '../../src/hooks/useGameState'
import { createCardDeck } from '../../src/utils/helpers'
import type { GridSize } from '../../src/types'

type Game = { current: ReturnType<typeof useGameState> }

const start = (grid: GridSize = '4x4', strict = false): Game => {
  const { result } = renderHook(() => useGameState(), strict ? { wrapper: StrictMode } : {})
  act(() => result.current.startGame('甲', '乙', grid))
  return result
}
const tick = (ms: number) => act(() => vi.advanceTimersByTime(ms))
const flip = (game: Game, id: string) => act(() => game.current.flipCard(id))
const cardsLeft = (game: Game) => game.current.gameState.cards.filter((c) => !c.isMatched)
const pair = (game: Game): [string, string] => {
  const [first, ...rest] = cardsLeft(game)
  return [first.id, rest.find((c) => c.pairId === first.pairId)!.id]
}
const mismatch = (game: Game): [string, string] => {
  const [first, ...rest] = cardsLeft(game)
  return [first.id, rest.find((c) => c.pairId !== first.pairId)!.id]
}
const play = (game: Game, ids: [string, string]) => {
  flip(game, ids[0])
  flip(game, ids[1])
  tick(0)
  tick(800)
}
const scores = (game: Game) => game.current.gameState.players!.map((p) => p.score)

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('本地規則', () => {
  it.each([['4x4', 8], ['4x6', 12], ['6x6', 18]] as const)('LOC-1 %s 有 %i 對，每種圖案兩張', (grid, pairs) => {
    const counts = createCardDeck(grid).reduce<Record<number, number>>(
      (all, c) => ({ ...all, [c.pairId]: (all[c.pairId] ?? 0) + 1 }), {})
    expect(Object.values(counts)).toEqual(Array(pairs).fill(2))
  })

  it('LOC-2 配對成功得 1 分、續翻並重設 30 秒', () => {
    const game = start()
    tick(5000)
    expect(game.current.gameState.turnTimeLeft).toBe(25)
    play(game, pair(game))
    expect(scores(game)).toEqual([1, 0])
    expect(game.current.gameState).toMatchObject({ currentTurn: 1, matchedPairs: 1, turnTimeLeft: 30 })
  })

  it('LOC-3 配對失敗蓋回並換人', () => {
    const game = start()
    play(game, mismatch(game))
    expect(scores(game)).toEqual([0, 0])
    expect(game.current.gameState.currentTurn).toBe(2)
    expect(game.current.gameState.cards.some((c) => c.isFlipped)).toBe(false)
  })

  it('LOC-4 30 秒未完成則蓋回並換人', () => {
    const game = start()
    flip(game, game.current.gameState.cards[0].id)
    tick(30_000)
    expect(game.current.gameState).toMatchObject({ currentTurn: 2, turnTimeLeft: 30, flippedCards: [] })
    expect(game.current.gameState.cards.some((c) => c.isFlipped)).toBe(false)
  })

  it('LOC-5 同一張牌點兩次、判定中翻第三張都無效', () => {
    const game = start()
    const [a, b] = mismatch(game)
    flip(game, a)
    flip(game, a)
    expect(game.current.gameState.flippedCards).toEqual([a])
    flip(game, b)
    flip(game, cardsLeft(game).find((c) => c.id !== a && c.id !== b)!.id)
    expect(game.current.gameState.flippedCards).toEqual([a, b])
  })

  it('LOC-6 全部配完後高分者勝', () => {
    const game = start()
    for (let i = 0; i < 8; i++) play(game, pair(game))
    expect(scores(game)).toEqual([8, 0])
    expect(game.current.gameState).toMatchObject({ phase: 'GAME_OVER', winner: 1 })
  })

  it('LOC-7 同分為平手', () => {
    const game = start()
    for (let i = 0; i < 4; i++) play(game, pair(game))
    play(game, mismatch(game))
    for (let i = 0; i < 4; i++) play(game, pair(game))
    expect(scores(game)).toEqual([4, 4])
    expect(game.current.gameState).toMatchObject({ phase: 'GAME_OVER', winner: 'DRAW' })
  })

  it('LOC-8 第二張牌翻開後停止計時，判定前不會逾時，分數算給翻牌者', () => {
    const game = start()
    const [a, b] = pair(game)
    tick(29_500)
    flip(game, a)
    flip(game, b)
    tick(0)
    tick(800)
    expect(scores(game)).toEqual([1, 0])
    expect(game.current.gameState).toMatchObject({ currentTurn: 1, turnTimeLeft: 30 })
  })

  it('LOC-9 判定前接近逾時，配對失敗只換一次人', () => {
    const game = start()
    const [a, b] = mismatch(game)
    tick(29_500)
    flip(game, a)
    flip(game, b)
    tick(0)
    tick(800)
    expect(game.current.gameState.currentTurn).toBe(2)
  })

  it('LOC-10 判定中離開再開局，新局第一次點牌有效且舊判定不會作用到新局', () => {
    const game = start()
    const [a, b] = mismatch(game)
    flip(game, a)
    flip(game, b)
    tick(0)
    act(() => game.current.resetGame())
    act(() => game.current.startGame('甲', '乙', '4x4'))
    const first = game.current.gameState.cards[0].id
    flip(game, first)
    tick(800)
    expect(game.current.gameState).toMatchObject({ flippedCards: [first], currentTurn: 1 })
  })

  it('LOC-11 StrictMode 開發模式下，配對一次只計 1 分並收集 1 對', () => {
    const game = start('4x4', true)
    play(game, pair(game))
    const player = game.current.gameState.players![0]
    expect([player.score, player.collectedCards!.length, game.current.gameState.matchedPairs]).toEqual([1, 1, 1])
  })
})
