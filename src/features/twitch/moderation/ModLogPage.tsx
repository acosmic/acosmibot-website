/**
 * Moderation log (§11.4): every action the bot's filters, protections and
 * moderators on this dashboard took, newest first and grouped by day,
 * filterable by action and user. A name opens the user drawer. Entries are kept for 90 days.
 */
import React, { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Filter, X } from 'lucide-react';
import type { SectionProps } from '../types';
import {
  DayLog,
  EmptyState,
  Field,
  LogEntry,
  SectionPage,
  StatusChip,
  tk,
  twitchErrorMessage,
  twitchRetry,
  useFeedEvents,
} from '../shared/ui';
import { moderationApi } from './api';
import { LOG_ACTIONS, describeLogAction, logActionTone, modLogQuery, ruleLabel } from './model';
import { UserDrawer } from './UserDrawer';
import './moderation.css';

export const ModLogPage: React.FC<SectionProps> = ({ channelId }) => {
  const [action, setAction] = useState('');
  const [userFilter, setUserFilter] = useState<{ id: string; name: string } | null>(null);
  const [openUser, setOpenUser] = useState<string | null>(null);

  const log = useInfiniteQuery({
    queryKey: tk(channelId, 'moderation', 'log', action, userFilter?.id ?? ''),
    queryFn: ({ pageParam }) => moderationApi.modLog(channelId, modLogQuery({ action, userId: userFilter?.id ?? null, beforeId: pageParam })),
    initialPageParam: null as number | null,
    getNextPageParam: (last) => last.next_before_id ?? undefined,
    retry: twitchRetry,
  });
  useFeedEvents(['moderation.action'], () => { void log.refetch(); });

  const rows = log.data?.pages.flatMap((page) => page.items) ?? [];
  const filtered = Boolean(action || userFilter);

  return (
    <SectionPage
      title="Moderation log"
      description="Actions taken by the filters, raid and follow-bot protection, and moderators using this dashboard. Kept for 90 days."
      query={log}
    >
      <DayLog
        label="Moderation log"
        items={rows}
        itemKey={(row) => row.id}
        at={(row) => row.created_at}
        toolbar={(
          <div className="tw-toolbar">
            <Field label="Action">
              {(control) => (
                <select {...control} className="form-select" value={action} onChange={(event) => setAction(event.target.value)}>
                  <option value="">All actions</option>
                  {LOG_ACTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select>
              )}
            </Field>
            {userFilter && (
              <button type="button" className="btn" onClick={() => setUserFilter(null)}>
                Only {userFilter.name} <X size={16} aria-hidden="true" /><span className="visually-hidden"> (show every user)</span>
              </button>
            )}
          </div>
        )}
        render={(row) => {
          const userId = row.target_user_id;
          const name = row.target_login ?? (userId ? `User ${userId}` : 'Channel');
          return (
            <LogEntry
              name={name}
              onOpen={userId ? () => setOpenUser(userId) : undefined}
              openLabel={`Open ${name}`}
              actions={userId && !userFilter ? (
                <button type="button" className="tw-icon-button tw-mod-only" aria-label={`Show only ${name}`} title={`Show only ${name}`}
                  onClick={() => setUserFilter({ id: userId, name })}>
                  <Filter aria-hidden="true" />
                </button>
              ) : undefined}
            >
              <span className="tw-mod-action">
                <StatusChip tone={logActionTone(row.action)}>{describeLogAction(row)}</StatusChip>
                <span>{ruleLabel(row.rule)}</span>
              </span>
              {row.message_excerpt && <small className="tw-mod-message">{row.message_excerpt}</small>}
            </LogEntry>
          );
        }}
        empty={filtered
          ? <EmptyState title="Nothing matches" description="No entries for this action and user in the last 90 days." />
          : <EmptyState title="Nothing logged yet" description="Filter actions and dashboard actions appear here as they happen." />}
        footer={log.hasNextPage || log.isFetchNextPageError ? (
          <>
            <button type="button" className="btn" disabled={log.isFetchingNextPage} aria-busy={log.isFetchingNextPage}
              onClick={() => void log.fetchNextPage()}>{log.isFetchingNextPage ? 'Loading…' : 'Load older entries'}</button>
            {log.isFetchNextPageError && <span className="tw-field__error" role="alert">{twitchErrorMessage(log.error)}</span>}
          </>
        ) : undefined}
      />
      <UserDrawer channelId={channelId} userId={openUser} onClose={() => setOpenUser(null)} />
    </SectionPage>
  );
};
