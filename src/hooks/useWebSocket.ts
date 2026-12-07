/**
 * WebSocket Hook for Memory Battle
 *
 * 連線 server/index.js，處理配對、房號加入、斷線重連與遊戲狀態同步
 */

import { useEffect, useRef, useCallback, useState } from 'react';
import { soundManager } from '../utils/sound';
import { resolveWsUrl } from '../utils/online';

export const WS_URL = resolveWsUrl(import.meta.env.VITE_WS_URL, import.meta.env.DEV);
export const ONLINE_UNCONFIGURED_MESSAGE = '線上模式尚未開放：這個版本建置時沒有設定對戰伺服器';

const RECONNECT_TOKEN_KEY = 'memory-battle-reconnect-token';
const RETRY_DELAY_MS = 3000;
const PING_INTERVAL_MS = 30000;

export type ServerErrorCode =
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'INVALID_GRID_SIZE'
  | 'RECONNECT_FAILED'
  | 'NOT_YOUR_TURN'
  | 'INVALID_CARD'
  | 'NOT_IN_ROOM'
  | 'GAME_NOT_IN_PROGRESS'
  | 'LOBBY_TICKET_INVALID'
  | 'ACCOUNT_ALREADY_SEATED'
  | 'ACCOUNT_SEATED_ELSEWHERE'
  | 'NO_ACCOUNT_SEAT'
  | 'SEAT_TAKEN_OVER'
  | 'INTERNAL_ERROR';

export interface ServerError {
  code: ServerErrorCode;
  message: string;
  /** 帳號座位所在的房號（ACCOUNT_* 與 SEAT_TAKEN_OVER） */
  roomId?: string;
}

export const SEAT_TAKEN_OVER_MESSAGE = '此座位已在其他分頁或裝置繼續';

export interface RoomPlayer {
  id: string;
  name: string;
  avatar: string;
  score: number;
  isReady: boolean;
  isVerified?: boolean;
  isConnected: boolean;
}

export interface RoomCard {
  id: number;
  isFlipped: boolean;
  isMatched: boolean;
  matchedBy: number | null;
  symbol: string | null;
  symbolId: number | null;
}

export interface RoomState {
  id: string;
  gridSize: string;
  players: RoomPlayer[];
  cards: RoomCard[];
  currentPlayerIndex: number;
  matchedPairs: number;
  totalPairs: number;
  status: 'waiting' | 'playing' | 'finished';
  turnTimeLeft: number;
  startedAt: number | null;
  endedAt: number | null;
}

type ServerMessage =
  | { type: 'CONNECTED' | 'LEFT_ROOM' | 'PONG' | 'IDENTITY' }
  | { type: 'JOINED_ROOM' | 'RECONNECTED'; playerId: string; roomId: string; playerIndex: number; reconnectToken: string; roomState: RoomState }
  | { type: 'PLAYER_JOINED' | 'PLAYER_LEFT' | 'PLAYER_DISCONNECTED' | 'PLAYER_RECONNECTED' | 'GAME_STARTED' | 'TURN_CHANGED' | 'TURN_TIMEOUT' | 'GAME_ENDED'; roomState: RoomState }
  | { type: 'CARD_FLIPPED'; cardIndex: number; card: { symbol: string; symbolId: number } }
  | { type: 'MATCH_RESULT'; isMatch: true; cardIndices: number[]; playerId: string; playerIndex: number; playerScore: number; matchedPairs: number }
  | { type: 'MATCH_RESULT'; isMatch: false; cardIndices: number[] }
  | { type: 'TURN_TIME_UPDATE'; timeLeft: number }
  | { type: 'SEAT_TAKEN_OVER'; roomId: string }
  | { type: 'ERROR'; code: ServerErrorCode; message: string; roomId?: string };

export interface ConnectionState {
  isConfigured: boolean;
  isConnected: boolean;
  isConnecting: boolean;
  error: string | null;
}

export interface JoinGameOptions {
  playerName: string;
  avatar: string;
  gridSize?: string;
  roomId?: string;
  isPrivate?: boolean;
  /** 大廳發給本遊戲的票證；伺服器驗章後以帳號名稱入座。 */
  lobbyTicket?: string;
}

