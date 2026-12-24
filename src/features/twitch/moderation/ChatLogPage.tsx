/**
 * Chat log (§11.4, §12.3.5, §14.1): search this channel's recent chat by user
 * and text, open a user's history and act on it. Messages are grouped by day,
 * so each line only carries its time. The log is on by default,
 * kept for 7 days (at most 30) and can be turned off; turning it off stops new
 * messages from being stored, and stored ones expire with the retention.
 */
import React, { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { RefreshCw, Search } from 'lucide-react';
import type { SectionProps } from '../types';
import {
  DayLog,
  EmptyState,
  Field,
  LogEntry,
  NumberField,
  Panel,
  ReadOnlyNotice,
  Rows,
  SectionPage,
  SettingsSaveBar,
  StatusChip,
  isTwitchApiError,
  tk,
  twitchErrorMessage,
  twitchRetry,
  useSectionSettings,
} from '../shared/ui';
import { moderationApi } from './api';
import { LIMITS, badgeNames, chatLogQuery, type ChatLogSettings } from './model';
import { UserDrawer } from './UserDrawer';
import './moderation.css';

export const ChatLogPage: React.FC<SectionProps> = ({ channelId, role }) => {
  const settings = useSectionSettings<ChatLogSettings>(channelId, 'chat_log');
  const [userText, setUserText] = useState('');
  const [text, setText] = useState('');
  const [search, setSearch] = useState({ user: '', text: '' });
  const [problem, setProblem] = useState<string | null>(null);
  const [openUser, setOpenUser] = useState<string | null>(null);
  const enabled = settings.value?.enabled ?? false;

  const log = useInfiniteQuery({
    queryKey: tk(channelId, 'moderation', 'chat-log', search.user, search.text),
    queryFn: ({ pageParam }) => moderationApi.chatLog(channelId, chatLogQuery({ ...search, beforeId: pageParam }).query),
    initialPageParam: null as number | null,
    getNextPageParam: (last) => last.next_before_id ?? undefined,
    enabled: enabled,
    retry: twitchRetry,
  });

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const next = { user: userText, text };
    const checked = chatLogQuery(next);
    setProblem(checked.problem);
    if (!checked.problem) setSearch(next);
  };
  const clear = () => {
    setUserText('');
    setText('');
    setProblem(null);
    setSearch({ user: '', text: '' });
  };

  const rows = log.data?.pages.flatMap((page) => page.items) ?? [];
  const turnedOff = isTwitchApiError(log.error, 'invalid_state');
  const form = settings.form;
  const searching = Boolean(search.user.trim() || search.text.trim());

  return (
    <SectionPage
      title="Chat log"
      description="Recent chat in this channel, for looking up what a user said. Only moderators and above can see it."
      query={settings.query}
    >
      {form && !settings.canWrite && <ReadOnlyNotice required={settings.writeRole} role={role} what="chat log settings" />}
      {form && (
        <Panel
          title="Keep a chat log"
          description="Stores chat messages so moderators can look users up. Turning it off stores nothing new."
          toggle={{ checked: form.enabled, disabled: !settings.canWrite, onChange: (on) => settings.setForm({ enabled: on }) }}
        >
          <Rows>
            <NumberField label="Keep messages for" help="1 to 30 days. Older messages are deleted every night."
              unit={form.retention_days === 1 ? 'day' : 'days'} min={1} max={30} value={form.retention_days} disabled={!settings.canWrite}
              onChange={(next) => settings.setForm({ retention_days: Math.min(30, Math.max(1, Math.round(next))) })} />
          </Rows>
        </Panel>
      )}
      {form && (!enabled || turnedOff ? (
        <EmptyState title="The chat log is off" description="Turn it on above and save to start storing messages. Nothing is stored while it is off." />
      ) : (
        <DayLog
          label="Chat log"
          items={rows}
          itemKey={(row) => row.id}
          at={(row) => row.created_at}
          toolbar={(
            <>
              <form className="tw-toolbar" onSubmit={submit} role="search" aria-label="Search the chat log">
                <Field label="User" className="tw-mod-user">
                  {(control) => (
                    <input {...control} className="form-control" value={userText} maxLength={32} placeholder="Username or id"
                      autoCapitalize="none" autoComplete="off" spellCheck={false}
                      onChange={(event) => { setUserText(event.target.value); setProblem(null); }} />
                  )}
                </Field>
                <Field label="Message contains" className="tw-grow">
                  {(control) => (
                    <input {...control} className="form-control" value={text} maxLength={LIMITS.searchChars} placeholder="Any words"
                      onChange={(event) => setText(event.target.value)} />
                  )}
                </Field>
                <button type="submit" className="btn primary"><Search size={16} aria-hidden="true" /> Search</button>
                {searching && <button type="button" className="btn" onClick={clear}>Clear</button>}
                <button type="button" className="btn tw-square" aria-label="Refresh" title="Refresh" disabled={log.isFetching}
                  aria-busy={log.isFetching} onClick={() => void log.refetch()}>
                  <RefreshCw size={16} aria-hidden="true" />
                </button>
              </form>
              {problem && <p className="tw-field__error" role="alert">{problem}</p>}
              {log.isRefetchError && !log.isFetchNextPageError && (
                <p className="tw-field__error" role="alert">The newest messages didn't load. {twitchErrorMessage(log.error)}</p>
              )}
            </>
          )}
          render={(row) => (
            <LogEntry
              name={row.display_name || row.login}
              onOpen={() => setOpenUser(row.user_id)}
              openLabel={`Open ${row.display_name || row.login}`}
              tags={badgeNames(row.badges).shared && <StatusChip tone="neutral">Shared chat</StatusChip>}
            >
              <span className={`tw-mod-message${row.is_deleted ? ' is-deleted' : ''}`}>{row.text}</span>
              {row.is_deleted && <> <StatusChip tone="neutral">Deleted</StatusChip></>}
            </LogEntry>
          )}
          empty={log.isError ? (
            <div className="tw-inline-failed" role="alert">
              <span>The chat log didn't load. {twitchErrorMessage(log.error)}</span>
              <button type="button" className="btn" onClick={() => void log.refetch()}>Retry</button>
            </div>
          ) : log.isPending ? <p className="tw-muted" role="status">Loading messages…</p> : (
            <EmptyState title="No messages found" description={searching ? 'Try another user or fewer words.' : 'Messages appear here a few seconds after they are sent.'} />
          )}
          footer={log.hasNextPage || log.isFetchNextPageError ? (
            <>
              <button type="button" className="btn" disabled={log.isFetchingNextPage} aria-busy={log.isFetchingNextPage}
                onClick={() => void log.fetchNextPage()}>{log.isFetchingNextPage ? 'Loading…' : 'Load older messages'}</button>
              {log.isFetchNextPageError && <span className="tw-field__error" role="alert">{twitchErrorMessage(log.error)}</span>}
            </>
          ) : undefined}
        />
      ))}
      <UserDrawer channelId={channelId} userId={openUser} onClose={() => setOpenUser(null)} />
      <SettingsSaveBar settings={settings} />
    </SectionPage>
  );
};
