import assert from 'node:assert/strict';
import test from 'node:test';
import {
  accountLabel,
  effectsWithoutReward,
  isTwitchNotConnected,
  linkedAccountMissing,
  listWords,
  mergeSubscriptions,
  orderAccounts,
  ownerPossessive,
  parseAccountParam,
  parseTwitchResult,
  pickAccount,
  plainError,
  readTwitchReturn,
  rewardCost,
  rewardNote,
  rewardsQueryKey,
  TWITCH_RESULTS,
  twitchConnectHref,
  twitchListening,
  twitchQueryKey,
  twitchReturnNotice,
  withoutTwitchResult,
  withRewardMapping,
} from '../src/utils/streamAlertAccounts.ts';

const mine = { id: 3, is_own: true, owner_username: 'Acosmic' };
const novas = { id: 7, is_own: false, owner_username: 'Nova' };
const echos = { id: 5, is_own: false, owner_username: 'echo' };

test('the ?account= value is read only as a plain positive number', () => {
  assert.equal(parseAccountParam('7'), 7);
  for (const value of [null, undefined, '', '0', '-7', '7.5', '07', ' 7', '7abc', 'abc', '1e3', '99999999999999999']) {
    assert.equal(parseAccountParam(value), null, String(value));
  }
});

test('a link to an account you can open wins over your own account', () => {
  assert.equal(pickAccount([mine, novas, echos], '7', 3), novas);
  assert.equal(pickAccount([mine, novas, echos], '3', 3), mine);
});

test('without a usable link the page falls back to your own account, else the first', () => {
  assert.equal(pickAccount([novas, mine], null, 3), mine);
  assert.equal(pickAccount([novas, mine], '', 3), mine);
  assert.equal(pickAccount([novas, mine], 'nope', 3), mine);
  // An account you cannot open (or that does not exist) is never selected.
  assert.equal(pickAccount([novas, mine], '99', 3), mine);
  // An editor with no account of their own lands on the first one they edit.
  assert.equal(pickAccount([novas, echos], null, null), novas);
  assert.equal(pickAccount([novas, echos], '99', null), novas);
  // own_account_id pointing at an account missing from the list is ignored too.
  assert.equal(pickAccount([novas, echos], null, 3), novas);
  assert.equal(pickAccount([], '7', null), null);
  assert.equal(pickAccount([], null, 3), null);
});

test('a link is reported as missed only when it names an account that is not in the list', () => {
  assert.equal(linkedAccountMissing([mine, novas], null), false);
  assert.equal(linkedAccountMissing([mine, novas], ''), false);
  assert.equal(linkedAccountMissing([mine, novas], '7'), false);
  assert.equal(linkedAccountMissing([mine, novas], '99'), true);
  assert.equal(linkedAccountMissing([mine, novas], 'junk'), true);
  assert.equal(linkedAccountMissing([], '7'), true);
});

test('the switcher lists your own account first, then the others by owner name', () => {
  const input = [novas, echos, mine];
  assert.deepEqual(orderAccounts(input).map((account) => account.id), [3, 5, 7]);
  assert.deepEqual(input.map((account) => account.id), [7, 5, 3]);
  assert.deepEqual(orderAccounts([novas, echos]).map((account) => account.id), [5, 7]);
});

test('accounts are labelled "Yours" or by their owner', () => {
  assert.equal(accountLabel(mine), 'Yours');
  assert.equal(accountLabel(novas), "Nova's");
  assert.equal(ownerPossessive('  '), "Someone's");
});

test('request failures read as plain sentences', () => {
  assert.equal(plainError(new Error('owner_required')), 'Only the owner of these stream alerts can do that.');
  assert.equal(plainError(new Error('Not found')), 'These stream alerts no longer exist, or you no longer have access to them.');
  assert.equal(plainError(new Error('Failed to fetch')), 'Could not reach Acosmibot. Check your connection and try again.');
  assert.equal(plainError(new Error('That person cannot be added as an editor')), 'That person cannot be added as an editor');
  assert.equal(plainError(new Error('')), 'Something went wrong.');
  assert.equal(plainError(null), 'Something went wrong.');
  assert.equal(plainError('API error 500'), 'API error 500');
});

/* ---- Connect Twitch and channel point rewards ---- */

const SUB_TYPES = ['channel.follow', 'channel.subscribe', 'channel.subscription.message', 'channel.subscription.gift', 'channel.cheer',
  'channel.raid', 'channel.hype_train.begin', 'channel.hype_train.end',
  'channel.channel_points_custom_reward_redemption.add', 'channel.channel_points_custom_reward_redemption.update'];
const subs = (bad: Record<string, string> = {}) => SUB_TYPES.map((type) => ({ type, status: bad[type] ?? 'enabled' }));
const ALL_KINDS = ['follows', 'subs', 'resubs', 'gift subs', 'bits', 'raids', 'hype trains', 'channel point rewards'];

test('the ?twitch= value is one of the six results the API sends, or nothing', () => {
  assert.deepEqual([...TWITCH_RESULTS], ['connected', 'denied', 'missing_scopes', 'in_use', 'expired', 'error']);
  for (const result of TWITCH_RESULTS) assert.equal(parseTwitchResult(result), result);
  for (const value of [null, undefined, '', 'Connected', 'connected ', 'ok', '1', '<b>', 'missing-scopes']) {
    assert.equal(parseTwitchResult(value), null, String(value));
  }
});

test('the way back from Twitch is read from the address with the account it names', () => {
  assert.deepEqual(readTwitchReturn('?account=3&twitch=connected'), { present: true, result: 'connected', accountId: 3 });
  assert.deepEqual(readTwitchReturn(new URLSearchParams('twitch=denied')), { present: true, result: 'denied', accountId: null });
  // A value that means nothing is still there to be removed.
  assert.deepEqual(readTwitchReturn('?account=3&twitch=nonsense'), { present: true, result: null, accountId: 3 });
  assert.deepEqual(readTwitchReturn('?account=3&twitch='), { present: true, result: null, accountId: 3 });
  assert.deepEqual(readTwitchReturn('?account=3'), { present: false, result: null, accountId: 3 });
  assert.deepEqual(readTwitchReturn(''), { present: false, result: null, accountId: null });
});

test('only ?twitch= is taken out of the address', () => {
  assert.equal(withoutTwitchResult('?account=3&twitch=connected').toString(), 'account=3');
  assert.equal(withoutTwitchResult('?twitch=error&account=7&ref=x').toString(), 'account=7&ref=x');
  assert.equal(withoutTwitchResult('?twitch=a&twitch=b').toString(), '');
  assert.equal(withoutTwitchResult('?account=3').toString(), 'account=3');
  // The parameters given are left as they were.
  const given = new URLSearchParams('account=3&twitch=denied');
  assert.equal(withoutTwitchResult(given).toString(), 'account=3');
  assert.equal(given.toString(), 'account=3&twitch=denied');
});

