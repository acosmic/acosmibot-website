/**
 * Channel settings (§11.4, §12.10): the `general` settings section, the custom
 * bot account (connect through Twitch / disconnect), pause and resume, removing
 * Acosmibot and its data from the channel (type the login to confirm), and
 * "Delete my viewer data everywhere" for the signed-in person.
 *
 * Editors can change the general settings; the bot account, pause/resume and
 * channel removal are the broadcaster's. The API re-checks the role on every
 * request and runs deletions through the bot's deletion worker.
 */
import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Bot, Pause, Play, RefreshCw } from 'lucide-react';
import { ConfirmDialog, TimezoneSelect } from '@/components/ui';
import { showToast } from '@/utils/toast';
import type { SectionProps } from '../types';
import { startAddChannel, startCustomBotLogin } from '../shared/auth';
import { useTwitchAuthStore } from '../shared/authStore';
import {
  ConfirmTypeDialog,
  Field,
  Panel,
  ReadOnlyNotice,
  RoleGate,
  Rows,
  SectionPage,
  SettingsSaveBar,
  Switch,
  TWITCH_CHANNELS_KEY,
  REAUTH_GRACE_DAYS,
  UserLookupInput,
  hasRole,
  reauthDetail,
  summaryKey,
  tk,
  twitchRetry,
  useChannel,
  useChannelMutation,
  useSectionSettings,
  type SectionSettings,
} from '../shared/ui';
import { channelAdminApi } from './api';
import {
  DELETION_COPY,
  PREFIX_CHOICES,
  REPLY_STYLES,
  customBotLoginProblem,
  deletionView,
  generalSettingsProblem,
  normalizeLogin,
  parseLoginList,
  type GeneralSettings,
} from './model';

const GeneralForm: React.FC<{ settings: SectionSettings<GeneralSettings>; role: SectionProps['role'] }> = ({ settings, role }) => {
  const form = settings.form;
  const [ignoredText, setIgnoredText] = useState('');
  const savedIgnored = (settings.value?.ignored_logins ?? []).join(', ');

  // Show the saved list whenever the form is clean (load, save, discard, reload).
  useEffect(() => {
    if (!settings.isDirty) setIgnoredText(savedIgnored);
  }, [savedIgnored, settings.isDirty]);

  if (!form) return null;
  const disabled = !settings.canWrite;
  const set = (patch: Partial<GeneralSettings>) => { if (settings.canWrite) settings.setForm(patch); };
  const issue = (field: string) => settings.issuesFor(`general.${field}`)[0];

  return (
    <>
      {disabled && <ReadOnlyNotice required={settings.writeRole} role={role} />}
      <Panel title="How Acosmibot behaves">
        <Rows>
          <Field label="Built-in command prefix" help="The character before built-in commands such as !uptime. Custom commands keep their own names."
            error={issue('command_prefix')}>
            {(control) => (
              <select {...control} className="form-select tw-tiny" value={form.command_prefix} disabled={disabled}
                onChange={(event) => set({ command_prefix: event.target.value })}>
                {PREFIX_CHOICES.map((prefix) => <option key={prefix} value={prefix}>{prefix}</option>)}
              </select>
            )}
          </Field>
          <Field label="Time zone" help="Used by $(time), quote dates and other times shown in chat." error={issue('timezone')}>
            {(control) => <TimezoneSelect id={control.id} value={form.timezone} disabled={disabled} onChange={(timezone) => set({ timezone })} />}
          </Field>
          <Field label="How replies address viewers" help={REPLY_STYLES.find((style) => style.id === form.reply_style)?.example}>
            {(control) => (
              <select {...control} className="form-select" value={form.reply_style} disabled={disabled}
                onChange={(event) => set({ reply_style: event.target.value as GeneralSettings['reply_style'] })}>
                {REPLY_STYLES.map((style) => <option key={style.id} value={style.id}>{style.label}</option>)}
              </select>
            )}
          </Field>
          <Field label="Longest response" help="Responses longer than one chat message are split into at most this many messages.">
            {(control) => (
              <select {...control} className="form-select" value={form.max_messages_per_response} disabled={disabled}
                onChange={(event) => set({ max_messages_per_response: Number(event.target.value) })}>
                {[1, 2, 3].map((count) => <option key={count} value={count}>{count} message{count === 1 ? '' : 's'}</option>)}
              </select>
            )}
          </Field>
          <Field label="Shared chat" help="When your chat is shared with another channel during a stream together.">
            {(control) => (
              <select {...control} className="form-select" value={form.shared_chat_mode} disabled={disabled}
                onChange={(event) => set({ shared_chat_mode: event.target.value as GeneralSettings['shared_chat_mode'] })}>
                <option value="ignore">Ignore the other channel’s viewers</option>
                <option value="commands">Let them use commands (no points or costs)</option>
              </select>
            )}
          </Field>
          <Switch label="Silent mode" description="Acosmibot sends nothing in chat except moderation warnings. Moderation and points keep working."
            checked={form.silent} onChange={(silent) => set({ silent })} disabled={disabled} />
          <Switch label="Ignore known bots" description="Messages from Nightbot, StreamElements and other common bots never trigger commands."
            checked={form.ignore_known_bots} onChange={(ignore_known_bots) => set({ ignore_known_bots })} disabled={disabled} />
          <Field label="Ignored users" optional wide help="Twitch usernames, separated by commas or spaces. Acosmibot ignores their messages (up to 100)."
            error={issue('ignored_logins')}>
            {(control) => (
              <textarea {...control} className="form-control" rows={2} spellCheck={false} value={ignoredText} disabled={disabled}
                onChange={(event) => {
                  setIgnoredText(event.target.value);
                  set({ ignored_logins: parseLoginList(event.target.value).logins });
                }} />
            )}
          </Field>
        </Rows>
      </Panel>
      <SettingsSaveBar settings={settings} validationMessage={generalSettingsProblem(form, ignoredText) ?? undefined} />
    </>
  );
};

