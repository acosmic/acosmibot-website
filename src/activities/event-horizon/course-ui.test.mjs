// Pure presentation models for the v13 course: flight setup, event feedback, HUD
// status, launch card, Daily forecast and results. No DOM needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRun, describeCourse, step, ANOMALIES, FORMATS, SHIPS } from './sim.mjs';
import { ENGINE_VERSION, LOBBY_SEED, casualSeed, dailyFlags, utcWeekday, runArgs, runRequest, readShip, saveShip, validShip } from './flight-setup.mjs';
import { COURSE_EVENTS, eventFeedback, jetHalf, createFlightLog, logEvent } from './course-events.mjs';
import { formatStatus, effectList } from './course-hud.mjs';
import { courseCardModel } from './course-card.mjs';
import { forecastModel } from './daily-card.mjs';
import { completed, resultHeading, resultLines, weeklyStanding, weeklyReset, completeDescription } from './flight-results.mjs';
import { shipSummary } from './ship-picker.mjs';
import { SHIP_COPY, shipRows } from './course-copy.mjs';
import { lobbyCourse } from './dev-tools.mjs';

test('engine version and the lobby course', () => {
  assert.equal(ENGINE_VERSION, 'event-horizon-v13');
  assert.equal(createRun(LOBBY_SEED, 0).course.daily, false);
});

test('casual seeds carry the picked ship in the two low bits and are never zero', () => {
  for (const ship of SHIPS.keys()) for (const random of [0, 1, 2, 3, 0xffffffff, 123456789]) {
    const seed = casualSeed(ship, random);
    assert.ok(seed > 0 && seed <= 0xffffffff); assert.equal(seed & 3, ship);
    assert.equal(createRun(seed, 0).course.ship, ship);
  }
});

test('flags, run arguments and the POST /runs body', () => {
  assert.equal(dailyFlags(0), 1); assert.equal(dailyFlags(6), 13);
  assert.equal(utcWeekday(Date.UTC(2026, 11, 14)), 0); // a Monday
  assert.equal(utcWeekday(Date.UTC(2026, 11, 20)), 6); // a Sunday
  assert.deepEqual(runArgs({ seed: 7, flags: 13 }), [7, 13]);
  assert.deepEqual(runArgs({ seed: 7 }), [7, 0]);
  assert.deepEqual(runArgs({ seed: 7, flags: 0, override: { format: 'sprint' } }), [7, 0, { format: 'sprint' }]);
  assert.equal(createRun(...runArgs({ seed: 9, flags: dailyFlags(6) })).course.format, 'bossrush');
  assert.deepEqual(runRequest('daily', 2), { version: ENGINE_VERSION, mode: 'daily' });
  assert.deepEqual(runRequest('standard', 2), { version: ENGINE_VERSION, ship: 2 });
  assert.deepEqual(runRequest('standard', 99), { version: ENGINE_VERSION, ship: 0 });
});

test('the ship choice is remembered and validated', () => {
  const store = new Map(), storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.equal(readShip(storage), 0);
  assert.equal(saveShip(storage, 3), 3); assert.equal(readShip(storage), 3);
  store.set('eh-ship', 'junk'); assert.equal(readShip(storage), 0);
  assert.equal(readShip({ getItem() { throw new Error('blocked'); } }), 0);
  assert.equal(validShip(-1), 0);
  for (const id of SHIPS.keys()) {
    const summary = shipSummary(id);
    assert.ok(summary.startsWith(`${SHIP_COPY[id].name}. ${SHIP_COPY[id].personality} `), summary);
    for (const row of shipRows(id)) assert.ok(summary.toLowerCase().includes(row.spoken.toLowerCase()), `${id}: ${row.spoken}`);
    assert.doesNotMatch(summary, /thrust|top speed/i);
  }
});