test('each result has its own plain message, and none blames the streamer in jargon', () => {
  const texts = TWITCH_RESULTS.map((result) => twitchReturnNotice(result, true)!.text);
  assert.equal(new Set(texts).size, TWITCH_RESULTS.length);
  assert.deepEqual(twitchReturnNotice('connected', true), { tone: 'ok', text: 'Twitch is connected. Real follows, subs, bits, raids and hype trains now play on your overlay.' });
  assert.deepEqual(twitchReturnNotice('denied', false), { tone: 'note', text: 'You cancelled on Twitch, so nothing was connected. You can connect whenever you like.' });
  for (const result of ['missing_scopes', 'in_use', 'expired', 'error'] as const) {
    const notice = twitchReturnNotice(result, false)!;
    assert.equal(notice.tone, 'error', result);
    assert.match(notice.text, /so nothing was connected\./, result);
  }
  for (const text of texts) assert.doesNotMatch(text, /—|scope|OAuth|token|state|EventSub|webhook/i);
  assert.equal(twitchReturnNotice(null, true), null);
});

test('"connected" is only said once the API agrees', () => {
  // Still loading: say nothing yet.
  assert.equal(twitchReturnNotice('connected', null), null);
  assert.deepEqual(twitchReturnNotice('connected', false), { tone: 'error', text: 'Twitch did not finish connecting. Try again.' });
  // The other results do not wait for the API.
  assert.equal(twitchReturnNotice('denied', null)!.tone, 'note');
  assert.equal(twitchReturnNotice('expired', null)!.tone, 'error');
});

test('the Connect Twitch link goes only to the API connect page for this account', () => {
  const good = 'https://api.acosmibot.com/auth/stream-alerts/twitch/start?account=3';
  assert.equal(twitchConnectHref(good, 3), good);
  assert.equal(twitchConnectHref('http://localhost:5000/auth/stream-alerts/twitch/start?account=3', 3), 'http://localhost:5000/auth/stream-alerts/twitch/start?account=3');
  for (const bad of [null, undefined, '', 'not a url', '/auth/stream-alerts/twitch/start?account=3',
    'javascript:alert(1)', 'http://api.acosmibot.com/auth/stream-alerts/twitch/start?account=3',
    'https://api.acosmibot.com/auth/stream-alerts/twitch/callback?account=3', 'https://api.acosmibot.com/auth/stream-alerts/twitch/start',
    'https://api.acosmibot.com/auth/stream-alerts/twitch/start?account=7']) {
    assert.equal(twitchConnectHref(bad, 3), null, String(bad));
  }
});

test('Twitch queries are keyed by account', () => {
  assert.deepEqual(twitchQueryKey(3), ['stream-alerts', 3, 'twitch']);
  assert.deepEqual(rewardsQueryKey(3), ['stream-alerts', 3, 'rewards']);
  assert.notDeepEqual(twitchQueryKey(3), twitchQueryKey(7));
  assert.notDeepEqual(rewardsQueryKey(3), rewardsQueryKey(7));
});

test('every kind of Twitch event is listed as listening when all its subscriptions are enabled', () => {
  assert.deepEqual(twitchListening(subs()), { listening: ALL_KINDS, settingUp: [], failed: [] });
  assert.equal(listWords(ALL_KINDS), 'follows, subs, resubs, gift subs, bits, raids, hype trains and channel point rewards');
});

test('a failed, revoked or missing subscription makes its kind "not listening"', () => {
  const two = twitchListening(subs({ 'channel.raid': 'failed', 'channel.hype_train.begin': 'authorization_revoked' }));
  assert.deepEqual(two.failed, ['raids', 'hype trains']);
  assert.deepEqual(two.listening, ['follows', 'subs', 'resubs', 'gift subs', 'bits', 'channel point rewards']);
  // One half of a pair is enough to count the kind as broken.
  assert.deepEqual(twitchListening(subs({ 'channel.channel_points_custom_reward_redemption.update': 'failed' })).failed, ['channel point rewards']);
  // A subscription that was never recorded counts as failed, so "Fix" is offered for it.
  assert.deepEqual(twitchListening(subs().filter((item) => item.type !== 'channel.follow')).failed, ['follows']);
  assert.deepEqual(twitchListening([]), { listening: [], settingUp: [], failed: ALL_KINDS });
});

test('a subscription Twitch is still confirming is "setting up", not failed', () => {
  const pending = 'webhook_callback_verification_pending';
  assert.deepEqual(twitchListening(subs({ 'channel.cheer': pending })), {
    listening: ALL_KINDS.filter((kind) => kind !== 'bits'), settingUp: ['bits'], failed: [],
  });
  // Failed wins over setting up within one kind.
  assert.deepEqual(twitchListening(subs({ 'channel.hype_train.begin': pending, 'channel.hype_train.end': 'failed' })).failed, ['hype trains']);
});

test('a kind this page has no word for only shows when it is not working', () => {
  assert.deepEqual(twitchListening([...subs(), { type: 'channel.new_thing', status: 'enabled' }]), { listening: ALL_KINDS, settingUp: [], failed: [] });
  assert.deepEqual(twitchListening([...subs(), { type: 'channel.new_thing', status: 'failed' }]).failed, ['some other events']);
  assert.deepEqual(twitchListening([...subs(), { type: 'channel.new_thing', status: 'webhook_callback_verification_pending' }]).settingUp, ['some other events']);
});

test('the answer to "Fix" is merged into the list by type', () => {
  const before = subs({ 'channel.raid': 'failed', 'channel.cheer': 'failed' });
  // The API may answer with every subscription, or only the ones it set up again.
  assert.deepEqual(twitchListening(mergeSubscriptions(before, subs())).failed, []);
  const partial = mergeSubscriptions(before, [{ type: 'channel.raid', status: 'enabled' }]);
  assert.equal(partial.length, before.length);
  assert.deepEqual(twitchListening(partial).failed, ['bits']);
  assert.deepEqual(mergeSubscriptions([], [{ type: 'channel.raid', status: 'enabled' }]), [{ type: 'channel.raid', status: 'enabled' }]);
  assert.equal(before.find((item) => item.type === 'channel.raid')!.status, 'failed');
});

test('lists read as a sentence', () => {
  assert.equal(listWords([]), '');
  assert.equal(listWords(['raids']), 'raids');
  assert.equal(listWords(['raids', 'bits']), 'raids and bits');
  assert.equal(listWords(['raids', 'bits', 'subs']), 'raids, bits and subs');
});

test('reward costs and states read plainly', () => {
  assert.equal(rewardCost(300), '300 points');
  assert.equal(rewardCost(1500), '1,500 points');
  assert.equal(rewardCost(1), '1 point');
  assert.equal(rewardCost(Number.NaN), '0 points');
  assert.equal(rewardNote({ is_enabled: true, is_paused: false }), null);
  assert.equal(rewardNote({ is_enabled: true, is_paused: true }), 'Paused on Twitch');
  assert.equal(rewardNote({ is_enabled: false, is_paused: false }), 'Turned off on Twitch');
  assert.equal(rewardNote({ is_enabled: false, is_paused: true }), 'Turned off on Twitch');
});

