/**
 * 本地／AI 模式的規則：純函式，React hook 與自對打模擬共用。
 */
import type { CardData, GameState, Player, PlayerTurn } from '../types';
import { GAME_CONFIG } from '../utils/constants';
import { checkCardsMatch, determineWinner } from '../utils/helpers';

const other = (turn: PlayerTurn): PlayerTurn => (turn === 1 ? 2 : 1);

export function createMatch(players: [Player, Player], cards: CardData[], firstTurn: PlayerTurn = 1): GameState {
  return {
    phase: 'PLAYING',
    currentTurn: firstTurn,
    players,
    cards,
    flippedCards: [],
    matchedPairs: 0,
    totalPairs: cards.length / 2,
    turnTimeLeft: GAME_CONFIG.TURN_TIME_LIMIT,
    winner: null,
  };
}

export function flipCard(prev: GameState, cardId: string): GameState {
  if (prev.phase !== 'PLAYING' || prev.flippedCards.length >= 2) return prev;
  const card = prev.cards.find((c) => c.id === cardId);
  if (!card || card.isMatched || card.isFlipped) return prev;
  return {
    ...prev,
    cards: prev.cards.map((c) => (c.id === cardId ? { ...c, isFlipped: true } : c)),
    flippedCards: [...prev.flippedCards, cardId],
  };
}

export function tickTimer(prev: GameState): GameState {
  if (prev.phase !== 'PLAYING' || prev.flippedCards.length === 2) return prev;
  if (prev.turnTimeLeft > 1) return { ...prev, turnTimeLeft: prev.turnTimeLeft - 1 };
  return {
    ...prev,
    cards: prev.cards.map((c) => (c.isFlipped && !c.isMatched ? { ...c, isFlipped: false } : c)),
    currentTurn: other(prev.currentTurn),
    turnTimeLeft: GAME_CONFIG.TURN_TIME_LIMIT,
    flippedCards: [],
  };
}

export function resolveFlipped(prev: GameState): GameState {
  if (prev.phase !== 'PLAYING' || prev.flippedCards.length !== 2 || !prev.players) return prev;
  const [id1, id2] = prev.flippedCards;
  const card1 = prev.cards.find((c) => c.id === id1);
  const card2 = prev.cards.find((c) => c.id === id2);
  if (!card1 || !card2) return { ...prev, flippedCards: [] };

  if (!checkCardsMatch(card1, card2)) {
    return {
      ...prev,
      cards: prev.cards.map((c) => (c.id === id1 || c.id === id2 ? { ...c, isFlipped: false } : c)),
      flippedCards: [],
      currentTurn: other(prev.currentTurn),
      turnTimeLeft: GAME_CONFIG.TURN_TIME_LIMIT,
    };
  }

  const scorerIndex = prev.currentTurn - 1;
  const players = prev.players.map((p, i) =>
    i === scorerIndex
      ? {
          ...p,
          score: p.score + 1,
          collectedCards: [...(p.collectedCards ?? []), { pairId: card1.pairId, symbol: card1.symbol }],
        }
      : p
  ) as [Player, Player];
  const matchedPairs = prev.matchedPairs + 1;
  const base: GameState = {
    ...prev,
    cards: prev.cards.map((c) =>
      c.id === id1 || c.id === id2 ? { ...c, isMatched: true, matchedBy: prev.currentTurn } : c),
    players,
    flippedCards: [],
    matchedPairs,
    turnTimeLeft: GAME_CONFIG.TURN_TIME_LIMIT,
  };
  if (matchedPairs < prev.totalPairs) return base;
  return { ...base, phase: 'GAME_OVER', winner: determineWinner(players[0].score, players[1].score) };
}
