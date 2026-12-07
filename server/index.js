/**
 * Memory Battle WebSocket Server
 * @version 1.1.0
 *
 * WebSocket 即時對戰伺服器
 * 支援隨機配對、房號加入、斷線重連、遊戲狀態同步、回合管理
 */

import http from 'http';
import { WebSocketServer } from 'ws';
import { randomUUID } from 'node:crypto';
import { bearerToken, createLobbyVerifier, TicketError } from './lobby-auth.js';

const VERSION = '1.1.0';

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
const RECONNECT_GRACE_MS = readPositiveInt('RECONNECT_GRACE_MS', 30_000);
const lobby = createLobbyVerifier();

// ============================================
// Game Constants
// ============================================

const CARD_SYMBOLS = [
  { id: 0, symbol: '🦊', name: 'Fox' },
  { id: 1, symbol: '🐺', name: 'Wolf' },
  { id: 2, symbol: '🦁', name: 'Lion' },
  { id: 3, symbol: '🐯', name: 'Tiger' },
  { id: 4, symbol: '🦋', name: 'Butterfly' },
  { id: 5, symbol: '🌸', name: 'Cherry Blossom' },
  { id: 6, symbol: '🌙', name: 'Moon' },
  { id: 7, symbol: '⭐', name: 'Star' },
  { id: 8, symbol: '🔮', name: 'Crystal Ball' },
  { id: 9, symbol: '🗡️', name: 'Sword' },
  { id: 10, symbol: '🛡️', name: 'Shield' },
  { id: 11, symbol: '🏰', name: 'Castle' },
  { id: 12, symbol: '🐉', name: 'Dragon' },
  { id: 13, symbol: '🧙', name: 'Wizard' },
  { id: 14, symbol: '👑', name: 'Crown' },
  { id: 15, symbol: '💎', name: 'Gem' },
  { id: 16, symbol: '🔥', name: 'Fire' },
  { id: 17, symbol: '💧', name: 'Water' },
];

const GRID_CONFIGS = {
  '4x4': { rows: 4, cols: 4, totalCards: 16, totalPairs: 8 },
  '4x6': { rows: 4, cols: 6, totalCards: 24, totalPairs: 12 },
  '6x6': { rows: 6, cols: 6, totalCards: 36, totalPairs: 18 },
};

const TURN_TIME_LIMIT = 30; // seconds
const MATCH_CHECK_DELAY_MS = 800;
const GAME_START_DELAY_MS = 2000;
const MAX_NAME_LENGTH = 12;

// ============================================
// State Management
// ============================================

/** @type {Map<string, Room>} */
const rooms = new Map();

/** @type {Map<WebSocket, { player: Player, roomId: string }>} */
const sessionsBySocket = new Map();

/** @type {Map<string, { player: Player, roomId: string }>} */
const sessionsByToken = new Map();

/** 大廳帳號 → 該帳號目前的座位；一個帳號同時只坐一席 */
/** @type {Map<string, { player: Player, roomId: string }>} */
const seatsByAccount = new Map();

// ============================================
// Data Types
// ============================================

/**
 * @typedef {Object} Card
 * @property {number} id - Card unique ID
 * @property {number} symbolId - Symbol ID for matching
 * @property {string} symbol - Emoji symbol
 * @property {boolean} isFlipped - Is card face up
 * @property {boolean} isMatched - Has been matched
 * @property {number|null} matchedBy - Index of the player who matched it
 */

/**
 * @typedef {Object} Player
 * @property {string} id - Player unique ID
 * @property {string} name - Display name
 * @property {string|null} accountId - Verified lobby account id, null for guests
 * @property {string} avatar - Avatar emoji
 * @property {number} score - Current score
 * @property {WebSocket|null} ws - WebSocket connection, null while disconnected
 * @property {boolean} isReady - Ready to start
 * @property {string} reconnectToken - Secret used to resume this seat
 * @property {ReturnType<typeof setTimeout>|null} disconnectTimer - Grace period timer
 */

