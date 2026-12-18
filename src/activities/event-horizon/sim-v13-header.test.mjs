// The sim.mjs header is the state and event contract for the renderer, game.mjs and the
// verifier. This test parses its STATE KEYS and EVENTS blocks and checks every object of
// every kind seen in real flights against them: exact key list and order, and each
// value's type and bound. A field that exists in state but not in the header fails, and
// so does a documented kind or event that the sweep never produced (coverage).
// Flights: corridor-probe pilots (every phase, Darkn1de, gates, power-ups), random-input
// pilots on the real engine (deaths, shields, misses) and every format.
// Default: about 15 s. EH_FULL=1: about 6x the flights.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as E from './sim.mjs';
import { loadProbeEngine, probeFlight } from '../../../dev/eh13-probe.mjs';

const FULL = process.env.EH_FULL === '1';
const SRC = readFileSync(new URL('./sim.mjs', import.meta.url), 'utf8');

export function parseHeader(src) {
  const lines = [];
  for (const line of src.split('\n')) { if (!line.startsWith('//')) break; lines.push(line.slice(2).trim()); }
  const text = lines.join(' ');
  const state = text.slice(text.indexOf('STATE KEYS.'), text.indexOf('EVENTS.'));
  const events = text.slice(text.indexOf('EVENTS.'), text.indexOf('No value is ever NaN'));
  const shapes = body => {
    const out = new Map(), re = /(?:^|\s)([a-z][a-z.-]*)(?: <=\d+| \d+ x)? \{([^{}]*)\}/g;
    let m;
    while ((m = re.exec(body))) {
      const fields = m[2].split(', ').map(item => { const sp = item.indexOf(' '); return sp < 0 ? [item, ''] : [item.slice(0, sp), item.slice(sp + 1)]; });
      out.set(m[1], fields);
    }
    return out;
  };
  return { state: shapes(state), events: shapes(events) };
}

const TABLES = { FORMATS: E.FORMATS, ANOMALIES: E.ANOMALIES, PHASE_KINDS: E.PHASE_KINDS, FORMATIONS: E.FORMATIONS,
  POWERUPS: E.POWERUPS, BOUNTIES: E.BOUNTIES };
