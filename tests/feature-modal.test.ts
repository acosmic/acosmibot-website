import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import { tasks, type Task } from '../src/features/setup/tasks.ts';

const editors: Record<Task, string> = {
  'event-horizon': 'games/GamesPage',
  games: 'games/GamesPage',
  'reaction-roles': 'reaction-roles/ReactionRoleBuilderPage',
  embeds: 'embeds/EmbedBuilderPage',
  leveling: 'leveling/LevelingPage',
  ai: 'ai/AiPage',
  twitch: 'streaming/StreamPlatformFeature',
  kick: 'streaming/StreamPlatformFeature',
  youtube: 'streaming/StreamPlatformFeature',
  'x-alerts': 'x-alerts/XAlertsPage',
  'custom-commands': 'custom-commands/CustomCommandsPage',
  'activity-monitor': 'activity-monitor/ActivityMonitorPage',
  'banned-users': 'banned-users/BannedUsersPage',
  moderation: 'moderation/ModerationPage',
  music: 'music/MusicPage',
  'better-embeds': 'better-embeds/BetterEmbedsPage',
  analytics: 'analytics/GuildAnalyticsPage',
  jail: 'jail/JailPage',
  polymorph: 'polymorph/PolymorphPage',
  giveaway: 'giveaway/GiveawayPage',
  'server-branding': 'server-branding/ServerBrandingPage',
};
function source(page: string) {
  return readFileSync(new URL(`../src/features/${page}.tsx`, import.meta.url), 'utf8');
}

test('every server setup destination has one modal and no second configuration form', () => {
  assert.deepEqual(Object.keys(editors).sort(), Object.keys(tasks).sort());
  for (const page of new Set([...Object.values(editors), 'billing/BillingPage'])) {
    const file = ts.createSourceFile(page + '.tsx', source(page), ts.ScriptTarget.Latest, true);
    let count = 0;
    const visit = (node: ts.Node) => {
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
        const name = node.tagName.getText(file);
        if (name === 'Guide') {
          count++;
          const attrs = node.attributes.properties.filter(ts.isJsxAttribute).map((a) => a.name.getText(file));
          for (const key of ['steps', 'finish', 'onApply'])
            assert.ok(attrs.includes(key), page + ' missing ' + key);
          assert.ok(attrs.includes('library') || attrs.includes('onDiscard'), page);
          return;
        }
        assert.ok(
          !['SaveBar', 'RuleEditorModal', 'FeatureToggle', 'ChannelSelect', 'RoleMultiSelect'].includes(name),
          page + ' has a second editor control ' + name,
        );
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
    assert.equal(count, 1, page);
  }
});

test('new records and saved items use the same fields, including advanced controls', () => {
  for (const key of ['embeds', 'reaction-roles', 'custom-commands'] as const) {
    const body = source(editors[key]);
    assert.match(body, /<Guide\s[^>]*?\bstartOpen\b/);
    assert.match(body, /useSnapshotDirty\(/);
    assert.doesNotMatch(body, /Guide me|server-builder-grid|full editor/);
  }
  assert.match(source(editors.embeds), /<ImageUrlRow/);
  assert.match(source(editors['reaction-roles']), /<RoleMultiSelect\s+assignableOnly/);
  assert.match(source(editors['custom-commands']), /auto_delete_output_seconds/);
  assert.match(source(editors.leveling), /<LevelMappingRow/);
  assert.match(source(editors.moderation), /<ChannelMultiSelect/);
});

test('review waits for saves, blocks conflicts and preserves the only editor when discovery is off', () => {
  const guide = source('setup/Guide');
  assert.doesNotMatch(guide, /guidedSetupEnabled/);
  assert.match(guide, /await fn\(\)/);
  assert.match(guide, /pending \|\| issue \|\| invalid \|\| conflicts/);
  assert.match(guide, /disabled=\{blocked \|\| unchanged\}/);
  assert.match(guide, /disabled=\{blocked\}[\s\S]*?submit\(onDraft\)/);
  assert.match(guide, /go\(i, true\)/);
  assert.match(guide, /returnToReview \? steps.length : position \+ 1/);
});
