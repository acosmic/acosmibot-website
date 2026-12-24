/**
 * Giveaways (§11.4, §12.6): create giveaways, run one live (open, close, draw, reroll, cancel, back to
 * draft), watch the entry count and the winner's claim countdown, and set the chat messages. Draws happen
 * in the bot with a secure random generator; this page only asks for them.
 *
 * Eligibility (owner request): each giveaway carries its own rules (grouped editor, plain-language summary,
 * channel defaults and saved rule sets). The live card shows eligible / excluded / unknown counts, a
 * searchable entrant list with the reason for each status, and what to do when a rule cannot be checked.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Plus, RefreshCw } from 'lucide-react';
import { ConfirmDialog } from '@/components/ui';
import type { SectionProps } from '../types';
import { startAddChannel } from '../shared/auth';
import {
  EditorDrawer,
  EmptyState,
  ExpandList,
  ExpandRow,
  Field,
  FormGrid,
  NumberField,
  Pager,
  Panel,
  ReadOnlyNotice,
  RecordTable,
  RoleGate,
  Rows,
  SearchField,
  SectionPage,
  SettingsSaveBar,
  StatusChip,
  Switch,
  TabPanel,
  Tabs,
  TemplateField,
  When,
  formatDateTime,
  isTwitchApiError,
  tk,
  twitchErrorMessage,
  twitchRetry,
  useChannelMutation,
  useFeedEvents,
  useLevelLabel,
  useSectionSettings,
  type Column,
} from '../shared/ui';
import { giveawaysApi } from './api';
import { RulesEditor, RulesSummary } from './RulesEditor';
import {
  ACTION_LABEL,
  ENTRY_MODES,
  GIVEAWAY_LIMITS,
  RULE_LIMITS,
  STATUS_LABEL,
  TEMPLATE_MAX,
  VERDICT_LABEL,
  WINNER_LABEL,
  availableActions,
  blockingFixes,
  canDelete,
  canEdit,
  clock,
  defaultRules,
  describeDrawOdds,
  describeEntry,
  describeExclusions,
  draftFromGiveaway,
  emptyGiveawayDraft,
  explainVerdict,
  giveawayInput,
  giveawayProblem,
  isRunning,
  newRequestId,
  normalizeRules,
  presetsProblem,
  rulesOf,
  rulesProblem,
  sameGiveawayDraft,
  secondsLeft,
  statusTone,
  verdictTone,
  type EligibilityItem,
  type EligibilityPreset,
  type EntryMode,
  type Giveaway,
  type GiveawayAction,
  type GiveawayDraft,
  type GiveawaySettings,
  type GiveawayWinner,
  type VerdictStatus,
} from './model';
import './engagement.css';

type Editing = { kind: 'new' } | { kind: 'edit'; giveaway: Giveaway } | null;
type Confirm = { kind: 'cancel' | 'delete' | 'reset'; giveaway: Giveaway } | null;

const SUCCESS: Record<GiveawayAction, string> = {
  open: 'Giveaway opened', close: 'Entries closed', draw: 'Winner drawn', reroll: 'Rerolled', cancel: 'Giveaway cancelled',
  reset: 'Back to draft: entries cleared',
};
const STATUS_FILTERS: ReadonlyArray<{ value: '' | VerdictStatus; label: string }> = [
  { value: '', label: 'Everyone' }, { value: 'eligible', label: 'Eligible' }, { value: 'excluded', label: 'Excluded' },
  { value: 'unknown', label: 'Unknown' },
];

/** Ticks once a second while `active`, so claim countdowns stay current. */
const useNow = (active: boolean): number => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active]);
  return now;
};

