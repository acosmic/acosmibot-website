import { SavedChannel, SavedSettings } from '@/features/setup/SavedSettings';
import { Guide, choice, step, toggle, RoleNames } from '@/features/setup/Guide';
import React, { useMemo, useState } from 'react';
import { AlertTriangle, Check, Gavel, LockKeyhole, RotateCcw, Vote } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { ChannelMultiSelect, ChannelSelect, LoadingSpinner, NumberInput, RoleMultiSelect } from '@/components/ui';
import { useUnsavedChanges } from '@/store/unsavedChanges';
import { useDirtyState } from '@/hooks/useDirtyState';
import { JailConfig } from '@/types/features';
import { showToast } from '@/utils/toast';
import { validateJailConfig } from './jailValidation';
import { useJailConfig } from './useJailConfig';
import { EmojiPicker } from '@/features/slots/EmojiPicker';
import './JailPage.css';

const formatDuration = (seconds: number): string => {
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  if (seconds % 3600 === 0) return `${seconds / 3600} hr`;
  return `${Math.floor(seconds / 3600)} hr ${Math.round((seconds % 3600) / 60)} min`;
};

const formatSentence = (minutes: number): string => {
  if (minutes < 60) return `${minutes} min`;
  if (minutes % 60 === 0) return `${minutes / 60} hr`;
  return `${Math.floor(minutes / 60)} hr ${minutes % 60} min`;
};

const lifecycleStages = [
  { id: 'setup', label: 'Setup', icon: LockKeyhole, summary: 'Channel + trigger' },
  { id: 'vote', label: 'Vote', icon: Vote, summary: 'Ballot safeguards' },
  { id: 'confine', label: 'Confinement', icon: Gavel, summary: 'Scoped access' },
  { id: 'release', label: 'Release', icon: RotateCcw, summary: 'Automatic restore' },
] as const;

const getCustomEmojiId = (value: string): string | null => {
  const match = value.match(/^<a?:[^:]+:(\d+)>$/);
  return match?.[1] ?? null;
};

