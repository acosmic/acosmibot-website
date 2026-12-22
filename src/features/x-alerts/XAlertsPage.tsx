import { SavedChannel, SavedSettings, SavedState } from '@/features/setup/SavedSettings';
import { EditStep, Guide, step, toggle, RoleNames, useDestination } from '@/features/setup/Guide';
import React, { useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  AtSign,
  CircleAlert,
  LockKeyhole,
  Pause,
  Plus,
  Radio,
  Trash2,
} from 'lucide-react';
import { xAlertsApi, type XAlertAccount, type XAlertSettings } from '@/api/xAlerts';
import {
  LoadingSpinner,
  RoleSelect,
  SocialAlertAvatar,
  SocialAlertRecord,
  SocialAlertsAdd,
  SocialAlertsEmpty,
  SocialAlertsKicker,
  SocialAlertsNotice,
  SocialAlertsPanel,
  SocialAlertsTelemetry,
} from '@/components/ui';
import { useDirtyState } from '@/hooks/useDirtyState';
import { useXAlertsConfig } from './useXAlertsConfig';
import './XAlertsPage.css';
import { upgradePath } from '@/lib/plans';

const TIER_LABELS = {
  free: 'Free',
  plus: 'Plus',
  pro: 'Pro',
  max: 'Max',
} as const;

const normalizePriorities = (settings: XAlertSettings): XAlertSettings => ({
  ...settings,
  accounts: settings.accounts.map((account, index) => ({ ...account, priority: index })),
});

