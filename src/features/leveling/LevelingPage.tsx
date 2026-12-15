import { SavedChannel, SavedSettings } from '@/features/setup/SavedSettings';
import { TemplateField, TemplateText } from '@/features/setup/TemplateField';
import { combineReviews } from '@/hooks/formChanges';
import { Guide, step, toggle, RoleNames, useDestination } from '@/features/setup/Guide';
import React, { useRef } from 'react';
import { useParams } from 'react-router-dom';
import { useLevelingConfig, LevelingConfig, RolesConfig, XP_RATE_BOUNDS } from './useLevelingConfig';
import { ChannelSelect, LoadingSpinner, NumberInput, LoadFailed } from '@/components/ui';
import { useDirtyState } from '@/hooks/useDirtyState';
import { useGuildRoles } from '@/hooks/useGuildRoles';
import { LevelMappingRow } from './LevelMappingRow';

export const LevelingPage: React.FC = () => {
  const { guildId } = useParams<{ guildId: string }>();
  const { channelIssue } = useDestination(guildId!);
  const { leveling, roles, isLoading, save, isSaving } = useLevelingConfig(guildId!);
  const {
    form: levelForm,
    review: levelReview,
    setForm: setLevelForm,
    isDirty: levelDirty,
    resetForm: resetLevelForm,
  } = useDirtyState<LevelingConfig>(leveling, 'Leveling');
  const {
    form: roleForm,
    review: roleReview,
    setForm: setRoleForm,
    isDirty: roleDirty,
    resetForm: resetRoleForm,
  } = useDirtyState<RolesConfig>(roles, 'Rewards');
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
  if (!levelForm || !roleForm || !leveling || !roles) return <LoadFailed title="Leveling settings didn't load" />;

  const handleSave = () => {
    return save({ ...(levelDirty && { leveling: levelForm }), ...(roleDirty && { roles: roleForm }) });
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

  const channelError =
    levelForm.enabled && levelForm.level_up_announcements
      ? channelIssue(levelForm.announcement_channel_id, false)
      : undefined;
  const mappingIssue =
    roleForm.enabled && !sortedLevels.length
      ? 'Add a reward or pause role rewards.'
      : roleForm.enabled && sortedLevels.some((level) => !roleForm.role_mappings[level].role_ids?.length)
        ? 'Choose roles for each level or remove the empty milestone.'
        : roleForm.enabled &&
            roleDirty &&
            sortedLevels.some((level) =>
              roleForm.role_mappings[level].role_ids.some(
                (id) => !available.data?.some((r) => r.id === id && !r.managed && r.id !== guildId),
              ),
            )
          ? available.isLoading
            ? 'Checking roles…'
            : 'Replace unavailable roles or pause role rewards.'
          : undefined;
  const milestones = sortedLevels.map((level) => (
    <span className="d-block" key={level}>
      Level {level} · <RoleNames ids={roleForm.role_mappings[level].role_ids} />
    </span>
  ));

  return (
    <div className="feature-page">
      <div className="page-header text-start mt-0 mb-4">
        <h1>Leveling System</h1>
        <p>Reward your community for participation.</p>
      </div>

      <Guide
        onDiscard={handleDiscard}
        wide
        summary={leveling.exp_per_message + ' XP per message · ' +
          (roles.enabled ? Object.keys(roles.role_mappings).length + ' role rewards' : 'Role rewards paused')}
        overview={
          <>
            <SavedSettings items={[
              ['Reaction XP', leveling.reaction_xp_enabled ? leveling.exp_per_reaction + ' XP' : false],
              ['Command XP', leveling.command_xp_enabled ? leveling.exp_per_command + ' XP' : false],
              ['Level announcements', leveling.level_up_announcements && <SavedChannel id={leveling.announcement_channel_id} empty="Current channel" />],
              ['Daily rewards', leveling.daily_announcements_enabled && <SavedChannel id={leveling.daily_announcement_channel_id} empty="Current channel" />],
              ['Role announcements', roles.role_announcement && <SavedChannel id={roles.announcement_channel_id} empty="Current channel" />],
              ['Reward mode', roles.mode === 'additive' ? 'Keep earlier roles' : 'Replace earlier roles'],
            ]} />
            <SavedSettings items={Object.entries(roles.role_mappings).map(([level, reward]) =>
              ['Level ' + level, <RoleNames ids={reward.role_ids} />])} />
          </>
        }
        review={review}
        name="Leveling"
        action={leveling?.enabled || sortedLevels.length ? 'Review leveling' : 'Set up leveling'}
        finish="Save leveling"
        state={leveling.enabled ? 'On' : 'Off'}
        busy={isSaving}
        unchanged={!isDirty}
        onApply={handleSave}
        preview={
          levelForm.enabled && levelForm.level_up_announcements
            ? <TemplateText variables={['{mention}', '{credits}']}
                value={levelForm.level_up_message.replaceAll('{username}', 'Mira').replaceAll('{level}', '5')} />
            : 'No level-up message'
        }
        steps={[
          toggle(
            'Award XP for activity?',
            'Server XP is independent of the global leaderboard.',
            levelForm.enabled,
            (enabled) => setLevelForm({ enabled }),
          ),
          step(
            'What earns XP?',
            'Messages use the existing cooldown. Select extra ways to earn XP.',
            `Messages · ${levelForm.exp_per_message} XP${levelForm.reaction_xp_enabled ? ' · reactions' : ''}${levelForm.command_xp_enabled ? ' · commands' : ''}`,
            <>
              {' '}
              <p className="text-muted small mb-3">
                Control how much XP your members earn in this server. These rates affect your server's own levels
                only — the global leaderboard uses fixed, server-independent rates so rankings stay fair across
                servers.
              </p>
              <div className="mb-3">
                <label className="form-label mb-2 d-block">XP per Message</label>
                <NumberInput
                  className="form-control"
                  style={{ maxWidth: '160px' }}
                  value={levelForm.exp_per_message}
                  min={XP_RATE_BOUNDS.exp_per_message.min}
                  max={XP_RATE_BOUNDS.exp_per_message.max}
                  onValueChange={(value) =>
                    setLevelForm({
                      exp_per_message: clampRate(value, XP_RATE_BOUNDS.exp_per_message),
                    })
                  }
                />
                <p className="text-muted small mt-1">
                  {XP_RATE_BOUNDS.exp_per_message.min}–{XP_RATE_BOUNDS.exp_per_message.max} XP. Subject to the
                  anti-spam cooldown.
                </p>
              </div>
              <div
                className="mb-3"
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
              >
                <label htmlFor="leveling-reaction-xp-enabled" className="leveling-switch-label">
                  Award XP for Reactions
                </label>
                <div className="form-check form-switch mb-0">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    role="switch"
                    id="leveling-reaction-xp-enabled"
                    checked={levelForm.reaction_xp_enabled}
                    onChange={(e) => setLevelForm({ reaction_xp_enabled: e.target.checked })}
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
                    onValueChange={(value) =>
                      setLevelForm({
                        exp_per_reaction: clampRate(value, XP_RATE_BOUNDS.exp_per_reaction),
                      })
                    }
                  />
                  <p className="text-muted small mt-1">
                    {XP_RATE_BOUNDS.exp_per_reaction.min}–{XP_RATE_BOUNDS.exp_per_reaction.max} XP per reaction
                    added.
                  </p>
                </div>
              )}
              <div
                className="mb-3"
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
              >
                <label htmlFor="leveling-command-xp-enabled" className="leveling-switch-label">
                  Award XP for Commands
                </label>
                <div className="form-check form-switch mb-0">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    role="switch"
                    id="leveling-command-xp-enabled"
                    checked={levelForm.command_xp_enabled}
                    onChange={(e) => setLevelForm({ command_xp_enabled: e.target.checked })}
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
                    onValueChange={(value) =>
                      setLevelForm({
                        exp_per_command: clampRate(value, XP_RATE_BOUNDS.exp_per_command),
                      })
                    }
                  />
                  <p className="text-muted small mt-1">
                    {XP_RATE_BOUNDS.exp_per_command.min}–{XP_RATE_BOUNDS.exp_per_command.max} XP each time a slash
                    command is used.
                  </p>
                </div>
              )}
            </>,
          ),
          step(
            'Announce level-ups?',
            'Choose a channel, message and whether to ping the member.',
            levelForm.level_up_announcements
              ? levelForm.level_up_announcement_ping_enabled
                ? 'Announce and ping'
                : 'Announce quietly'
              : 'Off',
            <>
              {' '}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '16px',
                }}
              >
                <label htmlFor="leveling-level-up-announcements" className="leveling-switch-label">
                  Enable Level-Up Announcements
                </label>
                <div className="form-check form-switch mb-0">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    role="switch"
                    id="leveling-level-up-announcements"
                    checked={levelForm.level_up_announcements}
                    onChange={(e) => setLevelForm({ level_up_announcements: e.target.checked })}
                  />
                </div>
              </div>
              <ChannelSelect
                guildId={guildId!}
                invalid={!!channelError} value={levelForm.announcement_channel_id}
                onChange={(v) => setLevelForm({ announcement_channel_id: v })}
                label="Announcement Channel"
                placeholder="Send to current channel if none selected"
              />
              <div
                className="mb-3"
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
              >
                <div>
                  <label htmlFor="leveling-level-up-announcement-ping-enabled" className="leveling-switch-label">
                    Ping member above embed
                  </label>
                  <p className="text-muted small mb-0">
                    Turn this on to notify the member. <code className="guide-token">{'{mention}'}</code> alone won’t ping them.
                  </p>
                </div>
                <div className="form-check form-switch mb-0 ms-3">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    role="switch"
                    id="leveling-level-up-announcement-ping-enabled"
                    checked={levelForm.level_up_announcement_ping_enabled}
                    onChange={(e) => setLevelForm({ level_up_announcement_ping_enabled: e.target.checked })}
                  />
                </div>
              </div>
              <div className="mb-3">
                <label className="form-label mb-2 d-block">Level-Up Message</label>
                <TemplateField variables={['{username}', '{mention}', '{level}', '{credits}']}
                  className="form-control"
                  rows={3}
                  value={levelForm.level_up_message}
                  onChange={(e) => setLevelForm({ level_up_message: e.target.value })}
                  placeholder="{username}, you have reached level {level}!"
                />
                <p className="text-muted small mt-1">
                  Variables <code className="guide-token">{'{username}'}</code>, <code className="guide-token">{'{mention}'}</code>, <code className="guide-token">{'{level}'}</code>, <code className="guide-token">{'{credits}'}</code>
                </p>
              </div>
              <div className="mb-3">
                <label className="form-label mb-2 d-block">Level-Up Message (With Streak)</label>
                <TemplateField variables={['{username}', '{mention}', '{level}', '{credits}', '{base_credits}', '{streak_bonus}', '{streak}']}
                  className="form-control"
                  rows={3}
                  value={levelForm.level_up_message_with_streak}
                  onChange={(e) => setLevelForm({ level_up_message_with_streak: e.target.value })}
                  placeholder="{mention} reached level {level}! +{credits} Acosmicoins!"
                />
                <p className="text-muted small mt-1">
                  Variables <code className="guide-token">{'{username}'}</code>, <code className="guide-token">{'{mention}'}</code>, <code className="guide-token">{'{level}'}</code>, <code className="guide-token">{'{credits}'}</code>, <code className="guide-token">{'{base_credits}'}</code>,{' '}
                  <code className="guide-token">{'{streak_bonus}'}</code>, <code className="guide-token">{'{streak}'}</code>
                </p>
              </div>
            </>,
            channelError,
          ),
          step(
            'Announce daily rewards?',
            'Customize the regular and streak messages.',
            levelForm.daily_announcements_enabled ? 'On' : 'Off',
            <>
              {' '}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '16px',
                }}
              >
                <label htmlFor="leveling-daily-announcements-enabled" className="leveling-switch-label">
                  Enable Daily Reward Announcements
                </label>
                <div className="form-check form-switch mb-0">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    role="switch"
                    id="leveling-daily-announcements-enabled"
                    checked={levelForm.daily_announcements_enabled}
                    onChange={(e) => setLevelForm({ daily_announcements_enabled: e.target.checked })}
                  />
                </div>
              </div>
              <ChannelSelect
                guildId={guildId!}
                invalid={!!(levelForm.enabled && levelForm.daily_announcements_enabled && channelIssue(levelForm.daily_announcement_channel_id, false))}
                value={levelForm.daily_announcement_channel_id}
                onChange={(v) => setLevelForm({ daily_announcement_channel_id: v })}
                label="Daily Rewards Channel"
                placeholder="Select a channel..."
              />
              <div
                className="mb-3"
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
              >
                <div>
                  <label htmlFor="leveling-daily-announcement-ping-enabled" className="leveling-switch-label">
                    Ping member above embed
                  </label>
                  <p className="text-muted small mb-0">
                    Turn this on to notify the member. <code className="guide-token">{'{mention}'}</code> alone won’t ping them.
                  </p>
                </div>
                <div className="form-check form-switch mb-0 ms-3">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    role="switch"
                    id="leveling-daily-announcement-ping-enabled"
                    checked={levelForm.daily_announcement_ping_enabled}
                    onChange={(e) => setLevelForm({ daily_announcement_ping_enabled: e.target.checked })}
                  />
                </div>
              </div>
              <div className="mb-3">
                <label className="form-label mb-2 d-block">Daily Reward Message</label>
                <TemplateField variables={['{username}', '{mention}', '{credits}', '{base_credits}']}
                  className="form-control"
                  rows={3}
                  value={levelForm.daily_announcement_message}
                  onChange={(e) => setLevelForm({ daily_announcement_message: e.target.value })}
                  placeholder="{username} claimed their daily reward!"
                />
              </div>
              <div className="mb-3">
                <label className="form-label mb-2 d-block">Daily Reward Message (With Streak)</label>
                <TemplateField variables={['{username}', '{mention}', '{credits}', '{base_credits}', '{streak_bonus}', '{streak}']}
                  className="form-control"
                  rows={3}
                  value={levelForm.daily_announcement_message_with_streak}
                  onChange={(e) => setLevelForm({ daily_announcement_message_with_streak: e.target.value })}
                  placeholder="{mention} claimed their daily reward! +{credits} Acosmicoins!"
                />
                <p className="text-muted small mt-1">
                  Variables <code className="guide-token">{'{username}'}</code>, <code className="guide-token">{'{mention}'}</code>, <code className="guide-token">{'{credits}'}</code>, <code className="guide-token">{'{base_credits}'}</code>, <code className="guide-token">{'{streak_bonus}'}</code>,{' '}
                  <code className="guide-token">{'{streak}'}</code>
                </p>
              </div>
            </>,
            levelForm.enabled && levelForm.daily_announcements_enabled
              ? channelIssue(levelForm.daily_announcement_channel_id, false)
              : undefined,
          ),
          step(
            'Which levels earn roles?',
            'Put the bot above every reward role in Discord. Pausing keeps your milestones.',
            roleForm.enabled ? milestones : 'Paused',
            <>
              {' '}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '16px',
                }}
              >
                <label htmlFor="leveling-enabled" className="leveling-switch-label">
                  Enable Role Rewards
                </label>
                <div className="form-check form-switch mb-0">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    role="switch"
                    id="leveling-enabled"
                    checked={roleForm.enabled}
                    onChange={(e) => setRoleForm({ enabled: e.target.checked })}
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
                  {!['progressive', 'selective', 'additive'].includes(roleForm.mode) && (
                    <option value={roleForm.mode}>Saved mode · {roleForm.mode}</option>
                  )}
                </select>
              </div>
              <div className="mb-3">
                <label className="form-label mb-3 d-block">Level → Role Mappings</label>
                {sortedLevels.length === 0 && (
                  <p className="text-muted small">No role mappings configured. Add one below.</p>
                )}
                {sortedLevels.map((level) => (
                  <LevelMappingRow
                    required={roleForm.enabled}
                    key={rowKeyFor(level)}
                    level={level}
                    roleIds={roleForm.role_mappings[level].role_ids ?? []}
                    guildId={guildId!}
                    onCommitLevel={(next) => updateMappingLevel(level, next)}
                    onRoleChange={(ids) => updateMappingRole(level, ids)}
                    onRemove={() => removeMapping(level)}
                  />
                ))}
                <button className="btn primary mt-2" data-problem={roleForm.enabled && !sortedLevels.length} onClick={addMapping}>
                  + Add Level Mapping
                </button>
              </div>
            </>,
            mappingIssue,
          ),
          step(
            'Announce role rewards?',
            'Choose where to share earned roles.',
            roleForm.role_announcement ? 'On' : 'Off',
            <>
              {' '}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '16px',
                }}
              >
                <label htmlFor="leveling-role-announcement" className="leveling-switch-label">
                  Enable Role Announcements
                </label>
                <div className="form-check form-switch mb-0">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    role="switch"
                    id="leveling-role-announcement"
                    checked={roleForm.role_announcement}
                    onChange={(e) => setRoleForm({ role_announcement: e.target.checked })}
                  />
                </div>
              </div>
              <ChannelSelect
                guildId={guildId!}
                invalid={!!(roleForm.enabled && roleForm.role_announcement && channelIssue(roleForm.announcement_channel_id, false))}
                value={roleForm.announcement_channel_id}
                onChange={(v) => setRoleForm({ announcement_channel_id: v })}
                label="Role Announcement Channel"
                placeholder="Select a channel..."
              />
            </>,
            roleForm.enabled && roleForm.role_announcement
              ? channelIssue(roleForm.announcement_channel_id, false)
              : undefined,
          ),
        ]}
      />
    </div>
  );
};
