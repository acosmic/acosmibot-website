/**
 * Activity (§11.4, §12.9): the channel's event log (follows, subs, gifts,
 * cheers, raids, redemptions, Hype Trains, ad breaks, polls, predictions),
 * filterable by type, paged with "Load older", and updated live from the feed.
 * Names and messages are untrusted and render only as React text.
 */
import React, { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import type { SectionProps } from '../types';
import {
  DayLog,
  EmptyState,
  LogEntry,
  Panel,
  ReadOnlyNotice,
  SectionPage,
  SettingsSaveBar,
  activitySentence,
  describeActivityEvent,
  describeActivityRow,
  mergeActivity,
  tk,
  twitchErrorMessage,
  twitchRetry,
  useFeedEvents,
  useSectionSettings,
  type ActivityLine,
} from '../shared/ui';
import { activityApi } from './api';
import {
  ACTIVITY_LIVE_MAX,
  ACTIVITY_TYPES,
  ACTIVITY_TYPE_LABELS,
  activityFilterAdmits,
  feedActivityType,
  type ActivitySettings,
  type ActivityType,
} from './model';
import './overlays.css';

export const ActivityPage: React.FC<SectionProps> = ({ channelId, channel, role }) => {
  const settings = useSectionSettings<ActivitySettings>(channelId, 'activity');
  const [selected, setSelected] = useState<ActivityType[]>([]);
  const [live, setLive] = useState<ActivityLine[]>([]);
  const typesKey = selected.join(',');

  const log = useInfiniteQuery({
    queryKey: tk(channelId, 'activity', 'log', typesKey),
    queryFn: ({ pageParam }) => activityApi.list(channelId, selected, pageParam),
    initialPageParam: null as number | null,
    getNextPageParam: (last) => last.next_before_id ?? null,
    retry: twitchRetry,
  });

  useFeedEvents(['activity.'], (event) => {
    const type = feedActivityType(event.type, event.data);
    if (!activityFilterAdmits(selected, type)) return;
    setLive((lines) => [describeActivityEvent(event), ...lines.filter((line) => line.key !== `feed-${event.id}`)].slice(0, ACTIVITY_LIVE_MAX));
  });

  const toggle = (type: ActivityType, on: boolean) => {
    setLive([]);
    setSelected((current) => ACTIVITY_TYPES.filter((item) => (item === type ? on : current.includes(item))));
  };
  const clearFilters = () => { setLive([]); setSelected([]); };
  const refresh = () => { setLive([]); void log.refetch(); };

  const stored = (log.data?.pages ?? []).flatMap((page) => page.items ?? []).map(describeActivityRow);
  const lines = mergeActivity(live, stored);
  const filtered = selected.length > 0;

  return (
    <SectionPage
      title="Activity"
      description="Follows, subscriptions, gifts, cheers, raids, redemptions and other channel events. New events appear here as they happen."
      query={log}
      actions={(
        <button type="button" className="btn" onClick={refresh} disabled={log.isFetching} aria-busy={log.isFetching}>
          <RefreshCw size={16} aria-hidden="true" /> Refresh
        </button>
      )}
    >
      <DayLog
        live
        label="Activity"
        items={lines}
        itemKey={(line) => line.key}
        at={(line) => line.at}
        toolbar={(
          <fieldset className="tw-ov-filter">
            <legend className="visually-hidden">Show only</legend>
            <button type="button" className={`tw-ov-chip${filtered ? '' : ' is-selected'}`} aria-pressed={!filtered} onClick={clearFilters}>Everything</button>
            {ACTIVITY_TYPES.map((type) => {
              const id = `tw-activity-filter-${type}`;
              const checked = selected.includes(type);
              return (
                <label key={type} htmlFor={id} className={`tw-ov-chip${checked ? ' is-selected' : ''}`}>
                  <input id={id} type="checkbox" className="visually-hidden" checked={checked}
                    onChange={(event) => toggle(type, event.target.checked)} />
                  {ACTIVITY_TYPE_LABELS[type]}
                </label>
              );
            })}
          </fieldset>
        )}
        render={(line) => (
          <LogEntry name={line.actor ?? channel.display_name}>
            {activitySentence(line)}
            {line.message && <small>“{line.message}”</small>}
          </LogEntry>
        )}
        empty={filtered ? (
          <EmptyState title="No matching events" description="Nothing of these types has happened yet. Choose other types or show everything." />
        ) : (
          <EmptyState title="No activity yet" description="Follows, subscriptions, cheers, raids and redemptions appear here as they happen." />
        )}
        footer={log.hasNextPage || log.isFetchNextPageError ? (
          <>
            <button type="button" className="btn" onClick={() => void log.fetchNextPage()} disabled={log.isFetchingNextPage}
              aria-busy={log.isFetchingNextPage}>
              {log.isFetchingNextPage ? 'Loading…' : 'Load older'}
            </button>
            {log.isFetchNextPageError && <span className="tw-field__error" role="alert">{twitchErrorMessage(log.error)}</span>}
          </>
        ) : undefined}
      />

      {settings.form && (
        <Panel
          title="Keep the activity log" description="Turning this off still shows new events here live, but stops storing them. Stored events are kept for 90 days."
          toggle={{ checked: settings.form.enabled, disabled: !settings.canWrite, onChange: (enabled) => settings.setForm({ enabled }) }}
        >
          {!settings.canWrite && <ReadOnlyNotice required={settings.writeRole} role={role} />}
        </Panel>
      )}
      <SettingsSaveBar settings={settings} />
    </SectionPage>
  );
};