const sample = {
  course: { format: 'endless', ship: 0, anomalies: ['heavy'] },
  'gate-offer': { trio: 1, effects: ['magnet', 'glass', 'lens'], radii: [1, .8, .6], angle: 1 },
  'gate-pass': { id: 3, trio: 1, effect: 'glass', level: 1, radius: .8 },
  'gate-miss': { trio: 1 }, powerup: { kind: 'magnet', id: 2, radius: .8, angle: .1 }, 'powerup-end': { kind: 'magnet' },
  'shield-break': { radius: .8 }, crystal: { id: 4, radius: .8, angle: 0, combo: 6 }, portal: { id: 5, to: 6, from: .7, radius: .95 },
  'mine-near': { id: 1, radius: .8, angle: .2 }, 'flare-warn': { id: 1, pass: 1, from: .6, to: .9, eta: 1 },
  'jet-warn': { id: 1, shot: 0, side: 0, from: .6, to: .8, eta: 1 }, comet: { id: 1, radius: .9, eta: 1.5 },
  bounty: { id: BOUNTY_ID(), target: 3, reward: 1500 }, 'boss-defeated': { round: 2, bonus: 5000 }, finish: { score: 9e4, bonus: 6000 },
  shot: { radius: .8, reach: .35, hits: 3 }, shatter: { kind: 'rock', id: 9, radius: .8, angle: .2 }, ward: { seconds: 4 }, 'ward-break': { radius: .8 }, burst: { radius: .8, reach: .12, hits: 3 },
};
function BOUNTY_ID() { return createRun(1234, 0).bounties[0].id; }

test('every v13 engine event has feedback; toasts are short plain text', () => {
  const run = createRun(1234, 0);
  for (const type of COURSE_EVENTS) {
    const fb = eventFeedback({ type, ...sample[type] }, run);
    assert.ok(fb, type);
    if (fb.toast) { assert.ok(fb.toast.text.length <= 48, `${type}: ${fb.toast.text}`); assert.ok(fb.toast.seconds > 0 && fb.toast.seconds <= 3); }
    if (fb.sound) assert.equal(typeof fb.sound[0], 'string');
  }
  assert.equal(eventFeedback({ type: 'not-an-event' }, run), null);
  // Boons and curses differ in words, not only colour.
  const curse = eventFeedback({ type: 'gate-pass', ...sample['gate-pass'] }, run), boon = eventFeedback({ type: 'gate-pass', ...sample['gate-pass'], effect: 'magnet' }, run);
  assert.match(curse.toast.text, /^CURSE/); assert.doesNotMatch(boon.toast.text, /CURSE/);
  assert.equal(eventFeedback({ type: 'gate-offer', ...sample['gate-offer'] }, run).feed.gates.map(g => g.kind).join(), 'boon,curse,boon');
  // Only the first pass of a flare gets words.
  assert.ok(eventFeedback({ type: 'flare-warn', ...sample['flare-warn'], pass: 2 }, run).toast === undefined);
});

test('ability events speak the flight ship\'s ability name and never claim points', () => {
  const kestrel = createRun(1, 0, { anomalies: [], ship: 1 }), glacier = createRun(2, 0, { anomalies: [], ship: 2 });
  const shot = eventFeedback({ type: 'shot', ...sample.shot }, kestrel);
  assert.equal(shot.toast.text, 'BREAKER SHOT · 3 SHATTERED'); assert.equal(shot.sound[0], 'shot');
  assert.equal(eventFeedback({ type: 'shot', ...sample.shot, hits: 0 }, kestrel).toast.text, 'BREAKER SHOT');
  assert.equal(eventFeedback({ type: 'shatter', ...sample.shatter }, kestrel).sound[0], 'shatter');
  // The press: a charging sound as long as the charge, and no toast until it fires.
  const charging = eventFeedback({ type: 'shot-charge', seconds: .5 }, kestrel);
  assert.deepEqual(charging.sound, ['shotCharge', { seconds: .5 }]); assert.equal(charging.toast, undefined);
  // A long shot can shatter many hazards in one tick: only the first few make a sound.
  const many = Array.from({ length: 12 }, (_, i) => ({ type: 'shatter', ...sample.shatter, id: 100 + i }));
  const sounds = many.map(e => eventFeedback(e, { ...kestrel, events: many }).sound);
  assert.equal(sounds.filter(Boolean).length, 6); assert.deepEqual(sounds[5], ['shatter', { index: 5 }]); assert.equal(sounds[6], undefined);
  assert.equal(eventFeedback({ type: 'ward', ...sample.ward }, glacier).toast.text, 'ICE SHIELD UP · BLOCKS ONE HIT');
  // The Glacier's shield bursts when it breaks: the burst's toast speaks for both.
  assert.equal(eventFeedback({ type: 'ward-break', ...sample['ward-break'] }, glacier).toast, undefined);
  assert.equal(eventFeedback({ type: 'ward-break', ...sample['ward-break'] }, glacier).sound[0], 'wardBreak');
  const burst = eventFeedback({ type: 'burst', ...sample.burst }, glacier);
  assert.equal(burst.toast.text, 'ICE BURST · 3 SHATTERED'); assert.equal(burst.sound[0], 'iceBurst');
  assert.equal(eventFeedback({ type: 'burst', ...sample.burst, hits: 0 }, glacier).toast.text, 'ICE BURST · HIT BLOCKED');
  // A ward without a burst (a lab ship) still says it broke.
  const plainWard = createRun(2, 0, { anomalies: [], ship: 2 }); plainWard.rules = { ...plainWard.rules, burst: 0 };
  assert.equal(eventFeedback({ type: 'ward-break', ...sample['ward-break'] }, plainWard).toast.text, 'ICE SHIELD BROKEN · HIT BLOCKED');
  assert.equal(eventFeedback({ type: 'ward-end' }, glacier).toast.text, 'ICE SHIELD FADED');
  for (const type of ['shot', 'shatter', 'ward', 'ward-break', 'burst', 'ward-end']) {
    const fb = eventFeedback({ type, ...sample[type] }, type === 'shot' || type === 'shatter' ? kestrel : glacier);
    assert.doesNotMatch(fb.toast?.text ?? '', /\+|POINTS|PTS/);
  }
});

