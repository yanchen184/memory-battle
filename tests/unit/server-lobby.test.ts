import { spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { WebSocket } from 'ws'

const PORT = '3103'
const LOBBY_PORT = 3113
const LOBBY = `http://localhost:${LOBBY_PORT}`
const GAME = `http://localhost:${PORT}`
const GRACE_MS = 1500

interface Message { type: string; [field: string]: unknown }

let server: ChildProcess
let lobby: Server
let signingKey: CryptoKey
const sockets: WebSocket[] = []

const b64url = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64url')
const encodeJson = (v: object) => b64url(new TextEncoder().encode(JSON.stringify(v)))

async function ticket(overrides: object = {}): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  const head = encodeJson({ alg: 'ES256', typ: 'JWT', kid: 'test-key' })
  const body = encodeJson({ iss: LOBBY, sub: 'u_memory', aud: 'memory', name: '尊上測試玩家帳號很長', iat: now, exp: now + 300, jti: randomUUID(), ...overrides })
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, signingKey, new TextEncoder().encode(`${head}.${body}`))
  return `${head}.${body}.${b64url(new Uint8Array(sig))}`
}

async function connect() {
  const ws = new WebSocket(`ws://localhost:${PORT}`)
  sockets.push(ws)
  const queue: Message[] = []
  ws.addEventListener('message', (event) => queue.push(JSON.parse(String(event.data))))
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve)
    ws.addEventListener('error', reject)
  })
  const closed = new Promise<void>((resolve) => ws.addEventListener('close', () => resolve()))
  return {
    ws,
    closed,
    close: () => ws.close(),
    send: (type: string, payload: object) => ws.send(JSON.stringify({ type, payload })),
    next: async (type: string, timeout = 5000): Promise<Message> => {
      const deadline = Date.now() + timeout
      while (Date.now() < deadline) {
        const index = queue.findIndex((m) => m.type === type)
        if (index >= 0) return queue.splice(0, index + 1)[index]
        await new Promise((resolve) => setTimeout(resolve, 10))
      }
      throw new Error(`${timeout}ms 內沒收到 ${type}`)
    },
    seen: (type: string) => queue.some((m) => m.type === type),
  }
}

const me = (authorization?: string) =>
  fetch(`${GAME}/api/lobby/me`, { headers: authorization ? { authorization } : {} })

beforeAll(async () => {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  signingKey = pair.privateKey
  const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey)
  const jwks = JSON.stringify({ keys: [{ kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, kid: 'test-key', alg: 'ES256', use: 'sig' }] })
  lobby = createServer((req, res) => {
    if (req.url === '/.well-known/jwks.json') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(jwks)
    } else {
      res.writeHead(404)
      res.end()
    }
  })
  await new Promise<void>((resolve) => lobby.listen(LOBBY_PORT, resolve))

  server = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT, LOBBY_ORIGIN: LOBBY, RECONNECT_GRACE_MS: String(GRACE_MS) }, stdio: 'ignore' })
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`${GAME}/health`)).ok) return
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
  }
  throw new Error('server 未啟動')
})

afterAll(async () => {
  sockets.splice(0).forEach((s) => s.close())
  server.kill()
  await new Promise((resolve) => lobby.close(resolve))
})

