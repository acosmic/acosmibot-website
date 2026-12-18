import test from 'node:test';
import assert from 'node:assert/strict';
import { holeWeather, createWeather, eventReach, quietLine, bandTop, diskToScreen, whitePalette, EVENT_KINDS, QUIET_Y, RIM_RADIUS,
  EVENT_MARGIN, PROMINENCE_REACH, SPOT_GLOW, BAND2_WIDTH, SCHEDULE } from './hole-weather.mjs';
import { sectorTheme, SECTOR_COUNT, LANE_INNER, LANE_FADE, SHADOW_RADIUS, lensStrength } from './sectors.mjs';
import { TIER_FEATURES, tierFeatures } from './pipeline.mjs';
import { SEASONS } from './seasonal.mjs';
import { holeFragment } from './pixi-shaders.mjs';

const seasons = SEASONS.map(s => s.id);
const sectors = Array.from({ length: SECTOR_COUNT }, (_, id) => id);
const snapshot = w => JSON.stringify({ ...w, active: w.active });

test('weather is a pure function of sector, seed and time', () => {
  const theme = sectorTheme(3);
  for (const t of [0, 1.5, 37.25, 600, 3599.9]) {
    const a = snapshot(holeWeather(t, theme, { seed: 42 })), b = snapshot(holeWeather(t, theme, { seed: 42 }));
    assert.equal(a, b, `t=${t}`);
    // Reusing an output object gives the same values (no hidden state).
    const out = createWeather(); holeWeather(t + 100, theme, { seed: 9 }, out);
    assert.equal(snapshot(holeWeather(t, theme, { seed: 42 }, out)), a);
  }
  let differs = 0;
  for (let t = 0; t < 300; t += 7) if (snapshot(holeWeather(t, theme, { seed: 1 })) !== snapshot(holeWeather(t, theme, { seed: 2 }))) differs++;
  assert.ok(differs > 35, 'seeds give different skies');
});

test('every event kind stays inside the disk edge and the first lane, for every sector and intensity', () => {
  for (const season of seasons) for (const id of sectors) {
    const theme = sectorTheme(id, season);
    assert.ok(theme.outer < LANE_INNER);
    for (const kind of [...EVENT_KINDS, 'band2']) for (let i = 0; i <= 20; i++) {
      const reach = eventReach(kind, theme, i / 20);
      assert.ok(Number.isFinite(reach) && reach > SHADOW_RADIUS, `${season}/${id} ${kind}`);
      assert.ok(reach <= theme.outer + 1e-9, `${season}/${id} ${kind} ${i / 20}: ${reach} > disk edge ${theme.outer}`);
      assert.ok(reach < LANE_INNER - .002, `${season}/${id} ${kind}: ${reach} reaches the lane`);
    }
    // The rim-anchored kinds stay clear of the edge by a margin, not just by the fade.
    assert.ok(eventReach('prominence', theme, 1) <= theme.outer - EVENT_MARGIN + 1e-9);
    assert.ok(eventReach('ripple', theme, 1) < theme.outer - LANE_FADE / 2);
  }
});

test('the live uniforms honour those limits over an hour of weather, at full gameplay excitement', () => {
  for (const id of sectors) for (const white of [false, true]) {
    const theme = sectorTheme(id), w = createWeather();
    const forced = EVENT_KINDS.map((kind, i) => ({ kind, t0: i * 3, repeat: true, intensity: 1 }));
    for (let t = 0; t < 3600; t += .37) {
      holeWeather(t, theme, { seed: id * 7 + 1, depth: 1, white, forced: t % 120 < 60 ? forced : null, pulse: { t0: Math.floor(t / 20) * 20, intensity: 1 } }, w);
      if (w.prom[3] > 0) assert.ok(RIM_RADIUS + w.prom[2] + PROMINENCE_REACH * w.promb[0] <= theme.outer - EVENT_MARGIN + 1e-9, `prominence s${id}`);
      if (w.spotGlow[3] > 0) assert.ok(Math.hypot(w.spotGlow[0], w.spotGlow[1]) + 2.2 * SPOT_GLOW <= theme.outer - EVENT_MARGIN + 1e-9, `hotspot glow s${id}`);
      if (w.spot[2] > 0) assert.ok(w.spot[0] < theme.outer, 'hotspot orbit inside the disk');
      if (w.band2[3] > 0) assert.ok(w.band2[2] + 2.2 * w.band2b[0] <= theme.outer - EVENT_MARGIN + 1e-9, `band2 s${id}`);
      assert.ok(w.ripple[3] <= .7 && w.flare <= 1, 'bounded amplitudes');
    }
  }
});

