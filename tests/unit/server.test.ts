import { spawn, type ChildProcess } from 'node:child_process'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { WebSocket } from 'ws'

const PORT = '3101'
interface Message { type: string; [field: string]: unknown }

let server: ChildProcess
const sockets: WebSocket[] = []

class Client {
  private readonly queue: Message[] = []
  private readonly ws: WebSocket

  private constructor(ws: WebSocket) {
    this.ws = ws
    ws.addEventListener('message', (event) => this.queue.push(JSON.parse(String(event.data))))
  }

  static async connect(): Promise<Client> {
    const ws = new WebSocket(`ws://localhost:${PORT}`)
    sockets.push(ws)
    const client = new Client(ws)
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve)
      ws.addEventListener('error', reject)
    })
    return client
  }

  send(type: string, payload: object = {}): void {
    this.ws.send(JSON.stringify({ type, payload }))
  }

  async next(type: string, timeout = 5000): Promise<Message> {
    const deadline = Date.now() + timeout
    while (Date.now() < deadline) {
      const index = this.queue.findIndex((m) => m.type === type)
      if (index >= 0) return this.queue.splice(0, index + 1)[index]
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    throw new Error(`${timeout}ms 內沒收到 ${type}`)
  }

  pending(type: string): boolean {
    return this.queue.some((m) => m.type === type)
  }

  close(): void {
    this.ws.close()
  }
}

const join = async (gridSize: string) => {
  const client = await Client.connect()
  client.send('JOIN_GAME', { playerName: 'P', avatar: '', gridSize })
  return { client, joined: await client.next('JOINED_ROOM') }
}
const startGame = async (gridSize = '4x4') => {
  const a = await join(gridSize)
  const b = await join(gridSize)
  const started = await a.client.next('GAME_STARTED')
  await b.client.next('GAME_STARTED')
  return { players: [a.client, b.client] as const, rooms: [a.joined.roomId, b.joined.roomId], seats: [a.joined, b.joined], started }
}
const flip = async (players: readonly Client[], turn: number, cardIndex: number) => {
  players[turn].send('FLIP_CARD', { cardIndex })
  const [shown] = await Promise.all(players.map((p) => p.next('CARD_FLIPPED')))
  return (shown.card as { symbolId: number }).symbolId
}

beforeAll(async () => {
  server = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT, RECONNECT_GRACE_MS: '1500' }, stdio: 'ignore' })
  for (let i = 0; i < 100; i++) {
    try {
      const probe = await Client.connect()
      probe.close()
      return
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
  }
  throw new Error('server 未啟動')
})
afterEach(async () => {
  sockets.splice(0).forEach((s) => s.close())
  await new Promise((resolve) => setTimeout(resolve, 100))
})
afterAll(() => {
  server.kill()
})

