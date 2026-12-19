// DEV ONLY. game.mjs imports this module inside `if (import.meta.env.DEV)`, so the
// production bundle never contains it (checked after every build). It provides:
//   ?eh=anomalies:whitehole+hotzone;format:sprint;ship:2;daily:1;weekday:6;seed:1234
//       force the course of a casual flight (createRun's lab-only `override`)
//   ?warp=75 | ?warp=gate
//       fast-forward a fresh flight with a simple auto-pilot, then hand over control
//   a mock /api/event-horizon server (fetch interceptor) so ranked flows, the Daily
//   card, the weekly league and the results screen run without a server.
import { createRun, step, describeCourse, pilotRadius, isInverted, resonanceReady, ANOMALIES, FORMATS, SHIPS } from './sim.mjs';
import { casualSeed, dailyFlags, utcWeekday, ENGINE_VERSION, ENGINE_HASH } from './flight-setup.mjs';
import { laneToGeo } from './course-geometry.mjs';

// ---- ?eh= course override --------------------------------------------------------
export function parseCourseParam(search) {
  const raw = new URLSearchParams(search).get('eh');
  if (!raw) return null;
  const fields = {};
  for (const part of raw.split(';')) {
    const at = part.indexOf(':');
    if (at > 0) fields[part.slice(0, at).trim().toLowerCase()] = part.slice(at + 1).trim();
  }
  const override = {};
  // URLSearchParams turns '+' into a space; accept '+', space or ',' between ids.
  if ('anomalies' in fields) override.anomalies = fields.anomalies === 'none' ? [] : fields.anomalies.split(/[+ ,]+/).filter(id => ANOMALIES.includes(id));
  if (FORMATS.includes(fields.format)) override.format = fields.format;
  const ship = Number.parseInt(fields.ship, 10);
  if (ship >= 0 && ship < SHIPS.length) override.ship = ship;
  const daily = fields.daily === '1' || fields.daily === 'true';
  const weekday = Number.parseInt(fields.weekday, 10);
  const seed = Number.parseInt(fields.seed, 10);
  return {
    seed: Number.isFinite(seed) && seed > 0 ? seed >>> 0 : null,
    flags: daily ? dailyFlags(weekday >= 0 && weekday <= 6 ? weekday : utcWeekday()) : 0,
    override: Object.keys(override).length ? override : null,
    ship: override.ship ?? null,
  };
}

// A casual ticket for the forced course, or null when there is no ?eh=.
export function casualTicket(search, pickedShip) {
  const lab = parseCourseParam(search);
  if (!lab) return null;
  const ship = lab.ship ?? pickedShip;
  const seed = lab.seed ?? casualSeed(ship, crypto.getRandomValues(new Uint32Array(1))[0]);
  return { casual: true, seed, flags: lab.flags, override: lab.override, version: ENGINE_VERSION, maxTicks: 36000 };
}

export function parseWarp(search) {
  const raw = new URLSearchParams(search).get('warp');
  if (raw === 'gate') return 'gate';
  const seconds = Number(raw);
  return Number.isFinite(seconds) && seconds > 0 ? Math.min(599, seconds) : null;
}

// ---- auto-pilot --------------------------------------------------------------------
// Follows the engine's guaranteed corridor (s.knots, lane units), chases Resonance
// Shards in a Breachstorm, and uses Phase Shift on anything about to touch it. Good
// enough to reach a late moment for screenshots; deaths are rewound in warp().
const LOOK_AHEAD = .35;
function corridorLane(s, t) {
  const k = s.knots;
  if (!k?.length) return .8;
  if (t <= k[0].t) return k[0].c;
  for (let i = 0; i < k.length - 1; i++) {
    if (t <= k[i + 1].t) { const span = k[i + 1].t - k[i].t || 1, u = (t - k[i].t) / span; return k[i].c + (k[i + 1].c - k[i].c) * u; }
  }
  return k[k.length - 1].c;
}
// The white-hole mirror is its own inverse, so laneToGeo also maps geometry back to lanes.
const toLane = (s, geo) => laneToGeo(geo, s.rules.whitehole);
function threatened(s) {
  const R = pilotRadius(s);
  const near = o => o.angle > -.02 && o.angle < .14 && Math.abs(o.radius - R) < (o.size ?? .04) + .05;
  for (const o of s.objects) if (o.type !== 'shard' && o.type !== 'resonance' && near(o)) return true;
  for (const list of [s.mines, s.wells, s.comets, s.attacks.filter(a => a.type === 'claw')]) for (const o of list) if (near(o)) return true;
  for (const c of [...s.crossers, ...s.attacks.filter(a => a.type === 'spear')]) if (Math.hypot(c.x, c.y + R) < .12 && (c.warning ?? 0) <= 0) return true;
  return false;
}
export function autopilot(s, bias = 0) {
  let target = corridorLane(s, s.clock + LOOK_AHEAD) + bias;
  if (s.darkStage === 2) {
    // Breachstorm: chase the next Resonance Shard once it is close; the corridor otherwise.
    const shard = s.objects.filter(o => o.type === 'resonance' && o.angle > .03 && o.angle < .9).sort((a, b) => a.angle - b.angle)[0];
    if (shard) target = toLane(s, shard.radius) + bias * .3;
  }
  if (s.heat > 60) target = Math.max(target, s.rules.heatEdge + .08);
  const want = s.radius + s.velocity * .25 < target;
  const dash = resonanceReady(s) || (s.energy >= 100 && threatened(s));
  return { boost: isInverted(s) ? !want : want, dash };
}

