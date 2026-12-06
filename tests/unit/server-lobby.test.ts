import { spawn, type ChildProcess } from 'node:child_process'
import { createServer, type Server } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { WebSocket } from 'ws'

const PORT = '3103'
const LOBBY_PORT = 3113
const LOBBY = `http://localhost:${LOBBY_PORT}`
const GAME = `http://localhost:${PORT}`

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
  const body = encodeJson({ iss: LOBBY, sub: 'u_memory', aud: 'memory', name: '尊上測試玩家帳號很長', iat: now, exp: now + 300, ...overrides })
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
  return {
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

  server = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT, LOBBY_ORIGIN: LOBBY }, stdio: 'ignore' })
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
