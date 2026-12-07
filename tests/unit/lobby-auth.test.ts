import { beforeAll, describe, expect, it } from 'vitest'
import { bearerToken, createReplayGuard, jwksFetcher, TicketError, verifyTicket } from '../../server/lobby-auth.js'

const ISSUER = 'https://game.yanchen.app'
const AUD = 'memory'
const NOW = 1_800_000_000

interface Jwk { kty: string; crv?: string; x?: string; y?: string; kid: string }

let signingKey: CryptoKey
let publicJwk: Jwk
let otherKey: CryptoKey

const b64url = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64url')
const encodeJson = (v: object) => b64url(new TextEncoder().encode(JSON.stringify(v)))

async function sign(payload: object, opts: { key?: CryptoKey; header?: object } = {}): Promise<string> {
  const head = encodeJson(opts.header ?? { alg: 'ES256', typ: 'JWT', kid: 'k1' })
  const body = encodeJson(payload)
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, opts.key ?? signingKey, new TextEncoder().encode(`${head}.${body}`))
  return `${head}.${body}.${b64url(new Uint8Array(sig))}`
}

let jtiSeq = 0
const goodPayload = () => ({ iss: ISSUER, sub: 'u_123', aud: AUD, name: '尊上', iat: NOW - 10, exp: NOW + 290, jti: `jti-${++jtiSeq}` })
const options = (keys: Jwk[] = [publicJwk], now = NOW) => ({ issuer: ISSUER, audience: AUD, keys: async () => keys, nowSeconds: () => now })

beforeAll(async () => {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  signingKey = pair.privateKey
  const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey)
  publicJwk = { kty: jwk.kty!, crv: jwk.crv, x: jwk.x, y: jwk.y, kid: 'k1' }
  otherKey = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])).privateKey
})

describe('verifyTicket', () => {
  it('LOBBY-1 回傳票證內的帳號與名稱', async () => {
    await expect(verifyTicket(await sign(goodPayload()), options())).resolves.toEqual({ id: 'u_123', name: '尊上' })
  })

  it('LOBBY-2 名稱空白時用預設名稱', async () => {
    const user = await verifyTicket(await sign({ ...goodPayload(), name: '  ' }), options())
    expect(user.name).toBe('大廳玩家')
  })

  it('LOBBY-3 aud 為陣列時只要包含本遊戲即可', async () => {
    await expect(verifyTicket(await sign({ ...goodPayload(), aud: ['j7', AUD] }), options())).resolves.toMatchObject({ id: 'u_123' })
  })

  it('LOBBY-4 接受 30 秒內的時鐘誤差', async () => {
    await expect(verifyTicket(await sign({ ...goodPayload(), exp: NOW - 29 }), options())).resolves.toMatchObject({ id: 'u_123' })
  })

  const rejects = async (ticket: unknown, message: string) => {
    const err = await verifyTicket(ticket as string, options()).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(TicketError)
    expect((err as Error).message).toBe(message)
  }

  it('LOBBY-5 拒絕給其他遊戲的票證', async () => rejects(await sign({ ...goodPayload(), aud: 'cheaty-mages' }), '票證不是給這款遊戲的'))
  it('LOBBY-6 拒絕其他簽發者', async () => rejects(await sign({ ...goodPayload(), iss: 'https://evil.example' }), '票證簽發者不符'))
  it('LOBBY-7 拒絕過期票證', async () => rejects(await sign({ ...goodPayload(), exp: NOW - 31 }), '票證已過期'))
  it('LOBBY-8 拒絕未來簽發的票證', async () => rejects(await sign({ ...goodPayload(), iat: NOW + 120 }), '票證時間無效'))
  it('LOBBY-9 拒絕沒有 sub 的票證', async () => rejects(await sign({ ...goodPayload(), sub: '' }), '票證缺少帳號'))
  it('LOBBY-10 拒絕其他金鑰簽的票證', async () => rejects(await sign(goodPayload(), { key: otherKey }), '票證簽章無效'))

  it('LOBBY-11 拒絕竄改過內容的票證', async () => {
    const [h, , s] = (await sign(goodPayload())).split('.')
    await rejects(`${h}.${encodeJson({ ...goodPayload(), sub: 'u_admin' })}.${s}`, '票證簽章無效')
  })

  it('LOBBY-12 拒絕 kid 對不上的票證', async () =>
    rejects(await sign(goodPayload(), { header: { alg: 'ES256', typ: 'JWT', kid: 'k2' } }), '找不到對應的大廳公鑰'))
  it('LOBBY-13 拒絕非 ES256 演算法', async () =>
    rejects(await sign(goodPayload(), { header: { alg: 'none', typ: 'JWT', kid: 'k1' } }), '票證演算法不符'))
  it('LOBBY-14 拒絕格式錯誤、超長、非字串與標頭不是 JSON 的票證', async () => {
    await rejects('not-a-jwt', '票證格式錯誤')
    await rejects(`${'a'.repeat(4000)}.${'b'.repeat(100)}.c`, '票證格式錯誤')
    await rejects(42, '票證格式錯誤')
    await rejects(`${b64url(new TextEncoder().encode('xx'))}.e30.abc`, '票證格式錯誤')
  })
})