/**
 * @typedef {Object} Room
 * @property {string} id - Room unique ID
 * @property {string} gridSize - Grid configuration key
 * @property {boolean} isPrivate - Only joinable by room code
 * @property {Player[]} players - Players in room
 * @property {Card[]} cards - Game cards
 * @property {number} currentPlayerIndex - Current turn
 * @property {number[]} flippedIndices - Currently flipped card indices
 * @property {number} matchedPairs - Pairs matched so far
 * @property {'waiting'|'playing'|'finished'} status - Room status
 * @property {ReturnType<typeof setInterval>|null} turnTimer - Turn countdown timer
 * @property {ReturnType<typeof setTimeout>|null} matchTimer - Pending match check
 * @property {ReturnType<typeof setTimeout>|null} startTimer - Pending game start
 * @property {number} turnTimeLeft - Seconds left in turn
 */

// ============================================
// Utility Functions
// ============================================

function shuffleArray(array) {
  const shuffled = [...array];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

function generateCards(gridSize) {
  const selectedSymbols = shuffleArray(CARD_SYMBOLS).slice(0, GRID_CONFIGS[gridSize].totalPairs);
  const cards = selectedSymbols.flatMap((symbol, index) =>
    [0, 1].map((copy) => ({
      id: index * 2 + copy,
      symbolId: symbol.id,
      symbol: symbol.symbol,
      isFlipped: false,
      isMatched: false,
      matchedBy: null,
    }))
  );
  return shuffleArray(cards);
}

function send(ws, message) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(message));
  }
}

function broadcast(room, message) {
  room.players.forEach((player) => send(player.ws, message));
}

function sendError(ws, code, message, extra = {}) {
  send(ws, { type: 'ERROR', code, message, ...extra });
}

function getPublicRoomState(room) {
  return {
    id: room.id,
    gridSize: room.gridSize,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      score: p.score,
      isReady: p.isReady,
      isVerified: Boolean(p.accountId),
      isConnected: p.ws !== null,
    })),
    cards: room.cards.map((c) => ({
      id: c.id,
      isFlipped: c.isFlipped,
      isMatched: c.isMatched,
      matchedBy: c.matchedBy,
      symbol: (c.isFlipped || c.isMatched) ? c.symbol : null,
      symbolId: (c.isFlipped || c.isMatched) ? c.symbolId : null,
    })),
    currentPlayerIndex: room.currentPlayerIndex,
    matchedPairs: room.matchedPairs,
    totalPairs: GRID_CONFIGS[room.gridSize].totalPairs,
    status: room.status,
    turnTimeLeft: room.turnTimeLeft,
    startedAt: room.startedAt,
    endedAt: room.endedAt,
  };
}

function seatMessage(type, room, player) {
  return {
    type,
    playerId: player.id,
    roomId: room.id,
    playerIndex: room.players.indexOf(player),
    reconnectToken: player.reconnectToken,
    roomState: getPublicRoomState(room),
  };
}

function clearRoomTimers(room) {
  clearInterval(room.turnTimer);
  clearTimeout(room.matchTimer);
  clearTimeout(room.startTimer);
  room.turnTimer = null;
  room.matchTimer = null;
  room.startTimer = null;
}

// ============================================
// Room Management
// ============================================

function createRoom(gridSize, isPrivate) {
  const roomId = randomUUID().slice(0, 8).toUpperCase();
  const room = {
    id: roomId,
    gridSize,
    isPrivate,
    players: [],
    cards: generateCards(gridSize),
    currentPlayerIndex: 0,
    flippedIndices: [],
    matchedPairs: 0,
    status: 'waiting',
    turnTimer: null,
    matchTimer: null,
    startTimer: null,
    turnTimeLeft: TURN_TIME_LIMIT,
    startedAt: null,
    endedAt: null,
  };
  rooms.set(roomId, room);
  console.log(`[Room] Created ${isPrivate ? 'private' : 'public'} room ${roomId} with grid ${gridSize}`);
  return room;
}

function findAvailableRoom(gridSize) {
  for (const room of rooms.values()) {
    if (!room.isPrivate && room.gridSize === gridSize &&
        room.status === 'waiting' && room.players.length < 2) {
      return room;
    }
  }
  return null;
}

