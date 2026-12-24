/** Recent rounds (§10.7.5 `GET /games/rounds`): what ran, how it ended and how many points moved. */
import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LoadFailed, LoadingSpinner } from '@/components/ui';
import { DayLog, EmptyState, Field, LogEntry, StatusChip, tk, twitchErrorMessage, twitchRetry } from '../shared/ui';
import { gamesApi } from './api';
import { GAME_LABELS, GAME_NAMES, STATUS_LABELS, describeStakes, roundTitle, type GameName, type RoundStatus } from './model';

const TONE: Record<RoundStatus, 'active' | 'neutral' | 'warning' | 'error'> = {
  open: 'active', locked: 'warning', resolved: 'neutral', cancelled: 'neutral', refunded: 'neutral',
};

export const RoundsTab: React.FC<{ channelId: string; currency: string }> = ({ channelId, currency }) => {
  const [game, setGame] = useState<GameName | ''>('');
  const list = useQuery({
    queryKey: tk(channelId, 'games', 'rounds', game),
    queryFn: () => gamesApi.rounds(channelId, game),
    retry: twitchRetry,
    refetchInterval: 30_000,
    placeholderData: (previous) => previous,
  });

  if (list.isPending) return <LoadingSpinner />;
  if (list.isLoadingError) {
    return <LoadFailed title="Recent rounds didn't load" message={`${twitchErrorMessage(list.error)} Nothing was changed.`} onRetry={() => list.refetch()} />;
  }
  return (
    <DayLog
      label="Recent game rounds"
      items={list.data.items}
      itemKey={(round) => round.id}
      at={(round) => round.created_at}
      toolbar={(
        <div className="tw-toolbar">
          <Field label="Game">
            {(control) => (
              <select {...control} className="form-select" value={game} onChange={(event) => setGame(event.target.value as GameName | '')}>
                <option value="">All games</option>
                {GAME_NAMES.map((name) => <option key={name} value={name}>{GAME_LABELS[name]}</option>)}
              </select>
            )}
          </Field>
        </div>
      )}
      render={(round) => (
        <LogEntry name={GAME_LABELS[round.game]} actions={<StatusChip tone={TONE[round.status]}>{STATUS_LABELS[round.status]}</StatusChip>}>
          {roundTitle(round) !== GAME_LABELS[round.game] && <div>{roundTitle(round)}</div>}
          <span className="tw-muted">{describeStakes(round, currency)}</span>
        </LogEntry>
      )}
      empty={<EmptyState title="No rounds yet" description="Duels, heists, raffles, trivia, bingo and contests show up here after they start." />}
    />
  );
};