describe('repo 內 server', () => {
  it('SRV-1 同棋盤的兩人自動配到同一房並開局，記下開局時間', async () => {
    const { rooms, started } = await startGame()
    expect(rooms[0]).toBe(rooms[1])
    expect(started.roomState).toMatchObject({ status: 'playing', startedAt: expect.any(Number), endedAt: null })
  })

  it('SRV-2 開局訊息不含未翻開的牌面', async () => {
    const { started } = await startGame()
    const cards = JSON.stringify(started)
    expect(cards).toContain('"symbolId":null')
    expect(cards).not.toMatch(/"symbolId":\d/)
  })

  it('SRV-2b 蓋著的牌 id 等於位置，不能從 id 推出配對', async () => {
    const { started } = await startGame()
    const ids = (started.roomState as { cards: { id: number }[] }).cards.map((c) => c.id)
    expect(ids).toEqual(ids.map((_, position) => position))
  })

  it('SRV-3 非自己回合、超界索引與未入房都會被拒絕', async () => {
    const { players } = await startGame()
    players[1].send('FLIP_CARD', { cardIndex: 0 })
    expect(await players[1].next('ERROR')).toMatchObject({ message: 'Not your turn!' })
    players[0].send('FLIP_CARD', { cardIndex: 99 })
    expect(await players[0].next('ERROR')).toMatchObject({ message: 'Invalid card index' })
    const outsider = await Client.connect()
    outsider.send('FLIP_CARD', { cardIndex: 0 })
    expect(await outsider.next('ERROR')).toMatchObject({ message: 'Not in a room' })
  })

  it('SRV-4 配對成功續翻、失敗換人，直到 8 對配完並記下結束時間', async () => {
    const { players } = await startGame()
    const known = new Map<number, number>()
    const open = new Set(Array.from({ length: 16 }, (_, i) => i))
    const score = [0, 0]
    let turn = 0
    while (open.size > 0) {
      const cards = [...open]
      const pair = cards.flatMap((i) =>
        cards.filter((j) => j > i && known.has(i) && known.get(i) === known.get(j)).map((j) => [i, j]))[0]
      const first = pair?.[0] ?? cards.find((i) => !known.has(i))!
      known.set(first, await flip(players, turn, first))
      const second = pair?.[1]
        ?? cards.find((i) => i !== first && known.get(i) === known.get(first))
        ?? cards.find((i) => i !== first && !known.has(i))!
      known.set(second, await flip(players, turn, second))
      await Promise.all(players.map((p) => p.next('MATCH_RESULT')))
      if (known.get(first) === known.get(second)) {
        score[turn] += 1
        open.delete(first)
        open.delete(second)
      } else {
        await Promise.all(players.map((p) => p.next('TURN_CHANGED')))
        turn = 1 - turn
      }
    }
    const end = await players[0].next('GAME_ENDED')
    const times = end.roomState as { startedAt: number; endedAt: number; status: string }
    expect(times.status).toBe('finished')
    expect(times.endedAt).toBeGreaterThanOrEqual(times.startedAt)
    expect(score[0] + score[1]).toBe(8)
    expect(end.isDraw).toBe(score[0] === score[1])
    expect(Object.values(end.finalScores as Record<string, number>).sort()).toEqual([...score].sort())
  })

  it('SRV-5 30 秒未翻牌則換人', async () => {
    const { players } = await startGame()
    await players[0].next('TURN_TIMEOUT', 35_000)
    expect(await flip(players, 1, 0)).toEqual(expect.any(Number))
  })

  it('SRV-6 對手斷線先通知保留座位，寬限期過後才離房', async () => {
    const { players } = await startGame()
    players[1].close()
    const disconnected = await players[0].next('PLAYER_DISCONNECTED')
    expect(disconnected.graceMs).toBe(1500)
    const state = disconnected.roomState as { players: { isConnected: boolean }[] }
    expect(state.players.map((p) => p.isConnected)).toEqual([true, false])
    await players[0].next('PLAYER_LEFT')
  })

  it('SRV-7 以房號加入私人房；房號不存在或已滿回 ERROR', async () => {
    const host = await Client.connect()
    host.send('JOIN_GAME', { playerName: 'H', avatar: '', gridSize: '4x6', isPrivate: true })
    const hosted = await host.next('JOINED_ROOM')
    const stranger = await join('4x6')
    expect(stranger.joined.roomId).not.toBe(hosted.roomId)

    const guest = await Client.connect()
    guest.send('JOIN_GAME', { playerName: 'G', avatar: '', roomId: String(hosted.roomId).toLowerCase() })
    expect((await guest.next('JOINED_ROOM')).roomId).toBe(hosted.roomId)
    await host.next('GAME_STARTED')

    const late = await Client.connect()
    late.send('JOIN_GAME', { playerName: 'L', avatar: '', roomId: hosted.roomId })
    expect(await late.next('ERROR')).toMatchObject({ code: 'ROOM_FULL' })
    late.send('JOIN_GAME', { playerName: 'L', avatar: '', roomId: 'NOPE0000' })
    expect(await late.next('ERROR')).toMatchObject({ code: 'ROOM_NOT_FOUND' })
    late.send('JOIN_GAME', { playerName: 'L', avatar: '', gridSize: 'ABC123' })
    expect(await late.next('ERROR')).toMatchObject({ code: 'INVALID_GRID_SIZE' })
  })

  it('SRV-8 同一連線重複加入不會與自己配對', async () => {
    const { client, joined } = await join('6x6')
    client.send('JOIN_GAME', { playerName: 'P', avatar: '', gridSize: '6x6' })
    const again = await client.next('JOINED_ROOM')
    expect(again.roomId).not.toBe(joined.roomId)
    expect((again.roomState as { players: unknown[] }).players).toHaveLength(1)
    await expect(client.next('GAME_STARTED', 2500)).rejects.toThrow()
  })

  it('SRV-9 PORT 由環境變數設為 7080 時，WebSocket 與 /health 都在 7080', async () => {
    const other = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT: '7080' }, stdio: 'ignore' })
    try {
      let body: { status?: string } = {}
      for (let i = 0; i < 50 && body.status !== 'ok'; i++) {
        body = await fetch('http://localhost:7080/health').then((r) => r.json()).catch(() => ({}))
        if (body.status !== 'ok') await new Promise((resolve) => setTimeout(resolve, 100))
      }
      expect(body.status).toBe('ok')
      expect((await fetch('http://localhost:7080/nope')).status).toBe(404)
      const ws = new WebSocket('ws://localhost:7080/ws/memory-battle')
      const first = await new Promise<Message>((resolve, reject) => {
        ws.addEventListener('message', (event) => resolve(JSON.parse(String(event.data))))
        ws.addEventListener('error', reject)
      })
      ws.close()
      expect(first.type).toBe('CONNECTED')
    } finally {
      other.kill()
    }
  })

  it('SRV-10 斷線後用 reconnectToken 回到原座位，牌局與分數不變', async () => {
    const { players, seats } = await startGame()
    const firstSymbol = await flip(players, 0, 0)
    const seat = seats[1]
    players[1].close()
    await players[0].next('PLAYER_DISCONNECTED')

    const back = await Client.connect()
    back.send('RECONNECT', { reconnectToken: seat.reconnectToken })
    const resumed = await back.next('RECONNECTED')
    expect(resumed).toMatchObject({ playerId: seat.playerId, playerIndex: 1, roomId: seat.roomId })
    const state = resumed.roomState as { status: string; cards: { symbolId: number | null }[] }
    expect(state.status).toBe('playing')
    expect(state.cards[0].symbolId).toBe(firstSymbol)
    await players[0].next('PLAYER_RECONNECTED')
    await new Promise((resolve) => setTimeout(resolve, 1700))
    players[0].send('PING')
    await players[0].next('PONG')
    expect(players[0].pending('PLAYER_LEFT')).toBe(false)
  })

  it('SRV-11 未知或已失效的 reconnectToken 回 RECONNECT_FAILED', async () => {
    const client = await Client.connect()
    client.send('RECONNECT', { reconnectToken: 'not-a-token' })
    expect(await client.next('ERROR')).toMatchObject({ code: 'RECONNECT_FAILED' })
  })

  it('SRV-12 第二張牌翻開後計時暫停，比對期間不會被逾時打斷', async () => {
    const { players } = await startGame()
    await flip(players, 0, 0)
    await flip(players, 0, 1)
    const result = await players[0].next('MATCH_RESULT')
    expect(result.cardIndices).toEqual([0, 1])
    expect(players[0].pending('TURN_TIMEOUT')).toBe(false)
  })
})