test('Create reward is offered only for effects no reward plays', () => {
  const effects = [{ name: 'boop', label: 'Boop' }, { name: 'meteor', label: 'Meteor Shower' }, { name: 'news', label: 'Breaking News' }];
  const rewards = [
    { id: 'a', mapping: { effect: 'boop', on: 'redeemed' } },
    { id: 'b', mapping: null },
    { id: 'c', mapping: { effect: 'boop', on: 'fulfilled' } },
  ];
  assert.deepEqual(effectsWithoutReward(effects, rewards).map((effect) => effect.name), ['meteor', 'news']);
  assert.deepEqual(effectsWithoutReward(effects, []).map((effect) => effect.name), ['boop', 'meteor', 'news']);
  assert.deepEqual(effectsWithoutReward([], rewards), []);
});

test('a saved mapping replaces that reward only, in a new list', () => {
  const rewards = [
    { id: 'a', title: 'A', mapping: { effect: 'boop', on: 'redeemed' } },
    { id: 'b', title: 'B', mapping: null },
  ];
  const next = withRewardMapping(rewards, 'b', { effect: 'flood', on: 'fulfilled' });
  assert.deepEqual(next, [rewards[0], { id: 'b', title: 'B', mapping: { effect: 'flood', on: 'fulfilled' } }]);
  assert.equal(next[0], rewards[0]);
  assert.equal(rewards[1].mapping, null);
  assert.deepEqual(withRewardMapping(rewards, 'a', null)[0], { id: 'a', title: 'A', mapping: null });
  assert.deepEqual(withRewardMapping(rewards, 'missing', null), rewards);
});

test('Twitch failures read as plain sentences', () => {
  assert.equal(plainError(new Error('Twitch did not answer')), 'Twitch did not answer. Try again in a moment.');
  assert.equal(plainError(new Error('Twitch is not connected')), 'Twitch is not connected any more.');
  assert.equal(plainError(new Error('A reward with that name already exists. Map it instead.')), 'A reward with that name already exists. Map it instead.');
  assert.equal(isTwitchNotConnected(new Error('Twitch is not connected')), true);
  assert.equal(isTwitchNotConnected(new Error('Twitch did not answer')), false);
  assert.equal(isTwitchNotConnected('Twitch is not connected'), false);
  assert.equal(isTwitchNotConnected(null), false);
});

/* ---- Media library and alert designs (pure helpers) ---- */

import {
  actualSize,
  amountMinor,
  arrowStep,
  assetStatusText,
  assetsQueryKey,
  assetsWaiting,
  backgroundText,
  canAddLayer,
  canRemoveBlack,
  canvasOf,
  canvasProblem,
  centreLayer,
  chipVariables,
  convertV1Design,
  DEFAULT_CANVAS,
  DESIGN_FONTS,
  DESIGN_KINDS,
  designLength,
  designMissingFiles,
  designsQueryKey,
  duplicateLayer,
  fieldLayerIndex,
  fillTemplate,
  fitInside,
  fontAssetId,
  formatBytes,
  formatLength,
  googleFontsHref,
  insertAtCursor,
  inUseText,
  KIND_ALIAS,
  KIND_TEMPLATES,
  KIND_VARIABLES,
  layerIdAt,
  layerVisibleAt,
  mapDesignToKind,
  moveLayer,
  moveLayerInList,
  newDesign,
  newLayerId,
  newTextDesign,
  newTextLayer,
  nextTextTemplate,
  normalizeDesign,
  normalizeField,
  rescaleDesign,
  resizeLayer,
  resolveDraft,
  sameDesign,
  sameShape,
  sampleFireOptions,
  sampleTemplateValues,
  sampleTestInput,
  DEFAULT_SAMPLES,
  screenToStage,
  setLayerGeometry,
  shrinkToFit,
  stageScaleFor,
  templateParts,
  templateProblem,
  templateVariables,
  timelinePercent,
  uploadedFontFamily,
  validateDesign,
  variableLabel,
  variablesFor,
  viewportAdvice,
} from '../src/utils/streamAlertDesigns.ts';
import type { StreamAlertDesign, StreamAlertMediaLayer, StreamAlertTextLayer } from '../src/api/streamAlerts.ts';

const readyVideo = { id: 12, kind: 'video' as const, status: 'ready' as const, url: 'https://cdn.example/v.webm', width: 800, height: 600, duration_ms: 6033, has_alpha: true, has_audio: true, font_family: null };
const readyImage = { ...readyVideo, id: 13, kind: 'image' as const, url: 'https://cdn.example/i.png', duration_ms: null, has_audio: false };
const readySound = { ...readyVideo, id: 14, kind: 'sound' as const, url: 'https://cdn.example/s.mp3', width: null, height: null, duration_ms: 2000 };
const readyFont = { ...readyVideo, id: 7, kind: 'font' as const, url: 'https://cdn.example/f.woff2', width: null, height: null, duration_ms: null, font_family: 'Ashbo Hand' };
const tallVideo = { ...readyVideo, id: 20, width: 1758, height: 2160, duration_ms: 4000, has_audio: false };
const library = [readyVideo, readyImage, readySound, readyFont, tallVideo];
const names = {
  show: ['none', 'fade', 'zoom'], hide: ['none', 'fade'], intro: ['none', 'fade', 'typewriter'], loop: ['none', 'wave'], outro: ['none', 'fade'],
};
const UHD = { width: 3840, height: 2160 };
const media = (design: StreamAlertDesign, index = 0) => design.layers[index] as StreamAlertMediaLayer;
const text = (design: StreamAlertDesign, index: number) => design.layers[index] as StreamAlertTextLayer;

test('design query keys carry the account id', () => {
  assert.deepEqual(assetsQueryKey(3), ['stream-alerts', 3, 'assets']);
  assert.deepEqual(designsQueryKey(3), ['stream-alerts', 3, 'designs']);
});

test('each alert kind allows exactly the contract variables, name and its alias first', () => {
  assert.deepEqual(DESIGN_KINDS.slice().sort(), ['cheer', 'donation', 'follow', 'gift', 'hypetrain', 'raid', 'resub', 'sub']);
  assert.deepEqual(KIND_VARIABLES, {
    follow: ['name', 'follower'], donation: ['name', 'donor', 'amount', 'message'], sub: ['name', 'subscriber', 'tier'],
    resub: ['name', 'subscriber', 'months', 'tier', 'message'], gift: ['name', 'gifter', 'count', 'tier'], cheer: ['name', 'cheerer', 'bits', 'message'],
    raid: ['name', 'raider', 'viewers'], hypetrain: ['name', 'level'],
  });
  assert.deepEqual(KIND_ALIAS, { follow: 'follower', sub: 'subscriber', resub: 'subscriber', gift: 'gifter', cheer: 'cheerer', raid: 'raider', donation: 'donor', hypetrain: null });
  for (const kind of DESIGN_KINDS) assert.deepEqual(variablesFor(kind), KIND_VARIABLES[kind]);
  // The API's list wins, with or without braces, and name always comes first.
  assert.deepEqual(variablesFor('cheer', ['{bits}', '{name}', 'message']), ['name', 'bits', 'message']);
  assert.deepEqual(variablesFor('raid', []), ['name', 'raider', 'viewers']);
  assert.deepEqual(variablesFor('raid', null), ['name', 'raider', 'viewers']);
});

