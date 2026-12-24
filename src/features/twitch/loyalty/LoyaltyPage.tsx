/**
 * Loyalty (§11.4, §12.4): the viewer editor (search, sort, balance edits,
 * exclusions, recent ledger), the channel reset, and the loyalty settings.
 *
 * Balance edits never compute a new balance in the browser: "Set to" sends the
 * target and "Add or remove" a signed change; the API applies either one
 * atomically against concurrent accrual and records it in the ledger.
 */
import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RotateCcw, UserX } from 'lucide-react';
import type { SectionProps } from '../types';
import {
  ConfirmTypeDialog,
  DayLog,
  EditorDrawer,
  EmptyState,
  Field,
  NumberField,
  Pager,
  Panel,
  PublicLink,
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
  UserLookupInput,
  When,
  combineQueries,
  formatNumber,
  hasRole,
  isTwitchApiError,
  isValidLogin,
  normalizeLogin,
  tk,
  twitchErrorMessage,
  twitchRetry,
  useChannelMutation,
  useSectionSettings,
  type Column,
  type SectionSettings,
} from '../shared/ui';
import { loyaltyApi } from './api';
import {
  LOYALTY_LIMITS,
  LOYALTY_NUMBER_BOUNDS,
  VIEWER_SORTS,
  balancePatch,
  fieldLabel,
  formatWatchMinutes,
  loyaltySettingsProblem,
  normalizeViewerSearch,
  previewBalance,
  reasonLabel,
  viewerQuery,
  type BalanceMode,
  type LoyaltySettings,
  type Viewer,
  type ViewerSort,
} from './model';
import './loyalty.css';

type Tab = 'viewers' | 'settings';

/* ── Viewer drawer ──────────────────────────────────────────────────────── */

