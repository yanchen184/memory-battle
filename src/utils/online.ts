/**
 * 把 server 的房間狀態轉成畫面元件使用的資料
 */

import type { CardData, GridSize, Player, PlayerTurn } from '../types';
import type { RoomCard, RoomState } from '../hooks/useWebSocket';
import { buildGameRecord, type NewGameRecord } from './gameHistory';

const GRID_SIZES: readonly GridSize[] = ['4x4', '4x6', '6x6'];

export const DEV_WS_URL = 'ws://localhost:3001';

/** 建置時設定的 VITE_WS_URL 優先；未設定時開發模式連本機 server，正式建置回傳 null（線上模式不開放）。 */
export function resolveWsUrl(configured: string | undefined, isDev: boolean): string | null {
  const url = configured?.trim();
  if (url) return url;
  return isDev ? DEV_WS_URL : null;
}

/** 對戰伺服器的 HTTP 位址（同一個 PORT 也提供 /api/lobby/me）：ws→http、wss→https。 */
export function serverHttpOrigin(wsUrl: string | null): string | null {
  if (!wsUrl) return null;
  try {
    const url = new URL(wsUrl);
    if (url.protocol !== 'ws:' && url.protocol !== 'wss:') return null;
    url.protocol = url.protocol === 'wss:' ? 'https:' : 'http:';
    return url.origin;
  } catch {
    return null;
  }
}

export function isGridSize(value: string): value is GridSize {
  return (GRID_SIZES as readonly string[]).includes(value);
}

function toPlayerTurn(seatIndex: number | null): PlayerTurn | null {
  if (seatIndex === 0) return 1;
  if (seatIndex === 1) return 2;
  return null;
}

export function toBoardCards(cards: readonly RoomCard[]): CardData[] {
  return cards.map((card) => ({
    id: String(card.id),
    pairId: card.symbolId ?? -1,
    symbol: card.symbol ?? '?',
    isFlipped: card.isFlipped,
    isMatched: card.isMatched,
    matchedBy: toPlayerTurn(card.matchedBy),
  }));
}

/** 依座位回傳兩位玩家；收集的牌由 matchedBy 推得 */
export function toSeatPlayers(room: RoomState): [Player, Player] {
  const seat = (index: 0 | 1): Player => {
    const p = room.players[index];
    const collectedCards = room.cards
      .filter((c, i) => c.matchedBy === index && c.symbol !== null && c.symbolId !== null
        && room.cards.findIndex((o) => o.symbolId === c.symbolId) === i)
      .map((c) => ({ pairId: c.symbolId ?? -1, symbol: c.symbol ?? '?' }));
    return {
      id: p?.id ?? `seat-${index + 1}`,
      name: p?.name ?? `玩家 ${index + 1}`,
      avatar: p?.avatar || (index === 0 ? '👤' : '👥'),
      score: p?.score ?? 0,
      isReady: true,
      isConnected: p?.isConnected ?? false,
      collectedCards,
    };
  };
  return [seat(0), seat(1)];
}

/** 結束的房間轉成戰績；player1 固定為本機玩家 */
export function buildOnlineRecord(room: RoomState, mySeat: number): NewGameRecord | undefined {
  if (room.status !== 'finished' || room.startedAt === null || room.endedAt === null) return undefined;
  if (!isGridSize(room.gridSize) || (mySeat !== 0 && mySeat !== 1)) return undefined;
  const [first, second] = toSeatPlayers(room);
  const [me, opponent] = mySeat === 0 ? [first, second] : [second, first];
  return buildGameRecord({
    gameId: `online-${room.id}-${room.startedAt}`,
    mode: 'online',
    gridSize: room.gridSize,
    seats: [{ name: me.name, score: me.score }, { name: opponent.name, score: opponent.score }],
    startedAt: room.startedAt,
    endedAt: room.endedAt,
  });
}
