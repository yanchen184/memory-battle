/**
 * useGameState - 本地／AI 模式的遊戲狀態
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import type { GameState, Player, GridSize } from '../types';
import { createCardDeck, checkCardsMatch, determineWinner } from '../utils/helpers';
import { GAME_CONFIG, DEFAULT_PLAYER } from '../utils/constants';

interface UseGameStateReturn {
  gameState: GameState;
  startedAt: number | null;
  /** 最後一次配對判定的時間；只在 GAME_OVER 時回傳 */
  endedAt: number | null;
  startGame: (player1Name: string, player2Name: string, gridSize?: GridSize) => void;
  flipCard: (cardId: string) => void;
  resetGame: () => void;
  isProcessing: boolean;
}

const createInitialState = (): GameState => ({
  phase: 'LOBBY',
  currentTurn: 1,
  players: null,
  cards: [],
  flippedCards: [],
  matchedPairs: 0,
  totalPairs: 0,
  turnTimeLeft: GAME_CONFIG.TURN_TIME_LIMIT,
  winner: null,
});

const createPlayer = (id: string, name: string, avatarIndex: number): Player => ({
  id,
  name: name || DEFAULT_PLAYER.NAMES[avatarIndex],
  avatar: DEFAULT_PLAYER.AVATARS[avatarIndex % DEFAULT_PLAYER.AVATARS.length],
  score: 0,
  isReady: true,
  isConnected: true,
  collectedCards: [],
});

function tickTimer(prev: GameState): GameState {
  if (prev.phase !== 'PLAYING' || prev.flippedCards.length === 2) return prev;
  if (prev.turnTimeLeft > 1) return { ...prev, turnTimeLeft: prev.turnTimeLeft - 1 };
  return {
    ...prev,
    cards: prev.cards.map((c) => (c.isFlipped && !c.isMatched ? { ...c, isFlipped: false } : c)),
    currentTurn: prev.currentTurn === 1 ? 2 : 1,
    turnTimeLeft: GAME_CONFIG.TURN_TIME_LIMIT,
    flippedCards: [],
  };
}

function resolveFlipped(prev: GameState): GameState {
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
      currentTurn: prev.currentTurn === 1 ? 2 : 1,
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

export function useGameState(): UseGameStateReturn {
  const [gameState, setGameState] = useState<GameState>(createInitialState);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [lastResolvedAt, setLastResolvedAt] = useState<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => stopTimer, [stopTimer]);

  const isProcessing = gameState.phase === 'PLAYING' && gameState.flippedCards.length === 2;
  const { flippedCards, phase } = gameState;

  useEffect(() => {
    if (phase !== 'PLAYING' || flippedCards.length !== 2) return;
    const timeout = setTimeout(() => {
      setLastResolvedAt(Date.now());
      setGameState(resolveFlipped);
    }, GAME_CONFIG.MATCH_CHECK_DELAY);
    return () => clearTimeout(timeout);
  }, [flippedCards, phase]);

  useEffect(() => {
    if (phase === 'GAME_OVER') stopTimer();
  }, [phase, stopTimer]);

  const startGame = useCallback(
    (player1Name: string, player2Name: string, gridSize: GridSize = '4x4') => {
      const cards = createCardDeck(gridSize);
      stopTimer();
      setGameState({
        phase: 'PLAYING',
        currentTurn: 1,
        players: [createPlayer('player-1', player1Name, 0), createPlayer('player-2', player2Name, 1)],
        cards,
        flippedCards: [],
        matchedPairs: 0,
        totalPairs: cards.length / 2,
        turnTimeLeft: GAME_CONFIG.TURN_TIME_LIMIT,
        winner: null,
      });
      setStartedAt(Date.now());
      setLastResolvedAt(null);
      timerRef.current = setInterval(() => setGameState(tickTimer), 1000);
    },
    [stopTimer]
  );

  const flipCard = useCallback((cardId: string) => {
    setGameState((prev) => {
      if (prev.phase !== 'PLAYING' || prev.flippedCards.length >= 2) return prev;
      const card = prev.cards.find((c) => c.id === cardId);
      if (!card || card.isMatched || card.isFlipped) return prev;
      return {
        ...prev,
        cards: prev.cards.map((c) => (c.id === cardId ? { ...c, isFlipped: true } : c)),
        flippedCards: [...prev.flippedCards, cardId],
      };
    });
  }, []);

  const resetGame = useCallback(() => {
    stopTimer();
    setGameState(createInitialState());
    setStartedAt(null);
    setLastResolvedAt(null);
  }, [stopTimer]);

  const endedAt = phase === 'GAME_OVER' ? lastResolvedAt : null;

  return { gameState, startedAt, endedAt, startGame, flipCard, resetGame, isProcessing };
}