function joinRoom(room, player) {
  room.players.push(player);
  const session = { player, roomId: room.id };
  sessionsBySocket.set(player.ws, session);
  sessionsByToken.set(player.reconnectToken, session);
  if (player.accountId) seatsByAccount.set(player.accountId, session);

  console.log(`[Room] Player ${player.name} joined room ${room.id}`);

  broadcast(room, {
    type: 'PLAYER_JOINED',
    player: { id: player.id, name: player.name, avatar: player.avatar, score: 0, isReady: false },
    roomState: getPublicRoomState(room),
  });
  send(player.ws, seatMessage('JOINED_ROOM', room, player));

  if (room.players.length === 2) {
    room.startTimer = setTimeout(() => {
      room.startTimer = null;
      startGame(room);
    }, GAME_START_DELAY_MS);
  }
}

function removePlayer(room, player) {
  clearTimeout(player.disconnectTimer);
  sessionsByToken.delete(player.reconnectToken);
  if (player.ws) sessionsBySocket.delete(player.ws);
  if (player.accountId && seatsByAccount.get(player.accountId)?.player === player) {
    seatsByAccount.delete(player.accountId);
  }

  room.players = room.players.filter((p) => p !== player);
  clearRoomTimers(room);
  console.log(`[Room] Player ${player.name} left room ${room.id}`);

  if (room.players.length === 0) {
    rooms.delete(room.id);
    console.log(`[Room] Deleted empty room ${room.id}`);
    return;
  }

  room.status = 'waiting';
  room.flippedIndices = [];
  room.cards = generateCards(room.gridSize);
  room.matchedPairs = 0;
  room.currentPlayerIndex = 0;
  room.startedAt = null;
  room.endedAt = null;
  room.players.forEach((p) => { p.score = 0; });
  broadcast(room, {
    type: 'PLAYER_LEFT',
    playerId: player.id,
    roomState: getPublicRoomState(room),
  });
}

function leaveRoom(ws) {
  const session = sessionsBySocket.get(ws);
  if (!session) return;
  const room = rooms.get(session.roomId);
  if (room) removePlayer(room, session.player);
}

function handleDisconnect(ws) {
  const session = sessionsBySocket.get(ws);
  if (!session) return;
  sessionsBySocket.delete(ws);

  const { player, roomId } = session;
  const room = rooms.get(roomId);
  if (!room || player.ws !== ws) return;

  player.ws = null;
  console.log(`[Room] Player ${player.name} disconnected from room ${roomId}, holding seat for ${RECONNECT_GRACE_MS}ms`);

  broadcast(room, {
    type: 'PLAYER_DISCONNECTED',
    playerId: player.id,
    graceMs: RECONNECT_GRACE_MS,
    roomState: getPublicRoomState(room),
  });

  player.disconnectTimer = setTimeout(() => {
    player.disconnectTimer = null;
    removePlayer(room, player);
  }, RECONNECT_GRACE_MS);
}

/** 把座位交給 ws；原本坐在這席的另一條連線收到 SEAT_TAKEN_OVER 後關閉。 */
function resumeSeat(ws, session, room) {
  const { player } = session;
  if (player.ws !== ws) {
    leaveRoom(ws);
    if (player.ws) {
      sessionsBySocket.delete(player.ws);
      send(player.ws, { type: 'SEAT_TAKEN_OVER', roomId: room.id });
      player.ws.close();
    }
  }
  clearTimeout(player.disconnectTimer);
  player.disconnectTimer = null;
  player.ws = ws;
  sessionsBySocket.set(ws, session);

  console.log(`[Room] Player ${player.name} reconnected to room ${room.id}`);
  send(ws, seatMessage('RECONNECTED', room, player));
  broadcast(room, {
    type: 'PLAYER_RECONNECTED',
    playerId: player.id,
    roomState: getPublicRoomState(room),
  });
}

/** 驗大廳票證；無效時回 LOBBY_TICKET_INVALID 並回傳 null。 */
async function verifyTicketOrReject(ws, lobbyTicket) {
  try {
    return await lobby.verify(lobbyTicket);
  } catch (err) {
    if (!(err instanceof TicketError)) console.error('[LOBBY] Ticket verification failed:', err);
    sendError(ws, 'LOBBY_TICKET_INVALID', err instanceof TicketError ? err.message : '無法驗證大廳帳號');
    return null;
  }
}

/**
 * RECONNECT：帶 reconnectToken 找回本分頁的座位；帶 lobbyTicket 以大廳帳號找回座位。
 * 帳號座位仍連在別的連線上時，要 takeover: true 才接手。
 */