describe('大廳帳號：GET /api/lobby/me', () => {
  it('SSO-1 正確票證回 200 與伺服器確認過的帳號', async () => {
    const res = await me(`Bearer ${await ticket()}`)
    expect(res.status).toBe(200)
    expect(res.headers.get('access-control-allow-origin')).toBe('*')
    expect(await res.json()).toEqual({ user: { id: 'u_memory', name: '尊上測試玩家帳號很長' }, issuer: LOBBY })
  })

  it('SSO-2 沒票、竄改、別款遊戲的票證都回 401', async () => {
    const none = await me()
    expect(none.status).toBe(401)
    expect(await none.json()).toEqual({ error: '缺少大廳票證' })

    const [h, , s] = (await ticket()).split('.')
    const forged = await me(`Bearer ${h}.${encodeJson({ iss: LOBBY, sub: 'u_admin', aud: 'memory', exp: 9_999_999_999 })}.${s}`)
    expect(forged.status).toBe(401)
    expect(await forged.json()).toEqual({ error: '票證簽章無效' })

    const other = await me(`Bearer ${await ticket({ aud: 'cheaty-mages' })}`)
    expect(other.status).toBe(401)
    expect(await other.json()).toEqual({ error: '票證不是給這款遊戲的' })
  })

  it('SSO-3 瀏覽器預檢 OPTIONS 允許 Authorization 標頭', async () => {
    const res = await fetch(`${GAME}/api/lobby/me`, { method: 'OPTIONS' })
    expect(res.status).toBe(204)
    expect(res.headers.get('access-control-allow-headers')).toBe('Authorization')
  })
})

describe('大廳帳號：WebSocket 入座', () => {
  it('SSO-4 帶票證入座：以帳號名稱入座、回 IDENTITY、房間標記已驗證', async () => {
    const client = await connect()
    client.send('JOIN_GAME', { playerName: '冒名者', avatar: '🦊', gridSize: '4x4', isPrivate: true, lobbyTicket: await ticket() })
    const identity = await client.next('IDENTITY')
    expect(identity).toMatchObject({ user: { id: 'u_memory', name: '尊上測試玩家帳號很長' }, issuer: LOBBY })
    const joined = await client.next('JOINED_ROOM')
    const roomState = joined.roomState as { players: { name: string; isVerified: boolean }[] }
    expect(roomState.players[0]).toMatchObject({ name: '尊上測試玩家帳號很長'.slice(0, 12), isVerified: true })
  })

  it('SSO-5 無效票證被拒，不會入座', async () => {
    const client = await connect()
    client.send('JOIN_GAME', { playerName: 'P', avatar: '', gridSize: '4x4', isPrivate: true, lobbyTicket: await ticket({ aud: 'j7' }) })
    expect(await client.next('ERROR')).toMatchObject({ code: 'LOBBY_TICKET_INVALID', message: '票證不是給這款遊戲的' })
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(client.seen('JOINED_ROOM')).toBe(false)
  })

  it('SSO-6 訪客照舊用自填名稱入座、未標記驗證', async () => {
    const client = await connect()
    client.send('JOIN_GAME', { playerName: '訪客', avatar: '', gridSize: '4x4', isPrivate: true })
    const joined = await client.next('JOINED_ROOM')
    expect((joined.roomState as { players: object[] }).players[0]).toMatchObject({ name: '訪客', isVerified: false })
    expect(client.seen('IDENTITY')).toBe(false)
  })
})

type Client = Awaited<ReturnType<typeof connect>>
interface Seat { roomId: string; reconnectToken: string; playerId: string; roomState: { status: string; players: { id: string; isConnected: boolean }[] } }

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
let accountSeq = 0
/** 每個測試用自己的帳號，互不干擾 */
const newAccount = () => `u_case_${++accountSeq}_${Date.now()}`

async function seatWithAccount(sub: string, extra: object = {}): Promise<{ client: Client; seat: Seat }> {
  const client = await connect()
  client.send('JOIN_GAME', { playerName: '', avatar: '', gridSize: '4x4', isPrivate: true, lobbyTicket: await ticket({ sub, name: sub }), ...extra })
  return { client, seat: (await client.next('JOINED_ROOM')) as unknown as Seat }
}

async function guestJoin(roomId: string): Promise<Client> {
  const client = await connect()
  client.send('JOIN_GAME', { playerName: '訪客', avatar: '', roomId })
  await client.next('JOINED_ROOM')
  return client
}

async function expectNoSeat(client: Client) {
  await sleep(200)
  expect(client.seen('JOINED_ROOM')).toBe(false)
  expect(client.seen('RECONNECTED')).toBe(false)
}

