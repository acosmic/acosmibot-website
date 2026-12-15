import { TemplateField, TemplateText } from '@/features/setup/TemplateField';
import { SavedSettings } from '@/features/setup/SavedSettings';
import { Guide, step, toggle, choice } from '@/features/setup/Guide';
import React from 'react';
import { useParams } from 'react-router-dom';
import { useBannedUsersConfig } from './useBannedUsersConfig';
import { MemberSearchInput } from '@/components/ui/MemberSearchInput';
import { LoadingSpinner, LoadFailed } from '@/components/ui';
import { useDirtyState } from '@/hooks/useDirtyState';
import { BannedUsersConfig, BannedUserEntry, MemberSearchResult } from '@/api/bannedUsers';

export const BannedUsersPage: React.FC = () => {
  const { guildId } = useParams<{ guildId: string }>();
  const { data, isLoading, save, isSaving } = useBannedUsersConfig(guildId!);
  const { form, setForm, isDirty, resetForm, review } = useDirtyState<BannedUsersConfig>(data);

  if (isLoading) return <LoadingSpinner />;
  if (!form || !data) return <LoadFailed title="Banned users didn't load" />;

  const handleSelectMember = (member: MemberSearchResult) => {
    if (form.users.some((u) => u.user_id === member.user_id)) return;
    const entry: BannedUserEntry = {
      user_id: member.user_id,
      username: member.nickname || member.username,
      avatar_url: member.avatar_url,
      banned_at: '',
      banned_by: '',
    };
    setForm({ users: [...form.users, entry] });
  };

  const handleUnban = (userId: string) => {
    setForm({ users: form.users.filter((u) => u.user_id !== userId) });
  };

  const displayName = (entry: BannedUserEntry) => entry.username || entry.user_id;

  return (
    <div className="feature-page">
      <div className="page-header text-start mt-0 mb-4">
        <h1>Banned Users</h1>
        <p>Prevent specific members from using any acosmibot feature in this server.</p>
      </div>

      <Guide
        onDiscard={resetForm}
        summary={data.users.length + ' members on the list'}
        overview={<SavedSettings items={[
          [data.enabled ? 'Restricted members' : 'Saved list', data.users.map(displayName).join(', ') || 'No members selected'],
        ]} />}
        review={review}
        name="Bot restrictions"
        action="Review access"
        finish="Save restrictions"
        busy={isSaving}
        unchanged={!isDirty}
        onApply={() => save(form)}
        state={data.enabled ? 'On' : 'Off'}
        steps={[
          toggle(
            'Enforce the restriction list?',
            'Pausing gives everyone on this list access again.',
            form.enabled,
            (enabled) => setForm({ enabled }),
          ),
          step(
            'Who should be restricted?',
            'Blocked members keep server access but can’t use Acosmibot.',
            form.users.map(displayName).join(', ') || 'No members',
            <>
              {' '}
              <div className="small text-muted mb-3">
                Search for a server member by username or nickname. Server admins cannot be banned.
              </div>
              <MemberSearchInput
                guildId={guildId!}
                onSelect={handleSelectMember}
                excludeUserIds={form.users.map((u) => u.user_id)}
                placeholder="Search by username…"
              />
              {form.users.length === 0 ? (
                <p className="text-muted small">No users are currently banned.</p>
              ) : (
                <div>
                  {form.users.map((entry) => (
                    <div
                      key={entry.user_id}
                      className="d-flex align-items-center gap-3 p-2 rounded mb-2"
                      style={{ background: 'var(--bg-tertiary)' }}
                    >
                      {entry.avatar_url ? (
                        <img
                          src={entry.avatar_url}
                          alt=""
                          style={{ width: 32, height: 32, borderRadius: '50%', flexShrink: 0 }}
                        />
                      ) : (
                        <div
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: '50%',
                            background: 'var(--bg-secondary)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 13,
                            fontWeight: 'bold',
                            flexShrink: 0,
                          }}
                        >
                          {displayName(entry).charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="flex-grow-1">
                        <div className="fw-bold small">{displayName(entry)}</div>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{entry.user_id}</div>
                      </div>
                      <button
                        className="btn btn-sm"
                        onClick={() => handleUnban(entry.user_id)}
                        style={{
                          background: 'transparent',
                          border: '1px solid var(--error-color)',
                          color: 'var(--error-color)',
                          padding: '2px 10px',
                        }}
                      >
                        Unban
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>,
          ),
          step(
            'How should the bot respond?',
            'The same response applies to everyone on this list.',
            form.response_mode,
            choice(form.response_mode, (response_mode) => setForm({ response_mode }), [
              ['ignore', 'Ignore silently'],
              ['dm', 'Private message'],
              ['channel', 'Public reply'],
            ]),
          ),
          ...(form.response_mode === 'ignore'
            ? []
            : [
                step(
                  'What should the message say?',
                  form.response_mode === 'dm'
                    ? 'Only the member sees this message.'
                    : 'Everyone in the channel can see this reply.',
                  form.response_mode === 'dm'
                    ? <TemplateText variables={['{guild_name}']} value={form.dm_message} />
                    : <TemplateText variables={['{user_mention}']} value={form.channel_message} />,
                  <>
                    {' '}
                    {form.response_mode === 'dm' && (
                      <div className="mb-3">
                        <label className="form-label mb-2 d-block">DM Message</label>
                        <div className="small text-muted mb-2">
                          Variable <code className="guide-token">{'{guild_name}'}</code>
                        </div>
                        <TemplateField variables={['{guild_name}']} aria-label="DM Message"
                          className="form-control"
                          rows={3}
                          maxLength={1000}
                          value={form.dm_message}
                          onChange={(e) => setForm({ dm_message: e.target.value })}
                        />
                        <div className="small text-muted mt-1">{form.dm_message.length} / 1000</div>
                      </div>
                    )}
                    {form.response_mode === 'channel' && (
                      <div className="mb-3">
                        <label className="form-label mb-2 d-block">Channel Message</label>
                        <div className="small text-muted mb-2">
                          Variable <code className="guide-token">{'{user_mention}'}</code>
                        </div>
                        <TemplateField variables={['{user_mention}']} aria-label="Channel Message"
                          className="form-control"
                          rows={3}
                          maxLength={1000}
                          value={form.channel_message}
                          onChange={(e) => setForm({ channel_message: e.target.value })}
                        />
                        <div className="small text-muted mt-1">{form.channel_message.length} / 1000</div>
                      </div>
                    )}
                  </>,
                ),
              ]),
        ]}
      />
    </div>
  );
};
