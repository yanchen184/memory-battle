import { describe, expect, it } from 'vitest'
import type { RoomCard, RoomState } from '../../src/hooks/useWebSocket'
import { buildOnlineRecord, DEV_WS_URL, resolveWsUrl, toBoardCards, toSeatPlayers } from '../../src/utils/online'

const card = (id: number, symbolId: number | null, matchedBy: number | null): RoomCard => ({
  id, symbolId, symbol: symbolId === null ? null : `S${symbolId}`,
  isFlipped: false, isMatched: matchedBy !== null, matchedBy,
})

const room = (overrides: Partial<RoomState> = {}): RoomState => ({
  id: 'ABCD1234',
  gridSize: '4x4',
  status: 'finished',
  players: [
    { id: 'p0', name: '房主', avatar: '👤', score: 1, isReady: true, isConnected: true },
    { id: 'p1', name: '來賓', avatar: '👤', score: 2, isReady: true, isConnected: false },
  ],
  cards: [card(0, 7, 1), card(1, 7, 1), card(2, 3, 0), card(3, 3, 0), card(4, 9, 1), card(5, 9, 1), card(6, null, null)],
  currentPlayerIndex: 0,
  matchedPairs: 3,
  totalPairs: 8,
  turnTimeLeft: 30,
  startedAt: 10_000,
  endedAt: 70_000,
  ...overrides,
})

describe('線上房間轉換', () => {
  it('ONL-1 未翻開的牌顯示問號，配對者 0/1 轉成玩家 1/2', () => {
    const [matchedByGuest, , matchedByHost, , , , hidden] = toBoardCards(room().cards)
    expect(matchedByGuest).toMatchObject({ id: '0', symbol: 'S7', matchedBy: 2 })
    expect(matchedByHost).toMatchObject({ matchedBy: 1 })
    expect(hidden).toMatchObject({ symbol: '?', pairId: -1, matchedBy: null })
  })

  it('ONL-2 收集的牌每對只算一張，連線狀態來自 server', () => {
    const [host, guest] = toSeatPlayers(room())
    expect(host.collectedCards).toEqual([{ pairId: 3, symbol: 'S3' }])
    expect(guest.collectedCards).toEqual([{ pairId: 7, symbol: 'S7' }, { pairId: 9, symbol: 'S9' }])
    expect([host.isConnected, guest.isConnected]).toEqual([true, false])
  })

  it('ONL-3 空座位補預設名稱且視為未連線', () => {
    const [, empty] = toSeatPlayers(room({ players: [room().players[0]] }))
    expect(empty).toMatchObject({ name: '玩家 2', score: 0, isConnected: false })
  })

  it('ONL-4 座位 1 的玩家分數較高時，戰績記成本機玩家勝', () => {
    expect(buildOnlineRecord(room(), 1)).toMatchObject({
      gameId: 'online-ABCD1234-10000', mode: 'online', gridSize: '4x4', duration: 60,
      winner: 'player1', player1: { name: '來賓', score: 2 }, player2: { name: '房主', score: 1 },
    })
    expect(buildOnlineRecord(room(), 0)).toMatchObject({ winner: 'player2', player1: { name: '房主' } })
  })

  it('ONL-5 未結束、缺時間或座位不明時不產生戰績', () => {
    expect(buildOnlineRecord(room({ status: 'playing' }), 0)).toBeUndefined()
    expect(buildOnlineRecord(room({ endedAt: null }), 0)).toBeUndefined()
    expect(buildOnlineRecord(room(), 2)).toBeUndefined()
  })
})

describe('線上後端位址', () => {
  it('ONL-6 有設 VITE_WS_URL 時一律使用它（去掉前後空白）', () => {
    expect(resolveWsUrl(' wss://example.test/ws/memory-battle ', false)).toBe('wss://example.test/ws/memory-battle')
    expect(resolveWsUrl('ws://localhost:3102', true)).toBe('ws://localhost:3102')
  })

  it('ONL-7 未設定時開發模式連本機 server，正式建置不連任何後端', () => {
    expect(resolveWsUrl(undefined, true)).toBe(DEV_WS_URL)
    expect(resolveWsUrl(undefined, false)).toBeNull()
    expect(resolveWsUrl('   ', false)).toBeNull()
  })
})
