import { same, type Change } from '../../hooks/formChanges.ts';
import type { Streamer } from '@/types/features';

function notifications(creator: Streamer) {
  const targets = [
    ...(creator.mention_everyone ? ['@everyone'] : []),
    ...(creator.mention_here ? ['@here'] : []),
    ...(creator.mention_role_ids ?? []),
  ];
  return targets.length ? targets : 'No pings';
}

// Keep the roster atomic for saving and reconciliation. Expand only the review.
export function creatorChanges(change: Change): Change[] {
  if (change.path !== 'tracked_streamers') return [change];
  const before = (change.before ?? []) as Streamer[];
  const after = (change.after ?? []) as Streamer[];
  const key = (s: Streamer) => s.channel_id || s.username;
  const saved = new Map(before.map(s => [key(s), s]));
  const rows: Change[] = [];

  for (const creator of after) {
    const id = key(creator);
    const previous = saved.get(id);
    if (!previous) {
      rows.push({ path: 'added.' + id, label: creator.username, before: 'Not tracked',
        after: creator.enabled ? 'Selected' : 'Paused' });
    } else {
      saved.delete(id);
    }
    const compare = (field: string, title: string, from: unknown, to: unknown) => {
      if (!same(from, to)) {
        rows.push({ path: id + '.' + field, label: creator.username + ' · ' + title, before: from, after: to });
      }
    };
    if (previous) {
      compare('isValid', 'Verified', previous.isValid, creator.isValid);
      compare('username', 'Username', previous.username, creator.username);
      compare('enabled', 'Alerts', previous.enabled, creator.enabled);
    }
    compare('mention_role_ids', 'Notifications', previous ? notifications(previous) : 'No pings', notifications(creator));
    compare('custom_message', 'Custom message', previous?.custom_message || null, creator.custom_message || null);
    compare('skip_vod_check', 'Skip VOD check', previous?.skip_vod_check ?? false, creator.skip_vod_check);
  }
  for (const [id, creator] of saved) {
    rows.push({ path: 'removed.' + id, label: creator.username,
      before: creator.enabled ? 'Selected' : 'Paused', after: 'Removed' });
  }
  if (!rows.length) {
    rows.push({path: change.path, label: 'Creators', before: before.map(s => s.username), after: after.map(s => s.username)});
  }
  return rows;
}