// Advance a fresh run to `seconds` (or to just before its first gate offer). Deaths
// rewind a few seconds and retry with a nudged line. Returns the new state, every
// input bit (for the replay and the crash replay) and the events of the kept ticks.
export function warp(state, target, { maxTicks = 36000, maxRewinds = 240 } = {}) {
  // Gates are scheduled in field time; a numeric warp means run time.
  const done = target === 'gate' ? s => s.clock >= Math.max(0, s.plan.firstGate - .6) : s => s.time >= target;
  let s = structuredClone(state), rewinds = 0, bias = 0;
  const inputs = [], events = [], snaps = [{ state: structuredClone(s), len: 0 }];
  while (s.alive && !done(s) && inputs.length < maxTicks - 60) {
    if (s.tick % 90 === 0 && snaps.at(-1).len !== inputs.length) { snaps.push({ state: structuredClone(s), len: inputs.length }); if (snaps.length > 16) snaps.shift(); }
    const input = autopilot(s, bias);
    inputs.push((input.boost ? 1 : 0) | (input.dash ? 2 : 0));
    step(s, input);
    events.push(s.events.filter(e => e.type !== 'death'));
    if (!s.alive && s.cause !== 'complete') {
      if (++rewinds > maxRewinds) break;
      const back = snaps[Math.max(0, snaps.length - 1 - (rewinds % 3))];
      snaps.length = snaps.indexOf(back) + 1;
      s = structuredClone(back.state); inputs.length = back.len; events.length = back.len;
      bias = (Math.random() - .5) * .16;
    }
  }
  return { state: s, inputs, events: events.flat(), rewinds };
}

// ---- mock server -------------------------------------------------------------------
// The server's lobby forecast: only fields that cannot reveal the seed.
const LOBBY_FIELDS = ['version', 'daily', 'weekday', 'format', 'ship', 'anomalies', 'scoreBonus', 'sector', 'mirror', 'bounties'];
export const lobbyCourse = course => Object.fromEntries(LOBBY_FIELDS.map(key => [key, course[key]]));
const PILOTS = ['Nova', 'Orbit Kid', 'Pulsar Pete', 'Vega', 'Halley', 'Quasar Queen', 'Rook', 'Ion', 'Zenith', 'Lumen'];
const entry = (i, extra) => ({ playerId: `p${i}`, name: PILOTS[i % PILOTS.length], avatar: null, rank: i + 1, ...extra });
function json(body, status = 200) { return new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }); }

// Ships (like the API): the Wayfarer is free, the others cost their SHIP_PRICES entry from the
// bank. A purchase names the price shown; a different one (or none, for a ship whose price is
// not the legacy flat price) is refused with 409 price_changed and charges nothing.
// shipFail: 'load' (GET /ships fails), 'buy' (purchase fails), 'timeout' (purchase charges,
// then the reply is lost: a retry must report already owned). shipDelay: ms per ship call.
export const MOCK_SHIP_PRICES = Object.freeze({ 1: 1_000_000, 2: 1_000_000, 3: 3_000_000 });
export const MOCK_LEGACY_PRICE = 1_000_000;
const wait = ms => ms > 0 ? new Promise(resolve => setTimeout(resolve, ms)) : null;

