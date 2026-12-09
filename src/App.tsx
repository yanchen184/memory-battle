/**
 * Memory Battle - 路由與模式選單
 */

import { useCallback } from 'react';
import { HashRouter, Navigate, Route, Routes, useNavigate } from 'react-router';
import { HistoryPanel } from './components';
import { LobbyAccountBar } from './components/LobbyAccountBar';
import { useLobbyAccount } from './hooks/useLobbyAccount';
import { LocalMatch } from './screens/LocalMatch';
import { OnlineMatch } from './screens/OnlineMatch';

const MODES = [
  { path: '/local', icon: '👥', label: '本地雙人對戰', color: '#6eb5ff' },
  { path: '/ai', icon: '🤖', label: '挑戰 AI', color: '#6bcf7f' },
  { path: '/online', icon: '🌐', label: '線上對戰', color: '#ff6b9d' },
] as const;

const TITLE_STYLE = {
  color: '#00f5ff',
  fontSize: 'clamp(2.5rem, min(13vw, 10vh), 6rem)',
  lineHeight: 1.1,
  WebkitTextStroke: '2px var(--border-color)',
  textShadow: '4px 4px 0 var(--border-color), 0 0 24px rgba(0, 245, 255, 0.6)',
};

const MODE_LABEL_SIZE = 'clamp(1.25rem, min(5.5vw, 4vh), 2.25rem)';

function ModeSelect() {
  const navigate = useNavigate();
  const lobby = useLobbyAccount();
  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-6">
      <div className="w-full max-w-[600px] flex flex-col items-center">
        <h1 className="font-black text-center tracking-wide" style={TITLE_STYLE}>記憶翻牌對戰</h1>
        <p className="mt-2 mb-5 text-center font-black text-[var(--text-primary)]"
          style={{ fontSize: 'clamp(1.25rem, min(5vw, 4vh), 2.5rem)' }}>
          選擇遊戲模式
        </p>
        <LobbyAccountBar account={lobby.account} onLogin={lobby.login} onLogout={lobby.logout} className="font-cjk mb-5 text-base md:text-lg" />
        <nav className="flex flex-col gap-4 w-full" aria-label="遊戲模式">
          {MODES.map((mode) => (
            <button key={mode.path} onClick={() => navigate(mode.path)}
              className="pixel-button font-cjk w-full flex items-center justify-center gap-4 px-6 py-3 font-bold"
              style={{ background: mode.color, color: 'var(--text-primary)', fontSize: MODE_LABEL_SIZE }}>
              <span aria-hidden>{mode.icon}</span>
              {mode.label}
            </button>
          ))}
        </nav>
        <HistoryPanel />
        <p className="mt-4 text-xs text-[var(--text-muted)]">記憶翻牌對戰 v3.0.0 - 像素冒險版</p>
      </div>
    </div>
  );
}

function AppRoutes() {
  const navigate = useNavigate();
  const goHome = useCallback(() => navigate('/'), [navigate]);
  return (
    <Routes>
      <Route path="/" element={<ModeSelect />} />
      <Route path="/local" element={<LocalMatch key="local" mode="local" onExit={goHome} />} />
      <Route path="/ai" element={<LocalMatch key="ai" mode="ai" onExit={goHome} />} />
      <Route path="/online" element={<OnlineMatch onExit={goHome} />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <HashRouter>
      <AppRoutes />
    </HashRouter>
  );
}