function checkValue(v, type, where) {
  if (Object.is(v, -0)) return `${where} is -0`;
  if (typeof v === 'number' && !Number.isFinite(v)) return `${where} is ${v}`;
  if (type === '') return null; // `type` key of an event
  const alts = type.split('|');
  if (alts.includes('null') && v === null) return null;
  const t = alts[0], base = t.replace(/\[.*$/, '');
  const range = t.match(/\[(-?[\d.e]+),(-?[\d.e]+)\]$/);
  if (TABLES[base]) {
    const table = TABLES[base];
    if (t.endsWith('[]')) return Array.isArray(v) && v.every(x => table.includes(x)) ? null : `${where} ${JSON.stringify(v)} not ${base}`;
    return table.includes(v) ? null : `${where} ${JSON.stringify(v)} not in ${base}`;
  }
  switch (base) {
    case 'bool': if (typeof v !== 'boolean') return `${where} not bool`; return null;
    case 'str': if (typeof v !== 'string') return `${where} not str`; return null;
    case 'list': if (!Array.isArray(v)) return `${where} not list`; return null;
    case 'obj': if (!v || typeof v !== 'object' || Array.isArray(v)) return `${where} not obj`; return null;
    case 'uint32': if (!(Number.isInteger(v) && v >= 0 && v <= 0xffffffff)) return `${where}=${v} not uint32`; return null;
    case 'id': if (!(Number.isInteger(v) && v >= 1)) return `${where}=${v} not an id`; return null;
    case 'int': if (!Number.isInteger(v)) return `${where}=${v} not int`; break;
    case 'num': case 'lane': case 'geo': case 'rad': case 's': case 'fs': if (typeof v !== 'number') return `${where} not a number`; break;
    default: return `${where}: unknown header type "${type}"`;
  }
  if (range && !(v >= +range[1] && v <= +range[2])) return `${where}=${v} outside [${range[1]},${range[2]}]`;
  return null;
}

const H = parseHeader(SRC);
const seen = new Set(), problems = new Map();
function check(kind, o, map = H.state) {
  seen.add((map === H.events ? 'event:' : '') + kind);
  const fields = map.get(kind);
  if (!fields) return report(kind, `kind "${kind}" not documented`);
  const keys = Object.keys(o).join(), want = fields.map(f => f[0]).join();
  if (keys !== want) return report(kind, `keys ${keys} != header ${want}`);
  for (const [k, type] of fields) { const p = checkValue(o[k], type, `${kind}.${k}`); if (p) report(kind + '.' + k, p); }
}
function report(key, msg) { if (!problems.has(key)) problems.set(key, msg); }
function scan(s) {
  check('run', s); check('course', s.course); check('plan', s.plan); check('mods', s.mods); check('rules', s.rules); check('timers', s.timers);
  for (const b of s.course.bounties) check('course.bounties', b);
  const lists = [['objects', s.objects], ['crossers', s.crossers], ['phase', s.specials], ['phase', s.pending], ['gates', s.gates],
    ['powerups', s.powerups], ['mines', s.mines], ['wells', s.wells], ['portals', s.portals], ['comets', s.comets],
    ['bounties', s.bounties], ['knots', s.knots], ['reserve', s.reserve]];
  for (const [kind, l] of lists) for (let i = 0; i < l.length; i++) check(kind, l[i]);
  for (const a of s.attacks) check(a.type, a);
  if (s.flare) check('flare', s.flare);
  if (s.jets) check('jets', s.jets);
  for (const e of s.events) check(e.type, e, H.events);
}

const probe = await loadProbeEngine();
const scanned = { ...probe, step(s, input) { probe.step(s, input); scan(s); return s; } };
const n = FULL ? 40 : 6;
for (let i = 0; i < n; i++) {
  const seed = (Math.imul(i + 1, 2654435761) ^ 0x51ed27) >>> 0, flags = i % 2 ? 1 | ((i % 7) << 1) : 0;
  const override = i % 4 === 3 ? { anomalies: [E.ANOMALIES[i % 8]] } : i % 4 === 2 ? { format: ['bossrush', 'sprint', 'depth'][(i >> 2) % 3] } : null;
  probeFlight(scanned, seed, flags, override, FULL ? 600 : 200, i % 3 !== 0);
}
// Random pilots that cannot die (contacts still graze and break shields): spears, crystals,
// missed gates. Then random pilots on the real engine: deaths.
const tmp = mkdtempSync(join(tmpdir(), 'eh13-header-'));
writeFileSync(join(tmp, 'engine.mjs'), SRC.replace('function die(s, cause) {', 'function die(s, cause) { return false;'));
const tough = await import(pathToFileURL(join(tmp, 'engine.mjs')).href);
rmSync(tmp, { recursive: true, force: true });
for (const [engine, flights] of [[tough, FULL ? 60 : 8], [E, FULL ? 200 : 24]]) for (let i = 0; i < flights; i++) {
  const s = engine.createRun((Math.imul(i + 7, 2246822519) ^ 0x2c1b3c6d) >>> 0, i % 3 ? 1 | ((i % 7) << 1) : 0,
    i % 5 === 4 ? { anomalies: [E.ANOMALIES[i % 8]], format: E.FORMATS[i % 4] } : null);
  if (engine === tough) s.shield = 1; // so contacts also break shields
  let x = i + 1, hold = false;
  for (let t = 0; t < (engine === E ? 36000 : 12000) && s.alive; t++) {
    x = (Math.imul(x, 1103515245) + 12345) >>> 0;
    if (x % 19 === 0) hold = !hold;
    engine.step(s, { boost: hold, dash: (x >>> 12) % 97 === 0 });
    scan(s);
  }
}

test('every object in real flights matches the header exactly (keys, order, types, bounds)', () => {
  assert.deepEqual([...problems.values()], []);
});
test('every documented state shape and event occurred in the sweep', () => {
  const missing = [...H.state.keys()].filter(k => !seen.has(k)).concat([...H.events.keys()].filter(k => !seen.has('event:' + k)));
  assert.deepEqual(missing, []);
});
test('the header parser sees every kind', () => {
  for (const k of ['run', 'course', 'plan', 'rules', 'objects', 'crossers', 'claw', 'spear', 'phase', 'gates', 'powerups', 'mines',
    'wells', 'portals', 'comets', 'flare', 'jets', 'timers', 'bounties', 'course.bounties', 'knots', 'reserve']) assert.ok(H.state.has(k), k);
  assert.ok(H.events.size >= 28, 'events parsed: ' + [...H.events.keys()]);
});