export const GiveawaysPage: React.FC<SectionProps> = ({ channelId, role }) => {
  const queryClient = useQueryClient();
  const levelName = useLevelLabel();
  const settings = useSectionSettings<GiveawaySettings>(channelId, 'giveaways');
  const [tab, setTab] = useState<'giveaways' | 'settings'>('giveaways');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [entriesPage, setEntriesPage] = useState(0);
  const [editing, setEditing] = useState<Editing>(null);
  const [draft, setDraft] = useState<GiveawayDraft>(emptyGiveawayDraft());
  const [base, setBase] = useState<GiveawayDraft>(emptyGiveawayDraft());
  const [clientError, setClientError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [statusFilter, setStatusFilter] = useState<'' | VerdictStatus>('');
  const [search, setSearch] = useState('');
  const presets = settings.value?.eligibility_presets ?? [];

  const list = useQuery({
    queryKey: tk(channelId, 'giveaways'),
    queryFn: () => giveawaysApi.list(channelId),
    retry: twitchRetry,
  });
  const items = useMemo(() => list.data?.items ?? [], [list.data]);
  const fallback = items.find((item) => item.status === 'open' || item.status === 'closed') ?? items[0] ?? null;
  const selected = items.find((item) => item.id === selectedId) ?? fallback;

  const winners = useQuery({
    queryKey: tk(channelId, 'giveaways', selected?.id ?? 0, 'winners'),
    queryFn: () => giveawaysApi.winners(channelId, selected?.id ?? 0),
    enabled: selected !== null && selected.status !== 'draft',
    retry: twitchRetry,
  });
  const searchTerm = search.trim().replace(/^@/, '').slice(0, 25);
  const entries = useQuery({
    queryKey: tk(channelId, 'giveaways', selected?.id ?? 0, 'eligibility', entriesPage, statusFilter, searchTerm),
    queryFn: () => giveawaysApi.eligibility(channelId, selected?.id ?? 0, {
      offset: entriesPage * GIVEAWAY_LIMITS.entriesPageSize, limit: GIVEAWAY_LIMITS.entriesPageSize,
      status: statusFilter || null, search: searchTerm,
    }),
    enabled: selected !== null && selected.status !== 'draft' && selected.status !== 'cancelled',
    retry: twitchRetry,
    placeholderData: (previous) => previous,
  });
  const counts = entries.data?.counts ?? null;
  const fixes = blockingFixes(entries.data);
  const needsReconnect = (entries.data?.checks ?? []).some((check) => !check.available && check.reason === 'missing_grant')
    || (counts?.unknown_by_reason?.missing_grant ?? 0) > 0;
  const winnerRows = winners.data?.items ?? [];
  const pending = winnerRows.filter((winner) => winner.status === 'pending');
  const now = useNow(pending.length > 0);

  // Live updates: entry counts, status changes and claims arrive through the feed.
  useFeedEvents(['giveaway.'], () => { void queryClient.invalidateQueries({ queryKey: tk(channelId, 'giveaways') }); });

  const open = (giveaway: Giveaway | null) => {
    const next = giveaway
      ? draftFromGiveaway(giveaway)
      : emptyGiveawayDraft({
        keyword: settings.value?.default_keyword, claim_seconds: settings.value?.default_claim_seconds,
        rules: settings.value?.default_eligibility ?? defaultRules(),
      });
    setDraft(next);
    setBase(next);
    setClientError(null);
    save.reset();
    setEditing(giveaway ? { kind: 'edit', giveaway } : { kind: 'new' });
  };

  const save = useChannelMutation({
    mutationFn: (value: GiveawayDraft) => {
      const input = giveawayInput(value);
      return editing?.kind === 'edit'
        ? giveawaysApi.update(channelId, editing.giveaway.id, input)
        : giveawaysApi.create(channelId, input);
    },
    invalidate: [tk(channelId, 'giveaways')],
    successMessage: 'Giveaway saved',
    errorMessage: false,
    onSuccess: (data) => { setEditing(null); setSelectedId(data.giveaway.id); },
  });
  const run = useChannelMutation({
    // Draws and rerolls carry a request id: if the answer is lost and the request is sent again, the bot
    // returns the first result instead of drawing a second time.
    mutationFn: (vars: { giveaway: Giveaway; action: GiveawayAction; requestId?: string }) =>
      giveawaysApi.action(channelId, vars.giveaway.id, vars.action, undefined, vars.requestId),
    invalidate: [tk(channelId, 'giveaways')],
    successMessage: (_data, vars) => SUCCESS[vars.action],
    errorMessage: false,
    onSuccess: (_data, vars) => { if (vars.action === 'open' || vars.action === 'reset') setSelectedId(vars.giveaway.id); setConfirm(null); },
    onError: () => setConfirm(null),
  });
  const remove = useChannelMutation({
    mutationFn: (giveaway: Giveaway) => giveawaysApi.remove(channelId, giveaway.id),
    invalidate: [tk(channelId, 'giveaways')],
    successMessage: 'Giveaway deleted',
    errorMessage: 'Could not delete the giveaway.',
    onSuccess: () => { setConfirm(null); setEditing(null); setSelectedId(null); },
    onError: () => setConfirm(null),
  });
  const removeEntry = useChannelMutation({
    mutationFn: (vars: { giveaway: Giveaway; userId: string }) => giveawaysApi.removeEntry(channelId, vars.giveaway.id, vars.userId),
    invalidate: [tk(channelId, 'giveaways')],
    successMessage: (data) => (Number((data as { refunded?: number }).refunded) > 0 ? 'Entry removed and tickets refunded' : 'Entry removed'),
    errorMessage: 'Could not remove the entry.',
  });

  const submit = () => {
    const problem = giveawayProblem(draft);
    setClientError(problem);
    if (!problem) save.mutate(draft);
  };
  const serverError = save.error
    ? (isTwitchApiError(save.error, 'locked_field')
      ? twitchErrorMessage(save.error)
      : isTwitchApiError(save.error, 'limit_reached')
        ? 'There are too many unused draft giveaways. Delete some first.'
        : twitchErrorMessage(save.error))
    : null;

  const columns: Column<Giveaway>[] = [
    { key: 'title', header: 'Giveaway', primary: true, render: (giveaway) => giveaway.title },
    { key: 'status', header: 'Status', render: (giveaway) => <StatusChip tone={statusTone(giveaway.status)}>{STATUS_LABEL[giveaway.status]}</StatusChip> },
    { key: 'mode', header: 'Entry', hideOnMobile: true, render: (giveaway) => describeEntry(giveaway) },
    { key: 'entries', header: 'Entries', align: 'end', hideOnMobile: true, render: (giveaway) => giveaway.entry_count.toLocaleString('en-US') },
    { key: 'when', header: 'Created', hideOnMobile: true, render: (giveaway) => <When value={giveaway.created_at} /> },
  ];

  const busy = run.isPending;
  const askAction = (giveaway: Giveaway, action: GiveawayAction) => {
    if (action === 'cancel' || action === 'reset') setConfirm({ kind: action, giveaway });
    else run.mutate({ giveaway, action, requestId: action === 'draw' || action === 'reroll' ? newRequestId() : undefined });
  };
  const entrantColumns: Column<EligibilityItem>[] = selected ? [
    { key: 'name', header: 'Viewer', primary: true, render: (item) => item.display_name || item.login },
    { key: 'status', header: 'Status', render: (item) => <StatusChip tone={verdictTone(item.status)}>{VERDICT_LABEL[item.status]}</StatusChip> },
    {
      key: 'why', header: 'Why',
      render: (item) => (
        <span className="tw-en-note">
          {explainVerdict(item)}{!item.entered && item.status === 'excluded' ? ' (could not enter)' : ''}
          {item.fix && item.reason !== 'not_checked' && <span className="tw-en-fix">{item.fix}</span>}
        </span>
      ),
    },
    ...(selected.entry_mode === 'tickets'
      ? [{ key: 'tickets', header: 'Tickets', align: 'end' as const, hideOnMobile: true, render: (item: EligibilityItem) => item.tickets }]
      : []),
    {
      key: 'remove', header: 'Remove', hideHeader: true, align: 'end',
      render: (item) => ((selected.status === 'open' || selected.status === 'closed') && item.entered ? (
        <button
          type="button" className="btn" disabled={removeEntry.isPending}
          aria-label={`Remove ${item.display_name || item.login}`}
          onClick={() => removeEntry.mutate({ giveaway: selected, userId: item.user_id })}
        >
          Remove
        </button>
      ) : null),
    },
  ] : [];
  const entrantTotal = entries.data?.total ?? 0;
  const resetImpact = (giveaway: Giveaway): string => {
    const count = giveaway.id === selected?.id ? (counts?.total ?? giveaway.entry_count) : giveaway.entry_count;
    const entriesText = `${count.toLocaleString('en-US')} ${count === 1 ? 'entry is' : 'entries are'} cleared`;
    return giveaway.entry_mode === 'tickets'
      ? `${entriesText} and every ticket is refunded in full. Viewers enter again after you reopen it.`
      : `${entriesText}. Viewers enter again after you reopen it.`;
  };
  const runningHere = selected !== null && isRunning(selected, winnerRows);
  const isMainAction = (action: GiveawayAction) => action === 'draw' || action === 'open';
  const actionButton = (action: GiveawayAction) => selected && (
    <button
      key={action} type="button" className={`btn${isMainAction(action) ? ' primary' : ''}`}
      disabled={busy || (action === 'reroll' && pending.length === 0 && winnerRows.length === 0)}
      onClick={() => askAction(selected, action)}
    >
      {ACTION_LABEL[action]}
    </button>
  );

  return (
    <SectionPage
      title="Giveaways"
      description="Run a giveaway in chat. Viewers type a keyword, buy tickets with points, or are drawn from whoever is active. Winners get a short time to claim the prize by chatting."
      query={list}
      actions={(
        <button type="button" className="btn primary" onClick={() => open(null)}>
          <Plus size={16} aria-hidden="true" /> New giveaway
        </button>
      )}
    >
      <Tabs
        label="Giveaways sections" idPrefix="tw-giveaways"
        tabs={[{ id: 'giveaways', label: 'Giveaways', count: items.length }, { id: 'settings', label: 'Settings' }]}
        active={tab} onChange={(id) => setTab(id as 'giveaways' | 'settings')}
      />
      <TabPanel idPrefix="tw-giveaways" id="giveaways" active={tab}>
        <div className="tw-stack">
          {settings.value && !settings.value.enabled && (
            <p className="tw-readonly" role="status">Giveaways are turned off, so a giveaway cannot be opened until you turn them on in Settings.</p>
          )}
          {selected && (
            <Panel
              title={selected.title} tone={runningHere ? 'live' : 'default'}
              state={{ tone: statusTone(selected.status), label: STATUS_LABEL[selected.status] }}
              description={describeEntry(selected)}
              actions={(
                <>
                  {canDelete(selected.status) && pending.length === 0 && (
                    <button type="button" className="btn" onClick={() => setConfirm({ kind: 'delete', giveaway: selected })}>Delete</button>
                  )}
                  {canEdit(selected.status) && <button type="button" className="btn" onClick={() => open(selected)}>Edit</button>}
                  {availableActions(selected.status).filter((action) => !isMainAction(action)).map(actionButton)}
                  {availableActions(selected.status).filter(isMainAction).map(actionButton)}
                </>
              )}
            >
              {Boolean(run.error) && <p className="tw-field__error tw-note" role="alert">{twitchErrorMessage(run.error)}</p>}
              <dl className="tw-facts">
                <div><dt>{selected.entry_mode === 'active' ? 'In the draw' : 'Entrants'}</dt><dd>{(counts?.total ?? selected.entry_count).toLocaleString('en-US')}</dd></div>
                {counts && (
                  <>
                    <div><dt>Eligible</dt><dd>{counts.eligible.toLocaleString('en-US')}</dd></div>
                    <div><dt>Excluded</dt><dd>{counts.excluded.toLocaleString('en-US')}</dd></div>
                    {counts.unknown > 0 && <div><dt>Could not check</dt><dd>{counts.unknown.toLocaleString('en-US')}</dd></div>}
                  </>
                )}
                <div><dt>Winners to draw</dt><dd>{selected.winner_count}</dd></div>
                <div><dt>Time to claim</dt><dd>{selected.claim_seconds > 0 ? `${selected.claim_seconds} seconds` : 'No claim step'}</dd></div>
                {selected.subscriber_luck > 1 && <div><dt>Subscriber luck</dt><dd>{selected.subscriber_luck} times</dd></div>}
                {selected.auto_close_at && <div><dt>Closes</dt><dd>{formatDateTime(selected.auto_close_at)}</dd></div>}
              </dl>
              {fixes.length > 0 && (
                <div className="tw-banner tw-banner--error tw-en-gap" role="status">
                  <AlertTriangle aria-hidden="true" />
                  <div>
                    <p>Some entrants cannot be checked, so a draw stops instead of guessing.</p>
                    {fixes.map((fix) => <p key={fix}>{fix}</p>)}
                  </div>
                  {needsReconnect && (
                    <RoleGate min="broadcaster" role={role} fallback={<span className="tw-muted">Ask the broadcaster to reconnect.</span>}>
                      <button type="button" className="btn" onClick={() => startAddChannel(true)}>
                        <RefreshCw aria-hidden="true" size={16} /> Reconnect Acosmibot
                      </button>
                    </RoleGate>
                  )}
                </div>
              )}
              <div className="tw-en-gap">
                <RulesSummary
                  rules={rulesOf(selected)} levelName={levelName} timezone={selected.rules_snapshot?.timezone}
                  label={selected.rules_snapshot?.opened_at
                    ? `Who can win (locked since ${formatDateTime(selected.rules_snapshot.opened_at)})`
                    : 'Who can win'}
                  excluded={counts && counts.excluded > 0 ? describeExclusions(counts) : undefined}
                />
              </div>
            </Panel>
          )}
          <WinnersList winners={winnerRows} now={now} />
          {selected && selected.status !== 'draft' && selected.status !== 'cancelled' && (
            <Panel
              flush title={selected.entry_mode === 'active' ? 'In the draw' : 'Entrants'}
              description={entries.data && !entries.data.live && entries.data.evaluated_at
                ? `Checked at the last draw, ${formatDateTime(entries.data.evaluated_at)}.` : undefined}
            >
              <RecordTable
                rows={entries.data?.items ?? []}
                rowKey={(item) => item.user_id}
                caption="Giveaway entrants and whether they can win"
                columns={entrantColumns}
                toolbar={(
                  <div className="tw-toolbar">
                    <SearchField label="Find a viewer" value={search} maxLength={25} onChange={(value) => { setSearch(value); setEntriesPage(0); }} />
                    <Field label="Show" hideLabel>
                      {(control) => (
                        <select {...control} className="form-select" value={statusFilter}
                          onChange={(event) => { setStatusFilter(event.target.value as '' | VerdictStatus); setEntriesPage(0); }}>
                          {STATUS_FILTERS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                        </select>
                      )}
                    </Field>
                  </div>
                )}
                empty={(
                  <EmptyState
                    title={searchTerm || statusFilter ? 'Nobody matches' : selected.entry_mode === 'active' ? 'Drawn from active chatters' : 'No entries yet'}
                    description={searchTerm || statusFilter
                      ? 'Try another name or show everyone.'
                      : selected.entry_mode === 'active'
                        ? 'Nobody enters. When you draw, the pool is whoever chatted inside the active window and is eligible.'
                        : 'Entrants show up here a couple of seconds after viewers enter in chat.'}
                  />
                )}
                footer={entrantTotal > GIVEAWAY_LIMITS.entriesPageSize ? (
                  <Pager page={entriesPage} pageSize={GIVEAWAY_LIMITS.entriesPageSize} shown={entries.data?.items.length ?? 0}
                    total={entrantTotal} onPage={setEntriesPage} />
                ) : undefined}
              />
            </Panel>
          )}
          <Panel flush title="All giveaways">
            <RecordTable
              rows={items}
              rowKey={(giveaway) => giveaway.id}
              caption="All giveaways"
              columns={columns}
              onRowClick={(giveaway) => {
                run.reset();
                setSelectedId(giveaway.id);
                setEntriesPage(0);
                setSearch('');
                setStatusFilter('');
              }}
              rowLabel={(giveaway) => `Show ${giveaway.title}`}
              activeKey={selected?.id ?? null}
              empty={(
                <EmptyState
                  title="No giveaways yet"
                  description="Create one, open it, and viewers can start entering right away."
                  action={<button type="button" className="btn primary" onClick={() => open(null)}>New giveaway</button>}
                />
              )}
            />
          </Panel>
        </div>
      </TabPanel>
      <TabPanel idPrefix="tw-giveaways" id="settings" active={tab}>
        {settings.form && (
          <div className="tw-stack">
            {!settings.canWrite && <ReadOnlyNotice required={settings.writeRole} role={role} />}
            <Panel
              title="Giveaways" description="Turns the giveaway commands and chat entry on or off."
              toggle={{ checked: settings.form.enabled, disabled: !settings.canWrite, onChange: (enabled) => settings.setForm({ enabled }) }}
            >
              <Rows>
                <Field label="Usual keyword" help="Used by !giveaway open and by drafts without a keyword.">
                  {(control) => (
                    <input {...control} className="form-control" type="text" maxLength={GIVEAWAY_LIMITS.keywordMax}
                      value={settings.form?.default_keyword ?? ''} disabled={!settings.canWrite}
                      onChange={(event) => settings.setForm({ default_keyword: event.target.value.trim() })} />
                  )}
                </Field>
                <NumberField label="Usual time to claim" unit="seconds" help="Winners chat within this time to claim the prize. 0 claims it for them straight away."
                  min={0} max={GIVEAWAY_LIMITS.claimMax} value={settings.form.default_claim_seconds} disabled={!settings.canWrite}
                  onChange={(default_claim_seconds) => settings.setForm({ default_claim_seconds })} />
                <Switch
                  label="Draw again when a winner does not claim" description="After the claim time runs out, someone else is drawn automatically."
                  checked={settings.form.auto_reroll} disabled={!settings.canWrite}
                  onChange={(auto_reroll) => settings.setForm({ auto_reroll })}
                />
              </Rows>
            </Panel>
            <Panel title="Chat messages" description="What Acosmibot says at each step.">
              <Rows>
                {([
                  ['open_template', 'When a giveaway opens'],
                  ['close_template', 'When entries close'],
                  ['winner_template', 'When a winner is drawn'],
                  ['claimed_template', 'When the prize is claimed'],
                  ['expired_template', 'When a winner does not claim'],
                ] as const).map(([key, label]) => (
                  <TemplateField
                    key={key} label={label} value={settings.form?.[key] ?? ''} maxLength={TEMPLATE_MAX} context="other"
                    contextVars={['title', 'keyword', 'entries', 'winner', 'seconds']} field={`giveaways.${key}`}
                    issues={settings.issuesFor(`giveaways.${key}`)} disabled={!settings.canWrite} rows={2}
                    onChange={(value) => settings.setForm({ [key]: value })}
                  />
                ))}
              </Rows>
            </Panel>
            <Panel title="Rules for new giveaways" description="New giveaways, including ones opened with !giveaway open, start with these.">
              <RulesEditor
                channelId={channelId} levelName={levelName} disabled={!settings.canWrite}
                rules={normalizeRules(settings.form.default_eligibility)}
                onChange={(default_eligibility) => settings.setForm({ default_eligibility })}
              />
            </Panel>
            <PresetList
              channelId={channelId} levelName={levelName} disabled={!settings.canWrite}
              presets={settings.form.eligibility_presets ?? []}
              onChange={(eligibility_presets) => settings.setForm({ eligibility_presets })}
            />
          </div>
        )}
        <SettingsSaveBar settings={settings} validationMessage={settingsProblem(settings.form) ?? undefined} />
      </TabPanel>

      <EditorDrawer
        open={editing !== null}
        title={editing?.kind === 'edit' ? 'Edit giveaway' : 'New giveaway'}
        description={editing?.kind === 'edit' && editing.giveaway.status === 'open'
          ? 'This giveaway is open. The entry mode, ticket cost and rules are locked; use Back to draft to change the rules.'
          : 'A new giveaway starts as a draft. Its rules are locked when you open it.'}
        onClose={() => setEditing(null)}
        onSubmit={submit}
        submitting={save.isPending}
        error={clientError ?? serverError}
        dirty={!sameGiveawayDraft(draft, base)}
        submitLabel={editing?.kind === 'edit' ? 'Save giveaway' : 'Create draft'}
      >
        <GiveawayForm
          channelId={channelId} draft={draft} onChange={setDraft} levelName={levelName}
          locked={editing?.kind === 'edit' && editing.giveaway.status === 'open'}
          presets={editing?.kind === 'new' ? presets : []}
          defaults={settings.value?.default_eligibility ?? null}
        />
      </EditorDrawer>

      {confirm && (
        <ConfirmDialog
          kicker={confirm.kind === 'cancel' ? 'Cancel giveaway' : confirm.kind === 'reset' ? 'Back to draft' : 'Delete giveaway'}
          title={confirm.kind === 'cancel' ? `Cancel ${confirm.giveaway.title}?`
            : confirm.kind === 'reset' ? `Take ${confirm.giveaway.title} back to draft?` : `Delete ${confirm.giveaway.title}?`}
          confirmLabel={confirm.kind === 'cancel' ? 'Cancel giveaway' : confirm.kind === 'reset' ? 'Back to draft' : 'Delete giveaway'}
          pending={run.isPending || remove.isPending}
          onConfirm={() => (confirm.kind === 'delete'
            ? remove.mutate(confirm.giveaway)
            : run.mutate({ giveaway: confirm.giveaway, action: confirm.kind }))}
          onClose={() => setConfirm(null)}
        >
          <p>
            {confirm.kind === 'cancel'
              ? (confirm.giveaway.entry_mode === 'tickets'
                ? 'The giveaway ends without a winner and every ticket is refunded in full.'
                : 'The giveaway ends without a winner.')
              : confirm.kind === 'reset'
                ? `Entries close and the rules can be edited again. ${resetImpact(confirm.giveaway)}`
                : 'The giveaway, its entries and its winners are removed for good.'}
          </p>
        </ConfirmDialog>
      )}
    </SectionPage>
  );
};

const WinnersList: React.FC<{ winners: GiveawayWinner[]; now: number }> = ({ winners, now }) => {
  if (winners.length === 0) return null;
  return (
    <Panel flush title={winners.length === 1 ? 'Winner' : 'Winners'}>
      <RecordTable
        rows={winners}
        rowKey={(winner) => winner.id}
        caption="Winners"
        columns={[
          { key: 'name', header: 'Viewer', primary: true, render: (winner) => winner.display_name },
          {
            key: 'status', header: 'Prize',
            render: (winner) => {
              const left = winner.status === 'pending' ? secondsLeft(winner.claim_deadline, now) : null;
              return (
                <StatusChip tone={winner.status === 'claimed' ? 'active' : winner.status === 'pending' ? 'warning' : 'neutral'}>
                  {WINNER_LABEL[winner.status]}{left !== null ? ` ${clock(left)}` : ''}
                </StatusChip>
              );
            },
          },
          { key: 'odds', header: 'Drawn from', hideOnMobile: true, render: (winner) => describeDrawOdds(winner) },
          { key: 'draw', header: 'Round', align: 'end', hideOnMobile: true, render: (winner) => winner.draw_number },
        ]}
        empty={null}
      />
    </Panel>
  );
};

const settingsProblem = (form: GiveawaySettings | null | undefined): string | null => {
  if (!form) return null;
  const rules = rulesProblem(normalizeRules(form.default_eligibility));
  if (rules) return `Default rules: ${rules}`;
  return presetsProblem((form.eligibility_presets ?? []).map((preset) => ({ ...preset, rules: normalizeRules(preset.rules) })));
};

const PresetList: React.FC<{
  channelId: string; presets: EligibilityPreset[]; onChange: (presets: EligibilityPreset[]) => void;
  disabled: boolean; levelName: (value: number) => string;
}> = ({ channelId, presets, onChange, disabled, levelName }) => {
  const update = (index: number, patch: Partial<EligibilityPreset>) =>
    onChange(presets.map((preset, i) => (i === index ? { ...preset, ...patch } : preset)));
  // Sets have no id; stable keys keep the right one open when another is deleted.
  const keys = useRef<number[]>([]);
  const nextKey = useRef(0);
  const added = useRef(new Set<number>());
  while (keys.current.length < presets.length) keys.current.push(nextKey.current++);
  keys.current.length = presets.length;
  const nextName = (): string => {
    const taken = new Set(presets.map((preset) => preset.name.toLocaleLowerCase()));
    let n = presets.length + 1;
    while (taken.has(`rule set ${n}`)) n += 1;
    return `Rule set ${n}`;
  };
  return (
    <Panel
      flush title="Saved rule sets"
      description={`Pick one when you create a giveaway. Excluded accounts are saved with the set. Up to ${RULE_LIMITS.presetsMax}.`}
      actions={!disabled && (
        <button type="button" className="btn" disabled={presets.length >= RULE_LIMITS.presetsMax}
          onClick={() => { added.current.add(nextKey.current); keys.current.push(nextKey.current++); onChange([...presets, { name: nextName(), rules: defaultRules() }]); }}>
          <Plus size={16} aria-hidden="true" /> Add rule set
        </button>
      )}
    >
      {presets.length === 0 ? (
        <div className="tw-en-empty">
          <EmptyState title="No saved rule sets" description="Save the rules you use often, for example subscribers only or no repeat winners this month." />
        </div>
      ) : (
        <ExpandList>
          {presets.map((preset, index) => (
            <ExpandRow key={keys.current[index]} title={preset.name || 'Unnamed rule set'} defaultOpen={added.current.has(keys.current[index])}>
              <Field label="Name">
                {(control) => (
                  <input {...control} className="form-control" type="text" maxLength={RULE_LIMITS.presetNameMax} value={preset.name}
                    disabled={disabled} onChange={(event) => update(index, { name: event.target.value })} />
                )}
              </Field>
              <RulesEditor channelId={channelId} levelName={levelName} disabled={disabled}
                rules={normalizeRules(preset.rules)} onChange={(rules) => update(index, { rules })} />
              {!disabled && (
                <div className="tw-actions tw-en-gap">
                  <button type="button" className="btn"
                    onClick={() => { keys.current.splice(index, 1); onChange(presets.filter((_p, i) => i !== index)); }}>
                    Delete rule set
                  </button>
                </div>
              )}
            </ExpandRow>
          ))}
        </ExpandList>
      )}
    </Panel>
  );
};

const GiveawayForm: React.FC<{
  channelId: string; draft: GiveawayDraft; onChange: (draft: GiveawayDraft) => void; locked: boolean;
  presets: EligibilityPreset[]; defaults: GiveawaySettings['default_eligibility'] | null; levelName: (value: number) => string;
}> = ({ channelId, draft, onChange, locked, presets, defaults, levelName }) => {
  const set = (patch: Partial<GiveawayDraft>) => onChange({ ...draft, ...patch });
  const L = GIVEAWAY_LIMITS;
  const mode = ENTRY_MODES.find((item) => item.value === draft.entry_mode);
  return (
    <>
      <Field label="Title" help="Shown in chat and on the overlay.">
        {(control) => (
          <input {...control} className="form-control" type="text" maxLength={L.titleMax} value={draft.title}
            onChange={(event) => set({ title: event.target.value })} />
        )}
      </Field>
      <Field label="How viewers enter" help={mode?.help}>
        {(control) => (
          <select {...control} className="form-select" value={draft.entry_mode} disabled={locked}
            onChange={(event) => set({ entry_mode: event.target.value as EntryMode })}>
            {ENTRY_MODES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        )}
      </Field>
      {draft.entry_mode === 'keyword' && (
        <Field label="Keyword" optional help="One word. Viewers must type exactly this. Empty uses the default keyword.">
          {(control) => (
            <input {...control} className="form-control" type="text" maxLength={L.keywordMax} value={draft.keyword}
              onChange={(event) => set({ keyword: event.target.value })} />
          )}
        </Field>
      )}
      {draft.entry_mode === 'tickets' && (
        <FormGrid>
          <NumberField label="Points per ticket" min={1} max={L.ticketCostMax} value={draft.ticket_cost} disabled={locked}
            onChange={(ticket_cost) => set({ ticket_cost })} />
          <NumberField label="Most tickets per viewer" min={1} max={L.maxTicketsMax} value={draft.max_tickets}
            onChange={(max_tickets) => set({ max_tickets })} />
        </FormGrid>
      )}
      {draft.entry_mode === 'active' && (
        <NumberField label="Chatted in the last" unit="minutes" help="Everyone who did is in the draw."
          min={L.windowMin} max={L.windowMax} value={draft.active_window_minutes}
          onChange={(active_window_minutes) => set({ active_window_minutes })} />
      )}
      <FormGrid className="tw-en-three">
        <NumberField label="Winners" min={1} max={L.winnerCountMax} value={draft.winner_count}
          onChange={(winner_count) => set({ winner_count })} />
        <NumberField label="Time to claim" unit="seconds" help="0 skips claiming." min={0} max={L.claimMax} value={draft.claim_seconds}
          onChange={(claim_seconds) => set({ claim_seconds })} />
        <NumberField label="Subscriber luck" unit="times" help="1 is no bonus." min={L.luckMin} max={L.luckMax} step={0.5}
          value={draft.subscriber_luck} onChange={(subscriber_luck) => set({ subscriber_luck })} />
      </FormGrid>
      <Field label="Close entries automatically" optional help="Leave empty to close entries yourself. Within 7 days.">
        {(control) => (
          <input {...control} className="form-control tw-en-datetime" type="datetime-local" value={draft.auto_close_at}
            onChange={(event) => set({ auto_close_at: event.target.value })} />
        )}
      </Field>
      <h3 className="tw-en-title">Who can enter</h3>
      {locked && (
        <p className="tw-muted tw-note" role="status">The rules are locked while the giveaway is open. Use Back to draft to change them.</p>
      )}
      {!locked && presets.length > 0 && (
        <Field label="Start from" help="Copies the rules of a saved rule set. You can still change them below.">
          {(control) => (
            <select {...control} className="form-select" value=""
              onChange={(event) => {
                const value = event.target.value;
                if (value === '__defaults') set({ rules: normalizeRules(defaults ?? defaultRules()) });
                else {
                  const preset = presets.find((item) => item.name === value);
                  if (preset) set({ rules: normalizeRules(preset.rules) });
                }
              }}>
              <option value="" disabled>Choose a rule set</option>
              <option value="__defaults">Channel defaults</option>
              {presets.map((preset) => <option key={preset.name} value={preset.name}>{preset.name}</option>)}
            </select>
          )}
        </Field>
      )}
      <RulesEditor channelId={channelId} rules={draft.rules} onChange={(rules) => set({ rules })} disabled={locked} levelName={levelName} />
    </>
  );
};
