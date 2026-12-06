/**
 * 遊戲王大廳統一帳號：登入頁、session 與票證由大廳提供，身分由本遊戲的對戰伺服器驗證。
 */

import { useCallback, useEffect, useState } from 'react';
import { serverHttpOrigin } from '../utils/online';
import { WS_URL } from './useWebSocket';

export const LOBBY_ORIGIN: string = import.meta.env.VITE_LOBBY_ORIGIN?.trim() || 'https://game.yanchen.app';
export const LOBBY_GAME_ID = 'memory';
const SERVER_ORIGIN = serverHttpOrigin(WS_URL);

export interface LobbyUser {
  id: string;
  name: string;
}

interface LobbySdk {
  session(): Promise<{ user: LobbyUser | null }>;
  ticket(gameId: string): Promise<{ ticket: string }>;
  loginUrl(returnTo?: string): string;
  logout(): Promise<unknown>;
}

export type LobbyAccount =
  | { status: 'loading' }
  | { status: 'guest' }
  | { status: 'verified'; user: LobbyUser }
  | { status: 'error'; message: string };

export interface LobbyAccountControls {
  account: LobbyAccount;
  login: () => void;
  logout: () => void;
}

let sdkPromise: Promise<LobbySdk> | null = null;

function loadSdk(): Promise<LobbySdk> {
  sdkPromise ??= (import(/* @vite-ignore */ `${LOBBY_ORIGIN}/sdk/yc-game-auth.js`) as Promise<LobbySdk>).catch((e: unknown) => {
    sdkPromise = null;
    throw e;
  });
  return sdkPromise;
}

/** 向大廳要一張給本遊戲的 5 分鐘票證；未登入大廳時丟出錯誤。 */
export async function lobbyTicket(): Promise<string> {
  const sdk = await loadSdk();
  return (await sdk.ticket(LOBBY_GAME_ID)).ticket;
}

/** 讀大廳 session，並把票證交給對戰伺服器驗證，回傳伺服器確認過的身分。 */
async function verifiedAccount(): Promise<LobbyAccount> {
  const sdk = await loadSdk();
  const { user } = await sdk.session();
  if (!user) return { status: 'guest' };
  if (!SERVER_ORIGIN) return { status: 'error', message: '線上模式未開放，無法驗證大廳帳號' };
  const res = await fetch(`${SERVER_ORIGIN}/api/lobby/me`, { headers: { authorization: `Bearer ${await lobbyTicket()}` } });
  const body = (await res.json().catch(() => ({}))) as { user?: LobbyUser; error?: string };
  if (!res.ok || !body.user) return { status: 'error', message: body.error ?? `伺服器驗證失敗（HTTP ${res.status}）` };
  return { status: 'verified', user: body.user };
}

export function useLobbyAccount(): LobbyAccountControls {
  const [account, setAccount] = useState<LobbyAccount>({ status: 'loading' });

  const load = useCallback(
    () => verifiedAccount()
      .catch((): LobbyAccount => ({ status: 'error', message: '連不上遊戲王大廳' }))
      .then(setAccount),
    [],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const login = useCallback(() => {
    loadSdk()
      .then((sdk) => location.assign(sdk.loginUrl(location.href)))
      .catch(() => setAccount({ status: 'error', message: '連不上遊戲王大廳' }));
  }, []);

  const logout = useCallback(() => {
    setAccount({ status: 'loading' });
    void loadSdk()
      .then((sdk) => sdk.logout())
      .catch(() => undefined)
      .then(load);
  }, [load]);

  return { account, login, logout };
}