const ViewerDrawer: React.FC<{
  channelId: string;
  viewer: Viewer;
  canEdit: boolean;
  role: SectionProps['role'];
  currency: string;
  onClose: () => void;
}> = ({ channelId, viewer, canEdit, role, currency, onClose }) => {
  const [mode, setMode] = useState<BalanceMode>('add');
  const [amount, setAmount] = useState('');
  // Null until touched: the list row can be older than the viewer loaded below, and must not undo a newer change.
  const [excludedEdit, setExcluded] = useState<boolean | null>(null);
  const [clientError, setClientError] = useState<string | null>(null);

  const fresh = useQuery({
    queryKey: tk(channelId, 'loyalty', 'viewer', viewer.user_id),
    queryFn: () => loyaltyApi.viewer(channelId, viewer.user_id),
    retry: twitchRetry,
  });
  const ledger = useQuery({
    queryKey: tk(channelId, 'loyalty', 'ledger', viewer.user_id),
    queryFn: () => loyaltyApi.transactions(channelId, viewer.user_id),
    retry: twitchRetry,
  });
  const current = fresh.data?.viewer ?? viewer;
  const excluded = excludedEdit ?? current.excluded;

  const save = useChannelMutation({
    mutationFn: (body: { points?: number; points_delta?: number; excluded?: boolean }) =>
      loyaltyApi.patchViewer(channelId, viewer.user_id, body),
    invalidate: [tk(channelId, 'loyalty')],
    successMessage: (result) => `${result.viewer.display_name || result.viewer.login} now has ${formatNumber(result.viewer.points)} ${currency}.`,
    errorMessage: false,
    onSuccess: () => onClose(),
  });

  const patch = amount.trim() ? balancePatch(mode, amount) : null;
  const dirty = Boolean(amount.trim()) || excluded !== current.excluded;

  const submit = () => {
    const body: { points?: number; points_delta?: number; excluded?: boolean } = {};
    if (patch) {
      if ('problem' in patch) {
        setClientError(patch.problem);
        return;
      }
      Object.assign(body, patch);
    }
    if (excluded !== current.excluded) body.excluded = excluded;
    if (!Object.keys(body).length) {
      setClientError('Nothing to change yet.');
      return;
    }
    setClientError(null);
    save.mutate(body);
  };

  return (
    <EditorDrawer
      open
      title={current.display_name || current.login}
      description={`twitch.tv/${current.login}`}
      onClose={onClose}
      onSubmit={canEdit ? submit : onClose}
      submitting={save.isPending}
      error={clientError ?? (save.error ? twitchErrorMessage(save.error) : null)}
      dirty={canEdit && dirty}
      submitLabel={canEdit ? 'Save changes' : 'Close'}
    >
      <dl className="tw-facts tw-loyalty-facts">
        <div><dt>Balance</dt><dd>{formatNumber(current.points)} {currency}</dd></div>
        <div><dt>Watch time</dt><dd>{formatWatchMinutes(current.watch_minutes)}</dd></div>
        <div><dt>Messages</dt><dd>{formatNumber(current.message_count)}</dd></div>
        <div><dt>Last seen</dt><dd><When value={current.last_seen_at} as="relative" empty="Never" /></dd></div>
      </dl>

      {canEdit ? (
        <>
          <fieldset className="tw-loyalty-balance">
            <legend className="form-label">Change the balance</legend>
            <div className="tw-loyalty-segment" role="radiogroup" aria-label="How to change the balance">
              {(['add', 'set'] as const).map((value) => (
                <label key={value} className={`tw-loyalty-segment__option${mode === value ? ' is-selected' : ''}`}>
                  <input type="radio" name={`tw-balance-mode-${viewer.user_id}`} value={value} checked={mode === value}
                    onChange={() => { setMode(value); setClientError(null); }} />
                  {value === 'add' ? 'Add or remove' : 'Set to'}
                </label>
              ))}
            </div>
            <Field
              label={mode === 'add' ? 'Amount' : 'New balance'}
              help={patch && !('problem' in patch)
                ? `Leaves about ${formatNumber(previewBalance(current.points, patch))} ${currency}; accrual that lands at the same moment is kept.`
                : mode === 'add' ? 'For example 500, or -200 to take points away. Balances never go below 0.' : 'A whole number, 0 or more.'}
            >
              {(control) => (
                <input {...control} className="form-control tw-short" inputMode="numeric" autoComplete="off" value={amount}
                  placeholder={mode === 'add' ? '+500' : String(current.points)}
                  onChange={(event) => { setAmount(event.target.value); setClientError(null); }} />
              )}
            </Field>
          </fieldset>
          <Switch
            label="Exclude from points"
            description="Excluded viewers keep their balance but earn nothing more, get no bonuses, cannot receive !give and never appear on leaderboards."
            checked={excluded}
            onChange={setExcluded}
          />
        </>
      ) : (
        <ReadOnlyNotice required="editor" role={role} what="this viewer" />
      )}

      <section aria-labelledby={`tw-ledger-${viewer.user_id}`} className="tw-loyalty-ledger">
        <h3 id={`tw-ledger-${viewer.user_id}`} className="tw-subhead tw-note">Recent changes</h3>
        {ledger.isLoadingError ? (
          <div className="tw-inline-failed" role="alert">
            <span>The history didn't load.</span>
            <button type="button" className="btn" onClick={() => void ledger.refetch()}>Retry</button>
          </div>
        ) : (
          <DayLog compact label="Recent changes" items={ledger.data?.items ?? []} itemKey={(row) => row.id} at={(row) => row.created_at}
            empty={<p className="tw-muted">{ledger.isPending ? 'Loading…' : 'No changes in the last 30 days besides points for watching.'}</p>}
            render={(row) => (
              <div className="tw-log__what tw-loyalty-change">
                <span>{reasonLabel(row.reason)}</span>
                <span className={`tw-loyalty-delta${row.delta < 0 ? ' is-negative' : ''}`}>{row.delta > 0 ? '+' : ''}{formatNumber(row.delta)}</span>
              </div>
            )} />
        )}
      </section>
    </EditorDrawer>
  );
};

/* ── Settings tab ───────────────────────────────────────────────────────── */

/** A number from the settings, with its limits and server-side issues. */
const Setting: React.FC<{
  settings: SectionSettings<LoyaltySettings>;
  field: keyof LoyaltySettings;
  unit?: string;
  help?: string;
}> = ({ settings, field, unit, help }) => {
  const bounds = LOYALTY_NUMBER_BOUNDS[field as string];
  const form = settings.form;
  if (!form || !bounds) return null;
  return (
    <NumberField label={fieldLabel(String(field))} help={help} unit={unit} error={settings.issuesFor(`loyalty.${String(field)}`)[0]}
      min={bounds.min} max={bounds.max} step={bounds.step} value={form[field] as number} disabled={!settings.canWrite}
      onChange={(value) => settings.setForm({ [field]: value } as Partial<LoyaltySettings>)} />
  );
};

