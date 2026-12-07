/**
 * HistoryPanel - 顯示本機 localStorage 的最近戰績
 */

import { useState } from 'react';
import { gameHistory, type GameRecord } from '../utils/gameHistory';

const RECENT_COUNT = 5;

const MODE_LABEL: Record<GameRecord['mode'], string> = {
  local: '本地',
  ai: 'AI',
  online: '線上',
};

function resultLabel(record: GameRecord): string {
  if (record.winner === 'draw') return '平手';
  return `${record.winner === 'player1' ? record.player1.name : record.player2.name} 勝`;
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m > 0 ? `${m} 分 ${s} 秒` : `${s} 秒`;
}

const dateFormat = new Intl.DateTimeFormat('zh-TW', {
  month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
});

export function HistoryPanel() {
  const [{ recent, stats }] = useState(() => ({
    recent: gameHistory.getRecentGames(RECENT_COUNT),
    stats: gameHistory.getStats(),
  }));

  return (
    <section aria-labelledby="history-title" data-testid="history-panel"
      className="w-full max-w-md mt-8 p-4"
      style={{ background: 'var(--bg-card)', border: '3px solid var(--border-color)' }}>
      <div className="flex items-baseline justify-between mb-3">
        <h2 id="history-title" className="text-base font-bold">最近戰績</h2>
        <span className="text-xs text-[var(--text-muted)]">
          共 {stats.totalGames} 場 · 玩家 1 勝 {stats.wins} / 敗 {stats.losses} / 和 {stats.draws}
        </span>
      </div>

      {recent.length === 0 ? (
        <p className="text-sm text-[var(--text-muted)]">還沒有戰績，完成一局後會記在這台裝置上。</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {recent.map((record) => (
            <li key={record.id} data-testid="history-row"
              className="flex items-center justify-between gap-3 text-sm py-2 border-t border-[var(--border-color)] first:border-t-0">
              <div className="min-w-0">
                <p className="font-bold truncate">
                  {record.player1.name} {record.player1.score} : {record.player2.score} {record.player2.name}
                </p>
                <p className="text-xs text-[var(--text-muted)]">
                  {MODE_LABEL[record.mode]} · {record.gridSize} · {formatDuration(record.duration)} · {dateFormat.format(record.timestamp)}
                </p>
              </div>
              <span className="shrink-0 text-xs font-bold">{resultLabel(record)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