test('alias chips come first with the kind word, and {name} stays as Name', () => {
  assert.deepEqual(chipVariables(KIND_VARIABLES.resub), ['subscriber', 'name', 'months', 'tier', 'message']);
  assert.deepEqual(chipVariables(KIND_VARIABLES.hypetrain), ['name', 'level']);
  assert.equal(variableLabel('follower'), "Follower's name");
  assert.equal(variableLabel('subscriber'), "Subscriber's name");
  assert.equal(variableLabel('gifter'), "Gifter's name");
  assert.equal(variableLabel('cheerer'), "Cheerer's name");
  assert.equal(variableLabel('raider'), "Raider's name");
  assert.equal(variableLabel('donor'), "Donor's name");
  assert.equal(variableLabel('name'), 'Name');
  // New templates use the alias, and each one passes its own kind's check.
  assert.equal(KIND_TEMPLATES.follow, '{follower} is now following!');
  assert.equal(KIND_TEMPLATES.hypetrain, 'Hype train level {level}!');
  for (const kind of DESIGN_KINDS) assert.equal(templateProblem(KIND_TEMPLATES[kind], kind, KIND_VARIABLES[kind]), null, kind);
  assert.match(templateProblem('{follower}', 'raid', KIND_VARIABLES.raid) ?? '', /\{follower\} cannot be used in a Raid alert/);
});

test('templates may use only the variables of their kind, within 200 characters', () => {
  assert.deepEqual(templateVariables('{name} gave {amount} {name}'), ['name', 'amount']);
  assert.equal(templateProblem('{name} just followed!', 'follow', KIND_VARIABLES.follow), null);
  assert.equal(templateProblem('{follower} just followed!', 'follow', KIND_VARIABLES.follow), null);
  assert.equal(templateProblem('{name} gave {amount}', 'donation', KIND_VARIABLES.donation), null);
  assert.equal(templateProblem('{amount}', 'follow', KIND_VARIABLES.follow), '{amount} cannot be used in a Follow alert. You can use {name}, {follower}.');
  assert.equal(templateProblem('{months} months', 'gift', KIND_VARIABLES.gift), '{months} cannot be used in a Gift subs alert. You can use {name}, {gifter}, {count}, {tier}.');
  assert.match(templateProblem('', 'follow', ['name']) ?? '', /Type some text/);
  assert.match(templateProblem('   ', 'follow', ['name']) ?? '', /Type some text/);
  assert.equal(templateProblem('x'.repeat(200), 'follow', ['name']), null);
  assert.match(templateProblem('x'.repeat(201), 'follow', ['name']) ?? '', /200 characters or fewer/);
  assert.match(templateProblem('{name', 'follow', ['name']) ?? '', /needs a \}/);
  assert.match(templateProblem('{}', 'follow', ['name']) ?? '', /\{\} cannot be used/);
});

test('templates fill with sample values as plain text; aliases fill like the name and are highlighted', () => {
  const values = sampleTemplateValues(DEFAULT_SAMPLES);
  assert.equal(values.name, 'Nova');
  assert.equal(values.follower, 'Nova');
  assert.equal(values.donor, 'Nova');
  assert.equal(values.amount, '$5.00');
  assert.equal(values.months, '14');
  assert.equal(values.tier, 'Tier 1');
  assert.equal(fillTemplate('{name} gave {amount}!', values), 'Nova gave $5.00!');
  assert.equal(fillTemplate('{subscriber} is back', values), 'Nova is back');
  assert.equal(fillTemplate('{nope} <b>{name}</b>', values), '{nope} <b>Nova</b>');
  assert.deepEqual(templateParts('{follower} just followed {nope}!', values), [
    { text: 'Nova', variable: true }, { text: ' just followed ', variable: false }, { text: '{nope}', variable: false }, { text: '!', variable: false },
  ]);
  assert.deepEqual(templateParts('', values), []);
  assert.equal(sampleTemplateValues({ ...DEFAULT_SAMPLES, name: '  ', months: 'abc', tier: 'prime' }).name, 'Nova');
  assert.equal(sampleTemplateValues({ ...DEFAULT_SAMPLES, months: 'abc' }).months, '14');
  assert.equal(sampleTemplateValues({ ...DEFAULT_SAMPLES, tier: 'prime' }).tier, 'Prime');
  assert.equal(sampleTemplateValues({ ...DEFAULT_SAMPLES, bits: '12500' }).bits, '12,500');
  assert.equal(sampleTemplateValues(DEFAULT_SAMPLES, 'hypetrain').name, 'Hype Train');
  assert.equal(sampleTemplateValues(DEFAULT_SAMPLES, 'follow').name, 'Nova');
});

test('variable chips insert at the cursor, replacing a selection', () => {
  assert.deepEqual(insertAtCursor('Hi !', 3, 3, '{name}'), { value: 'Hi {name}!', caret: 9 });
  assert.deepEqual(insertAtCursor('Hi XX!', 3, 5, '{name}'), { value: 'Hi {name}!', caret: 9 });
  assert.deepEqual(insertAtCursor('Hi', null, null, '{name}'), { value: 'Hi{name}', caret: 8 });
  assert.deepEqual(insertAtCursor('Hi', 99, 99, '{name}'), { value: 'Hi{name}', caret: 8 });
});

test('sample values become the overlay fire options and the test alert of each kind', () => {
  assert.deepEqual(sampleFireOptions('follow', DEFAULT_SAMPLES), { user: 'Nova', test: true });
  assert.deepEqual(sampleFireOptions('donation', DEFAULT_SAMPLES), { user: 'Nova', test: true, text: DEFAULT_SAMPLES.message, amount: '$5.00' });
  assert.deepEqual(sampleFireOptions('resub', DEFAULT_SAMPLES), { user: 'Nova', test: true, text: DEFAULT_SAMPLES.message, tier: '1000', value: 14 });
  assert.deepEqual(sampleFireOptions('raid', DEFAULT_SAMPLES), { user: 'Nova', test: true, value: 42 });
  assert.deepEqual(sampleFireOptions('cheer', { ...DEFAULT_SAMPLES, bits: '12500' }).value, 12500);
  assert.deepEqual(sampleTestInput('donation', DEFAULT_SAMPLES), { type: 'donation', name: 'Nova', message: DEFAULT_SAMPLES.message, amount_minor: 500 });
  assert.deepEqual(sampleTestInput('gift', DEFAULT_SAMPLES), { type: 'gift', name: 'Nova', tier: '1000', value: 5 });
  assert.equal(amountMinor('$12.34'), 1234);
  assert.equal(amountMinor('nothing'), 500);
  assert.equal(amountMinor('-3'), 300);
});