export interface UseWebSocketReturn {
  connectionState: ConnectionState;
  roomState: RoomState | null;
  playerId: string | null;
  playerIndex: number | null;
  lastError: ServerError | null;
  /** 每次連上伺服器加一，用來判斷這條連線是否已試過以帳號找回座位 */
  connectionId: number;
  /** 正在用本分頁的 reconnect token 找回座位 */
  isResumingSeat: boolean;
  joinGame: (options: JoinGameOptions) => void;
  /** 以大廳帳號找回座位；takeover 為 true 時接手仍連在其他分頁的座位 */
  resumeWithAccount: (lobbyTicket: string, takeover: boolean) => void;
  flipCard: (cardIndex: number) => void;
  leaveRoom: () => void;
  requestRematch: () => void;
  clearError: () => void;
}

function readToken(): string | null {
  try {
    return sessionStorage.getItem(RECONNECT_TOKEN_KEY);
  } catch {
    return null;
  }
}

function writeToken(token: string | null): void {
  try {
    if (token) sessionStorage.setItem(RECONNECT_TOKEN_KEY, token);
    else sessionStorage.removeItem(RECONNECT_TOKEN_KEY);
  } catch {
    // sessionStorage 不可用時只是無法跨重新整理重連
  }
}

function updateCards(state: RoomState, indices: number[], patch: (card: RoomCard) => RoomCard): RoomState {
  return {
    ...state,
    cards: state.cards.map((card, idx) => (indices.includes(idx) ? patch(card) : card)),
  };
}

