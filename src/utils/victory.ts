import type { Player, VictoryData } from '../types';
import type { NewGameRecord } from './gameHistory';

/** 依分數決定勝負；finalScores 依傳入順序 */
export function toVictoryData(first: Player, second: Player, record?: NewGameRecord): VictoryData {
  const isDraw = first.score === second.score;
  const firstWins = first.score > second.score;
  return {
    winner: firstWins || isDraw ? first : second,
    loser: firstWins || isDraw ? second : first,
    finalScores: [first.score, second.score],
    isDraw,
    record,
  };
}
