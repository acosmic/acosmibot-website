// State bounds (plan section 1.7) on a test-only copy of the engine with deaths disabled,
// under random input for the full 36,000-tick replay cap. Default 24 seeds; EH_FULL=1: 200.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const FULL = process.env.EH_FULL === '1', SEEDS = FULL ? 200 : 24, TICKS = 36000;
const source = readFileSync(new URL('./sim.mjs', import.meta.url), 'utf8');
const dir = mkdtempSync(join(tmpdir(), 'eh13-bounds-')), file = join(dir, 'immortal.mjs');
writeFileSync(file, source.replace('function die(s, cause) {', 'function die(s, cause) { return false;'));
const E = await import(pathToFileURL(file).href);
rmSync(dir, { recursive: true, force: true });

export const CAPS = { objects: 128, crossers: 2, attacks: 11, gates: 3, powerups: 1, mines: 2, wells: 1, portals: 4, comets: 2,
  specials: 2, pending: 2, knots: 16, reserve: 16, events: 48, bounties: 2 };
const FLARE_KEYS = 'id,angle,reach,from,to,armed,checked,pass', JET_KEYS = 'id,shot,side,mode,from,to,eta,checked,gap';
function finite(v, path) {
  if (typeof v === 'number') { if (!Number.isFinite(v)) throw new Error(path + ' = ' + v); }
  else if (v && typeof v === 'object') for (const k of Object.keys(v)) finite(v[k], path + '.' + k);
}

test(`state stays bounded for ${SEEDS} seeds x ${TICKS} ticks of random input (deaths disabled)`, { timeout: 900000 }, () => {
  const worst = {};
  for (let i = 0; i < SEEDS; i++) {
    const flags = i % 3 === 0 ? 0 : 1 | ((i % 7) << 1);
    const s = E.createRun((Math.imul(i + 7, 2246822519) ^ 0x2c1b3c6d) >>> 0, flags);
    let x = i + 1, hold = false;
    for (let t = 0; t < TICKS && s.alive; t++) {
      x = (Math.imul(x, 1103515245) + 12345) >>> 0;
      if (x % 23 === 0) hold = !hold;
      E.step(s, { boost: hold, dash: (x >>> 12) % 151 === 0 });
      for (const key in CAPS) {
        const n = s[key].length;
        if (n > (worst[key] ?? 0)) worst[key] = n;
        if (n > CAPS[key]) assert.fail(`${key} = ${n} > ${CAPS[key]} (seed ${s.seed}, tick ${s.tick})`);
      }
      if (s.radius < .465 - 1e-9 || s.radius > 1.065 + 1e-9) assert.fail('radius ' + s.radius);
      if (Math.abs(s.velocity) > Math.max(...E.SHIPS.map(ship => ship.vmax)) + 1e-9 || s.heat < 0 || s.heat > 100 || s.energy < 0 || s.energy > 100) assert.fail('pilot bounds');
      if (!(s.score >= 0 && s.score <= 1e9) || s.multiplier < 1 || s.multiplier > 5 || s.combo > 9999 || s.resonance > 10) assert.fail('score bounds');
      if (s.phase > Math.max(2.5, ...E.SHIPS.map(ship => ship.dash)) || s.ward > Math.max(...E.SHIPS.map(ship => ship.ward)) || s.guard > .6 || s.shield > 1 || s.timers.magnet > 8 || s.timers.slow > 5 || s.timers.double > 8) assert.fail('timer bounds');
      if (s.flare && Object.keys(s.flare).join() !== FLARE_KEYS) assert.fail('flare shape ' + Object.keys(s.flare));
      if (s.jets && Object.keys(s.jets).join() !== JET_KEYS) assert.fail('jets shape ' + Object.keys(s.jets));
      if (t % 600 === 0) finite(s, 's');
    }
    finite(s, 's');
    assert.ok(s.tick === TICKS || s.cause === 'complete', 'immortal run ended early: ' + s.cause);
    // Mods are capped: boons at 2, curses at 1.
    for (const [k, v] of Object.entries(s.mods)) assert.ok(v <= (['glass', 'overdrive', 'blinddive', 'ballast'].includes(k) ? 1 : 2), k);
  }
  assert.ok(worst.objects > 20 && worst.gates === 3, JSON.stringify(worst));
});

test('a portal pair or gate trio can never be farmed by oscillating', () => {
  const s = E.createRun(5, 0, { anomalies: [] });
  s.nextWave = s.nextCrosser = s.nextGate = s.nextPowerup = s.slotAt = s.nextBoss = 1e9;
  s.portals = [{ id: 90, pair: 89, radius: .8, angle: .3, speed: .6, size: .04, used: false, exit: false },
    { id: 91, pair: 89, radius: .7, angle: .3, speed: .6, size: .04, used: false, exit: true }];
  s.gates = [{ id: 92, trio: 0, effect: 'magnet', radius: .8, angle: .3, speed: .6, size: .05, done: false },
    { id: 93, trio: 0, effect: 'glass', radius: .7, angle: .3, speed: .6, size: .05, done: false }];
  let portals = 0, passes = 0;
  for (let t = 0; t < 120; t++) {
    s.radius = t % 2 ? .8 : .7; s.velocity = 0; s.heat = 0;
    E.step(s, {});
    portals += s.events.filter(e => e.type === 'portal').length;
    passes += s.events.filter(e => e.type === 'gate-pass').length;
  }
  assert.equal(portals, 1); assert.equal(passes, 1);
});
