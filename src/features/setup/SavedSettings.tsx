import type { ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { useGuildChannels } from '@/hooks/useGuildChannels';

/** Render persisted values only. The dialog owns the draft and validation. */
export function SavedSettings({ items }: { items: readonly (readonly [string, ReactNode])[] }) {
  return (
    <dl className="saved-settings">
      {items.map(([name, value]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{typeof value === 'boolean' ? <SavedState on={value} /> : value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function SavedState({ on, children }: { on: boolean; children?: ReactNode }) {
  return <span className="saved-state" data-on={on}>{children ?? (on ? 'On' : 'Off')}</span>;
}

export function SavedChannel({ id, empty = 'None' }: { id?: string | null; empty?: string }) {
  const { guildId = '' } = useParams();
  const channels = useGuildChannels(guildId);
  if (!id) return <>{empty}</>;
  if (channels.isLoading) return <>Loading…</>;
  const channel = channels.data?.find((c) => c.id === id);
  return <>{channel ? '#' + channel.name : 'Channel unavailable'}</>;
}
