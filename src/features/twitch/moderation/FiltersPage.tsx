/**
 * Filters (§11.4, §12.3): the moderation settings (each filter as an expandable
 * row, the link allowlist, the strike ladder, the warning message), the blocked
 * terms table with its tester, and raid / follow-bot protection with a manual Shield
 * Mode switch. Moderators and the broadcaster are never filtered; that is a
 * rule of the bot, not a setting.
 */
import React, { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FlaskConical, Plus, Shield, ShieldOff, Trash2, TriangleAlert, X } from 'lucide-react';
import { ConfirmDialog } from '@/components/ui';
import { showToast } from '@/utils/toast';
import type { Level, SectionProps } from '../types';
import {
  DurationInput,
  EditorDrawer,
  EmptyState,
  ExpandList,
  ExpandRow,
  Field,
  LevelSelect,
  NumberField,
  Panel,
  ReadOnlyNotice,
  RecordTable,
  Rows,
  SectionPage,
  SettingsSaveBar,
  StatusChip,
  Switch,
  TemplateField,
  tk,
  twitchErrorMessage,
  twitchRetry,
  useChannelMutation,
  useFeedEvents,
  useLevelLabel,
  useSectionSettings,
  type Column,
} from '../shared/ui';
import { moderationApi } from './api';
import {
  EMPTY_TERM_DRAFT,
  FILTERS,
  LIMITS,
  MATCH_TYPES,
  STRIKE_ACTIONS,
  TERM_ACTIONS,
  describeFilter,
  describeProtection,
  domainProblem,
  draftFromTerm,
  ladderProblem,
  moderationProblem,
  normalizeDomain,
  sameTermDraft,
  shortDuration,
  termInputFromDraft,
  termProblem,
  type BlockedTerm,
  type FilterMeta,
  type FollowBotProtection,
  type MatchType,
  type ModerationSettings,
  type RaidProtection,
  type StrikeAction,
  type StrikeStep,
  type TermAction,
  type TermDraft,
  type TermTestResult,
} from './model';
import './moderation.css';

/* ── Filter row ─────────────────────────────────────────────────────────── */

type AnyFilter = Record<string, unknown> & { enabled: boolean; exempt_level: Level; reason: string };

interface FilterRowProps {
  meta: FilterMeta;
  value: AnyFilter;
  summary: string;
  disabled: boolean;
  onChange: (next: AnyFilter) => void;
  /** Extra setting rows, and content below them. */
  rows?: React.ReactNode;
  children?: React.ReactNode;
}

const FilterRow: React.FC<FilterRowProps> = ({ meta, value, summary, disabled, onChange, rows, children }) => {
  const patch = (next: Partial<AnyFilter>) => onChange({ ...value, ...next });
  return (
    <ExpandRow
      title={meta.label} description={meta.description} summary={value.enabled ? summary : undefined}
      toggle={{ checked: value.enabled, disabled, label: `${meta.label} filter`, onChange: (enabled) => patch({ enabled }) }}
    >
      <Rows>
        {meta.fields.map((field) => field.kind === 'seconds' ? (
          <DurationInput key={field.key} label={field.label} help={field.help} min={field.min} max={field.max}
            units={['s', 'm']} seconds={Number(value[field.key] ?? 0)} disabled={disabled}
            onChange={(seconds) => patch({ [field.key]: seconds })} />
        ) : (
          <NumberField key={field.key} label={field.label} help={field.help} unit={field.unit} min={field.min} max={field.max}
            value={Number(value[field.key] ?? 0)} disabled={disabled}
            onChange={(next) => patch({ [field.key]: Math.round(next) })} />
        ))}
        {rows}
        <LevelSelect label="Exempt from" value={value.exempt_level} disabled={disabled} min={100}
          help="This level and above are never checked by this filter. Moderators are always exempt."
          onChange={(exempt_level) => patch({ exempt_level })} />
        <Field label="Reason in the warning" help="Filled in as $(reason) in the warning message.">
          {(control) => (
            <input {...control} className="form-control" maxLength={LIMITS.reasonChars} value={value.reason}
              disabled={disabled} onChange={(event) => patch({ reason: event.target.value })} />
          )}
        </Field>
      </Rows>
      {children}
    </ExpandRow>
  );
};

