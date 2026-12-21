import test from 'node:test';
import assert from 'node:assert/strict';
import { SECTOR_COUNT, LANE_INNER, LANE_FADE, MAX_SEASON_HUE_TURN, normalizeSector, sectorFromSearch, resolveSector, sectorTheme,
  hueOf, lensStrength, lensedArcRadius, diskScreenExtent, SHADOW_RADIUS, DISK_INNER } from './sectors.mjs';
import { SEASONS } from './seasonal.mjs';

const seasons = SEASONS.map(s => s.id);
const colour = c => Array.isArray(c) && c.length === 3 && c.every(v => Number.isFinite(v) && v >= 0 && v <= 1);
const hueDistance = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };

test('sector ids normalise into 0..7 and bad input falls back to 0', () => {
  assert.equal(SECTOR_COUNT, 8);
  for (let i = 0; i < 8; i++) assert.equal(normalizeSector(i), i);
  assert.equal(normalizeSector(8), 0);
  assert.equal(normalizeSector(-1), 7);
  assert.equal(normalizeSector(3.7), 3);
  assert.equal(normalizeSector('5'), 5);
  assert.equal(normalizeSector(NaN), 0);
  assert.equal(normalizeSector(undefined), 0);
});

test('dev URL override is read only in dev and engine value wins otherwise', () => {
  assert.equal(sectorFromSearch('?sector=3'), 3);
  assert.equal(sectorFromSearch('?a=1&sector=6&b'), 6);
  assert.equal(sectorFromSearch('?sector=11'), 3);
  assert.equal(sectorFromSearch('?sectors=2'), null);
  assert.equal(sectorFromSearch(''), null);
  assert.equal(resolveSector(undefined, { dev: false, search: '?sector=3' }), 0);
  assert.equal(resolveSector(5, { dev: false, search: '?sector=3' }), 5);
  assert.equal(resolveSector(5, { dev: true, search: '?sector=3' }), 3);
  assert.equal(resolveSector(undefined, { dev: true, search: '' }), 0);
  assert.equal(resolveSector('x', { dev: false, search: '' }), 0);
  // Node has no import.meta.env, so the default is the non-dev path.
  assert.equal(resolveSector(2, { search: '?sector=7' }), 2);
});

test('every sector and season yields a complete, frozen, deterministic theme', () => {
  for (const season of seasons) for (let id = 0; id < SECTOR_COUNT; id++) {
    const theme = sectorTheme(id, season);
    assert.equal(theme, sectorTheme(id, season), 'cached and pure');
    assert.equal(theme.sector, id);
    assert.equal(theme.season, season);
    assert.ok(Object.isFrozen(theme) && Object.isFrozen(theme.disk) && Object.isFrozen(theme.disk[0]));
    assert.equal(theme.disk.length, 3);
    assert.equal(theme.fog.length, 3);
    assert.equal(theme.stars.length, 3);
    for (const c of [...theme.disk, theme.ring, theme.glow, ...theme.fog, ...theme.stars, theme.dust]) assert.ok(colour(c), `${season}/${id} ${c}`);
    for (const key of ['tilt', 'outer', 'ringSharpness', 'turbulence', 'flow', 'beam', 'streaks', 'fogDensity', 'warp'])
      assert.ok(Number.isFinite(theme[key]) && theme[key] > 0, `${season}/${id} ${key}`);
    assert.ok(theme.tilt > .15 && theme.tilt < .6);
    assert.equal(typeof theme.name, 'string');
  }
  assert.equal(sectorTheme(9, 'classic'), sectorTheme(1, 'classic'));
  assert.equal(sectorTheme(0, 'unknown'), sectorTheme(0, 'classic'));
});

test('the disk always fades out before the first scoring lane', () => {
  assert.equal(LANE_INNER, .465);
  for (const season of seasons) for (let id = 0; id < SECTOR_COUNT; id++) {
    const theme = sectorTheme(id, season);
    assert.ok(diskScreenExtent(theme) < LANE_INNER, `${season}/${id}`);
    assert.ok(theme.outer - LANE_FADE > DISK_INNER, 'fade band starts outside the inner edge');
  }
});

test('lensing hugs the disk inner edge to the photon ring and grows outward', () => {
  for (let id = 0; id < SECTOR_COUNT; id++) {
    const { tilt } = sectorTheme(id);
    assert.ok(lensStrength(tilt) > 0);
    const inner = lensedArcRadius(DISK_INNER, tilt);
    assert.ok(Math.abs(inner - .364) < 1e-9);
    assert.ok(inner > SHADOW_RADIUS);
    assert.ok(lensedArcRadius(.6, tilt) > inner);
  }
});

test('classic sectors are eight distinct looks', () => {
  const hues = Array.from({ length: SECTOR_COUNT }, (_, id) => sectorTheme(id).disk[1].join());
  assert.equal(new Set(hues).size, SECTOR_COUNT);
  const names = Array.from({ length: SECTOR_COUNT }, (_, id) => sectorTheme(id).name);
  assert.equal(new Set(names).size, SECTOR_COUNT);
  assert.equal(sectorTheme(0).name, 'Amber Classic');
});

test('seasonal sectors vary the season palette without leaving its family', () => {
  for (const season of seasons.filter(s => s !== 'classic')) {
    const base = sectorTheme(0, season);
    const mids = new Set();
    for (let id = 0; id < SECTOR_COUNT; id++) {
      const theme = sectorTheme(id, season);
      mids.add(theme.disk[1].join());
      for (let i = 0; i < 3; i++)
        assert.ok(hueDistance(hueOf(theme.disk[i]), hueOf(base.disk[i])) <= MAX_SEASON_HUE_TURN + .5, `${season}/${id} disk ${i}`);
      assert.ok(hueDistance(hueOf(theme.ring), hueOf(base.ring)) <= MAX_SEASON_HUE_TURN + .5);
      // Shape comes from the sector, so a season still feels different per sector.
      assert.equal(theme.tilt, sectorTheme(id).tilt);
      assert.equal(theme.ringSharpness, sectorTheme(id).ringSharpness);
    }
    assert.ok(mids.size >= 6, `${season} sectors differ`);
  }
});

test('low tier: sector 0 is the untinted artwork, other sectors tint the baked sky and add a halo', async () => {
  const { lowTierLook } = await import('./sectors.mjs');
  for (const season of ['classic', 'halloween', 'thanksgiving', 'christmas']) {
    const base = lowTierLook(sectorTheme(0, season));
    assert.deepEqual(base.far, [1, 1, 1]); assert.deepEqual(base.near, [1, 1, 1]); assert.equal(base.haloAlpha, 0);
    const seen = new Set();
    for (let sector = 0; sector < SECTOR_COUNT; sector++) {
      const look = lowTierLook(sectorTheme(sector, season));
      for (const tint of [look.far, look.near, look.halo]) for (const v of tint) assert.ok(v >= 0 && v <= 1);
      assert.ok(Math.max(...look.far) > .99 && Math.max(...look.near) > .99);   // never darkens the whole sky
      if (sector) assert.ok(look.haloAlpha > 0);
      assert.equal(lowTierLook(sectorTheme(sector, season), true).haloAlpha, 0);   // software renderers: sky tint only
      assert.deepEqual(lowTierLook(sectorTheme(sector, season), true).far, look.far);
      seen.add(look.far.map(v => v.toFixed(2)).join());
    }
    if (season === 'classic') assert.equal(seen.size, SECTOR_COUNT);   // eight different skies
  }
});
