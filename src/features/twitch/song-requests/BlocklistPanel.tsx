/** Blocked videos, YouTube channels and title words (§12.7). Moderators can edit; the bot applies changes at once. */
import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { LoadFailed, LoadingSpinner } from '@/components/ui';
import {
  EmptyState, Field, Panel, RecordTable, When, isTwitchApiError, tk, twitchErrorMessage, twitchRetry,
  useChannelMutation, type Column,
} from '../shared/ui';
import { songsApi } from './api';
import { SONG_LIMITS, blockKindLabel, blockProblem, type BlockKind, type SongBlock } from './model';

export const BlocklistPanel: React.FC<{ channelId: string }> = ({ channelId }) => {
  const key = tk(channelId, 'songs', 'blocklist');
  const list = useQuery({ queryKey: key, queryFn: () => songsApi.blocklist(channelId), retry: twitchRetry });
  const [kind, setKind] = useState<BlockKind>('term');
  const [value, setValue] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  const add = useChannelMutation({
    mutationFn: (vars: { kind: BlockKind; value: string }) => songsApi.addBlock(channelId, vars.kind, vars.value),
    invalidate: [key],
    successMessage: 'Added to the blocklist',
    errorMessage: false,
    onSuccess: () => { setValue(''); setProblem(null); },
  });
  const remove = useChannelMutation({
    mutationFn: (id: number) => songsApi.removeBlock(channelId, id),
    invalidate: [key],
    successMessage: 'Removed from the blocklist',
    errorMessage: 'Could not remove the entry.',
  });

  if (list.isLoadingError) {
    return <LoadFailed title="The blocklist didn't load" message={twitchErrorMessage(list.error)} onRetry={() => list.refetch()} />;
  }
  if (list.isPending) return <LoadingSpinner />;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const found = blockProblem(kind, value);
    setProblem(found);
    if (!found) add.mutate({ kind, value: value.trim() });
  };
  const serverError = add.error
    ? (isTwitchApiError(add.error, 'limit_reached') ? 'The blocklist is full.' : twitchErrorMessage(add.error))
    : null;

  const columns: Column<SongBlock>[] = [
    { key: 'kind', header: 'Type', width: '170px', render: (row) => blockKindLabel(row.kind) },
    { key: 'value', header: 'Blocked', primary: true, clip: true, render: (row) => <span className="tw-clip" title={row.value}>{row.value}</span> },
    { key: 'when', header: 'Added', hideOnMobile: true, render: (row) => <When value={row.created_at} /> },
  ];
  const help = kind === 'term'
    ? 'Any song whose title contains this word or phrase is refused (case does not matter).'
    : kind === 'channel'
      ? 'A YouTube channel id, 24 characters starting with UC.'
      : 'A YouTube link or an 11 character video id.';

  return (
    <Panel flush title="Blocklist" description="Songs that match are refused when a viewer requests them.">
      <RecordTable
        rows={list.data.items} columns={columns} rowKey={(row) => row.id} caption="Blocklist"
        toolbar={(
          <>
            <form className="tw-toolbar" onSubmit={submit} noValidate>
              <Field label="Block a">
                {(control) => (
                  <select {...control} className="form-select" value={kind} onChange={(event) => { setKind(event.target.value as BlockKind); setProblem(null); }}>
                    <option value="term">Word in the title</option>
                    <option value="video">Video</option>
                    <option value="channel">YouTube channel</option>
                  </select>
                )}
              </Field>
              <Field label={kind === 'term' ? 'Word or phrase' : kind === 'channel' ? 'Channel id' : 'Link or video id'} className="tw-grow">
                {(control) => (
                  <input {...control} className="form-control" type="text" maxLength={kind === 'term' ? SONG_LIMITS.termMax : SONG_LIMITS.inputMax}
                    value={value} autoComplete="off" onChange={(event) => { setValue(event.target.value); setProblem(null); }} />
                )}
              </Field>
              <button type="submit" className="btn primary" disabled={add.isPending}><Plus size={16} aria-hidden="true" /> {add.isPending ? 'Adding…' : 'Block'}</button>
            </form>
            {problem ?? serverError
              ? <p className="tw-field__error" role="alert">{problem ?? serverError}</p>
              : <p className="tw-field__help">{help}</p>}
          </>
        )}
        rowActions={(row) => (
          <button type="button" className="btn" aria-label={`Remove ${row.value} from the blocklist`} onClick={() => remove.mutate(row.id)}
            disabled={remove.isPending}>Remove</button>
        )}
        footer={<span className="tw-muted">{list.data.items.length} of {list.data.limit} entries</span>}
        empty={<EmptyState title="Nothing is blocked" description="Add a video, a YouTube channel or a title word to refuse matching songs." />}
      />
    </Panel>
  );
};