test('the canvas: even sizes from 640 x 360 to 7680 x 4320, defaulting to 1920 x 1080', () => {
  assert.deepEqual(DEFAULT_CANVAS, { width: 1920, height: 1080 });
  for (const ok of [{ width: 640, height: 360 }, { width: 1920, height: 1080 }, { width: 3840, height: 2160 }, { width: 7680, height: 4320 }, { width: 1080, height: 1920 }]) {
    assert.equal(canvasProblem(ok), null, JSON.stringify(ok));
  }
  for (const bad of [{ width: 638, height: 360 }, { width: 1921, height: 1080 }, { width: 7682, height: 4320 }, { width: 1920, height: 4322 }, { width: 1920.5, height: 1080 }, { width: Number.NaN, height: 1080 }, null]) {
    assert.equal(canvasProblem(bad as never), 'The canvas must be between 640 × 360 and 7680 × 4320, in even numbers.', JSON.stringify(bad));
  }
  assert.deepEqual(canvasOf({ canvas: UHD }), UHD);
  assert.deepEqual(canvasOf({}), DEFAULT_CANVAS);
  assert.deepEqual(canvasOf(null), DEFAULT_CANVAS);
  assert.deepEqual(canvasOf({ canvas: { width: 3, height: 2 } }), DEFAULT_CANVAS);
});

test('the OBS card warns about a browser source of another shape, and notes a smaller one', () => {
  assert.equal(sameShape({ width: 1920, height: 1080 }, UHD), true);
  assert.equal(sameShape({ width: 1919, height: 1080 }, UHD), true, 'within 1%');
  assert.equal(sameShape({ width: 800, height: 600 }, UHD), false);
  assert.deepEqual(viewportAdvice({ width: 800, height: 600 }, UHD), {
    tone: 'warn',
    text: 'Your OBS browser source is 800 × 600. Set its Width to 3840 and Height to 2160 (your canvas) so alerts land in the right place.',
  });
  assert.deepEqual(viewportAdvice({ width: 1920, height: 1080 }, UHD), { tone: 'note', text: 'Your OBS browser source is 1920 × 1080. Set it to 3840 × 2160 for full sharpness.' });
  assert.equal(viewportAdvice(UHD, UHD), null);
  assert.equal(viewportAdvice(null, UHD), null);
  assert.equal(viewportAdvice({ width: 0, height: 0 }, UHD), null);
});

test('stage maths works in canvas pixels for any canvas', () => {
  assert.equal(stageScaleFor(960, 1920), 0.5);
  assert.equal(stageScaleFor(960, 3840), 0.25);
  assert.equal(stageScaleFor(0, 1920), 0);
  assert.equal(screenToStage(50, 0.25), 200);
  assert.deepEqual(fitInside({ width: 1758, height: 2160 }, UHD), { width: 1758, height: 2160 });
  assert.deepEqual(fitInside({ width: 1758, height: 2160 }, DEFAULT_CANVAS), { width: 879, height: 1080 });
  assert.deepEqual(fitInside({ width: 400, height: 300 }, DEFAULT_CANVAS), { width: 400, height: 300 }, 'never bigger');
  assert.deepEqual(arrowStep('ArrowLeft', false, false), { dx: -10, dy: 0 });
  assert.deepEqual(arrowStep('ArrowDown', true, false), { dx: 0, dy: 50 });
  assert.deepEqual(arrowStep('ArrowUp', false, true), { dx: 0, dy: -1 });
  assert.equal(arrowStep('Enter', false, false), null);
  const box = { x: 100, y: 50, w: 400, h: 300 };
  assert.deepEqual(moveLayer(box, 10.4, -60.6), { x: 110, y: -11, w: 400, h: 300 }, 'layers may go partly off the canvas');
  assert.deepEqual(resizeLayer(box, 100, 7, null), { x: 100, y: 50, w: 500, h: 307 });
  assert.deepEqual(resizeLayer(box, 100, 7, 2), { x: 100, y: 50, w: 500, h: 250 }, 'a locked ratio keeps the shape');
  assert.deepEqual(resizeLayer(box, -1000, -1000, null), { x: 100, y: 50, w: 8, h: 8 });
  // Typed X, Y, Width and Height, with and without Lock ratio.
  assert.deepEqual(setLayerGeometry(box, 'x', 121.04, null), { ...box, x: 121 });
  assert.deepEqual(setLayerGeometry(box, 'w', 1758, 1758 / 2160), { ...box, w: 1758, h: 2160 });
  assert.deepEqual(setLayerGeometry(box, 'h', 1080, 1758 / 2160), { ...box, w: 879, h: 1080 });
  assert.deepEqual(setLayerGeometry(box, 'h', 1080, null), { ...box, h: 1080 });
  assert.deepEqual(setLayerGeometry(box, 'w', Number.NaN, null), box);
  assert.deepEqual(centreLayer({ x: 0, y: 0, w: 1758, h: 2160 }, UHD), { x: 1041, y: 0, w: 1758, h: 2160 });
  assert.deepEqual(actualSize({ x: 0, y: 0, w: 879, h: 1080 }, { width: 1758, height: 2160 }), { x: -439.5, y: -540, w: 1758, h: 2160 });
});

test('a layer shows between its appear and disappear times, and the length follows the videos', () => {
  const layer = { appear_ms: 1800, disappear_ms: 5200 };
  assert.equal(layerVisibleAt(layer, 1799), false);
  assert.equal(layerVisibleAt(layer, 1800), true);
  assert.equal(layerVisibleAt(layer, 5199), true);
  assert.equal(layerVisibleAt(layer, 5200), false);
  assert.equal(layerVisibleAt({ appear_ms: 0, disappear_ms: null }, 29999), true);
  const design = newDesign('follow', readyVideo, DEFAULT_CANVAS);
  assert.equal(designLength(design, library), 6033);
  // The latest end of the video layers: a later start pushes it out, a disappear time cuts it short.
  const two: StreamAlertDesign = { ...design, layers: [...design.layers, { ...media(design), id: 'l_000000aa', video: 20, appear_ms: 3000 }] };
  assert.equal(designLength(two, library), 7000);
  assert.equal(designLength({ ...two, layers: [media(two), { ...media(two, 2), disappear_ms: 5000 }] }, library), 6033);
  assert.equal(designLength({ ...design, layers: [{ ...media(design), appear_ms: 28000 }] }, library), 30000);
  assert.equal(designLength({ ...design, duration_ms: 4000 }, library), 4000);
  assert.equal(designLength(newTextDesign('follow'), library), 6000);
  assert.equal(timelinePercent(3000, 6000), 50);
  assert.equal(timelinePercent(9000, 6000), 100);
  assert.equal(timelinePercent(10, 0), 0);
});

