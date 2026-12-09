/**
 * LobbyAccountBar - 線上模式頂部的大廳帳號列：訪客／已驗證／錯誤，以及登入、登出
 */

import type { LobbyAccount } from '../hooks/useLobbyAccount';

interface LobbyAccountBarProps {
  account: LobbyAccount;
  onLogin: () => void;
  onLogout: () => void;
  /** 外框的寬度與外距；預設是線上大廳的窄版 */
  className?: string;
}

const linkButton = 'pixel-button shrink-0 px-4 py-2 text-sm md:text-base font-bold min-h-[44px]';

function Avatar({ label }: { label: string }) {
  return (
    <span aria-hidden className="shrink-0 w-11 h-11 flex items-center justify-center text-lg font-bold"
      style={{ background: '#6eb5ff', border: '3px solid var(--border-color)' }}>
      {label}
    </span>
  );
}

function content({ account, onLogin, onLogout }: LobbyAccountBarProps) {
  switch (account.status) {
    case 'loading':
      return <span className="text-[var(--text-muted)]">讀取大廳帳號中…</span>;
    case 'verified':
      return (
        <>
          <Avatar label={account.user.name.slice(0, 1)} />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-bold" data-testid="lobby-account-name">{account.user.name}</span>
            <span className="block text-sm" style={{ color: '#3e9e52' }}>✓ 伺服器已驗證大廳帳號</span>
          </span>
          <button type="button" onClick={onLogout} className={linkButton} style={{ background: 'var(--bg-card)' }}>
            登出
          </button>
        </>
      );
    case 'error':
      return (
        <>
          <Avatar label="!" />
          <span className="min-w-0 flex-1 font-bold" style={{ color: '#c2185b' }}>{account.message}</span>
          <button type="button" onClick={onLogin} className={linkButton} style={{ background: '#ffd166' }}>
            重新登入
          </button>
        </>
      );
    case 'guest':
      return (
        <>
          <Avatar label="?" />
          <span className="min-w-0 flex-1">
            <span className="block font-bold">訪客</span>
            <span className="block text-sm text-[var(--text-muted)]">登入後以大廳帳號名稱入座</span>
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
      className={`${props.className ?? 'mb-4 max-w-md text-sm'} w-full flex items-center justify-between gap-3 px-4 py-3 bg-[var(--bg-card)]`}
      style={{ border: '3px solid var(--border-color)', boxShadow: 'var(--shadow-pixel)' }}>
      {content(props)}
    </div>
  );
}
