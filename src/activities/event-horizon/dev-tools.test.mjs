// The DEV labs (never in production): the ?eh= / ?warp= parsers, the warp
// auto-pilot and the mock server that stands in for the ranked API.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRun, step } from './sim.mjs';
import { ENGINE_VERSION, dailyFlags } from './flight-setup.mjs';
import { parseCourseParam, parseWarp, casualTicket, warp, createMockServer } from './dev-tools.mjs';

test('?eh= parses a forced course and ignores unknown ids', () => {
  assert.equal(parseCourseParam(''), null);
  const lab = parseCourseParam('?eh=anomalies:whitehole+hotzone;format:sprint;ship:2;daily:1;weekday:6;seed:1234');
  assert.deepEqual(lab, { seed: 1234, flags: dailyFlags(6), override: { anomalies: ['whitehole', 'hotzone'], format: 'sprint', ship: 2 }, ship: 2 });
  assert.deepEqual(parseCourseParam('?eh=anomalies:none;format:nope;ship:9').override, { anomalies: [] });
  const ticket = casualTicket('?eh=format:depth', 3);
  assert.equal(ticket.seed & 3, 3); assert.equal(ticket.flags, 0); assert.deepEqual(ticket.override, { format: 'depth' });
  assert.equal(createRun(ticket.seed, ticket.flags, ticket.override).course.format, 'depth');
});

test('?warp= accepts seconds or gate', () => {
  assert.equal(parseWarp('?warp=75'), 75); assert.equal(parseWarp('?warp=gate'), 'gate');
  assert.equal(parseWarp('?warp=-1'), null); assert.equal(parseWarp(''), null); assert.equal(parseWarp('?warp=9999'), 599);
});

test('warp reaches the target alive and its inputs replay to the same state', () => {
  const start = createRun(1234, 0), result = warp(start, 60);
  assert.ok(result.state.alive); assert.ok(result.state.time >= 60);
  const replay = createRun(1234, 0);
  for (const bits of result.inputs) step(replay, { boost: !!(bits & 1), dash: !!(bits & 2) });
  assert.equal(replay.score, result.state.score); assert.equal(replay.tick, result.state.tick);
  const gate = warp(createRun(5, 0), 'gate').state;
  assert.ok(gate.clock >= gate.plan.firstGate - .6 && gate.clock < gate.plan.firstGate);
});

test('mock server: tickets, trimmed Daily course, weekly board, verified finish', async () => {
  // The pilot owns the Glacier (ship purchases: ship-shop.test.mjs).
  const server = createMockServer({ weekday: 6, dailySeed: 5, owned: [2] });
  const call = async (method, path, body) => { const r = await server.route(method, path, body); return { status: r.status, body: r.status === 204 ? null : await r.json() }; };
  const daily = await call('GET', '/daily');
  assert.ok(!('deck' in daily.body.course) && !('bossAt' in daily.body.course) && !('patterns' in daily.body.course));
  assert.equal(daily.body.course.format, 'bossrush');
  assert.equal((await call('POST', '/runs', { version: ENGINE_VERSION, mode: 'daily', ship: 1 })).status, 400);
  const standard = (await call('POST', '/runs', { version: ENGINE_VERSION, ship: 2 })).body;
  assert.equal(standard.seed & 3, 2); assert.equal(standard.flags, 0);
  const ticket = (await call('POST', '/runs', { version: ENGINE_VERSION, mode: 'daily' })).body;
  assert.equal(ticket.flags, dailyFlags(6)); assert.equal(ticket.seed, 5);
  assert.equal((await call('POST', '/runs', { version: ENGINE_VERSION, mode: 'daily' })).body.code, 'daily_used');
  const flown = warp(createRun(ticket.seed, ticket.flags), 30);
  const receipt = (await call('POST', `/runs/${ticket.runId}/finish`, { inputs: flown.inputs, version: ENGINE_VERSION })).body;
  assert.equal(receipt.score, Math.floor(flown.state.score)); assert.equal(receipt.completed, false); assert.ok(receipt.daily);
  const weekly = (await call('GET', '/weekly')).body;
  assert.equal(weekly.kind, 'weekly'); assert.ok(weekly.self.days >= 1); assert.ok(Date.parse(weekly.resetsAt) > Date.now());
  assert.equal((await call('POST', '/perf', {})).status, 204);
  assert.equal(createMockServer({ course: null }).dailyCourse, null);
});
