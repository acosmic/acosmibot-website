/**
 * Eligibility rule editor (owner request: per-giveaway rules). Grouped controls whose defaults let everyone
 * in chat enter, plus the rules in plain words. Used in the giveaway drawer, for the channel defaults and
 * for saved rule sets. Named exclusions are stored by Twitch user id: a typed name is looked up first.
 */
import React, { useState } from 'react';
import { X } from 'lucide-react';
import { Field, LevelSelect, NumberField, Rows, UserLookupInput, isValidLogin, normalizeLogin, twitchErrorMessage } from '../shared/ui';
import { giveawaysApi } from './api';
import {
  COUNTED_LABEL,
  COUNTED_STATUSES,
  PRIOR_PERIODS,
  ROLE_LABEL,
  ROLE_NAMES,
  RULE_LIMITS,
  describeRules,
  type CountedStatus,
  type EligibilityRules,
  type FollowingMode,
  type PriorPeriod,
  type RoleName,
  type SubscriptionRule,
} from './model';

interface RulesEditorProps {
  channelId: string;
  rules: EligibilityRules;
  onChange: (rules: EligibilityRules) => void;
  disabled?: boolean;
  levelName?: (value: number) => string;
  timezone?: string | null;
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

export const RulesSummary: React.FC<{
  rules: EligibilityRules; levelName?: (value: number) => string; timezone?: string | null; label?: string;
  /** Why entrants are currently left out, one line per reason. */
  excluded?: string[];
}> = ({ rules, levelName, timezone, label = 'In plain words', excluded }) => (
  <div className="tw-en-summary">
    <p className="tw-en-summary__label">{label}</p>
    <ul>
      {describeRules(rules, { levelName, timezone }).map((line) => <li key={line}>{line}</li>)}
    </ul>
    {excluded && excluded.length > 0 && (
      <>
        <p className="tw-en-summary__label">Left out so far</p>
        <ul>{excluded.map((line) => <li key={line}>{line}</li>)}</ul>
      </>
    )}
  </div>
);

export const RulesEditor: React.FC<RulesEditorProps> = ({ channelId, rules, onChange, disabled = false, levelName, timezone }) => {
  const [login, setLogin] = useState('');
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [looking, setLooking] = useState(false);
  const set = (patch: Partial<EligibilityRules>) => onChange({ ...rules, ...patch });
  const prior = rules.prior_winners;
  const setPrior = (patch: Partial<EligibilityRules['prior_winners']>) => set({ prior_winners: { ...prior, ...patch } });
  const toggleStatus = (status: CountedStatus, on: boolean) =>
    setPrior({ statuses: on ? COUNTED_STATUSES.filter((s) => s === status || prior.statuses.includes(s)) : prior.statuses.filter((s) => s !== status) });
  const setPeriod = (period: PriorPeriod) => setPrior({
    period,
    days: period === 'rolling' ? (prior.days || 7) : 0,
    start: period === 'range' ? prior.start : null,
    end: period === 'range' ? prior.end : null,
  });
  const part = rules.participation;
  const setPart = (patch: Partial<EligibilityRules['participation']>) => set({ participation: { ...part, ...patch } });
  const full = rules.named_exclusions.length >= RULE_LIMITS.namedExclusionsMax;

  const addExclusion = async () => {
    const name = normalizeLogin(login);
    setLookupError(null);
    if (!isValidLogin(name)) { setLookupError('Type a Twitch username.'); return; }
    if (rules.named_exclusions.some((item) => item.login === name)) { setLogin(''); return; }
    setLooking(true);
    try {
      const found = await giveawaysApi.resolveUsers(channelId, [name]);
      const user = found.users[0];
      if (!user) { setLookupError(`There is no Twitch account named ${name}.`); return; }
      if (!rules.named_exclusions.some((item) => item.user_id === user.user_id)) {
        set({ named_exclusions: [...rules.named_exclusions, { user_id: user.user_id, login: user.login }] });
      }
      setLogin('');
    } catch (error) {
      setLookupError(twitchErrorMessage(error));
    } finally {
      setLooking(false);
    }
  };

  /** A role is either open, shut out, or (when any role is picked) one of the only ones let in. */
  const roleValue = (name: RoleName): 'allow' | 'only' | 'exclude' =>
    (rules.roles[name] === 'exclude' ? 'exclude' : rules.roles.only.includes(name) ? 'only' : 'allow');
  const pickRole = (name: RoleName, value: 'allow' | 'only' | 'exclude') => {
    const others = rules.roles.only.filter((r) => r !== name);
    set({ roles: { ...rules.roles, [name]: value === 'exclude' ? 'exclude' : 'allow', only: value === 'only' ? [...others, name] : others } });
  };

  return (
    <div className="tw-en-rules">
      <RulesSummary rules={rules} levelName={levelName} timezone={timezone} />

      <fieldset disabled={disabled}>
        <legend className="tw-subhead">Roles</legend>
        <p className="tw-muted tw-note">Pick “Only these can enter” for one or more roles to keep everyone else out.</p>
        <Rows>
          {ROLE_NAMES.map((name) => (
            <Field key={name} label={ROLE_LABEL[name]}>
              {(control) => (
                <select {...control} className="form-select" value={roleValue(name)} disabled={disabled}
                  onChange={(event) => pickRole(name, event.target.value as 'allow' | 'only' | 'exclude')}>
                  <option value="allow">Can enter</option>
                  <option value="only">Only these can enter</option>
                  <option value="exclude">Cannot enter</option>
                </select>
              )}
            </Field>
          ))}
          <LevelSelect label="Lowest chat level" value={rules.min_level} disabled={disabled}
            onChange={(min_level) => set({ min_level })}
            help="Everyone is the usual choice. A higher level also lets in anyone above it." />
        </Rows>
      </fieldset>

      <fieldset disabled={disabled}>
        <legend className="tw-subhead">Subscribers and followers</legend>
        <Rows>
          <Field label="Subscription">
            {(control) => (
              <select {...control} className="form-select" value={rules.subscription} disabled={disabled}
                onChange={(event) => set({ subscription: event.target.value as SubscriptionRule })}>
                <option value="everyone">Everyone</option>
                <option value="subscribers">Subscribers only</option>
                <option value="non_subscribers">Non-subscribers only</option>
              </select>
            )}
          </Field>
          <Field label="Following" help="Checked with Twitch. Needs Acosmibot's follower permission.">
            {(control) => (
              <select {...control} className="form-select" value={rules.following.mode} disabled={disabled}
                onChange={(event) => {
                  const mode = event.target.value as FollowingMode;
                  set({ following: { mode, min_follow_minutes: mode === 'followers' ? rules.following.min_follow_minutes : 0 } });
                }}>
                <option value="everyone">Everyone</option>
                <option value="followers">Followers only</option>
                <option value="non_followers">Non-followers only</option>
              </select>
            )}
          </Field>
          {rules.following.mode === 'followers' && (
            <NumberField label="Following for at least" unit="days" help="0 for any follower. 0.5 is twelve hours."
              min={0} max={365} step={0.5} disabled={disabled} value={round2(rules.following.min_follow_minutes / 1440)}
              onChange={(days) => set({ following: { mode: 'followers', min_follow_minutes: Math.round(days * 1440) } })} />
          )}
        </Rows>
      </fieldset>

      <fieldset disabled={disabled}>
        <legend className="tw-subhead">Past winners</legend>
        <Rows>
          <Field label="Earlier winners" help="Counts giveaways in this channel. Days and weeks use the channel time zone.">
            {(control) => (
              <select {...control} className="form-select" value={prior.period} disabled={disabled}
                onChange={(event) => setPeriod(event.target.value as PriorPeriod)}>
                {PRIOR_PERIODS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            )}
          </Field>
          {prior.period === 'rolling' && (
            <NumberField label="How far back" unit="days" help="Counts back from the moment of the check, not from Monday."
              min={1} max={RULE_LIMITS.rollingDaysMax} disabled={disabled} value={prior.days} onChange={(days) => setPrior({ days })} />
          )}
          {prior.period === 'range' && (
            <Field label="From">
              {(control) => (
                <input {...control} className="form-control" type="date" value={prior.start ?? ''} disabled={disabled}
                  onChange={(event) => setPrior({ start: event.target.value || null })} />
              )}
            </Field>
          )}
          {prior.period === 'range' && (
            <Field label="Until, included">
              {(control) => (
                <input {...control} className="form-control" type="date" value={prior.end ?? ''} disabled={disabled}
                  onChange={(event) => setPrior({ end: event.target.value || null })} />
              )}
            </Field>
          )}
          {prior.period !== 'off' && (
            <div role="group" aria-label="What counts as a win">
              <p className="tw-en-label">What counts as a win</p>
              <div className="tw-en-checks">
                {COUNTED_STATUSES.map((status) => (
                  <label key={status} className="tw-en-check">
                    <input type="checkbox" className="form-check-input" checked={prior.statuses.includes(status)} disabled={disabled}
                      onChange={(event) => toggleStatus(status, event.target.checked)} />
                    {COUNTED_LABEL[status]}
                  </label>
                ))}
              </div>
            </div>
          )}
        </Rows>
      </fieldset>

      <fieldset disabled={disabled}>
        <legend className="tw-subhead">Account and activity</legend>
        <p className="tw-muted tw-note">0 means no requirement.</p>
        <Rows>
          <NumberField label="Twitch account at least" unit="days old" min={0} max={RULE_LIMITS.accountAgeDaysMax} disabled={disabled}
            value={rules.min_account_age_days} onChange={(min_account_age_days) => set({ min_account_age_days })} />
          <NumberField label="Watched at least" unit="hours" help="Watch time Acosmibot counted in this channel." min={0} max={100_000} step={0.5}
            disabled={disabled} value={round2(part.min_watch_minutes / 60)} onChange={(hours) => setPart({ min_watch_minutes: Math.round(hours * 60) })} />
          <NumberField label="Sent at least" unit="messages" help="Messages Acosmibot counted in this channel." min={0} max={RULE_LIMITS.messagesMax}
            disabled={disabled} value={part.min_messages} onChange={(min_messages) => setPart({ min_messages })} />
          <NumberField label="Has at least" unit="points" help="The viewer's current loyalty balance." min={0} max={RULE_LIMITS.pointsMax}
            disabled={disabled} value={part.min_points} onChange={(min_points) => setPart({ min_points })} />
        </Rows>
      </fieldset>

      <fieldset disabled={disabled}>
        <legend className="tw-subhead">Excluded accounts</legend>
        <p className="tw-muted tw-note">
          These accounts can never enter, even after a name change. {rules.named_exclusions.length} of {RULE_LIMITS.namedExclusionsMax} used.
        </p>
        {rules.named_exclusions.length > 0 && (
          <ul className="tw-tags" aria-label="Excluded accounts">
            {rules.named_exclusions.map((item) => (
              <li key={item.user_id}>
                {item.login}
                <button type="button" className="tw-icon-button" disabled={disabled} aria-label={`Stop excluding ${item.login}`}
                  onClick={() => set({ named_exclusions: rules.named_exclusions.filter((x) => x.user_id !== item.user_id) })}>
                  <X aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="tw-toolbar">
          <UserLookupInput label="Exclude a Twitch account" value={login} onChange={(value) => { setLogin(value); setLookupError(null); }}
            disabled={disabled || full || looking} onSubmit={() => { void addExclusion(); }} />
          <button type="button" className="btn" disabled={disabled || full || looking || !login.trim()} aria-busy={looking}
            onClick={() => { void addExclusion(); }}>
            {looking ? 'Looking up…' : 'Exclude'}
          </button>
        </div>
        {lookupError && <p className="tw-field__error" role="alert">{lookupError}</p>}
      </fieldset>
    </div>
  );
};
