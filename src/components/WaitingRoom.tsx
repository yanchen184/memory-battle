/**
 * WaitingRoom - 顯示房號，等待對手加入
 */

import { useEffect, useRef, useState } from 'react';
import type { RoomPlayer } from '../hooks/useWebSocket';

interface WaitingRoomProps {
  roomId: string;
  players: readonly RoomPlayer[];
  onLeave: () => void;
}

type CopyState = 'idle' | 'copied' | 'failed';

const COPY_LABEL: Record<CopyState, string> = {
  idle: '📋 點擊複製代碼',
  copied: '✓ 已複製！',
  failed: '無法複製，請手動輸入代碼',
};

export function WaitingRoom({ roomId, players, onLeave }: WaitingRoomProps) {
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const resetRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(resetRef.current), []);

  const copyRoomCode = async () => {
    try {
      await navigator.clipboard.writeText(roomId);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
    clearTimeout(resetRef.current);
    resetRef.current = setTimeout(() => setCopyState('idle'), 2000);
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-2xl">
        <div className="text-center mb-8">
          <h2 className="text-sm font-bold mb-4 tracking-widest opacity-60">等待對手加入</h2>
          <div className="pixel-button p-6 md:p-12 mb-6"
            style={{ background: 'var(--bg-card)', border: '4px solid #6bcf7f' }}>
            <p className="text-xs opacity-50 mb-3 tracking-widest">房間代碼</p>
            <p data-testid="room-code" className="font-mono font-black mb-6 break-all"
              style={{
                fontSize: 'clamp(1.75rem, 9vw, 4rem)',
                color: '#3e9e52',
                letterSpacing: '0.15em',
              }}>
              {roomId}
            </p>
            <button onClick={copyRoomCode} className="pixel-button w-full py-4 text-lg md:text-xl font-bold"
              style={{ background: copyState === 'failed' ? '#ffd166' : '#6bcf7f' }}>
              {COPY_LABEL[copyState]}
            </button>
          </div>
          <p className="text-sm opacity-70">將代碼分享給朋友，讓他們「加入房間」</p>
        </div>

        <div className="flex items-center justify-center gap-4 md:gap-8 mb-8">
          {players.map((player) => (
            <div key={player.id} className="text-center">
              <div className="text-5xl md:text-6xl mb-2 w-20 h-20 md:w-24 md:h-24 flex items-center justify-center pixel-button"
                style={{ background: '#6bcf7f' }}>
                {player.avatar}
              </div>
              <p className="text-sm font-bold">{player.name}</p>
              {player.isVerified && (
                <p data-testid="seat-verified" className="text-xs" style={{ color: '#3e9e52' }}>✓ 大廳帳號</p>
              )}
            </div>
          ))}
          <div className="text-3xl md:text-4xl opacity-50">VS</div>
          {players.length < 2 && (
            <div className="text-center">
              <div className="text-5xl md:text-6xl mb-2 w-20 h-20 md:w-24 md:h-24 flex items-center justify-center pixel-button animate-pulse"
                style={{ background: 'var(--bg-card)', border: '3px dashed var(--border-color)', opacity: 0.3 }}>
                ?
              </div>
              <p className="text-sm opacity-50">等待中</p>
            </div>
          )}
        </div>

        <div className="text-center">
          <button onClick={onLeave} className="pixel-button px-6 py-3 text-sm font-bold"
            style={{ background: 'var(--bg-card)', color: 'var(--text-muted)' }}>
            離開房間
          </button>
        </div>
      </div>
    </div>
  );
}
