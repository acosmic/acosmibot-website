import { RoleName, roleStyle } from '@/components/ui/RoleName';
import { useDirtyState } from '@/hooks/useDirtyState';
import { Guide, step, choice, toggle } from '@/features/setup/Guide';
import React, { useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  ArrowRight,
  ClipboardList,
  Eye,
  Gamepad2,
  MessageCircle,
  Music,
  Trash2,
  Trophy,
  TvMinimalPlay,
  type LucideIcon,
} from 'lucide-react';
import { LoadingSpinner, LoadFailed } from '@/components/ui';
import { useGuildRoles } from '@/hooks/useGuildRoles';
import { showToast } from '@/utils/toast';
import type { ActivityRule } from '@/api/activityMonitor';
import { useActivityMonitorConfig } from './useActivityMonitorConfig';
import { useModerationConfig } from '@/features/moderation/useModerationConfig';

const ACTIVITY_TYPES: Array<{ value: string; label: string; icon: LucideIcon; description: string }> = [
  { value: 'playing', label: 'Playing (Game)', icon: Gamepad2, description: 'Assign role when playing a game' },
  {
    value: 'streaming',
    label: 'Streaming',
    icon: TvMinimalPlay,
    description: 'Assign role when streaming on Twitch/YouTube',
  },
  {
    value: 'listening',
    label: 'Listening (Music)',
    icon: Music,
    description: 'Assign role when listening to music',
  },
  { value: 'watching', label: 'Watching (Video)', icon: Eye, description: 'Assign role when watching something' },
  { value: 'competing', label: 'Competing', icon: Trophy, description: 'Assign role when competing' },
  { value: 'custom', label: 'Custom Status', icon: MessageCircle, description: 'Assign role with custom status' },
];

const roleColor = (color?: number): string => (color ? `#${color.toString(16).padStart(6, '0')}` : '#99AAB5');

