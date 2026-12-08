/**
 * OnlineLobby - 線上模式：建立私人房或以房號加入
 */

import { useState, type FormEvent } from 'react';
import { ConnectionStatus } from './ConnectionStatus';
import { LobbyAccountBar } from './LobbyAccountBar';
import type { LobbyAccountControls } from '../hooks/useLobbyAccount';
import type { GridSize } from '../types';
import type { ConnectionState, JoinGameOptions, ServerError, ServerErrorCode } from '../hooks/useWebSocket';

const AVATAR = '👤';

const ERROR_TEXT: Partial<Record<ServerErrorCode, string>> = {
  ROOM_NOT_FOUND: '找不到這個房間，請確認房號',
  ROOM_FULL: '房間已滿或已開局',
  INVALID_GRID_SIZE: '棋盤大小不正確',
  RECONNECT_FAILED: '原本的對局已結束，請重新開房',
  ACCOUNT_ALREADY_SEATED: '這個大廳帳號已經坐在其他房間',
  ACCOUNT_SEATED_ELSEWHERE: '這個大廳帳號正在其他分頁或裝置對戰',
};

/** 這些錯誤代表帳號還有座位，可以在這個分頁接手 */
const RESUMABLE: ServerErrorCode[] = ['ACCOUNT_ALREADY_SEATED', 'ACCOUNT_SEATED_ELSEWHERE', 'SEAT_TAKEN_OVER'];

interface OnlineLobbyProps {
  connectionState: ConnectionState;
  lastError: ServerError | null;
  onJoinGame: (options: JoinGameOptions) => void;
  onBack: () => void;
  /** 大廳帳號；已驗證時以帳號名稱入座，不顯示自填名字。 */
  lobby?: LobbyAccountControls;
  /** 以大廳帳號在這個分頁接手原本的座位 */
  onResumeSeat?: () => void;
}

function connectionLabel({ isConfigured, isConnected, isConnecting }: ConnectionState) {
  if (!isConfigured) return 'DISCONNECTED' as const;
  if (isConnected) return 'CONNECTED' as const;
  return isConnecting ? 'CONNECTING' as const : 'RECONNECTING' as const;
}

