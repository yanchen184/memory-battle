/**
 * 翻牌決策：只讀「牌是否可翻」與自己的記憶，不讀蓋著的牌面。
 * 記憶有容量上限，超過就忘掉最久沒看到的那張（容量 Infinity = 完美記憶）。
 */
import type { CardData } from '../types';
import { pick, type Rng } from './rng';

export interface Memory {
  /** cardId → pairId；Map 的插入順序代表最近看到的順序 */
  readonly seen: ReadonlyMap<string, number>;
  readonly capacity: number;
}

export const emptyMemory = (capacity: number): Memory => ({ seen: new Map(), capacity });

export function observe(memory: Memory, cardId: string, pairId: number): Memory {
  const seen = new Map(memory.seen);
  seen.delete(cardId);
  seen.set(cardId, pairId);
  while (seen.size > memory.capacity) seen.delete(seen.keys().next().value as string);
  return { ...memory, seen };
}

export function forget(memory: Memory, cardIds: readonly string[]): Memory {
  const seen = new Map(memory.seen);
  cardIds.forEach((id) => seen.delete(id));
  return { ...memory, seen };
}

export type DecisionKind = 'known-pair' | 'match-first' | 'explore' | 'fallback';
export interface Decision { cardId: string; kind: DecisionKind }

function knownPartner(memory: Memory, cardId: string, pairId: number, open: readonly CardData[]): string | undefined {
  return open.find((c) => c.id !== cardId && memory.seen.get(c.id) === pairId)?.id;
}

export function decide(cards: readonly CardData[], flipped: readonly string[], memory: Memory, rng: Rng): Decision {
  const open = cards.filter((c) => !c.isFlipped && !c.isMatched && !flipped.includes(c.id));
  if (open.length === 0) throw new Error('沒有可翻的牌');
  const unknown = open.filter((c) => !memory.seen.has(c.id));

  if (flipped.length === 0) {
    const pairStart = open.find((c) => {
      const pairId = memory.seen.get(c.id);
      return pairId !== undefined && knownPartner(memory, c.id, pairId, open) !== undefined;
    });
    if (pairStart) return { cardId: pairStart.id, kind: 'known-pair' };
  } else {
    const first = cards.find((c) => c.id === flipped[0]);
    const pairId = first && (first.isFlipped ? first.pairId : memory.seen.get(first.id));
    const partner = pairId === undefined ? undefined : knownPartner(memory, flipped[0], pairId, open);
    if (partner) return { cardId: partner, kind: 'match-first' };
  }

  if (unknown.length > 0) return { cardId: pick(unknown, rng).id, kind: 'explore' };
  return { cardId: pick(open, rng).id, kind: 'fallback' };
}
