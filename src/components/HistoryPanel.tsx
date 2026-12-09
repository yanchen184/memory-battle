/**
 * HistoryPanel - 顯示本機 localStorage 的最近戰績
 */

import { useState } from 'react';
import { gameHistory, type GameRecord } from '../utils/gameHistory';

const RECENT_COUNT = 3;

const MODE_LABEL: Record<GameRecord['mode'], string> = {
  local: '本地雙人',
  ai: 'AI',
  online: '線上',
};

const OUTCOME_COLOR = { win: '#2e9e4f', lose: '#e0457b', neutral: 'var(--text-muted)' } as const;

/** AI 與線上的 player1 是本機玩家，顯示勝／敗／平；本地雙人沒有「本機視角」，顯示勝者名字。 */
function outcome(record: GameRecord): { text: string; color: string } {
  if (record.winner === 'draw') return { text: record.mode === 'local' ? '平手' : '平', color: OUTCOME_COLOR.neutral };
  if (record.mode === 'local') {
    const winner = record.winner === 'player1' ? record.player1.name : record.player2.name;
    return { text: `${winner} 勝`, color: OUTCOME_COLOR.win };
  }
  return record.winner === 'player1'
    ? { text: '勝', color: OUTCOME_COLOR.win }
    : { text: '敗', color: OUTCOME_COLOR.lose };
}

function modeLabel(record: GameRecord): string {
  return record.mode === 'ai' ? record.player2.name : MODE_LABEL[record.mode];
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
      className="font-cjk w-full mt-5 px-4 py-3"
      style={{ background: 'var(--bg-card)', border: '3px solid var(--border-color)', boxShadow: 'var(--shadow-pixel)' }}>
      <div className="flex items-baseline justify-between gap-3 pb-2 border-b-2 border-[var(--border-color)]">
        <h2 id="history-title" className="text-lg font-black">最近戰績</h2>
        <span className="text-xs text-[var(--text-muted)] text-right">
          本機紀錄 · 共 {stats.totalGames} 場 · {stats.wins} 勝 {stats.losses} 敗 {stats.draws} 和
        </span>
      </div>

      {recent.length === 0 ? (
        <p className="pt-3 text-sm text-[var(--text-muted)]">還沒有戰績，完成一局後會記在這台裝置上。</p>
      ) : (
        <ul>
          {recent.map((record) => {
            const result = outcome(record);
            return (
              <li key={record.id} data-testid="history-row"
                title={`${record.player1.name} ${record.player1.score} : ${record.player2.score} ${record.player2.name} · ${formatDuration(record.duration)} · ${dateFormat.format(record.timestamp)}`}
                className="grid grid-cols-[1fr_auto_minmax(3.5rem,auto)] items-center gap-x-3 py-2 text-base md:text-lg border-t border-[var(--border-color)] first:border-t-0 font-bold">
                <span className="min-w-0 truncate">{modeLabel(record)} {record.gridSize.replace('x', '×')}</span>
                <span className="px-3 border-x-2 border-[var(--border-color)] tabular-nums">
                  {record.player1.score} 對 {record.player2.score}
                </span>
                <span className="whitespace-nowrap text-center" style={{ color: result.color }}>{result.text}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
