/**
 * OnlineMatch - 線上對戰：大廳、等待房、對局
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MatchView } from '../components/MatchView';
import { OnlineLobby } from '../components/OnlineLobby';
import { WaitingRoom } from '../components/WaitingRoom';
import { lobbyTicket, useLobbyAccount } from '../hooks/useLobbyAccount';
import { useWebSocket, type JoinGameOptions, type ServerError } from '../hooks/useWebSocket';
import { buildOnlineRecord, toBoardCards, toSeatPlayers } from '../utils/online';
import { toVictoryData } from '../utils/victory';

interface OnlineMatchProps {
  onExit: () => void;
}

function TurnNotice({ isMyTurn, opponentOffline }: { isMyTurn: boolean; opponentOffline: boolean }) {
  return (
    <div className="mb-4 text-center" aria-live="polite">
      <div className="pixel-button inline-block px-6 py-3 mb-2 text-xl font-bold"
        style={{ background: isMyTurn ? '#6bcf7f' : '#666', color: 'var(--text-primary)' }}>
        {isMyTurn ? '▶ 你的回合！' : '⏸ 對手回合'}
      </div>
      {opponentOffline ? (
        <p role="status" data-testid="opponent-offline" className="text-xs font-bold text-[var(--neon-pink)]">
          對手斷線，等待重新連線…
        </p>
      ) : (
        <p className="text-xs text-[var(--text-muted)]">{isMyTurn ? '點擊兩張卡片來配對' : '等待對手行動...'}</p>
      )}
    </div>
  );
}

export function OnlineMatch({ onExit }: OnlineMatchProps) {
  const {
    connectionState, roomState, playerIndex, lastError, connectionId, isResumingSeat,
    joinGame, resumeWithAccount, flipCard, leaveRoom, requestRematch,
  } = useWebSocket();
  const lobby = useLobbyAccount();
  const [ticketError, setTicketError] = useState<ServerError | null>(null);
  const probedConnectionRef = useRef<number | null>(null);
  const isVerified = lobby.account.status === 'verified';

  // 已登入大廳、這個分頁沒有座位時，每條新連線問一次伺服器：這個帳號是否還有座位（換分頁、關掉重開都能回到對局）
  useEffect(() => {
    if (!connectionState.isConnected || !isVerified || roomState || isResumingSeat) return;
    // 座位剛被其他分頁接走：留在這裡顯示原因，由使用者決定要不要接回來
    if (lastError?.code === 'SEAT_TAKEN_OVER') return;
    if (probedConnectionRef.current === connectionId) return;
    probedConnectionRef.current = connectionId;
    lobbyTicket()
      .then((ticket) => resumeWithAccount(ticket, false))
      .catch(() => undefined);
  }, [connectionState.isConnected, isVerified, roomState, isResumingSeat, connectionId, lastError, resumeWithAccount]);

  const handleResume = useCallback(() => {
    setTicketError(null);
    lobbyTicket()
      .then((ticket) => resumeWithAccount(ticket, true))
      .catch(() => setTicketError({ code: 'LOBBY_TICKET_INVALID', message: '無法向遊戲王大廳取得票證，請重新登入' }));
  }, [resumeWithAccount]);

  const handleJoin = useCallback((options: JoinGameOptions) => {
    setTicketError(null);
    if (lobby.account.status !== 'verified') {
      joinGame(options);
      return;
    }
    const { name } = lobby.account.user;
    lobbyTicket()
      .then((ticket) => joinGame({ ...options, playerName: name, lobbyTicket: ticket }))
      .catch(() => setTicketError({ code: 'LOBBY_TICKET_INVALID', message: '無法向遊戲王大廳取得票證，請重新登入' }));
  }, [joinGame, lobby.account]);

  const handleExit = useCallback(() => {
    leaveRoom();
    onExit();
  }, [leaveRoom, onExit]);

  const cards = useMemo(() => (roomState ? toBoardCards(roomState.cards) : []), [roomState]);
  const record = useMemo(
    () => (roomState && playerIndex !== null ? buildOnlineRecord(roomState, playerIndex) : undefined),
    [roomState, playerIndex],
  );

  const handleCardClick = useCallback((cardId: string) => {
    const index = cards.findIndex((c) => c.id === cardId);
    if (index !== -1) flipCard(index);
  }, [cards, flipCard]);

  if (!roomState || playerIndex === null) {
    return (
      <OnlineLobby connectionState={connectionState} lastError={ticketError ?? lastError}
        onJoinGame={handleJoin} onBack={onExit} lobby={lobby}
        onResumeSeat={isVerified ? handleResume : undefined} />
    );
  }

  if (roomState.status === 'waiting') {
    return <WaitingRoom roomId={roomState.id} players={roomState.players} onLeave={handleExit} />;
  }

  const seats = toSeatPlayers(roomState);
  const mySeat = playerIndex === 1 ? 1 : 0;
  const opponentSeat = mySeat === 0 ? 1 : 0;
  const me = seats[mySeat];
  const opponent = seats[opponentSeat];
  const isFinished = roomState.status === 'finished';
  const isMyTurn = roomState.currentPlayerIndex === mySeat;
  const victoryData = isFinished ? toVictoryData(me, opponent, record, { viewerIsFirst: true }) : null;

  return (
    <MatchView
      top={{ player: opponent, playerNumber: opponentSeat === 0 ? 1 : 2, isCurrentTurn: !isMyTurn, label: '對手' }}
      bottom={{ player: me, playerNumber: mySeat === 0 ? 1 : 2, isCurrentTurn: isMyTurn, label: '你' }}
      cards={cards}
      gridCols={roomState.gridSize === '4x4' ? 4 : 6}
      boardDisabled={!isMyTurn || isFinished || !connectionState.isConnected}
      onCardClick={handleCardClick}
      timeLeft={roomState.turnTimeLeft}
      notice={(
        <>
          {connectionState.error && (
            <p role="alert" className="mb-3 px-4 py-2 text-sm font-bold"
              style={{ background: '#ffd166', border: '3px solid var(--border-color)' }}>
              {connectionState.error}
            </p>
          )}
          <TurnNotice isMyTurn={isMyTurn} opponentOffline={!opponent.isConnected && !isFinished} />
        </>
      )}
      footerText={`房間：${roomState.id} | 已配對：${roomState.matchedPairs} / ${roomState.totalPairs}`}
      exitLabel="離開遊戲"
      onExit={handleExit}
      victoryData={victoryData}
      onPlayAgain={requestRematch}
    />
  );
}