export const JailPage: React.FC = () => {
  const { guildId } = useParams<{ guildId: string }>();
  const { data, emojis, isLoading, loadError, save, isSaving, setup, isSettingUp } = useJailConfig(guildId!);
  const { form, setForm, isDirty, resetForm, review } = useDirtyState<JailConfig>(data);
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [setupChannelName, setSetupChannelName] = useState('jail');
  const [setupRoleName, setSetupRoleName] = useState('Inmate');
  const [enableOverride, setEnableAfterSetup] = useState<boolean>();
  const enableAfterSetup = enableOverride ?? data?.enabled ?? false;

  const resourceEdits = enableAfterSetup !== (data?.enabled ?? false) || setupChannelName !== 'jail' || setupRoleName !== 'Inmate';
  useUnsavedChanges(resourceEdits);
  const [mode, setMode] = useState<'resources' | 'votes'>();

  const customEmojiId = form ? getCustomEmojiId(form.trigger_emoji) : null;
  const selectedCustomEmoji = useMemo(
    () => (customEmojiId ? emojis.find((emoji) => emoji.id === customEmojiId) : undefined),
    [customEmojiId, emojis],
  );
  const validationMessage = form ? validateJailConfig(form) : null;

  if (isLoading) return <LoadingSpinner />;
  if (loadError) {
    return (
      <div className="feature-page jail-page">
        <div className="jail-error" role="alert">
          <AlertTriangle aria-hidden="true" />
          <span>Could not load Jail settings: {loadError.message}</span>
        </div>
      </div>
    );
  }
  if (!form || !data)
    return (
      <div className="feature-page jail-page">
        <div className="jail-error" role="alert">
          No Jail configuration was returned for this server.
        </div>
      </div>
    );

  const updateNumber = (
    field: keyof Pick<
      JailConfig,
      'required_votes' | 'vote_window_seconds' | 'sentence_minutes' | 'target_cooldown_minutes'
    >,
    value: number,
  ) => {
    setForm({ [field]: value } as Partial<JailConfig>);
  };

  const connected = !!(data?.channel_id && data.inmate_role_id);
  const resources = (mode ?? (connected ? 'votes' : 'resources')) === 'resources';
  function resetSetup() {
    setMode(undefined);
    setEmojiPickerOpen(false);
    setSetupChannelName('jail');
    setSetupRoleName('Inmate');
    setEnableAfterSetup(undefined);
  }
  const handleSetup = async () => {
    const response = await setup({
      channel_name: setupChannelName,
      inmate_role_name: setupRoleName,
      staff_role_ids: form!.staff_role_ids,
      enable: enableAfterSetup,
    });
    const jail = response.data.settings.jail;
    setForm({
      channel_id: jail.channel_id,
      inmate_role_id: jail.inmate_role_id,
      staff_role_ids: jail.staff_role_ids ?? [],
      enabled: jail.enabled,
    });
    resetSetup();
    showToast(response.message ?? 'Jail channel and Inmate role are ready.', 'success');
  };
  return (
    <div className="feature-page jail-page">
      <header className="jail-page__header">
        <div>
          <p className="jail-kicker">Safety &amp; moderation</p>
          <h1>Jail configuration</h1>
          <p>
            Let members vote to temporarily restrict a message author. Review who is protected before enabling
            votes.
          </p>
        </div>
        <div className={`jail-state-readout${data?.enabled ? ' is-active' : ''}`} role="status">
          <span className="jail-state-readout__dot" aria-hidden="true" />
          <span>
            <strong>{data?.enabled ? 'Ready to operate' : 'Feature disabled'}</strong>
            <small>{data?.enabled ? 'Watching eligible channels' : 'Save an enabled setup to begin'}</small>
          </span>
        </div>
      </header>

      <Guide
        onDiscard={() => {
          resetSetup();
          resetForm();
        }}
        dirty={isDirty || resourceEdits}
        name="Jail"
        overview={<SavedSettings items={[
          ['Jail channel', <SavedChannel id={data.channel_id} />],
          ['Inmate role', <RoleNames ids={data.inmate_role_id ? [data.inmate_role_id] : []} />],
          ['Staff', data.staff_role_ids.length ? <RoleNames ids={data.staff_role_ids} /> : 'Automatic'],
          ['Vote emoji', data.trigger_emoji.replace(/^<a?:(.+):\d+>$/, ':$1:') || 'Not set'],
          ['Sentence', data.sentence_minutes + ' min'],
          ['Cooldown', data.target_cooldown_minutes + ' min'],
          ['Voting channels', data.allowed_channel_ids.length ? data.allowed_channel_ids.map(id =>
            <div key={id}><SavedChannel id={id} /></div>) : 'All eligible channels'],
          ['Protected roles', <RoleNames ids={data.protected_role_ids} />],
          ['Separate log', <SavedChannel id={data.mod_log_channel_id} />],
        ]} />}
        action={connected ? 'Review voting' : 'Set up Jail'}
        review={resources ? { ...review, saved: undefined } : review}
        summary={
          connected
            ? data?.required_votes + ' votes · ' + formatDuration(data!.vote_window_seconds) + ' ballot'
            : 'Prepare a private channel and role before enabling voting.'
        }
        busy={isSaving || isSettingUp}
        issue={resources ? undefined : validationMessage}
        unchanged={resources ? undefined : !isDirty}
        finish={
          resources
            ? enableAfterSetup
              ? 'Set up and enable voting'
              : connected
                ? 'Repair with voting paused'
                : 'Create with voting paused'
            : 'Save Jail'
        }
        onApply={resources ? handleSetup : () => save(form)}
        preview={
          resources ? undefined : (
            <div className="jail-discord-preview" aria-label="Synthetic Discord ballot preview">
              <div className="jail-discord-preview__topline">
                <span className="jail-bot-avatar">A</span>
                <span>
                  <strong>Acosmibot</strong>
                  <small>BOT · just now</small>
                </span>
                <span className="jail-synthetic-badge">SYNTHETIC PREVIEW</span>
              </div>
              <h3>Jail vote for a member</h3>
              <p>
                <strong>
                  {Math.min(3, form.required_votes)} / {form.required_votes} votes
                </strong>{' '}
                · {Math.max(form.required_votes - Math.min(3, form.required_votes), 0)} remaining
              </p>
              <div className="jail-discord-preview__meter">
                <span
                  style={{
                    width: `${Math.min(100, (Math.min(3, form.required_votes) / form.required_votes) * 100)}%`,
                  }}
                />
              </div>
              <small>
                Closes in {formatDuration(form.vote_window_seconds)} · Removing the reaction withdraws a vote while
                active.
              </small>
              <a href="#" onClick={(event) => event.preventDefault()}>
                Jump to source message ↗
              </a>
            </div>
          )
        }
        note={
          resources
            ? 'This changes the channel, role and permissions in Discord immediately. Administrator access always bypasses channel overwrites.'
            : undefined
        }
        steps={[
          step(
            'What would you like to manage?',
            isDirty || resourceEdits
              ? 'Save or discard the current changes before switching tasks.'
              : 'Set voting rules or create a jail channel and role.',
            resources ? 'Channel and role' : 'Voting safeguards',
            <fieldset disabled={isDirty || resourceEdits}>
              {choice(resources ? 'resources' : 'votes', (v) => setMode(v), [
                ['resources', connected ? 'Repair permissions' : 'Create channel and role'],
                ['votes', 'Voting settings'],
              ])}
            </fieldset>,
          ),
          ...(resources
            ? [
                step(
                  'Where will confinement happen?',
                  'Creates a private channel and status role. Discord administrators retain access.',
                  '#' + setupChannelName + ' · @' + setupRoleName,
                  <>
                    <label>
                      <span className="required-label">Channel name</span>
                      <input required data-problem={!setupChannelName.trim()}
                        maxLength={100}
                        value={setupChannelName}
                        onChange={(e) => setSetupChannelName(e.target.value)}
                      />
                    </label>
                    <label>
                      <span className="required-label">Role name</span>
                      <input required data-problem={!setupRoleName.trim()}
                        maxLength={100}
                        value={setupRoleName}
                        onChange={(e) => setSetupRoleName(e.target.value)}
                      />
                    </label>
                  </>,
                  !setupChannelName.trim() || !setupRoleName.trim() ? 'Enter both names.' : undefined,
                ),
                step(
                  'Which staff roles need access?',
                  'Leave empty to detect Administrator and Manage Server roles.',
                  form.staff_role_ids.length ? <RoleNames ids={form.staff_role_ids} /> : 'Automatic',
                  <RoleMultiSelect
                    guildId={guildId!}
                    excludeEveryone
                    value={form.staff_role_ids}
                    onChange={(staff_role_ids) => setForm({ staff_role_ids })}
                  />,
                ),

                toggle(
                  'Enable Jail after setup?',
                  'Repair keeps the current voting setting unless you change it. Check protections before enabling voting.',
                  enableAfterSetup,
                  setEnableAfterSetup,
                  'Start voting',
                  'Keep voting paused',
                ),
              ]
            : [
                toggle(
                  'Allow voting?',
                  'Check the channel and role permissions before you turn this on.',
                  form.enabled,
                  (enabled) => setForm({ enabled }),
                ),
                step(
                  'Which channel is private?',
                  'Only jailed members and staff should have access.',
                  form.channel_id ? 'Channel selected' : 'No channel',
                  <>
                    {' '}
                    <ChannelSelect
                      guildId={guildId!}
                      value={form.channel_id}
                      onChange={(channel_id) => setForm({ channel_id })}
                      channelTypes={[0]}
                      required={form.enabled} label="Jail channel"
                      placeholder="Choose an ordinary text channel"
                    />
                  </>,
                  form.enabled && !form.channel_id ? 'Choose a text channel for Jail.' : undefined,
                ),
                step(
                  'Which reaction opens a ballot?',
                  'Choose a standard emoji or one from your server.',
                  form.trigger_emoji,
                  <>
                    {' '}
                    <div className="jail-form-group">
                      <button
                        type="button"
                        className="jail-emoji-trigger" data-problem={form.enabled && !form.trigger_emoji}
                        aria-haspopup="dialog"
                        aria-label={`Choose Jail trigger reaction, currently ${form.trigger_emoji || 'not selected'}`}
                        onClick={() => setEmojiPickerOpen(true)}
                      >
                        {selectedCustomEmoji ? (
                          <img src={selectedCustomEmoji.url} alt="" />
                        ) : (
                          <span className="jail-emoji-character">{form.trigger_emoji || '—'}</span>
                        )}
                        <span>{form.trigger_emoji ? 'Change emoji' : 'Choose emoji'}{form.enabled && <span className="required-star"> *</span>}</span>
                      </button>
                    </div>
                    <EmojiPicker
                      open={emojiPickerOpen}
                      onClose={() => setEmojiPickerOpen(false)}
                      onSelect={(trigger_emoji) => {
                        setForm({ trigger_emoji });
                        setEmojiPickerOpen(false);
                      }}
                      serverEmojis={emojis}
                      usedEmojis={[]}
                    />
                  </>,
                ),
                step(
                  'How many votes?',
                  'Set the threshold and time limit for each ballot.',
                  form.required_votes + ' votes in ' + formatDuration(form.vote_window_seconds),
                  <>
                    {' '}
                    <div className="jail-field-grid">
                      <label className="jail-number-field">
                        <span>Required votes</span>
                        <NumberInput
                          value={form.required_votes}
                          min={2}
                          max={25}
                          step={1}
                          aria-label="Required votes"
                          onValueChange={(value) => updateNumber('required_votes', value)}
                        />
                        <small>2–25 unique voters</small>
                      </label>
                      <label className="jail-number-field">
                        <span>Ballot window</span>
                        <NumberInput
                          value={form.vote_window_seconds}
                          min={60}
                          max={86400}
                          step={60}
                          aria-label="Ballot window in seconds"
                          onValueChange={(value) => updateNumber('vote_window_seconds', value)}
                        />
                        <small>60 sec–24 hr</small>
                      </label>
                    </div>
                  </>,
                ),
                step(
                  'Where can members vote?',
                  'Choose the channels to monitor.',
                  form.allowed_channel_ids.length
                    ? form.allowed_channel_ids.length + ' channels'
                    : 'All eligible channels',
                  <>
                    {' '}
                    <ChannelMultiSelect
                      guildId={guildId!}
                      value={form.allowed_channel_ids}
                      onChange={(allowed_channel_ids) => setForm({ allowed_channel_ids })}
                      excludeIds={form.channel_id ? [form.channel_id] : []}
                      label="Eligible vote channels"
                      placeholder="All text channels except Jail"
                    />
                    <p className="jail-help">
                      <Check aria-hidden="true" /> Empty means every eligible text or announcement channel except
                      the Jail channel.
                    </p>
                  </>,
                ),
                step(
                  'Who should be protected?',
                  'Check that moderators and staff cannot be targeted.',
                  <RoleNames ids={form.protected_role_ids} />,
                  <RoleMultiSelect
                    excludeEveryone
                    guildId={guildId!}
                    value={form.protected_role_ids}
                    onChange={(protected_role_ids) => setForm({ protected_role_ids })}
                  />,
                ),
                step(
                  'When should access return?',
                  'Choose a sentence length and a cooldown for unsuccessful votes.',
                  formatSentence(form.sentence_minutes) + ' · ' + form.target_cooldown_minutes + ' min cooldown',
                  <>
                    {' '}
                    <div className="jail-field-grid">
                      <label className="jail-number-field">
                        <span>Sentence duration</span>
                        <NumberInput
                          value={form.sentence_minutes}
                          min={1}
                          max={10080}
                          step={1}
                          aria-label="Sentence duration in minutes"
                          onValueChange={(value) => updateNumber('sentence_minutes', value)}
                        />
                        <small>1 min–7 days · current {formatSentence(form.sentence_minutes)}</small>
                      </label>
                      <label className="jail-number-field">
                        <span>Failed-ballot cooldown</span>
                        <NumberInput
                          value={form.target_cooldown_minutes}
                          min={0}
                          max={10080}
                          step={1}
                          aria-label="Failed-ballot cooldown in minutes"
                          onValueChange={(value) => updateNumber('target_cooldown_minutes', value)}
                        />
                        <small>0 min–7 days before another ballot</small>
                      </label>
                    </div>
                    <p className="jail-help">
                      <RotateCcw aria-hidden="true" /> Automatic release restores only the Jail-touched
                      permissions. Moderators can release early with <code>/jail release</code>.
                    </p>
                  </>,
                ),
                step(
                  'Log Jail actions?',
                  'Choose a staff-only destination for a separate log.',
                  form.mod_log_channel_id ? 'Separate log' : 'No separate log',
                  <>
                    {' '}
                    <ChannelSelect
                      guildId={guildId!}
                      value={form.mod_log_channel_id}
                      onChange={(mod_log_channel_id) => setForm({ mod_log_channel_id })}
                      label="Optional Jail mod-log channel"
                      placeholder="Do not send a separate Jail mod-log"
                    />
                  </>,
                ),
              ]),
        ]}
      />

      <ol className="jail-lifecycle" aria-label="Jail lifecycle">
        {lifecycleStages.map(({ id, label, icon: Icon, summary }, index) => (
          <li key={id} className={form.enabled || index === 0 ? 'is-reachable' : ''}>
            <span className="jail-lifecycle__index">0{index + 1}</span>
            <Icon aria-hidden="true" />
            <span>
              <strong>{label}</strong>
              <small>{summary}</small>
            </span>
            {index < lifecycleStages.length - 1 && (
              <span className="jail-lifecycle__connector" aria-hidden="true" />
            )}
          </li>
        ))}
      </ol>
      <div className="jail-guidance" role="note">
        <p>
          <strong>Permission readiness</strong>
          <span>Configuration-based guidance, not a live permission check.</span>
        </p>
        <ul>
          <li>
            <Check aria-hidden="true" /> Acosmibot needs <strong>Manage Roles</strong> to install member-specific
            channel overwrites.
          </li>
          <li>
            <Check aria-hidden="true" /> Connected voice members also require <strong>Move Members</strong>.
          </li>
          <li>
            <AlertTriangle aria-hidden="true" /> Server owners and members with <strong>Administrator</strong> are
            always immune.
          </li>
        </ul>
      </div>
    </div>
  );
};
