/**
 * L3 規則矩陣：本地／AI 模式的規則函式，逐條對照記憶翻牌（Concentration）原規則。
 * 原規則與本作偏離處見 docs/acceptance.md。
 */
import { describe, expect, it } from 'vitest'
import { createMatch, flipCard, resolveFlipped, tickTimer } from '../../src/game/rules'
import { pick, seededRng } from '../../src/game/rng'
import { GAME_CONFIG } from '../../src/utils/constants'
import type { CardData, GameState, Player } from '../../src/types'

const player = (id: string): Player => ({
  id, name: id, avatar: '', score: 0, isReady: true, isConnected: true, collectedCards: [],
})
const card = (id: string, pairId: number): CardData => ({
  id, pairId, symbol: String(pairId), isFlipped: false, isMatched: false, matchedBy: null,
})
// a/b/c 各一對
const deck = () => [card('a1', 1), card('b1', 2), card('a2', 1), card('b2', 2), card('c1', 3), card('c2', 3)]
const start = (): GameState => createMatch([player('p1'), player('p2')], deck())
const play = (state: GameState, ...ids: string[]) =>
  resolveFlipped(ids.reduce((s, id) => flipCard(s, id), state))
const scores = (s: GameState) => s.players!.map((p) => p.score)

describe('L3 規則矩陣', () => {
  it.each([
    ['配對成功：得 1 分、牌留在場上標記、同一人續翻', ['a1', 'a2'], { turn: 1, scores: [1, 0], matched: 1 }],
    ['配對失敗：不得分、兩張蓋回、換對手', ['a1', 'b1'], { turn: 2, scores: [0, 0], matched: 0 }],
  ] as const)('R-%#  %s', (_, ids, expected) => {
    const next = play(start(), ...ids)
    expect(next.currentTurn).toBe(expected.turn)
    expect(scores(next)).toEqual(expected.scores)
    expect(next.matchedPairs).toBe(expected.matched)
    expect(next.flippedCards).toEqual([])
    const touched = next.cards.filter((c) => ids.includes(c.id))
    expect(touched.every((c) => c.isMatched === (expected.matched === 1))).toBe(true)
    expect(touched.every((c) => c.isFlipped === (expected.matched === 1))).toBe(true)
    expect(next.turnTimeLeft).toBe(GAME_CONFIG.TURN_TIME_LIMIT)
  })

  it.each([
    ['同一張牌不能翻兩次', (s: GameState) => flipCard(flipCard(s, 'a1'), 'a1'), ['a1']],
    ['已配對的牌不能再翻', (s: GameState) => flipCard(play(s, 'a1', 'a2'), 'a1'), []],
    ['一回合最多翻兩張', (s: GameState) => flipCard(flipCard(flipCard(s, 'a1'), 'b1'), 'c1'), ['a1', 'b1']],
    ['不存在的牌不能翻', (s: GameState) => flipCard(s, 'zz'), []],
  ] as const)('R-翻牌防護：%s', (_, act, flipped) => {
    expect(act(start()).flippedCards).toEqual(flipped)
  })

  it('R-結束：最後一對配完即結束，多者勝', () => {
    const end = play(play(play(start(), 'a1', 'a2'), 'b1', 'b2'), 'c1', 'c2')
    expect(end.phase).toBe('GAME_OVER')
    expect(end.winner).toBe(1)
    expect(flipCard(end, 'a1')).toBe(end)
  })

  it('R-平手：雙方對數相同判 DRAW', () => {
    const cards = [1, 2, 3, 4].flatMap((p) => [card(`${p}a`, p), card(`${p}b`, p)])
    let s = createMatch([player('p1'), player('p2')], cards)
    s = play(play(s, '1a', '1b'), '2a', '2b') // 1 號連得 2 對
    s = play(s, '3a', '4a') // 失敗換 2 號
    expect(s.currentTurn).toBe(2)
    s = play(play(s, '3a', '3b'), '4a', '4b')
    expect(s.phase).toBe('GAME_OVER')
    expect(scores(s)).toEqual([2, 2])
    expect(s.winner).toBe('DRAW')
  })

  it('R-計時（本作家規）：倒數歸零時蓋回已翻的牌並換人', () => {
    let s = flipCard(start(), 'a1')
    for (let i = 0; i < GAME_CONFIG.TURN_TIME_LIMIT; i++) s = tickTimer(s)
    expect(s.currentTurn).toBe(2)
    expect(s.flippedCards).toEqual([])
    expect(s.cards.find((c) => c.id === 'a1')!.isFlipped).toBe(false)
    expect(s.turnTimeLeft).toBe(GAME_CONFIG.TURN_TIME_LIMIT)
  })

  it('R-計時：翻開第二張後暫停倒數，比對期間不會逾時', () => {
    const s = { ...flipCard(flipCard(start(), 'a1'), 'b1'), turnTimeLeft: 1 }
    expect(tickTimer(s)).toBe(s)
  })

  it('R-性質：任意合法翻牌序列下分數總和 = 已配對數，最終必定結束', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const rng = seededRng(seed)
      let s = start()
      while (s.phase === 'PLAYING') {
        const open = () => s.cards.filter((c) => !c.isMatched && !s.flippedCards.includes(c.id))
        s = flipCard(s, pick(open(), rng).id)
        s = resolveFlipped(flipCard(s, pick(open(), rng).id))
        expect(scores(s)[0] + scores(s)[1]).toBe(s.matchedPairs)
        expect(s.matchedPairs).toBeLessThanOrEqual(s.totalPairs)
      }
      expect(s.matchedPairs).toBe(s.totalPairs)
    }
  })
})
