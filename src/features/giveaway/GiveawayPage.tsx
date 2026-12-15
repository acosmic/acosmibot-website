import { SavedChannel, SavedSettings } from '@/features/setup/SavedSettings';
import { roleStyle } from '@/components/ui/RoleName';
import { Guide, step, toggle, RoleNames, useDestination } from '@/features/setup/Guide';
import React, { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Calendar, Clock, Ticket } from 'lucide-react';
import { InlineIcon } from '@/components/ui/InlineIcon';
import { useGiveawayConfig } from './useGiveawayConfig';
import { RecentGiveaways } from './RecentGiveaways';
import { useQuery } from '@tanstack/react-query';
import { RoleMultiSelect, LoadingSpinner, CollapsibleSection, NumberInput, LoadFailed } from '@/components/ui';
import { useDirtyState } from '@/hooks/useDirtyState';
import { giveawayApi } from '@/api/giveaway';
import { useGuildRoles } from '@/hooks/useGuildRoles';

export const GiveawayPage: React.FC = () => {
  const { guildId } = useParams<{ guildId: string }>();
  const { data, isLoading, save, isSaving } = useGiveawayConfig(guildId!);
  const { form, setForm, isDirty, resetForm, review } = useDirtyState(data);
  const { destination } = useDestination(guildId!, form?.enabled);
  const { data: availableRoles } = useGuildRoles(guildId!);

  // Role multiplier add state
  const [roleMulRoleId, setRoleMulRoleId] = useState('');
  const [roleMulValue, setRoleMulValue] = useState(2);

  // Banned user input state
  const [bannedUserInput, setBannedUserInput] = useState('');

  // Live giveaways
  const { data: activeGiveaways, refetch: refetchActive } = useQuery({
    queryKey: ['giveaways', guildId, 'active'],
    queryFn: () => giveawayApi.getActiveGiveaways(guildId!),
    enabled: !!guildId,
  });
  const { data: recentGiveaways } = useQuery({
    queryKey: ['giveaways', guildId, 'recent'],
    queryFn: () => giveawayApi.getRecentGiveaways(guildId!),
    enabled: !!guildId,
  });

  if (isLoading) return <LoadingSpinner />;
  if (!form || !data) return <LoadFailed title="Giveaway settings didn't load" />;

  const addRoleMultiplier = () => {
    if (!roleMulRoleId) return;
    if (roleMulValue < 2 || roleMulValue > 10) return;
    setForm({ roleMultipliers: { ...form.roleMultipliers, [roleMulRoleId]: roleMulValue } });
    setRoleMulRoleId('');
    setRoleMulValue(2);
  };

  const removeRoleMultiplier = (roleId: string) => {
    const next = { ...form.roleMultipliers };
    delete next[roleId];
    setForm({ roleMultipliers: next });
  };

  const addBannedUser = () => {
    const id = bannedUserInput.trim();
    if (!/^\d{17,20}$/.test(id)) return;
    if (form.bannedUserIds.includes(id)) return;
    setForm({ bannedUserIds: [...form.bannedUserIds, id] });
    setBannedUserInput('');
  };

  const cancelGiveaway = async (giveawayId: number) => {
    if (!confirm('Cancel this giveaway? This cannot be undone.')) return;
    await giveawayApi.cancelGiveaway(guildId!, giveawayId);
    refetchActive();
  };

  const formatTimeLeft = (ms: number) => {
    const s = Math.floor(ms / 1000);
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (d > 0) return `${d}d ${h}h`;
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m`;
  };

  const roleName = (id: string) => availableRoles?.find((r) => r.id === id)?.name ?? `Role ${id}`;

  return (
    <div className="feature-page">
      <div className="page-header text-start mt-0 mb-4">
        <h1>Giveaway Settings</h1>
        <p>Configure how giveaways work in your server.</p>
      </div>

      <Guide
        onDiscard={() => {
          resetForm();
          setRoleMulRoleId('');
          setRoleMulValue(2);
          setBannedUserInput('');
        }}
        review={review}
        name="Giveaway defaults"
        summary={data.defaultEmoji + ' · ' + (data.dmWinner ? 'Message winners privately' : 'No winner DMs')}
        overview={<SavedSettings items={[
          ['Winner log', <SavedChannel id={data.winnerLogChannelId} />],
          ['Event log', <SavedChannel id={data.eventLogChannelId} />],
          ['Server boost bonus', data.boosterMultiplierEnabled ? data.boosterMultiplier + '× entries' : false],
          ['Recent winners', data.recentWinnerLockoutCount ? 'Skip last ' + data.recentWinnerLockoutCount : 'Eligible'],
          ['Minimum account age', data.minAccountAgeDays + ' days'],
          ['Time in server', data.minServerJoinDays + ' days'],
          ['Required roles', <RoleNames ids={data.requiredRoleIds} />],
          ['Excluded roles', <RoleNames ids={data.excludedRoleIds} />],
          ['Entry bonuses', Object.entries(data.roleMultipliers).length
            ? Object.entries(data.roleMultipliers).map(([id, n]) => <div key={id}><RoleNames ids={[id]} /> · {n}×</div>) : 'None'],
          ['Blocked members', data.bannedUserIds.length],
        ]} />}
        finish="Save defaults"
        busy={isSaving}
        unchanged={!isDirty}
        onApply={() => save(form)}
        state={data.enabled ? 'On' : 'Off'}
        steps={[
          toggle(
            'Allow giveaways?',
            'These defaults apply to giveaways. Start each event separately in Discord.',
            form.enabled,
            (enabled) => setForm({ enabled }),
          ),
          step(
            'How should giveaways work?',
            'Skip winners from the last few giveaways. Use 0 to let everyone try again.',
            form.defaultEmoji + (form.dmWinner ? ' · DM winners' : ' · No DM'),
            <>
              {' '}
              <div className="guide-timers">
                <div>
                  <label htmlFor="entry-emoji" className="form-label mb-2 d-block">Entry emoji</label>
                  <input
                    type="text"
                    className="form-control"
                    id="entry-emoji" value={form.defaultEmoji}
                    onChange={(e) => setForm({ defaultEmoji: e.target.value || '🎉' })}
                    maxLength={8}
                  />
                </div>
                <div>
                  <label htmlFor="entry-lockout" className="form-label mb-2 d-block">Giveaways to skip</label>
                  <NumberInput
                    className="form-control"
                    id="entry-lockout" value={form.recentWinnerLockoutCount}
                    min={0}
                    onValueChange={(value) => setForm({ recentWinnerLockoutCount: Math.trunc(value) })}
                  />
                </div>
                <div className="d-flex align-items-end">
                  <div className="form-check form-switch">
                    <input
                      className="form-check-input"
                      type="checkbox"
                      role="switch"
                      id="dmWinner"
                      checked={form.dmWinner}
                      onChange={(e) => setForm({ dmWinner: e.target.checked })}
                    />
                    <label className="form-check-label" htmlFor="dmWinner">
                      DM winners
                    </label>
                  </div>
                </div>
              </div>
            </>,
          ),
          destination(
            form.winnerLogChannelId,
            (winnerLogChannelId) => setForm({ winnerLogChannelId }),
            'Where should winners be logged?',
            'No winner log',
            false,
          ),
          destination(
            form.eventLogChannelId,
            (eventLogChannelId) => setForm({ eventLogChannelId }),
            'Where should event updates go?',
            'No event log',
            false,
            'Posts an embed when a giveaway ends or is cancelled.',
          ),
          step(
            'Who can enter?',
            'Set minimum account and membership ages, required roles and exclusions.',
            form.requiredRoleIds.length ? <RoleNames ids={form.requiredRoleIds} /> : 'All eligible members',
            <>
              {' '}
              <div className="row mb-4">
                <div className="col-md-6 mb-3">
                  <label className="form-label mb-2 d-block">Min Account Age (days)</label>
                  <NumberInput
                    className="form-control"
                    value={form.minAccountAgeDays}
                    min={0}
                    onValueChange={(value) => setForm({ minAccountAgeDays: Math.trunc(value) })}
                  />
                </div>
                <div className="col-md-6 mb-3">
                  <label className="form-label mb-2 d-block">Min Server Join Age (days)</label>
                  <NumberInput
                    className="form-control"
                    value={form.minServerJoinDays}
                    min={0}
                    onValueChange={(value) => setForm({ minServerJoinDays: Math.trunc(value) })}
                  />
                </div>
              </div>
              <div className="mb-3">
                <label className="form-label mb-2 d-block">Required Roles</label>
                <div className="small text-muted mb-2">
                  Members must have at least one of these roles to enter.
                </div>
                <RoleMultiSelect
                  guildId={guildId!}
                  value={form.requiredRoleIds}
                  onChange={(v) => setForm({ requiredRoleIds: v })}
                  placeholder="No required roles — all members can enter"
                />
              </div>
              <div className="mb-3">
                <label className="form-label mb-2 d-block">Excluded Roles</label>
                <div className="small text-muted mb-2">Members with these roles cannot enter.</div>
                <RoleMultiSelect
                  guildId={guildId!}
                  value={form.excludedRoleIds}
                  onChange={(v) => setForm({ excludedRoleIds: v })}
                  placeholder="No excluded roles"
                />
              </div>
            </>,
          ),
          step(
            'Give boosters extra entries?',
            'Choose how much a server boost counts.',
            form.boosterMultiplierEnabled ? form.boosterMultiplier + '×' : 'No bonus',
            <>
              {' '}
              <div className="d-flex align-items-center gap-3 mb-3">
                <div className="form-check form-switch mb-0">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    role="switch"
                    id="boosterEnabled"
                    checked={form.boosterMultiplierEnabled}
                    onChange={(e) => setForm({ boosterMultiplierEnabled: e.target.checked })}
                  />
                  <label className="form-check-label" htmlFor="boosterEnabled">
                    Enable server booster bonus
                  </label>
                </div>
              </div>
              {form.boosterMultiplierEnabled && (
                <div className="col-md-4">
                  <label className="form-label mb-2 d-block">Booster Multiplier (2–10)</label>
                  <NumberInput
                    className="form-control"
                    value={form.boosterMultiplier}
                    min={2}
                    max={10}
                    onValueChange={(value) => setForm({ boosterMultiplier: Math.trunc(value) })}
                  />
                  <div className="small text-muted mt-1">Server boosters get this many entries.</div>
                </div>
              )}
            </>,
          ),
          step(
            'Which roles get extra entries?',
            'Add a multiplier for each qualifying role.',
            Object.keys(form.roleMultipliers).length + ' bonuses',
            <>
              {' '}
              {/* Existing multipliers */}
              {Object.keys(form.roleMultipliers).length === 0 ? (
                <p className="text-muted small mb-3">No role multipliers configured.</p>
              ) : (
                <div className="mb-3">
                  {Object.entries(form.roleMultipliers).map(([id, mult]) => (
                    <div
                      key={id}
                      className="d-flex align-items-center gap-3 mb-2 p-2 rounded"
                      style={{ background: 'var(--bg-tertiary)' }}
                    >
                      <span className="discord-role-name" style={roleStyle(availableRoles?.find(r => r.id === id))}>{roleName(id)}</span>
                      <span className="text-primary fw-bold">{mult}× entries</span>
                      <button
                        className="btn btn-sm p-1"
                        onClick={() => removeRoleMultiplier(id)}
                        style={{ background: 'transparent', border: 'none', color: 'var(--error-color)' }}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {/* Add new multiplier */}
              <div className="row align-items-end g-2">
                <div className="col-md-6">
                  <label className="form-label mb-1 d-block small">Role</label>
                  <select
                    className="form-control"
                    style={roleStyle(availableRoles?.find(r => r.id === roleMulRoleId))} value={roleMulRoleId}
                    onChange={(e) => setRoleMulRoleId(e.target.value)}
                  >
                    <option value="">Select a role...</option>
                    {availableRoles
                      ?.filter((r) => !r.managed && r.name !== '@everyone')
                      .map((r) => (
                        <option key={r.id} value={r.id} style={roleStyle(r)}>
                          {r.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div className="col-md-3">
                  <label className="form-label mb-1 d-block small">Multiplier</label>
                  <NumberInput
                    className="form-control"
                    value={roleMulValue}
                    min={2}
                    max={10}
                    onValueChange={(value) => setRoleMulValue(Math.trunc(value))}
                  />
                </div>
                <div className="col-md-3">
                  <button className="btn primary w-100" onClick={addRoleMultiplier} disabled={!roleMulRoleId}>
                    Add
                  </button>
                </div>
              </div>
            </>,
          ),
          step(
            'Exclude any members?',
            'These members cannot enter giveaways.',
            form.bannedUserIds.length + ' excluded',
            <>
              {' '}
              <div className="small text-muted mb-3">These users can never enter giveaways in this server.</div>
              {form.bannedUserIds.length === 0 ? (
                <p className="text-muted small mb-3">No banned users.</p>
              ) : (
                <div className="mb-3">
                  {form.bannedUserIds.map((id) => (
                    <div
                      key={id}
                      className="d-flex align-items-center justify-content-between p-2 rounded mb-2"
                      style={{ background: 'var(--bg-tertiary)' }}
                    >
                      <div>
                        <div className="fw-bold small">User {id}</div>
                        <div className="text-muted" style={{ fontSize: '0.75rem' }}>
                          {id}
                        </div>
                      </div>
                      <button
                        className="btn btn-sm p-1"
                        onClick={() => setForm({ bannedUserIds: form.bannedUserIds.filter((u) => u !== id) })}
                        style={{ background: 'transparent', border: 'none', color: 'var(--error-color)' }}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <div className="d-flex gap-2">
                <input
                  type="text"
                  className="form-control"
                  placeholder="Discord User ID (17–20 digits)"
                  value={bannedUserInput}
                  onChange={(e) => setBannedUserInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && addBannedUser()}
                />
                <button className="btn primary px-4" onClick={addBannedUser}>
                  Ban
                </button>
              </div>
            </>,
          ),
        ]}
      />
      {/* Active / Recent Giveaways */}
      <CollapsibleSection title="Active Giveaways" defaultOpen={true}>
        {!activeGiveaways?.length ? (
          <p className="text-muted small">No active giveaways.</p>
        ) : (
          <div className="dashboard-record-ledger">
            {activeGiveaways.map((g: any) => {
              const end = new Date(g.end_time);
              const diff = end.getTime() - Date.now();
              return (
                <article key={g.id} className="dashboard-record-row">
                  <div className="d-flex justify-content-between align-items-start mb-2">
                    <span className="fw-bold">{g.prize}</span>
                    <span className="badge bg-success">Active</span>
                  </div>
                  {g.description && <p className="small text-muted mb-2">{g.description}</p>}
                  <div className="d-flex flex-wrap gap-3 small text-muted mb-3">
                    <span>
                      <InlineIcon icon={Ticket} /> {(g.entry_count || 0).toLocaleString()} entries
                    </span>
                    <span>
                      <InlineIcon icon={Clock} /> {diff > 0 ? formatTimeLeft(diff) : 'Ending soon'}
                    </span>
                    <span>
                      <InlineIcon icon={Calendar} /> {end.toLocaleString()}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{
                      color: 'var(--error-color)',
                      border: '1px solid var(--error-color)',
                      background: 'transparent',
                    }}
                    onClick={() => cancelGiveaway(g.id)}
                  >
                    Cancel Giveaway
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </CollapsibleSection>

      <CollapsibleSection title="Recent Giveaways">
        <RecentGiveaways giveaways={recentGiveaways ?? []} />
      </CollapsibleSection>
    </div>
  );
};