export const ActivityMonitorPage: React.FC = () => {
  const { guildId } = useParams<{ guildId: string }>();
  const { config, isLoading, save, isSaving } = useActivityMonitorConfig(guildId!);
  const { data: moderationConfig } = useModerationConfig(guildId!);
  const { data: roles = [] } = useGuildRoles(guildId!);
  const [deleting, setDeleting] = useState<ActivityRule | null>(null);

  const { form, setForm, review, resetForm, isDirty } = useDirtyState(config);
  const [selected, select] = useState<string>();
  if (isLoading) return <LoadingSpinner />;
  if (!form || !config) return <LoadFailed title="Activity monitoring settings didn't load" />;

  const roleChangeLoggingEnabled = Boolean(
    moderationConfig?.enabled && moderationConfig.events.on_audit_log_entry?.role_change?.enabled,
  );

  const draft = form.rules.find((r) => r.id === selected);
  const setDraft = (rule: ActivityRule) =>
    setForm({ rules: form.rules.map((r) => (r.id === rule.id ? rule : r)) });
  function reset() {
    resetForm();
    select(undefined);
  }
  const addRule = () => {
    const id = crypto.randomUUID();
    setForm({
      rules: [
        ...form.rules,
        {
          id,
          activity_type: 'playing',
          name: '',
          enabled: true,
          trigger_role_id: '',
          assigned_role_id: '',
          exclude_from_moderation_log: true,
        },
      ],
    });
    select(id);
  };
  const ruleChanged =
    !!draft && JSON.stringify(draft) !== JSON.stringify(config.rules.find((r) => r.id === selected));
  const roleStep = (
    draft: ActivityRule,
    key: 'assigned_role_id' | 'trigger_role_id',
    title: string,
    hint: string,
  ) => {
    const options = roles.filter(
      (r) => r.id !== guildId && (key === 'trigger_role_id' || (!r.managed && r.id !== draft.trigger_role_id)),
    );
    const selected = options.find((r) => r.id === draft[key]);
    return step(
      title,
      hint,
      <RoleName role={selected} />,
      <label>
        <span className="required-label">Role</span>
        <select required style={roleStyle(selected)} data-problem={!selected} value={draft[key]} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}>
          <option value="">Choose role</option>
          {options.map((r) => (
            <option style={roleStyle(r)} value={r.id} key={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </label>,
      selected ? undefined : 'Choose a role.',
    );
  };
  return (
    <div className="feature-page">
      <div className="page-header text-start mt-0 mb-4">
        <h1>Activity Monitor</h1>
        <p>Automatically assign roles based on member activities (playing, streaming, listening…).</p>
      </div>

      <Guide
        review={review}
        name="Activity roles"
        action="Manage rules"
        state={config.enabled ? 'On' : 'Off'}
        busy={isSaving}
        summary={config.rules.filter((r) => r.enabled).length + ' of ' + config.rules.length + ' rules enabled'}
        finish="Save activity settings"
        unchanged={!isDirty}
        onDiscard={reset}
        onApply={async () => {
          await save({
            ...form,
            rules: form.rules.map((r) => (r.id === selected ? { ...r, name: r.name.trim() } : r)),
          });
          select(undefined);
        }}
        steps={[
          toggle(
            'Monitor member activity?',
            'Pausing preserves all rules. Enabling starts every active rule.',
            form.enabled,
            (enabled) => setForm({ enabled }),
          ),
          step(
            'Which rule needs attention?',
            ruleChanged
              ? 'Save or reset these edits before choosing a different rule.'
              : 'Pick a rule or add one. Skip this to change monitoring only.',
            draft?.name || (draft ? 'New rule' : 'Monitoring only'),
            <div className="guide-choices">
              {form.rules.map((rule) => (
                <button
                  type="button"
                  key={rule.id}
                  aria-pressed={selected === rule.id}
                  disabled={ruleChanged && selected !== rule.id}
                  onClick={() => select(rule.id)}
                >
                  {rule.name || 'New rule'} · {rule.enabled ? 'On' : 'Off'}
                </button>
              ))}
              {!ruleChanged && (
                <button type="button" onClick={addRule}>
                  Add rule
                </button>
              )}
              {ruleChanged && (
                <button
                  type="button"
                  onClick={() => {
                    setForm({ rules: config.rules });
                    select(undefined);
                  }}
                >
                  Reset rule edits
                </button>
              )}
            </div>,
          ),
          ...(draft
            ? [
                step(
                  'What should trigger this role?',
                  'Use a member’s visible Discord activity to assign a role automatically.',
                  draft.name + ' · ' + ACTIVITY_TYPES.find((t) => t.value === draft.activity_type)?.label,
                  <>
                    <label>
                      <span className="required-label">Rule name</span>
                      <input required data-problem={!draft.name.trim()} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
                    </label>
                    {choice(
                      draft.activity_type,
                      (activity_type) => setDraft({ ...draft, activity_type }),
                      ACTIVITY_TYPES.map((t) => [t.value, t.label]),
                    )}
                  </>,
                  !draft.name.trim() ? 'Name your rule.' : undefined,
                ),
                roleStep(
                  draft,
                  'trigger_role_id',
                  'Who qualifies?',
                  'Only members with this role are monitored by this rule.',
                ),
                roleStep(
                  draft,
                  'assigned_role_id',
                  'Which role should they get?',
                  'Give Acosmibot Manage Roles and pick a lower role.',
                ),

                toggle(
                  'Exclude from moderation log?',
                  roleChangeLoggingEnabled
                    ? 'Keep activity assignments out of the role change log.'
                    : 'This applies when role change logging is enabled.',
                  draft.exclude_from_moderation_log ?? true,
                  (exclude_from_moderation_log) => setDraft({ ...draft, exclude_from_moderation_log }),
                  'Exclude',
                  'Include',
                ),
                toggle(
                  'Enable this rule?',
                  form.enabled
                    ? 'This rule takes effect after you save.'
                    : 'Monitoring is paused. Enable it to start assigning roles.',
                  draft.enabled,
                  (enabled) => setDraft({ ...draft, enabled }),
                ),
              ]
            : []),
        ]}
      />
      <section className="dashboard-open-section">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <h3 style={{ margin: 0, fontSize: 18 }}>Activity Rules</h3>
        </div>

        {config.rules.length === 0 ? (
          <div className="text-center p-4">
            <div style={{ color: 'var(--text-muted)', marginBottom: 12 }}>
              <ClipboardList size={40} />
            </div>
            <h4 style={{ color: 'var(--text-primary)', fontSize: 16 }}>No Rules Configured</h4>
            <p className="text-muted">Create your first activity monitoring rule to get started.</p>
          </div>
        ) : (
          <div className="dashboard-record-ledger">
            {config.rules.map((rule) => {
              const type = ACTIVITY_TYPES.find((t) => t.value === rule.activity_type);
              const TypeIcon = type?.icon ?? MessageCircle;
              const trigger = roles.find((r) => r.id === rule.trigger_role_id);
              const assigned = roles.find((r) => r.id === rule.assigned_role_id);
              return (
                <div key={rule.id} className="dashboard-record-row" style={{ opacity: rule.enabled ? 1 : 0.6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                      <span style={{ color: 'var(--primary-color)', display: 'flex' }}>
                        <TypeIcon size={22} />
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontWeight: 600,
                            color: 'var(--text-primary)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {rule.name}
                        </div>
                        <div
                          style={{
                            fontSize: 11,
                            color: 'var(--text-muted)',
                            textTransform: 'uppercase',
                            letterSpacing: '0.04em',
                          }}
                        >
                          {type?.label ?? rule.activity_type}
                        </div>
                      </div>
                    </div>
                    <span>{!rule.enabled ? 'Off' : config.enabled ? 'On' : 'Paused'}</span>{' '}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '14px 0' }}>
                    <RoleBox label="Monitor" name={trigger?.name} color={roleColor(trigger?.color)} />
                    <ArrowRight size={16} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                    <RoleBox label="Assign" name={assigned?.name} color={roleColor(assigned?.color)} />
                  </div>

                  <small className="d-block text-muted mb-3">
                    Role change log · {rule.exclude_from_moderation_log !== false
                      ? 'Excluded' : roleChangeLoggingEnabled ? 'Included' : 'Logging off'}
                  </small>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      className="btn btn-sm"
                      disabled={isSaving || isDirty}
                      onClick={() => setDeleting(rule)}
                      style={{
                        border: '1px solid var(--error-color, #FF4444)',
                        color: 'var(--error-color, #FF4444)',
                        background: 'transparent',
                      }}
                    >
                      <Trash2 size={13} style={{ verticalAlign: '-0.125em' }} /> Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
      {deleting && (
        <ConfirmModal
          title="Delete rule"
          message={`Are you sure you want to delete "${deleting.name}"?`}
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            const rule = deleting;
            setDeleting(null);

            void save({ ...config, rules: config.rules.filter((r) => r.id !== rule.id) }).catch((error) =>
              showToast(error.message, 'error'),
            );
          }}
        />
      )}
    </div>
  );
};

const RoleBox: React.FC<{ label: string; name?: string; color: string }> = ({ label, name, color }) => (
  <div
    style={{
      flex: 1,
      minWidth: 0,
      background: 'var(--bg-tertiary)',
      borderRadius: 8,
      padding: '8px 10px',
    }}
  >
    <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
      {label}
    </div>
    <div
      style={{
        fontSize: 13,
        fontWeight: 600,
        color,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
      }}
    >
      {name ?? 'Unknown Role'}
    </div>
  </div>
);
const ConfirmModal: React.FC<{
  title: string;
  message: string;
  onCancel: () => void;
  onConfirm: () => void;
}> = ({ title, message, onCancel, onConfirm }) => (
  <ModalShell onClose={onCancel}>
    <h3 style={{ margin: '0 0 8px', fontSize: 18, fontWeight: 800, color: 'var(--text-primary)' }}>{title}</h3>
    <p style={{ margin: '0 0 20px', color: 'var(--text-secondary)', fontSize: 14 }}>{message}</p>
    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
      <button className="btn" onClick={onCancel}>
        Cancel
      </button>
      <button
        className="btn"
        onClick={onConfirm}
        style={{
          border: '1px solid var(--error-color, #FF4444)',
          color: 'var(--error-color, #FF4444)',
          background: 'transparent',
        }}
      >
        Delete
      </button>
    </div>
  </ModalShell>
);

const ModalShell: React.FC<{ onClose: () => void; children: React.ReactNode }> = ({ onClose, children }) => (
  <div
    onClick={onClose}
    style={{
      position: 'fixed',
      inset: 0,
      background: 'rgba(0,0,0,0.6)',
      zIndex: 1000,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 20,
    }}
  >
    <div
      onClick={(e) => e.stopPropagation()}
      style={{
        background: 'var(--bg-card)',
        border: '1px solid var(--border-cyan)',
        borderRadius: 16,
        padding: 24,
        maxWidth: 480,
        width: '100%',
        maxHeight: '85vh',
        overflowY: 'auto',
        boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
      }}
    >
      {children}
    </div>
  </div>
);
