/** Recently finished songs (§12.7): played, skipped and removed requests, newest first. */
import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LoadFailed, LoadingSpinner } from '@/components/ui';
import { DayLog, EmptyState, LogEntry, StatusChip, tk, twitchErrorMessage, twitchRetry } from '../shared/ui';
import { songsApi } from './api';
import { describeStatus, formatSongDuration, requesterLabel } from './model';

export const HistoryPanel: React.FC<{ channelId: string }> = ({ channelId }) => {
  const [cursors, setCursors] = useState<Array<number | null>>([null]);
  const before = cursors[cursors.length - 1];
  const history = useQuery({
    queryKey: tk(channelId, 'songs', 'history', before),
    queryFn: () => songsApi.history(channelId, before),
    retry: twitchRetry,
    placeholderData: (previous) => previous,
  });

  if (history.isLoadingError) {
    return <LoadFailed title="History didn't load" message={twitchErrorMessage(history.error)} onRetry={() => history.refetch()} />;
  }
  if (history.isPending) return <LoadingSpinner />;

  return (
    <DayLog
      label="Song history"
      items={history.data.items}
      itemKey={(row) => row.id}
      at={(row) => row.created_at}
      render={(row) => (
        <LogEntry name={requesterLabel(row)}
          actions={<StatusChip tone={row.status === 'played' ? 'active' : 'neutral'}>{describeStatus(row.status)}</StatusChip>}>
          {row.title} <span className="tw-muted">{formatSongDuration(row.duration_s)}</span>
        </LogEntry>
      )}
      empty={<EmptyState title="No finished songs yet" description="Songs appear here for 30 days after they have played, been skipped or been removed." />}
      footer={(cursors.length > 1 || history.data.next_before_id) ? (
        <div className="tw-pager">
          <span className="tw-muted">Kept for 30 days.</span>
          <span className="tw-actions">
            <button type="button" className="btn" disabled={cursors.length <= 1} onClick={() => setCursors(cursors.slice(0, -1))}>Newer</button>
            <button type="button" className="btn" disabled={!history.data.next_before_id}
              onClick={() => history.data.next_before_id && setCursors([...cursors, history.data.next_before_id])}>Older</button>
          </span>
        </div>
      ) : <span className="tw-muted">Kept for 30 days.</span>}
    />
  );
};