describe('一次性票證（jti）', () => {
  it('LOBBY-18 拒絕沒有 jti 的票證', async () => {
    const payload = { ...goodPayload(), jti: undefined }
    const err = await verifyTicket(await sign(payload), options()).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(TicketError)
    expect((err as Error).message).toBe('票證缺少 jti')
  })

  it('LOBBY-19 同一張票證只能用一次，換一張新票證仍可用', async () => {
    const replay = createReplayGuard(() => NOW)
    const ticket = await sign(goodPayload())
    await expect(verifyTicket(ticket, { ...options(), replay })).resolves.toMatchObject({ id: 'u_123' })
    await expect(verifyTicket(ticket, { ...options(), replay })).rejects.toThrow('票證已使用過')
    await expect(verifyTicket(await sign(goodPayload()), { ...options(), replay })).resolves.toMatchObject({ id: 'u_123' })
  })

  it('LOBBY-20 驗證失敗的票證不會用掉 jti', async () => {
    const replay = createReplayGuard(() => NOW)
    const payload = goodPayload()
    await expect(verifyTicket(await sign({ ...payload, aud: 'j7' }), { ...options(), replay })).rejects.toThrow('票證不是給這款遊戲的')
    await expect(verifyTicket(await sign(payload), { ...options(), replay })).resolves.toMatchObject({ id: 'u_123' })
  })

  it('LOBBY-21 票證過期後才把 jti 從紀錄移除', () => {
    let now = NOW
    const replay = createReplayGuard(() => now)
    replay.consume('a', NOW + 10)
    expect(replay.size()).toBe(1)
    now = NOW + 10 + 30
    replay.consume('b', now + 300)
    expect(replay.size()).toBe(2)
    now = NOW + 10 + 31
    replay.consume('c', now + 300)
    expect(replay.size()).toBe(2)
  })
})

describe('jwksFetcher', () => {
  it('LOBBY-15 取一次後快取', async () => {
    let calls = 0
    const fetcher = (async () => {
      calls++
      return new Response(JSON.stringify({ keys: [{ kty: 'EC', crv: 'P-256', kid: 'k1' }] }))
    }) as unknown as typeof fetch
    const keys = jwksFetcher(ISSUER, fetcher)
    await keys()
    await expect(keys()).resolves.toHaveLength(1)
    expect(calls).toBe(1)
  })

  it('LOBBY-16 大廳回錯誤時丟出 TicketError', async () => {
    const fetcher = (async () => new Response('x', { status: 503 })) as unknown as typeof fetch
    await expect(jwksFetcher(ISSUER, fetcher)()).rejects.toThrow('無法取得大廳公鑰（HTTP 503）')
  })
})

describe('bearerToken', () => {
  it('LOBBY-17 讀出 Bearer 票證，沒有或格式不符時回 null', () => {
    expect(bearerToken({ headers: { authorization: 'Bearer abc.def.ghi' } })).toBe('abc.def.ghi')
    expect(bearerToken({ headers: {} })).toBeNull()
    expect(bearerToken({ headers: { authorization: 'Basic xyz' } })).toBeNull()
  })
})
