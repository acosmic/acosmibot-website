/**
 * Managers (§11.4, §12.10): people the broadcaster gives dashboard access by
 * hand (editor or moderator), next to the editors and moderators synced from
 * Twitch. Broadcaster only; the API checks the role on every request, so a
 * removed manager loses access on their next request.
 */
import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw, UserPlus } from 'lucide-react';
import { ConfirmDialog } from '@/components/ui';
import type { SectionProps } from '../types';
import {
  EmptyState,
  Field,
  Panel,
  RecordTable,
  SectionPage,
  UserLookupInput,
  When,
  isTwitchApiError,
  tk,
  twitchErrorMessage,
  twitchRetry,
  useChannelMutation,
  type Column,
} from '../shared/ui';
import { managersApi } from './api';
import {
  MANAGER_ROLE_HELP,
  SYNCED_SOURCE_LABELS,
  groupSynced,
  managerLoginProblem,
  normalizeLogin,
  type ManagerRole,
  type ManualManager,
} from './model';

type SyncedRow = ReturnType<typeof groupSynced>[number];

export const ManagersPage: React.FC<SectionProps> = ({ channelId, channel }) => {
  const key = tk(channelId, 'managers');
  const list = useQuery({ queryKey: key, queryFn: () => managersApi.list(channelId), retry: twitchRetry });
  const manual = list.data?.manual ?? [];
  const synced = groupSynced(list.data?.synced ?? []);
  const limit = list.data?.limit ?? 50;

  const [login, setLogin] = useState('');
  const [role, setRole] = useState<ManagerRole>('moderator');
  const [problem, setProblem] = useState<string | null>(null);
  const [removing, setRemoving] = useState<ManualManager | null>(null);

  const add = useChannelMutation({
    mutationFn: (input: { login: string; role: ManagerRole }) => managersApi.add(channelId, input.login, input.role),
    invalidate: [key],
    successMessage: (result) => (result.updated
      ? `${result.manager.login} is now ${result.manager.role === 'editor' ? 'an editor' : 'a moderator'}.`
      : `${result.manager.login} was added.`),
    errorMessage: false,
    onSuccess: () => { setLogin(''); setProblem(null); },
    onError: (error) => {
      setProblem(isTwitchApiError(error, 'not_found')
        ? 'No Twitch account has that username.'
        : isTwitchApiError(error, 'limit_reached')
          ? `A channel can have at most ${limit} managers.`
          : twitchErrorMessage(error));
    },
  });
  const remove = useChannelMutation({
    mutationFn: (manager: ManualManager) => managersApi.remove(channelId, manager.user_id),
    invalidate: [key],
    successMessage: 'Access removed.',
    errorMessage: 'Could not remove the manager.',
    onSuccess: () => setRemoving(null),
    onError: () => setRemoving(null),
  });
  const sync = useChannelMutation({
    mutationFn: () => managersApi.sync(channelId),
    invalidate: [key],
    successMessage: (result) => `Synced ${result.editors} editor${result.editors === 1 ? '' : 's'} and ${result.moderators} moderator${result.moderators === 1 ? '' : 's'} from Twitch.`,
    errorMessage: 'Could not sync from Twitch.',
  });

  const submit = () => {
    const found = managerLoginProblem(login, channel.login);
    setProblem(found);
    if (!found) add.mutate({ login: normalizeLogin(login), role });
  };

  const manualColumns: Column<ManualManager>[] = [
    { key: 'login', header: 'Username', primary: true, render: (row) => row.login },
    {
      key: 'role', header: 'Access',
      render: (row) => (row.role === 'editor' ? 'Editor' : 'Moderator'),
    },
    { key: 'added', header: 'Added', hideOnMobile: true, render: (row) => <When value={row.created_at} /> },
  ];
  const syncedColumns: Column<SyncedRow>[] = [
    { key: 'login', header: 'Username', primary: true, render: (row) => row.login },
    {
      key: 'role', header: 'Access',
      render: (row) => (row.role === 'editor' ? 'Editor' : 'Moderator'),
    },
    { key: 'source', header: 'From Twitch', render: (row) => row.sources.map((source) => SYNCED_SOURCE_LABELS[source]).join(', ') },
  ];

  return (
    <SectionPage
      title="Managers"
      description="Choose who can use this dashboard. Your Twitch editors and moderators get access automatically; add anyone else here."
      query={list}
    >
      <Panel
        flush title="Added here"
        description="They sign in with their own Twitch account and see this channel in their dashboard."
      >
        <RecordTable
          rows={manual} columns={manualColumns} rowKey={(row) => row.user_id} caption="Managers added here"
          toolbar={(
            <>
              <form className="tw-toolbar" onSubmit={(event) => { event.preventDefault(); submit(); }} noValidate>
                <UserLookupInput value={login} onChange={(value) => { setLogin(value); setProblem(null); }} label="Twitch username"
                  disabled={add.isPending} required />
                <Field label="Access">
                  {(control) => (
                    <select {...control} className="form-select" value={role} disabled={add.isPending}
                      onChange={(event) => setRole(event.target.value === 'editor' ? 'editor' : 'moderator')}>
                      <option value="moderator">Moderator</option>
                      <option value="editor">Editor</option>
                    </select>
                  )}
                </Field>
                <button type="submit" className="btn primary" disabled={add.isPending || manual.length >= limit} aria-busy={add.isPending}>
                  <UserPlus size={16} aria-hidden="true" /> {add.isPending ? 'Adding…' : 'Add manager'}
                </button>
              </form>
              {problem ? <p className="tw-field__error" role="alert">{problem}</p> : <p className="tw-field__help">{MANAGER_ROLE_HELP[role]}</p>}
            </>
          )}
          rowActions={(row) => (
            <button type="button" className="btn" aria-label={`Remove ${row.login}`} onClick={() => setRemoving(row)}>Remove</button>
          )}
          footer={<span className="tw-muted">{manual.length} of {limit} managers</span>}
          empty={<EmptyState title="No managers added yet" description="People you add here can open this channel’s dashboard with the access you choose." />}
        />
      </Panel>

      <Panel
        flush title="From Twitch"
        description="Your Twitch editors become editors here and your Twitch moderators become moderators. Change them on Twitch; this list refreshes every few hours."
        actions={(
          <button type="button" className="btn" onClick={() => sync.mutate()} disabled={sync.isPending} aria-busy={sync.isPending}>
            <RefreshCw size={16} aria-hidden="true" /> {sync.isPending ? 'Syncing…' : 'Sync now'}
          </button>
        )}
      >
        <RecordTable
          rows={synced} columns={syncedColumns} rowKey={(row) => row.user_id} caption="Editors and moderators from Twitch"
          empty={<EmptyState title="No editors or moderators synced" description="Editors and moderators you add on Twitch appear here after the next sync." />}
        />
      </Panel>

      {removing && (
        <ConfirmDialog
          kicker="Remove manager" title={`Remove ${removing.login}?`} confirmLabel="Remove access"
          pending={remove.isPending} onConfirm={() => remove.mutate(removing)} onClose={() => setRemoving(null)}
        >
          <p>
            {removing.login} loses the access you gave them here on their next page load. If they are also an editor or
            moderator on Twitch, that access stays until you change it on Twitch.
          </p>
        </ConfirmDialog>
      )}
    </SectionPage>
  );
};