export const XAlertsPage: React.FC = () => {
  const { guildId = '' } = useParams<{ guildId: string }>();
  const query = useXAlertsConfig(guildId);
  const { form, setForm, isDirty, resetForm, review } = useDirtyState(query.data?.settings);
  const { destination, channelIssue } = useDestination(guildId!, form?.enabled);
  const formRef = useRef(form);
  formRef.current = form;
  const [username, setUsername] = useState('');
  const [isValidating, setIsValidating] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const tier = query.data?.tier ?? 'free';
  const limit = query.data?.limit ?? 0;
  const enabledAccounts = form?.accounts.filter((account) => account.enabled) ?? [];
  const atCapacity = (form?.accounts.length ?? 0) >= limit;
  const overLimit = enabledAccounts.length > limit;
  const enabledPositionById = useMemo(() => {
    const positions = new Map<string, number>();
    let position = 0;
    form?.accounts.forEach((account) => {
      if (!account.enabled) return;
      positions.set(account.user_id, position);
      position += 1;
    });
    return positions;
  }, [form?.accounts]);

  if (query.isLoading) return <LoadingSpinner />;

  if (query.isError || !query.data || !form) {
    return (
      <div className="feature-page">
        <div className="social-alerts-state" role="alert">
          <CircleAlert aria-hidden="true" />
          <h1>X Alerts could not load</h1>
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

  if (tier === 'free') {
    return (
      <div className="feature-page social-alerts-page x-alerts-page">
        <header className="page-header text-start mt-0 mb-4">
          <SocialAlertsKicker icon={AtSign}>Social signal</SocialAlertsKicker>
          <h1>X Post Alerts</h1>
          <p>Send new posts from selected X accounts to one Discord channel.</p>
        </header>

        <section className="x-alerts-lock" aria-labelledby="x-alerts-lock-title">
          <div className="x-alerts-lock__signal" aria-hidden="true">
            <LockKeyhole />
          </div>
          <div>
            <span className="social-alerts-kicker">Plus feature</span>
            <h2 id="x-alerts-lock-title">Track one X account with Plus.</h2>
            <p>
              X Alerts starts on Plus. Pro and Max can track up to three accounts. If a paid plan ends, saved
              settings stay here and delivery pauses.
            </p>
            <ul>
              <li>Original posts and quote posts</li>
              <li>Replies and reposts skipped</li>
              <li>One shared Discord destination</li>
            </ul>
            {form.accounts.length > 0 && (
              <p className="x-alerts-lock__retained" role="status">
                <Pause aria-hidden="true" />
                {form.accounts.length} saved account{form.accounts.length === 1 ? '' : 's'} retained for this
                server.
              </p>
            )}
            <Link to={upgradePath(guildId) + '&task=x-alerts'} className="btn primary">
              {form.accounts.length > 0 ? 'Upgrade to restore all' : 'Compare plans'}{' '}
              <ArrowRight aria-hidden="true" />
            </Link>
          </div>
        </section>
      </div>
    );
  }

  const replaceAccounts = (accounts: XAlertAccount[]) => {
    setForm({ accounts: accounts.map((account, index) => ({ ...account, priority: index })) });
  };

  const moveAccount = (index: number, direction: -1 | 1) => {
    const destination = index + direction;
    if (destination < 0 || destination >= form.accounts.length) return;
    const next = [...form.accounts];
    [next[index], next[destination]] = [next[destination], next[index]];
    replaceAccounts(next);
  };

  const updateAccount = (index: number, updates: Partial<XAlertAccount>) => {
    const next = [...form.accounts];
    next[index] = { ...next[index], ...updates };
    replaceAccounts(next);
  };

  const removeAccount = (index: number) => {
    replaceAccounts(form.accounts.filter((_, accountIndex) => accountIndex !== index));
  };

  const addAccount = async () => {
    const candidate = username.trim().replace(/^@/, '');
    if (!candidate) {
      setValidationError('Enter an X username first.');
      return;
    }
    if (!/^[A-Za-z0-9_]{1,15}$/.test(candidate)) {
      setValidationError('Use 1–15 letters, numbers, or underscores.');
      return;
    }
    if (form.accounts.length >= limit) {
      setValidationError(`${TIER_LABELS[tier]} can add up to ${limit} X account${limit === 1 ? '' : 's'}.`);
      return;
    }
    if (form.accounts.some((account) => account.username.toLowerCase() === candidate.toLowerCase())) {
      setValidationError(`@${candidate} is already in this list.`);
      return;
    }

    setIsValidating(true);
    setValidationError(null);
    try {
      const result = await xAlertsApi.validateUsername(guildId, candidate);
      if (!result.success || !result.valid || !result.user) {
        setValidationError(result.message || 'That X account could not be found.');
        return;
      }
      const latestForm = formRef.current;
      if (!latestForm) return;
      if (latestForm.accounts.some((account) => account.user_id === result.user?.user_id)) {
        setValidationError(`@${result.user.username} is already in this list.`);
        return;
      }
      if (latestForm.accounts.length >= limit) {
        setValidationError(`${TIER_LABELS[tier]} can add up to ${limit} X account${limit === 1 ? '' : 's'}.`);
        return;
      }
      replaceAccounts([
        ...latestForm.accounts,
        {
          user_id: result.user.user_id,
          username: result.user.username,
          display_name: result.user.display_name,
          profile_image_url: result.user.profile_image_url,
          enabled: true,
          priority: latestForm.accounts.length,
        },
      ]);
      setUsername('');
    } catch (error) {
      setValidationError(error instanceof Error ? error.message : 'The account could not be checked.');
    } finally {
      setIsValidating(false);
    }
  };

  const saved = query.data.settings;
  const selected = saved.accounts.filter(account => account.enabled);
  const validationMessage = isValidating
    ? 'Wait for the X account check to finish.'
    : form.enabled
      ? channelIssue(form.channel_id)
      : undefined;

  return (
    <div className="feature-page social-alerts-page x-alerts-page">
      <header className="page-header text-start mt-0 mb-4">
        <SocialAlertsKicker icon={AtSign}>Social signal</SocialAlertsKicker>
        <h1>X Post Alerts</h1>
        <p>Route original posts and quote posts from X (formerly Twitter) into Discord.</p>
      </header>

      <Guide
        onDiscard={() => {
          resetForm();
          setUsername('');
          setValidationError(null);
        }}
        wide
        summary={saved.accounts.length
          ? `${selected.length} of ${saved.accounts.length} account${saved.accounts.length === 1 ? '' : 's'} selected`
          : 'Add accounts to start sharing posts.'}
        overview={
          <>
            <SavedSettings items={[
              ['Destination', <SavedChannel id={saved.channel_id} />],
              ['Mention', <RoleNames ids={saved.mention_role_id ? [saved.mention_role_id] : []} />],
            ]} />
            {saved.accounts.length > 0 && (
              <ol className="saved-creators" aria-label="Tracked X accounts in priority order">
                {saved.accounts.map(account => {
                  const active = query.data.active_account_ids.includes(account.user_id);
                  const status = !account.enabled ? 'Paused'
                    : active ? 'Active'
                    : selected.indexOf(account) >= limit ? 'Over plan limit' : 'Selected';
                  return (
                    <li key={account.user_id}>
                      <div className="social-alerts-record__avatar" aria-hidden="true">
                        <SocialAlertAvatar src={account.profile_image_url} fallback={<AtSign />} />
                      </div>
                      <div className="creator-identity">
                        <strong>@{account.username}</strong>
                        <small>{account.display_name}</small>
                      </div>
                      <SavedState on={active}>{status}</SavedState>
                      <EditStep index={1} label={`Edit tracked accounts for @${account.username}`} />
                    </li>
                  );
                })}
              </ol>
            )}
          </>
        }
        review={review}
        name="X posts"
        action={saved.accounts.length ? 'Manage alerts' : 'Set up alerts'}
        state={saved.enabled ? 'On' : 'Off'}
        busy={query.isSaving || isValidating}
        unchanged={!isDirty}
        issue={validationMessage}
        finish="Save alerts"
        onApply={() => query.save(normalizePriorities(form))}
        steps={[
          toggle('Enable post delivery?', 'New posts may take a few minutes to appear.', form.enabled, (enabled) =>
            setForm({ enabled }),
          ),
          step(
            'Which accounts?',
            'Original and quote posts only. Move priority accounts to the top.',
            form.accounts.map((a) => '@' + a.username).join(', '),
            <SocialAlertsPanel
              titleId="x-accounts-title"
              kicker="Priority queue"
              title="Tracked accounts"
              badge={`${form.accounts.length} saved`}
            >
              <SocialAlertsAdd
                label="X username"
                labelFor="x-alert-username"
                isBusy={isValidating}
                hint={
                  atCapacity
                    ? `${TIER_LABELS[tier]} capacity is full. Remove a saved account before adding another.`
                    : `Accounts are verified with X before they are added. Your ${TIER_LABELS[tier]} plan can add ${limit}.`
                }
                error={validationError}
              >
                <div className="social-alerts-add__control">
                  <div className="social-alerts-handle-input">
                    <AtSign aria-hidden="true" />
                    <input
                      id="x-alert-username"
                      className="form-control"
                      value={username} required={form.enabled && !form.accounts.length}
                      data-problem={!!username.trim() || (form.enabled && !form.accounts.length)}
                      onChange={(event) => {
                        setUsername(event.target.value);
                        setValidationError(null);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          void addAccount();
                        }
                      }}
                      placeholder="creator"
                      autoComplete="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      maxLength={16}
                      aria-invalid={Boolean(validationError)}
                      aria-describedby={`x-alert-username-hint${validationError ? ' x-alert-username-error' : ''}`}
                      disabled={isValidating || atCapacity}
                    />
                  </div>
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => void addAccount()}
                    disabled={isValidating || atCapacity}
                  >
                    <Plus aria-hidden="true" /> {isValidating ? 'Checking…' : 'Add account'}
                  </button>
                </div>
              </SocialAlertsAdd>

              {form.accounts.length === 0 ? (
                <SocialAlertsEmpty
                  icon={Radio}
                  title="No X accounts tracked yet"
                  description="Add a username above. Tracking begins only after you save."
                />
              ) : (
                <ol className="social-alerts-record-list">
                  {form.accounts.map((account, index) => {
                    const enabledPosition = enabledPositionById.get(account.user_id) ?? Number.POSITIVE_INFINITY;
                    const state = !account.enabled
                      ? 'paused'
                      : enabledPosition >= limit
                        ? 'suspended'
                        : form.enabled && form.channel_id
                          ? 'active'
                          : 'ready';
                    return (
                      <SocialAlertRecord
                        key={account.user_id}
                        leading={<span aria-label={`Priority ${index + 1}`}>{index + 1}</span>}
                        avatar={
                          <SocialAlertAvatar
                            src={account.profile_image_url}
                            fallback={<span>{account.display_name.charAt(0).toUpperCase() || 'X'}</span>}
                          />
                        }
                        title={account.display_name}
                        subtitle={`@${account.username}`}
                        state={state}
                        enabled={account.enabled}
                        toggleLabel={`Deliver posts from @${account.username}`}
                        onEnabledChange={(enabled) => updateAccount(index, { enabled })}
                        actionsLabel={`Priority controls for @${account.username}`}
                        actions={
                          <>
                            <button
                              type="button"
                              onClick={() => moveAccount(index, -1)}
                              disabled={index === 0}
                              aria-label={`Move @${account.username} up`}
                            >
                              <ArrowUp aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveAccount(index, 1)}
                              disabled={index === form.accounts.length - 1}
                              aria-label={`Move @${account.username} down`}
                            >
                              <ArrowDown aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className="is-danger"
                              onClick={() => removeAccount(index)}
                              aria-label={`Remove @${account.username}`}
                            >
                              <Trash2 aria-hidden="true" />
                            </button>
                          </>
                        }
                      />
                    );
                  })}
                </ol>
              )}
            </SocialAlertsPanel>,
            username.trim() || (form.enabled && !form.accounts.length)
              ? 'Verify an account or clear the input and pause delivery.'
              : undefined,
          ),
          destination(
            form.channel_id,
            (channel_id) => setForm({ channel_id }),
            'Where should posts go?',
            'No channel',
            form.enabled,
          ),
          step(
            'Notify a role?',
            'Choose no role to keep notifications quiet.',
            <RoleNames ids={form.mention_role_id ? [form.mention_role_id] : []} />,
            <RoleSelect
              guildId={guildId}
              value={form.mention_role_id}
              onChange={(mention_role_id) => setForm({ mention_role_id })}
              placeholder="No mention"
            />,
          ),
        ]}
      />
      <SocialAlertsTelemetry
        ariaLabel="X Alerts plan status"
        items={[
          { label: 'Current plan', value: TIER_LABELS[tier] },
          { label: 'Saved capacity', value: `${form.accounts.length} / ${limit}` },
          { label: 'Delivery filter', value: 'Posts + quotes' },
        ]}
      />

      {overLimit && (
        <SocialAlertsNotice icon={CircleAlert} title="Choose the accounts that stay active." tone="warning">
          Your plan covers {limit}. Move the accounts that should keep delivering to the top.
          The rest stay saved but suspended.
        </SocialAlertsNotice>
      )}

      <SocialAlertsNotice icon={Radio} title="Measured X data use" titleId="x-data-note-title">
        Acosmibot checks only the accounts you save. Replies and reposts are skipped. Original and quote posts may
        arrive shortly after publishing.
      </SocialAlertsNotice>
    </div>
  );
};