test('jet halves and flare advice follow the white hole', () => {
  const plain = createRun(1, 0, { anomalies: [] }), white = createRun(1, 0, { anomalies: ['whitehole'] });
  assert.equal(jetHalf({ side: 0 }, plain), 'inner'); assert.equal(jetHalf({ side: 1 }, plain), 'outer');
  assert.equal(jetHalf({ side: 0 }, white), 'outer'); assert.equal(jetHalf({ side: 1 }, white), 'inner');
  assert.match(eventFeedback({ type: 'flare-warn', ...sample['flare-warn'] }, white).toast.text, /INWARD/);
});

test('the flight log counts gates, power-ups, bounties, bosses and the finish', () => {
  const log = createFlightLog();
  for (const type of COURSE_EVENTS) logEvent(log, { type, ...sample[type] });
  logEvent(log, { type: 'powerup', kind: 'magnet' });
  assert.deepEqual(log.gates, ['glass']); assert.equal(log.powerups.magnet, 2);
  assert.equal(log.bounties.length, 1); assert.equal(log.bosses, 2); assert.equal(log.finishBonus, 6000); assert.equal(log.crystals, 1); assert.equal(log.portals, 1);
});

test('format status: sprint countdown, depth lamp, boss rush rounds, endless none', () => {
  const sprint = createRun(2, 0, { format: 'sprint' });
  assert.equal(formatStatus(sprint).text, 'SPRINT 3:00');
  sprint.time = 170; assert.equal(formatStatus(sprint).state, 'urgent');
  const depth = createRun(2, 0, { format: 'depth' });
  depth.multiplier = 2; assert.equal(formatStatus(depth).state, 'off');
  depth.multiplier = 3.2; assert.equal(formatStatus(depth).state, 'lit');
  const rush = createRun(5, dailyFlags(6));
  assert.equal(formatStatus(rush).text, 'ROUND 1 IN 0:20');
  rush.darkStage = 1; assert.equal(formatStatus(rush).text, 'BOSS RUSH · ROUND 1');
  assert.equal(formatStatus(createRun(2, 0, { format: 'endless' })), null);
});

test('effect list: timers with draining fraction, shield, boons and curses apart', () => {
  const s = createRun(1, 0);
  s.timers.magnet = 4; s.shield = 1; s.mods.lens = 2; s.mods.glass = 1;
  const list = effectList(s, { magnet: 8 });
  assert.deepEqual(list.map(e => e.kind), ['timer', 'shield', 'boon', 'curse']);
  assert.equal(list[0].fraction, .5); assert.equal(list[2].level, 2);
  assert.match(list[3].label, /curse/); assert.doesNotMatch(list[2].label, /curse/);
  for (const e of list) assert.ok(e.label.length > 0);
});

test('launch card: names anomalies with their bonus, the format and the flight kind', () => {
  const course = createRun(1, 0, { anomalies: ['heavy', 'hotzone'], format: 'sprint' }).course;
  const model = courseCardModel(course, 'standard');
  assert.equal(model.kicker, 'STANDARD FLIGHT');
  // The bonus is the engine's own number (it is retuned by balance runs), never a copy here.
  const heavyBonus = Math.round(createRun(1, 0, { anomalies: ['heavy'], format: 'sprint' }).course.scoreBonus * 100);
  assert.ok(heavyBonus > 0, 'heavy gravity pays a bonus');
  assert.deepEqual(model.anomalies.map(a => `${a.label} · ${a.name}${a.bonus ? ` ${a.bonus}` : ''}`)[0], `ANOMALY · HEAVY GRAVITY +${heavyBonus}% SCORE`);
  assert.match(model.summary, /Sprint/i);
  assert.match(courseCardModel(describeCourse(5, dailyFlags(6)), 'daily').kicker, /DAILY CHALLENGE · SUNDAY/);
  assert.equal(courseCardModel(createRun(3, 0).course, 'casual').kicker, 'FLIGHT FOR FUN');
});