test('shrink to fit finds the largest size that fits without measuring every pixel', () => {
  let measured = 0;
  const fitsBelow = (limit: number) => (size: number) => { measured += 1; return size <= limit; };
  assert.equal(shrinkToFit(56, fitsBelow(100)), 56);
  measured = 0;
  const size = shrinkToFit(56, fitsBelow(23.2));
  assert.ok(size <= 23.2 && size >= 22.5, String(size));
  assert.ok(measured < 12, String(measured));
  assert.equal(shrinkToFit(56, () => false, 4), 4);
});

test('a new design puts the file at its own size in the middle, with the alias message above it', () => {
  const design = newDesign('follow', tallVideo, UHD);
  assert.equal(design.version, 2);
  assert.deepEqual(design.canvas, UHD);
  assert.equal(design.duration_ms, null);
  assert.deepEqual([media(design).x, media(design).y, media(design).w, media(design).h], [1041, 0, 1758, 2160]);
  assert.equal(media(design).video, 20);
  assert.equal(media(design).keep_ratio, true);
  assert.equal(text(design, 1).template, '{follower} is now following!');
  assert.deepEqual(design.layers.map((layer) => layer.id), ['l_00000000', 'l_00000001']);
  // Bigger than the canvas: shrunk to fit, keeping its shape.
  const small = newDesign('follow', tallVideo, DEFAULT_CANVAS);
  assert.deepEqual([media(small).x, media(small).y, media(small).w, media(small).h], [520.5, 0, 879, 1080]);
  // A small picture stays its own size, with the text above it and a length in seconds.
  const picture = newDesign('raid', readyImage, DEFAULT_CANVAS);
  assert.deepEqual([media(picture).x, media(picture).y, media(picture).w, media(picture).h], [560, 240, 800, 600]);
  assert.equal(media(picture).image, 13);
  assert.equal(picture.duration_ms, 6000);
  assert.ok(text(picture, 1).y + text(picture, 1).h <= media(picture).y);
  assert.equal(text(picture, 1).template, '{raider} is raiding with {viewers} viewers!');
  const only = newTextDesign('sub', DEFAULT_CANVAS);
  assert.equal(only.duration_ms, 6000);
  assert.deepEqual(only.layers.map((layer) => layer.type), ['text']);
  assert.equal(text(only, 0).template, '{subscriber} just subscribed!');
  for (const kind of DESIGN_KINDS) {
    assert.deepEqual(validateDesign(newDesign(kind, readyVideo, DEFAULT_CANVAS), kind, library, { names }), [], kind);
    assert.deepEqual(validateDesign(newTextDesign(kind, UHD), kind, library, { names }), [], kind);
  }
  assert.equal(nextTextTemplate('cheer', []), '{cheerer} cheered {bits} bits!');
  assert.equal(nextTextTemplate('cheer', only.layers), '{message}');
  assert.equal(nextTextTemplate('raid', only.layers), 'Thank you!');
});

test('version 1 designs convert to layers exactly as the contract says', () => {
  const v1 = {
    video: 12, image: null, sound: 14, duration_ms: 6000, x: 960, y: 540, scale: 0.5, volume: 0.7,
    texts: [
      { template: '{name}', x: 0.1, y: 0.4, w: 0.8, h: 0.16, font: 'Bangers', size: 61, color: '#ff00aa', weight: 700 as const, italic: true, align: 'left' as const, shadow: true, appear_ms: 500, disappear_ms: 4000, entrance: 'typewriter' as const, fit: 'none' as const },
      { template: 'Thanks', x: 0, y: 0.9, w: 1, h: 0.1, font: 'Poppins', size: 40, color: '#ffffff', weight: 400 as const, italic: false, align: 'center' as const, shadow: false, appear_ms: 0, disappear_ms: null, entrance: 'fade' as const, fit: 'shrink' as const },
    ],
  };
  const sizes = (id: number) => (id === 12 ? { width: 800, height: 600, has_audio: false } : null);
  const v2 = convertV1Design(v1, sizes);
  assert.deepEqual(v2, {
    version: 2,
    canvas: { width: 1920, height: 1080 },
    duration_ms: null,
    sound: 14,
    sound_volume: 0.8,
    layers: [
      { id: 'l_00000000', type: 'media', video: 12, image: null, x: 760, y: 390, w: 400, h: 300, keep_ratio: true, volume: 0.7, appear_ms: 0, disappear_ms: null, show: 'none', hide: 'none' },
      {
        id: 'l_00000001', type: 'text', template: '{name}', x: 800, y: 510, w: 320, h: 48, font: 'Bangers', size: 31, color: '#ff00aa', highlight: '#ff00aa',
        weight: 700, italic: true, align: 'left', shadow: true, outline: { color: '#000000', width: 0 }, background: null, appear_ms: 500, disappear_ms: 4000,
        intro: 'typewriter', loop: 'none', outro: 'none', fit: 'none',
      },
      {
        id: 'l_00000002', type: 'text', template: 'Thanks', x: 760, y: 660, w: 400, h: 30, font: 'Poppins', size: 20, color: '#ffffff', highlight: '#ffffff',
        weight: 400, italic: false, align: 'center', shadow: false, outline: { color: '#000000', width: 0 }, background: null, appear_ms: 0, disappear_ms: null,
        intro: 'fade', loop: 'none', outro: 'none', fit: 'shrink',
      },
    ],
  });
  // Pixels keep one decimal place; an unknown file counts as 800 x 600.
  const odd = convertV1Design({ ...v1, video: null, image: 99, x: 333.33, scale: 0.333, texts: [] });
  assert.deepEqual([media(odd).x, media(odd).y, media(odd).w, media(odd).h], [200.1, 440.1, 266.4, 199.8]);
  assert.equal(media(odd).image, 99);
  assert.equal(odd.duration_ms, 6000, 'a picture keeps its seconds');
  // As in version 1, a video with its own sound drops the extra sound.
  assert.equal(convertV1Design(v1, () => ({ width: 800, height: 600, has_audio: true })).sound, null);
  // A version 1 design from the API reads as version 2.
  assert.equal(normalizeDesign(v1).version, 2);
  assert.deepEqual(normalizeDesign(v1, sizes), v2);
  assert.equal(layerIdAt(10), 'l_0000000a');
});

test('designs compare by content, whatever order or gaps the API sends them with', () => {
  const design = newDesign('follow', readyVideo);
  const shuffled = JSON.parse(JSON.stringify({ layers: design.layers.map((layer) => Object.fromEntries(Object.entries(layer).reverse())), sound_volume: 0.8, sound: null, duration_ms: null, canvas: { height: 1080, width: 1920 }, version: 2 }));
  assert.equal(sameDesign(design, shuffled), true);
  assert.equal(sameDesign(design, { ...design, layers: [{ ...media(design), x: 1 }, design.layers[1]] }), false);
  assert.equal(sameDesign(null, null), true);
  assert.equal(sameDesign(design, null), false);
  assert.equal(normalizeDesign({ version: 2 }).layers.length, 0);
  const filled = normalizeDesign({ version: 2, layers: [{ type: 'text', template: '{name}' }, { id: 'l_00000000', type: 'media', video: 12 }, { id: 'l_00000000', type: 'media', image: 13 }] });
  assert.deepEqual(filled.layers.map((layer) => layer.id), ['l_00000001', 'l_00000000', 'l_00000002'], 'missing and repeated ids get the first free index id');
  assert.equal(text(filled, 0).fit, 'shrink');
  assert.deepEqual(text(filled, 0).outline, { color: '#000000', width: 0 });
});