const LoyaltySettingsForm: React.FC<{
  settings: SectionSettings<LoyaltySettings>; role: SectionProps['role']; login: string; resetting: boolean; onReset: () => void;
}> = ({ settings, role, login, resetting, onReset }) => {
  const form = settings.form;
  if (!form) return null;
  const disabled = !settings.canWrite;
  const set = (patch: Partial<LoyaltySettings>) => settings.setForm(patch);
  const currency = form.currency_name.trim() || 'points';
  return (
    <div className="tw-stack">
      {disabled && <ReadOnlyNotice required={settings.writeRole} role={role} />}
      <Panel
        title="Loyalty points"
        description="Viewers earn points while you are live and spend them on games, the store, giveaway tickets and command costs."
        toggle={{ checked: form.enabled, disabled, onChange: (enabled) => set({ enabled }) }}
      >
        <Rows>
          <Field label="What points are called" help="Shown in chat, for example “gems”." error={settings.issuesFor('loyalty.currency_name')[0]}>
            {(control) => (
              <input {...control} className="form-control tw-loyalty-currency" maxLength={20} value={form.currency_name} disabled={disabled}
                onChange={(event) => set({ currency_name: event.target.value })} />
            )}
          </Field>
          <Setting settings={settings} field="starting_points" unit={currency} help="Given once to each new viewer." />
        </Rows>
      </Panel>

      <Panel title="Earning by watching">
        <Rows>
          <Setting settings={settings} field="interval_minutes" unit="minutes" help="How often points are paid out." />
          <Setting settings={settings} field="points_per_interval" unit={currency} help="Paid to every viewer present, including lurkers if you count them." />
          <Setting settings={settings} field="active_bonus" unit={currency} help="Extra on top for viewers who chatted recently." />
          <Setting settings={settings} field="active_window_minutes" unit="minutes" help="How long after a message a viewer still counts as recent." />
          <Setting settings={settings} field="subscriber_multiplier" unit="times" help="Multiplies what subscribers earn." />
          <Setting settings={settings} field="vip_multiplier" unit="times" help="Multiplies what VIPs earn. The higher multiplier wins." />
          <Switch label="Count lurkers" description="Pays viewers who never chat too. Uses Twitch's chatter list, which needs Acosmibot to be a moderator."
            checked={form.include_lurkers} onChange={(include_lurkers) => set({ include_lurkers })} disabled={disabled} />
          <Switch label="Earn while offline" description="Pays the amount below when you are not live. Watch time only counts while live."
            checked={form.offline_accrual} onChange={(offline_accrual) => set({ offline_accrual })} disabled={disabled} />
          {form.offline_accrual && <Setting settings={settings} field="offline_points_per_interval" unit={currency} help="The active bonus is added to this." />}
        </Rows>
      </Panel>

      <Panel title="Event bonuses" description="One-off thanks when something happens on stream. 0 gives nothing.">
        <Rows>
          <Setting settings={settings} field="bonus_follow" unit={currency} help="Once per viewer." />
          <Setting settings={settings} field="bonus_sub" unit={currency} help="To a new subscriber, resubscriber or gift recipient." />
          <Setting settings={settings} field="bonus_gift_per_sub" unit={currency} help="To the gifter, for each gifted sub." />
          <Setting settings={settings} field="bonus_cheer_per_100_bits" unit={currency} help="For every 100 bits cheered." />
          <Setting settings={settings} field="bonus_raid_per_viewer" unit={currency} help="To the raiding streamer for each viewer they bring, at most 10,000 in total." />
        </Rows>
      </Panel>

      <Panel title="Sharing and rules">
        <Rows>
          <Switch label="Let viewers send points with !give" checked={form.give_enabled} onChange={(give_enabled) => set({ give_enabled })} disabled={disabled} />
          {form.give_enabled && <Setting settings={settings} field="give_min" unit={currency} help="The least a viewer can send." />}
          {form.give_enabled && <Setting settings={settings} field="give_tax_percent" unit="%" help="Kept back from each gift." />}
          <Switch label="Leave out the broadcaster" checked={form.exclude_broadcaster}
            onChange={(exclude_broadcaster) => set({ exclude_broadcaster })} disabled={disabled} />
          <Switch label="Leave out known bots" description="Nightbot, StreamElements and other common bots. Acosmibot itself never earns."
            checked={form.exclude_known_bots} onChange={(exclude_known_bots) => set({ exclude_known_bots })} disabled={disabled} />
          <Setting settings={settings} field="auto_regular_watch_minutes" unit="minutes"
            help="Viewers become regulars after watching this long. 0 turns it off." />
          <Switch label="Public leaderboard" description="Shows the top viewers by points and watch time on your public channel page."
            checked={form.leaderboard_public} onChange={(leaderboard_public) => set({ leaderboard_public })} disabled={disabled} />
        </Rows>
        {settings.value?.enabled && settings.value?.leaderboard_public && (
          <p className="tw-loyalty-link"><PublicLink to={`/t/${encodeURIComponent(login)}/leaderboard`}>Open the leaderboard</PublicLink></p>
        )}
      </Panel>

      <RoleGate min="broadcaster" role={role}>
        <Panel tone="danger" title="Start over" description={`Sets every viewer's ${settings.value?.currency_name || 'points'} back to 0. This cannot be undone.`}
          actions={(
            <button type="button" className="btn" onClick={onReset} disabled={resetting}>
              <RotateCcw size={16} aria-hidden="true" /> Reset all balances
            </button>
          )} />
      </RoleGate>
      <SettingsSaveBar settings={settings} validationMessage={loyaltySettingsProblem(form) ?? undefined} />
    </div>
  );
};

