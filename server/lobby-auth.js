/**
 * 遊戲王大廳票證驗證：ES256 JWT，公鑰取自大廳的 /.well-known/jwks.json。
 */

import { webcrypto } from 'node:crypto';

const { subtle } = webcrypto;

export const GAME_ID = 'memory';
export const DEFAULT_LOBBY_ORIGIN = 'https://game.yanchen.app';
const MAX_TICKET_LENGTH = 4096;
const CLOCK_SKEW_SECONDS = 30;
const JWKS_TTL_MS = 10 * 60 * 1000;
const DEFAULT_NAME = '大廳玩家';
const TICKET_PATTERN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

export class TicketError extends Error {
  constructor(message) {
    super(message);
    this.name = 'TicketError';
  }
}

function decodeSegment(segment) {
  return Buffer.from(segment, 'base64url');
}

function decodeJson(segment) {
  try {
    const value = JSON.parse(decodeSegment(segment).toString('utf8'));
    if (value === null || typeof value !== 'object') throw new Error('not an object');
    return value;
  } catch {
    throw new TicketError('票證格式錯誤');
  }
}

/**
 * @param {string} ticket
 * @param {{ issuer: string, audience: string, keys: () => Promise<object[]>, nowSeconds?: () => number }} options
 * @returns {Promise<{ id: string, name: string }>}
 */
export async function verifyTicket(ticket, options) {
  if (typeof ticket !== 'string' || ticket.length > MAX_TICKET_LENGTH || !TICKET_PATTERN.test(ticket)) {
    throw new TicketError('票證格式錯誤');
  }
  const [head, body, signature] = ticket.split('.');
  const header = decodeJson(head);
  if (header.alg !== 'ES256') throw new TicketError('票證演算法不符');

  const jwk = (await options.keys()).find((k) => k.kid === header.kid);
  if (!jwk) throw new TicketError('找不到對應的大廳公鑰');

  const key = await subtle.importKey('jwk', { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const valid = await subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    decodeSegment(signature),
    new TextEncoder().encode(`${head}.${body}`),
  );
  if (!valid) throw new TicketError('票證簽章無效');

  const payload = decodeJson(body);
  const now = (options.nowSeconds ?? (() => Math.floor(Date.now() / 1000)))();
  if (payload.iss !== options.issuer) throw new TicketError('票證簽發者不符');
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audiences.includes(options.audience)) throw new TicketError('票證不是給這款遊戲的');
  if (typeof payload.exp !== 'number' || payload.exp + CLOCK_SKEW_SECONDS < now) throw new TicketError('票證已過期');
  if (typeof payload.iat === 'number' && payload.iat - CLOCK_SKEW_SECONDS > now) throw new TicketError('票證時間無效');
  if (typeof payload.sub !== 'string' || payload.sub === '') throw new TicketError('票證缺少帳號');

  const name = typeof payload.name === 'string' && payload.name.trim() !== '' ? payload.name.trim() : DEFAULT_NAME;
  return { id: payload.sub, name };
}

/** 取大廳公鑰並快取 10 分鐘；取不到時丟出 TicketError。 */
export function jwksFetcher(origin, fetcher = fetch) {
  let cache = null;
  return async () => {
    if (cache && cache.expiresAt > Date.now()) return cache.keys;
    const res = await fetcher(`${origin}/.well-known/jwks.json`);
    if (!res.ok) throw new TicketError(`無法取得大廳公鑰（HTTP ${res.status}）`);
    const { keys } = await res.json();
    if (!Array.isArray(keys)) throw new TicketError('無法取得大廳公鑰（格式錯誤）');
    cache = { keys, expiresAt: Date.now() + JWKS_TTL_MS };
    return keys;
  };
}

/** 從 Node IncomingMessage 讀出 `Authorization: Bearer <ticket>`。 */
export function bearerToken(req) {
  const value = req.headers?.authorization;
  if (typeof value !== 'string') return null;
  const match = /^Bearer\s+(\S+)$/i.exec(value.trim());
  return match ? match[1] : null;
}

/** 依環境變數建立本伺服器使用的驗證器。 */
export function createLobbyVerifier(origin = process.env.LOBBY_ORIGIN || DEFAULT_LOBBY_ORIGIN) {
  const issuer = origin.replace(/\/+$/, '');
  const keys = jwksFetcher(issuer);
  return {
    issuer,
    verify: (ticket) => verifyTicket(ticket, { issuer, audience: GAME_ID, keys }),
  };
}
