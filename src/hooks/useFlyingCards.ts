/**
 * useFlyingCards - 新配對的牌產生飛向玩家區的動畫資料
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CardData, PlayerTurn } from '../types';

export interface FlyingCard {
  id: string;
  symbol: string;
  fromPosition: { x: number; y: number };
  toPlayerNumber: PlayerTurn;
}

function cardPosition(cardId: string): { x: number; y: number } {
  const rect = document.querySelector(`[data-card-id="${cardId}"]`)?.getBoundingClientRect();
  return {
    x: rect?.left ?? window.innerWidth / 2,
    y: rect?.top ?? window.innerHeight / 2,
  };
}

export function useFlyingCards(cards: readonly CardData[]) {
  const [flyingCards, setFlyingCards] = useState<FlyingCard[]>([]);
  const matchedRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    const matched = new Set(cards.filter((c) => c.isMatched).map((c) => c.id));
    const previous = matchedRef.current;
    matchedRef.current = matched;
    // 第一次看到牌面（含重連）時不補播動畫
    if (previous === null) return;

    const stamp = Date.now();
    const added: FlyingCard[] = cards
      .filter((c) => c.isMatched && c.matchedBy !== null && !previous.has(c.id))
      .map((c) => ({
        id: `flying-${c.id}-${stamp}`,
        symbol: c.symbol,
        fromPosition: cardPosition(c.id),
        toPlayerNumber: c.matchedBy ?? 1,
      }));
    if (added.length === 0) return;

    requestAnimationFrame(() => setFlyingCards((prev) => [...prev, ...added]));
  }, [cards]);

  const removeFlyingCard = useCallback((id: string) => {
    setFlyingCards((prev) => prev.filter((c) => c.id !== id));
  }, []);

  return { flyingCards, removeFlyingCard };
}
