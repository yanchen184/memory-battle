/**
 * 記憶翻牌正式環境（Cloudflare Worker，memory.yanchen.app）
 *
 * - 靜態檔：Vite 建置的 dist/（wrangler.toml 的 [assets]）
 * - /ws、/api/lobby/me、/health：轉給單一 Durable Object，所有房間與用過的票證 jti 都在它的記憶體
 */

import { DurableObject } from 'cloudflare:workers';
import { bearerToken, createLobbyVerifier, DEFAULT_LOBBY_ORIGIN, TicketError } from '../server/lobby-auth.js';
import { createGameServer, VERSION } from '../server/game-core.js';

const DEFAULT_RECONNECT_GRACE_MS = 30_000;

function positiveInt(raw, fallback) {
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export class GameHub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.connections = new Set();
    this.game = createGameServer({
      lobby: createLobbyVerifier(env.LOBBY_ORIGIN || DEFAULT_LOBBY_ORIGIN),
      reconnectGraceMs: positiveInt(env.RECONNECT_GRACE_MS, DEFAULT_RECONNECT_GRACE_MS),
      TicketError,
    });
  }

  async fetch(request) {
    const { pathname } = new URL(request.url);

    if (pathname === '/ws') {
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return json(426, { error: 'Expected WebSocket upgrade' });
      }
      const { 0: client, 1: server } = new WebSocketPair();
      server.accept();
      this.connections.add(server);
      server.addEventListener('message', (event) => this.game.receive(server, event.data));
      const close = () => {
        if (!this.connections.delete(server)) return;
        this.game.disconnect(server);
      };
      server.addEventListener('close', close);
      server.addEventListener('error', close);
      this.game.connect(server);
      return new Response(null, { status: 101, webSocket: client });
    }

    if (pathname === '/api/lobby/me') {
      if (request.method !== 'GET') return json(405, { error: 'Method not allowed' });
      const { status, body } = await this.game.lobbyMe(bearerToken(request.headers.get('Authorization')));
      return json(status, body);
    }

    if (pathname === '/health') {
      return json(200, {
        status: 'ok',
        version: VERSION,
        rooms: this.game.roomCount(),
        connections: this.connections.size,
      });
    }

    return json(404, { error: 'Not found' });
  }
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/ws' || pathname === '/api/lobby/me' || pathname === '/health') {
      return env.GAME_HUB.get(env.GAME_HUB.idFromName('global')).fetch(request);
    }
    return env.ASSETS.fetch(request);
  },
};
