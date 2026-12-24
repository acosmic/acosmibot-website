/**
 * Public command list, `/t/:login/commands` (§11.1, §12.1). Reads
 * `GET /public/:login/commands` without a session. The API already leaves out
 * hidden and disabled commands and replaces custom API calls with
 * "[custom API]"; everything is rendered as plain text.
 */
import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LoadFailed, LoadingSpinner } from '@/components/ui';
import { publicKey } from '../shared/queryKeys';
import { twitchRetry } from '../shared/api';
import { EmptyState, SearchField, StatusChip, levelLabel } from '../shared/ui';
import { publicCommandsApi } from './api';
import { filterCommands, type PublicCustomCommand, type PublicDefaultCommand } from './model';
import './commands.css';

/** Only when it is not for everyone: a label on every row says nothing. */
const LevelTag: React.FC<{ name: string }> = ({ name }) => (name === 'everyone' ? null : <StatusChip tone="neutral">{levelLabel(name)}</StatusChip>);

const CustomItem: React.FC<{ command: PublicCustomCommand }> = ({ command }) => (
  <li className="tw-cmd-public__item">
    <div className="tw-cmd-public__head">
      <code className="tw-cmd-public__name">{command.name}</code>
      {command.aliases.length > 0 && <span className="tw-muted">also {command.aliases.join(', ')}</span>}
      <LevelTag name={command.level_name} />
    </div>
    {command.description && <p className="tw-cmd-public__description">{command.description}</p>}
    <p className="tw-cmd-public__response">{command.response}</p>
  </li>
);

const DefaultItem: React.FC<{ command: PublicDefaultCommand }> = ({ command }) => (
  <li className="tw-cmd-public__item">
    <div className="tw-cmd-public__head">
      <code className="tw-cmd-public__name">{command.usage || command.trigger}</code>
      {command.aliases.length > 0 && <span className="tw-muted">also {command.aliases.join(', ')}</span>}
      <LevelTag name={command.level_name} />
    </div>
    <p className="tw-cmd-public__description">{command.description}</p>
  </li>
);

export const PublicCommandsPage: React.FC<{ login: string }> = ({ login }) => {
  const [search, setSearch] = useState('');
  const query = useQuery({
    queryKey: publicKey(login, 'commands'),
    queryFn: () => publicCommandsApi.list(login),
    retry: twitchRetry,
    staleTime: 60_000,
  });

  if (query.isLoadingError) {
    return (
      <LoadFailed
        title="Commands didn't load"
        message={`${query.error instanceof Error ? query.error.message : 'Something went wrong.'} Try again in a moment.`}
        onRetry={() => query.refetch()}
      />
    );
  }
  if (query.isPending) return <LoadingSpinner />;

  const custom = filterCommands(query.data.custom, search);
  const needle = search.trim().toLowerCase();
  const defaults = query.data.defaults.filter((item) => !needle
    || item.trigger.includes(needle) || item.aliases.some((alias) => alias.includes(needle))
    || item.description.toLowerCase().includes(needle));

  return (
    <section aria-labelledby="tw-public-commands-title" className="tw-stack">
      <h2 id="tw-public-commands-title" className="tw-section-title">Commands</h2>
      <SearchField label="Search commands" value={search} onChange={setSearch} />
      <div aria-live="polite" className="tw-stack">
        <section aria-labelledby="tw-public-commands-custom">
          <h3 id="tw-public-commands-custom" className="tw-subhead tw-note">Channel commands</h3>
          {custom.length === 0 ? (
            <EmptyState
              title={needle ? 'No channel commands match' : 'No channel commands yet'}
              description={needle ? 'Try another word.' : 'This channel has not published any commands of its own.'}
            />
          ) : (
            <ul className="tw-cmd-public">
              {custom.map((command) => <CustomItem key={command.name} command={command} />)}
            </ul>
          )}
        </section>
        <section aria-labelledby="tw-public-commands-defaults">
          <h3 id="tw-public-commands-defaults" className="tw-subhead tw-note">Built-in commands</h3>
          {defaults.length === 0 ? (
            <EmptyState title="No built-in commands match" description="Try another word." />
          ) : (
            <ul className="tw-cmd-public">
              {defaults.map((command) => <DefaultItem key={command.trigger} command={command} />)}
            </ul>
          )}
        </section>
      </div>
    </section>
  );
};
