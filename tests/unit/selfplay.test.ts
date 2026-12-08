/**
 * L4 代理指標：用正式規則與正式 AI 決策無頭自對打，量遊戲長度、強弱勝率、先後手公平與決策多樣性。
 * 合格區間與理由見 docs/acceptance.md「玩法」一節。
 */
import { describe, expect, it } from 'vitest'
import { playGame, type SelfPlayResult } from '../../src/game/selfplay'
import { AI_MEMORY_CAPACITY } from '../../src/utils/ai'
import type { GridSize } from '../../src/types'

const GAMES = 400
const GRIDS: GridSize[] = ['4x4', '4x6', '6x6']
const { easy, medium, hard } = AI_MEMORY_CAPACITY

const run = (grid: GridSize, caps: [number, number], salt: number, alternate = true, games = GAMES): SelfPlayResult[] =>
  Array.from({ length: games }, (_, i) => playGame(grid, caps, i * 7919 + salt, alternate && i % 2 ? 2 : 1))
const winRate = (games: SelfPlayResult[], seat: 1 | 2) =>
  games.reduce((sum, g) => sum + (g.winner === seat ? 1 : g.winner === 'DRAW' ? 0.5 : 0), 0) / games.length
const percentile = (values: number[], p: number) => [...values].sort((a, b) => a - b)[Math.floor(values.length * p)]

describe('L1 自對打不變量', () => {
  it.each(GRIDS)('%s 同種子同結果；分數總和等於對數；回合數不少於對數', (grid) => {
    const pairs = { '4x4': 8, '4x6': 12, '6x6': 18 }[grid]
    expect(playGame(grid, [medium, hard], 42)).toEqual(playGame(grid, [medium, hard], 42))
    for (const g of run(grid, [easy, hard], 5).slice(0, 50)) {
      expect(g.scores[0] + g.scores[1]).toBe(pairs)
      expect(g.turns).toBeGreaterThanOrEqual(pairs)
    }
  })
})

describe('L4 代理指標', () => {
  it.each([
    ['4x4', [10, 18]], ['4x6', [16, 30]], ['6x6', [28, 55]],
  ] as const)('遊戲長度：%s 普通對普通的回合中位數在 %j', (grid, [lo, hi]) => {
    const turns = run(grid, [medium, medium], 11).map((g) => g.turns)
    expect(percentile(turns, 0.5)).toBeGreaterThanOrEqual(lo)
    expect(percentile(turns, 0.5)).toBeLessThanOrEqual(hi)
    expect(percentile(turns, 0.9) - percentile(turns, 0.1)).toBeLessThanOrEqual(hi)
  })

  it.each(GRIDS)('實力有用：%s 完美對輕鬆 >70%%，相鄰難度強者 >55%%', (grid) => {
    expect(winRate(run(grid, [hard, easy], 21), 1)).toBeGreaterThan(0.7)
    expect(winRate(run(grid, [hard, medium], 23), 1)).toBeGreaterThan(0.55)
    expect(winRate(run(grid, [medium, easy], 25), 1)).toBeGreaterThan(0.55)
  })

  it.each(GRIDS)('先後手公平：%s 同難度固定由 1 號先手 2000 局，先手勝率 50±4%%', (grid) => {
    for (const cap of [medium, hard]) {
      const firstWins = winRate(run(grid, [cap, cap], 31, false, 2000), 1)
      expect(Math.abs(firstWins - 0.5)).toBeLessThanOrEqual(0.04)
    }
  })

  it('決策多樣性：探索翻牌的位置分布接近均勻（正規化熵 ≥ 0.95），不偏好固定角落', () => {
    const positions = run('6x6', [medium, medium], 41).flatMap((g) => g.explorePositions)
    const counts = Array<number>(36).fill(0)
    positions.forEach((p) => counts[p]++)
    const entropy = counts.reduce((h, c) => (c ? h - (c / positions.length) * Math.log(c / positions.length) : h), 0)
    expect(entropy / Math.log(36)).toBeGreaterThanOrEqual(0.95)
  })

  it('決策組成：普通難度會探索也會用記憶配對，兩者各占 20% 以上', () => {
    const totals = run('4x6', [medium, medium], 51).reduce(
      (all, g) => ({ explore: all.explore + g.decisions.explore, memory: all.memory + g.decisions['known-pair'] + g.decisions['match-first'] }),
      { explore: 0, memory: 0 })
    const share = totals.explore / (totals.explore + totals.memory)
    expect(share).toBeGreaterThan(0.2)
    expect(share).toBeLessThan(0.8)
  })
})
