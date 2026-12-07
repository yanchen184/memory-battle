/**
 * Memory Battle WebSocket Server（Node 版）
 *
 * 本機開發與測試用。對戰邏輯在 game-core.js，正式環境由 worker/index.js 以 Durable Object 執行同一份邏輯。
 */

import http from 'http';
import { WebSocketServer } from 'ws';
import { bearerToken, createLobbyVerifier, DEFAULT_LOBBY_ORIGIN, TicketError } from './lobby-auth.js';
import { createGameServer, VERSION } from './game-core.js';

function readPositiveInt(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer, got "${raw}"`);
  }
  return value;
}

const PORT = readPositiveInt('PORT', 3001);
const game = createGameServer({
  lobby: createLobbyVerifier(process.env.LOBBY_ORIGIN || DEFAULT_LOBBY_ORIGIN),
  reconnectGraceMs: readPositiveInt('RECONNECT_GRACE_MS', 30_000),
  TicketError,
});

// /health 與 WebSocket 共用同一個 PORT
const LOBBY_ME_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};

function sendJson(res, status, body) {
  res.writeHead(status, { ...LOBBY_ME_HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function handleLobbyMe(req, res) {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, LOBBY_ME_HEADERS);
    res.end();
    return;
  }
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  const { status, body } = await game.lobbyMe(bearerToken(req.headers?.authorization));
  sendJson(res, status, body);
}

const server = http.createServer((req, res) => {
  if (req.url === '/api/lobby/me') {
    handleLobbyMe(req, res).catch((err) => {
      console.error('[LOBBY] /api/lobby/me failed:', err);
      if (!res.headersSent) sendJson(res, 500, { error: 'Internal server error' });
    });
  } else if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      status: 'ok',
      version: VERSION,
      rooms: game.roomCount(),
      connections: wss.clients.size,
    }));
  } else {
    res.writeHead(404);
    res.end();
  }
});

const wss = new WebSocketServer({ server });

wss.on('connection', (ws) => {
  ws.on('message', (data) => game.receive(ws, data));
  ws.on('close', () => game.disconnect(ws));
  ws.on('error', (err) => {
    console.error('[WS] WebSocket error:', err);
  });
  game.connect(ws);
});

server.listen(PORT, () => {
  console.log(`[WS] Memory Battle WebSocket Server v${VERSION} running on port ${PORT} (HTTP /health on the same port)`);
});
