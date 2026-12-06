/**
 * LobbyAccountBar - 線上模式頂部的大廳帳號列：訪客／已驗證／錯誤，以及登入、登出
 */

import type { LobbyAccount } from '../hooks/useLobbyAccount';

interface LobbyAccountBarProps {
  account: LobbyAccount;
  onLogin: () => void;
  onLogout: () => void;
}

const linkButton = 'pixel-button shrink-0 px-3 py-2 text-xs font-bold';

function content({ account, onLogin, onLogout }: LobbyAccountBarProps) {
  switch (account.status) {
    case 'loading':
      return <span className="text-[var(--text-muted)]">讀取大廳帳號中…</span>;
    case 'verified':
      return (
        <>
          <span className="min-w-0">
            <span className="block truncate font-bold" data-testid="lobby-account-name">{account.user.name}</span>
            <span className="block text-xs" style={{ color: '#3e9e52' }}>✓ 伺服器已驗證大廳帳號</span>
          </span>
          <button type="button" onClick={onLogout} className={linkButton} style={{ background: 'var(--bg-card)' }}>
            登出
          </button>
        </>
      );
    case 'error':
      return (
        <>
          <span className="min-w-0 text-xs font-bold" style={{ color: '#c2185b' }}>{account.message}</span>
          <button type="button" onClick={onLogin} className={linkButton} style={{ background: '#ffd166' }}>
            重新登入
          </button>
        </>
      );
    case 'guest':
      return (
        <>
          <span className="min-w-0">
            <span className="block font-bold">訪客</span>
            <span className="block text-xs text-[var(--text-muted)]">登入後以大廳帳號名稱入座</span>
          </span>
          <button type="button" onClick={onLogin} className={linkButton} style={{ background: '#6bcf7f' }}>
            用大廳帳號登入
          </button>
        </>
      );
  }
}

export function LobbyAccountBar(props: LobbyAccountBarProps) {
  return (
    <div data-testid="lobby-account" data-status={props.account.status} aria-live="polite"
      className="mb-4 w-full max-w-md flex items-center justify-between gap-3 px-4 py-3 text-sm bg-[var(--bg-card)]"
      style={{ border: '3px solid var(--border-color)' }}>
      {content(props)}
    </div>
  );
}
