import { ships, C, S } from './guide-catalog.mjs';
import { ART_DIR, shipArtSrc } from './ship-picker.mjs';
import { priceOf } from './ship-shop.mjs';
export function buildReference($, link) {
  for (const s of ships) {
    const b = link('models', 'ship' + s.id, s.name);
    const img = document.createElement('img');
    img.loading = 'lazy';
    img.src = ART_DIR + shipArtSrc(s.id);
    img.alt = '';
    const ability = document.createElement('small');
    ability.textContent = s.ability;
    b.prepend(img);
    b.append(ability);
  }
  const matrix = (id, cols, rows) =>
    ($(id).innerHTML =
      '<thead><tr>' +
      cols.map((c) => '<th>' + c + '</th>').join('') +
      '</tr></thead><tbody>' +
      rows.map((row) => '<tr>' + row.map((s) => '<td>' + s + '</td>').join('') + '</tr>').join('') +
      '</tbody>');
  const heads = ['Ship', ...ships.map((s) => s.name)];
  const val = (n, u = '') => (n ? Number(n.toFixed(2)) + u : '—'),
    table = (id, rows) =>
      matrix(
        id,
        heads,
        Object.entries(rows).map(([name, fn]) => [name, ...ships.map(fn)]),
      );
  table('shiptable', {
    Ability: (s) => s.ability,
    Effect: (s) => (s.shot ? S.SHOT_LANES + ' beams' : s.ward ? '1 hit / ' + s.ward + ' s' : s.dash + ' s'),
    Climb: (s) => val(s.facts.climb, ' s'),
    Dive: (s) => val(s.facts.dive, ' s'),
    'Heat gain': (s) => val(s.heat * 100, '%'),
    'Heat limit': (s) => val(s.heatCap * 100),
    Vents: (s) => val(s.vent),
    'Full recharge': (s) => val(s.facts.recharge, ' s'),
    'Energy / s': (s) => s.recharge,
    'Energy / shard': (s) => '+' + s.shards,
    Armor: (s) => (s.armor ? '1 hit / ' + s.armor + ' s' : '—'),
  });
  table('raw', {
    Thrust: (s) => s.thrust,
    'Dive assist': (s) => s.dive,
    'Top radial speed': (s) => s.vmax,
    Drag: (s) => s.drag,
    'Phase duration': (s) => val(s.dash, ' s'),
    'Charge delay': (s) => (s.shot ? S.SHOT_CHARGE + ' s' : '—'),
    'Beam reach': (s) => val(s.shot),
    'Shield time': (s) => val(s.ward, ' s'),
    'Burst radius': (s) => val(s.burst),
  });
  const glossary = (id, terms) =>
    ($(id).innerHTML = Object.entries(terms)
      .map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>')
      .join(''));
  glossary('terms', {
    'Score and survival':
      'Score combines survival, collections, passes and bonuses. Survival is elapsed flight time. Slow Time affects the field clock while survival keeps counting.',
    'Depth and deep time':
      'The multiplier rises from 1× at radius 0.94 to 5× at 0.49. Deep time counts accumulated seconds at 4× or higher. White Hole mirrors these bands.',
    'Energy and heat':
      'A full ability costs 100 energy. Heat builds below radius 0.66 and can end a run independently of hull hits. Never cross radius 0.465 on a normal course.',
    'Shards and Resonance':
      'The results counter tracks ordinary cyan gems. Framed gems advance the separate 10-shard boss meter. Magnet attracts ordinary shards.',
    'Close calls and razor passes':
      'Pass a rock without colliding, with its edge less than 0.105 radius units from the ship center. Under 0.06 earns a razor. Both count as one close call.',
    'Chain and longest chain':
      'Close calls and phase grazes refresh a six-second timer. Expiry resets the current chain. The best chain stays on the results card.',
    'Phase-throughs and crystals':
      'Passing through a hazard with Phase Shift or Cloak adds one stack. Breaking a crystal this way counts as one phase-through and two stacks.',
    'Shattered hazards':
      'Breaker Shot and Ice burst can remove debris, mines and active comets. These breaks count separately from phased crystals and give no points.',
    'Shields, ward and guard':
      'Armor and the Shield pickup share one slot. Ice Shield is a separate ward that absorbs contact first. A break gives 0.6 seconds of guard.',
    'Gates and pickups':
      'The first gate offer is scheduled around 20–24 field seconds, then 45–50 seconds after each offer. Temporary pickups start being eligible at 13 seconds, then every 20–30 field seconds when space allows.',
  });
  matrix(
    'bounties',
    ['Goal', 'Tier 1', 'Tier 2', 'Tier 3'],
    [
      ['Chain', '15 → 6,000', '25 → 10,000', '40 → 16,000'],
      ['Shards', '40 → 6,000', '60 → 10,000', '90 → 16,000'],
      ['Close calls', '30 → 6,000', '50 → 10,000', '80 → 16,000'],
      ['Survive', '1:30 → 5,000', '2:30 → 10,000', '4:00 → 18,000'],
      ['Deep time', '8 s → 7,000', '15 s → 12,000', '25 s → 18,000'],
      ['Phase-throughs', '3 → 6,000', '5 → 10,000', '7 → 16,000'],
    ],
  );
  glossary('records', {
    'Top score':
      'Your best verified score in this server. Longer survival breaks score ties, followed by player ID. The Discord leaderboard shows ten pilots.',
    'Attempts and deaths':
      'Each new ranked start counts as an attempt. Only a verified death counts as a death. A completed flight or disconnect adds no death.',
    'Highest average':
      'Total verified score divided by all ranked attempts. Unfinished runs contribute zero until verified. More attempts win a tie.',
    'Best chain':
      'Your highest chain in a verified flight. The board also shows attempts. Casual flights do not enter ranked standings.',
  });
  glossary('modes', {
    Endless: 'Survive up to ten minutes. Reaching the limit completes the run without an extra finish bonus.',
    Sprint: 'Three minutes at double ramp pace, no boss. Finish for 6,000 fixed points.',
    Depth:
      'Time pays at 3× or deeper, with a 60% boost. Shards and close calls still score outside this band.',
    'Boss Rush':
      'Sunday Daily. Darkn1de arrives at 0:20. Inversion lasts 20 field seconds. After each defeat the next round follows a 30-second gap.',
  });
  for (let k of S.ANOMALIES) link('modifiers', k, C.anomalyLine(k) + ' ↗');
  $('sectors').textContent =
    C.SECTOR_NAMES.join(' · ') + '. Colors change the view. Read the flight rules from the forecast.';
  $('radius').oninput = () => {
    const r = +$('radius').value / 1000,
      d = 1 + 4 * S.clamp((0.94 - r) / 0.45, 0, 1);
    $('value').textContent = r.toFixed(3) + '  /  ' + d.toFixed(2) + '×';
    $('rates').textContent =
      (32 * d * 0.55 * 0.85).toFixed(1) +
      ' points/s  ·  ' +
      (r < 0.66 ? '+' + ((0.66 - r) * 180 + 3).toFixed(1) + ' heat/s' : 'Cools by 25 heat/s') +
      (d >= 4 ? '  ·  Deep time' : '');
  };
  $('radius').oninput();

  const prices = $('shiptable').tBodies[0].insertRow(0);
  prices.insertCell().textContent = 'Bank price';
  for (const ship of ships) prices.insertCell();
  return (hangar) => {
    for (const ship of ships) {
      const price = priceOf(hangar, ship.id);
      prices.cells[ship.id + 1].textContent =
        ship.id === 0 ? 'Free' : price == null ? '—' : price.toLocaleString('en-US');
    }
  };
}
