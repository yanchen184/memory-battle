/**
 * 無頭自對打：用正式規則（rules.ts）與正式決策（policy.ts）跑完整局，供代理指標測試使用。
 */
import type { GridSize, Player, PlayerTurn } from '../types';
import { createCardDeck } from '../utils/helpers';
import { createMatch, flipCard, resolveFlipped } from './rules';
import { decide, emptyMemory, forget, observe, type DecisionKind, type Memory } from './policy';
import { seededRng } from './rng';

export interface SelfPlayResult {
  turns: number;
  scores: [number, number];
  winner: PlayerTurn | 'DRAW';
  firstTurn: PlayerTurn;
  decisions: Record<DecisionKind, number>;
  /** 每回合第一張翻的位置（只記探索），用來量位置偏好 */
  explorePositions: number[];
}

const seat = (id: string): Player => ({
  id, name: id, avatar: '', score: 0, isReady: true, isConnected: true, collectedCards: [],
});

export function playGame(gridSize: GridSize, capacities: [number, number], seed: number, firstTurn: PlayerTurn = 1): SelfPlayResult {
  const rng = seededRng(seed);
  let state = createMatch([seat('p1'), seat('p2')], createCardDeck(gridSize, rng), firstTurn);
  let memories: [Memory, Memory] = [emptyMemory(capacities[0]), emptyMemory(capacities[1])];
  const decisions: Record<DecisionKind, number> = { 'known-pair': 0, 'match-first': 0, explore: 0, fallback: 0 };
  const explorePositions: number[] = [];
  let turns = 0;

  while (state.phase === 'PLAYING') {
    turns++;
    if (turns > 10_000) throw new Error('自對打沒有結束');
    for (let n = 0; n < 2; n++) {
      const me = state.currentTurn - 1;
      const choice = decide(state.cards, state.flippedCards, memories[me], rng);
      decisions[choice.kind]++;
      if (n === 0 && choice.kind === 'explore') explorePositions.push(state.cards.findIndex((c) => c.id === choice.cardId));
      state = flipCard(state, choice.cardId);
      const shown = state.cards.find((c) => c.id === choice.cardId)!;
      memories = memories.map((m) => observe(m, shown.id, shown.pairId)) as [Memory, Memory];
    }
    const pair = state.flippedCards;
    state = resolveFlipped(state);
    if (state.cards.find((c) => c.id === pair[0])!.isMatched) {
      memories = memories.map((m) => forget(m, pair)) as [Memory, Memory];
    }
  }

  const [p1, p2] = state.players!;
  return { turns, scores: [p1.score, p2.score], winner: state.winner!, firstTurn, decisions, explorePositions };
}
