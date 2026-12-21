import test from 'node:test';
import assert from 'node:assert/strict';
import { changesBetween } from '../src/hooks/formChanges.ts';
import { creatorChanges } from '../src/features/streaming/creatorChanges.ts';

const roster = ['first_name', 'second', 'third', 'fourth', 'ashboish'].map((username, i) => ({
  platform: 'twitch', username, channel_id: null, enabled: true, isValid: true,
  mention_role_ids: i === 0 ? ['123'] : [], mention_everyone: false, mention_here: false,
  custom_message: null, skip_vod_check: false,
}));

test('one notification edit produces one review row while saving the roster as a unit', () => {
  const draft = roster.map((s, i) => i === 4 ? {...s, mention_everyone: true} : s);
  const changes = changesBetween({tracked_streamers: roster}, {tracked_streamers: draft});
  assert.equal(changes[0].path, 'tracked_streamers');
  assert.deepEqual(changes.flatMap(creatorChanges), [{
    path: 'ashboish.mention_role_ids', label: 'ashboish · Notifications',
    before: 'No pings', after: ['@everyone'],
  }]);
});

test('match creators across removals, preserve names and group all ping targets', () => {
  const draft = [{...roster[0], mention_here: true, mention_role_ids: ['456']},
    ...roster.slice(2), {...roster[1], username: 'new_name', enabled: false}];
  const rows = creatorChanges({path: 'tracked_streamers', before: roster, after: draft});
  assert.deepEqual(rows.map(r => [r.label, r.before, r.after]), [
    ['first_name · Notifications', ['123'], ['@here', '456']],
    ['new_name', 'Not tracked', 'Paused'],
    ['second', 'Selected', 'Removed'],
  ]);
});

test('show each edited setting and keep unrelated changes intact', () => {
  const draft = [{...roster[0], enabled: false, custom_message: 'Live!', skip_vod_check: true}];
  const rows = creatorChanges({path: 'tracked_streamers', before: roster.slice(0, 1), after: draft});
  assert.deepEqual(rows.map(r => r.after), [false, 'Live!', true]);
  const other = {path: 'enabled', before: false, after: true};
  assert.deepEqual(creatorChanges(other), [other]);
});
