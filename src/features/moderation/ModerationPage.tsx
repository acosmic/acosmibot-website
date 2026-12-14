import { Guide, step, toggle, useDestination } from '@/features/setup/Guide';
import React from 'react';
import { useParams } from 'react-router-dom';
import { useModerationConfig } from './useModerationConfig';
import { ChannelSelect, ChannelMultiSelect, FeatureToggle, SaveBar, LoadingSpinner, CollapsibleSection } from '@/components/ui';
import { useDirtyState } from '@/hooks/useDirtyState';
import { ModerationConfig } from '@/types/features';

export const ModerationPage: React.FC = () => {
  const { guildId } = useParams<{ guildId: string }>();
  const { destination, channelIssue } = useDestination(guildId!);
  const { data, isLoading, isFetching, error, refetch, save, isSaving, saveError } = useModerationConfig(guildId!);
  const { form, setForm, isDirty, resetForm, review } = useDirtyState<ModerationConfig>(data);

  if (isLoading) return <LoadingSpinner />;
  if (!form) return (
    <div className="feature-page">
      <div className="page-header text-start mt-0">
        <h1>Moderation Tools</h1>
        <p>Monitor and manage your community effectively.</p>
      </div>
      <div className="feature-load-state" role={error ? 'alert' : 'status'}>
        <strong>{error ? 'Moderation settings could not be loaded.' : 'No moderation settings are available.'}</strong>
        <span>{error ? 'Check your connection or permissions, then try again.' : 'Try refreshing this server configuration.'}</span>
        <button type="button" className="btn" disabled={isFetching} onClick={() => void refetch()}>
          {isFetching ? 'Retrying…' : 'Try again'}
        </button>
      </div>
    </div>
  );

  const issue = form.enabled ? channelIssue(form.mod_log_channel_id) : undefined;
  const updateEvent = (category: string, eventName: string | null, updates: { enabled?: boolean; channel_id?: string | null; ignored_channel_ids?: string[] }) => {
    const newEvents = { ...form.events };

    if (category === 'on_audit_log_entry') {
      newEvents.on_audit_log_entry = { ...newEvents.on_audit_log_entry };
      newEvents.on_audit_log_entry[eventName!] = {
        ...newEvents.on_audit_log_entry[eventName!],
        ...updates
      };
    } else if (category === 'on_member_update') {
      newEvents.on_member_update = { ...newEvents.on_member_update };
      newEvents.on_member_update[eventName!] = {
        ...newEvents.on_member_update[eventName!],
        ...updates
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

      <Guide issue={issue} review={review} name="Moderation logs" action={data?.mod_log_channel_id ? 'Review logging' : 'Set up'} finish="Save settings" busy={isSaving} unchanged={!isDirty}
        onApply={() => save(form)} state={form.enabled ? 'On' : 'Off'}
        steps={[
          toggle('Turn on logging?', 'This applies to all selected events, including existing message monitoring rules.',form.enabled,enabled=>setForm({enabled})),
          ...(form.enabled ? [
          destination(form.mod_log_channel_id,mod_log_channel_id=>setForm({mod_log_channel_id}),'Which staff channel should hold logs?','Choose a private channel',true,'These events can expose private information. Verify staff-only access in Discord first.'),
          step('Which events should be logged?', 'Existing channel overrides and message monitoring settings stay in place.', ['ban','unban','kick','mute'].filter(k=>form.events.on_audit_log_entry?.[k]?.enabled).join(', ')||'None',<div className="guide-choices">{['ban','unban','kick','mute'].map(k=><button type="button" key={k} aria-pressed={!!form.events.on_audit_log_entry?.[k]?.enabled} onClick={()=>updateEvent('on_audit_log_entry',k,{enabled:!form.events.on_audit_log_entry?.[k]?.enabled})}>{k} · {form.events.on_audit_log_entry?.[k]?.enabled?'On':'Off'}</button>)}</div>),
          ] : []),
        ]}
      />
      <FeatureToggle
        enabled={form.enabled}
        onChange={(v) => setForm({ enabled: v })}
        description="Enable moderation logging and automated monitoring."
      />

      <section className="dashboard-open-section">
        <h3 className="mb-4">Global Logging</h3>
        <ChannelSelect
          guildId={guildId!}
          value={form.mod_log_channel_id}
          onChange={(v) => setForm({ mod_log_channel_id: v })}
          label="Master Moderation Log"
          placeholder="Select a channel for all mod logs..."
        />
        <ChannelSelect
          guildId={guildId!}
          value={form.member_activity_channel_id}
          onChange={(v) => setForm({ member_activity_channel_id: v })}
          label="Member Activity Log"
          placeholder="Select a channel for join/leave/activity..."
        />
      </section>

      <CollapsibleSection title="Audit Log Events" defaultOpen={true}>
        <div className="row">
          {['ban', 'unban', 'kick', 'mute'].map(event => {
            const switchId = `moderation-audit-${event}`;
            return (
            <div key={event} className="col-md-6 mb-4">
              <div className="nested-control-group p-3">
                <div className="d-flex justify-content-between align-items-center mb-3">
                  <label className="fw-bold text-capitalize" htmlFor={switchId}>{event} Logs</label>
                  <div className="form-check form-switch">
                    <input
                      id={switchId}
                      type="checkbox"
                      role="switch"
                      className="form-check-input"
                      checked={form.events.on_audit_log_entry?.[event]?.enabled || false}
                      onChange={(e) => updateEvent('on_audit_log_entry', event, { enabled: e.target.checked })}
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
        </div>
      </CollapsibleSection>

      <CollapsibleSection title="Message Monitoring">
        <div className="row">
          {['on_message_edit', 'on_message_delete'].map(event => {
            const switchId = `moderation-message-${event}`;
            return (
            <div key={event} className="col-md-6 mb-4">
              <div className="nested-control-group p-3">
                <div className="d-flex justify-content-between align-items-center mb-3">
                  <label className="fw-bold" htmlFor={switchId}>{event.replace(/_/g, ' ').replace('on ', '').toUpperCase()}</label>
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
      </CollapsibleSection>

      <SaveBar saveDisabled={!!issue} validationMessage={issue} review={review}
        isDirty={isDirty}
        onSave={() => save(form)}
        onDiscard={resetForm}
        isSaving={isSaving}
        saveError={saveError}
      />
    </div>
  );
};