/* ── Page ───────────────────────────────────────────────────────────────── */

export const LoyaltyPage: React.FC<SectionProps> = ({ channelId, channel, role }) => {
  const settings = useSectionSettings<LoyaltySettings>(channelId, 'loyalty');
  const [tab, setTab] = useState<Tab>('viewers');
  const [searchText, setSearchText] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<ViewerSort>('points');
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<Viewer | null>(null);
  const [excludeLogin, setExcludeLogin] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const isEditor = hasRole(role, 'editor');
  const currency = settings.value?.currency_name || 'points';

  const list = useQuery({
    queryKey: tk(channelId, 'loyalty', 'viewers', search, sort, page),
    queryFn: () => loyaltyApi.viewers(channelId, viewerQuery(search, sort, page)),
    retry: twitchRetry,
    placeholderData: (previous) => previous,
  });
  const viewers = list.data?.items ?? [];
  const total = list.data?.total ?? 0;

  const exclude = useChannelMutation({
    mutationFn: (login: string) => loyaltyApi.exclude(channelId, login, true),
    invalidate: [tk(channelId, 'loyalty')],
    successMessage: (result) => `${result.viewer.display_name || result.viewer.login} is excluded from points.`,
    errorMessage: false,
    onSuccess: () => setExcludeLogin(''),
  });
  const reset = useChannelMutation({
    mutationFn: () => loyaltyApi.reset(channelId),
    invalidate: [tk(channelId, 'loyalty')],
    successMessage: (result) => `Reset ${formatNumber(result.reset)} balances to 0.`,
    errorMessage: 'Could not reset the balances.',
    onSuccess: () => setConfirmReset(false),
    onError: () => setConfirmReset(false),
  });

  const searchProblem = searchText.trim() && normalizeViewerSearch(searchText) === null
    ? 'Search by Twitch username: letters, numbers and underscores.' : null;
  const excludeError = exclude.error
    ? (isTwitchApiError(exclude.error, 'not_found') ? 'No Twitch account has that username.' : twitchErrorMessage(exclude.error))
    : null;

  const columns: Column<Viewer>[] = [
    {
      key: 'viewer', header: 'Viewer', primary: true,
      render: (viewer) => (
        <>
          {viewer.display_name || viewer.login}
          {viewer.display_name && viewer.display_name.toLowerCase() !== viewer.login && <> <small className="tw-muted">{viewer.login}</small></>}
        </>
      ),
    },
    { key: 'points', header: currency.charAt(0).toUpperCase() + currency.slice(1), align: 'end', render: (viewer) => formatNumber(viewer.points) },
    { key: 'watch', header: 'Watch time', align: 'end', render: (viewer) => formatWatchMinutes(viewer.watch_minutes) },
    { key: 'messages', header: 'Messages', align: 'end', hideOnMobile: true, render: (viewer) => formatNumber(viewer.message_count) },
    { key: 'seen', header: 'Last seen', hideOnMobile: true, render: (viewer) => <When value={viewer.last_seen_at} as="relative" empty="Never" /> },
    { key: 'status', header: 'Status', hideHeader: true,
      render: (viewer) => (viewer.excluded ? <StatusChip tone="neutral">Excluded</StatusChip> : null) },
  ];

  return (
    <SectionPage
      title="Loyalty"
      description={`Points viewers earn in ${channel.display_name}'s chat. Viewers check them with !points and !top and send them with !give.`}
      query={combineQueries(list, settings.query)}
    >
      {settings.value && !settings.value.enabled && (
        <p className="tw-readonly" role="note">Loyalty points are turned off, so nobody is earning right now. Turn them on in Settings.</p>
      )}
      <Tabs
        label="Loyalty sections" idPrefix="tw-loyalty"
        tabs={[{ id: 'viewers', label: 'Viewers', count: total }, { id: 'settings', label: 'Settings' }]}
        active={tab} onChange={(id) => setTab(id as Tab)}
      />
      <TabPanel idPrefix="tw-loyalty" id="viewers" active={tab}>
        <div className="tw-stack">
          <RecordTable
            rows={viewers} columns={columns} rowKey={(viewer) => viewer.user_id} caption="Viewers"
            onRowClick={setOpen} rowLabel={(viewer) => `Open ${viewer.display_name || viewer.login}`}
            activeKey={open?.user_id ?? null}
            toolbar={(
              <form
                className="tw-toolbar" role="search"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (searchProblem) return;
                  setSearch(normalizeViewerSearch(searchText) ?? '');
                  setPage(0);
                }}
              >
                <SearchField label="Search viewers" placeholder="Username starts with…" maxLength={LOYALTY_LIMITS.searchMax + 1}
                  value={searchText} onChange={setSearchText} />
                <button type="submit" className="btn">Search</button>
                {search && <button type="button" className="btn" onClick={() => { setSearchText(''); setSearch(''); setPage(0); }}>Clear</button>}
                <Field label="Sort viewers" hideLabel>
                  {(control) => (
                    <select {...control} className="form-select" value={sort}
                      onChange={(event) => { setSort(event.target.value as ViewerSort); setPage(0); }}>
                      {VIEWER_SORTS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select>
                  )}
                </Field>
                {searchProblem && <p className="tw-field__error tw-full" role="alert">{searchProblem}</p>}
              </form>
            )}
            footer={total > LOYALTY_LIMITS.pageSize ? (
              <Pager page={page} pageSize={LOYALTY_LIMITS.pageSize} shown={viewers.length} total={total} onPage={setPage} />
            ) : undefined}
            empty={search ? (
              <EmptyState title="No viewers match" description="No viewer of this channel has a username starting with that." />
            ) : (
              <EmptyState title="No viewers yet" description="Viewers appear here after their first payout or chat message while loyalty is on." />
            )}
          />
          <RoleGate min="editor" role={role}>
            <Panel title="Exclude someone" description="Stops a bot or an alt account from earning points, even if it has never chatted here.">
              <form className="tw-toolbar" onSubmit={(event) => {
                event.preventDefault();
                const login = normalizeLogin(excludeLogin);
                if (isValidLogin(login)) exclude.mutate(login);
              }}>
                <UserLookupInput value={excludeLogin} onChange={setExcludeLogin} label="Twitch username"
                  onSubmit={(login) => exclude.mutate(login)} disabled={exclude.isPending} />
                <button type="submit" className="btn" disabled={!isValidLogin(excludeLogin) || exclude.isPending} aria-busy={exclude.isPending}>
                  <UserX size={16} aria-hidden="true" /> Exclude
                </button>
              </form>
              {excludeError && <p className="tw-field__error" role="alert">{excludeError}</p>}
            </Panel>
          </RoleGate>
        </div>
      </TabPanel>
      <TabPanel idPrefix="tw-loyalty" id="settings" active={tab}>
        <LoyaltySettingsForm settings={settings} role={role} login={channel.login} resetting={reset.isPending} onReset={() => setConfirmReset(true)} />
      </TabPanel>

      {open && (
        <ViewerDrawer key={open.user_id} channelId={channelId} viewer={open} canEdit={isEditor} role={role} currency={currency}
          onClose={() => setOpen(null)} />
      )}

      {confirmReset && (
        <ConfirmTypeDialog
          kicker="Reset loyalty"
          title={`Reset every ${currency} balance to 0?`}
          word="RESET"
          confirmLabel="Reset balances"
          pending={reset.isPending}
          onConfirm={() => reset.mutate()}
          onClose={() => setConfirmReset(false)}
        >
          <p>Every viewer of {channel.display_name} goes back to 0 {currency}. Watch time, exclusions and the store stay as they are. This cannot be undone.</p>
        </ConfirmTypeDialog>
      )}
    </SectionPage>
  );
};
