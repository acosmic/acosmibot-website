/**
 * Viewer queue (§11.4, §12.6): a line of viewers waiting to play with the streamer. Open or close the line,
 * pick who is next (the bot announces the pick in chat), remove people, and change the queue settings.
 * Viewers use !queue join, !queue leave, !queue position and !queue list in chat.
 */
import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ConfirmDialog } from '@/components/ui';
import type { SectionProps } from '../types';
import {
  Amount,
  EmptyState,
  NumberField,
  Panel,
  PublicLink,
  ReadOnlyNotice,
  RecordTable,
  Rows,
  SectionPage,
  SettingsSaveBar,
  Switch,
  TabPanel,
  Tabs,
  TemplateField,
  When,
  combineQueries,
  tk,
  twitchErrorMessage,
  twitchRetry,
  useChannelMutation,
  useFeedEvents,
  useSectionSettings,
} from '../shared/ui';
import { queueApi } from './api';
import { QUEUE_LIMITS, TEMPLATE_MAX, clampPickCount, queueSettingsProblem, type QueueEntry, type QueueResponse, type ViewerQueueSettings } from './model';
import './engagement.css';

export const QueuePage: React.FC<SectionProps> = ({ channelId, channel, role }) => {
  const queryClient = useQueryClient();
  const settings = useSectionSettings<ViewerQueueSettings>(channelId, 'viewer_queue');
  const [tab, setTab] = useState<'queue' | 'settings'>('queue');
  const [count, setCount] = useState(1);
  const [confirmClear, setConfirmClear] = useState(false);

  const queue = useQuery({
    queryKey: tk(channelId, 'queue'),
    queryFn: () => queueApi.get(channelId),
    retry: twitchRetry,
  });
  // The bot and other dashboards publish queue.update; refetch the list when the line changes.
  useFeedEvents(['queue.update'], () => { void queryClient.invalidateQueries({ queryKey: tk(channelId, 'queue') }); });

  const data: QueueResponse | undefined = queue.data;
  const isOpen = data?.open ?? false;
  const enabled = data?.enabled ?? false;

  const act = useChannelMutation({
    mutationFn: (body: Parameters<typeof queueApi.action>[1]) => queueApi.action(channelId, body),
    invalidate: [tk(channelId, 'queue')],
    successMessage: (_result, body) => (body.action === 'open' ? 'Queue opened' : body.action === 'close' ? 'Queue closed' : 'Picked and announced in chat'),
    errorMessage: false,
  });
  const remove = useChannelMutation({
    mutationFn: (entry: QueueEntry) => queueApi.remove(channelId, entry.id),
    invalidate: [tk(channelId, 'queue')],
    successMessage: 'Removed from the queue',
    errorMessage: 'Could not remove them.',
  });
  const clear = useChannelMutation({
    mutationFn: () => queueApi.clear(channelId),
    invalidate: [tk(channelId, 'queue')],
    successMessage: (result) => `Cleared ${result.cleared} from the queue`,
    errorMessage: 'Could not clear the queue.',
    onSuccess: () => setConfirmClear(false),
    onError: () => setConfirmClear(false),
  });

  const items = data?.items ?? [];
  const publicOn = Boolean(settings.value?.enabled && settings.value?.public_page);
  const problem = settings.form ? queueSettingsProblem(settings.form) : null;

  return (
    <SectionPage
      title="Viewer queue"
      description="A line for viewers who want to play with you. They join with !queue join in chat; you decide when it is open and who is next."
      query={combineQueries(queue, settings.query)}
    >
      <Tabs
        label="Viewer queue sections" idPrefix="tw-queue"
        tabs={[{ id: 'queue', label: 'Queue', count: items.length }, { id: 'settings', label: 'Settings' }]}
        active={tab} onChange={(id) => setTab(id as 'queue' | 'settings')}
      />
      <TabPanel idPrefix="tw-queue" id="queue" active={tab}>
        <Panel
          flush
          tone={isOpen ? 'live' : 'default'}
          title={items.length === 1 ? '1 viewer waiting' : `${items.length} viewers waiting`}
          state={{ tone: isOpen ? 'active' : 'neutral', label: isOpen ? 'Open' : 'Closed' }}
          description={!enabled
            ? 'The viewer queue is turned off. Turn it on in the Settings tab so viewers can join.'
            : isOpen ? 'Viewers can join with !queue join in chat.' : 'Viewers cannot join until you open the queue.'}
          actions={(
            <button
              type="button" className={`btn${isOpen ? '' : ' primary'}`} disabled={act.isPending || !enabled}
              onClick={() => act.mutate({ action: isOpen ? 'close' : 'open' })}
            >
              {isOpen ? 'Close the queue' : 'Open the queue'}
            </button>
          )}
        >
          <RecordTable
            rows={items}
            rowKey={(entry) => entry.id}
            caption="Viewers waiting"
            toolbar={(items.length > 0 || Boolean(act.error)) && (
              <div className="tw-toolbar tw-en-pick">
                {items.length > 0 && (
                  <>
                    <span>Pick the next</span>
                    <Amount min={1} max={QUEUE_LIMITS.pickMax} value={count} aria-label="How many viewers to pick"
                      onChange={(value) => setCount(clampPickCount(value))} />
                    <button
                      type="button" className="btn primary" disabled={act.isPending}
                      onClick={() => act.mutate({ action: 'pick_next', count: clampPickCount(count) })}
                    >
                      Pick and announce
                    </button>
                    <button type="button" className="btn tw-push" onClick={() => setConfirmClear(true)}>Clear queue</button>
                  </>
                )}
                {Boolean(act.error) && <p className="tw-field__error tw-full" role="alert">{twitchErrorMessage(act.error)}</p>}
              </div>
            )}
            columns={[
              { key: 'place', header: '#', width: '56px', render: (entry) => items.indexOf(entry) + 1 },
              { key: 'name', header: 'Viewer', primary: true, render: (entry) => entry.display_name },
              { key: 'note', header: 'Note', clip: true, hideOnMobile: true, render: (entry) => (entry.note ? <span className="tw-clip" title={entry.note}>{entry.note}</span> : '') },
              { key: 'joined', header: 'Joined', hideOnMobile: true, render: (entry) => <When value={entry.created_at} as="relative" /> },
            ]}
            rowActions={(entry) => (
              <span className="tw-actions">
                <button type="button" className="btn" disabled={act.isPending} aria-label={`Pick ${entry.display_name}`}
                  onClick={() => act.mutate({ action: 'pick', entry_id: entry.id })}>Pick</button>
                <button type="button" className="btn" disabled={remove.isPending} aria-label={`Remove ${entry.display_name}`}
                  onClick={() => remove.mutate(entry)}>Remove</button>
              </span>
            )}
            footer={publicOn ? <PublicLink to={`/t/${encodeURIComponent(channel.login)}/queue`}>Open the public queue page</PublicLink> : undefined}
            empty={(
              <EmptyState
                title="Nobody is waiting"
                description={isOpen ? 'Viewers show up here as they join.' : 'Open the queue so viewers can join.'}
              />
            )}
          />
        </Panel>
      </TabPanel>
      <TabPanel idPrefix="tw-queue" id="settings" active={tab}>
        {settings.form && (
          <div className="tw-stack">
            {!settings.canWrite && <ReadOnlyNotice required={settings.writeRole} role={role} />}
            <Panel
              title="Viewer queue" description="Turns the queue and !queue on or off. Turn it on before opening the line."
              toggle={{ checked: settings.form.enabled, disabled: !settings.canWrite, onChange: (next) => settings.setForm({ enabled: next }) }}
            >
              <Rows>
                <NumberField label="Longest line" unit="viewers" help={`1 to ${QUEUE_LIMITS.sizeMax}.`} min={1} max={QUEUE_LIMITS.sizeMax}
                  value={settings.form.max_size} disabled={!settings.canWrite} onChange={(max_size) => settings.setForm({ max_size })} />
                <NumberField label="Cost to join" unit="points" help="Taken from the viewer's loyalty balance. 0 is free." min={0} max={QUEUE_LIMITS.costMax}
                  value={settings.form.cost} disabled={!settings.canWrite} onChange={(cost) => settings.setForm({ cost })} />
                <Switch
                  label="Let viewers add a note" description="For example their in-game name."
                  checked={settings.form.allow_notes} disabled={!settings.canWrite}
                  onChange={(allow_notes) => settings.setForm({ allow_notes })}
                />
                <Switch
                  label="Public queue page" description="Shows the line on a page anyone can open."
                  checked={settings.form.public_page} disabled={!settings.canWrite}
                  onChange={(public_page) => settings.setForm({ public_page })}
                />
                <TemplateField
                  label="Message when someone is picked" value={settings.form.pick_template} maxLength={TEMPLATE_MAX} context="other"
                  contextVars={['user', 'position']} field="viewer_queue.pick_template"
                  issues={settings.issuesFor('viewer_queue.pick_template')} disabled={!settings.canWrite} rows={2}
                  onChange={(pick_template) => settings.setForm({ pick_template })}
                />
              </Rows>
            </Panel>
          </div>
        )}
        <SettingsSaveBar settings={settings} validationMessage={problem ?? undefined} />
      </TabPanel>
      {confirmClear && (
        <ConfirmDialog
          kicker="Clear queue" title="Clear the whole queue?" confirmLabel="Clear queue" pending={clear.isPending}
          onConfirm={() => clear.mutate()} onClose={() => setConfirmClear(false)}
        >
          <p>Everyone waiting is removed from the line. Points already spent to join are not refunded.</p>
        </ConfirmDialog>
      )}
    </SectionPage>
  );
};