test('the shader lane-fades every event term and dims extra light under the text', () => {
  const body = holeFragment;
  for (const marker of ['uProm.w*laneFade', 'uSpotG.w*', 'lum2*laneFade', 'rays*uWhite*.55*laneFade', ',2.))*laneFade'])
    assert.ok(body.includes(marker), `missing lane fade near ${marker}`);
  assert.ok(/uSpotG\.z\)\)\*laneFade\*quiet/.test(body), 'hotspot glow is lane-faded and quiet under the text');
  assert.ok(body.includes('front+=c*quiet'), 'second band is quiet under the text');
  assert.ok(body.includes('smoothstep(uQuietY+.035,uQuietY-.035,p.y)'));
  // All disk light (which carries flares, hotspots and band motion) is lane-faded.
  assert.ok(body.includes('disk(length(d),atan(d.y,d.x),farDens)*laneFade') && body.includes('disk(length(d),atan(d.y,d.x),nearDens)*laneFade'));
});

test('band motion never lifts the bands into the text zone inside the shadow', () => {
  // The callouts sit in the central column; the band's edge curls up toward the rim
  // on its own (it is an ellipse), so the sides are checked against the static band.
  const column = .2, lift = .02;
  for (const id of sectors) {
    const theme = sectorTheme(id), w = theme.weather;
    const lowTilt = theme.tilt * (1 - .3 * w.sway), still = bandTop(theme.tilt, 0, undefined, .3);
    for (const roll of [-w.roll, w.roll]) {
      assert.ok(bandTop(lowTilt, roll, undefined, column) < QUIET_Y, `s${id} main band ${bandTop(lowTilt, roll, undefined, column)}`);
      assert.ok(bandTop(lowTilt, roll, undefined, .3) - still < lift, `s${id} lifts ${bandTop(lowTilt, roll, undefined, .3) - still}`);
    }
    // Over an hour of real weather, too.
    const out = createWeather();
    for (let t = 0; t < 3600; t += 1.3) {
      holeWeather(t, theme, { seed: 11 + id }, out);
      assert.ok(bandTop(out.tilt, out.roll, undefined, column) < QUIET_Y, `s${id} t=${t}`);
      if (out.band2[3] > 0) assert.ok(bandTop(out.band2[0], out.band2[1], out.band2[2] - BAND2_WIDTH[1], column) < QUIET_Y, `s${id} band2 t=${t}`);
    }
  }
});

test('events come at irregular intervals, every kind shows up, mostly calm', () => {
  for (const id of sectors) {
    const theme = sectorTheme(id), out = createWeather();
    const starts = Object.fromEntries([...EVENT_KINDS, 'band2'].map(k => [k, []]));
    let prev = new Set(), busy = 0, steps = 0;
    for (let t = 0; t < 3600; t += .25, steps++) {
      holeWeather(t, theme, { seed: 5 }, out);
      const now = new Set(out.active.map(a => a.kind));
      for (const k of now) if (!prev.has(k)) starts[k].push(t);
      if (out.active.some(a => a.kind !== 'band2')) busy++;
      prev = now;
    }
    for (const [kind, list] of Object.entries(starts)) {
      assert.ok(list.length >= 6, `s${id} ${kind} only ${list.length} times an hour`);
      const gaps = list.slice(1).map((t, i) => t - list[i]);
      const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
      const sd = Math.sqrt(gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / gaps.length);
      assert.ok(sd / mean > .3, `s${id} ${kind} beats too regularly (cv ${(sd / mean).toFixed(2)})`);
    }
    // Something erupts some of the time, never all of the time.
    assert.ok(busy / steps > .15 && busy / steps < .8, `s${id} busy ${(busy / steps).toFixed(2)}`);
  }
});

test('sectors have their own weather character', () => {
  const keys = new Set(sectors.map(id => JSON.stringify(sectorTheme(id).weather)));
  assert.equal(keys.size, SECTOR_COUNT);
  for (const season of seasons) for (const id of sectors) {
    const w = sectorTheme(id, season).weather;
    assert.ok(Object.isFrozen(w) && Object.isFrozen(w.mix) && w.mix.length === 4);
    assert.equal(w, sectorTheme(id).weather, 'weather comes from the sector, like the shape');
  }
  const stormy = sectorTheme(1).weather, calm = sectorTheme(6).weather;
  assert.ok(stormy.storm > calm.storm && stormy.pace > calm.pace && sectorTheme(7).weather.roll >= Math.max(...sectors.map(id => sectorTheme(id).weather.roll)));
});

test('reduced effects: slow, gentle, brightness-only events, nothing pops in', () => {
  for (const id of sectors) {
    const theme = sectorTheme(id), out = createWeather();
    let last = null;
    for (let t = 0; t < 2400; t += .1) {
      // The hole feeds reduced weather a third of the clock (pixi-hole.mjs).
      holeWeather(t * .33, theme, { seed: 3, reduced: true, depth: 1, pulse: { t0: Math.floor(t * .33 / 30) * 30, intensity: 1 } }, out);
      assert.equal(out.prom[3] + out.spot[2] + out.spotGlow[3] + out.ripple[2], 0, 'only brightness changes');
      assert.ok(out.flare <= .25 + 1e-9);
      if (last) {
        assert.ok(Math.abs(out.flare - last.flare) / .1 < .08, `s${id} flare changes fast at ${t}`);
        assert.ok(Math.abs(out.band2[3] - last.band2) / .1 < .03, `s${id} band2 pops at ${t}`);
        assert.ok(Math.abs(out.roll - last.roll) / .1 < .01 && Math.abs(out.tilt - last.tilt) / .1 < .01, 'slow motion');
      }
      last = { flare: out.flare, band2: out.band2[3], roll: out.roll, tilt: out.tilt };
    }
  }
});