async function handleReconnect(ws, payload) {
  const { reconnectToken, lobbyTicket, takeover } = payload ?? {};

  if (lobbyTicket === undefined || lobbyTicket === null) {
    const session = typeof reconnectToken === 'string' ? sessionsByToken.get(reconnectToken) : undefined;
    const room = session && rooms.get(session.roomId);
    if (!session || !room) {
      sendError(ws, 'RECONNECT_FAILED', 'Seat is no longer available');
      return;
    }
    resumeSeat(ws, session, room);
    return;
  }

  const account = await verifyTicketOrReject(ws, lobbyTicket);
  if (!account) return;

  const session = seatsByAccount.get(account.id);
  const room = session && rooms.get(session.roomId);
  if (!session || !room) {
    sendError(ws, 'NO_ACCOUNT_SEAT', '這個帳號目前沒有座位');
    return;
  }
  const { player } = session;
  if (player.ws && player.ws !== ws && takeover !== true) {
    sendError(ws, 'ACCOUNT_SEATED_ELSEWHERE', '這個帳號正在其他分頁或裝置對戰', { roomId: room.id });
    return;
  }
  resumeSeat(ws, session, room);
}

/**
 * 同一帳號已有座位時：同一連線照舊換房；座位所在房間已結束就釋出舊座位；
 * 其餘一律拒絕。回傳要釋出的舊座位，或 'reject'。
 */
function existingAccountSeat(ws, account) {
  const seated = seatsByAccount.get(account.id);
  if (!seated || seated.player.ws === ws) return null;
  const room = rooms.get(seated.roomId);
  if (!room) {
    seatsByAccount.delete(account.id);
    return null;
  }
  if (room.status === 'finished') return { room, player: seated.player };
  sendError(ws, 'ACCOUNT_ALREADY_SEATED', '這個帳號已經在房間裡', { roomId: room.id });
  return 'reject';
}

// ============================================
// Game Logic
// ============================================

function startGame(room) {
  if (room.players.length !== 2) return;

  clearRoomTimers(room);
  room.status = 'playing';
  room.currentPlayerIndex = 0;
  room.flippedIndices = [];
  room.matchedPairs = 0;
  room.cards = generateCards(room.gridSize);
  room.players.forEach((p) => { p.score = 0; });
  room.startedAt = Date.now();
  room.endedAt = null;

  console.log(`[Game] Started game in room ${room.id}`);

  startTurnTimer(room);
  broadcast(room, {
    type: 'GAME_STARTED',
    roomState: getPublicRoomState(room),
  });
}

function startTurnTimer(room) {
  clearInterval(room.turnTimer);
  room.turnTimeLeft = TURN_TIME_LIMIT;

  room.turnTimer = setInterval(() => {
    room.turnTimeLeft--;

    if (room.turnTimeLeft <= 0) {
      handleTimeUp(room);
    } else if (room.turnTimeLeft <= 10) {
      broadcast(room, {
        type: 'TURN_TIME_UPDATE',
        timeLeft: room.turnTimeLeft,
        isWarning: true,
      });
    }
  }, 1000);
}

function stopTurnTimer(room) {
  clearInterval(room.turnTimer);
  room.turnTimer = null;
}

function handleTimeUp(room) {
  console.log(`[Game] Time's up in room ${room.id}`);

  room.flippedIndices.forEach((idx) => {
    room.cards[idx].isFlipped = false;
  });
  room.flippedIndices = [];
  room.currentPlayerIndex = (room.currentPlayerIndex + 1) % 2;

  startTurnTimer(room);
  broadcast(room, {
    type: 'TURN_TIMEOUT',
    currentPlayerIndex: room.currentPlayerIndex,
    roomState: getPublicRoomState(room),
  });
}

function handleFlipCard(room, player, cardIndex) {
  const playerIndex = room.players.indexOf(player);
  if (playerIndex !== room.currentPlayerIndex) {
    sendError(player.ws, 'NOT_YOUR_TURN', 'Not your turn!');
    return;
  }

  if (!Number.isInteger(cardIndex) || cardIndex < 0 || cardIndex >= room.cards.length) {
    sendError(player.ws, 'INVALID_CARD', 'Invalid card index');
    return;
  }

  const card = room.cards[cardIndex];
  if (card.isFlipped || card.isMatched || room.flippedIndices.length >= 2) {
    return;
  }

  card.isFlipped = true;
  room.flippedIndices.push(cardIndex);

  broadcast(room, {
    type: 'CARD_FLIPPED',
    cardIndex,
    card: {
      id: card.id,
      symbol: card.symbol,
      symbolId: card.symbolId,
      isFlipped: true,
      isMatched: false,
    },
    playerId: player.id,
  });

  if (room.flippedIndices.length === 2) {
    stopTurnTimer(room);
    room.matchTimer = setTimeout(() => {
      room.matchTimer = null;
      checkMatch(room);
    }, MATCH_CHECK_DELAY_MS);
  }
}