test('layers: limits of 12, 4 videos or pictures and 8 texts; duplicate, reorder and new ids', () => {
  const base = newDesign('follow', readyVideo, DEFAULT_CANVAS);
  const many = (mediaCount: number, textCount: number): StreamAlertDesign => ({
    ...base,
    layers: [
      ...Array.from({ length: mediaCount }, (_, i) => ({ ...media(base), id: layerIdAt(i) })),
      ...Array.from({ length: textCount }, (_, i) => ({ ...text(base, 1), id: layerIdAt(100 + i) })),
    ],
  });
  assert.equal(canAddLayer(many(3, 7).layers, 'media'), null);
  assert.equal(canAddLayer(many(4, 0).layers, 'media'), 'A design can have at most 4 videos or pictures.');
  assert.equal(canAddLayer(many(0, 8).layers, 'text'), 'A design can have at most 8 text layers.');
  assert.equal(canAddLayer(many(4, 8).layers, 'text'), 'A design can have at most 12 layers.');
  const fields = (design: StreamAlertDesign) => validateDesign(design, 'follow', library, { names }).map((p) => `${p.field}: ${p.error}`);
  assert.deepEqual(fields(many(5, 1)), ['layers: A design can have at most 4 videos or pictures.']);
  assert.deepEqual(fields(many(1, 9)), ['layers: A design can have at most 8 text layers.']);
  assert.deepEqual(fields(many(4, 9)), ['layers: A design can have at most 12 layers.']);
  assert.deepEqual(fields({ ...base, layers: [] }), ['layers: A design needs at least one layer.']);
  const copied = duplicateLayer(base, 1, () => 0.5)!;
  assert.deepEqual(copied.layers.map((layer) => layer.id), ['l_00000000', 'l_00000001', 'l_88888888']);
  assert.equal(copied.layers[2].x, base.layers[1].x + 22);
  assert.equal(duplicateLayer(many(4, 0), 0), null);
  assert.deepEqual(moveLayerInList(base, 0, 1).layers.map((layer) => layer.id), ['l_00000001', 'l_00000000']);
  assert.equal(moveLayerInList(base, 1, 1), base);
  assert.equal(newLayerId(['l_00000000'], () => 0), 'l_00000001');
  assert.match(newLayerId([]), /^l_[0-9a-f]{8}$/);
});

test('validation points at the layer field, as the API does', () => {
  const design = newDesign('follow', readyVideo);
  const fields = (d: StreamAlertDesign, kind: Parameters<typeof validateDesign>[1] = 'follow') => validateDesign(d, kind, library, { names }).map((p) => p.field);
  const withMedia = (patch: Partial<StreamAlertMediaLayer>) => ({ ...design, layers: [{ ...media(design), ...patch }, design.layers[1]] });
  const withText = (patch: Partial<StreamAlertTextLayer>) => ({ ...design, layers: [design.layers[0], { ...text(design, 1), ...patch }] });
  assert.deepEqual(fields(withMedia({ video: null })), ['duration_ms', 'layers.0.video']);
  assert.deepEqual(fields(withMedia({ video: 99 })), ['layers.0.video']);
  assert.deepEqual(fields(withMedia({ video: 13 })), ['layers.0.video']);
  assert.deepEqual(fields(withMedia({ image: 13 })), ['layers.0.video']);
  assert.deepEqual(fields(withMedia({ video: null, image: 13 })), ['duration_ms'], 'only a video sets the length');
  assert.deepEqual(fields({ ...withMedia({ video: null, image: 13 }), duration_ms: 500 }), ['duration_ms']);
  assert.deepEqual(fields({ ...design, layers: [design.layers[1]] }), ['duration_ms']);
  assert.equal(validateDesign({ ...design, layers: [design.layers[1]] }, 'follow', library)[0].error, 'A text-only design needs a length in seconds.');
  assert.deepEqual(fields({ ...design, sound: 12, sound_volume: 2 }), ['sound', 'sound_volume']);
  assert.deepEqual(fields(withMedia({ w: 0, volume: 2, show: 'spin' })), ['layers.0.w', 'layers.0.volume', 'layers.0.show']);
  assert.deepEqual(fields(withMedia({ x: -500, y: -20 })), [], 'layers may start off the canvas');
  assert.deepEqual(fields(withMedia({ id: 'nope' })), ['layers.0.id']);
  assert.deepEqual(fields({ ...design, layers: [design.layers[0], { ...text(design, 1), id: 'l_00000000' }] }), ['layers.1.id']);
  assert.deepEqual(fields(withText({ template: '{amount}' })), ['layers.1.template']);
  assert.deepEqual(fields(withText({ template: '{amount}' }), 'donation'), []);
  assert.deepEqual(fields(withText({ template: '{follower}' })), []);
  assert.deepEqual(fields(withText({ font: 'Comic Sans' })), ['layers.1.font']);
  assert.deepEqual(fields(withText({ font: 'asset:7' })), []);
  assert.deepEqual(fields(withText({ font: 'asset:12' })), ['layers.1.font']);
  assert.deepEqual(fields(withText({ size: 801, color: 'red', highlight: '#12345' })), ['layers.1.size', 'layers.1.color', 'layers.1.highlight']);
  assert.deepEqual(fields(withText({ size: 800 })), []);
  assert.deepEqual(fields(withText({ outline: { color: 'x', width: 21 } })), ['layers.1.outline.color', 'layers.1.outline.width']);
  assert.deepEqual(fields(withText({ background: { color: '#000000', opacity: 1.5, padding: 201, radius: -1 } })), ['layers.1.background.opacity', 'layers.1.background.padding', 'layers.1.background.radius']);
  assert.deepEqual(fields(withText({ intro: 'spin', loop: 'x', outro: 'y' })), ['layers.1.intro', 'layers.1.loop', 'layers.1.outro']);
  assert.deepEqual(fields(withText({ appear_ms: 3000, disappear_ms: 2000 })), ['layers.1.disappear_ms']);
  assert.deepEqual(fields({ ...design, canvas: { width: 100, height: 100 } }), ['canvas']);
  assert.equal(normalizeField('layers[2].template'), 'layers.2.template');
  assert.equal(normalizeField(''), null);
  assert.equal(normalizeField(undefined), null);
  assert.equal(fieldLayerIndex('layers.2.font'), 2);
  assert.equal(fieldLayerIndex('layers'), null);
  assert.equal(fieldLayerIndex('duration_ms'), null);
});

