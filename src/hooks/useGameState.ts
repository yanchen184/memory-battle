/**
 * useGameState - 本地／AI 模式的遊戲狀態
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import type { GameState, Player, GridSize, PlayerTurn } from '../types';
import { createCardDeck } from '../utils/helpers';
import { createMatch, flipCard as flipRule, resolveFlipped, tickTimer } from '../game/rules';
import { GAME_CONFIG, DEFAULT_PLAYER } from '../utils/constants';

interface UseGameStateReturn {
  gameState: GameState;
  startedAt: number | null;
  /** 最後一次配對判定的時間；只在 GAME_OVER 時回傳 */
  endedAt: number | null;
  startGame: (player1Name: string, player2Name: string, gridSize?: GridSize, firstTurn?: PlayerTurn) => void;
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
    (player1Name: string, player2Name: string, gridSize: GridSize = '4x4', firstTurn: PlayerTurn = 1) => {
      stopTimer();
      setGameState(createMatch(
        [createPlayer('player-1', player1Name, 0), createPlayer('player-2', player2Name, 1)],
        createCardDeck(gridSize),
        firstTurn,
      ));
      setStartedAt(Date.now());
      setLastResolvedAt(null);
      timerRef.current = setInterval(() => setGameState(tickTimer), 1000);
    },
    [stopTimer]
  );

  const flipCard = useCallback((cardId: string) => {
    setGameState((prev) => flipRule(prev, cardId));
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
