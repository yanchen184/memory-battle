/**
 * Memory Battle - 路由與模式選單
 */

import { useCallback } from 'react';
import { HashRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { HistoryPanel } from './components';
import { LocalMatch } from './screens/LocalMatch';
import { OnlineMatch } from './screens/OnlineMatch';

const MODES = [
  { path: '/local', icon: '🎮', label: '本地雙人對戰', color: '#6eb5ff' },
  { path: '/ai', icon: '🤖', label: '挑戰完美 AI', color: '#6bcf7f' },
  { path: '/online', icon: '🌐', label: '線上對戰', color: '#ff6b9d' },
] as const;

function ModeSelect() {
  const navigate = useNavigate();
  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-8">
      <h1 className="text-4xl md:text-6xl font-bold text-center mb-4"
        style={{ color: '#00f5ff', textShadow: '0 0 30px rgba(0, 245, 255, 0.5)' }}>
        記憶翻牌對戰
      </h1>
      <p className="text-[var(--text-secondary)] text-center mb-8 max-w-md">選擇遊戲模式</p>
      <nav className="flex flex-col gap-4 w-full max-w-md" aria-label="遊戲模式">
        {MODES.map((mode) => (
          <button key={mode.path} onClick={() => navigate(mode.path)}
            className="pixel-button w-full py-4 px-6 font-bold text-base"
            style={{ background: mode.color, color: 'var(--text-primary)' }}>
            <span className="text-2xl mr-2" aria-hidden>{mode.icon}</span>
            {mode.label}
          </button>
        ))}
      </nav>
      <HistoryPanel />
      <p className="mt-8 text-xs text-[var(--text-muted)]">記憶翻牌對戰 v3.0.0 - 像素冒險版</p>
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