test('an unsaved draft resolves with the library facts, as the API resolves it for the overlay', () => {
  const base = newDesign('follow', readyVideo);
  const design: StreamAlertDesign = { ...base, sound: 14, layers: [base.layers[0], { ...text(base, 1), font: 'asset:7' }, { ...media(base), id: 'l_00000002', video: null, image: 13 }] };
  const resolved = resolveDraft(design, library);
  assert.ok(resolved);
  assert.equal(resolved.version, 2);
  assert.deepEqual(resolved.canvas, DEFAULT_CANVAS);
  const [video, words, picture] = resolved.layers as never as [{ video: unknown; image: unknown }, StreamAlertTextLayer, { video: unknown; image: unknown }];
  assert.deepEqual(video.video, { url: readyVideo.url, width: 800, height: 600, duration_ms: 6033, has_audio: true, has_alpha: true });
  assert.equal(video.image, null);
  assert.deepEqual(picture.image, { url: readyImage.url, width: 800, height: 600 });
  assert.equal(words.font, 'acosmic-font-7');
  assert.deepEqual(resolved.sound, { url: readySound.url });
  assert.equal(resolved.sound_volume, 0.8);
  assert.deepEqual(resolved.fonts, [{ family: 'acosmic-font-7', url: readyFont.url }]);
  // The draft itself is left as it was.
  assert.equal(text(design, 1).font, 'asset:7');
  // A media layer whose file is not ready is left out; a missing font or sound means nothing to preview.
  const notReady = resolveDraft(design, library.map((asset) => (asset.id === 13 ? { ...asset, status: 'processing' as const, url: null } : asset)));
  assert.equal(notReady?.layers.length, 2);
  assert.equal(designMissingFiles(design, library), false);
  assert.equal(designMissingFiles(design, library.filter((asset) => asset.id !== 13)), true);
  assert.equal(resolveDraft(design, library.filter((asset) => asset.id !== 7)), null);
  assert.equal(resolveDraft(design, library.filter((asset) => asset.id !== 14)), null);
  assert.equal(resolveDraft({ ...design, layers: [design.layers[0]] }, []), null);
  assert.ok(resolveDraft(newTextDesign('follow'), []), 'text only needs no files');
  assert.equal(uploadedFontFamily(7), 'acosmic-font-7');
  assert.equal(fontAssetId('asset:7'), 7);
  assert.equal(fontAssetId('Poppins'), null);
  assert.equal(fontAssetId('asset:x'), null);
});

test('copying a design maps the name alias to the target and skips kinds that lack a variable', () => {
  const design = newDesign('follow', readyVideo);
  const sub = mapDesignToKind(design, 'follow', 'sub');
  assert.equal(sub.reason, null);
  assert.equal((sub.design!.layers[1] as StreamAlertTextLayer).template, '{subscriber} is now following!');
  assert.equal((mapDesignToKind(design, 'follow', 'hypetrain').design!.layers[1] as StreamAlertTextLayer).template, '{name} is now following!');
  const cheer = newDesign('cheer', readyVideo);
  assert.deepEqual(mapDesignToKind(cheer, 'cheer', 'hypetrain'), { design: null, reason: 'Uses {bits}, which Hype train alerts do not have.' });
  assert.equal(mapDesignToKind({ ...design, layers: [{ ...text(design, 1), template: '{name} hi' }] }, 'follow', 'raid').reason, null);
});

test('a design can be redrawn for another canvas the way OBS scales it', () => {
  const design = newDesign('follow', tallVideo, DEFAULT_CANVAS);
  const big = rescaleDesign({ ...design, layers: [design.layers[0], { ...text(design, 1), outline: { color: '#000000', width: 3 }, background: { color: '#000000', opacity: 0.5, padding: 24, radius: 16 } }] }, UHD);
  assert.deepEqual(big.canvas, UHD);
  assert.deepEqual([media(big).x, media(big).y, media(big).w, media(big).h], [1041, 0, 1758, 2160]);
  assert.equal(text(big, 1).size, text(design, 1).size * 2);
  assert.equal(text(big, 1).outline.width, 6);
  assert.deepEqual(text(big, 1).background, { color: '#000000', opacity: 0.5, padding: 48, radius: 32 });
  // Another shape: the smaller axis ratio, no offset.
  const square = rescaleDesign(design, { width: 1080, height: 1080 });
  assert.equal(media(square).w, Math.round(879 * 0.5625 * 10) / 10);
});

test('the listed fonts load from one Google Fonts stylesheet with styles they really have', () => {
  assert.equal(DESIGN_FONTS.length, 15);
  const href = googleFontsHref() ?? '';
  assert.ok(href.startsWith('https://fonts.googleapis.com/css2?family='));
  assert.match(href, /family=Playfair\+Display:ital,wght@0,400;0,700;1,400;1,700/);
  assert.match(href, /family=Press\+Start\+2P&/);
  assert.match(href, /&display=swap$/);
  assert.equal(href.match(/family=/g)?.length, 15);
  assert.equal(googleFontsHref(['Comic Sans']), null);
});

test('the media library says what each file is in plain words', () => {
  assert.equal(formatBytes(812345), '793 KB');
  assert.equal(formatBytes(4.2 * 1024 * 1024), '4.2 MB');
  assert.equal(formatBytes(300 * 1024 * 1024), '300 MB');
  assert.equal(formatBytes(null), '0 bytes');
  assert.equal(formatLength(6033), '6.0 s');
  assert.equal(formatLength(65000), '1:05');
  assert.equal(assetsWaiting([{ status: 'ready' }, { status: 'failed' }]), false);
  assert.equal(assetsWaiting([{ status: 'ready' }, { status: 'queued' }]), true);
  assert.equal(assetsWaiting([{ status: 'processing' }]), true);
  assert.equal(assetsWaiting(undefined), false);
  assert.equal(assetStatusText({ status: 'processing', error: null }), 'Converting…');
  assert.equal(assetStatusText({ status: 'failed', error: 'That video is longer than 30 seconds.' }), 'That video is longer than 30 seconds.');
  assert.equal(backgroundText(readyVideo), 'Transparent');
  assert.equal(backgroundText({ ...readyVideo, has_alpha: false }), 'Has a background');
  assert.equal(backgroundText(readySound), null);
  assert.equal(backgroundText({ ...readyVideo, status: 'queued' }), null);
  assert.equal(inUseText([]), null);
  assert.equal(inUseText(['follow']), 'Used by your Follow alert');
  assert.equal(inUseText(['follow', 'raid', 'sub']), 'Used by your Follow, Raid and New sub alerts');
  assert.equal(canRemoveBlack({ name: 'a.mov', type: 'video/quicktime' }), true);
  assert.equal(canRemoveBlack({ name: 'a.png', type: 'image/png' }), true);
  assert.equal(canRemoveBlack({ name: 'a.mp3', type: 'audio/mpeg' }), false);
  assert.equal(canRemoveBlack({ name: 'a.woff2', type: '' }), false);
});
