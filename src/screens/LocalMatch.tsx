/**
 * LocalMatch - 本地雙人與 AI 對戰
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Lobby } from '../components/Lobby';
import { MatchView } from '../components/MatchView';
import { useGameState } from '../hooks/useGameState';
import { AIOpponent } from '../utils/ai';
import { buildGameRecord } from '../utils/gameHistory';
import { toVictoryData } from '../utils/victory';
import type { GridSize } from '../types';

const AI_NAME = 'AI 🤖';
const AI_MOVE_DELAY_MS = 300;

interface LocalMatchProps {
  mode: 'local' | 'ai';
  onExit: () => void;
}

interface Setup {
  player1Name: string;
  player2Name: string;
  gridSize: GridSize;
}

export function LocalMatch({ mode, onExit }: LocalMatchProps) {
  const { gameState, startedAt, endedAt, startGame, flipCard, resetGame, isProcessing } = useGameState();
  const [ai] = useState(() => (mode === 'ai' ? new AIOpponent('hard') : null));
  const [setup, setSetup] = useState<Setup | null>(null);
  const { phase, cards, flippedCards, currentTurn, players } = gameState;

  const begin = useCallback((next: Setup) => {
    setSetup(next);
    ai?.clearMemory();
    startGame(next.player1Name, next.player2Name, next.gridSize);
  }, [ai, startGame]);

  const handleStart = useCallback((player1Name: string, player2Name: string, gridSize: GridSize) => {
    begin({ player1Name, player2Name: ai ? AI_NAME : player2Name, gridSize });
  }, [ai, begin]);

  const handlePlayAgain = useCallback(() => {
    if (setup) begin(setup);
    else resetGame();
  }, [begin, resetGame, setup]);

  const handleExit = useCallback(() => {
    resetGame();
    onExit();
  }, [resetGame, onExit]);

  const handleCardClick = useCallback((cardId: string) => {
    if (isProcessing || (ai && currentTurn === 2)) return;
    flipCard(cardId);
  }, [ai, currentTurn, flipCard, isProcessing]);

  // AI 看到每一張新翻開的牌（雙方翻的都算），配對成功的牌移出記憶
  useEffect(() => {
    if (!ai || phase !== 'PLAYING') return;
    const shown = cards.find((card) => card.id === flippedCards[flippedCards.length - 1]);
    if (shown) ai.rememberCard(shown.id, shown.symbol, shown.pairId);
  }, [ai, cards, flippedCards, phase]);

  useEffect(() => {
    if (ai && phase === 'PLAYING') ai.rememberMatch(cards.filter((card) => card.isMatched).map((card) => card.id));
  }, [ai, cards, phase]);

  useEffect(() => {
    if (!ai || phase !== 'PLAYING' || currentTurn !== 2 || flippedCards.length >= 2) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      ai.makeMove(cards, flippedCards)
        .then((cardId) => { if (!cancelled) flipCard(cardId); })
        .catch(() => { /* 沒有可翻的牌時由配對判定結束本局 */ });
    }, AI_MOVE_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [ai, cards, currentTurn, flipCard, flippedCards, phase]);

  const record = useMemo(() => {
    if (phase !== 'GAME_OVER' || !players || startedAt === null || endedAt === null || !setup) return undefined;
    return buildGameRecord({
      gameId: `${mode}-${startedAt}`,
      mode,
      gridSize: setup.gridSize,
      seats: [
        { name: players[0].name, score: players[0].score },
        { name: players[1].name, score: players[1].score },
      ],
      startedAt,
      endedAt,
    });
  }, [mode, phase, players, setup, startedAt, endedAt]);

  if (phase === 'LOBBY' || !players) {
    return <Lobby onStartGame={handleStart} connectionStatus="CONNECTED" isAIMode={mode === 'ai'} />;
  }

  const [player1, player2] = players;
  const victoryData = phase === 'GAME_OVER' ? toVictoryData(player1, player2, record) : null;

  return (
    <MatchView
      top={{ player: player2, playerNumber: 2, isCurrentTurn: currentTurn === 2 }}
      bottom={{ player: player1, playerNumber: 1, isCurrentTurn: currentTurn === 1 }}
      cards={cards}
      gridCols={cards.length === 16 ? 4 : 6}
      boardDisabled={isProcessing || phase === 'GAME_OVER'}
      onCardClick={handleCardClick}
      timeLeft={gameState.turnTimeLeft}
      footerText={`已配對：${gameState.matchedPairs} / ${gameState.totalPairs}`}
      exitLabel="返回選單"
      onExit={handleExit}
      victoryData={victoryData}
      onPlayAgain={handlePlayAgain}
    />
  );
}