/* ── Link allowlist ─────────────────────────────────────────────────────── */

const AllowlistEditor: React.FC<{ domains: string[]; disabled: boolean; onChange: (domains: string[]) => void }> = ({ domains, disabled, onChange }) => {
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const add = () => {
    const domain = normalizeDomain(text);
    const error = domainProblem(domain) ?? (domains.includes(domain) ? `${domain} is already allowed.` : null)
      ?? (domains.length >= LIMITS.allowlist ? `At most ${LIMITS.allowlist} domains.` : null);
    setProblem(error);
    if (error) return;
    onChange([...domains, domain]);
    setText('');
  };
  return (
    <>
      <h4 className="tw-mod-subtitle">Allowed domains</h4>
      <p className="tw-muted">
        {domains.length === 0 && 'No domains are allowed, so every link is removed. '}
        Subdomains are allowed too: twitch.tv also allows clips.twitch.tv and www.twitch.tv.
      </p>
      {domains.length > 0 && (
        <ul className="tw-tags" aria-label="Allowed domains">
          {domains.map((domain) => (
            <li key={domain}>
              {domain}
              <button type="button" className="tw-icon-button" aria-label={`Remove ${domain}`} disabled={disabled}
                onClick={() => onChange(domains.filter((item) => item !== domain))}>
                <X aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="tw-toolbar">
        <Field label="Add a domain" className="tw-mod-domain">
          {(control) => (
            <input {...control} className="form-control" placeholder="example.com" value={text} disabled={disabled}
              autoCapitalize="none" spellCheck={false} aria-invalid={problem ? true : undefined}
              maxLength={253} onChange={(event) => { setText(event.target.value); setProblem(null); }}
              onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); add(); } }} />
          )}
        </Field>
        <button type="button" className="btn" disabled={disabled || !text.trim()} onClick={add}>
          <Plus size={16} aria-hidden="true" /> Allow
        </button>
      </div>
      {problem && <p className="tw-field__error" role="alert">{problem}</p>}
    </>
  );
};

/* ── Strike ladder ──────────────────────────────────────────────────────── */

const LadderEditor: React.FC<{ ladder: StrikeStep[]; disabled: boolean; onChange: (ladder: StrikeStep[]) => void }> = ({ ladder, disabled, onChange }) => {
  const problem = ladderProblem(ladder);
  // Steps have no id of their own; stable keys keep each step's unit choice with it when an earlier one is removed.
  const keys = useRef<number[]>([]);
  const nextKey = useRef(0);
  while (keys.current.length < ladder.length) keys.current.push(nextKey.current++);
  keys.current.length = ladder.length;
  const removeStep = (index: number) => {
    keys.current.splice(index, 1);
    onChange(ladder.filter((_, i) => i !== index));
  };
  const update = (index: number, next: Partial<StrikeStep>) =>
    onChange(ladder.map((step, i) => (i === index ? { ...step, ...next } : step)));
  return (
    <>
      <ol className="tw-mod-ladder">
        {ladder.map((step, index) => (
          <li key={keys.current[index]}>
            <span className="tw-mod-ladder__label">Strike {index + 1}{index === ladder.length - 1 && ladder.length > 1 ? ' and up' : ''}</span>
            <Field label={`Strike ${index + 1} action`}>
              {(control) => (
                <select {...control} className="form-select" value={step.action} disabled={disabled}
                  onChange={(event) => {
                    const action = event.target.value as StrikeAction;
                    update(index, { action, duration_s: action === 'timeout' ? step.duration_s || 60 : 0 });
                  }}>
                  {STRIKE_ACTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select>
              )}
            </Field>
            {step.action === 'timeout' ? (
              <DurationInput label={`Strike ${index + 1} timeout length`} seconds={step.duration_s} min={1} max={LIMITS.maxTimeoutS}
                disabled={disabled} onChange={(duration_s) => update(index, { duration_s })} />
            ) : <span aria-hidden="true" />}
            <button type="button" className="tw-icon-button" aria-label={`Remove strike ${index + 1}`} title="Remove"
              disabled={disabled || ladder.length <= 1} onClick={() => removeStep(index)}>
              <Trash2 aria-hidden="true" />
            </button>
          </li>
        ))}
      </ol>
      {problem && <p className="tw-field__error" role="alert">{problem}</p>}
      <button type="button" className="btn" disabled={disabled || ladder.length >= LIMITS.ladderSteps}
        onClick={() => onChange([...ladder, { action: 'timeout', duration_s: 600 }])}>
        <Plus size={16} aria-hidden="true" /> Add a step
      </button>
    </>
  );
};

/* ── Blocked terms ──────────────────────────────────────────────────────── */

type Editing = { kind: 'new' } | { kind: 'edit'; term: BlockedTerm } | null;

const BlockedTerms: React.FC<{ channelId: string; enabled: boolean; canEdit: boolean; onToggle: (on: boolean) => void }> = ({ channelId, enabled, canEdit, onToggle }) => {
  const levelLabel = useLevelLabel();
  const list = useQuery({
    queryKey: tk(channelId, 'moderation', 'blocked-terms'),
    queryFn: () => moderationApi.terms(channelId),
    retry: twitchRetry,
  });
  const [editing, setEditing] = useState<Editing>(null);
  const [draft, setDraft] = useState<TermDraft>(EMPTY_TERM_DRAFT);
  const [base, setBase] = useState<TermDraft>(EMPTY_TERM_DRAFT);
  const [clientError, setClientError] = useState<string | null>(null);
  const [sample, setSample] = useState('');
  const [testResult, setTestResult] = useState<TermTestResult | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<BlockedTerm | null>(null);
  const key = tk(channelId, 'moderation', 'blocked-terms');

  const open = (term: BlockedTerm | null) => {
    const next = term ? draftFromTerm(term) : EMPTY_TERM_DRAFT;
    setDraft(next);
    setBase(next);
    setClientError(null);
    setSample('');
    setTestResult(null);
    save.reset();
    setEditing(term ? { kind: 'edit', term } : { kind: 'new' });
  };

  const save = useChannelMutation({
    mutationFn: (input: ReturnType<typeof termInputFromDraft>) => editing?.kind === 'edit'
      ? moderationApi.updateTerm(channelId, editing.term.id, input)
      : moderationApi.createTerm(channelId, input),
    invalidate: [key],
    successMessage: 'Blocked term saved',
    errorMessage: false,
    onSuccess: () => setEditing(null),
  });
  const remove = useChannelMutation({
    mutationFn: (id: number) => moderationApi.removeTerm(channelId, id),
    invalidate: [key],
    successMessage: 'Blocked term deleted',
    onSuccess: () => { setConfirmDelete(null); setEditing(null); },
  });
  const tester = useChannelMutation({
    mutationFn: () => moderationApi.testTerm(channelId, draft.pattern.trim(), draft.match_type, sample),
    errorMessage: 'Could not test the pattern.',
    onSuccess: (result) => setTestResult(result),
  });

  const submit = () => {
    const problem = termProblem(draft);
    setClientError(problem);
    if (!problem) save.mutate(termInputFromDraft(draft));
  };

  const terms = list.data?.items ?? [];
  const regexCount = terms.filter((term) => term.match_type === 'regex').length;
  const matchLabel = (type: MatchType) => MATCH_TYPES.find((item) => item.value === type)?.label ?? type;
  const actionText = (term: BlockedTerm) => {
    const label = TERM_ACTIONS.find((item) => item.value === term.action)?.label ?? term.action;
    return term.action === 'timeout' && term.timeout_s ? `${label} ${shortDuration(term.timeout_s)}` : label;
  };

  const columns: Column<BlockedTerm>[] = [
    { key: 'pattern', header: 'Pattern', primary: true, render: (term) => <span className="tw-mod-pattern">{term.pattern}</span> },
    { key: 'type', header: 'Match', render: (term) => matchLabel(term.match_type), width: '170px' },
    { key: 'action', header: 'Action', render: actionText, width: '190px' },
    { key: 'exempt', header: 'Exempt from', render: (term) => levelLabel(term.exempt_level), hideOnMobile: true, width: '140px' },
    {
      key: 'state', header: 'State', width: '110px',
      render: (term) => <StatusChip tone={term.enabled ? 'active' : 'neutral'}>{term.enabled ? 'On' : 'Off'}</StatusChip>,
    },
  ];

  const atLimit = list.data ? terms.length >= list.data.limit : false;
  const matchHelp = MATCH_TYPES.find((item) => item.value === draft.match_type)?.help;
  const serverError = save.error ? twitchErrorMessage(save.error) : null;

  return (
    <Panel
      flush
      title="Blocked terms"
      description="Checked before every other filter. Each term has its own action instead of the strikes above. The warning never repeats the term."
      toggle={{ checked: enabled, disabled: !canEdit, onChange: onToggle }}
      actions={canEdit && (
        <button type="button" className="btn primary" disabled={atLimit || list.isPending} onClick={() => open(null)}>
          <Plus size={16} aria-hidden="true" /> Add term
        </button>
      )}
    >
      {list.isLoadingError ? (
        <div className="tw-inline-failed">
          <span>Blocked terms didn't load. {twitchErrorMessage(list.error)}</span>
          <button type="button" className="btn" onClick={() => list.refetch()}>Retry</button>
        </div>
      ) : (
        <RecordTable
          rows={terms}
          columns={columns}
          rowKey={(term) => term.id}
          caption="Blocked terms"
          onRowClick={canEdit ? (term) => open(term) : undefined}
          rowLabel={(term) => `Edit blocked term ${term.pattern}`}
          footer={(
            <span className="tw-muted">
              {`${terms.length} of ${list.data?.limit ?? 500} terms, ${regexCount} of ${list.data?.regex_limit ?? 50} regular expressions`}
            </span>
          )}
          empty={list.isPending
            ? <p className="tw-muted" role="status">Loading…</p>
            : <EmptyState title="No blocked terms" description="Add words, phrases or patterns the bot should remove from chat." />}
        />
      )}

      <EditorDrawer
        open={editing !== null}
        title={editing?.kind === 'edit' ? 'Edit blocked term' : 'New blocked term'}
        onClose={() => setEditing(null)}
        onSubmit={submit}
        submitting={save.isPending}
        error={clientError ?? serverError}
        dirty={!sameTermDraft(draft, base)}
        secondaryAction={editing?.kind === 'edit' ? (
          <button type="button" className="btn" onClick={() => setConfirmDelete(editing.term)}>
            <Trash2 size={16} aria-hidden="true" /> Delete
          </button>
        ) : undefined}
      >
        <Field label="Match as" help={matchHelp}>
          {(control) => (
            <select {...control} className="form-select" value={draft.match_type}
              onChange={(event) => { setDraft({ ...draft, match_type: event.target.value as MatchType }); setTestResult(null); }}>
              {MATCH_TYPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          )}
        </Field>
        <Field label="Pattern" help={`At most ${LIMITS.termChars} characters. Matching ignores case.`}>
          {(control) => (
            <input {...control} className="form-control tw-mod-pattern" maxLength={LIMITS.termChars} value={draft.pattern}
              autoComplete="off" spellCheck={false}
              onChange={(event) => { setDraft({ ...draft, pattern: event.target.value }); setTestResult(null); }} />
          )}
        </Field>
        <Field label="Action">
          {(control) => (
            <select {...control} className="form-select" value={draft.action}
              onChange={(event) => setDraft({ ...draft, action: event.target.value as TermAction })}>
              {TERM_ACTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          )}
        </Field>
        {draft.action === 'timeout' && (
          <DurationInput label="Timeout length" seconds={draft.timeout_s} min={1} max={LIMITS.maxTimeoutS}
            onChange={(timeout_s) => setDraft({ ...draft, timeout_s })} />
        )}
        <LevelSelect label="Exempt from" value={draft.exempt_level} min={100}
          help="This level and above may use the term. Moderators always may."
          onChange={(exempt_level) => setDraft({ ...draft, exempt_level })} />
        <Switch label="Term is on" checked={draft.enabled} onChange={(on) => setDraft({ ...draft, enabled: on })} />

        <div className="tw-mod-tester">
          <Field label="Try it on a message" help="Nothing is sent to chat.">
            {(control) => (
              <textarea {...control} className="form-control" rows={2} maxLength={LIMITS.sampleChars} value={sample}
                onChange={(event) => { setSample(event.target.value); setTestResult(null); }} />
            )}
          </Field>
          <button type="button" className="btn" disabled={!draft.pattern.trim() || tester.isPending}
            aria-busy={tester.isPending} onClick={() => tester.mutate()}>
            <FlaskConical size={16} aria-hidden="true" /> Test
          </button>
          {testResult && (
            <p className="tw-mod-result" role="status">
              {!testResult.valid
                ? <StatusChip tone="error">Not usable</StatusChip>
                : testResult.matches
                  ? <StatusChip tone="warning">Would be removed</StatusChip>
                  : <StatusChip tone="active">Allowed</StatusChip>}
              {' '}{testResult.error ?? ''}
            </p>
          )}
        </div>
      </EditorDrawer>

      {confirmDelete && (
        <ConfirmDialog
          kicker="Blocked term"
          title="Delete this blocked term?"
          confirmLabel="Delete"
          tone="danger"
          pending={remove.isPending}
          onConfirm={() => remove.mutate(confirmDelete.id)}
          onClose={() => setConfirmDelete(null)}
        >
          <p>Messages with <span className="tw-mod-pattern">{confirmDelete.pattern}</span> will no longer be removed.</p>
        </ConfirmDialog>
      )}
    </Panel>
  );
};

/* ── Protection ─────────────────────────────────────────────────────────── */

interface ProtectionRowProps<T extends RaidProtection | FollowBotProtection> {
  title: string;
  description: string;
  summary: string;
  value: T;
  disabled: boolean;
  onChange: (next: T) => void;
  children: React.ReactNode;
}

function ProtectionRow<T extends RaidProtection | FollowBotProtection>({ title, description, summary, value, disabled, onChange, children }: ProtectionRowProps<T>) {
  const patch = (next: Partial<T>) => onChange({ ...value, ...next });
  return (
    <ExpandRow title={title} description={description} summary={value.enabled ? summary : undefined}
      toggle={{ checked: value.enabled, disabled, onChange: (enabled) => patch({ enabled } as Partial<T>) }}>
      <Rows>
        {children}
        <NumberField label="Followers must have followed for" help="While protection is on. 0 lets any follower chat." unit="minutes"
          min={0} max={129_600} value={value.followers_only_minutes} disabled={disabled}
          onChange={(next) => patch({ followers_only_minutes: Math.round(next) } as Partial<T>)} />
        <DurationInput label="Keep it on for" seconds={value.duration_s}
          min={'follows_per_minute' in value ? 60 : 30} max={'follows_per_minute' in value ? 7200 : 3600}
          units={['s', 'm']} disabled={disabled} onChange={(duration_s) => patch({ duration_s } as Partial<T>)} />
        <Switch label="Also turn on Shield Mode" checked={value.shield_mode} disabled={disabled}
          description="Ended afterwards only if Acosmibot turned it on."
          onChange={(shield_mode) => patch({ shield_mode } as Partial<T>)} />
      </Rows>
    </ExpandRow>
  );
}

const ShieldControls: React.FC<{ channelId: string }> = ({ channelId }) => {
  const toggle = useChannelMutation({
    mutationFn: (active: boolean) => moderationApi.protection(channelId, 'shield', active),
    errorMessage: 'Shield Mode did not change.',
    onSuccess: (result) => showToast(describeProtection(result), result.errors.length ? 'error' : 'success'),
  });
  return (
    <Panel
      title="Shield Mode"
      description="Turn on Twitch's Shield Mode now, with the options you set on Twitch. It stays on until you turn it off."
      actions={(
        <>
          <button type="button" className="btn" disabled={toggle.isPending} onClick={() => toggle.mutate(false)}>
            <ShieldOff size={16} aria-hidden="true" /> Turn off
          </button>
          <button type="button" className="btn primary" disabled={toggle.isPending} onClick={() => toggle.mutate(true)}>
            <Shield size={16} aria-hidden="true" /> Turn on
          </button>
        </>
      )}
    />
  );
};

/* ── Page ───────────────────────────────────────────────────────────────── */

export const FiltersPage: React.FC<SectionProps> = ({ channelId, channel, role }) => {
  const settings = useSectionSettings<ModerationSettings>(channelId, 'moderation');
  const form = settings.form;
  const disabled = !settings.canWrite;
  const [notPermitted, setNotPermitted] = useState(false);
  useFeedEvents<{ state?: string }>(['bot.status'], (event) => {
    if (event.data.state === 'not_moderator') setNotPermitted(true);
  });
  const botIsModerator = channel.bot?.is_moderator ?? false;
  const problem = form ? moderationProblem(form) : null;

  const setFilter = (key: FilterMeta['key'], next: Record<string, unknown>) =>
    settings.updateForm((current) => ({ ...current, [key]: next }));

  return (
    <SectionPage
      title="Filters"
      description="Chat filters run on every message before commands. Moderators, the broadcaster and the bot itself are never filtered."
      query={settings.query}
    >
      {!settings.canWrite && <ReadOnlyNotice required={settings.writeRole} role={role} what="the filters" />}
      {(notPermitted || !botIsModerator) && (
        <div className={`tw-banner tw-banner--${notPermitted ? 'error' : 'warning'}`} role="status">
          <TriangleAlert aria-hidden="true" />
          <p>
            {notPermitted
              ? 'Twitch refused a moderation action. Until Acosmibot is a moderator with the right permissions, filtered messages stay in chat.'
              : 'Acosmibot is not a moderator here. It acts with your permissions where Twitch allows; make it a moderator from the overview for reliable moderation.'}
          </p>
        </div>
      )}
      {form && (
        <>
          <Panel
            flush
            title="Chat filters"
            description="Turns every filter and blocked term on or off at once. !filters on and !filters off do the same in chat."
            toggle={{ checked: form.enabled, disabled, onChange: (enabled) => settings.setForm({ enabled }) }}
          >
            <ExpandList>
              {FILTERS.map((meta) => (
                <FilterRow key={meta.key} meta={meta} value={form[meta.key] as unknown as AnyFilter} disabled={disabled}
                  summary={describeFilter(meta.key, form)}
                  onChange={(next) => setFilter(meta.key, next)}
                  rows={meta.key === 'links' && (
                    <Switch label="Treat bare domains as links" checked={form.links.block_bare_domains} disabled={disabled}
                      description="example.com without https:// counts as a link."
                      onChange={(block_bare_domains) => settings.updateForm((c) => ({ ...c, links: { ...c.links, block_bare_domains } }))} />
                  )}
                >
                  {meta.key === 'links' && (
                    <AllowlistEditor domains={form.links.allowlist} disabled={disabled}
                      onChange={(allowlist) => settings.updateForm((c) => ({ ...c, links: { ...c.links, allowlist } }))} />
                  )}
                </FilterRow>
              ))}
            </ExpandList>
          </Panel>

          <Panel
            title="What happens to a filtered message"
            description="Each filtered message is a strike against the chatter. The number of recent strikes picks the action."
          >
            <LadderEditor ladder={form.ladder} disabled={disabled} onChange={(ladder) => settings.setForm({ ladder })} />
            <div className="tw-block">
              <Rows>
                <DurationInput label="Forget strikes after" seconds={form.strike_window_s} min={60} max={86_400}
                  units={['m', 'h']} disabled={disabled} onChange={(strike_window_s) => settings.setForm({ strike_window_s })} />
                <DurationInput label="Post at most one warning every" seconds={form.warning_cooldown_s} min={0} max={3600}
                  units={['s', 'm']} disabled={disabled} help="0 posts a warning for every action."
                  onChange={(warning_cooldown_s) => settings.setForm({ warning_cooldown_s })} />
                <TemplateField
                  label="Warning message" value={form.warning_template} maxLength={LIMITS.warningChars} context="other"
                  contextVars={['user', 'reason']} field="moderation.warning_template" rows={2}
                  issues={settings.issuesFor('moderation.warning_template')} disabled={disabled}
                  help="Posted in chat after an action, except Twitch warnings, which Twitch shows itself. Leave empty to post nothing."
                  onChange={(warning_template) => settings.setForm({ warning_template })}
                />
              </Rows>
            </div>
          </Panel>

          <BlockedTerms channelId={channelId} enabled={form.blocked_terms_enabled} canEdit={settings.canWrite}
            onToggle={(blocked_terms_enabled) => settings.setForm({ blocked_terms_enabled })} />

          <Panel flush title="Protection" description="Slows chat down by itself when something unusual happens, then puts the previous chat settings back.">
            <ExpandList>
              <ProtectionRow
                title="Raid protection" value={form.raid_protection} disabled={disabled}
                summary={`Raids of ${form.raid_protection.min_viewers.toLocaleString()} or more`}
                description="Turns on followers-only mode when a large raid arrives."
                onChange={(raid_protection) => settings.setForm({ raid_protection })}
              >
                <NumberField label="Raids of at least" unit="viewers" min={1} max={1_000_000} value={form.raid_protection.min_viewers}
                  disabled={disabled}
                  onChange={(next) => settings.updateForm((c) => ({ ...c, raid_protection: { ...c.raid_protection, min_viewers: Math.round(next) } }))} />
              </ProtectionRow>
              <ProtectionRow
                title="Follow-bot protection" value={form.follow_bot_protection} disabled={disabled}
                summary={`Over ${form.follow_bot_protection.follows_per_minute.toLocaleString()} follows a minute`}
                description="Turns on followers-only mode when follows arrive faster than usual."
                onChange={(follow_bot_protection) => settings.setForm({ follow_bot_protection })}
              >
                <NumberField label="Follows in one minute, more than" min={5} max={10_000} value={form.follow_bot_protection.follows_per_minute}
                  disabled={disabled}
                  onChange={(next) => settings.updateForm((c) => ({ ...c, follow_bot_protection: { ...c.follow_bot_protection, follows_per_minute: Math.round(next) } }))} />
              </ProtectionRow>
            </ExpandList>
          </Panel>

          <ShieldControls channelId={channelId} />
        </>
      )}
      <SettingsSaveBar settings={settings} validationMessage={problem ?? undefined} />
    </SectionPage>
  );
};