/** 在 ws 上等第一則符合條件的訊息（直接掛 listener，不動 connect() 的佇列）。 */
function waitFor(ws: WebSocket, match: (m: Message) => boolean, timeout = 5000): Promise<Message> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('等待訊息逾時')), timeout)
    const onMessage = (event: { data: unknown }) => {
      const message = JSON.parse(String(event.data)) as Message
      if (!match(message)) return
      clearTimeout(timer)
      ws.removeEventListener('message', onMessage)
      resolve(message)
    }
    ws.addEventListener('message', onMessage)
  })
}

/** 兩人照規則把 4x4 打完：翻開過的牌記住符號，有成對就直接翻。 */
async function playToEnd(players: Client[]) {
  const watcher = players[0].ws
  const symbols = new Map<number, number>()
  const matched = new Set<number>()
  let current = 0
  const flip = async (cardIndex: number) => {
    const flipped = waitFor(watcher, (m) => m.type === 'CARD_FLIPPED' && m.cardIndex === cardIndex)
    players[current].send('FLIP_CARD', { cardIndex })
    const symbolId = ((await flipped).card as { symbolId: number }).symbolId
    symbols.set(cardIndex, symbolId)
    return symbolId
  }
  const unknown = () => [...Array(16).keys()].filter((i) => !symbols.has(i) && !matched.has(i))
  const knownPair = () => {
    const open = [...symbols].filter(([i]) => !matched.has(i))
    for (const [i, sym] of open) {
      const other = open.find(([j, s2]) => j !== i && s2 === sym)
      if (other) return [i, other[0]]
    }
    return null
  }
  while (matched.size < 16) {
    const ended = matched.size === 14 ? waitFor(watcher, (m) => m.type === 'GAME_ENDED', 8000) : null
    const result = waitFor(watcher, (m) => m.type === 'MATCH_RESULT', 8000)
    let pair = knownPair()
    if (pair) {
      await flip(pair[0])
      await flip(pair[1])
    } else {
      const a = unknown()[0]
      const sym = await flip(a)
      const twin = [...symbols].find(([j, s2]) => j !== a && s2 === sym && !matched.has(j))
      const b = twin ? twin[0] : unknown()[0]
      await flip(b)
      pair = [a, b]
    }
    const outcome = await result
    if (outcome.isMatch) pair.forEach((i) => matched.add(i))
    else current = 1 - current
    if (ended) await ended
  }
}

describe('大廳帳號：同帳號座位去重', () => {
  it('SSO-7 同帳號在另一條連線再入座被拒，回 ACCOUNT_ALREADY_SEATED 與原房號', async () => {
    const sub = newAccount()
    const { seat } = await seatWithAccount(sub)
    const second = await connect()
    second.send('JOIN_GAME', { playerName: '', avatar: '', gridSize: '4x4', isPrivate: false, lobbyTicket: await ticket({ sub }) })
    expect(await second.next('ERROR')).toMatchObject({ code: 'ACCOUNT_ALREADY_SEATED', roomId: seat.roomId })
    await expectNoSeat(second)
  })

  it('SSO-8 同帳號用房號加入自己的房間也被拒，房間仍只有一人', async () => {
    const sub = newAccount()
    const { client, seat } = await seatWithAccount(sub)
    const second = await connect()
    second.send('JOIN_GAME', { playerName: '', avatar: '', roomId: seat.roomId, lobbyTicket: await ticket({ sub }) })
    expect(await second.next('ERROR')).toMatchObject({ code: 'ACCOUNT_ALREADY_SEATED', roomId: seat.roomId })
    await expectNoSeat(second)
    expect(client.seen('PLAYER_JOINED')).toBe(false)
  })

  it('SSO-9 同一條連線用同帳號換房：舊座位釋出，換到新房', async () => {
    const sub = newAccount()
    const { client, seat } = await seatWithAccount(sub)
    client.send('JOIN_GAME', { playerName: '', avatar: '', gridSize: '4x6', isPrivate: true, lobbyTicket: await ticket({ sub }) })
    const moved = (await client.next('JOINED_ROOM')) as unknown as Seat
    expect(moved.roomId).not.toBe(seat.roomId)
    const other = await connect()
    other.send('JOIN_GAME', { playerName: 'X', avatar: '', roomId: seat.roomId })
    expect(await other.next('ERROR')).toMatchObject({ code: 'ROOM_NOT_FOUND' })
  })

  it('SSO-10 不同帳號各自入座，可在同一房開局', async () => {
    const { client: a, seat } = await seatWithAccount(newAccount())
    const b = await connect()
    b.send('JOIN_GAME', { playerName: '', avatar: '', roomId: seat.roomId, lobbyTicket: await ticket({ sub: newAccount() }) })
    await b.next('JOINED_ROOM')
    await Promise.all([a.next('GAME_STARTED'), b.next('GAME_STARTED')])
  })

  it('SSO-11 對局結束後不再占住帳號：同帳號在新連線入座，舊連線收到 SEAT_TAKEN_OVER', async () => {
    const sub = newAccount()
    const { client: host, seat } = await seatWithAccount(sub)
    const guest = await guestJoin(seat.roomId)
    await Promise.all([host.next('GAME_STARTED'), guest.next('GAME_STARTED')])
    await playToEnd([host, guest])

    const again = await connect()
    again.send('JOIN_GAME', { playerName: '', avatar: '', gridSize: '4x4', isPrivate: true, lobbyTicket: await ticket({ sub }) })
    const moved = (await again.next('JOINED_ROOM')) as unknown as Seat
    expect(moved.roomId).not.toBe(seat.roomId)
    expect(await host.next('SEAT_TAKEN_OVER')).toMatchObject({ roomId: seat.roomId })
    expect(await guest.next('PLAYER_LEFT')).toMatchObject({ playerId: seat.playerId })
  }, 40_000)
})