export function createMockServer({ weekday = utcWeekday(), dailySeed = 2813285858, course = 'auto', dailyUsed = false, dayIndex = utcWeekday(),
  configVersion = ENGINE_VERSION, configHash = ENGINE_HASH, balance = 2_400_000, owned = [], shipFail = null, shipDelay = 0 } = {}) {
  const config = { enabled: true, version: configVersion, engineHash: configHash, watchEnabled: false };
  const flags = dailyFlags(weekday), state = { dailyUsed, runs: new Map(), next: 1, attempts: 12, deaths: 11, best: 61234, dailyBest: null,
    weekly: { score: 214500, days: 3 }, bank: balance, owned: new Set([0, ...owned]), shipFail, shipDelay, purchases: 0 };
  const hangar = () => ({ owned: [...state.owned].sort(), purchasable: [1, 2, 3],
    prices: Object.fromEntries(Object.entries(MOCK_SHIP_PRICES).map(([id, price]) => [String(id), price])), price: MOCK_LEGACY_PRICE, balance: state.bank });
  const shipBody = ship => ({ ship, owned: [...state.owned].sort(), price: MOCK_SHIP_PRICES[ship], balance: state.bank });
  // Date.now (not new Date()) so a dev clock shift can walk the mock across 00:00 UTC:
  // a later day gets its own seed and that day's weekday.
  const dayNow = () => new Date(Date.now()).toISOString().slice(0, 10), today = dayNow();
  const courseNow = () => {
    if (course === null) return null;
    const later = dayNow() !== today;
    return lobbyCourse(describeCourse(later ? (dailySeed + 1) >>> 0 : dailySeed, later ? dailyFlags(utcWeekday()) : flags));
  };
  const dailyCourse = courseNow();
  const scores = () => ({ kind: 'scores', scope: 'Discord server standings', verification: 'Verified Discord flights',
    entries: Array.from({ length: 10 }, (_, i) => entry(i, { score: 180000 - i * 13000, survival: 400 - i * 25 })),
    self: { playerId: 'me', name: 'You', rank: 14, score: state.best, survival: 210 }, nearest: { gap: 4100, name: 'Lumen' } });
  const daily = () => ({ kind: 'daily', scope: `Daily Challenge · ${dayNow()}`, verification: 'Verified Daily flights', pilots: 9,
    entries: Array.from({ length: 6 }, (_, i) => entry(i, { score: 120000 - i * 11000, survival: 200 - i * 12, maxCombo: 30 - i * 3 })),
    self: state.dailyBest ? { playerId: 'me', name: 'You', rank: 4, score: state.dailyBest, survival: 150, maxCombo: 18 } : null, course: courseNow() });
  const resets = () => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() + (7 - (d.getUTCDay() + 6) % 7)); return d.toISOString().replace('.000', ''); };
  const weekly = () => ({ kind: 'weekly', weekStart: today, weekEnd: today, scope: 'Weekly league · this week', verification: 'Sum of Daily Challenge scores this week · resets Monday 00:00 UTC',
    entries: Array.from({ length: 10 }, (_, i) => entry(i, { score: 540000 - i * 41000, days: Math.max(1, 6 - (i % 5)), bestDay: 150000 - i * 9000, survival: 900, maxCombo: 40 - i })),
    self: { playerId: 'me', name: 'You', rank: 7, score: state.weekly.score, days: state.weekly.days, bestDay: 90000, survival: 500, maxCombo: 22 },
    pilots: 23, dayIndex, resetsAt: resets() });
  const board = kind => ({ kind, scope: 'Discord server standings', verification: 'Verified Discord flights', entries: Array.from({ length: 5 }, (_, i) => entry(i, { deaths: 50 - i, attempts: 60 - i, averageScore: 9000 - i * 500, bestCombo: 44 - i * 3 })), self: null });

  async function route(method, path, body) {
    if (method === 'GET' && path === '/config') return json(config);
    if (method === 'GET' && path === '/leaderboard') return json(scores());
    if (method === 'GET' && ['/failures', '/averages', '/combos'].includes(path)) return json(board(path.slice(1)));
    if (method === 'GET' && path === '/daily') return json(daily());
    if (method === 'GET' && path === '/weekly') return json(weekly());
    if (path === '/perf') return json(null, 204);
    if (path === '/live-ticket') return json({ error: 'Live watching is off in the mock.', code: 'watch_disabled' }, 403);
    if (path === '/emojis') return json({ emojis: [] });
    if (method === 'GET' && path === '/ships') {
      await wait(state.shipDelay);
      if (state.shipFail === 'load') return json({ error: 'The hangar is reconnecting. Try again shortly.', code: 'unavailable' }, 503);
      return json(hangar());
    }
    if (method === 'POST' && path === '/ships/purchase') {
      await wait(state.shipDelay);
      const ship = body?.ship, keys = Object.keys(body ?? {});
      const priceOk = !('price' in (body ?? {})) || (Number.isSafeInteger(body.price) && body.price > 0 && body.price < 2 ** 31);
      if (body?.version !== ENGINE_VERSION || ![1, 2, 3].includes(ship) || !priceOk || keys.some(k => !['ship', 'version', 'price'].includes(k))) {
        return json({ error: 'Request fields are invalid.', code: 'invalid_request' }, 400);
      }
      if (state.shipFail === 'buy') return json({ error: 'The hangar is reconnecting. Try again shortly.', code: 'unavailable' }, 503);
      if (state.owned.has(ship)) return json({ result: 'already_owned', ...shipBody(ship) });
      const price = MOCK_SHIP_PRICES[ship];
      if ((body.price ?? MOCK_LEGACY_PRICE) !== price) return json({ error: 'The price changed. Check it and try again.', code: 'price_changed', ...shipBody(ship) }, 409);
      if (state.bank < price) {
        const shortfall = price - state.bank;
        return json({ error: `You need ${shortfall.toLocaleString('en-US')} more Acosmicoins in your bank.`, code: 'insufficient_funds', shortfall, depositCommand: '/bank deposit', ...shipBody(ship) }, 409);
      }
      state.bank -= price; state.owned.add(ship); state.purchases++;
      if (state.shipFail === 'timeout') { state.shipFail = null; return json({ error: 'Gateway timeout', code: 'unavailable' }, 504); }
      return json({ result: 'purchased', ...shipBody(ship) });
    }
    if (method === 'POST' && path === '/runs') {
      if (body?.version !== ENGINE_VERSION) return json({ error: 'Wrong engine version.', code: 'invalid_request' }, 400);
      const isDaily = body.mode === 'daily';
      if (isDaily && 'ship' in body) return json({ error: 'Request fields are invalid.', code: 'invalid_request' }, 400);
      if (isDaily && state.dailyUsed) return json({ error: 'Daily used.', code: 'daily_used' }, 409);
      if (!isDaily && body.ship && !state.owned.has(body.ship)) return json({ error: 'Buy this ship before flying it.', code: 'ship_locked' }, 409);
      const seed = isDaily ? dailySeed : casualSeed(body.ship ?? 0, crypto.getRandomValues(new Uint32Array(1))[0]);
      const runId = `mock-${state.next++}`;
      state.runs.set(runId, { seed, flags: isDaily ? flags : 0, daily: isDaily });
      if (isDaily) state.dailyUsed = true;
      state.attempts++;
      return json({ runId, seed, flags: isDaily ? flags : 0, version: ENGINE_VERSION, maxTicks: 36000, stats: { attempts: state.attempts, deaths: state.deaths }, ...(isDaily ? { challengeDate: today } : {}) });
    }
    const finish = /^\/runs\/([^/]+)\/(finish|abandon)$/.exec(path);
    if (method === 'POST' && finish) {
      const run = state.runs.get(decodeURIComponent(finish[1]));
      if (!run) return json({ error: 'Run unavailable.', code: 'run_unavailable' }, 404);
      if (finish[2] === 'abandon') { state.runs.delete(finish[1]); return json({}); }
      // Verify like the server: replay the inputs with the stored seed and flags.
      const s = createRun(run.seed, run.flags);
      for (const bits of body.inputs ?? []) { if (!s.alive) break; step(s, { boost: !!(bits & 1), dash: !!(bits & 2) }); }
      const score = Math.floor(s.score), completed = s.cause === 'complete';
      if (!completed) state.deaths++;
      const personalBest = score > state.best; if (personalBest) state.best = score;
      let dailyResult = null;
      if (run.daily) { state.dailyBest = score; state.weekly = { score: state.weekly.score + score, days: state.weekly.days + 1 }; dailyResult = { rank: 4, challengeDate: today, personalBest: true, closed: false, leaderboard: daily() }; }
      return json({ score, rank: personalBest ? 3 : 14, previousRank: 14, rankChange: personalBest ? 11 : 0, survival: s.tick / 60, nearMisses: s.nearMisses, shards: s.shards,
        maxCombo: s.maxCombo, personalBest, comboRecord: false, comboPersonalBest: false, completed, stats: { attempts: state.attempts, deaths: state.deaths },
        leaderboard: scores(), daily: dailyResult });
    }
    return json({ error: `Mock has no route for ${method} ${path}`, code: 'not_found' }, 404);
  }

  return { route, dailyCourse, state, flags, config };
}

// Route /api/event-horizon/* through the mock; everything else goes to the network.
export function installMockFetch(server, target = globalThis) {
  const original = target.__ehOriginalFetch ?? target.fetch.bind(target);
  target.__ehOriginalFetch = original;
  target.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url, location.origin);
    if (!url.pathname.startsWith('/api/event-horizon/')) return original(input, init);
    const path = url.pathname.slice('/api/event-horizon'.length), method = (init.method || 'GET').toUpperCase();
    const body = init.body ? JSON.parse(init.body) : undefined;
    return server.route(method, path, body);
  };
  return () => { target.fetch = original; };
}