export function OnlineLobby({ connectionState, lastError, onJoinGame, onBack, lobby, onResumeSeat }: OnlineLobbyProps) {
  const [mode, setMode] = useState<'select' | 'create' | 'join'>('select');
  const [playerName, setPlayerName] = useState('');
  const [roomCode, setRoomCode] = useState('');
  const [gridSize, setGridSize] = useState<GridSize>('4x4');
  const canSend = connectionState.isConnected;
  const waitingText = connectionState.isConfigured ? '連線中…' : '線上模式未開放';
  const accountName = lobby?.account.status === 'verified' ? lobby.account.user.name : null;
  const name = accountName ?? (playerName.trim() || '玩家');

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    if (canSend) onJoinGame({ playerName: name, avatar: AVATAR, gridSize, isPrivate: true });
  };

  const handleJoin = (e: FormEvent) => {
    e.preventDefault();
    const code = roomCode.trim();
    if (canSend && code) onJoinGame({ playerName: name, avatar: AVATAR, roomId: code });
  };

  const canResume = Boolean(lastError && onResumeSeat && RESUMABLE.includes(lastError.code));
  const errorBanner = lastError && (
    <div role="alert" data-testid="online-error" data-code={lastError.code}
      className="mb-4 px-4 py-3 text-sm font-bold text-center"
      style={{ background: '#ff6b9d', border: '3px solid var(--border-color)' }}>
      <p>
        {ERROR_TEXT[lastError.code] ?? lastError.message}
        {lastError.roomId && <span className="block font-mono text-xs mt-1">房間 {lastError.roomId}</span>}
      </p>
      {canResume && (
        <button type="button" onClick={onResumeSeat} disabled={!canSend} data-testid="resume-seat"
          className="pixel-button mt-3 px-4 py-2 text-sm font-bold disabled:opacity-50"
          style={{ background: '#ffd166' }}>
          在這裡繼續對局
        </button>
      )}
    </div>
  );

  const header = (title: string, color: string) => (
    <>
      <h1 className="text-3xl md:text-4xl font-bold text-center mb-4"
        style={{ color, textShadow: `0 0 30px ${color}80` }}>
        {title}
      </h1>
      <div className="mb-4">
        <ConnectionStatus status={connectionLabel(connectionState)} />
      </div>
      {connectionState.error && (
        <p className="mb-4 text-sm text-[var(--text-muted)]">{connectionState.error}</p>
      )}
      {lobby && <LobbyAccountBar account={lobby.account} onLogin={lobby.login} onLogout={lobby.logout} />}
    </>
  );

  const nameField = accountName !== null ? (
    <p data-testid="join-with-account" className="mb-6 px-4 py-3 text-sm font-bold text-center"
      style={{ border: '3px dashed #6bcf7f' }}>
      以大廳帳號「{accountName}」入座
    </p>
  ) : (
    <div className="mb-6">
      <label htmlFor="online-name" className="block text-sm font-medium mb-2">你的名字</label>
      <input id="online-name" type="text" value={playerName} maxLength={12}
        onChange={(e) => setPlayerName(e.target.value)} placeholder="輸入名字..."
        className="w-full px-4 py-3 bg-[var(--bg-card)] outline-none text-base"
        style={{ border: '3px solid var(--border-color)' }} />
    </div>
  );

  const backButton = (onClick: () => void, label: string) => (
    <button type="button" onClick={onClick}
      className="w-full mt-4 py-3 min-h-[44px] text-[var(--text-muted)] hover:text-[var(--text-primary)]">
      {label}
    </button>
  );

  if (mode === 'create') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-4 py-8">
        {header('🏠 創建房間', '#00c46a')}
        <form onSubmit={handleCreate} className="glass-panel p-6 md:p-8 w-full max-w-md">
          {errorBanner}
          {nameField}
          <fieldset className="mb-6">
            <legend className="block text-sm font-medium mb-3 text-[var(--text-secondary)]">棋盤大小</legend>
            <div className="grid grid-cols-3 gap-3">
              {(['4x4', '4x6', '6x6'] as const).map((size) => (
                <button key={size} type="button" aria-pressed={gridSize === size}
                  onClick={() => setGridSize(size)}
                  className="pixel-button p-3 text-center text-lg font-bold"
                  style={{ background: gridSize === size ? '#6bcf7f' : 'var(--bg-card)' }}>
                  {size}
                </button>
              ))}
            </div>
          </fieldset>
          <button type="submit" disabled={!canSend}
            className="pixel-button w-full py-4 font-bold text-lg disabled:opacity-50"
            style={{ background: '#6bcf7f' }}>
            {canSend ? '創建房間' : waitingText}
          </button>
          {backButton(() => setMode('select'), '← 返回')}
        </form>
      </div>
    );
  }

  if (mode === 'join') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-4 py-8">
        {header('🔑 加入房間', '#ff00ff')}
        <form onSubmit={handleJoin} className="glass-panel p-6 md:p-8 w-full max-w-md">
          {errorBanner}
          {nameField}
          <div className="mb-6">
            <label htmlFor="online-room" className="block text-sm font-medium mb-2">房間代碼</label>
            <input id="online-room" type="text" value={roomCode} maxLength={8}
              autoCapitalize="characters" autoComplete="off" spellCheck={false}
              onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
              placeholder="8 碼房號"
              className="w-full px-4 py-3 bg-[var(--bg-card)] outline-none font-mono text-xl text-center"
              style={{ border: '3px solid var(--border-color)', letterSpacing: '0.2em' }} />
            <p className="text-xs text-[var(--text-muted)] mt-2 text-center">向房主索取房間代碼</p>
          </div>
          <button type="submit" disabled={!canSend || !roomCode.trim()}
            className="pixel-button w-full py-4 font-bold text-lg disabled:opacity-50"
            style={{ background: '#ff6b9d' }}>
            {canSend ? '加入房間' : waitingText}
          </button>
          {backButton(() => setMode('select'), '← 返回')}
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-8">
      {header('🌐 線上對戰', '#ff00ff')}
      <div className="glass-panel p-6 md:p-8 w-full max-w-md">
        {errorBanner}
        <div className="flex flex-col gap-4">
          <button onClick={() => setMode('create')} disabled={!canSend}
            className="pixel-button w-full py-4 px-6 font-bold text-base disabled:opacity-50"
            style={{ background: '#6bcf7f' }}>
            <span className="text-2xl mr-2" aria-hidden>🏠</span>創建房間
          </button>
          <button onClick={() => setMode('join')} disabled={!canSend}
            className="pixel-button w-full py-4 px-6 font-bold text-base disabled:opacity-50"
            style={{ background: '#ff6b9d' }}>
            <span className="text-2xl mr-2" aria-hidden>🔑</span>加入房間
          </button>
        </div>
        {backButton(onBack, '← 返回選單')}
      </div>
    </div>
  );
}