test('low tier runs band motion only; medium and up add the events', () => {
  assert.deepEqual(['low', 'medium', 'high', 'ultra'].map(t => TIER_FEATURES[t].holeFx), [0, 1, 2, 2]);
  assert.equal(tierFeatures('future').holeFx, 2);
  const theme = sectorTheme(4), out = createWeather();
  const forced = EVENT_KINDS.map(kind => ({ kind, t0: 0, hold: .4, intensity: 1 }));
  holeWeather(50, theme, { seed: 1, fx: 0, forced, band2: 'on' }, out);
  assert.equal(out.prom[3] + out.spot[2] + out.ripple[2] + out.flare + out.band2[3], 0);
  assert.ok(out.squash !== 1 || out.roll !== 0, 'band still moves');
  holeWeather(50, theme, { seed: 1, fx: 1, forced, band2: 'on' }, out);
  assert.ok(out.prom[3] > 0 && out.spot[2] > 0 && out.ripple[2] > 0 && out.flare > 0 && out.band2[3] > 0);
  assert.equal(out.promb[3], 0, 'medium skips the prominence filaments');
});

test('gameplay only nudges the weather and is never required', () => {
  const theme = sectorTheme(0), a = createWeather(), b = createWeather();
  const forced = [{ kind: 'prominence', t0: 0, hold: .4, intensity: .6 }];
  holeWeather(30, theme, { seed: 1, forced }, a);
  holeWeather(30, theme, { seed: 1, forced, depth: 1 }, b);
  assert.ok(b.prom[3] > a.prom[3] && b.prom[3] < a.prom[3] * 1.5, 'a deep dive strengthens eruptions a little');
  holeWeather(30, theme, { seed: 1, pulse: { t0: 29.5, intensity: 1 } }, b);
  assert.ok(b.active.some(e => e.kind === 'pulse') && b.ripple[2] > 0, 'a combo pulse runs around the ring');
  // Without any gameplay input the sky still lives.
  const kinds = new Set();
  for (let t = 0; t < 900; t += .5) { holeWeather(t, theme, { seed: 1 }, a); for (const e of a.active) kinds.add(e.kind); }
  assert.deepEqual([...kinds].sort(), ['band2', 'flare', 'hotspot', 'prominence', 'ripple']);
});

test('white holes stream outward and use a pale palette', () => {
  const theme = sectorTheme(2), out = createWeather();
  let lastHeight = 0, lastR = 0;
  for (let s = 0; s < 1; s += .02) {
    holeWeather(10, theme, { seed: 1, white: true, forced: [{ kind: 'prominence', t0: 0, hold: s }, { kind: 'hotspot', t0: 0, hold: s, v: .9 }] }, out);
    assert.ok(out.prom[2] >= lastHeight - 1e-12, 'white-hole plumes keep rising');
    assert.ok(out.spot[0] >= lastR - 1e-12, 'white-hole clumps spiral outward');
    lastHeight = out.prom[2]; lastR = out.spot[0];
  }
  const pale = whitePalette(theme);
  assert.equal(pale, whitePalette(theme), 'cached');
  for (const c of [...pale.disk, pale.ring, pale.glow]) assert.ok(c.every(v => v >= 0 && v <= 1));
  assert.ok(pale.disk[1][2] > theme.disk[1][2], 'bluer than the Red Giant disk');
});

test('disk-to-screen mapping matches the lensing used by the shader', () => {
  const tilt = .3, lens = lensStrength(tilt);
  const top = diskToScreen(.372, Math.PI / 2, tilt, lens, 0);
  assert.ok(Math.abs(top.x) < 1e-9 && Math.abs(top.y - .364) < 1e-6, 'inner edge hugs the photon ring');
  const near = diskToScreen(.4, -Math.PI / 2, tilt, lens, 0);
  assert.ok(Math.abs(near.y + .4 * tilt) < 1e-9, 'near side projects straight');
  const rolled = diskToScreen(.4, 0, tilt, lens, .1);
  assert.ok(Math.abs(Math.hypot(rolled.x, rolled.y) - .4) < 1e-9 && rolled.y > 0, 'roll turns the image');
  assert.ok(SCHEDULE.channels.ripple.slot !== SCHEDULE.channels.prominence.slot);
});

test('the quiet line follows the in-hole text down on small screens', () => {
  assert.equal(quietLine(2000), QUIET_Y);
  assert.ok(Math.abs(quietLine(450) + 41 / 450) < 1e-12, 'desktop');
  assert.ok(quietLine(178) < -.2 && quietLine(178) >= -.22, 'phone');
  assert.equal(quietLine(60), -.22);
});
