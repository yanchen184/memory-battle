import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AIOpponent } from '../../src/utils/ai'
import type { CardData } from '../../src/types'

const card = (id: string, pairId: number): CardData => ({
  id, pairId, symbol: String(pairId), isFlipped: false, isMatched: false, matchedBy: null,
})
const deck = [card('a1', 1), card('b1', 2), card('a2', 1), card('b2', 2), card('c1', 3), card('c2', 3)]
const move = async (ai: AIOpponent, cards: CardData[], flipped: string[] = []) => {
  const result = ai.makeMove(cards, flipped)
  await vi.advanceTimersByTimeAsync(1500)
  return result
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('AI', () => {
  it('AI-1 已知一對時依序翻開那一對', async () => {
    const ai = new AIOpponent('hard')
    ai.rememberCard('b1', '2', 2)
    ai.rememberCard('b2', '2', 2)
    expect(await move(ai, deck)).toBe('b1')
    expect(await move(ai, deck.map((c) => (c.id === 'b1' ? { ...c, isFlipped: true } : c)), ['b1'])).toBe('b2')
  })

  it('AI-2 沒有已知配對時翻沒看過的牌', async () => {
    const ai = new AIOpponent('hard')
    for (const c of deck.slice(0, 2)) ai.rememberCard(c.id, c.symbol, c.pairId)
    for (let i = 0; i < 20; i++) expect(['a2', 'b2', 'c1', 'c2']).toContain(await move(ai, deck))
  })

  it('AI-3 改掉沒看過的牌面，選擇不變', async () => {
    const hidden = deck.map((c) => ({ ...c, pairId: 99, symbol: 'x' }))
    for (const random of [0, 0.3, 0.6, 0.99]) {
      vi.spyOn(Math, 'random').mockReturnValue(random)
      expect(await move(new AIOpponent('hard'), hidden)).toBe(await move(new AIOpponent('hard'), deck))
      expect(await move(new AIOpponent('hard'), hidden, ['a1'])).toBe(await move(new AIOpponent('hard'), deck, ['a1']))
    }
  })

  it('AI-4 easy 與 hard 的選擇相同，只差思考時間', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const pick = async (level: 'easy' | 'hard') => {
      const ai = new AIOpponent(level)
      for (const c of deck.slice(0, 3)) ai.rememberCard(c.id, c.symbol, c.pairId)
      return move(ai, deck)
    }
    expect(await pick('easy')).toBe(await pick('hard'))
  })
})