export const ChannelSettingsPage: React.FC<SectionProps> = ({ channelId, channel, role }) => {
  const settings = useSectionSettings<GeneralSettings>(channelId, 'general');
  const { refetch } = useChannel();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const isBroadcaster = hasRole(role, 'broadcaster');

  const [botLogin, setBotLogin] = useState('');
  const [botProblem, setBotProblem] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'pause' | 'disconnect_bot' | 'delete_channel' | 'delete_me' | null>(null);
  const [removalStarted, setRemovalStarted] = useState(false);

  useEffect(() => {
    if (params.get('custom_bot') !== 'connected') return;
    showToast('Your custom bot account is connected.', 'success');
    const next = new URLSearchParams(params);
    next.delete('custom_bot');
    setParams(next, { replace: true });
    void refetch();
  }, [params, setParams, refetch]);

  const deletion = useQuery({
    queryKey: tk(channelId, 'settings-page', 'deletion'),
    queryFn: () => channelAdminApi.deletion(channelId),
    enabled: isBroadcaster,
    retry: twitchRetry,
    refetchInterval: (query) => (removalStarted && deletionView(query.state.data ?? null) !== 'completed' ? 10_000 : false),
  });
  const removal = deletionView(deletion.data ?? null);
  const showRemoval = removalStarted || (removal !== 'none' && removal !== 'completed');

  const afterChange = { invalidate: [summaryKey(channelId)], onSuccess: () => { void refetch(); } };
  const pause = useChannelMutation({
    mutationFn: () => channelAdminApi.pause(channelId), successMessage: 'Acosmibot is paused in this channel.',
    errorMessage: 'Could not pause.', ...afterChange,
    onSuccess: () => { setConfirm(null); void refetch(); }, onError: () => setConfirm(null),
  });
  const resume = useChannelMutation({
    mutationFn: () => channelAdminApi.resume(channelId), successMessage: 'Acosmibot is running in this channel again.',
    errorMessage: 'Could not resume.', ...afterChange,
  });
  const disconnectBot = useChannelMutation({
    mutationFn: () => channelAdminApi.removeCustomBot(channelId), successMessage: 'Custom bot disconnected. Acosmibot chats as itself again.',
    errorMessage: 'Could not disconnect the custom bot.', ...afterChange,
    onSuccess: () => { setConfirm(null); void refetch(); }, onError: () => setConfirm(null),
  });
  const deleteChannel = useChannelMutation({
    mutationFn: () => channelAdminApi.deleteChannel(channelId, channel.login),
    errorMessage: 'Could not start the removal.',
    onSuccess: () => {
      setConfirm(null);
      setRemovalStarted(true);
      void queryClient.invalidateQueries({ queryKey: TWITCH_CHANNELS_KEY });
      void deletion.refetch();
    },
    onError: () => setConfirm(null),
  });
  const deleteMe = useChannelMutation({
    mutationFn: () => channelAdminApi.deleteMyData(),
    errorMessage: 'Could not request the deletion.',
    onSuccess: () => {
      setConfirm(null);
      showToast('Your viewer data will be deleted from every channel within 15 minutes. You have been signed out.', 'success');
      useTwitchAuthStore.getState().setAnonymous();
      navigate('/twitch', { replace: true });
    },
    onError: () => setConfirm(null),
  });

  const bot = channel.bot;
  const sharedBotLogin = bot && !bot.is_custom ? bot.login : null;
  const connectBot = () => {
    const problem = customBotLoginProblem(botLogin, channel.login, sharedBotLogin);
    setBotProblem(problem);
    if (!problem) startCustomBotLogin(channelId, normalizeLogin(botLogin));
  };

  if (showRemoval) {
    return (
      <SectionPage title="Channel settings" description="Removing Acosmibot from this channel.">
        <div aria-live="polite">
          <Panel
            tone="danger" title="Removing Acosmibot" description={DELETION_COPY[removal === 'none' ? 'queued' : removal]}
            actions={<button type="button" className="btn primary" onClick={() => navigate('/twitch/dashboard')}>Back to your channels</button>}
          >
            <p className="tw-muted">You can add Acosmibot to your channel again later. It starts from the default settings.</p>
          </Panel>
        </div>
      </SectionPage>
    );
  }

  return (
    <SectionPage title="Channel settings" description={`How Acosmibot behaves in ${channel.display_name}’s chat.`} query={settings.query}>
      {channel.status === 'reauth_required' && (
        <div className="tw-banner tw-banner--error" role="alert">
          <AlertTriangle aria-hidden="true" />
          <p>{reauthDetail(channel)}</p>
          <RoleGate min="broadcaster" role={role} fallback={<span className="tw-muted">Only the broadcaster can reconnect Acosmibot.</span>}>
            <button type="button" className="btn primary" onClick={() => startAddChannel(true)}>
              <RefreshCw size={16} aria-hidden="true" /> Reconnect Acosmibot
            </button>
          </RoleGate>
        </div>
      )}
      <GeneralForm settings={settings} role={role} />

      <Panel
        title="Bot account" state={bot?.is_custom ? { tone: 'active', label: 'Your own bot' } : null}
        description={bot?.is_custom
          ? `Acosmibot chats in your channel as your own account ${bot.login ?? ''}.`
          : bot?.login
            ? `Acosmibot chats as ${bot.login}. You can have it use your own bot account instead.`
            : 'No bot account is connected yet. You can connect your own bot account.'}
        actions={bot?.is_custom && isBroadcaster && (
          <button type="button" className="btn" onClick={() => setConfirm('disconnect_bot')} disabled={disconnectBot.isPending}>
            Disconnect
          </button>
        )}
      >
        {!isBroadcaster && <p className="tw-muted">Only the broadcaster can change the bot account.</p>}
        {isBroadcaster && !bot?.is_custom && (
          <>
            <form className="tw-toolbar" onSubmit={(event) => { event.preventDefault(); connectBot(); }} noValidate>
              <UserLookupInput value={botLogin} onChange={(value) => { setBotLogin(value); setBotProblem(null); }} label="Your bot's username" />
              <button type="submit" className="btn" disabled={!botLogin.trim()}>
                <Bot size={16} aria-hidden="true" /> Connect with Twitch
              </button>
            </form>
            {botProblem
              ? <p className="tw-field__error" role="alert">{botProblem}</p>
              : <p className="tw-field__help">You sign in to Twitch as that account and approve its chat permissions. Make it a moderator of your channel afterwards.</p>}
          </>
        )}
      </Panel>

      <RoleGate min="broadcaster" role={role}>
        <Panel
          title={channel.status === 'paused' ? 'Acosmibot is paused' : 'Pause Acosmibot'}
          description={channel.status === 'paused'
            ? 'It does not respond or act in your chat. Settings stay saved.'
            : channel.status === 'active'
              ? 'Stops it responding and acting in your chat until you resume. Nothing is deleted.'
              : 'Pausing is available while the channel is active.'}
          actions={channel.status === 'paused' ? (
            <button type="button" className="btn primary" onClick={() => resume.mutate()} disabled={resume.isPending} aria-busy={resume.isPending}>
              <Play size={16} aria-hidden="true" /> {resume.isPending ? 'Resuming…' : 'Resume'}
            </button>
          ) : channel.status === 'active' ? (
            <button type="button" className="btn" onClick={() => setConfirm('pause')} disabled={pause.isPending}>
              <Pause size={16} aria-hidden="true" /> Pause
            </button>
          ) : undefined}
        />
      </RoleGate>

      <Panel
        title="Your viewer data"
        description="Deletes what Acosmibot stored about you as a viewer in every channel that uses it: points, watch time, chat log lines, queue and giveaway entries, and your dashboard sign-in. Channels you own are not removed."
        actions={(
          <button type="button" className="btn" onClick={() => setConfirm('delete_me')} disabled={deleteMe.isPending}>
            Delete my viewer data
          </button>
        )}
      />

      <RoleGate min="broadcaster" role={role}>
        <Panel
          tone="danger" title="Remove Acosmibot from this channel"
          description="Acosmibot leaves your chat now, gives back its Twitch permissions, and deletes this channel’s commands, settings, points, logs and every other record within 15 minutes. This cannot be undone."
          actions={(
            <button type="button" className="btn tw-danger" onClick={() => setConfirm('delete_channel')} disabled={deleteChannel.isPending}>
              Delete channel data
            </button>
          )}
        >
          <p className="tw-muted">
            Only this button deletes right away. If Acosmibot loses access on Twitch instead (for example you disconnect
            it there), it leaves your chat and keeps this channel’s data for {REAUTH_GRACE_DAYS} days so you can reconnect.
            After that the data is deleted.
          </p>
        </Panel>
      </RoleGate>

      {confirm === 'pause' && (
        <ConfirmDialog kicker="Pause Acosmibot" title={`Pause Acosmibot in ${channel.display_name}?`} confirmLabel="Pause" tone="primary"
          pending={pause.isPending} onConfirm={() => pause.mutate()} onClose={() => setConfirm(null)}>
          <p>Acosmibot stops responding and acting in your chat until you resume. Your settings stay saved.</p>
        </ConfirmDialog>
      )}
      {confirm === 'disconnect_bot' && (
        <ConfirmDialog kicker="Bot account" title="Disconnect your custom bot?" confirmLabel="Disconnect"
          pending={disconnectBot.isPending} onConfirm={() => disconnectBot.mutate()} onClose={() => setConfirm(null)}>
          <p>Acosmibot gives back that account’s Twitch permissions and chats as the shared Acosmibot account again.</p>
        </ConfirmDialog>
      )}
      {confirm === 'delete_channel' && (
        <ConfirmTypeDialog kicker="Remove Acosmibot" title={`Delete all Acosmibot data for ${channel.display_name}?`}
          word={channel.login} caseSensitive={false} confirmLabel="Delete channel data" pending={deleteChannel.isPending}
          onConfirm={() => deleteChannel.mutate()} onClose={() => setConfirm(null)}>
          <p>Acosmibot leaves your chat and deletes this channel’s commands, timers, settings, viewers and points, logs,
            quotes, overlays and analytics within 15 minutes. This cannot be undone.</p>
        </ConfirmTypeDialog>
      )}
      {confirm === 'delete_me' && (
        <ConfirmTypeDialog kicker="Your viewer data" title="Delete your viewer data in every channel?" word="DELETE"
          confirmLabel="Delete my data" pending={deleteMe.isPending} onConfirm={() => deleteMe.mutate()} onClose={() => setConfirm(null)}>
          <p>Your points, watch time and other viewer records are deleted from every channel within 15 minutes, and you are
            signed out. This cannot be undone.</p>
        </ConfirmTypeDialog>
      )}
    </SectionPage>
  );
};
