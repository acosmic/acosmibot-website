import { creatorChanges } from './creatorChanges';
import { TemplateField, TemplateInput, TemplateText } from '@/features/setup/TemplateField';
import { SavedChannel, SavedSettings, SavedState } from '@/features/setup/SavedSettings';
import './streamOverview.css';
import { EditStep, Guide, step, toggle, RoleNames, useDestination } from '@/features/setup/Guide';
import React, { useRef, useState } from 'react';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { UpgradeRestoreLink } from '@/components/ui/SavedFeaturePlan';
import { Check, CircleAlert, Plus, RadioTower, Trash2, Tv, Video, type LucideIcon } from 'lucide-react';
import { useStreamPlatformConfig } from './useStreamPlatformConfig';
import {
  CollapsibleSection,
  LoadingSpinner,
  RoleMultiSelect,
  SocialAlertAvatar,
  SocialAlertRecord,
  SocialAlertsAdd,
  SocialAlertsKicker,
  SocialAlertsNotice,
  SocialAlertsPanel,
  SocialAlertsTelemetry,
  type SocialAlertState,
} from '@/components/ui';
import { useDirtyState } from '@/hooks/useDirtyState';
import {
  getStreamerProfileImage,
  type Platform,
  streamingApi,
  type StreamerValidationResult,
} from '@/api/streaming';
import type { Streamer } from '@/types/features';
import { selectStreamer, MAX_SAVED_STREAMERS } from '@/utils/streamingSelection';

interface StreamPlatformFeatureProps {
  platform: Platform;
}

interface PlatformMeta {
  title: string;
  icon: LucideIcon;
  item: string;
  items: string;
  identifierLabel: string;
  placeholder: string;
  subtitle: string;
  deliveryFilter: string;
  validationHint: string;
}

const PLATFORM_META: Record<Platform, PlatformMeta> = {
  twitch: {
    title: 'Twitch',
    icon: Tv,
    item: 'streamer',
    items: 'streamers',
    identifierLabel: 'Twitch username',
    placeholder: 'creator',
    subtitle: 'Twitch streamer',
    deliveryFilter: 'Live + VOD',
    validationHint: 'Usernames are verified with Twitch before they are added.',
  },
  youtube: {
    title: 'YouTube',
    icon: Video,
    item: 'channel',
    items: 'channels',
    identifierLabel: 'YouTube channel, handle, or URL',
    placeholder: '@creator or channel URL',
    subtitle: 'YouTube channel',
    deliveryFilter: 'Live + uploads',
    validationHint: 'Channels are resolved with YouTube before they are added.',
  },
  kick: {
    title: 'Kick',
    icon: RadioTower,
    item: 'streamer',
    items: 'streamers',
    identifierLabel: 'Kick username',
    placeholder: 'creator',
    subtitle: 'Kick streamer',
    deliveryFilter: 'Live + VOD',
    validationHint: 'Usernames are verified with Kick before they are added.',
  },
};

const TIER_LABELS = {
  free: 'Free',
  plus: 'Plus',
  pro: 'Pro',
  max: 'Max',
} as const;

const streamerProfileQueryKey = (platform: Platform, username: string) =>
  ['streaming-profile', platform, username.trim().toLowerCase()] as const;

// The roster comes after delivery. Individual steps follow the default message.
const FIRST_CREATOR_STEP = 4;
const STREAM_VARIABLES = ['{username}', '{link}', '{title}'];

function Mentions({ creator }: { creator: Streamer }) {
  const ids = creator.mention_role_ids ?? [];
  return (
    <>
      {creator.mention_everyone && '@everyone '}
      {creator.mention_here && '@here '}
      {ids.length ? <RoleNames ids={ids} /> : !creator.mention_everyone && !creator.mention_here && 'No pings'}
    </>
  );
}