test('Daily forecast uses only the trimmed lobby course and survives null or junk', () => {
  assert.equal(forecastModel(null), null);
  assert.equal(forecastModel({ format: 'unknown' }), null);
  for (const seed of [1, 2, 5, 6, 77]) for (const weekday of [0, 3, 6]) {
    const full = describeCourse(seed, dailyFlags(weekday)), lobby = lobbyCourse(full);
    assert.deepEqual(Object.keys(lobby).sort(), ['anomalies', 'bounties', 'daily', 'format', 'mirror', 'scoreBonus', 'sector', 'ship', 'version', 'weekday']);
    const model = forecastModel(lobby);
    assert.equal(model.format.id, full.format); assert.equal(model.bounties.length, 2); assert.equal(model.anomalies.length, full.anomalies.length);
    assert.equal(model.ship.id, full.ship); assert.ok(model.sector);
    assert.equal(model.boss !== null, full.format === 'bossrush');
    assert.ok(!('deck' in model));
  }
  const junk = forecastModel({ format: 'sprint', anomalies: ['heavy', 'nope', 3], bounties: [{ id: 'nope', target: 1, reward: 1 }], ship: 9 });
  assert.deepEqual(junk.anomalies.map(a => a.id), ['heavy']); assert.equal(junk.bounties.length, 0); assert.equal(junk.ship, null);
});

test('results: format-aware heading, completion is not a crash, course summary lines', () => {
  const sprint = createRun(2, 0, { format: 'sprint', anomalies: ['heavy'] });
  sprint.alive = false; sprint.cause = 'complete';
  assert.ok(completed(sprint)); assert.equal(resultHeading(sprint, 'ORBIT LOST'), 'SPRINT COMPLETE');
  assert.match(completeDescription(sprint, { finishBonus: 6000 }), /\+6,000/);
  sprint.cause = 'heat'; assert.equal(resultHeading(sprint, 'ORBIT LOST'), 'SPRINT CUT SHORT');
  const rush = createRun(5, dailyFlags(6)); rush.alive = false; rush.cause = 'heat'; rush.bossRound = 2;
  assert.equal(resultHeading(rush, 'ORBIT LOST'), 'BOSS RUSH · 2 ROUNDS CLEARED');
  assert.equal(resultHeading(createRun(1, 0, { format: 'endless' }), 'ORBIT LOST'), 'ORBIT LOST');
  const log = { gates: ['glass', 'magnet'], powerups: { magnet: 2 }, finishBonus: 0 };
  const lines = resultLines(rush, log), terms = lines.map(l => l.term);
  assert.deepEqual(terms, ['Course', 'Score bonus', 'Bounties', 'Gates', 'Power-ups', 'Darkn1de']);
  assert.match(lines[1].text, /curses \+10%/); assert.match(lines[3].text, /Glass Hull \(curse\)/i);
});

test('weekly league copy', () => {
  assert.equal(weeklyStanding(null), '');
  assert.match(weeklyStanding({ self: null, dayIndex: 2 }), /no Daily score yet this week · day 3 of 7/);
  assert.equal(weeklyStanding({ self: { rank: 4, score: 123456, days: 1 }, pilots: 20, dayIndex: 0 }), 'Weekly league: #4 of 20 · 123,456 total · 1 day flown · day 1 of 7.');
  const now = Date.UTC(2026, 11, 16, 12, 0);
  assert.equal(weeklyReset('2026-12-21T00:00:00Z', now), 'Resets Monday 00:00 UTC · in 4d 12h.');
  assert.equal(weeklyReset('2026-12-16T12:30:00Z', now), 'Resets Monday 00:00 UTC · in 30m.');
  assert.equal(weeklyReset('garbage', now), 'Resets Monday 00:00 UTC.');
});

test('every format and anomaly renders a launch card', () => {
  for (const format of FORMATS) for (const id of ANOMALIES) {
    const model = courseCardModel(createRun(11, 0, { format, anomalies: [id] }).course);
    assert.ok(model.format && model.anomalies[0].name, `${format}/${id}`);
  }
  // A full run's bounties feed the card and step() keeps the course stable.
  const s = createRun(1234, 0), before = JSON.stringify(s.course); step(s, {}); assert.equal(JSON.stringify(s.course), before);
});
