import * as C from './course-copy.mjs';
import * as S from './sim.mjs';
export const ships = S.SHIPS.map((s, i) => ({ ...s, ...C.SHIP_COPY[i], facts: C.shipFacts(i) }));
export const items = [];
const add = (group, id, name, tag, tip, more = '') => items.push({ group, id, name, tag, tip, more });
const a = (...v) => add('Orbit', ...v);
a(
  'orbit',
  'Open orbit',
  'Flight controls',
  'Hold to climb away from the hole. Release to dive toward it.',
  'Use Space, W, ↑ or hold the play area. Tap Shift or the ability button at full charge. Short taps keep you in one lane.',
);
a(
  'horizon',
  'Event horizon',
  'Inner boundary',
  'Climb before the inner red line. Crossing it ends the flight.',
  'A shield, phase or Cloak cannot save you from the boundary. Start climbing while you still have room to slow your fall.',
);
a(
  'heat',
  'Overheat',
  'Heat limit',
  'Skim the inner lanes for points, then climb out to cool down.',
  'Heat rises faster the deeper you fly. Safe lanes cool at 25 units per second. Heat and the boundary can kill even during a phase.',
);
a(
  'whitehole',
  'White Hole',
  'Outer boundary',
  'The outer edge kills. Hold thrust to travel inward against the push.',
  'The scoring and heat bands flip with the course. Check the controls if Inverted Thrust is active too.',
);
a(
  'near',
  'Close call',
  '+1 chain',
  'Slip past the edge of a hazard without touching it.',
  'A close call adds a stack and refreshes the chain window. Crossing through an obstacle during a phase counts separately.',
);
a(
  'razor',
  'Razor pass',
  '+2 chain',
  'A tighter pass earns two stacks and 1.5× the usual instant bonus.',
  'Keep the hull clear. A close call still counts as one near miss even when it earns two stacks.',
);
const h = (...v) => add('Hazards', ...v);
h(
  'rock',
  'Orbital debris',
  'Solid rock',
  'Read the curved path of the rock. Move one lane clear before it reaches you.',
  'Rocks travel around the hole. A crossing asteroid takes a different path.',
);
h(
  'plasma',
  'Plasma',
  'Glowing hazard',
  'Dodge the glowing orb as you would a rock. It is dangerous on contact.',
  'A plasma orb moves with debris. A stellar flare sweeps a whole sector.',
);
h(
  'crystal',
  'Crystal rock',
  'Phase to collect',
  'Phase Shift or Cloak through the crystal for charge, points and two stacks.',
  'Unprotected contact is lethal. A phase break gives 25 energy and 220 base points times depth before scaling. Weapon breaks give no points.',
);
h(
  'asteroids',
  'Asteroid storm',
  'Crossing asteroid',
  'Watch the straight warning line and leave it before the asteroid crosses.',
  'The warning lasts 1.15 seconds of field time. Breaker Shot cannot stop a crossing asteroid.',
);
h(
  'convoy',
  'Debris field',
  'Staircase',
  'Follow the opening step by step as the debris changes lanes.',
  'Watch the next gap while passing through the current one.',
);
h(
  'tide',
  'Gravity tide',
  '+15% pull',
  'Thrust earlier during the surge and ease off when gravity settles.',
  'A full surge lasts four seconds in a seven-second cycle. Opening surges can be shorter.',
);
h(
  'pulsar',
  'Pulsar sweep',
  'Moving ring',
  'Stay ahead of the ring or phase through it as it reaches you.',
  'Climb outward on a normal course. Move inward on a White Hole course.',
);
h(
  'flares',
  'Stellar flares',
  'Sweeping cone',
  'Get beyond the marked reach before the bright arm crosses your ship.',
  'The highlighted arc marks the dangerous lanes. A single lane change may be too short.',
);
h(
  'jets',
  'Polar jets',
  'Alternating halves',
  'Move into the unmarked half before the dashed zone fills with light.',
  'Jets alternate halves. Wait until the first burst ends before returning.',
);
h(
  'wells',
  'Gravity well',
  'Local pull',
  'Leave the well’s lane early. Watch nearby rocks bend toward it.',
  'The ring around its center is lethal. The surrounding field also pulls your ship.',
);
h(
  'rift',
  'Rift portals',
  'Linked lanes',
  'Touch either portal to jump to the other lane. Check the exit first.',
  'The pair closes after use. The jump itself is safe, but the exit can leave you in heat or near debris.',
);
h(
  'comets',
  'Comet run',
  'Hot wake',
  'Leave the marked lane before the head arrives. Wait out the glowing trail.',
  'The head can kill on contact. Its lane stays hot for 3.5 field seconds and adds 70 base heat per second.',
);
h(
  'mines',
  'Homing mine',
  'Tracking hazard',
  'Wait for the mine to lock its lane, then make a late move.',
  'The halo shows tracking. The red marker shows the committed lane. Moving early lets it follow you.',
);
const p = (...v) => add('Pickups', ...v);
p(
  'shard',
  'Cyan shard',
  'Charge + score',
  'Fly through the bright diamond to recharge your ability and score.',
  'Each gives 65 base points times depth before scaling. Charge is 5 points, or 2.5 on Kestrel. Starved Core multiplies that by 2.4.',
);
for (const [i, k] of S.POWERUPS.entries())
  p(
    'pu-' + k,
    C.POWERUP_COPY[k].name,
    ['8 seconds', 'One hit', '5 seconds', '8 seconds'][i],
    [
      'Pull nearby cyan shards toward your lane.',
      'Absorb one contact, then get 0.6 seconds of guard.',
      'Slow the field to 60% speed while the flight clock keeps running.',
      'Double running points from survival, shards and close calls.',
    ][i],
    [
      'Adds 0.06 to pickup reach. A Magnet gate can extend it further.',
      'The shield lasts until hit. It cannot block heat or a boundary crossing. Picking up another does not stack a second hit.',
      'Use the extra time to change lanes. Your thrust and heat still run in real time.',
      'Fixed bonuses from bounties, Sprint finishes and boss defeats stay the same.',
    ][i],
  );
