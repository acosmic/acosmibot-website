import { SavedChannel, SavedSettings } from '@/features/setup/SavedSettings';
import { Guide, step, toggle, useDestination } from '@/features/setup/Guide';
import React from 'react';
import { useParams } from 'react-router-dom';
import { useModerationConfig } from './useModerationConfig';
import { ChannelSelect, ChannelMultiSelect, LoadingSpinner } from '@/components/ui';
import { useDirtyState } from '@/hooks/useDirtyState';
import { ModerationConfig } from '@/types/features';

export const ModerationPage: React.FC = () => {
  const { guildId } = useParams<{ guildId: string }>();
  const { data, isLoading, isFetching, error, refetch, save, isSaving } = useModerationConfig(guildId!);
  const { form, setForm, isDirty, resetForm, review } = useDirtyState<ModerationConfig>(data);
  const { destination, channelIssue } = useDestination(guildId!, form?.enabled);

  if (isLoading) return <LoadingSpinner />;
  if (!form || !data)
    return (
      <div className="feature-page">
        <div className="page-header text-start mt-0">
          <h1>Moderation Tools</h1>
          <p>Monitor and manage your community effectively.</p>
        </div>
        <div className="feature-load-state" role={error ? 'alert' : 'status'}>
          <strong>
            {error ? 'Moderation settings could not be loaded.' : 'No moderation settings are available.'}
          </strong>
          <span>
            {error
              ? 'Check your connection or permissions, then try again.'
              : 'Try refreshing this server configuration.'}
          </span>
          <button type="button" className="btn" disabled={isFetching} onClick={() => void refetch()}>
            {isFetching ? 'Retrying…' : 'Try again'}
          </button>
        </div>
      </div>
    );

  const issue = form.enabled ? channelIssue(form.mod_log_channel_id) : undefined;
  const updateEvent = (
    category: string,
    eventName: string | null,
    updates: { enabled?: boolean; channel_id?: string | null; ignored_channel_ids?: string[] },
  ) => {
    const newEvents = { ...form.events };

    if (category === 'on_audit_log_entry') {
      newEvents.on_audit_log_entry = { ...newEvents.on_audit_log_entry };
      newEvents.on_audit_log_entry[eventName!] = {
        ...newEvents.on_audit_log_entry[eventName!],
        ...updates,
      };
    } else if (category === 'on_member_update') {
      newEvents.on_member_update = { ...newEvents.on_member_update };
      newEvents.on_member_update[eventName!] = {
        ...newEvents.on_member_update[eventName!],
        ...updates,
      };
    } else {
      const cat = category as keyof typeof form.events;
      if (!(newEvents as any)[cat]) (newEvents as any)[cat] = { enabled: false, channel_id: null };
      (newEvents as any)[cat] = { ...(newEvents as any)[cat], ...updates };
    }

    setForm({ events: newEvents });
  };

  return (
    <div className="feature-page">
      <div className="page-header text-start mt-0 mb-4">
        <h1>Moderation Tools</h1>
        <p>Monitor and manage your community effectively.</p>
      </div>

      <Guide
        onDiscard={resetForm}
        wide
        summary="Staff logs, member activity and message monitoring"
        overview={<SavedSettings items={[
          ['Staff log', <SavedChannel id={data.mod_log_channel_id} />],
          ['Member activity', <SavedChannel id={data.member_activity_channel_id} empty="No separate channel" />],
          ...Object.entries(data.events.on_audit_log_entry ?? {}).map(([event, rule]) =>
            [event.replaceAll('_', ' ').replace(/^./, c => c.toUpperCase()),
              rule.enabled && (rule.channel_id ? <SavedChannel id={rule.channel_id} /> : true)] as const),
          ['Message edits', !!data.events.on_message_edit?.enabled],
          ['Message deletions', !!data.events.on_message_delete?.enabled],
          ['Members joining', !!data.events.on_member_join?.enabled],
          ['Members leaving', !!data.events.on_member_remove?.enabled],
        ]} />}
        issue={issue}
        review={review}
        name="Moderation logs"
        action={data?.mod_log_channel_id ? 'Review logging' : 'Set up'}
        finish="Save settings"
        busy={isSaving}
        unchanged={!isDirty}
        onApply={() => save(form)}
        state={data.enabled ? 'On' : 'Off'}
        steps={[
          toggle(
            'Turn on logging?',
            'This covers selected events and existing message rules.',
            form.enabled,
            (enabled) => setForm({ enabled }),
          ),
          destination(
            form.mod_log_channel_id,
            (mod_log_channel_id) => setForm({ mod_log_channel_id }),
            'Which staff channel should hold logs?',
            'Choose a private channel',
            form.enabled,
            'These logs can contain private details. Choose a staff-only channel.',
          ),

          destination(
            form.member_activity_channel_id,
            (member_activity_channel_id) => setForm({ member_activity_channel_id }),
            'Where should member activity go?',
            'No separate channel',
            false,
            'Choose a private channel for joins, departures and other member activity.',
          ),
          step(
            'Which events should be logged?',
            'Choose a separate channel for any event that needs one.',
            ['ban', 'unban', 'kick', 'mute']
              .filter((k) => form.events.on_audit_log_entry?.[k]?.enabled)
              .join(', ') || 'None',
            <div className="row">
              {['ban', 'unban', 'kick', 'mute'].map((event) => {
                const switchId = `moderation-audit-${event}`;
                return (
                  <div key={event} className="col-md-6 mb-4">
                    <div className="nested-control-group p-3">
                      <div className="d-flex justify-content-between align-items-center mb-3">
                        <label className="fw-bold text-capitalize" htmlFor={switchId}>
                          {event} Logs
                        </label>
                        <div className="form-check form-switch">
                          <input
                            id={switchId}
                            type="checkbox"
                            role="switch"
                            className="form-check-input"
                            checked={form.events.on_audit_log_entry?.[event]?.enabled || false}
                            onChange={(e) =>
                              updateEvent('on_audit_log_entry', event, { enabled: e.target.checked })
                            }
                          />
                        </div>
                      </div>
                      <ChannelSelect
                        guildId={guildId!}
                        value={form.events.on_audit_log_entry?.[event]?.channel_id || null}
                        onChange={(v) => updateEvent('on_audit_log_entry', event, { channel_id: v })}
                        placeholder="Use master log channel"
                      />
                    </div>
                  </div>
                );
              })}
            </div>,
          ),
          step(
            'Which message changes should staff see?',
            'You can exclude private channels from each log.',
            [
              form.events.on_message_edit?.enabled && 'Edits',
              form.events.on_message_delete?.enabled && 'Deletions',
            ]
              .filter(Boolean)
              .join(', ') || 'None',
            <>
              {' '}
              <div className="row">
                {['on_message_edit', 'on_message_delete'].map((event) => {
                  const switchId = `moderation-message-${event}`;
                  return (
                    <div key={event} className="col-md-6 mb-4">
                      <div className="nested-control-group p-3">
                        <div className="d-flex justify-content-between align-items-center mb-3">
                          <label className="fw-bold" htmlFor={switchId}>
                            {event.replace(/_/g, ' ').replace('on ', '').toUpperCase()}
                          </label>
                          <div className="form-check form-switch">
                            <input
                              id={switchId}
                              type="checkbox"
                              role="switch"
                              className="form-check-input"
                              checked={(form.events as any)[event]?.enabled || false}
                              onChange={(e) => updateEvent(event, null, { enabled: e.target.checked })}
                            />
                          </div>
                        </div>
                        <ChannelSelect
                          guildId={guildId!}
                          value={(form.events as any)[event]?.channel_id || null}
                          onChange={(v) => updateEvent(event, null, { channel_id: v })}
                          placeholder="Use master log channel"
                        />
                        <ChannelMultiSelect
                          guildId={guildId!}
                          value={(form.events as any)[event]?.ignored_channel_ids || []}
                          onChange={(v) => updateEvent(event, null, { ignored_channel_ids: v })}
                          label="Ignore Channels"
                          placeholder="No channels ignored..."
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </>,
          ),
        ]}
      />
    </div>
  );
};