export function useWebSocket(): UseWebSocketReturn {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pingIntervalRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const mountedRef = useRef(true);

  const [connectionState, setConnectionState] = useState<ConnectionState>(() => (WS_URL
    ? { isConfigured: true, isConnected: false, isConnecting: true, error: null }
    : { isConfigured: false, isConnected: false, isConnecting: false, error: ONLINE_UNCONFIGURED_MESSAGE }));
  const [roomState, setRoomState] = useState<RoomState | null>(null);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [playerIndex, setPlayerIndex] = useState<number | null>(null);
  const [lastError, setLastError] = useState<ServerError | null>(null);
  const [connectionId, setConnectionId] = useState(0);
  const [isResumingSeat, setIsResumingSeat] = useState(false);

  const clearSeat = useCallback(() => {
    writeToken(null);
    setRoomState(null);
    setPlayerId(null);
    setPlayerIndex(null);
  }, []);

  const handleMessage = useCallback((message: ServerMessage) => {
    switch (message.type) {
      case 'JOINED_ROOM':
      case 'RECONNECTED':
        setIsResumingSeat(false);
        writeToken(message.reconnectToken);
        setPlayerId(message.playerId);
        setPlayerIndex(message.playerIndex);
        setRoomState(message.roomState);
        setLastError(null);
        break;

      case 'PLAYER_JOINED':
      case 'PLAYER_LEFT':
      case 'PLAYER_DISCONNECTED':
      case 'PLAYER_RECONNECTED':
      case 'GAME_STARTED':
      case 'TURN_CHANGED':
      case 'TURN_TIMEOUT':
      case 'GAME_ENDED':
        setRoomState(message.roomState);
        break;

      case 'CARD_FLIPPED':
        setRoomState((prev) => prev && updateCards(prev, [message.cardIndex], (card) => ({
          ...card,
          isFlipped: true,
          symbol: message.card.symbol,
          symbolId: message.card.symbolId,
        })));
        break;

      case 'MATCH_RESULT':
        if (message.isMatch) {
          soundManager.playMatch();
          setRoomState((prev) => {
            if (!prev) return prev;
            const withCards = updateCards(prev, message.cardIndices, (card) => ({
              ...card,
              isMatched: true,
              matchedBy: message.playerIndex,
            }));
            return {
              ...withCards,
              players: withCards.players.map((p) =>
                p.id === message.playerId ? { ...p, score: message.playerScore } : p),
              matchedPairs: message.matchedPairs,
            };
          });
        } else {
          soundManager.playMismatch();
          setRoomState((prev) => prev && updateCards(prev, message.cardIndices, (card) => ({
            ...card,
            isFlipped: false,
            symbol: null,
            symbolId: null,
          })));
        }
        break;

      case 'TURN_TIME_UPDATE':
        setRoomState((prev) => (prev ? { ...prev, turnTimeLeft: message.timeLeft } : prev));
        break;

      case 'LEFT_ROOM':
        clearSeat();
        break;

      case 'SEAT_TAKEN_OVER':
        clearSeat();
        setLastError({ code: 'SEAT_TAKEN_OVER', message: SEAT_TAKEN_OVER_MESSAGE, roomId: message.roomId });
        break;

      case 'ERROR':
        if (message.code === 'RECONNECT_FAILED') {
          setIsResumingSeat(false);
          clearSeat();
        }
        // 進線上模式時自動以帳號找座位，沒有座位是正常情況，不顯示錯誤
        if (message.code === 'NO_ACCOUNT_SEAT') break;
        setLastError({ code: message.code, message: message.message, roomId: message.roomId });
        break;

      case 'CONNECTED':
      case 'IDENTITY':
      case 'PONG':
        break;
    }
  }, [clearSeat]);

  useEffect(() => {
    mountedRef.current = true;
    const url = WS_URL;
    if (!url) return;

    const connect = () => {
      if (!mountedRef.current) return;
      const current = wsRef.current;
      if (current && (current.readyState === WebSocket.OPEN || current.readyState === WebSocket.CONNECTING)) return;

      clearTimeout(reconnectTimeoutRef.current);
      clearInterval(pingIntervalRef.current);
      setConnectionState({ isConfigured: true, isConnected: false, isConnecting: true, error: null });

      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!mountedRef.current || wsRef.current !== ws) {
          ws.close();
          return;
        }
        setConnectionState({ isConfigured: true, isConnected: true, isConnecting: false, error: null });

        const token = readToken();
        setIsResumingSeat(Boolean(token));
        if (token) {
          ws.send(JSON.stringify({ type: 'RECONNECT', payload: { reconnectToken: token } }));
        }
        setConnectionId((id) => id + 1);

        pingIntervalRef.current = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'PING' }));
          }
        }, PING_INTERVAL_MS);
      };

      ws.onmessage = (event: MessageEvent<string>) => {
        if (!mountedRef.current) return;
        try {
          handleMessage(JSON.parse(event.data) as ServerMessage);
        } catch (err) {
          console.error('[WS] Failed to handle message:', err);
        }
      };

      ws.onclose = () => {
        if (!mountedRef.current || wsRef.current !== ws) return;
        clearInterval(pingIntervalRef.current);
        setConnectionState({ isConfigured: true, isConnected: false, isConnecting: false, error: '連線中斷，重新連線中…' });
        reconnectTimeoutRef.current = setTimeout(connect, RETRY_DELAY_MS);
      };
    };

    connect();

    return () => {
      mountedRef.current = false;
      clearTimeout(reconnectTimeoutRef.current);
      clearInterval(pingIntervalRef.current);
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [handleMessage]);

  const sendMessage = useCallback((type: string, payload?: Record<string, unknown>) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type, payload }));
    }
  }, []);

  const joinGame = useCallback(({ playerName, avatar, gridSize, roomId, isPrivate, lobbyTicket }: JoinGameOptions) => {
    setLastError(null);
    sendMessage('JOIN_GAME', { playerName, avatar, gridSize, roomId, isPrivate, lobbyTicket });
  }, [sendMessage]);

  const resumeWithAccount = useCallback((lobbyTicket: string, takeover: boolean) => {
    sendMessage('RECONNECT', { lobbyTicket, takeover });
  }, [sendMessage]);

  const flipCard = useCallback((cardIndex: number) => {
    sendMessage('FLIP_CARD', { cardIndex });
  }, [sendMessage]);

  const leaveRoom = useCallback(() => {
    sendMessage('LEAVE_ROOM');
  }, [sendMessage]);

  const requestRematch = useCallback(() => {
    sendMessage('REMATCH');
  }, [sendMessage]);

  const clearError = useCallback(() => setLastError(null), []);

  return {
    connectionState,
    roomState,
    playerId,
    playerIndex,
    lastError,
    connectionId,
    isResumingSeat,
    joinGame,
    resumeWithAccount,
    flipCard,
    leaveRoom,
    requestRematch,
    clearError,
  };
}