export const StreamPlatformFeature: React.FC<StreamPlatformFeatureProps> = ({ platform }) => {
  const { guildId = '' } = useParams<{ guildId: string }>();
  const queryClient = useQueryClient();
  const query = useStreamPlatformConfig(guildId, platform);
  const { form, setForm, isDirty, resetForm, review } = useDirtyState(query.data);
  const { destination, channelIssue } = useDestination(guildId!, form?.enabled);
  const formRef = useRef(form);
  formRef.current = form;
  const [identifier, setIdentifier] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [validatingIndex, setValidatingIndex] = useState<number | null>(null);
  const [validationErrors, setValidationErrors] = useState<Record<number, string>>({});
  const validationRunRef = useRef(0);
  const meta = PLATFORM_META[platform];
  const PlatformIcon = meta.icon;
  const profileQueries = useQueries({
    queries: (form?.tracked_streamers ?? []).map((streamer) => ({
      queryKey: streamerProfileQueryKey(platform, streamer.username),
      queryFn: () => streamingApi.validateStreamer(platform, streamer.username),
      enabled: Boolean(streamer.username.trim() && streamer.isValid),
      staleTime: 30 * 60 * 1000,
      gcTime: 60 * 60 * 1000,
      retry: 1,
    })),
  });

  if (query.isLoading) return <LoadingSpinner />;

  if (query.isError || !query.data || !form) {
    return (
      <div className="feature-page social-alerts-page">
        <div className="social-alerts-state" role="alert">
          <CircleAlert aria-hidden="true" />
          <h1>{meta.title} Alerts could not load</h1>
          <p>
            {query.error instanceof Error
              ? query.error.message
              : 'The configuration service is unavailable right now.'}
          </p>
          <button type="button" className="btn primary" onClick={() => void query.refetch()}>
            Try again
          </button>
        </div>
      </div>
    );
  }

  const saved = query.data;
  const selected = saved.tracked_streamers.filter(creator => creator.enabled);
  const streamers = form.tracked_streamers ?? [];
  const maxStreamers = form.max_streamers ?? 1;
  const tier = form.premium_tier ?? 'free';
  const atCapacity = streamers.length >= MAX_SAVED_STREAMERS;
  const activeCount = streamers.filter((streamer) => streamer.enabled).length;

  const replaceStreamers = (tracked_streamers: Streamer[]) => {
    if (formRef.current) {
      formRef.current = { ...formRef.current, tracked_streamers };
    }
    setForm({ tracked_streamers });
  };

  const updateStreamer = (index: number, updates: Partial<Streamer>) => {
    const currentStreamers = formRef.current?.tracked_streamers ?? [];
    if (!currentStreamers[index]) return;
    const next =
      updates.enabled === true ? selectStreamer(currentStreamers, index, maxStreamers) : [...currentStreamers];
    next[index] = { ...next[index], ...updates };
    replaceStreamers(next);
  };

  const removeStreamer = (index: number) => {
    validationRunRef.current += 1;
    setValidatingIndex(null);
    const currentStreamers = formRef.current?.tracked_streamers ?? [];
    replaceStreamers(currentStreamers.filter((_, streamerIndex) => streamerIndex !== index));
    setValidationErrors({});
  };

  const addStreamer = async () => {
    if (isAdding) return;
    const candidate = platform === 'twitch' ? identifier.trim().replace(/^@/, '').toLowerCase() : identifier.trim();
    if (!candidate) {
      setAddError(`Enter a ${meta.item} first.`);
      return;
    }
    if (atCapacity) {
      setAddError(`Save up to ${MAX_SAVED_STREAMERS} ${meta.items}.`);
      return;
    }
    if (streamers.some((streamer) => streamer.username.toLowerCase() === candidate.toLowerCase())) {
      setAddError(`${candidate} is already in this list.`);
      return;
    }

    setIsAdding(true);
    setAddError(null);
    try {
      const result = await streamingApi.validateStreamer(platform, candidate);
      if (!result.success || !result.valid) {
        setAddError(result.message || `That ${meta.item} could not be found.`);
        return;
      }

      queryClient.setQueryData<StreamerValidationResult>(streamerProfileQueryKey(platform, candidate), result);

      const latestForm = formRef.current;
      if (!latestForm) return;
      const latestStreamers = latestForm.tracked_streamers ?? [];
      const duplicate = latestStreamers.some(
        (streamer) =>
          streamer.username.toLowerCase() === candidate.toLowerCase() ||
          (result.channel_id && streamer.channel_id === result.channel_id),
      );
      if (duplicate) {
        setAddError(`${candidate} is already in this list.`);
        return;
      }
      if (latestStreamers.length >= MAX_SAVED_STREAMERS) {
        setAddError(
          `All ${MAX_SAVED_STREAMERS} saved slots are full. Remove a ${meta.item} before adding another.`,
        );
        return;
      }

      replaceStreamers([
        ...latestStreamers,
        {
          platform,
          username: candidate,
          channel_id: platform === 'youtube' ? (result.channel_id ?? null) : null,
          isValid: true,
          enabled: latestStreamers.filter((streamer) => streamer.enabled).length < maxStreamers,
          mention_role_ids: [],
          mention_everyone: false,
          mention_here: false,
          custom_message: null,
          skip_vod_check: false,
        },
      ]);
      setIdentifier('');
    } catch (error) {
      setAddError(error instanceof Error ? error.message : `The ${meta.item} could not be checked.`);
    } finally {
      setIsAdding(false);
    }
  };

  const handleUsernameChange = (index: number, username: string) => {
    validationRunRef.current += 1;
    setValidatingIndex(null);
    updateStreamer(index, {
      username,
      isValid: false,
      channel_id: platform === 'youtube' ? null : streamers[index]?.channel_id,
    });
    setValidationErrors((current) => {
      const next = { ...current };
      delete next[index];
      return next;
    });
  };

  const validateStreamer = async (index: number) => {
    const streamer = streamers[index];
    if (streamer?.isValid) return;
    const input = streamer?.username?.trim();
    const username = platform === 'twitch' ? input?.replace(/^@/, '').toLowerCase() : input;
    if (!username) return;

    const usernameKey = username.toLowerCase();
    if (
      streamers.some(
        (other, otherIndex) => otherIndex !== index && other.username.trim().toLowerCase() === usernameKey,
      )
    ) {
      updateStreamer(index, { isValid: false });
      setValidationErrors((current) => ({
        ...current,
        [index]: `${username} is already in this list.`,
      }));
      return;
    }

    const validationRun = validationRunRef.current + 1;
    validationRunRef.current = validationRun;
    setValidatingIndex(index);
    setValidationErrors((current) => {
      const next = { ...current };
      delete next[index];
      return next;
    });

    try {
      const result = await streamingApi.validateStreamer(platform, username);
      if (validationRunRef.current !== validationRun) return;

      const currentStreamer = formRef.current?.tracked_streamers?.[index];
      if (!currentStreamer || currentStreamer.username.trim() !== input) return;

      if (result.success && result.valid) {
        queryClient.setQueryData<StreamerValidationResult>(streamerProfileQueryKey(platform, username), result);
        const latestStreamers = formRef.current?.tracked_streamers ?? [];
        const isDuplicate = latestStreamers.some(
          (other, otherIndex) =>
            otherIndex !== index &&
            (other.username.trim().toLowerCase() === usernameKey ||
              Boolean(result.channel_id && other.channel_id === result.channel_id)),
        );
        if (isDuplicate) {
          updateStreamer(index, { isValid: false });
          setValidationErrors((current) => ({
            ...current,
            [index]: `${username} is already in this list.`,
          }));
          return;
        }
        updateStreamer(index, {
          username,
          isValid: true,
          channel_id:
            platform === 'youtube' ? (result.channel_id ?? streamer.channel_id ?? null) : streamer.channel_id,
        });
      } else {
        updateStreamer(index, { isValid: false });
        setValidationErrors((current) => ({
          ...current,
          [index]: result.message || `${meta.item} was not found.`,
        }));
      }
    } catch (error) {
      if (validationRunRef.current !== validationRun) return;
      updateStreamer(index, { isValid: false });
      setValidationErrors((current) => ({
        ...current,
        [index]: error instanceof Error ? error.message : `Failed to validate ${meta.item}.`,
      }));
    } finally {
      if (validationRunRef.current === validationRun) {
        setValidatingIndex((current) => (current === index ? null : current));
      }
    }
  };

  const stateFor = (streamer: Streamer): SocialAlertState => {
    if (!streamer.enabled) return 'paused';
    if (!streamer.isValid) return 'unverified';
    if (!saved.rosterOnly && form.enabled && form.announcement_channel_id) return 'active';
    return 'ready';
  };

  const invalidStreamer = streamers.find((streamer) => !streamer.username.trim() || !streamer.isValid);
  const validationMessage =
    isAdding || validatingIndex !== null
      ? `Wait for the ${meta.item} check to finish.`
      : invalidStreamer
        ? 'Verify every saved ' + meta.item + ' before saving.'
        : !form.enabled
          ? undefined
          : !activeCount
            ? 'Choose a creator or pause delivery.'
            : !form.announcement_channel_id
              ? 'Choose a Discord channel before enabling alerts.'
              : channelIssue(form.announcement_channel_id);

  const saveForm = () => {
    const { premium_tier, max_streamers, sectionVersion: _version, rosterOnly: _rosterOnly, ...payload } = form;
    return query.save(payload);
  };

  const discardForm = () => {
    validationRunRef.current += 1;
    setValidatingIndex(null);
    resetForm();
    setValidationErrors({});
    setAddError(null);
    setIdentifier('');
  };

  return (
    <div className="feature-page social-alerts-page stream-alerts-page">
      <header className="page-header text-start mt-0 mb-4">
        <SocialAlertsKicker icon={PlatformIcon}>Live signal</SocialAlertsKicker>
        <h1>{meta.title} Alerts</h1>
        <p>Choose who to announce, where to post and who gets notified.</p>
      </header>

      <Guide
        onDiscard={discardForm}
        wide
        summary={saved.tracked_streamers.length
          ? selected.length + ' of ' + saved.tracked_streamers.length + ' creators selected'
          : 'Add a creator and choose a Discord channel.'}
        overview={
          <>
            {saved.rosterOnly && (
              <SocialAlertsNotice icon={Tv} title="Test server" titleId="twitch-test-mode">
                You can verify and save creators. Live Twitch alerts are unavailable.
              </SocialAlertsNotice>
            )}
            <SavedSettings items={[
              ['Channel', <SavedChannel id={saved.announcement_channel_id} />],
              ['Default message', <TemplateText variables={STREAM_VARIABLES} value={saved.announcement_message || 'Standard announcement'} />],
              ['Past broadcasts', saved.vod_settings.enabled],
            ]} />
            {!!saved.tracked_streamers.length && (
              <ul className="saved-creators" aria-label="Saved creators">
                {saved.tracked_streamers.map((creator, index) => {
                  const profile = streamers.findIndex(s => s.username === creator.username);
                  const active = saved.enabled && creator.enabled && !!saved.announcement_channel_id && !saved.rosterOnly;
                  return (
                    <li key={creator.username}>
                      <div className="social-alerts-record__avatar" aria-hidden="true">
                        <SocialAlertAvatar src={getStreamerProfileImage(profileQueries[profile]?.data)} fallback={<PlatformIcon />} />
                      </div>
                      <div className="creator-identity">
                        <strong>{creator.username}</strong>
                        <small><Mentions creator={creator} /> · <TemplateText variables={STREAM_VARIABLES} value={creator.custom_message || 'Default message'} />
                          {creator.skip_vod_check && ' · Skip VODs'}</small>
                      </div>
                      <SavedState on={creator.enabled}>
                        {!creator.enabled ? 'Paused' : active ? 'Active' : 'Selected'}
                      </SavedState>
                      <EditStep index={FIRST_CREATOR_STEP + index} label={'Edit ' + creator.username} />
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        }
        review={{
          ...review,
          changes: review.changes.flatMap(creatorChanges),
          conflicts: review.conflicts.flatMap(creatorChanges),
        }}
        name={meta.title + ' alerts'}
        state={saved.rosterOnly ? 'Tracking only' : !saved.enabled ? 'Off'
          : selected.length && saved.announcement_channel_id ? 'On' : 'Needs setup'}
        action={query.data.tracked_streamers.length ? 'Manage alerts' : 'Set up alerts'}
        finish="Save alerts"
        busy={isAdding || query.isSaving || validatingIndex !== null}
        issue={validationMessage}
        unchanged={!isDirty}
        onApply={saveForm}
        preview={
          form.enabled
            ? streamers
                .filter((s) => s.enabled)
                .map((s) => (
                  <div key={s.username}>
                    {s.username} · <TemplateText variables={STREAM_VARIABLES} value={s.custom_message || form.announcement_message || 'Going live on ' + meta.title} />
                  </div>
                ))
            : 'Delivery paused'
        }
        steps={[
          toggle(
            'Deliver stream alerts?',
            'Pausing keeps your settings. Saving sends no alerts.',
            form.enabled,
            (enabled) => setForm({ enabled }),
            'Enable delivery',
            'Keep paused',
          ),
          step(
            'Who should we announce?',
            saved.rosterOnly ? 'Test server · You can save creators and edit each one. Live alerts are unavailable.'
              : maxStreamers === 1 ? 'Choose one creator for delivery. The others stay saved.'
              : 'Select up to ' + maxStreamers + ' creators. Edit each one to set mentions and a message.',
            streamers.map((s) => s.username + (s.enabled ? ' · selected' : ' · paused')).join(', ') || 'None',
            <>
              {' '}
              <SocialAlertsPanel
                titleId={`${platform}-accounts-title`}
                kicker="Alert roster"
                title={`Tracked ${meta.items}`}
                badge={streamers.length + ' / ' + MAX_SAVED_STREAMERS}
              >
                <SocialAlertsAdd
                  label={meta.identifierLabel}
                  labelFor={`${platform}-alert-identifier`}
                  isBusy={isAdding}
                  hint={
                    atCapacity
                      ? `All ${MAX_SAVED_STREAMERS} saved slots are full. Remove a ${meta.item} before adding another.`
                      : meta.validationHint
                  }
                  error={addError}
                >
                  <div className="social-alerts-add__control">
                    <div className="social-alerts-handle-input">
                      <PlatformIcon aria-hidden="true" />
                      <input
                        id={`${platform}-alert-identifier`}
                        className="form-control"
                        value={identifier} required={form.enabled && !streamers.length}
                        data-problem={!!identifier.trim() || (form.enabled && !streamers.length)}
                        onChange={(event) => {
                          setIdentifier(event.target.value);
                          setAddError(null);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            void addStreamer();
                          }
                        }}
                        placeholder={meta.placeholder}
                        autoComplete="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        aria-invalid={Boolean(addError)}
                        aria-describedby={`${platform}-alert-identifier-hint${addError ? ` ${platform}-alert-identifier-error` : ''}`}
                        disabled={isAdding || atCapacity}
                      />
                    </div>
                    <button
                      type="button"
                      className="btn primary"
                      onClick={() => void addStreamer()}
                      disabled={isAdding || atCapacity}
                    >
                      <Plus aria-hidden="true" /> {isAdding ? 'Checking…' : `Add ${meta.item}`}
                    </button>
                  </div>
                </SocialAlertsAdd>

                {streamers.length > 0 && (
                  <ol className="social-alerts-record-list">
                    {streamers.map((streamer, index) => (
                      <SocialAlertRecord
                        key={`${streamer.channel_id || streamer.username}-${index}`}
                        avatar={
                          <SocialAlertAvatar
                            src={streamer.isValid ? getStreamerProfileImage(profileQueries[index]?.data) : null}
                            fallback={<PlatformIcon />}
                          />
                        }
                        title={streamer.username}
                        subtitle={streamer.custom_message ? 'Custom message' : meta.subtitle}
                        state={stateFor(streamer)}
                        enabled={streamer.enabled}
                        toggleLabel={`Deliver ${meta.title} alerts for ${streamer.username}`}
                        onEnabledChange={(enabled) => updateStreamer(index, { enabled })}
                        actionsLabel={`Actions for ${streamer.username}`}
                        actions={
                          <>
                            <EditStep index={FIRST_CREATOR_STEP + index} label={'Edit ' + streamer.username} />
                            <button
                              type="button"
                              className="is-danger"
                              onClick={() => removeStreamer(index)}
                              aria-label={`Remove ${streamer.username}`}
                            >
                              <Trash2 aria-hidden="true" />
                            </button>
                          </>
                        }
                      />
                    ))}
                  </ol>
                )}
              </SocialAlertsPanel>
            </>,
            identifier.trim()
              ? 'Add the creator or clear the input.'
              : form.enabled && !activeCount
                ? 'Select a creator or pause delivery.'
                : undefined,
          ),
          destination(
            form.announcement_channel_id,
            (announcement_channel_id) => setForm({ announcement_channel_id }),
            'Where should alerts go?',
            'No channel',
            form.enabled,
          ),
          step(
            'What should the announcement say?',
            'Set a default message. You can customize it for each creator next.',
            <TemplateText variables={STREAM_VARIABLES} value={form.announcement_message || 'Default message'} />,
            <>
              {' '}
              <div>
                <label className="form-label mb-2 d-block" htmlFor={`${platform}-default-message`}>
                  Default message
                </label>
                <TemplateField variables={STREAM_VARIABLES}
                  id={`${platform}-default-message`}
                  className="form-control"
                  rows={3}
                  value={form.announcement_message || ''}
                  onChange={(event) => setForm({ announcement_message: event.target.value })}
                  placeholder="{username} is live!"
                />
                <p className="social-alerts-panel__hint mx-0 mb-0">
                  Use <code className="guide-token">{'{username}'}</code>, <code className="guide-token">{'{link}'}</code>, and <code className="guide-token">{'{title}'}</code> as placeholders.
                </p>
              </div>
            </>,
          ),
          ...streamers.map((selectedStreamer, selectedStreamerIndex) => {
            const selectedValidationError = validationErrors[selectedStreamerIndex];
            return step(
              'Creator ' + (selectedStreamerIndex + 1) + ' · Notifications',
              'Check the account, mentions and any custom message for this creator.',
              <>
                {selectedStreamer.username} · <Mentions creator={selectedStreamer} />
                {selectedStreamer.custom_message && <TemplateText variables={STREAM_VARIABLES} value={' · ' + selectedStreamer.custom_message} />}
              </>,
              <div className="stream-editor-body">
                <div className="mb-4">
                  <label className="form-label mb-2 d-block" htmlFor={`${platform}-edit-identifier`}>
                    {meta.identifierLabel}
                  </label>
                  <div className="input-group">
                    <input
                      id={`${platform}-edit-identifier`}
                      type="text"
                      className="form-control"
                      value={selectedStreamer.username} required data-problem={!selectedStreamer.isValid}
                      onChange={(event) => handleUsernameChange(selectedStreamerIndex, event.target.value)}
                      onBlur={() => void validateStreamer(selectedStreamerIndex)}
                      placeholder={meta.placeholder}
                      aria-invalid={Boolean(selectedValidationError)}
                    />
                    {validatingIndex === selectedStreamerIndex && (
                      <span className="input-group-text bg-info text-dark small">Checking…</span>
                    )}
                    {validatingIndex !== selectedStreamerIndex &&
                      selectedStreamer.isValid &&
                      selectedStreamer.username && (
                        <span className="input-group-text bg-success text-light small">
                          <Check size={14} aria-hidden="true" />
                        </span>
                      )}
                    {validatingIndex !== selectedStreamerIndex &&
                      !selectedStreamer.isValid &&
                      selectedStreamer.username && (
                        <span className="input-group-text bg-warning text-dark small">Unverified</span>
                      )}
                  </div>
                  {selectedValidationError && (
                    <div className="text-danger small mt-2" role="alert">
                      {selectedValidationError}
                    </div>
                  )}
                </div>

                <CollapsibleSection title="Pings & Notifications" defaultOpen={true}>
                  <div className="mb-3 d-flex gap-4 flex-wrap">
                    <label className="form-check" htmlFor={`pingEveryone-${platform}`}>
                      <input
                        type="checkbox"
                        className="form-check-input"
                        id={`pingEveryone-${platform}`}
                        checked={selectedStreamer.mention_everyone}
                        onChange={(event) =>
                          updateStreamer(selectedStreamerIndex, { mention_everyone: event.target.checked })
                        }
                      />
                      <span className="form-check-label">@everyone</span>
                    </label>
                    <label className="form-check" htmlFor={`pingHere-${platform}`}>
                      <input
                        type="checkbox"
                        className="form-check-input"
                        id={`pingHere-${platform}`}
                        checked={selectedStreamer.mention_here}
                        onChange={(event) =>
                          updateStreamer(selectedStreamerIndex, { mention_here: event.target.checked })
                        }
                      />
                      <span className="form-check-label">@here</span>
                    </label>
                  </div>

                  <RoleMultiSelect
                    excludeEveryone
                    guildId={guildId}
                    value={selectedStreamer.mention_role_ids}
                    onChange={(mention_role_ids) => updateStreamer(selectedStreamerIndex, { mention_role_ids })}
                    label="Role pings"
                    placeholder="Select roles to notify…"
                  />
                </CollapsibleSection>

                <CollapsibleSection title="Message and past broadcasts" defaultOpen={Boolean(selectedStreamer.custom_message || selectedStreamer.skip_vod_check)}>
                  <div className="mb-3">
                    <label className="form-label mb-2 d-block" htmlFor={`${platform}-custom-message`}>
                      Custom message (optional)
                    </label>
                    <TemplateField variables={STREAM_VARIABLES}
                      id={`${platform}-custom-message`}
                      className="form-control"
                      rows={3}
                      value={selectedStreamer.custom_message || ''}
                      onChange={(event) =>
                        updateStreamer(selectedStreamerIndex, { custom_message: event.target.value || null })
                      }
                      placeholder="Overrides the global default message…"
                    />
                  </div>
                  <label className="form-check mb-2" htmlFor={`skipVod-${platform}`}>
                    <input
                      type="checkbox"
                      className="form-check-input"
                      id={`skipVod-${platform}`}
                      checked={selectedStreamer.skip_vod_check}
                      onChange={(event) =>
                        updateStreamer(selectedStreamerIndex, { skip_vod_check: event.target.checked })
                      }
                    />
                    <span className="form-check-label">Skip VOD check / edits</span>
                  </label>
                </CollapsibleSection>
              </div>,
              !selectedStreamer.isValid ? 'Verify this creator before saving.' : undefined,
            );
          }),
          step(
            'Link to past broadcasts?',
            'Choose how announcements change when the video is available.',
            form.vod_settings.enabled ? 'On' : 'Off',
            <>
              {' '}
              <div className="social-alerts-panel__body">
                <label className="form-check form-switch mb-3" htmlFor={`vodEnabled-${platform}`}>
                  <input
                    className="form-check-input"
                    type="checkbox"
                    role="switch"
                    id={`vodEnabled-${platform}`}
                    checked={form.vod_settings.enabled}
                    onChange={(event) =>
                      setForm({
                        vod_settings: { ...form.vod_settings, enabled: event.target.checked },
                      })
                    }
                  />
                  <span className="form-check-label">Post VOD links when available</span>
                </label>

                <label className="form-check form-switch mb-3" htmlFor={`vodEdit-${platform}`}>
                  <input
                    className="form-check-input"
                    type="checkbox"
                    role="switch"
                    id={`vodEdit-${platform}`}
                    checked={form.vod_settings.edit_message_when_vod_available}
                    onChange={(event) =>
                      setForm({
                        vod_settings: {
                          ...form.vod_settings,
                          edit_message_when_vod_available: event.target.checked,
                        },
                      })
                    }
                    disabled={!form.vod_settings.enabled}
                  />
                  <span className="form-check-label">Edit announcements with VOD links</span>
                </label>

                {platform !== 'twitch' && (
                  <div>
                    <label className="form-label mb-2 d-block" htmlFor={`vodSuffix-${platform}`}>
                      VOD link text
                    </label>
                    <TemplateInput variables={['{vod_url}']}
                      id={`vodSuffix-${platform}`}
                      className="form-control"
                      value={form.vod_settings.vod_message_suffix || ''}
                      onChange={(event) =>
                        setForm({
                          vod_settings: { ...form.vod_settings, vod_message_suffix: event.target.value },
                        })
                      }
                      placeholder="[Watch VOD]({vod_url})"
                      disabled={!form.vod_settings.enabled}
                    />
                    <p className="social-alerts-panel__hint mx-0 mb-0">
                      Use <code className="guide-token">{'{vod_url}'}</code> as the VOD URL placeholder.
                    </p>
                  </div>
                )}
              </div>
            </>,
          ),
        ]}
      />
      <SocialAlertsTelemetry
        ariaLabel={`${meta.title} Alerts plan status`}
        items={[
          { label: 'Current plan', value: TIER_LABELS[tier] },
          { label: 'Selected for delivery', value: `${selected.length} / ${maxStreamers}` },
          { label: 'Saved capacity', value: `${saved.tracked_streamers.length} / ${MAX_SAVED_STREAMERS}` },
        ]}
      />

      {tier === 'free' && saved.tracked_streamers.length > maxStreamers && (
        <p className="mb-4">
          <UpgradeRestoreLink guildId={guildId} task={platform} count={saved.tracked_streamers.length} />
          {' — '}Plus lets you activate all five saved {meta.items} together.
        </p>
      )}
    </div>
  );
};
