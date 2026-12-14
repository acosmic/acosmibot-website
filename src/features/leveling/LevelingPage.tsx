import { combineReviews } from '@/hooks/formChanges';
import { Guide, step, toggle, choice, RoleNames, useDestination } from '@/features/setup/Guide';
import { RoleMultiSelect } from '@/components/ui';
import React, { useRef } from 'react';
import { useParams } from 'react-router-dom';
import { useLevelingConfig, LevelingConfig, RolesConfig, XP_RATE_BOUNDS } from './useLevelingConfig';
import { ChannelSelect, FeatureToggle, SaveBar, CollapsibleSection, LoadingSpinner, NumberInput, LoadFailed } from '@/components/ui';
import { useDirtyState } from '@/hooks/useDirtyState';
import { useGuildRoles } from '@/hooks/useGuildRoles';
import { LevelMappingRow } from './LevelMappingRow';

export const LevelingPage: React.FC = () => {
  const { guildId } = useParams<{ guildId: string }>();
  const { destination, channelIssue } = useDestination(guildId!);
  const { leveling, roles, isLoading, save, isSaving, saveError } = useLevelingConfig(guildId!);
  const { form: levelForm, review: levelReview, setForm: setLevelForm, isDirty: levelDirty, resetForm: resetLevelForm } = useDirtyState<LevelingConfig>(leveling, 'Leveling');
  const { form: roleForm, review: roleReview, setForm: setRoleForm, isDirty: roleDirty, resetForm: resetRoleForm } = useDirtyState<RolesConfig>(roles, 'Rewards');
  const available = useGuildRoles(guildId!);

  const review = combineReviews(levelReview, roleReview);
  const isDirty = levelDirty || roleDirty;

  // Stable React keys for mapping rows. Rows are stored by level, so keying by
  // level would remount a row whenever its level changes.
  const rowKeys = useRef(new Map<string, number>());
  const nextRowKey = useRef(0);
  const rowKeyFor = (level: string): number => {
    let key = rowKeys.current.get(level);
    if (key === undefined) {
      key = nextRowKey.current++;
      rowKeys.current.set(level, key);
    }
    return key;
  };

  if (isLoading) return <LoadingSpinner />;
  if (!levelForm || !roleForm) return <LoadFailed title="Leveling settings didn't load" />;

  const handleSave = () => {
    save({ ...(levelDirty && { leveling: levelForm }), ...(roleDirty && { roles: roleForm }) });
  };

  const handleDiscard = () => {
    resetLevelForm();
    resetRoleForm();
  };

  const addMapping = () => {
    const mappings = { ...roleForm.role_mappings };
    let level = 5;
    while (mappings[String(level)]) level += 5;
    mappings[String(level)] = { role_ids: [] };
    setRoleForm({ role_mappings: mappings });
  };

  const removeMapping = (level: string) => {
    const mappings = { ...roleForm.role_mappings };
    delete mappings[level];
    setRoleForm({ role_mappings: mappings });
  };

  const updateMappingLevel = (oldLevel: string, newLevel: string): string | null => {
    if (oldLevel === newLevel) return null;
    if (roleForm.role_mappings[newLevel]) {
      return `Level ${newLevel} already has a role mapping. Edit that row instead.`;
    }
    const mappings = { ...roleForm.role_mappings };
    mappings[newLevel] = mappings[oldLevel];
    delete mappings[oldLevel];
    const key = rowKeys.current.get(oldLevel);
    if (key !== undefined) {
      rowKeys.current.delete(oldLevel);
      rowKeys.current.set(newLevel, key);
    }
    setRoleForm({ role_mappings: mappings });
    return null;
  };

  const updateMappingRole = (level: string, roleIds: string[]) => {
    const mappings = { ...roleForm.role_mappings };
    mappings[level] = { ...mappings[level], role_ids: roleIds };
    setRoleForm({ role_mappings: mappings });
  };

  const clampRate = (n: number, bounds: { min: number; max: number }): number => {
    return Math.max(bounds.min, Math.min(bounds.max, Math.trunc(n)));
  };

  const sortedLevels = Object.keys(roleForm.role_mappings).sort((a, b) => parseInt(a) - parseInt(b));

  const channelError = levelForm.enabled && levelForm.level_up_announcements ? channelIssue(levelForm.announcement_channel_id, false) : undefined;
  const mappingIssue = roleForm.enabled && !sortedLevels.length ? 'Add a reward or pause role rewards.'
    : roleForm.enabled && sortedLevels.some(level => !roleForm.role_mappings[level].role_ids?.length)
      ? 'Choose roles for each level or remove the empty milestone.'
      : roleForm.enabled && roleDirty && sortedLevels.some(level => roleForm.role_mappings[level].role_ids.some(
        id => !available.data?.some(r => r.id === id && !r.managed && r.id !== guildId)))
        ? (available.isLoading ? 'Checking roles…' : 'Replace unavailable roles or pause role rewards.') : undefined;
  const rewardIssue = channelError ?? mappingIssue;
  const milestones = sortedLevels.map(level =>
    <span className="d-block" key={level}>Level {level} · <RoleNames ids={roleForm.role_mappings[level].role_ids}/></span>);

  return (
    <div className="feature-page">
      <div className="page-header text-start mt-0 mb-4">
        <h1>Leveling System</h1>
        <p>Reward your community for participation.</p>
      </div>

      <Guide review={review} name="Leveling" action={leveling?.enabled || sortedLevels.length ? 'Review leveling' : 'Set up leveling'} finish="Save leveling" state={levelForm.enabled?'On':'Off'}
        busy={isSaving} unchanged={!isDirty} onApply={handleSave}
        preview={levelForm.enabled && levelForm.level_up_announcements ? levelForm.level_up_message.replaceAll('{username}','Mira').replaceAll('{level}','5') : 'No level-up message'}
        steps={[
          toggle('Award XP for activity?', 'Server XP is independent of the global leaderboard. Keep custom rates in the full editor.', levelForm.enabled,enabled=>setLevelForm({enabled})),
          step('What earns XP?', 'Messages use the existing cooldown. Select extra ways to earn XP.', `Messages · ${levelForm.exp_per_message} XP${levelForm.reaction_xp_enabled?' · reactions':''}${levelForm.command_xp_enabled?' · commands':''}`,
            <div className="guide-choices">{(['reaction_xp_enabled','command_xp_enabled'] as const).map(key=><button key={key} type="button" aria-pressed={levelForm[key]} onClick={()=>setLevelForm({[key]:!levelForm[key]})}>{key==='reaction_xp_enabled'?'Reactions':'Commands'} · {levelForm[key]?'On':'Off'}</button>)}</div>),
          step('Announce level-ups?', 'Daily rewards have separate controls. Keep pings off for quieter channels.',levelForm.level_up_announcements?(levelForm.level_up_announcement_ping_enabled?'With member ping':'Without member ping'):'No announcements',
            choice(!levelForm.level_up_announcements?'off':levelForm.level_up_announcement_ping_enabled?'ping':'quiet', v=>setLevelForm({level_up_announcements:v!=='off',level_up_announcement_ping_enabled:v==='ping'}),[['quiet','Post without a ping'],['ping','Post and ping member'],['off','No announcements']])),
          ...(levelForm.enabled && levelForm.level_up_announcements ? [destination(levelForm.announcement_channel_id,announcement_channel_id=>setLevelForm({announcement_channel_id}),'Where should level-ups appear?','Current channel',false)] : []),
          step('Which levels earn roles?', 'Pausing keeps every milestone. You can change level numbers in the full editor.',
            <>{roleForm.enabled ? 'Rewards on' : 'Rewards paused'}{milestones}</>,
            <>{choice(roleForm.enabled?'on':'off', v=>setRoleForm({enabled:v==='on'}),[['on','Enable role rewards'],['off','Pause all role rewards']])}
              {roleForm.enabled ? <>
                {(sortedLevels.length ? sortedLevels : ['5']).map(level =>
                  <div key={level}><RoleMultiSelect guildId={guildId!} assignableOnly label={`Level ${level} roles`}
                    value={roleForm.role_mappings[level]?.role_ids ?? []} onChange={ids=>updateMappingRole(level, ids)}/>
                    {roleForm.role_mappings[level] && <button type="button" onClick={()=>removeMapping(level)}>Remove level {level} reward</button>}
                  </div>)}
                {sortedLevels.length > 0 && <button type="button" onClick={addMapping}>Add another milestone</button>}
              </> : milestones}</>, mappingIssue),
        ]}/>

      <FeatureToggle
        enabled={levelForm.enabled}
        onChange={(v) => setLevelForm({ enabled: v })}
        description="Enable XP, levels, and role rewards."
      />

      {/* XP Rates */}
      <CollapsibleSection title="XP Rates" defaultOpen={true}>
        <p className="text-muted small mb-3">
          Control how much XP your members earn in this server. These rates affect your
          server's own levels only — the global leaderboard uses fixed, server-independent
          rates so rankings stay fair across servers.
        </p>

        <div className="mb-3">
          <label className="form-label mb-2 d-block">XP per Message</label>
          <NumberInput
            className="form-control"
            style={{ maxWidth: '160px' }}
            value={levelForm.exp_per_message}
            min={XP_RATE_BOUNDS.exp_per_message.min}
            max={XP_RATE_BOUNDS.exp_per_message.max}
            onValueChange={(value) => setLevelForm({
              exp_per_message: clampRate(value, XP_RATE_BOUNDS.exp_per_message),
            })}
          />
          <p className="text-muted small mt-1">
            {XP_RATE_BOUNDS.exp_per_message.min}–{XP_RATE_BOUNDS.exp_per_message.max} XP. Subject to the anti-spam cooldown.
          </p>
        </div>

        <div className="mb-3" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <label style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text-primary)' }}>Award XP for Reactions</label>
          <div className="form-check form-switch mb-0">
            <input
              className="form-check-input"
              type="checkbox"
              checked={levelForm.reaction_xp_enabled}
              onChange={(e) => setLevelForm({ reaction_xp_enabled: e.target.checked })}
              style={{ width: '3em', height: '1.5em', cursor: 'pointer' }}
            />
          </div>
        </div>
        {levelForm.reaction_xp_enabled && (
          <div className="mb-3">
            <label className="form-label mb-2 d-block">XP per Reaction</label>
            <NumberInput
              className="form-control"
              style={{ maxWidth: '160px' }}
              value={levelForm.exp_per_reaction}
              min={XP_RATE_BOUNDS.exp_per_reaction.min}
              max={XP_RATE_BOUNDS.exp_per_reaction.max}
              onValueChange={(value) => setLevelForm({
                exp_per_reaction: clampRate(value, XP_RATE_BOUNDS.exp_per_reaction),
              })}
            />
            <p className="text-muted small mt-1">
              {XP_RATE_BOUNDS.exp_per_reaction.min}–{XP_RATE_BOUNDS.exp_per_reaction.max} XP per reaction added.
            </p>
          </div>
        )}

        <div className="mb-3" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <label style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text-primary)' }}>Award XP for Commands</label>
          <div className="form-check form-switch mb-0">
            <input
              className="form-check-input"
              type="checkbox"
              checked={levelForm.command_xp_enabled}
              onChange={(e) => setLevelForm({ command_xp_enabled: e.target.checked })}
              style={{ width: '3em', height: '1.5em', cursor: 'pointer' }}
            />
          </div>
        </div>
        {levelForm.command_xp_enabled && (
          <div className="mb-3">
            <label className="form-label mb-2 d-block">XP per Command</label>
            <NumberInput
              className="form-control"
              style={{ maxWidth: '160px' }}
              value={levelForm.exp_per_command}
              min={XP_RATE_BOUNDS.exp_per_command.min}
              max={XP_RATE_BOUNDS.exp_per_command.max}
              onValueChange={(value) => setLevelForm({
                exp_per_command: clampRate(value, XP_RATE_BOUNDS.exp_per_command),
              })}
            />
            <p className="text-muted small mt-1">
              {XP_RATE_BOUNDS.exp_per_command.min}–{XP_RATE_BOUNDS.exp_per_command.max} XP each time a slash command is used.
            </p>
          </div>
        )}
      </CollapsibleSection>

      {/* Level-Up Announcements */}
      <CollapsibleSection title="Level-Up Announcements" defaultOpen={true}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <label style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text-primary)' }}>Enable Level-Up Announcements</label>
          <div className="form-check form-switch mb-0">
            <input
              className="form-check-input"
              type="checkbox"
              checked={levelForm.level_up_announcements}
              onChange={(e) => setLevelForm({ level_up_announcements: e.target.checked })}
              style={{ width: '3em', height: '1.5em', cursor: 'pointer' }}
            />
          </div>
        </div>

        <ChannelSelect
          guildId={guildId!}
          value={levelForm.announcement_channel_id}
          onChange={(v) => setLevelForm({ announcement_channel_id: v })}
          label="Announcement Channel"
          placeholder="Send to current channel if none selected"
        />

        <div className="mb-3" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <label style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text-primary)' }}>Ping member above embed</label>
            <p className="text-muted small mb-0">Send a real notification above the level-up embed. A {'{mention}'} in a template only appears in the embed description and does not notify the member.</p>
          </div>
          <div className="form-check form-switch mb-0 ms-3">
            <input
              className="form-check-input"
              type="checkbox"
              checked={levelForm.level_up_announcement_ping_enabled}
              onChange={(e) => setLevelForm({ level_up_announcement_ping_enabled: e.target.checked })}
              style={{ width: '3em', height: '1.5em', cursor: 'pointer' }}
            />
          </div>
        </div>

        <div className="mb-3">
          <label className="form-label mb-2 d-block">Level-Up Message</label>
          <textarea
            className="form-control"
            rows={3}
            value={levelForm.level_up_message}
            onChange={(e) => setLevelForm({ level_up_message: e.target.value })}
            placeholder="{username}, you have reached level {level}!"
          />
          <p className="text-muted small mt-1">Variables: {'{username}'}, {'{mention}'}, {'{level}'}, {'{credits}'}</p>
        </div>

        <div className="mb-3">
          <label className="form-label mb-2 d-block">Level-Up Message (With Streak)</label>
          <textarea
            className="form-control"
            rows={3}
            value={levelForm.level_up_message_with_streak}
            onChange={(e) => setLevelForm({ level_up_message_with_streak: e.target.value })}
            placeholder="{mention} reached level {level}! +{credits} Acosmicoins!"
          />
          <p className="text-muted small mt-1">Variables: {'{username}'}, {'{mention}'}, {'{level}'}, {'{credits}'}, {'{base_credits}'}, {'{streak_bonus}'}, {'{streak}'}</p>
        </div>
      </CollapsibleSection>

      {/* Daily Rewards */}
      <CollapsibleSection title="Daily Rewards" defaultOpen={false}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <label style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text-primary)' }}>Enable Daily Reward Announcements</label>
          <div className="form-check form-switch mb-0">
            <input
              className="form-check-input"
              type="checkbox"
              checked={levelForm.daily_announcements_enabled}
              onChange={(e) => setLevelForm({ daily_announcements_enabled: e.target.checked })}
              style={{ width: '3em', height: '1.5em', cursor: 'pointer' }}
            />
          </div>
        </div>

        <ChannelSelect
          guildId={guildId!}
          value={levelForm.daily_announcement_channel_id}
          onChange={(v) => setLevelForm({ daily_announcement_channel_id: v })}
          label="Daily Rewards Channel"
          placeholder="Select a channel..."
        />

        <div className="mb-3" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <label style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text-primary)' }}>Ping member above embed</label>
            <p className="text-muted small mb-0">Send a real notification above the reward embed. A {'{mention}'} in a template only appears in the embed description and does not notify the member.</p>
          </div>
          <div className="form-check form-switch mb-0 ms-3">
            <input
              className="form-check-input"
              type="checkbox"
              checked={levelForm.daily_announcement_ping_enabled}
              onChange={(e) => setLevelForm({ daily_announcement_ping_enabled: e.target.checked })}
              style={{ width: '3em', height: '1.5em', cursor: 'pointer' }}
            />
          </div>
        </div>

        <div className="mb-3">
          <label className="form-label mb-2 d-block">Daily Reward Message</label>
          <textarea
            className="form-control"
            rows={3}
            value={levelForm.daily_announcement_message}
            onChange={(e) => setLevelForm({ daily_announcement_message: e.target.value })}
            placeholder="{username} claimed their daily reward!"
          />
        </div>

        <div className="mb-3">
          <label className="form-label mb-2 d-block">Daily Reward Message (With Streak)</label>
          <textarea
            className="form-control"
            rows={3}
            value={levelForm.daily_announcement_message_with_streak}
            onChange={(e) => setLevelForm({ daily_announcement_message_with_streak: e.target.value })}
            placeholder="{mention} claimed their daily reward! +{credits} Acosmicoins!"
          />
          <p className="text-muted small mt-1">Variables: {'{username}'}, {'{mention}'}, {'{credits}'}, {'{base_credits}'}, {'{streak_bonus}'}, {'{streak}'}</p>
        </div>
      </CollapsibleSection>

      {/* Role Assignments */}
      <CollapsibleSection title="Role Assignments" defaultOpen={false}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <label style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text-primary)' }}>Enable Role Rewards</label>
          <div className="form-check form-switch mb-0">
            <input
              className="form-check-input"
              type="checkbox"
              checked={roleForm.enabled}
              onChange={(e) => setRoleForm({ enabled: e.target.checked })}
              style={{ width: '3em', height: '1.5em', cursor: 'pointer' }}
            />
          </div>
        </div>

        <div className="mb-3">
          <label className="form-label mb-2 d-block">Assignment Mode</label>
          <select
            className="form-control"
            value={roleForm.mode}
            onChange={(e) => setRoleForm({ mode: e.target.value })}
          >
            <option value="additive">Additive (keep all earned roles)</option>
            <option value="progressive">Progressive (remove roles above the current level)</option>
            <option value="selective">Selective</option>
            {!['progressive','selective','additive'].includes(roleForm.mode) &&
              <option value={roleForm.mode}>Saved mode · {roleForm.mode}</option>}
          </select>
        </div>

        <div className="mb-3">
          <label className="form-label mb-3 d-block">Level → Role Mappings</label>
          {sortedLevels.length === 0 && (
            <p className="text-muted small">No role mappings configured. Add one below.</p>
          )}
          {sortedLevels.map(level => (
            <LevelMappingRow
              key={rowKeyFor(level)}
              level={level}
              roleIds={roleForm.role_mappings[level].role_ids ?? []}
              guildId={guildId!}
              onCommitLevel={(next) => updateMappingLevel(level, next)}
              onRoleChange={(ids) => updateMappingRole(level, ids)}
              onRemove={() => removeMapping(level)}
            />
          ))}
          <button className="btn primary mt-2" onClick={addMapping}>
            + Add Level Mapping
          </button>
        </div>
      </CollapsibleSection>

      {/* Role Announcements */}
      <CollapsibleSection title="Role Announcements" defaultOpen={false}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <label style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text-primary)' }}>Enable Role Announcements</label>
          <div className="form-check form-switch mb-0">
            <input
              className="form-check-input"
              type="checkbox"
              checked={roleForm.role_announcement}
              onChange={(e) => setRoleForm({ role_announcement: e.target.checked })}
              style={{ width: '3em', height: '1.5em', cursor: 'pointer' }}
            />
          </div>
        </div>

        <ChannelSelect
          guildId={guildId!}
          value={roleForm.announcement_channel_id}
          onChange={(v) => setRoleForm({ announcement_channel_id: v })}
          label="Role Announcement Channel"
          placeholder="Select a channel..."
        />
      </CollapsibleSection>

      <SaveBar review={review}
        isDirty={isDirty}
        onSave={handleSave}
        saveDisabled={!!rewardIssue}
        validationMessage={rewardIssue}
        onDiscard={handleDiscard}
        isSaving={isSaving}
        saveError={saveError}
      />
    </div>
  );
};
