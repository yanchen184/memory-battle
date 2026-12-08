/**
 * AI 對手：記住翻開過的牌，記憶容量依難度而定。
 * 決策邏輯在 src/game/policy.ts，與自對打模擬共用。
 */

import type { CardData } from '../types';
import { decide, emptyMemory, forget, observe, type Memory } from '../game/policy';
import type { Rng } from '../game/rng';

export type AIDifficulty = 'easy' | 'medium' | 'hard';

/** 記得住的牌數；數值由 tests/unit/selfplay.test.ts 的自對打指標決定 */
export const AI_MEMORY_CAPACITY: Record<AIDifficulty, number> = {
  easy: 4,
  medium: 6,
  hard: Infinity,
};

export const AI_DIFFICULTY_LABEL: Record<AIDifficulty, { name: string; hint: string }> = {
  easy: { name: '輕鬆', hint: '只記得最近 4 張牌' },
  medium: { name: '普通', hint: '只記得最近 6 張牌' },
  hard: { name: '完美', hint: '看過的牌全部記得' },
};

const THINKING_DELAY_MS: Record<AIDifficulty, number> = { easy: 900, medium: 700, hard: 500 };

export class AIOpponent {
  readonly difficulty: AIDifficulty;
  private memory: Memory;
  private readonly thinkingDelay: number;
  private readonly rng: Rng;

  constructor(difficulty: AIDifficulty = 'hard', rng: Rng = Math.random) {
    this.difficulty = difficulty;
    this.rng = rng;
    this.memory = emptyMemory(AI_MEMORY_CAPACITY[difficulty]);
    this.thinkingDelay = THINKING_DELAY_MS[difficulty];
  }

  rememberCard(cardId: string, _symbol: string, pairId: number): void {
    this.memory = observe(this.memory, cardId, pairId);
  }

  rememberMatch(cardIds: readonly string[]): void {
    this.memory = forget(this.memory, cardIds);
  }

  clearMemory(): void {
    this.memory = emptyMemory(this.memory.capacity);
  }

  async makeMove(cards: CardData[], flippedCards: string[]): Promise<string> {
    await new Promise((resolve) => setTimeout(resolve, this.thinkingDelay));
    return decide(cards, flippedCards, this.memory, this.rng).cardId;
  }
}