p(
  'resonance',
  'Resonance shard',
  'Breachstorm only',
  'Collect ten cyan hexagons to unlock Resonance Pulse.',
  'Look for the hexagonal frame around the gem. Missed shards come back. Using your normal ability before ten keeps your progress.',
);
ships.forEach((s, i) =>
  add(
    'Ships',
    'ship' + i,
    s.name,
    s.ability,
    [
      'Phase through hazards for 1.25 seconds and vent 35 heat.',
      'Charge for half a second, then fire three straight beams ahead.',
      'Raise Ice Shield for up to four seconds. A hit triggers an Ice burst.',
      'Cloak for three seconds to pass through danger and vent 35 heat.',
    ][i],
    [
      'Start just before contact. A phased graze adds one stack. A phased crystal gives two.',
      'The beams clear rocks, plasma, crystals, mines and active comets. They cut across the orbit and give no protection or points. Dodge crossing asteroids, rings, jets, wells, flares and boss attacks.',
      'The press vents 35 heat. The shield takes one hit before your passive armor. A break clears nearby breakable hazards without points. Armor re-arms after 22 seconds.',
      'Cloak lasts longer than Phase Shift. Heat still builds 25% faster than on Wayfarer. Use the extra time to climb clear.',
    ][i],
  ),
);
add(
  'Ships',
  'burst',
  'Ice burst',
  'Glacier passive trigger',
  'Break the raised Ice Shield on contact to shatter nearby hazards.',
  'The burst reaches 0.15 orbit units from the ship to a hazard’s edge. Simply letting the shield expire does not trigger it.',
);
add(
  'Ships',
  'armor',
  'Hull armor',
  'Glacier · 22 s',
  'Glacier launches with one hit of armor. It returns after 22 seconds.',
  'Armor shares the regular shield slot. It does not trigger Ice burst. The separate active Ice Shield breaks first.',
);
const b = (...v) => add('Boss', ...v);
b(
  'inversion',
  'Darkn1de',
  'Inversion',
  'Your hold and release controls swap. Follow the thrust prompt.',
  'On a normal course release to climb and hold to dive. Inverted Thrust cancels the reversal. Your ship ability still works.',
);
b(
  'breachstorm',
  'Breachstorm',
  'Collect 10',
  'Controls return to the course setting. Collect framed shards between attacks.',
  'Crossing asteroids pause. Watch for claws in the orbit and spears cutting across it.',
);
b(
  'claw',
  'Rift claw',
  'Curved attack',
  'Slip through the opening between the red claws as they sweep past.',
  'Phase or Cloak if the gap is out of reach. Breaker Shot cannot clear boss attacks.',
);
b(
  'spear',
  'Gravity spear',
  'Straight attack',
  'Move off the red line before the spear streaks across the screen.',
  'The warning marks the whole path. Stay clear until the spear has passed.',
);
b(
  'pulse',
  'Resonance Pulse',
  '10 / 10',
  'At ten shards press the ability button to seal the breach.',
  'Pulse overrides any ship ability, empties energy, vents 35 heat and grants 2.5 seconds of phase. The first defeat earns 2,500 points. Each later round adds another 2,500 to that reward.',
);
const gates = [...S.GATE_BOONS, ...S.GATE_CURSES];
gates.forEach((k, i) =>
  add(
    'Gates',
    'gate-' + k,
    C.GATE_COPY[k].name,
    i < 6 ? 'Boon · 2 levels' : 'Curse · ' + C.percent(C.curseBonus(k)) + ' score',
    [
      'Draw cyan shards toward you. Each level adds 0.03 pickup reach.',
      'Gain one shield. It recharges in 60 seconds, or 30 at level two.',
      'Add 25% of base passive recharge per level. Starved Core still blocks it.',
      'Reduce heat gain by 20% of base per level.',
      'Extend the six-second chain window to 7.5 or 9 seconds.',
      'Widen the close-call threshold by 0.015 orbit units per level.',
      'Trade a quarter of your heat capacity for a score bonus.',
      'Speed up the field by 10% for a higher running score.',
      'See waves later. They spawn at 1.9 radians instead of 2.5.',
      'Increase gravity by 10% and earn more running points.',
    ][i],
    'Fly through one of three gates to keep its effect for the flight. Missing all three skips the offer. Boons cap at level two and curses at one.',
  ),
);
S.FORMATIONS.forEach((k, i) =>
  add(
    'Waves',
    'wave-' + k,
    C.FORMATION_COPY[k].name,
    'Formation',
    [
      'Scan the spaced rocks for a clear lane and stay in it.',
      'Pick the opening in the wall before the whole column reaches you.',
      'Choose the clear opening or risk the extra gap for a shard.',
      'Follow the free side of the diagonal arm as it curls toward you.',
      'Hold the corridor between alternating high and low rocks.',
      'Center the ship between two arms as they narrow.',
      'Follow the cyan diamonds between the flanking rocks.',
      'Look past the first column to find space in the staggered second row.',
    ][i],
    'A course favors a subset of wave patterns. Exact gaps, object types and arrival speeds vary by seed.',
  ),
);
['halloween', 'thanksgiving', 'christmas'].forEach((k, i) =>
  add(
    'Seasons',
    k,
    ['Halloween', 'Thanksgiving', 'Christmas'][i],
    'Cosmetic theme',
    [
      'Dodge skulls, pumpkins and crossing candy. The Wayfarer rides a broom.',
      'Dodge turkeys, gravy and crossing pies. Cyan gems still recharge your ship.',
      'Dodge snowballs, coal, lights and crossing presents. Watch for cyan gems between them.',
    ][i],
    'When available, choose a theme in the Hangar. The artwork changes while collision and scoring rules stay the same.',
  ),
);
export { S, C };
for (let [i, k] of S.ANOMALIES.entries())
  if (k !== 'whitehole')
    add(
      'Anomalies',
      k,
      C.ANOMALY_COPY[k].name,
      C.anomalyBonus(k) ? C.percent(C.anomalyBonus(k)) + ' score' : 'Course modifier',
      [
        'Gravity pulls 18% harder. Start your climb sooner.',
        'Gravity drops by 18%. Release earlier to drift into the inner lanes.',
        'The orbit is mirrored. Watch for debris arriving from the left.',
        'The field moves 20% faster and wave spacing shrinks by 15%.',
        'Release to climb. Hold to dive until the inversion changes.',
        'Passive recharge stops. Cyan shards give 2.4× their usual energy.',
        'Heat begins at radius 0.74 instead of 0.66. Cool farther out.',
      ][i],
      'Course modifiers can combine. Check the forecast before launch. White Hole appears in the Orbit chapter.',
    );
add(
  'Scoring',
  'depth',
  'Depth multiplier',
  '1× to 5×',
  'Dive closer for a larger multiplier. Climb before you overheat.',
  'Time, shards and close calls benefit from depth. In Depth mode time only pays at 3× or deeper, at 1.6× the usual rate.',
);
add(
  'Scoring',
  'chain',
  'Chain bonus',
  '6 s window',
  'String together close calls or phased grazes to increase the running score.',
  'Each stack adds 8% through twelve. Later stacks add less. A shard alone does not refresh your chain.',
);
add(
  'Scoring',
  'bounty',
  'Bounties',
  '2 per flight',
  'Finish the displayed objective for a fixed points bonus.',
  'Targets vary. A flight can ask for chain, shards, close calls, survival, time at 4× or deeper, or phase-throughs on a phase ship. This example starts one shard short.',
);