function checkMatch(room) {
  if (room.status !== 'playing' || room.flippedIndices.length !== 2) return;

  const [idx1, idx2] = room.flippedIndices;
  const card1 = room.cards[idx1];
  const card2 = room.cards[idx2];
  room.flippedIndices = [];

  if (card1.symbolId === card2.symbolId) {
    const currentPlayer = room.players[room.currentPlayerIndex];
    [card1, card2].forEach((card) => {
      card.isMatched = true;
      card.matchedBy = room.currentPlayerIndex;
    });
    room.matchedPairs++;
    currentPlayer.score++;

    console.log(`[Game] Match! ${currentPlayer.name} scored in room ${room.id}`);

    broadcast(room, {
      type: 'MATCH_RESULT',
      isMatch: true,
      cardIndices: [idx1, idx2],
      playerId: currentPlayer.id,
      playerIndex: room.currentPlayerIndex,
      playerScore: currentPlayer.score,
      matchedPairs: room.matchedPairs,
      totalPairs: GRID_CONFIGS[room.gridSize].totalPairs,
    });

    if (room.matchedPairs === GRID_CONFIGS[room.gridSize].totalPairs) {
      endGame(room);
      return;
    }
    startTurnTimer(room);
    return;
  }

  card1.isFlipped = false;
  card2.isFlipped = false;
  room.currentPlayerIndex = (room.currentPlayerIndex + 1) % 2;

  broadcast(room, {
    type: 'MATCH_RESULT',
    isMatch: false,
    cardIndices: [idx1, idx2],
  });

  startTurnTimer(room);
  broadcast(room, {
    type: 'TURN_CHANGED',
    currentPlayerIndex: room.currentPlayerIndex,
    roomState: getPublicRoomState(room),
  });
}

function endGame(room) {
  clearRoomTimers(room);
  room.status = 'finished';
  room.endedAt = Date.now();

  const [player1, player2] = room.players;
  const isDraw = player1.score === player2.score;
  const winnerId = isDraw ? null : (player1.score > player2.score ? player1.id : player2.id);

  console.log(`[Game] Game ended in room ${room.id}. Winner: ${winnerId || 'Draw'}`);

  broadcast(room, {
    type: 'GAME_ENDED',
    winnerId,
    isDraw,
    finalScores: {
      [player1.id]: player1.score,
      [player2.id]: player2.score,
    },
    roomState: getPublicRoomState(room),
  });
}

// ============================================
// Message Handling
// ============================================

async function handleJoinGame(ws, payload) {
  const { playerName, avatar, gridSize, roomId, isPrivate, lobbyTicket } = payload ?? {};

  let account = null;
  if (lobbyTicket !== undefined && lobbyTicket !== null) {
    account = await verifyTicketOrReject(ws, lobbyTicket);
    if (!account) return;
  }

  const staleSeat = account ? existingAccountSeat(ws, account) : null;
  if (staleSeat === 'reject') return;

  const target = typeof roomId === 'string' && roomId.trim() !== ''
    ? rooms.get(roomId.trim().toUpperCase())
    : null;

  if (typeof roomId === 'string' && roomId.trim() !== '') {
    if (!target) {
      sendError(ws, 'ROOM_NOT_FOUND', 'Room not found');
      return;
    }
    if (target.status !== 'waiting' || target.players.length >= 2) {
      sendError(ws, 'ROOM_FULL', 'Room is full');
      return;
    }
  } else if (!Object.hasOwn(GRID_CONFIGS, gridSize ?? '4x4')) {
    sendError(ws, 'INVALID_GRID_SIZE', 'Invalid grid size');
    return;
  }

  if (staleSeat) {
    const oldWs = staleSeat.player.ws;
    send(oldWs, { type: 'SEAT_TAKEN_OVER', roomId: staleSeat.room.id });
    removePlayer(staleSeat.room, staleSeat.player);
  }
  leaveRoom(ws);

  const player = {
    id: randomUUID(),
    name: account
      ? account.name.slice(0, MAX_NAME_LENGTH)
      : (typeof playerName === 'string' && playerName.trim().slice(0, MAX_NAME_LENGTH)) || 'Player',
    accountId: account?.id ?? null,
    avatar: (typeof avatar === 'string' && avatar) || '👤',
    score: 0,
    ws,
    isReady: false,
    reconnectToken: randomUUID(),
    disconnectTimer: null,
  };

  const grid = gridSize ?? '4x4';
  const room = target
    ?? (isPrivate === true ? null : findAvailableRoom(grid))
    ?? createRoom(grid, isPrivate === true);

  if (account) send(ws, { type: 'IDENTITY', user: account, issuer: lobby.issuer });
  joinRoom(room, player);
}