describe('大廳帳號：以帳號斷線重連', () => {
  it('SSO-12 斷線後以帳號票證找回原座位，對手收到 PLAYER_RECONNECTED', async () => {
    const sub = newAccount()
    const { client, seat } = await seatWithAccount(sub)
    const guest = await guestJoin(seat.roomId)
    await guest.next('GAME_STARTED')
    client.close()
    expect(await guest.next('PLAYER_DISCONNECTED')).toMatchObject({ playerId: seat.playerId })

    const back = await connect()
    back.send('RECONNECT', { lobbyTicket: await ticket({ sub }) })
    const resumed = (await back.next('RECONNECTED')) as unknown as Seat
    expect(resumed).toMatchObject({ roomId: seat.roomId, playerId: seat.playerId })
    expect(resumed.reconnectToken).toBe(seat.reconnectToken)
    expect(resumed.roomState.status).toBe('playing')
    expect(await guest.next('PLAYER_RECONNECTED')).toMatchObject({ playerId: seat.playerId })
  })

  it('SSO-13 座位仍連線時不帶 takeover 被拒；帶 takeover 接手，舊連線收到 SEAT_TAKEN_OVER 並被關閉', async () => {
    const sub = newAccount()
    const { client: first, seat } = await seatWithAccount(sub)
    const second = await connect()
    second.send('RECONNECT', { lobbyTicket: await ticket({ sub }) })
    expect(await second.next('ERROR')).toMatchObject({ code: 'ACCOUNT_SEATED_ELSEWHERE', roomId: seat.roomId })
    await expectNoSeat(second)

    second.send('RECONNECT', { lobbyTicket: await ticket({ sub }), takeover: true })
    expect(await second.next('RECONNECTED')).toMatchObject({ roomId: seat.roomId, playerId: seat.playerId })
    expect(await first.next('SEAT_TAKEN_OVER')).toMatchObject({ roomId: seat.roomId })
    await first.closed

    // 接手後由新連線操作座位：離開房間會讓房間消失
    second.send('LEAVE_ROOM', {})
    await second.next('LEFT_ROOM')
    const probe = await connect()
    probe.send('JOIN_GAME', { playerName: 'X', avatar: '', roomId: seat.roomId })
    expect(await probe.next('ERROR')).toMatchObject({ code: 'ROOM_NOT_FOUND' })
  })

  it('SSO-14 沒有座位的帳號回 NO_ACCOUNT_SEAT', async () => {
    const client = await connect()
    client.send('RECONNECT', { lobbyTicket: await ticket({ sub: newAccount() }) })
    expect(await client.next('ERROR')).toMatchObject({ code: 'NO_ACCOUNT_SEAT' })
  })

  it('SSO-15 錯票不能借帳號找回座位：竄改、過期、別款遊戲、格式錯誤都回 LOBBY_TICKET_INVALID', async () => {
    const sub = newAccount()
    const { seat } = await seatWithAccount(sub)
    const [h, , s] = (await ticket({ sub })).split('.')
    const now = Math.floor(Date.now() / 1000)
    const bad = [
      `${h}.${encodeJson({ iss: LOBBY, sub, aud: 'memory', name: 'x', iat: now, exp: now + 300 })}.${s}`,
      await ticket({ sub, iat: now - 900, exp: now - 600 }),
      await ticket({ sub, aud: 'cheaty-mages' }),
      'not-a-ticket',
      12345,
    ]
    for (const lobbyTicket of bad) {
      const client = await connect()
      client.send('RECONNECT', { lobbyTicket, takeover: true })
      expect(await client.next('ERROR')).toMatchObject({ code: 'LOBBY_TICKET_INVALID' })
      await expectNoSeat(client)
    }
    expect(seat.roomId).toBeTruthy()
  })

  it('SSO-16 寬限期過後座位釋出：帳號索引一併清掉，可重新入座', async () => {
    const sub = newAccount()
    const { client } = await seatWithAccount(sub)
    client.close()
    await sleep(GRACE_MS + 300)
    const back = await connect()
    back.send('RECONNECT', { lobbyTicket: await ticket({ sub }) })
    expect(await back.next('ERROR')).toMatchObject({ code: 'NO_ACCOUNT_SEAT' })
    back.send('JOIN_GAME', { playerName: '', avatar: '', gridSize: '4x4', isPrivate: true, lobbyTicket: await ticket({ sub }) })
    await back.next('JOINED_ROOM')
  })

  it('SSO-17 原分頁 token 重連接手時，舊連線收到 SEAT_TAKEN_OVER（避免兩分頁互搶）', async () => {
    const { client: first, seat } = await seatWithAccount(newAccount())
    const dup = await connect()
    dup.send('RECONNECT', { reconnectToken: seat.reconnectToken })
    await dup.next('RECONNECTED')
    expect(await first.next('SEAT_TAKEN_OVER')).toMatchObject({ roomId: seat.roomId })
  })

  it('SSO-18 訪客座位不受帳號重連影響：同名帳號找不到訪客座位', async () => {
    const guest = await connect()
    guest.send('JOIN_GAME', { playerName: 'u_memory', avatar: '', gridSize: '4x4', isPrivate: true })
    await guest.next('JOINED_ROOM')
    const client = await connect()
    client.send('RECONNECT', { lobbyTicket: await ticket({ sub: newAccount() }), takeover: true })
    expect(await client.next('ERROR')).toMatchObject({ code: 'NO_ACCOUNT_SEAT' })
    expect(guest.seen('SEAT_TAKEN_OVER')).toBe(false)
  })

  it('SSO-19 票證只能用一次：/api/lobby/me 用過的票證不能再入座或再查', async () => {
    const used = await ticket({ sub: newAccount() })
    expect((await me(`Bearer ${used}`)).status).toBe(200)
    const again = await me(`Bearer ${used}`)
    expect(again.status).toBe(401)
    expect(await again.json()).toMatchObject({ error: '票證已使用過' })
    const client = await connect()
    client.send('JOIN_GAME', { playerName: '', avatar: '', gridSize: '4x4', isPrivate: true, lobbyTicket: used })
    expect(await client.next('ERROR')).toMatchObject({ code: 'LOBBY_TICKET_INVALID', message: '票證已使用過' })
    expect(client.seen('JOINED_ROOM')).toBe(false)
  })
})
