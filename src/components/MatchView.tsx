/**
 * MatchView - 對局畫面：上方對手、中間棋盤、下方本機玩家
 */

import type { ReactNode } from 'react';
import { GameBoard } from './GameBoard';
import { PlayerInfo } from './PlayerInfo';
import { ScoreBoard } from './ScoreBoard';
import { Timer } from './Timer';
import { VictoryScreen } from './VictoryScreen';
import { FlyingCardEffect } from './FlyingCardEffect';
import { useFlyingCards } from '../hooks/useFlyingCards';
import { GAME_CONFIG } from '../utils/constants';
import type { CardData, Player, VictoryData } from '../types';

export interface SeatView {
  player: Player;
  playerNumber: 1 | 2;
  isCurrentTurn: boolean;
  label?: string;
}

interface MatchViewProps {
  top: SeatView;
  bottom: SeatView;
  cards: CardData[];
  gridCols: number;
  boardDisabled: boolean;
  onCardClick: (cardId: string) => void;
  timeLeft: number;
  /** 棋盤上方的狀態提示（回合、斷線） */
  notice?: ReactNode;
  footerText: string;
  exitLabel: string;
  onExit: () => void;
  victoryData: VictoryData | null;
  onPlayAgain: () => void;
}

function SeatRow({ seat }: { seat: SeatView }) {
  return (
    <div className="max-w-6xl mx-auto sm:pb-[28px] flex flex-1 items-center justify-between gap-2 min-w-0">
      <PlayerInfo player={seat.player} isCurrentTurn={seat.isCurrentTurn} playerNumber={seat.playerNumber} />
      {seat.label && <span className="max-sm:hidden text-xs text-[var(--text-muted)] shrink-0">{seat.label}</span>}
    </div>
  );
}

export function MatchView({
  top, bottom, cards, gridCols, boardDisabled, onCardClick, timeLeft, notice,
  footerText, exitLabel, onExit, victoryData, onPlayAgain,
}: MatchViewProps) {
  const { flyingCards, removeFlyingCard } = useFlyingCards(cards);
  const [first, second] = top.playerNumber === 1 ? [top, bottom] : [bottom, top];

  return (
    <div className="game-container min-h-screen flex flex-col lg:flex-row lg:items-center">
      <header className="game-header-opponent p-2 sm:p-3 md:p-6 border-b border-[var(--border-color)] lg:border-b-0 lg:w-[380px] lg:shrink-0 lg:pl-20 lg:pr-6">
        <SeatRow seat={top} />
      </header>

      <main className="game-main flex-1 flex flex-col items-center justify-center p-2 sm:p-3 md:p-6 min-w-0">
        {notice}
        <div className="mb-2 sm:mb-4">
          <Timer timeLeft={timeLeft} maxTime={GAME_CONFIG.TURN_TIME_LIMIT}
            isWarning={timeLeft <= GAME_CONFIG.TIMER_WARNING_THRESHOLD} />
        </div>
        <GameBoard cards={cards} onCardClick={onCardClick} disabled={boardDisabled} gridCols={gridCols} />
        <div className="mt-1 sm:mt-4 w-full max-w-xl">
          <ScoreBoard player1Score={first.player.score} player2Score={second.player.score}
            player1Name={first.player.name} player2Name={second.player.name} />
          <p className="sm:hidden text-center text-xs text-[var(--text-muted)]">{footerText}</p>
        </div>
      </main>

      <footer className="game-footer-player p-2 sm:p-3 md:p-6 border-t border-[var(--border-color)] lg:border-t-0 lg:w-[380px] lg:shrink-0 lg:pr-20 lg:pl-6 max-sm:flex max-sm:items-center max-sm:gap-2">
        <SeatRow seat={bottom} />
        <div className="sm:mt-2 text-center max-sm:shrink-0">
          <p className="max-sm:hidden text-xs lg:text-sm text-[var(--text-muted)]">{footerText}</p>
          <button onClick={onExit} className="sm:mt-2 min-h-[44px] min-w-[44px] px-4 max-sm:px-2 py-2 text-xs lg:text-sm text-[var(--neon-pink)] hover:underline">
            {exitLabel}
          </button>
        </div>
      </footer>

      {victoryData && <VictoryScreen victoryData={victoryData} onPlayAgain={onPlayAgain} onExit={onExit} />}

      {flyingCards.map((card) => (
        <FlyingCardEffect key={card.id} cardSymbol={card.symbol} fromPosition={card.fromPosition}
          toPlayerNumber={card.toPlayerNumber} onComplete={() => removeFlyingCard(card.id)} />
      ))}
    </div>
  );
}