function handleMessage(ws, message) {
  const { type, payload } = message;

  switch (type) {
    case 'JOIN_GAME':
      handleJoinGame(ws, payload).catch((err) => {
        console.error('[WS] Failed to join game:', err);
        sendError(ws, 'INTERNAL_ERROR', 'Internal server error');
      });
      break;

    case 'RECONNECT':
      handleReconnect(ws, payload).catch((err) => {
        console.error('[WS] Failed to reconnect:', err);
        sendError(ws, 'INTERNAL_ERROR', 'Internal server error');
      });
      break;

    case 'FLIP_CARD': {
      const session = sessionsBySocket.get(ws);
      const room = session && rooms.get(session.roomId);

      if (!room) {
        sendError(ws, 'NOT_IN_ROOM', 'Not in a room');
        return;
      }
      if (room.status !== 'playing') {
        sendError(ws, 'GAME_NOT_IN_PROGRESS', 'Game not in progress');
        return;
      }
      handleFlipCard(room, session.player, payload?.cardIndex);
      break;
    }

    case 'LEAVE_ROOM':
      leaveRoom(ws);
      send(ws, { type: 'LEFT_ROOM' });
      break;

    case 'REMATCH': {
      const session = sessionsBySocket.get(ws);
      const room = session && rooms.get(session.roomId);
      if (room && room.status === 'finished' && room.players.length === 2) {
        startGame(room);
      }
      break;
    }

    case 'PING':
      send(ws, { type: 'PONG' });
      break;

    default:
      console.log(`[WS] Unknown message type: ${type}`);
  }
}

// ============================================
// WebSocket Server
// ============================================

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

/** GET /api/lobby/me：驗大廳票證，回傳伺服器確認過的帳號。 */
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
  const ticket = bearerToken(req);
  if (!ticket) {
    sendJson(res, 401, { error: '缺少大廳票證' });
    return;
  }
  try {
    sendJson(res, 200, { user: await lobby.verify(ticket), issuer: lobby.issuer });
  } catch (err) {
    if (err instanceof TicketError) {
      sendJson(res, 401, { error: err.message });
      return;
    }
    console.error('[LOBBY] Ticket verification failed:', err);
    sendJson(res, 502, { error: '無法驗證大廳帳號' });
  }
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
      rooms: rooms.size,
      connections: wss.clients.size,
    }));
  } else {
    res.writeHead(404);
    res.end();
  }
});

const wss = new WebSocketServer({ server });

wss.on('connection', (ws) => {
  ws.on('message', (data) => {
    let message;
    try {
      message = JSON.parse(data.toString());
    } catch (err) {
      console.error('[WS] Failed to parse message:', err);
      return;
    }
    try {
      handleMessage(ws, message);
    } catch (err) {
      console.error('[WS] Failed to handle message:', err);
      sendError(ws, 'INTERNAL_ERROR', 'Internal server error');
    }
  });

  ws.on('close', () => handleDisconnect(ws));

  ws.on('error', (err) => {
    console.error('[WS] WebSocket error:', err);
  });

  send(ws, { type: 'CONNECTED', version: VERSION });
});

server.listen(PORT, () => {
  console.log(`[WS] Memory Battle WebSocket Server v${VERSION} running on port ${PORT} (HTTP /health on the same port)`);
});
