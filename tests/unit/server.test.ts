import { spawn, type ChildProcess } from 'node:child_process'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'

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
  return { players: [a.client, b.client] as const, rooms: [a.joined.roomId, b.joined.roomId], started }
}
const flip = async (players: readonly Client[], turn: number, cardIndex: number) => {
  players[turn].send('FLIP_CARD', { cardIndex })
  const [shown] = await Promise.all(players.map((p) => p.next('CARD_FLIPPED')))
  return (shown.card as { symbolId: number }).symbolId
}

beforeAll(async () => {
  server = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT }, stdio: 'ignore' })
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
  it('SRV-1 同棋盤的兩人自動配到同一房並開局', async () => {
    const { rooms } = await startGame()
    expect(rooms[0]).toBe(rooms[1])
  })

  it('SRV-2 開局訊息不含未翻開的牌面', async () => {
    const { started } = await startGame()
    const cards = JSON.stringify(started)
    expect(cards).toContain('"symbolId":null')
    expect(cards).not.toMatch(/"symbolId":\d/)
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

  it('SRV-4 配對成功續翻、失敗換人，直到 8 對配完', async () => {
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
    expect(score[0] + score[1]).toBe(8)
    expect(end.isDraw).toBe(score[0] === score[1])
    expect(Object.values(end.finalScores as Record<string, number>).sort()).toEqual([...score].sort())
  })

  it('SRV-5 30 秒未翻牌則換人', async () => {
    const { players } = await startGame()
    await players[0].next('TURN_TIMEOUT', 35_000)
    expect(await flip(players, 1, 0)).toEqual(expect.any(Number))
  })

  it('SRV-6 對手離線時通知留下的玩家', async () => {
    const { players } = await startGame()
    players[1].close()
    await players[0].next('PLAYER_LEFT')
  })

  it('SRV-7 缺口：把房號當棋盤送出時沒有任何回應', async () => {
    const client = await Client.connect()
    client.send('JOIN_GAME', { playerName: 'P', avatar: '', gridSize: 'ABC123' })
    await expect(client.next('JOINED_ROOM', 1500)).rejects.toThrow()
    client.send('PING')
    await client.next('PONG')
  })

  it('SRV-8 缺口：同一連線重複加入會與自己配對並開局', async () => {
    const { client, joined } = await join('6x6')
    client.send('JOIN_GAME', { playerName: 'P', avatar: '', gridSize: '6x6' })
    expect((await client.next('JOINED_ROOM')).roomId).toBe(joined.roomId)
    await client.next('GAME_STARTED')
  })

  it('SRV-9 缺口：PORT 由環境變數設為 7080 時啟動失敗', async () => {
    const crashed = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT: '7080' } })
    let stderr = ''
    crashed.stderr.on('data', (chunk) => { stderr += String(chunk) })
    const code = await new Promise((resolve) => crashed.on('close', resolve))
    expect(code).toBe(1)
    expect(stderr).toContain('ERR_SOCKET_BAD_PORT')
  })
})
