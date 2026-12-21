// Event Horizon engine v13: pure, seeded 60 Hz simulation. Kept byte-identical to the
// API verifier acosmibot-api/api/game_engines/event_horizon_v13.mjs, which strips every
// `export ` and evaluates this file. One self-contained file: no imports, no console,
// no Date, no Math.random, no top-level await.
//
// DETERMINISM. Only + - * /, comparisons, Math.sqrt/floor/abs/min/max/sign/imul and bit
// operations. Sine is the local polynomial fsin. No sort without a total order, no
// iteration over dynamic object keys. Same (seed, flags, inputs) => same state in V8 and
// JavaScriptCore.
//
// COORDINATES. A "lane" radius runs from LANE_MIN (.465, the deadly edge) to LANE_MAX
// (1.065, the safe wall). s.radius is the pilot's lane radius; physics, heat, multiplier,
// beams and path planning all work in lanes. Every drawable radius stored in state
// (objects, crossers, gates, flare/jet bands...) is geometric: distance from the hole's
// centre in the same units as v12. Lane and geometric radii are equal except under the
// `whitehole` anomaly, where geometric = 1.53 - lane. Draw the pilot at pilotRadius(s).
// The pilot sits at angle 0; orbiting things arrive by decreasing angle. Crossers and
// spears use x/y with the pilot at (0, -pilotRadius).
//
// CLOCKS. s.time and s.tick are real time (time score, power-up timers, sprint finish).
// s.clock is field time: it runs at 60% while the `slow` power-up is active, and every
// hazard schedule (waves, phases, Darkn1de, gates, power-up spawns) uses it.
//
// FAIRNESS. The planner commits a guaranteed corridor: knots (lane band [lo, hi] at a field
// time, linear in between) that always reach at least KEEP seconds past now and never sit
// below the heat edge. Consecutive knots are reachable at a radial speed the pilot can
// hold against gravity at the corridor floor, tides and well pull, with margin. Every
// hazard, phase beam, jet, flare, comet lane, claw and spear is placed or aimed clear of
// the committed corridor, or reserves lanes beyond it that the corridor provably can still
// avoid (corridorExists); a hazard that cannot be proven is not spawned, and a wave with
// no provable corridor spawns nothing. Mines alone home on the pilot; they commit 1.1 s
// out inside their corridor band, so a late move shakes them. Gates, power-ups and portal
// pairs sit inside the band. All hazards are telegraphed for at least 0.9 s. Checked by
// flying the corridor: sim-v13-proof.test.mjs (dev/eh13-probe.mjs).
//
// STATE KEYS. Every object listed in braces has exactly these keys, in this order, on
// every entity of its kind (sim-v13-bounds.test.mjs checks real flights against this
// block). Item form: `key type[lo,hi]`; types: int, num, bool, str, uint32, lane / geo
// radius (see COORDINATES), rad angle, s real seconds, fs field seconds (s.clock), a
// table name = one of that exported table's ids, id = a run id (stable while the entity
// lives; ids count up from 1). Lists never exceed the bound after `<=`. Orbiting things
// arrive by decreasing angle and are dropped below the lower angle bound.
//   run {version int[13,13], seed uint32, flags int[0,15], course obj, plan obj, mods obj, rules obj,
//     rng uint32, time s[0,600.1], tick int[0,36000], clock fs[0,600.1], fieldUnits int[0,1e9],
//     radius lane[.458,1.065], velocity num[-.46,.46], heat num[0,100], energy num[0,100],
//     phase s[0,3], ward s[0,4], charge s[0,.5], guard s[0,.6], shield int[0,1], shieldClock s[0,60],
//     score num[0,1e9],
//     multiplier num[1,5], combo int[0,1e5], comboClock s[0,9], maxCombo int[0,1e5],
//     shards int[0,1e6], nearMisses int[0,1e6], phaseThroughs int[0,1e6], crystals int[0,1e6],
//     shattered int[0,1e6], deepTime s[0,600.1], objects list, crossers list, attacks list, specials list,
//     pending list, gates list, powerups list, mines list, wells list, portals list, comets list, flare obj|null,
//     jets obj|null, timers obj, bounties list, knots list, reserve list, nextWave fs, waveDelay s[0,.6],
//     wave int[0,1e6], nextCrosser fs, stormStarted bool, nextGate fs, gateIndex int[0,16], nextPowerup fs,
//     nextWell fs, nextComet fs, slotAt fs, pairStep int[0,1e6], deckIndex int[0,1e6], phaseCount int[0,1e6],
//     darkStage int[0,3], bossRound int[0,1e6], resonance int[0,10], darkArrivedAt fs, darkDefeatedAt s,
//     nextBoss fs, breachAt fs, nextAttack fs, attackNumber int[0,1e6], nextId int[1,1e9],
//     planFaults int[0,1e6], alive bool, cause str, events list, dashHeld bool}
//     Every run ends by tick 36000 (the verifier cap; see finish). radius is below .465 only
//     in the final state of a run that fell in. "Never" times are 1e9. darkStage: 0 none,
//     1 inversion, 2 Breachstorm, 3 defeated.
//     darkDefeatedAt is real time (time score); the other Darkn1de times are field time.
//     planFaults counts the times the corridor could not be extended (0 in every test sweep).
//     combo: every stack comes from a distinct hazard (two at most: razor, crystal), and a
//     600 s flight spawns well under 5e4 of them.
//     phase: Phase Shift (or the Resonance Pulse) seconds left; ward: seconds left on a raised
//     ward (the `ward` ability's shield); charge: seconds before a pressed Breaker Shot fires
//     (0 when none is charging); shattered: hazards a Breaker Shot or an Ice burst has shattered.
//   course {version int[13,13], daily bool, weekday int[0,6]|null, sector int[0,7], mirror bool,
//     format FORMATS, ship int[0,3], anomalies ANOMALIES[], scoreBonus num[0,1], deck PHASE_KINDS[],
//     patterns FORMATIONS[], bounties list, bossAt fs|null}            (= describeCourse)
//   course.bounties 2 x {id BOUNTIES, target int[1,1000], reward int[0,1e5]}
//   plan {phaseLen int[18,24], firstPhase int[8,11], firstCrosser int[9,45], firstGate int[20,24],
//     bossPhases int[3,5], trios list, fieldSeed uint32}   trios: 16 x [3 gate effect ids]
//     firstPhase starts the light opening act (OPEN_LEN s of deck[0]); later phases run
//     phaseLen s with PHASE_GAP s between them. bossPhases only times course.bossAt.
//   mods {magnet int[0,2], shield int[0,2], overcharge int[0,2], coolant int[0,2], longchain int[0,2],
//     lens int[0,2], glass int[0,1], overdrive int[0,1], blinddive int[0,1], ballast int[0,1]}
//   rules {ability ABILITIES, thrust num[.95,1.07], dive num[0,.07], vmax num[.31,.46], drag num[1.1,1.55], dash s[0,3],
//     shot geo[0,1.2], ward s[0,4], burst geo[0,.2], vent num[0,35], recharge num[0,9.375],
//     shardEnergy num[2.5,12], heatGain num[.3,1.6], heatEdge lane[.66,.74], heatMax num[67.5,100],
//     jetSplit lane[.7,.85], gravity num[.7,1.5], field num[1,1.4], waveGap num[.8,1],
//     spawnAngle rad[1.8,2.6], inverted bool, whitehole bool, magnet num[0,.1], closeGap lane[.1,.14],
//     chain num[6,9], scoreScale num[1,2], armor s[0,22]}
//     (rebuilt on every gate pass; same key set always) ability, thrust, dive, vmax, drag, heatGain,
//     heatMax, dash, shot, ward, burst, vent, recharge, shardEnergy and armor come from the ship (SHIPS):
//     dash is the Phase Shift length (0 unless ability is 'phase'), shot the Breaker Shot's reach
//     (0 unless 'shot'), ward the raised ward's length and burst the reach of its Ice burst (0
//     unless 'ward'), vent the heat an
//     ability press removes; armor is the re-arm time of an armoured hull's built-in shield, 0 for
//     none (only the Glacier is armoured; its Ice Shield, when raised, takes a hit first).
//   objects <=128 {id id, type str, radius geo[.39,1.14], angle rad[-2.7,3.3], size num[.018,.05],
//     spin rad[0,1e6], shape int[0,9999], speed num[.4,1.6], checked bool, collected bool}
//     type 'rock'|'plasma'|'crystal'|'shard'|'resonance'; speed rad per field s; spin is a
//     render phase that only grows. Lanes run from .435 (put) to 1.133 (a convoy side
//     rock just within reach of the outer wall), so geometric .397 under the white hole.
//   crossers <=2 {id id, type str, x num[-1.8,1.8], y num[-2,2], vx num[-1.6,1.6], vy num[-.9,.9],
//     targetY num[-1.1,-.4], warning s[0,1.2], age s[0,9], size num[.03,.06], spin rad[0,1e6],
//     shape int[0,9999], checked bool, minDistance num[0,10], tideCaptured bool}   type 'crosser'
//   attacks <=11: claws and spears, by `type`. Speeds grow 10% per boss round; a boss rush
//     round takes at least 50 s, so a 600 s flight reaches round 11 at most (x2.1).
//   claw {id id, type str, radius geo[.4,1.15], angle rad[-.7,2], speed num[.9,2.1], size num[.036,.036],
//     age s[0,7], warning s[0,.9], checked bool}
//   spear {id id, type str, x num[-1.7,1.7], y num[-1.1,-.4], vx num[-2.5,2.5], vy num[0,0],
//     size num[.033,.033], age s[0,7], warning s[0,1.3], checked bool}
//   specials <=2 active phases, pending <=2 scheduled phases (start > clock), same shape:
//   phase {id id, kind PHASE_KINDS, start fs, end fs, rung int[0,1e6], direction int[-1,1],
//     beamChecked int[-1,1e6], side0 int[0,1], aligned bool, base lane[.6,.9], step lane[0,.04],
//     light bool}
//     direction is -1 or 1; rung/aligned/base/step drive the convoy staircase (base and step
//     are set when the staircase aligns), beamChecked is the last pulsar sweep already
//     checked against the pilot, side0 is the first jet side. light marks the opening act, a
//     gentler form: jets hold every other shot, flares arm every other pass with a lower reach,
//     the pulsar sweeps every other cycle, tides surge 2.5 s in 7, comets and wells come
//     sparser and at most one mine is out.
//   gates <=3 {id id, trio int[0,15], effect str, radius geo[.4,1.1], angle rad[-1.2,2.6],
//     speed num[.4,1.6], size num[.05,.05], done bool}   effect: a GATE_BOONS or GATE_CURSES id
//   powerups <=1 {id id, kind POWERUPS, radius geo[.4,1.1], angle rad[-1.2,2.6], speed num[.4,1.6],
//     size num[.035,.035]}
//   mines <=2 {id id, radius geo[.4,1.1], angle rad[-1,2.6], speed num[.4,1.6], size num[.035,.035],
//     commit rad[.59,1.41], checked bool, near bool}
//   wells <=1 {id id, radius geo[.4,1.1], angle rad[-.9,2.6], speed num[.4,1.6], size num[.05,.05],
//     checked bool}
//   portals <=4 {id id, pair id, radius geo[.4,1.1], angle rad[-1.2,2.6], speed num[.4,1.6],
//     size num[.04,.04], used bool, exit bool}   pair: a run id shared by the two portals of a pair;
//     exit marks the far end (either end transports; a used pair is closed)
//   comets <=2 {id id, radius geo[.4,1.1], angle rad[-12,3], size num[.04,.04], warning s[0,1.2],
//     hot s[0,3.5], checked bool}   kept while its lane is still hot behind it
//   flare {id id, angle rad[0,6.2832], reach lane[.26,.9], from geo[0,1.3], to geo[0,1.3], armed bool,
//     checked bool, pass int[0,1e6]}   null outside a flares phase
//   jets {id id, shot int[-1,1e6], side int[-1,1], mode str, from geo[0,1.3], to geo[0,1.3],
//     eta s[0,1.5], checked bool, gap s[0,9]}   null outside a jets phase; side -1 none,
//     0 inner, 1 outer; mode 'idle'|'warn'|'fire'
//   timers {magnet s[0,8], slow s[0,5], double s[0,8]}   real seconds left
//   bounties 2 x {id BOUNTIES, target int[1,1000], reward int[0,1e5], done bool}
//   knots <=16 {t fs, c lane[.465,1.065], lo lane[.465,1.065], hi lane[.465,1.065]}
//   reserve <=16 {t0 fs, t1 fs, lo num[-2,10], hi num[-2,10]}   lane units; may extend past the
//     field to block everything above or below. knots and reserve are the fairness planner.
//   events <=48 per tick, cleared at the start of each step (see EVENTS).
//
// EVENTS. s.events is a new array each step (<=48 events). Each event has exactly these keys:
//   course {type, format FORMATS, ship int[0,3], anomalies ANOMALIES[]}      (tick 1)
//   dash {type} | phase-through {type} | graze {type, combo int[0,1e5]} | storm-start {type}
//     dash: a Phase Shift or the Resonance Pulse starts (phase > 0 from this tick)
//   shot-charge {type, seconds s[0,.5]}   the Breaker Shot was pressed: it fires in `seconds`
//   shot {type, radius geo[.4,1.1], reach geo[0,1.2], hits int[0,132]}   the charged Breaker Shot
//     fires from the pilot's radius in a straight line ahead (the orbit's tangent), SHOT_LANES
//     beams wide and `reach` long; hits = hazards it shattered (one shatter event each while
//     the tick's event list has room)
//   shatter {type, kind str, id id, radius geo[.39,1.14], angle rad[-.45,1.5]}   kind 'rock'|'plasma'|
//     'crystal'|'mine'|'comet'; the hazard is gone and pays nothing (no close call, no graze)
//   ward {type, seconds s[0,4]} | ward-end {type}   a ward is raised | it ran out unused
//   ward-break {type, radius geo[.4,1.1]}   the ward absorbed a hit (then .6 s of guard)
//   burst {type, radius geo[.4,1.1], reach geo[0,.2], hits int[0,48]}   the broken ward's Ice
//     burst, later in the same tick; hits = hazards it shattered (one shatter event each)
//   near {type, combo int[0,1e5], grade str}   grade 'close'|'razor'
//   combo-lost {type, combo int[0,1e5]} | death {type, cause str} | shield-break {type, radius geo[.4,1.1]}
//   shard {type, radius geo[.4,1.25], angle rad[-2.7,3.3]} | resonance {type, radius geo[.4,1.25], angle rad[-2.7,3.3]}
//   crystal {type, id id, radius geo[.4,1.25], angle rad[-2.7,3.3], combo int[0,1e5]}
//   incoming {type, id id}   a crosser's telegraph starts
//   phase-start {type, kind PHASE_KINDS, id id, end fs}
//   flare-warn {type, id id, pass int[0,1e6], from geo[0,1.3], to geo[0,1.3], eta s[0,3]}
//   jet-warn {type, id id, shot int[0,1e6], side int[-1,1], from geo[0,1.3], to geo[0,1.3], eta s[0,3]}
//   comet {type, id id, radius geo[.4,1.1], eta s[0,3.5]}
//   mine-near {type, id id, radius geo[.4,1.1], angle rad[0,.6]}
//   gate-offer {type, trio int[0,15], effects list, radii list, angle rad[0,3]}   3 effect ids, 3 geo radii
//   gate-pass {type, id id, trio int[0,15], effect str, level int[0,2], radius geo[.4,1.1]}
//   gate-miss {type, trio int[0,15]}
//   powerup {type, kind POWERUPS, id id, radius geo[.4,1.1], angle rad[-1.2,2.6]}
//   powerup-end {type, kind POWERUPS}
//   portal {type, id id, to id, from geo[.4,1.1], radius geo[.4,1.1]}   id entered, to = exit portal id
//   bounty {type, id BOUNTIES, target int[1,1000], reward int[0,1e5]}
//   dark-arrival {type, round int[0,1e6]} | breach-start {type, round int[0,1e6]}   round counts from 0
//   resonance-pulse {type} | boss-defeated {type, round int[0,1e6], bonus num[0,1e7]}
//   finish {type, score num[0,1e9], bonus num[0,1e7]}   cause 'complete': a sprint at 10800 ticks
//     (bonus 6000), any other run still flying at tick 36000 (bonus 0)
// No value is ever NaN, Infinity or -0.

export const VERSION = 13;
export const DT = 1 / 60;
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ---------------------------------------------------------------- deterministic math
const PI = 3.141592653589793, TAU = 6.283185307179586, HALF_PI = 1.5707963267948966;
const S3 = -1 / 6, S5 = 1 / 120, S7 = -1 / 5040, S9 = 1 / 362880, S11 = -1 / 39916800, S13 = 1 / 6227020800;
// Range-reduced Taylor polynomial, |error| < 1e-9 on any input.
export function fsin(x) {
  x -= Math.floor(x / TAU + .5) * TAU;
  if (x > HALF_PI) x = PI - x; else if (x < -HALF_PI) x = -PI - x;
  const q = x * x;
  return x * (1 + q * (S3 + q * (S5 + q * (S7 + q * (S9 + q * (S11 + q * S13))))));
}
export const fcos = x => fsin(x + HALF_PI);
function mix32(x) {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}
function xorshift(x) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return x >>> 0; }
function rand(s) { s.rng = xorshift(s.rng); return s.rng / 4294967296; }
// Distance between a point at (r, angle) and the pilot at (R, 0).
function polarDist(r, R, angle) { const h = fsin(angle * .5), d = r - R; return Math.sqrt(d * d + 4 * r * R * h * h); }
// Closest approach over one tick so fast crossing hazards never tunnel.
function segmentDistance(ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, denom = dx * dx + dy * dy;
  const t = denom ? clamp(-(ax * dx + ay * dy) / denom, 0, 1) : 0;
  const x = ax + dx * t, y = ay + dy * t;
  return Math.sqrt(x * x + y * y);
}

// ---------------------------------------------------------------- ids (stable forever)
export const FORMATS = ['endless', 'sprint', 'depth', 'bossrush'];
export const ANOMALIES = ['heavy', 'light', 'retro', 'dense', 'inverted', 'starved', 'hotzone', 'whitehole'];
// Percent, by ANOMALIES index. Set from dev/eh13-balance.mjs (pickup-aware search pilot,
// 40 seeds, 180 s): the smallest bonus that keeps each anomaly within about 8% of the plain
// course for the pilot, leaving a little for what it costs a human (the pilot does not
// feel inverted controls). dense already pays about 5% more (faster field, more shards);
// hotzone costs the pilot about 22% (shallower deep band) and pays 20, not more, because
// a pilot who flies shallow anyway loses nothing to it.
const ANOMALY_BONUS = [3, 0, 0, 0, 6, 5, 20, 4];
export const PHASE_KINDS = ['convoy', 'tide', 'pulsar', 'flares', 'jets', 'wells', 'rift', 'comets', 'mines'];
export const FORMATIONS = ['classic', 'wallgap', 'doublegap', 'spiral', 'zigzag', 'pincer', 'shardarc', 'checker'];
export const GATE_BOONS = ['magnet', 'shield', 'overcharge', 'coolant', 'longchain', 'lens'];
export const GATE_CURSES = ['glass', 'overdrive', 'blinddive', 'ballast'];
const CURSE_BONUS = [.10, .12, .10, .08]; // score bonus per curse, by GATE_CURSES index
export const POWERUPS = ['magnet', 'shield', 'slow', 'double'];
const TIMED = ['magnet', 'slow', 'double'];
const POWERUP_SECONDS = [8, 0, 5, 8];
export const BOUNTIES = ['chain', 'shards', 'close', 'survive', 'deep', 'phase'];
// Targets and lump rewards per bounty, three tiers each (by BOUNTIES index).
const BOUNTY_TARGETS = [[15, 25, 40], [40, 60, 90], [30, 50, 80], [90, 150, 240], [8, 15, 25], [3, 5, 7]];
const BOUNTY_REWARDS = [[6000, 10000, 16000], [6000, 10000, 16000], [6000, 10000, 16000], [5000, 10000, 18000], [7000, 12000, 18000], [6000, 10000, 16000]];
// Abilities: what the ability button does once energy reaches 100 (the Resonance Pulse takes
// the button over on every ship while it is ready).
//   phase  Phase Shift: pass through every hazard for rules.dash s; each one grazed pays
//          points and a chain stack, a crystal pays more (see touchObject).
//   shot   Breaker Shot: the press starts a SHOT_CHARGE s charge (s.charge); when it runs out
//          the shot fires from wherever the pilot then is, so the charge is time to aim. It
//          shatters the debris (rocks, plasma, crystals), mines and comets (once their warning
//          is over) in a straight band ahead of the ship: SHOT_LANES beams side by side along
//          the orbit's tangent at the pilot, from SHOT_BACK behind the ship to rules.shot
//          ahead (geometric units), clearing every hazard whose edge is within SHOT_HALF *
//          SHOT_LANES of the centre line. The orbit curves away beneath a straight shot, so
//          it starts in the pilot's lane and crosses the lanes outside it. A shattered hazard
//          is gone and pays nothing. It cannot touch asteroids crossing the orbit, beams,
//          jets, flares, wells or Darkn1de's attacks, and gives no protection: a pilot who
//          dies while charging never fires.
//   ward   Ice Shield: raises a ward for rules.ward s that absorbs the first hit of any kind
//          (like a shield, then SHIELD_GUARD s of guard). The hit that breaks it sets off an
//          Ice burst at the end of that tick: with the Breaker Shot's rules, it shatters every
//          such hazard whose body comes within rules.burst of the pilot (centre to edge) and
//          lies within BURST_ARC rad ahead or behind. A ward that runs out does not burst.
//          It pays nothing.
// Every press also vents rules.vent heat. Only phase ships are offered the `phase` bounty.
export const ABILITIES = ['phase', 'shot', 'ward'];
// Ships: one clear strength and one clear cost each. Ship 0 (Wayfarer) is the baseline the
// others are measured against.
//   ability  what the ability button does (ABILITIES)
//   thrust   climb force while boosting          dive      inward force while not boosting
//   vmax     top radial speed, both ways
//   drag     velocity damping per s: less drag carries more speed (quicker both ways,
//            slower to stop)
//   heat     heat gain below the heat edge       heatCap   share of the heat the hull holds
//                                                          before it overheats
//   dash     Phase Shift seconds (phase)         shot      Breaker Shot length, geometric (shot)
//   ward     ward seconds (ward)                 burst     Ice burst reach (ward)
//   vent     heat removed by each press
//   recharge ability energy per s (fires at 100)
//   armor    s an armoured hull takes to re-arm its built-in shield after a hit (0 none;
//            an armoured hull launches with it up)
//   shards   ability energy per shard
export const SHIPS = [
  { id: 0, ability: 'phase', thrust: .99, dive: 0, vmax: .34, drag: 1.55, heat: 1, heatCap: 1, dash: 1.25, shot: 0, ward: 0, burst: 0, vent: 35, recharge: 5, armor: 0, shards: 5 },     // Wayfarer: balanced
  { id: 1, ability: 'shot', thrust: 1.07, dive: .07, vmax: .46, drag: 1.1, heat: 1.2, heatCap: .9, dash: 0, shot: 1.2, ward: 0, burst: 0, vent: 0, recharge: 2.5, armor: 0, shards: 2.5 }, // Kestrel: fast, hot, Breaker Shot
  { id: 2, ability: 'ward', thrust: .96, dive: 0, vmax: .31, drag: 1.55, heat: .9, heatCap: 1, dash: 0, shot: 0, ward: 4, burst: .15, vent: 35, recharge: 6.25, armor: 22, shards: 5 }, // Glacier: armoured, cool, slower, Ice Shield and Ice burst
  { id: 3, ability: 'phase', thrust: .95, dive: 0, vmax: .32, drag: 1.55, heat: 1.25, heatCap: 1, dash: 3, shot: 0, ward: 0, burst: 0, vent: 35, recharge: 5.5, armor: 0, shards: 5 }, // Wraith: long Shift (Cloak), hot
];

// ---------------------------------------------------------------- tuning constants
const LANE_MIN = .465, LANE_MAX = 1.065, LANE_SUM = LANE_MIN + LANE_MAX, LANE_MID = LANE_SUM / 2;
const HULL = .028;                 // pilot hull radius
export const RAZOR_GAP = .06, CLOSE_GAP = .105;
const TUBE = .045;                 // free half-width kept around the guaranteed corridor
const BAND_MIN = .525, BAND_MAX = 1.04, KNOT_HI = 1.02, LANE_STEP = .02;
const REACH_MARGIN = .75, REACT = .45; // corridor moves at 75% of top radial speed after a reaction delay
const HEAT_MARGIN = .02;          // corridor floor above the heat edge
const KEEP = REACT + .15, EXTEND_STEPS = [.5, .8, 1.2, 1.6, 2.1];
const MIN_KNOT_GAP = .5, MAX_WAVE_DELAY = .6, PLAN_LEAD = 7;
// Phase schedule (field s): the opening act's length, the breather between phases, the
// shortest phase worth starting before Darkn1de, and the first power-up.
const OPEN_LEN = 11, PHASE_GAP = 4, MIN_PHASE = 8, FIRST_POWERUP = 13, GUEST_WEIGHT = .3;
const OPENING = 8, OPEN_FILL = .6, DAILY_FILL = .7, OPEN_PAD = .06;
const MAX_OBJECTS = 128, MAX_EVENTS = 48, MAX_KNOTS = 16, MAX_RESERVE = 16, NEVER = 1e9, SCORE_CAP = 1e9;
const NO_INPUT = { boost: false, dash: false };
const MAX_TICKS = 36000, SPRINT_TICKS = 10800, SPRINT_BONUS = 6000, DEPTH_RATE = 1.6, BOSS_BONUS = 2500;
// v13 pays out more scoring events than v12 (earlier hazards, more shards and close calls,
// gates, power-ups, bounties). SCORE_SCALE and a ramp over flight time keep a natural
// standard v13 flight (anomalies, gates and all) within 0.80-1.15 of v12 for the same skill
// at every length from 60 to 300 s (pickup-aware search pilot, survivors at equal flight
// length; dev/eh13-balance-curve.mjs). Points are worth x.85 at launch, .1 more a minute,
// x1.1 from 150 s on: v13 opens richer than v12 (a phase, a power-up and a gate in the
// first 25 s), while v12's rate peaks between 120 and 180 s.
const SCORE_SCALE = .55, SCORE_EARLY = .85, SCORE_RAMP = 1 / 600, SCORE_LATE = 1.1;
const INVERSION = 45, RUSH_INVERSION = 20, RUSH_RETURN = 30;
const GATE_SPREAD = .17, GATE_SIZE = .05, GATE_LEAD = 1.8, GATE_TRAIL = 2;
const PU_SPREAD = .04, PU_SIZE = .035, MAGNET_POWERUP = .06;
const SHIELD_GUARD = .6, CRYSTAL_POINTS = 220, CRYSTAL_ENERGY = 25;
export const SHOT_HALF = .03; // Breaker Shot: one beam clears a hazard whose edge is within this of its centre line (geo)
export const SHOT_LANES = 3; // beams side by side, centred on the pilot: the band is SHOT_HALF * SHOT_LANES either side
export const SHOT_CHARGE = .5; // s between the press and the shot
const SHOT_BACK = .05; // and reaches this far behind the ship (geo)
const SHOT_ARC = 1.5; // only hazards on the pilot's side of the hole, ahead of it, are measured (rad)
const BURST_ARC = .45; // an Ice burst reaches no further ahead or behind than this (rad)
const PULSAR_BASE = .40, PULSAR_RATE = .07, PULSAR_SWEEP = 6.5, BEAM_HALF = .046;
const JET_LEAD = 3, JET_PERIOD = 2.6, JET_WARN = 1.4, JET_FIRE = .6, JET_GAP = .02;
const FLARE_SPEED = TAU / 4.4, FLARE_HALF = .14;
const WELL_SIZE = .05, WELL_PULL = .1, WELL_BEND = .1, WELL_CLEAR = .17;
const RIFT_SPREAD = .12, PORTAL_SIZE = .04;
const COMET_ANGLE = 2.9, COMET_SPEED = 1.6, COMET_WARN = 1.2, COMET_HOT = 3.5, COMET_HEAT = 70, HOT_HALF = .05;
const MINE_SPREAD = .1, MINE_SIZE = .035, MINE_HOME = .1, MINE_COMMIT = 1.1, MINE_LEAD = 1.4;
const CLAW_ANGLE = 1.8, CLAW_SPEED = .97, CLAW_WARN = .9, SPEAR_SPEED = 1.15, SPEAR_WARN = 1.3;
const TRIO_COUNT = 16;

const CAUSE = {
  horizon: 'Caught by the event horizon. Boost earlier to escape its pull.',
  horizonInverted: 'Your thrusters are inverted. Release boost to climb outward.',
  whitehole: 'Thrown out by the white hole. Boost inward to hold your orbit.',
  heat: 'Your rocket overheated. Climb to the outer orbit to cool down.',
  rock: 'Hit by orbital debris. Watch the incoming arc and change your altitude.',
  plasma: 'Hit by a plasma flare. Change orbit or Phase Shift through it.',
  crosser: 'Hit by an incoming asteroid. Watch the warning line, change altitude, or Phase Shift.',
  pulsar: 'Caught by the pulsar sweep. Climb ahead of the expanding ring or Phase Shift through it.',
  claw: 'Caught by a rift claw. Fly through the open orbit or Phase Shift.',
  spear: 'Hit by a gravity spear. Move away from its marked path.',
  flare: 'Burned by a stellar flare. Stay beyond its marked reach or Phase Shift.',
  jet: 'Hit by a polar jet. Switch to the other half of the orbit before it fires.',
  well: 'Swallowed by a gravity well. Keep clear of its lane.',
  comet: 'Hit by a comet. Leave its lane before it arrives.',
  mine: 'Caught by a homing mine. Shake it with a late move or Phase Shift.',
};

// ---------------------------------------------------------------- course derivation
function shuffle(list, r) {
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)), t = list[i]; list[i] = list[j]; list[j] = t; }
  return list;
}
const byTable = table => (a, b) => table.indexOf(a) - table.indexOf(b);
// heavy excludes light; inverted excludes whitehole; whitehole allows at most one other.
function anomalyFits(chosen, id) {
  if (chosen.indexOf(id) >= 0) return false;
  if ((id === 'heavy' && chosen.indexOf('light') >= 0) || (id === 'light' && chosen.indexOf('heavy') >= 0)) return false;
  if ((id === 'inverted' && chosen.indexOf('whitehole') >= 0) || (id === 'whitehole' && chosen.indexOf('inverted') >= 0)) return false;
  if ((id === 'whitehole' || chosen.indexOf('whitehole') >= 0) && chosen.length >= 2) return false;
  return true;
}
// Everything below mixes the whole seed; only `ship` reads the two low bits directly.
// Only bit0 (Daily) and, on a Daily, bits1-3 (weekday) exist; anything else is dropped so
// a stray bit can never select a course the server would not.
function canonicalFlags(flags) { flags = flags >>> 0; return flags & 1 ? flags & 15 : 0; }
function deriveCourse(seed, flags, override) {
  seed = seed >>> 0 || 1; flags = canonicalFlags(flags);
  const daily = (flags & 1) === 1, wd = (flags >>> 1) & 7, weekday = daily && wd <= 6 ? wd : null;
  let st = mix32(seed ^ Math.imul(flags, 0x9e3779b1) ^ 0x2545f491) || 1;
  const r = () => (st = xorshift(st)) / 4294967296, pick = n => Math.floor(r() * n);
  const sector = pick(8), formatRoll = r();
  let format = !daily ? 'endless' : weekday === 6 ? 'bossrush' : formatRoll < .5 ? 'endless' : formatRoll < .75 ? 'sprint' : 'depth';
  const want = daily ? 1 + pick(3) : 1 + (r() < .4 ? 1 : 0);
  let anomalies = [];
  for (const id of shuffle(ANOMALIES.slice(), r)) if (anomalies.length < want && anomalyFits(anomalies, id)) anomalies.push(id);
  const deck = shuffle(PHASE_KINDS.slice(), r);
  const patterns = shuffle(FORMATIONS.slice(), r).slice(0, 3 + pick(2)).sort(byTable(FORMATIONS));
  const bountyOrder = shuffle(BOUNTIES.slice(), r), tiers = [pick(3), pick(3)];
  // Darkn1de's arrival keeps the window of the first v13 schedule (three to five 35-45 s
  // phases after a 30-50 s opening; Daily 19-21 s): these draws only time him.
  const bossLen = 35 + pick(11), bossFrom = daily ? 19 + pick(3) : 30 + pick(21);
  const firstCrosser = daily ? 9 + pick(3) : 20 + pick(26), bossPhases = 3 + pick(3);
  pick(daily ? 6 : 11); // the former first-gate draw, kept so later draws stay put
  const trios = [];
  for (let k = 0; k < TRIO_COUNT; k++) {
    const curses = r() < .7 ? 1 : 2;
    const mix = shuffle(GATE_BOONS.slice(), r).slice(0, 3 - curses).concat(shuffle(GATE_CURSES.slice(), r).slice(0, curses));
    trios.push(shuffle(mix, r));
  }
  const fieldSeed = mix32(st ^ 0x68e31da4) || 1;
  // The course's own schedule: its signature phase (deck[0]) opens as a lighter act at
  // 8-11 s, then shorter phases follow with a breather between them. The first gate is
  // offered in the breather after the act (20-24 s), before the next phase can crowd it.
  const firstPhase = 8 + pick(4), phaseLen = 18 + pick(7), firstGate = firstPhase + OPEN_LEN + 1 + pick(2);
  let ship = seed & 3;
  // Lab/test overrides only; the verifier never passes them.
  if (override) {
    if (Array.isArray(override.anomalies)) anomalies = override.anomalies.filter(id => ANOMALIES.indexOf(id) >= 0);
    if (FORMATS.indexOf(override.format) >= 0) format = override.format;
    if (override.ship >= 0 && override.ship <= 3) ship = override.ship | 0;
  }
  anomalies.sort(byTable(ANOMALIES));
  let bonus = 0;
  for (const id of anomalies) bonus += ANOMALY_BONUS[ANOMALIES.indexOf(id)];
  const bounties = [];
  for (const id of bountyOrder) {
    if (bounties.length === 2 || (format === 'sprint' && id === 'survive') || (id === 'phase' && SHIPS[ship].ability !== 'phase')) continue;
    const i = BOUNTIES.indexOf(id), tier = tiers[bounties.length];
    bounties.push({ id, target: BOUNTY_TARGETS[i][tier], reward: BOUNTY_REWARDS[i][tier] });
  }
  const bossAt = format === 'bossrush' ? 20 : format === 'sprint' ? null : bossFrom + bossPhases * bossLen;
  return {
    course: { version: VERSION, daily, weekday, sector, mirror: anomalies.indexOf('retro') >= 0, format, ship,
      anomalies, scoreBonus: bonus / 100, deck, patterns, bounties, bossAt },
    plan: { phaseLen, firstPhase, firstCrosser, firstGate, bossPhases, trios, fieldSeed },
  };
}
export function describeCourse(seed = 1, flags = 0) { return deriveCourse(seed, flags, null).course; }

// SHAPES. V8 tracks a hidden class per object and a representation per field. A field
// created as an integer that later holds a fraction, an array that starts empty and later
// holds objects, or a key added after creation each force a class change that throws
// away optimized code; the verifier's V8 runs single-threaded, so each costs a
// recompile on the clock. Entities are therefore created with every key present, fields
// that can hold fractions are created as doubles (values unchanged), and lists start out
// able to hold objects.
function asDoubles(o, keys) { for (let i = 0; i < keys.length; i++) { const k = keys[i], v = o[k]; o[k] = .5; o[k] = v; } return o; }
function list() { const a = [null]; a.pop(); return a; }
const RUN_DOUBLES = ['time', 'clock', 'radius', 'velocity', 'heat', 'energy', 'phase', 'ward', 'charge', 'guard', 'shieldClock', 'score', 'multiplier',
  'comboClock', 'deepTime', 'nextWave', 'waveDelay', 'nextCrosser', 'nextGate', 'nextPowerup', 'nextWell', 'nextComet', 'slotAt',
  'darkArrivedAt', 'darkDefeatedAt', 'nextBoss', 'breachAt', 'nextAttack', 'rng'];
const RULE_DOUBLES = ['thrust', 'dive', 'vmax', 'drag', 'dash', 'shot', 'ward', 'burst', 'vent', 'recharge', 'shardEnergy', 'heatGain', 'heatEdge', 'heatMax', 'jetSplit', 'gravity',
  'field', 'waveGap', 'spawnAngle', 'magnet', 'closeGap', 'chain', 'scoreScale', 'armor'];
const KNOT_DOUBLES = ['t', 'c', 'lo', 'hi'], RESERVE_DOUBLES = ['t0', 't1', 'lo', 'hi'];

function newMods() {
  return { magnet: 0, shield: 0, overcharge: 0, coolant: 0, longchain: 0, lens: 0, glass: 0, overdrive: 0, blinddive: 0, ballast: 0 };
}
// All derived rule numbers in one place: ship, anomalies, and gate effects.
function deriveRules(s) {
  const c = s.course, m = s.mods, ship = SHIPS[c.ship], has = id => c.anomalies.indexOf(id) >= 0;
  let curse = 0;
  for (let i = 0; i < GATE_CURSES.length; i++) curse += m[GATE_CURSES[i]] * CURSE_BONUS[i];
  const heatEdge = has('hotzone') ? .74 : .66;
  return asDoubles({
    ability: ship.ability, thrust: ship.thrust, dive: ship.dive, vmax: ship.vmax, drag: ship.drag, dash: ship.dash, shot: ship.shot, ward: ship.ward,
    burst: ship.burst, vent: ship.vent,
    recharge: has('starved') ? 0 : ship.recharge * (1 + .25 * m.overcharge),
    shardEnergy: has('starved') ? 2.4 * ship.shards : ship.shards,
    heatGain: ship.heat * (1 - .2 * m.coolant), heatEdge, heatMax: (m.glass ? 75 : 100) * ship.heatCap,
    jetSplit: Math.max(LANE_MID, heatEdge + .06),
    gravity: (has('heavy') ? 1.18 : has('light') ? .82 : 1) * (m.ballast ? 1.1 : 1),
    field: (has('dense') ? 1.2 : 1) * (m.overdrive ? 1.1 : 1), waveGap: has('dense') ? .85 : 1,
    spawnAngle: m.blinddive ? 1.9 : 2.5,
    inverted: has('inverted'), whitehole: has('whitehole'),
    magnet: .03 * m.magnet, closeGap: CLOSE_GAP + .015 * m.lens, chain: 6 + 1.5 * m.longchain,
    scoreScale: 1 + c.scoreBonus + curse, armor: ship.armor,
  }, RULE_DOUBLES);
}

// createRun(seed, flags): flags bit0 = Daily, bits1-3 = UTC weekday (0=Mon..6=Sun), read on
// a Daily only; other bits are ignored and s.flags keeps the canonical value. Seed 0 flies as 1.
// `override` is for labs and tests ({anomalies, format, ship}); the verifier never passes it.
export function createRun(seed = 1, flags = 0, override = null) {
  const { course, plan } = deriveCourse(seed, flags, override);
  const s = {
    version: VERSION, seed: seed >>> 0 || 1, flags: canonicalFlags(flags), course, plan, mods: newMods(), rules: null,
    rng: plan.fieldSeed, time: 0, tick: 0, clock: 0, fieldUnits: 0,
    radius: .8, velocity: 0, heat: 0, energy: 100, phase: 0, ward: 0, charge: 0, guard: 0, shield: 0, shieldClock: 0,
    score: 0, multiplier: 1, combo: 0, comboClock: 0, maxCombo: 0, shards: 0, nearMisses: 0,
    phaseThroughs: 0, crystals: 0, shattered: 0, deepTime: 0,
    objects: list(), crossers: list(), attacks: list(), specials: list(), pending: list(),
    gates: list(), powerups: list(), mines: list(), wells: list(), portals: list(), comets: list(), flare: null, jets: null,
    timers: asDoubles({ magnet: 0, slow: 0, double: 0 }, TIMED),
    bounties: course.bounties.map(b => ({ id: b.id, target: b.target, reward: b.reward, done: false })),
    knots: list(), reserve: list(),
    nextWave: 1.1, waveDelay: 0, wave: 0, nextCrosser: plan.firstCrosser, stormStarted: false,
    nextGate: plan.firstGate, gateIndex: 0, nextPowerup: FIRST_POWERUP, nextWell: 0, nextComet: 0,
    slotAt: plan.firstPhase, pairStep: 0, deckIndex: 0, phaseCount: 0,
    darkStage: 0, bossRound: 0, resonance: 0, darkArrivedAt: 0, darkDefeatedAt: 0,
    nextBoss: course.bossAt === null ? NEVER : course.bossAt, breachAt: NEVER, nextAttack: NEVER, attackNumber: 0,
    nextId: 1, planFaults: 0, alive: true, cause: '', events: [], dashHeld: false,
  };
  s.knots.push(asDoubles({ t: 0, c: .8, lo: .8, hi: .8 }, KNOT_DOUBLES));
  asDoubles(s, RUN_DOUBLES);
  s.rules = deriveRules(s);
  if (s.rules.armor > 0) s.shield = 1; // an armoured hull launches with its shield up
  return s;
}

// ---------------------------------------------------------------- small shared rules
const toGeo = (s, lane) => s.rules.whitehole ? LANE_SUM - lane : lane; // its own inverse
export const pilotRadius = s => s.rules && s.rules.whitehole ? LANE_SUM - s.radius : s.radius;
export const isInverted = s => (s.rules ? s.rules.inverted : false) !== (s.darkStage === 1);
export const thrustActive = (s, held) => isInverted(s) ? !held : !!held;
export const resonanceReady = s => s.darkStage === 2 && s.resonance >= 10;
// Combos have no cap. The first 12 stacks keep +8% each; later stacks add less and less.
export const comboBonus = combo => combo <= 12 ? combo * .08 : .96 + .3 * (Math.sqrt(combo) - Math.sqrt(12));
// Every close call refreshes the same window (6 s, longer with the longchain gate).
export const comboWindow = (combo, s) => s && s.rules ? s.rules.chain : 6;
function emit(s, e) { if (s.events.length < MAX_EVENTS) s.events.push(e); }
function nextId(s) { return s.nextId++; }
function addScore(s, points) {
  const late = Math.min(SCORE_LATE, SCORE_EARLY + s.time * SCORE_RAMP);
  s.score = Math.min(SCORE_CAP, s.score + points * SCORE_SCALE * late * s.rules.scoreScale * (s.timers.double > 0 ? 2 : 1));
}
function addLump(s, points) { s.score = Math.min(SCORE_CAP, s.score + points); }
function addCombo(s, stacks) {
  s.combo = Math.min(9999, s.combo + stacks); s.comboClock = s.rules.chain;
  if (s.combo > s.maxCombo) s.maxCombo = s.combo;
}
function nearMiss(s, gap, base) {
  const razor = gap < RAZOR_GAP;
  s.nearMisses++; addCombo(s, razor ? 2 : 1);
  // The instant bonus grows with the chain it extends.
  addScore(s, base * (razor ? 1.5 : 1) * s.multiplier * (1 + comboBonus(s.combo)));
  emit(s, { type: 'near', combo: s.combo, grade: razor ? 'razor' : 'close' });
}
// Passing through a hazard with Phase Shift extends the chain by one stack.
function graze(s, points) {
  addCombo(s, 1); addScore(s, points); s.phaseThroughs++;
  emit(s, { type: 'phase-through' }); emit(s, { type: 'graze', combo: s.combo });
}
// Returns true when the pilot dies. Tests build an immortal copy by making this return false.
function die(s, cause) { s.alive = false; s.cause = cause; emit(s, { type: 'death', cause }); return true; }
// Contact with a lethal hazard: Phase Shift grazes, a ward or else a shield breaks,
// otherwise death. Returns true when the pilot survives the contact.
function contact(s, cause, grazePoints) {
  if (s.phase > 0) { graze(s, grazePoints); return true; }
  if (s.guard > 0) return true;
  if (s.ward > 0) {
    s.ward = 0; s.guard = SHIELD_GUARD;
    emit(s, { type: 'ward-break', radius: pilotRadius(s) });
    return true;
  }
  if (s.shield > 0) {
    s.shield = 0; s.shieldClock = 0; s.guard = SHIELD_GUARD;
    emit(s, { type: 'shield-break', radius: pilotRadius(s) });
    return true;
  }
  return !die(s, cause);
}
function activePhase(s, kind) { const a = s.specials; for (let i = 0; i < a.length; i++) if (a[i].kind === kind) return a[i]; return null; }
// A tide surges 4 s in every 7 (2.5 s in the light opening act).
function tideOn(p, t) { const age = t - p.start; return t >= p.start && t < p.end && age - Math.floor(age / 7) * 7 < (p.light ? 2.5 : 4); }
// Seconds into the pulsar sweep at field time t (one sweep per 8 s cycle; the light act
// sweeps every other cycle), or -1 between sweeps.
function pulsarSweep(p, t) {
  const age = t - p.start, cycle = Math.floor(age / 8), sweep = age - cycle * 8;
  return p.light && (cycle & 1) === 1 ? -1 : sweep;
}
function tideFactor(s, t) { const a = s.specials; for (let i = 0; i < a.length; i++) if (a[i].kind === 'tide' && tideOn(a[i], t)) return 1.15; return 1; }
function tideAt(s, t) {
  return tideFactor(s, t) > 1 || tideIn(s.pending, t);
}
function tideIn(a, t) {
  for (let i = 0; i < a.length; i++) if (a[i].kind === 'tide' && tideOn(a[i], t)) return true;
  return false;
}
// Ramp time: Daily skips the quiet opening, sprint ramps twice as fast.
function rampTime(s) { return (s.clock + (s.course.daily ? 20 : 0)) * (s.course.format === 'sprint' ? 2 : 1); }
function fieldSpeed(s) { return (.54 + Math.min(.43, rampTime(s) * .0037)) * s.rules.field; }
// Waves come every 2.1 s at launch, tightening to 1.45 s; a Daily starts 20 s up the ramp, so
// it keeps the first v13 spacing (2.3 s less .85 over the ramp).
function waveInterval(s) {
  const daily = s.course.daily;
  return Math.max(1.25, (daily ? 2.3 : 2.1) - Math.min(1, rampTime(s) / 110) * (daily ? .85 : .65)) * s.rules.waveGap;
}

export function specialState(s) {
  const kinds = s.specials.map(p => p.kind), pulsar = activePhase(s, 'pulsar');
  const age = pulsar ? s.clock - pulsar.start : 0, cycle = Math.floor(age / 8), sweep = pulsar ? pulsarSweep(pulsar, s.clock) : 0;
  if (s.darkStage === 1) kinds.push('inversion');
  if (s.darkStage === 2) kinds.push('breachstorm');
  const beam = pulsar && sweep >= 0 && sweep < PULSAR_SWEEP ? PULSAR_BASE + sweep * PULSAR_RATE : null;
  return { kind: kinds.length ? kinds[kinds.length - 1] : s.stormStarted ? 'asteroids' : 'orbit', kinds,
    gravity: tideFactor(s, s.clock), beam: beam === null ? null : toGeo(s, beam), beamLane: beam, cycle, pulsar,
    flare: s.flare, jets: s.jets };
}

// ---------------------------------------------------------------- fairness planner
// Knots are the guaranteed corridor: lane band [lo, hi] at field time t. Between knots
// the band is interpolated. BAND is scratch output, overwritten by every bandAt call.
const BAND = { lo: 0, hi: 0 };
function lastKnot(s) { return s.knots[s.knots.length - 1]; }
// Returns false when t lies beyond the last knot (the band then holds the last knot's).
function bandAt(s, t) {
  const k = s.knots, n = k.length, last = k[n - 1];
  if (t >= last.t) { BAND.lo = last.lo; BAND.hi = last.hi; return t <= last.t + 1e-9; }
  if (t <= k[0].t) { BAND.lo = k[0].lo; BAND.hi = k[0].hi; return true; }
  let i = n - 2;
  while (i > 0 && k[i].t > t) i--;
  const a = k[i], b = k[i + 1], f = (t - a.t) / (b.t - a.t);
  BAND.lo = a.lo + (b.lo - a.lo) * f; BAND.hi = a.hi + (b.hi - a.hi) * f;
  return true;
}
// The corridor never asks the pilot to sit in the heat zone: a corridor parked below the
// heat edge behind a full wall of rocks would cook a pilot who followed it.
function knotLo(s) { return Math.max(LANE_MIN + .135, s.rules.heatEdge + HEAT_MARGIN); }
// Radial distance the corridor may move in dt field seconds (conservative, from rest).
function hasKind(a, kind) { for (let i = 0; i < a.length; i++) if (a[i].kind === kind) return true; return false; }
// Corridor speed over field times [t0, t1], worst case over the corridor's lanes: gravity
// is strongest at the corridor floor, a tide phase overlapping the window adds 15%, and
// a gravity well (or a wells phase overlapping the window) pulls the pilot up to
// WELL_PULL toward its lane. Phases are queued PLAN_LEAD ahead, beyond any window a
// committed knot depends on, so the speed for a window never drops after it was used.
// REACH_MARGIN leaves room for a ballast gate taken mid-plan (+10% gravity).
function overlaps(a, kind, t0, t1) {
  for (let i = 0; i < a.length; i++) if (a[i].kind === kind && a[i].start < t1 && a[i].end > t0) return true;
  return false;
}
function corridorSpeed(s, t0, t1) {
  const tide = overlaps(s.specials, 'tide', t0, t1) || overlaps(s.pending, 'tide', t0, t1);
  const wells = s.wells.length > 0 || overlaps(s.specials, 'wells', t0, t1) || overlaps(s.pending, 'wells', t0, t1);
  const r = s.rules, pull = wells ? WELL_PULL : 0, g = .46 * r.gravity * (tide ? 1.15 : 1);
  const floorGravity = (.46 + Math.max(0, .72 - knotLo(s)) * .32) * r.gravity * (tide ? 1.15 : 1);
  // Terminal speeds use the stock damping: from the same force, a ship with less drag is
  // never slower at any moment, so the bound stays conservative.
  const drag = Math.max(1.55, r.drag);
  return Math.max(.05, Math.min(r.vmax, (r.thrust - floorGravity - pull) / drag, (g * .9 - pull) / drag)) * REACH_MARGIN;
}
// Radial distance the corridor may cover between field times t0 and t0 + dt.
function reachIn(s, t0, dt) { return Math.max(0, corridorSpeed(s, t0, t0 + dt) * (dt - REACT)); }
// Lowest corridor lane allowed at time t by a scheduled pulsar beam (0 when none).
function beamFloor(s, t) {
  let floor = 0;
  for (let pass = 0; pass < 2; pass++) for (let i = 0, a = pass ? s.pending : s.specials; i < a.length; i++) {
    const p = a[i];
    if (p.kind !== 'pulsar' || t < p.start || t >= p.end) continue;
    const sweep = pulsarSweep(p, t);
    if (sweep >= 0 && sweep < PULSAR_SWEEP + .15) floor = Math.max(floor, PULSAR_BASE + Math.min(sweep, PULSAR_SWEEP) * PULSAR_RATE + BEAM_HALF + HULL + TUBE * .6);
  }
  return floor;
}
// Would a corridor band [lo, hi] at time t violate a reservation or a pulsar beam?
function blocked(s, t, lo, hi) { return reserved(s, t, lo, hi) || lo < beamFloor(s, t); }
function reserved(s, t, lo, hi) {
  for (let i = 0, a = s.reserve; i < a.length; i++) { const r = a[i]; if (t >= r.t0 && t <= r.t1 && hi > r.lo && lo < r.hi) return true; }
  return false;
}
function knotOk(s, prev, T, lo, hi) { return segmentOk(s, prev, T, lo, hi) && escapeOk(s, T, lo, hi); }
function segmentOk(s, prev, T, lo, hi) {
  const dt = T - prev.t, steps = Math.max(2, Math.ceil(dt / .08));
  for (let j = 1; j <= steps; j++) {
    const f = j / steps;
    if (blocked(s, prev.t + dt * f, prev.lo + (lo - prev.lo) * f, prev.hi + (hi - prev.hi) * f)) return false;
  }
  return true;
}
// A knot must not be trapped: every reservation that will cover its band shortly after
// T, and a pulsar beam still rising beneath it, must leave time to move out of the way.
// The corridor is linear between knots, so only the share of the next segment that
// elapses before the window counts.
function linearReach(s, T, wait) { const span = Math.max(wait, waveInterval(s)); return reachIn(s, T, span) * wait / span; }
function escapeNeed(s, T, wait, lo, hi, flo, fhi) {
  if (hi <= flo || lo >= fhi) return true;
  if (wait <= 0) return false;
  // The next segment is linear and ends inside [knotLo, KNOT_HI], which caps how far it
  // has moved after `wait`.
  const reach = linearReach(s, T, wait), span = Math.max(wait, waveInterval(s));
  const down = Math.min(reach, Math.max(0, lo - knotLo(s)) * wait / span), up = Math.min(reach, Math.max(0, KNOT_HI - hi) * wait / span);
  return down >= hi - flo + .01 || up >= fhi - lo + .01;
}
function escapeOk(s, T, lo, hi) {
  for (let i = 0, a = s.reserve; i < a.length; i++) { const r = a[i]; if (r.t1 >= T && !escapeNeed(s, T, r.t0 - T, lo, hi, r.lo, r.hi)) return false; }
  for (let wait = .1; wait <= 2.05; wait += .1) {
    const span = Math.max(wait, waveInterval(s)), rise = Math.min(linearReach(s, T, wait), Math.max(0, KNOT_HI - hi) * wait / span);
    if (lo + rise < beamFloor(s, T + wait)) return false;
  }
  return true;
}
// Is there still a corridor the pilot can fly from the last knot through every
// reservation? Lanes are bits of a mask, swept forward in 0.2 s steps at half the
// corridor speed. This sweep is the proof every reservation must pass; with `record`
// it also keeps each step's mask in SWEEP so corridorPath can trace one such route.
const SWEEP = new Int32Array(80);
let sweepSteps = 0, sweepShift = 1;
function corridorExists(s, record) {
  const last = lastKnot(s), base = knotLo(s), n = Math.min(31, Math.floor((KNOT_HI - base) / LANE_STEP + 1e-9) + 1);
  let end = last.t;
  for (let i = 0; i < s.reserve.length; i++) end = Math.max(end, s.reserve[i].t1);
  let cur = 0, nearest = 0, best = 9;
  for (let i = 0; i < n; i++) {
    const lane = base + i * LANE_STEP;
    if (lane >= last.lo - .011 && lane <= last.hi + .011) cur |= 1 << i;
    if (Math.abs(lane - last.c) < best) { best = Math.abs(lane - last.c); nearest = i; }
  }
  if (cur === 0) cur = 1 << nearest;
  // Half the corridor speed, so straight segments between knots can follow the result.
  const full = (1 << n) - 1, shift = Math.max(1, Math.floor(corridorSpeed(s, last.t, end + .2) * .2 * .5 / LANE_STEP + 1e-9));
  if (record) { SWEEP[0] = cur; sweepSteps = 0; sweepShift = shift; }
  for (let t = last.t + .2; t <= end + .2 + 1e-9; t += .2) {
    let spread = cur;
    for (let k = 1; k <= shift; k++) spread |= (cur << k) | (cur >>> k);
    let free = 0;
    // A lane counts as free only if it is clear at this step and the half-step before it.
    const floor = beamFloor(s, t), before = beamFloor(s, t - .1);
    for (let i = 0; i < n; i++) {
      const lane = base + i * LANE_STEP;
      if (!(reserved(s, t, lane, lane) || lane < floor) && !(reserved(s, t - .1, lane, lane) || lane < before)) free |= 1 << i;
    }
    // Demand two adjacent free lanes so no hazard squeezes the corridor to a sliver.
    cur = spread & full & free & ((free >>> 1) | (free << 1));
    if (cur === 0) return false;
    if (record && sweepSteps < SWEEP.length - 1) SWEEP[++sweepSteps] = cur;
  }
  return true;
}
// Extends the corridor along a route the existence sweep proves, one knot per 0.2 s step,
// when no straight segment fits (a reservation squeeze the sweep admitted). Traced
// backwards from the free lane nearest the last knot.
function corridorPath(s) {
  const last = lastKnot(s), base = knotLo(s);
  if (!corridorExists(s, true) || sweepSteps === 0) return false;
  const lanes = [];
  let pick = -1, best = 99;
  for (let i = 0; i < 31; i++) if (SWEEP[sweepSteps] & (1 << i)) { const d = Math.abs(base + i * LANE_STEP - last.c); if (d < best) { best = d; pick = i; } }
  for (let k = sweepSteps; k >= 1; k--) {
    lanes[k] = pick;
    let next = -1, gap = 99;
    for (let i = Math.max(0, pick - sweepShift); i <= Math.min(30, pick + sweepShift); i++) if (SWEEP[k - 1] & (1 << i) && Math.abs(i - pick) < gap) { gap = Math.abs(i - pick); next = i; }
    if (next < 0) return false;
    pick = next;
  }
  let t = last.t;
  for (let k = 1; k <= sweepSteps && s.knots.length < MAX_KNOTS - 2; k++) {
    t += .2;
    const lane = base + lanes[k] * LANE_STEP;
    pushKnot(s, t, lane, lane);
    if (t >= s.clock + KEEP + .4) break;
  }
  return true;
}
// Picks the knot centre nearest `want` whose band [c-spread, c+spread] is reachable from
// every lane of the previous knot and clear of every constraint on the way. NaN if none.
// Reach is measured from the later of the previous knot and now: a corridor never asks
// the pilot to have started moving before the knot existed.
function since(s, prev) { return Math.max(prev.t, s.clock); }
function chooseLane(s, T, want, spread) {
  const prev = lastKnot(s), from = since(s, prev), reach = reachIn(s, from, T - from);
  const lo = Math.max(knotLo(s), BAND_MIN + spread, prev.hi - reach + spread);
  const hi = Math.min(KNOT_HI, BAND_MAX - spread, prev.lo + reach - spread);
  if (lo > hi + 1e-9) return NaN;
  const target = clamp(want, lo, hi);
  for (let i = 0; i < 80; i++) {
    const d = ((i + 1) >> 1) * LANE_STEP, c = i & 1 ? target + d : target - d;
    if (d > hi - lo + LANE_STEP) break;
    if (c < lo - 1e-9 || c > hi + 1e-9) continue;
    if (!segmentOk(s, prev, T, c - spread, c + spread) || !escapeOk(s, T, c - spread, c + spread)) continue;
    if (s.reserve.length === 0) return c;
    // With reservations ahead, keep the knot only if a corridor still runs through them.
    s.knots.push(asDoubles({ t: T, c, lo: c - spread, hi: c + spread }, KNOT_DOUBLES));
    const ok = corridorExists(s);
    s.knots.pop();
    if (ok) return c;
  }
  return NaN;
}
// When no straight segment works, try a waypoint halfway (a knot with no wave of its own).
const VIA_SHARES = [.5, .3, .7];
function chooseVia(s, T, want, spread) {
  const prev = lastKnot(s);
  if (T - prev.t < 1.2) return NaN;
  for (const share of VIA_SHARES) {
    const tm = prev.t + (T - prev.t) * share, reach = reachIn(s, since(s, prev), tm - since(s, prev));
    const lo = Math.max(knotLo(s), prev.hi - reach), hi = Math.min(KNOT_HI, prev.lo + reach);
    for (let lane = lo; lane <= hi + 1e-9; lane += LANE_STEP) {
      if (!knotOk(s, prev, tm, lane, lane)) continue;
      s.knots.push(asDoubles({ t: tm, c: lane, lo: lane, hi: lane }, KNOT_DOUBLES));
      const c = chooseLane(s, T, want, spread);
      if (c === c) return c;
      s.knots.pop();
    }
  }
  return NaN;
}
function pushKnot(s, t, lo, hi) {
  s.knots.push(asDoubles({ t, c: (lo + hi) / 2, lo, hi }, KNOT_DOUBLES));
  while (s.knots.length > MAX_KNOTS || (s.knots.length > 2 && s.knots[1].t < s.clock - 1)) s.knots.shift();
}
// Checks a hazard occupying lanes [lo, hi] (hull included) during [t0, t1] against the
// corridor: 0 = blocked, 1 = clear, 2 = clear so far but part of it lies beyond the plan.
function spanCheck(s, t0, t1, lo, hi) {
  let future = false;
  const steps = Math.max(1, Math.ceil((t1 - t0) / .1));
  for (let j = 0; j <= steps; j++) {
    if (!bandAt(s, t0 + (t1 - t0) * j / steps)) { future = true; continue; }
    if (hi > BAND.lo - TUBE && lo < BAND.hi + TUBE) return 0;
  }
  return future ? 2 : 1;
}
// Commits future knots to avoid [lo, hi] during [t0, t1]. Refused (false) when it would
// strand the current corridor or the table is full; the caller then drops the hazard.
function reserve(s, t0, t1, lo, hi) {
  let n = 0;
  for (let i = 0, a = s.reserve; i < a.length; i++) if (a[i].t1 >= s.clock) a[n++] = a[i];
  s.reserve.length = n;
  const last = lastKnot(s);
  if (n >= MAX_RESERVE || (hi > last.lo - .02 && lo < last.hi + .02)) return false;
  s.reserve.push(asDoubles({ t0, t1, lo, hi }, RESERVE_DOUBLES));
  if (corridorExists(s)) return true;
  s.reserve.pop();
  return false;
}
// Full fairness gate for a hazard: clear of the corridor now, and reserved for the future.
// The convoy staircase walks a fixed corridor, so it refuses reservations.
function claim(s, t0, t1, lo, hi) {
  const check = spanCheck(s, t0, t1, lo, hi);
  if (check === 2 && (activePhase(s, 'convoy') || s.pending.some(p => p.kind === 'convoy'))) return false;
  return check === 1 || (check === 2 && reserve(s, t0, t1, lo - TUBE, hi + TUBE));
}
// Lowest corridor lane during [t0, t1] (beyond the plan, the last knot's band).
function bandFloor(s, t0, t1) {
  let low = 9;
  for (let t = t0; t <= t1 + 1e-9; t += .05) { bandAt(s, t); low = Math.min(low, BAND.lo); }
  return low;
}

// ---------------------------------------------------------------- phase director
// Phases run on field time. Each is scheduled PLAN_LEAD seconds ahead in s.pending, so
// the planner already routes the corridor around its beams and jets.
function pairOk(a, b) {
  if (!b) return true;
  if (a === b) return false;
  const band = k => k === 'pulsar' || k === 'jets' || k === 'flares';
  if (band(a) && band(b)) return false;
  if (a === 'convoy' || b === 'convoy') return a === 'tide' || b === 'tide';
  if ((a === 'mines' && b === 'rift') || (a === 'rift' && b === 'mines')) return false;
  return true;
}
function nextKind(s, partner) {
  const deck = s.course.deck;
  for (let i = 0; i < deck.length; i++) {
    const kind = deck[(s.deckIndex + i) % deck.length];
    if (pairOk(kind, partner)) { s.deckIndex = (s.deckIndex + i + 1) % deck.length; return kind; }
  }
  return 'tide';
}
function partnerAt(s, at) {
  for (let pass = 0; pass < 2; pass++) for (let i = 0, a = pass ? s.pending : s.specials; i < a.length; i++) if (a[i].end > at + 1e-6) return a[i].kind;
  return null;
}
function queuePhase(s, kind, start, length, light) {
  s.pending.push(asDoubles({ id: nextId(s), kind, start, end: start + length, rung: 0, direction: rand(s) < .5 ? 1 : -1,
    beamChecked: -1, side0: rand(s) < .5 ? 0 : 1, aligned: false, base: .66, step: .04, light }, ['start', 'end', 'base', 'step']));
  s.phaseCount++;
}
function planSlot(s) {
  const c = s.course, at = s.slotAt;
  if (s.darkStage === 0) {
    // Single phases from the shuffled deck until Darkn1de (forever on sprint): the opening
    // act (the deck's first kind, light), then one phase per slot with a breather between.
    // The last one before Darkn1de ends at his arrival; a shorter remainder stays quiet.
    if (c.bossAt !== null && at >= c.bossAt - MIN_PHASE - 1e-9) { s.slotAt = NEVER; return; }
    const light = s.phaseCount === 0, length = Math.min(light ? OPEN_LEN : s.plan.phaseLen, c.bossAt === null ? NEVER : c.bossAt - at);
    queuePhase(s, c.deck[s.phaseCount % c.deck.length], at, length, light);
    s.deckIndex = s.phaseCount % c.deck.length;
    s.slotAt = at + length + PHASE_GAP;
  } else if (c.format === 'bossrush') {
    queuePhase(s, nextKind(s, null), at, Math.max(5, s.nextBoss - at), false);
    s.slotAt = NEVER;
  } else if (s.pairStep === 0) {
    // After the boss: an overlapping pair, then one replacement every 15 s.
    const a = nextKind(s, null);
    queuePhase(s, a, at, 15, false); queuePhase(s, nextKind(s, a), at, 30, false);
    s.pairStep = 1; s.slotAt = at + 15;
  } else {
    queuePhase(s, nextKind(s, partnerAt(s, at)), at, 30, false);
    s.slotAt = at + 15;
  }
}
function beginPhase(s, p) {
  s.specials.push(p);
  if (p.kind === 'flares') s.flare = asDoubles({ id: nextId(s), angle: PI + 1, reach: LANE_MIN - .2, from: 0, to: 0, armed: false, checked: false, pass: 0 }, ['angle', 'reach', 'from', 'to']);
  if (p.kind === 'jets') s.jets = asDoubles({ id: nextId(s), shot: -1, side: -1, mode: 'idle', from: 0, to: 0, eta: 0, checked: false, gap: 9 }, ['from', 'to', 'eta', 'gap']);
  if (p.kind === 'wells') s.nextWell = s.clock + 1;
  if (p.kind === 'comets') s.nextComet = s.clock + 1;
  emit(s, { type: 'phase-start', kind: p.kind, id: p.id, end: p.end });
}
function endPhase(s, p) {
  if (p.kind === 'flares') s.flare = null;
  if (p.kind === 'jets') s.jets = null;
}
function directPhases(s) {
  let n = 0;
  for (let i = 0, a = s.specials; i < a.length; i++) { const p = a[i]; if (s.clock + 1e-8 < p.end) a[n++] = p; else endPhase(s, p); }
  s.specials.length = n;
  n = 0;
  for (let i = 0, a = s.pending; i < a.length; i++) { const p = a[i]; if (s.clock + 1e-8 >= p.start) beginPhase(s, p); else a[n++] = p; }
  s.pending.length = n;
  if (s.darkStage === 1 || s.darkStage === 2) return;
  if (s.clock + PLAN_LEAD >= s.slotAt) planSlot(s);
}
// Darkn1de: arrival inverts controls (or restores them under `inverted`) on an exact
// field-time boundary; the Breachstorm follows; a Resonance Pulse defeats him.
function directBoss(s) {
  if ((s.darkStage === 0 || s.darkStage === 3) && s.clock + 1e-9 >= s.nextBoss) {
    for (const p of s.specials) endPhase(s, p);
    s.darkStage = 1; s.darkArrivedAt = s.clock; s.resonance = 0; s.nextBoss = NEVER;
    s.breachAt = s.clock + (s.course.format === 'bossrush' ? RUSH_INVERSION : INVERSION);
    s.specials.length = 0; s.pending.length = 0; s.slotAt = NEVER;
    emit(s, { type: 'dark-arrival', round: s.bossRound });
  }
  if (s.darkStage === 1 && s.clock + 1e-9 >= s.breachAt) {
    s.darkStage = 2; s.nextAttack = s.clock;
    emit(s, { type: 'breach-start', round: s.bossRound });
  }
}
function defeatBoss(s) {
  const bonus = BOSS_BONUS * (s.bossRound + 1);
  s.darkStage = 3; s.darkDefeatedAt = s.time; s.attacks.length = 0; s.nextAttack = NEVER;
  let n = 0;
  for (const o of s.objects) if (o.type !== 'resonance') s.objects[n++] = o;
  s.objects.length = n;
  addLump(s, bonus); s.bossRound++;
  s.slotAt = s.clock + PLAN_LEAD; s.pairStep = 0;
  if (s.course.format === 'bossrush') s.nextBoss = s.clock + RUSH_RETURN;
  emit(s, { type: 'resonance-pulse' }); emit(s, { type: 'boss-defeated', round: s.bossRound, bonus });
}

// ---------------------------------------------------------------- waves and formations
function hazardKind(s) {
  const u = rand(s);
  return s.wave > 4 && u < .1 ? 'plasma' : s.clock > 15 && u < .17 ? 'crystal' : 'rock';
}
function sizeOf(s, type) { return type === 'plasma' ? .046 : type === 'crystal' ? .036 : .032 + rand(s) * .012; }
// Every orbiting body has the same key set (see the header).
function body(s, type, lane, angle, size, spin, shape, speed) {
  return { id: nextId(s), type, radius: toGeo(s, lane), angle, size, spin, shape, speed, checked: false, collected: false };
}
function addObject(s, o) {
  if (s.objects.length >= MAX_OBJECTS) {
    let i = 0;
    while (i < s.objects.length && s.objects[i].angle > -.3) i++;
    if (i === s.objects.length) return false;
    s.objects.splice(i, 1);
  }
  s.objects.push(o);
  return true;
}
// Places a hazard that arrives dt seconds before the knot (dt <= 0), unless it would
// intrude on the corridor, a protected lane, or lose its 0.9 s telegraph.
function put(s, w, dt, lane, type) {
  // The opening (the first OPENING s of field time, on every format) flies the course's
  // formations sparse and with wider gaps: each hazard is kept with probability OPEN_FILL
  // (DAILY_FILL on a Daily, which starts 20 s up the ramp), and clear of the corridor by an
  // extra OPEN_PAD.
  const opening = s.clock < OPENING;
  if (opening && rand(s) >= (s.course.daily ? DAILY_FILL : OPEN_FILL)) return;
  const size = sizeOf(s, type), angle = w.A + dt * w.w, spin = rand(s) * 6.28, shape = Math.floor(rand(s) * 10000);
  if (angle < .95 * w.w || lane < LANE_MIN - .03 || lane > LANE_MAX) return;
  if (w.avoid > 0 && Math.abs(lane - w.avoid) < .1) return;
  const pad = opening ? OPEN_PAD : 0;
  if (spanCheck(s, w.T + dt, w.T + dt, lane - size - HULL - pad, lane + size + HULL + pad) !== 1) return;
  addObject(s, body(s, type, lane, angle, size, spin, shape, w.w));
}
function shard(s, w, angle, lane) {
  addObject(s, body(s, 'shard', lane, angle, .018, 0, 0, w.w));
}
function centreAt(s, t) { bandAt(s, t); return (BAND.lo + BAND.hi) / 2; }
// Formation library. Each places hazards around the corridor; put() enforces fairness.
const FORMATION_BUILDERS = {
  classic(s, w) { // v12's four candidate lanes
    const d = Math.min(1, rampTime(s) / 110);
    for (const lane of [.57, .70, .83, 1.01]) if (rand(s) < .70 + d * .25) put(s, w, 0, lane, hazardKind(s));
  },
  wallgap(s, w) { for (let lane = .5; lane < 1.06; lane += .085) put(s, w, 0, lane, hazardKind(s)); },
  doublegap(s, w) { // a second, riskier gap holds a bonus shard
    const g = .55 + rand(s) * .45;
    for (let lane = .5; lane < 1.06; lane += .085) if (Math.abs(lane - g) > .1 || Math.abs(g - w.c) < .25) put(s, w, 0, lane, hazardKind(s));
    if (Math.abs(g - w.c) >= .25) shard(s, w, w.A, g);
  },
  spiral(s, w) { // a diagonal arm sweeping toward the corridor
    const side = rand(s) < .5 ? -1 : 1;
    for (let k = 0; k < 6; k++) put(s, w, -k * .16, centreAt(s, w.T - k * .16) + side * (.13 + k * .06), hazardKind(s));
  },
  zigzag(s, w) { // alternating walls hugging the corridor: close-call bait
    for (let k = 0; k < 6; k++) put(s, w, -k * .2, centreAt(s, w.T - k * .2) + (k & 1 ? 1 : -1) * (.13 + rand(s) * .04), hazardKind(s));
  },
  pincer(s, w) { // two arcs closing on the gap
    for (let k = 0; k < 4; k++) {
      const c = centreAt(s, w.T - k * .18), off = .13 + k * .08;
      put(s, w, -k * .18, c - off, hazardKind(s)); put(s, w, -k * .18, c + off, hazardKind(s));
    }
  },
  shardarc(s, w) { // shards trace the corridor, flanked by rocks
    for (let k = 0; k < 6; k++) {
      const c = centreAt(s, w.T - k * .15), angle = w.A - k * .15 * w.w;
      if (angle > .95 * w.w) shard(s, w, angle, c);
      if (!(k & 1)) { put(s, w, -k * .15, c - .16, hazardKind(s)); put(s, w, -k * .15, c + .16, hazardKind(s)); }
    }
  },
  checker(s, w) {
    const back = centreAt(s, w.T - .3);
    for (const off of [-.4, -.14, .14, .4]) put(s, w, 0, w.c + off, hazardKind(s));
    for (const off of [-.53, -.27, .27, .53]) put(s, w, -.3, back + off, hazardKind(s));
  },
};
// A course flies its own 3-4 favoured formations from the first wave, plus one guest
// formation (fixed per course by its field seed) on about one wave in twelve.
function pickFormation(s) {
  const fav = s.course.patterns, n = fav.length;
  let guest = (s.plan.fieldSeed >>> 3) % (FORMATIONS.length - n), id = 0;
  while (fav.indexOf(FORMATIONS[id]) >= 0 || guest-- > 0) id++;
  const u = rand(s) * (n + GUEST_WEIGHT);
  return u < n ? fav[Math.floor(u)] : FORMATIONS[id];
}
// v12 Debris Field ("convoy"): three offset slices per wave form diagonal walls; the
// shard line walks one rung per slice. Each slice is its own knot. The rung height is
// capped by the corridor speed (heavy gravity, dense field) and the walk starts above
// the heat zone.
function staircase(s, p, w, A) {
  const T0 = s.clock + A / w;
  if (!p.aligned) {
    p.base = Math.max(.66, knotLo(s));
    p.step = Math.min(.04, .6 * corridorSpeed(s, s.clock, p.end) * .34 / w);
    // Start the walk at the rung nearest the current corridor.
    let best = 0, bestGap = 9;
    for (let r = 0; r < 14; r++) { const gap = Math.abs(stairLane(p, r) - lastKnot(s).c); if (gap < bestGap) { bestGap = gap; best = r; } }
    p.rung = best; p.aligned = true;
  }
  // Each slice's rung is a corridor knot and passes the same checks as any other knot
  // (reservations, pulsar beams of the next phase); the walk pauses where one fails.
  let placed = 0;
  for (let i = 0; i < 3; i++) {
    const rung = p.rung, safe = stairLane(p, rung), angle = A + i * .34, t = T0 + i * .34 / w, prev = lastKnot(s);
    if (t > prev.t + .2) {
      if (!knotOk(s, prev, t, safe, safe)) break;
      pushKnot(s, t, safe, safe);
    }
    p.rung++; placed++;
    for (let side = -1; side <= 1; side += 2) {
      const type = (rung + (side > 0 ? 1 : 0)) % 4 === 0 ? 'plasma' : 'rock', size = type === 'plasma' ? .04 : .033, lane = safe + side * .15;
      const spin = rand(s) * 6.28, shape = Math.floor(rand(s) * 10000);
      // A side rock beyond the outer wall by more than its size and the hull (steep walks on
      // hotzone courses reach lane 1.19) could never touch the pilot: it would only pay free
      // close calls and, under the white hole, sit inside the hole's rim. It is not placed.
      if (lane - size - HULL > LANE_MAX) continue;
      if (spanCheck(s, t, t, lane - size - HULL, lane + size + HULL) === 1) addObject(s, body(s, type, lane, angle, size, spin, shape, w));
    }
    addObject(s, body(s, 'shard', safe, angle, .018, 0, 0, w));
  }
  s.wave++; s.nextWave = s.clock + (placed ? 1.45 : .2);
}
function stairLane(p, rung) { const phase = rung % 14, level = phase <= 7 ? phase : 14 - phase; return p.base + (p.direction > 0 ? level : 7 - level) * p.step; }

// Default side (0 inner, 1 outer) of the jet shot nearest time t, or -1 without jets.
function jetDefaultAt(s, t) {
  for (let pass = 0; pass < 2; pass++) for (let i = 0, a = pass ? s.pending : s.specials; i < a.length; i++) {
    const p = a[i];
    if (p.kind !== 'jets' || t < p.start || t >= p.end) continue;
    const k = Math.max(0, Math.floor((t - p.start - JET_LEAD - JET_FIRE / 2) / JET_PERIOD + .5));
    return p.light && (k & 1) === 1 ? -1 : (p.side0 + k) & 1;
  }
  return -1;
}
function spawnWave(s) {
  const r = s.rules, w = fieldSpeed(s), A = r.spawnAngle, T = s.clock + A / w, prev = lastKnot(s);
  const convoy = activePhase(s, 'convoy'), mines = activePhase(s, 'mines');
  if (convoy) { staircase(s, convoy, w, A); return; }
  let kind = 'wave';
  if (s.clock >= s.nextGate && s.gates.length === 0 && s.darkStage !== 2) kind = 'gate';
  else if (mines && (mines.light ? s.wave % 4 === 2 && s.mines.length === 0 : s.wave % 3 === 2 && s.mines.length < 2)) kind = 'mine';
  else if (activePhase(s, 'rift') && s.wave % 3 === 1 && s.portals.length <= 2) kind = 'rift';
  else if (s.clock >= s.nextPowerup && s.powerups.length === 0 && s.darkStage !== 1 && s.darkStage !== 2) kind = 'powerup';
  let stretch = 0;
  if (T - prev.t < MIN_KNOT_GAP) { s.nextWave = s.clock + (MIN_KNOT_GAP - (T - prev.t)) + .001; return; }
  const spread = kind === 'gate' ? GATE_SPREAD : kind === 'rift' ? RIFT_SPREAD : kind === 'mine' ? MINE_SPREAD : kind === 'powerup' ? PU_SPREAD : 0;
  const roll = rand(s);
  const jetSide = jetDefaultAt(s, T);
  const want = kind === 'gate' ? .78 + roll * .06 : jetSide >= 0 ? r.jetSplit + (jetSide === 0 ? .1 : -.1) : s.wave % 4 === 0 ? .65 : .59 + roll * .36;
  let c = chooseLane(s, T, want, spread);
  // A band the corridor cannot reach yet goes out as a normal wave, and the next wave
  // leaves more room (waiting instead would starve the corridor ahead).
  if (c !== c && spread > 0) { if (kind === 'gate' || kind === 'mine') stretch = kind === 'gate' ? GATE_LEAD : MINE_LEAD; kind = 'wave'; c = chooseLane(s, T, want, 0); }
  if (c !== c && s.waveDelay >= MAX_WAVE_DELAY - 1e-9) c = chooseVia(s, T, want, 0);
  if (c !== c) {
    if (s.waveDelay < MAX_WAVE_DELAY - 1e-9) { s.waveDelay += .1; s.nextWave = s.clock + .1; return; }
    // No proven corridor for this wave: it is skipped entirely (nothing spawns, no knot
    // is committed; extendCorridor keeps the committed corridor ahead) and the planner
    // tries again shortly with more room to reach.
    s.nextWave = s.clock + .2;
    return;
  }
  const lo = kind === 'wave' ? c : c - spread, hi = kind === 'wave' ? c : c + spread;
  s.waveDelay = 0;
  pushKnot(s, T, lo, hi);
  const wave = { T, w, A, c, avoid: 0 };
  let gap = Math.max(waveInterval(s), stretch);
  if (kind === 'gate') { spawnGates(s, wave, lo, hi); gap = Math.max(gap, GATE_TRAIL); }
  else if (kind === 'mine') { spawnMine(s, wave); FORMATION_BUILDERS[pickFormation(s)](s, wave); gap = Math.max(gap, MINE_LEAD); }
  else {
    if (kind === 'rift') spawnPortals(s, wave, lo, hi, prev.c);
    if (kind === 'powerup') spawnPowerup(s, wave, lo, hi);
    const wells = activePhase(s, 'wells');
    if (wells && s.wells.length === 0 && s.clock >= s.nextWell) spawnWell(s, wave, prev, wells);
    FORMATION_BUILDERS[pickFormation(s)](s, wave);
    if (kind === 'wave') for (let i = 0; i < 3; i++) shard(s, wave, A - .14 + i * .13, c);
  }
  s.wave++;
  s.nextWave = s.clock + gap;
}

// ---------------------------------------------------------------- gates and power-ups
function spawnGates(s, w, lo, hi) {
  const trio = s.gateIndex, effects = s.plan.trios[trio % TRIO_COUNT], lanes = [lo, (lo + hi) / 2, hi], radii = [];
  for (let i = 0; i < 3; i++) {
    const radius = toGeo(s, lanes[i]);
    radii.push(radius);
    s.gates.push({ id: nextId(s), trio, effect: effects[i], radius, angle: w.A, speed: w.w, size: GATE_SIZE, done: false });
  }
  s.gateIndex++; s.nextGate = s.clock + 45 + rand(s) * 5;
  emit(s, { type: 'gate-offer', trio, effects: effects.slice(), radii, angle: w.A });
}
// Gates last for the rest of the run. Boons stack to 2, curses to 1 (a repeat curse adds nothing).
function applyGate(s, effect) {
  const cap = GATE_BOONS.indexOf(effect) >= 0 ? 2 : 1;
  s.mods[effect] = Math.min(cap, s.mods[effect] + 1);
  if (effect === 'shield') { s.shield = 1; s.shieldClock = 0; }
  s.rules = deriveRules(s);
  return s.mods[effect];
}
function spawnPowerup(s, w, lo, hi) {
  // The risky side of a widened corridor: the deeper (hotter, higher multiplier) edge.
  const lane = lo >= knotLo(s) - .04 ? lo : hi, kind = POWERUPS[Math.floor(rand(s) * POWERUPS.length)];
  s.powerups.push({ id: nextId(s), kind, radius: toGeo(s, lane), angle: w.A, speed: w.w, size: PU_SIZE });
  s.nextPowerup = s.clock + 20 + rand(s) * 10;
}
function collectPowerup(s, p) {
  const i = POWERUPS.indexOf(p.kind);
  if (p.kind === 'shield') s.shield = 1; else s.timers[p.kind] = POWERUP_SECONDS[i];
  emit(s, { type: 'powerup', kind: p.kind, id: p.id, radius: p.radius, angle: p.angle });
}

// ---------------------------------------------------------------- phase hazards
function spawnMine(s, w) {
  s.mines.push({ id: nextId(s), radius: toGeo(s, w.c), angle: w.A, speed: w.w, size: MINE_SIZE, commit: MINE_COMMIT * w.w, checked: false, near: false });
}
function spawnPortals(s, w, lo, hi, from) {
  const pair = nextId(s), entryLow = Math.abs(lo - from) <= Math.abs(hi - from);
  for (const lane of [lo, hi]) {
    const exit = (lane === lo) !== entryLow;
    s.portals.push({ id: nextId(s), pair, radius: toGeo(s, lane), angle: w.A, speed: w.w, size: PORTAL_SIZE, used: false, exit });
    // A shard trail marks the exit lane just behind the portal.
    if (exit) for (let i = 1; i <= 3; i++) shard(s, w, w.A + i * .1, lane);
  }
}
function spawnWell(s, w, prev, p) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const lane = .55 + rand(s) * .45;
    if (Math.abs(lane - w.c) < .2 || Math.abs(lane - prev.c) < .2) continue;
    // Rocks bend toward the well, so the corridor keeps WELL_CLEAR from its lane while it passes.
    if (!claim(s, w.T - 1, w.T + 1.2, lane - WELL_CLEAR + TUBE, lane + WELL_CLEAR - TUBE)) continue;
    s.wells.push({ id: nextId(s), radius: toGeo(s, lane), angle: w.A, speed: w.w, size: WELL_SIZE, checked: false });
    w.avoid = lane;
    s.nextWell = s.clock + (p.light ? 10 : 6) + rand(s) * 2;
    return;
  }
  s.nextWell = s.clock + 1;
}
function spawnComet(s, p) {
  const T = s.clock + COMET_WARN + COMET_ANGLE / COMET_SPEED;
  for (let attempt = 0; attempt < 6; attempt++) {
    const lane = .52 + rand(s) * .5, ext = HOT_HALF + HULL;
    if (!claim(s, T - .15, T + COMET_HOT, lane - ext, lane + ext)) continue;
    const c = asDoubles({ id: nextId(s), radius: toGeo(s, lane), angle: COMET_ANGLE, size: .04, warning: COMET_WARN, hot: 0, checked: false }, ['warning', 'hot']);
    s.comets.push(c);
    emit(s, { type: 'comet', id: c.id, radius: c.radius, eta: T - s.clock });
    break;
  }
  s.nextComet = s.clock + (p.light ? 5.5 : 3.2) + rand(s);
}
// Jets alternate inner/outer on a fixed rhythm. Each shot's side is committed at its
// warning (1.4 s before it fires) against the corridor: if the corridor would sit in the
// default half, the shot flips; if it straddles the middle, the shot is held.
function jetFits(s, side, t0, t1) {
  const split = s.rules.jetSplit;
  return side === 0 ? claim(s, t0, t1, -1, split - JET_GAP + HULL) : claim(s, t0, t1, split + JET_GAP - HULL, 9);
}
function updateJets(s, p) {
  const j = s.jets, k = Math.floor((s.clock - p.start - JET_LEAD + JET_WARN) / JET_PERIOD);
  const fire = p.start + JET_LEAD + k * JET_PERIOD;
  if (k < 0 || fire + JET_FIRE > p.end || s.clock >= fire + JET_FIRE) { if (j.mode === 'fire') finishJet(s, j); j.mode = 'idle'; return; }
  if (j.shot !== k) {
    if (j.mode === 'fire') finishJet(s, j);
    const t0 = fire - .15, t1 = fire + JET_FIRE + .15;
    // The light opening act holds every other shot.
    let side = p.light && (k & 1) === 1 ? -1 : (p.side0 + k) & 1;
    if (side >= 0 && !jetFits(s, side, t0, t1)) side = jetFits(s, 1 - side, t0, t1) ? 1 - side : -1;
    j.shot = k; j.side = side; j.checked = side < 0; j.gap = 9;
    if (side >= 0) {
      const split = s.rules.jetSplit, lo = side === 0 ? LANE_MIN - .2 : split + JET_GAP, hi = side === 0 ? split - JET_GAP : LANE_MAX + .2;
      j.from = Math.min(toGeo(s, lo), toGeo(s, hi)); j.to = Math.max(toGeo(s, lo), toGeo(s, hi));
      emit(s, { type: 'jet-warn', id: j.id, shot: k, side, from: j.from, to: j.to, eta: fire - s.clock });
    }
  }
  j.eta = Math.max(0, fire - s.clock);
  j.mode = j.side < 0 ? 'idle' : s.clock < fire ? 'warn' : 'fire';
  if (j.mode !== 'fire' || j.checked) return;
  const split = s.rules.jetSplit;
  const gap = j.side === 0 ? s.radius - (split - JET_GAP) - HULL : (split + JET_GAP) - s.radius - HULL;
  if (gap < 0) { j.checked = true; contact(s, CAUSE.jet, 0); } else j.gap = Math.min(j.gap, gap);
}
function finishJet(s, j) { if (!j.checked && j.gap < s.rules.closeGap) nearMiss(s, Math.max(0, j.gap), 120); j.checked = true; }
// Telegraph: half a turn before the cone reaches the pilot, its reach is set just below
// the corridor and reserved, then shown for ~2.1 s.
function updateFlare(s, fdt, p) {
  const f = s.flare, before = f.angle;
  f.angle -= FLARE_SPEED * fdt;
  if (f.angle < 0) f.angle += TAU;
  // The light opening act arms every other pass, with its reach further below the corridor.
  if (before >= PI && f.angle < PI && !(p.light && (Math.floor((s.clock - p.start) * FLARE_SPEED / TAU) & 1) === 1)) {
    const t0 = s.clock + (PI - FLARE_HALF) / FLARE_SPEED, t1 = s.clock + (PI + FLARE_HALF) / FLARE_SPEED;
    const reach = clamp(bandFloor(s, t0 - .1, t1 + .1) - HULL - TUBE - (p.light ? .07 : .01) - rand(s) * .08, LANE_MIN - .05, .9);
    if (!reserve(s, t0 - .15, t1 + .15, -1, reach + HULL + TUBE * .8)) f.reach = LANE_MIN - .2; else f.reach = reach;
    const a = toGeo(s, LANE_MIN - .2), b = toGeo(s, f.reach);
    f.from = Math.min(a, b); f.to = Math.max(a, b); f.armed = true; f.checked = false; f.pass++;
    emit(s, { type: 'flare-warn', id: f.id, pass: f.pass, from: f.from, to: f.to, eta: t0 - s.clock });
  }
  if (!f.armed) return;
  const inCone = f.angle < FLARE_HALF || f.angle > TAU - FLARE_HALF;
  if (inCone && !f.checked && s.radius < f.reach + HULL) { f.checked = true; contact(s, CAUSE.flare, 0); }
  if (!inCone && f.angle > PI && f.angle < TAU - FLARE_HALF) {
    f.armed = false;
    const gap = s.radius - f.reach - HULL;
    if (!f.checked && gap < s.rules.closeGap && f.reach > LANE_MIN) nearMiss(s, gap, 120);
  }
}
function checkPulsar(s, fdt, prevLane) {
  for (let i = 0; i < s.specials.length; i++) {
    const p = s.specials[i];
    if (p.kind !== 'pulsar') continue;
    const cycle = Math.floor((s.clock - p.start) / 8), sweep = pulsarSweep(p, s.clock);
    if (sweep < 0 || sweep >= PULSAR_SWEEP || p.beamChecked === cycle) continue;
    const beam = PULSAR_BASE + sweep * PULSAR_RATE, prior = beam - PULSAR_RATE * fdt;
    const before = prevLane - prior, after = s.radius - beam;
    if (Math.abs(after) < BEAM_HALF || Math.abs(before) < BEAM_HALF || before * after < 0) {
      p.beamChecked = cycle; contact(s, CAUSE.pulsar, 0);
    }
  }
}

// ---------------------------------------------------------------- crossers
function spawnCrosser(s) {
  const since = s.clock - s.plan.firstCrosser;
  for (let attempt = 0; attempt < 6; attempt++) {
    const side = rand(s) < .5 ? -1 : 1, x = side * 1.45, y = -.28 - rand(s) * .88;
    const targetY = -(.56 + rand(s) * .46), dx = -x, dy = targetY - y, length = Math.sqrt(dx * dx + dy * dy);
    const speed = .74 + rand(s) * .13 + Math.min(.35, since * .002), size = .038 + rand(s) * .012;
    const o = asDoubles({ id: 0, type: 'crosser', x, y, vx: dx / length * speed, vy: dy / length * speed, targetY, warning: 1.15,
      age: 0, size, spin: rand(s) * 6.28, shape: Math.floor(rand(s) * 10000), checked: false, minDistance: 10, tideCaptured: false },
      ['x', 'y', 'vx', 'vy', 'targetY', 'warning', 'age', 'size', 'spin', 'minDistance']);
    if (!crosserFair(s, o)) continue;
    o.id = nextId(s); s.crossers.push(o);
    emit(s, { type: 'incoming', id: o.id });
    break;
  }
  s.nextCrosser = s.clock + Math.max(3.8, 6.7 - since * .016) + rand(s) * 1.6;
}
// Predicts where and when the crosser passes the pilot's line (tide included) and claims it.
function crosserFair(s, o) {
  let x = o.x, y = o.y, vx = o.vx, vy = o.vy, t = s.clock + o.warning;
  const tide = hasKind(s.specials, 'tide') || hasKind(s.pending, 'tide');
  for (let i = 0; i < 480; i++) {
    if (tide && tideAt(s, t)) { const d = Math.max(.35, Math.sqrt(x * x + y * y)); vx -= x / d * .025 * DT; vy -= y / d * .025 * DT; }
    const nx = x + vx * DT, ny = y + vy * DT;
    t += DT;
    if ((nx > 0) !== (x > 0) || nx === 0) {
      const f = x / (x - nx), yc = y + (ny - y) * f, speed = Math.sqrt(vx * vx + vy * vy);
      const lane = toGeo(s, -yc), ext = (o.size + HULL) * speed / Math.max(.3, Math.abs(vx)) + .01;
      return lane > LANE_MIN - .15 && lane < LANE_MAX + .15 && claim(s, t - .15, t + .1, lane - ext, lane + ext);
    }
    x = nx; y = ny;
  }
  return true; // never reaches the pilot's line
}
function moveCrossers(s, fdt, prevR, R) {
  const tide = tideFactor(s, s.clock) > 1;
  let n = 0;
  for (let i = 0, a = s.crossers; i < a.length; i++) {
    const o = a[i];
    o.age += fdt;
    if (o.warning > 0) o.warning = Math.max(0, o.warning - fdt);
    else {
      // Centreward acceleration during tide, never aimed at the pilot.
      if (tide) {
        const d = Math.max(.35, Math.sqrt(o.x * o.x + o.y * o.y));
        o.vx -= o.x / d * .025 * fdt; o.vy -= o.y / d * .025 * fdt; o.tideCaptured = true;
      }
      const oldX = o.x, oldY = o.y;
      o.x += o.vx * fdt; o.y += o.vy * fdt; o.spin += fdt * 2;
      const distance = segmentDistance(oldX, oldY + prevR, o.x, o.y + R);
      o.minDistance = Math.min(o.minDistance, distance);
      if (s.alive && !o.checked && distance < o.size + HULL) { o.checked = true; contact(s, CAUSE.crosser, 100); }
      if (s.alive && !o.checked && Math.sign(o.vx) * o.x > o.size + .13) {
        o.checked = true;
        if (o.minDistance - o.size < s.rules.closeGap) nearMiss(s, o.minDistance - o.size, 160);
      }
    }
    if (o.age < 9 && Math.abs(o.x) < 1.8 && Math.abs(o.y) < 2 && (!o.tideCaptured || o.x * o.x + o.y * o.y > .1225)) s.crossers[n++] = o;
  }
  s.crossers.length = n;
}

// ---------------------------------------------------------------- Breachstorm
// Attacks keep their committed aim. Claws close the side away from the corridor; spears
// aim at the pilot's lane unless that is the corridor, then they mark its edge instead.
function launchAttack(s) {
  const n = s.attackNumber++, round = s.bossRound, w = fieldSpeed(s);
  if (n % 2 === 0) {
    const speed = CLAW_SPEED * (1 + .1 * round), T = s.clock + CLAW_WARN + CLAW_ANGLE / speed;
    bandAt(s, T);
    const lo = BAND.lo, hi = BAND.hi, up = (lo + hi) / 2 < .8;
    for (let k = 0; k < 3; k++) {
      const lane = up ? Math.max(.85, hi + .115) + k * .09 : Math.min(.72, lo - .115) - k * .09;
      if (lane < LANE_MIN - .05 || lane > LANE_MAX + .02) continue;
      if (!claim(s, T - .1, T + .1, lane - .036 - HULL, lane + .036 + HULL)) continue;
      s.attacks.push(asDoubles({ id: nextId(s), type: 'claw', radius: toGeo(s, lane), angle: CLAW_ANGLE, speed, size: .036, age: 0, warning: CLAW_WARN, checked: false }, ['age']));
    }
  } else {
    const speed = SPEAR_SPEED * (1 + .1 * round), T = s.clock + SPEAR_WARN + 1.4 / speed, ext = .033 + HULL + TUBE + .01;
    bandAt(s, T);
    let lane = s.radius;
    if (lane > BAND.lo - ext && lane < BAND.hi + ext) lane = BAND.lo - ext > LANE_MIN + .02 && (lane < (BAND.lo + BAND.hi) / 2 || BAND.hi + ext > LANE_MAX) ? BAND.lo - ext : BAND.hi + ext;
    if (lane <= LANE_MAX && claim(s, T - .1, T + .1, lane - .033 - HULL, lane + .033 + HULL)) {
      const side = n % 4 === 1 ? 1 : -1;
      s.attacks.push(asDoubles({ id: nextId(s), type: 'spear', x: side * 1.4, y: -toGeo(s, lane), vx: -side * speed, vy: 0, size: .033, age: 0, warning: SPEAR_WARN, checked: false }, ['x', 'vy', 'age']));
    }
  }
  let shards = 0;
  for (let i = 0; i < s.objects.length; i++) if (s.objects[i].type === 'resonance') shards++;
  if (s.resonance < 10 && shards < 4) {
    const lane = centreAt(s, s.clock + 2.4 / w);
    addObject(s, body(s, 'resonance', lane, 2.4, .029, 0, 0, w));
  }
  const base = Math.max(2.4, 4.8 - .5 * round), floor = Math.max(1.6, 2.6 - .25 * round);
  s.nextAttack = s.clock + Math.max(floor, base - (s.clock - s.breachAt) * .025);
}
function advanceBreach(s, fdt, prevR, R) {
  if (s.darkStage !== 2) return;
  if (s.clock + 1e-8 >= s.nextAttack && s.attacks.length < 9) launchAttack(s);
  let n = 0;
  for (let i = 0, a = s.attacks; i < a.length; i++) {
    const o = a[i];
    o.age += fdt;
    if (o.warning > 0) o.warning = Math.max(0, o.warning - fdt);
    else if (s.alive) {
      let distance;
      if (o.type === 'claw') { o.angle -= o.speed * fdt; distance = Math.abs(o.angle) < .45 ? polarDist(o.radius, R, o.angle) : 9; }
      else { const x = o.x, y = o.y; o.x += o.vx * fdt; o.y += o.vy * fdt; distance = segmentDistance(x, y + prevR, o.x, o.y + R); }
      if (!o.checked && distance < o.size + HULL) { o.checked = true; contact(s, o.type === 'claw' ? CAUSE.claw : CAUSE.spear, 0); }
    }
    if (o.age < 7 && (o.type === 'claw' ? o.angle > -.7 : Math.abs(o.x) < 1.7)) s.attacks[n++] = o;
  }
  s.attacks.length = n;
}

// ---------------------------------------------------------------- moving things
const isHazard = o => o.type === 'rock' || o.type === 'plasma' || o.type === 'crystal';
function touchObject(s, o) {
  o.checked = true;
  if (o.type === 'resonance') {
    o.collected = true; s.resonance = Math.min(10, s.resonance + 1);
    emit(s, { type: 'resonance', radius: o.radius, angle: o.angle });
  } else if (o.type === 'shard') {
    s.energy = Math.min(100, s.energy + s.rules.shardEnergy); s.shards++;
    addScore(s, 65 * s.multiplier); o.collected = true;
    emit(s, { type: 'shard', radius: o.radius, angle: o.angle });
  } else if (o.type === 'crystal' && s.phase > 0) {
    // Phasing through a crystal shatters it: points, charge and two chain stacks.
    o.collected = true; s.crystals++; s.phaseThroughs++;
    addCombo(s, 2); addScore(s, CRYSTAL_POINTS * s.multiplier); s.energy = Math.min(100, s.energy + CRYSTAL_ENERGY);
    emit(s, { type: 'crystal', id: o.id, radius: o.radius, angle: o.angle, combo: s.combo });
  } else contact(s, o.type === 'plasma' ? CAUSE.plasma : CAUSE.rock, 80);
}
function moveObjects(s, fdt, R) {
  const list = s.objects, magnet = s.rules.magnet + (s.timers.magnet > 0 ? MAGNET_POWERUP : 0);
  const well = s.wells.length ? s.wells[0] : null;
  let n = 0;
  for (let i = 0; i < list.length; i++) {
    const o = list[i];
    o.angle -= o.speed * fdt; o.spin += fdt * .65;
    // Rocks near a well bend toward its lane, never past it.
    if (well && isHazard(o) && Math.abs(o.angle - well.angle) < .45) {
      const d = well.radius - o.radius;
      if (d < .2 && d > -.2) o.radius += clamp(d, -WELL_BEND * fdt, WELL_BEND * fdt);
    }
    if (magnet > 0 && o.type === 'shard' && o.angle < 1 && o.angle > -.2) o.radius += clamp(R - o.radius, -.3 * fdt, .3 * fdt);
    if (s.alive && !o.checked && o.angle < .45 && o.angle > -.45 &&
      polarDist(o.radius, R, o.angle) < o.size + HULL + (o.type === 'shard' ? magnet : 0)) touchObject(s, o);
    if (s.alive && !o.checked && o.angle < -.11) {
      o.checked = true;
      const gap = Math.abs(o.radius - R) - o.size;
      if (isHazard(o) && gap < s.rules.closeGap) nearMiss(s, gap, 120);
    }
    if (o.angle > -2.7 && !o.collected) list[n++] = o;
  }
  list.length = n;
}
// Returns the pilot's new geometric radius (portals move the pilot instantly).
function movePortals(s, fdt, R) {
  let n = 0;
  for (let i = 0, a = s.portals; i < a.length; i++) {
    const p = a[i];
    p.angle -= p.speed * fdt;
    if (s.alive && !p.used && Math.abs(p.angle) < .45 && polarDist(p.radius, R, p.angle) < p.size + HULL) {
      // First match only: the in-place compaction can leave a kept portal in two slots.
      let q = null;
      for (let j = 0; j < a.length && !q; j++) if (a[j].pair === p.pair && a[j] !== p) q = a[j];
      if (q) {
        // Velocity is kept; the pair closes so it can never be ridden back.
        s.radius = clamp(toGeo(s, q.radius), LANE_MIN, LANE_MAX);
        p.used = q.used = true; R = pilotRadius(s);
        emit(s, { type: 'portal', id: p.id, to: q.id, from: p.radius, radius: q.radius });
      }
    }
    if (p.angle > -1.2) s.portals[n++] = p;
  }
  s.portals.length = n;
  return R;
}
function moveGates(s, fdt, R) {
  let n = 0;
  for (let i = 0, a = s.gates; i < a.length; i++) {
    const g = a[i];
    g.angle -= g.speed * fdt;
    if (s.alive && !g.done && Math.abs(g.angle) < .45 && polarDist(g.radius, R, g.angle) < g.size + HULL) {
      const level = applyGate(s, g.effect);
      for (const h of s.gates) if (h.trio === g.trio) h.done = true;
      emit(s, { type: 'gate-pass', id: g.id, trio: g.trio, effect: g.effect, level, radius: g.radius });
    }
    if (!g.done && g.angle < -.15) {
      for (const h of s.gates) if (h.trio === g.trio) h.done = true;
      emit(s, { type: 'gate-miss', trio: g.trio });
    }
    if (g.angle > -1.2) s.gates[n++] = g;
  }
  s.gates.length = n;
}
function movePowerups(s, fdt, R) {
  const reach = s.rules.magnet + (s.timers.magnet > 0 ? MAGNET_POWERUP : 0);
  let n = 0;
  for (let i = 0, a = s.powerups; i < a.length; i++) {
    const p = a[i];
    p.angle -= p.speed * fdt;
    if (s.alive && Math.abs(p.angle) < .45 && polarDist(p.radius, R, p.angle) < p.size + HULL + reach) { collectPowerup(s, p); continue; }
    if (p.angle > -1.2) s.powerups[n++] = p;
  }
  s.powerups.length = n;
}
// Mines drift toward the pilot's radius until they commit ~1.1 s out, then hold their lane.
function moveMines(s, fdt, R) {
  let n = 0;
  for (let i = 0, a = s.mines; i < a.length; i++) {
    const m = a[i];
    m.angle -= m.speed * fdt;
    if (m.angle > m.commit) m.radius = clamp(m.radius + clamp(R - m.radius, -MINE_HOME * fdt, MINE_HOME * fdt), LANE_MIN, LANE_MAX);
    if (!m.near && m.angle < .6 && m.angle > 0 && Math.abs(m.radius - R) < .15) { m.near = true; emit(s, { type: 'mine-near', id: m.id, radius: m.radius, angle: m.angle }); }
    if (s.alive && !m.checked && Math.abs(m.angle) < .45 && polarDist(m.radius, R, m.angle) < m.size + HULL) { m.checked = true; contact(s, CAUSE.mine, 80); }
    if (s.alive && !m.checked && m.angle < -.11) {
      m.checked = true;
      const gap = Math.abs(m.radius - R) - m.size;
      if (gap < s.rules.closeGap) nearMiss(s, gap, 160);
    }
    if (m.angle > -1) s.mines[n++] = m;
  }
  s.mines.length = n;
}
function moveWells(s, fdt, R) {
  let n = 0;
  for (let i = 0, a = s.wells; i < a.length; i++) {
    const w = a[i];
    w.angle -= w.speed * fdt;
    if (s.alive && !w.checked && Math.abs(w.angle) < .45 && polarDist(w.radius, R, w.angle) < w.size + HULL) { w.checked = true; contact(s, CAUSE.well, 80); }
    if (w.angle > -.9) s.wells[n++] = w;
  }
  s.wells.length = n;
}
function moveComets(s, fdt, R) {
  let n = 0;
  for (let i = 0, a = s.comets; i < a.length; i++) {
    const c = a[i];
    if (c.warning > 0) c.warning = Math.max(0, c.warning - fdt);
    else {
      const before = c.angle;
      c.angle -= COMET_SPEED * fdt;
      if (before >= 0 && c.angle < 0) c.hot = COMET_HOT; // the lane stays hot behind it
      else if (c.hot > 0) c.hot = Math.max(0, c.hot - fdt);
      if (s.alive && !c.checked && Math.abs(c.angle) < .45 && polarDist(c.radius, R, c.angle) < c.size + HULL) { c.checked = true; contact(s, CAUSE.comet, 80); }
    }
    if (c.angle > -1.2 || c.hot > 0) s.comets[n++] = c;
  }
  s.comets.length = n;
}
function inHotLane(s, R) {
  for (let i = 0, a = s.comets; i < a.length; i++) if (a[i].hot > 0 && Math.abs(a[i].radius - R) < HOT_HALF + HULL) return true;
  return false;
}

// ---------------------------------------------------------------- the tick
function tickTimers(s) {
  const tm = s.timers;
  if (tm.magnet > 0 && (tm.magnet = Math.max(0, tm.magnet - DT)) === 0) emit(s, { type: 'powerup-end', kind: 'magnet' });
  if (tm.slow > 0 && (tm.slow = Math.max(0, tm.slow - DT)) === 0) emit(s, { type: 'powerup-end', kind: 'slow' });
  if (tm.double > 0 && (tm.double = Math.max(0, tm.double - DT)) === 0) emit(s, { type: 'powerup-end', kind: 'double' });
  // A shield gate recharges an empty shield every 60 s (30 s at level 2); an armoured hull
  // re-arms its own every rules.armor s, whichever is sooner.
  if ((s.mods.shield > 0 || s.rules.armor > 0) && s.shield === 0) {
    s.shieldClock += DT;
    const every = Math.min(s.mods.shield > 0 ? 60 / s.mods.shield : NEVER, s.rules.armor > 0 ? s.rules.armor : NEVER);
    if (s.shieldClock >= every) { s.shield = 1; s.shieldClock = 0; }
  }
}
// The ability button: the Resonance Pulse when it is ready, else the ship's ability.
function handleDash(s, input) {
  if (input.dash && !s.dashHeld && (s.energy >= 100 || resonanceReady(s))) {
    const pulse = resonanceReady(s), r = s.rules;
    // A Breaker Shot already charging is not started again (the Pulse still fires).
    if (!pulse && s.charge > 0) { s.dashHeld = true; return; }
    if (pulse) defeatBoss(s);
    s.energy = 0;
    if (pulse || r.ability === 'phase') {
      s.phase = pulse ? 2.5 : r.dash;
      s.heat = Math.max(0, s.heat - (pulse ? 35 : r.vent));
      emit(s, { type: 'dash' });
    } else {
      s.heat = clamp(s.heat - r.vent, 0, 100);
      if (r.ability === 'shot') { s.charge = SHOT_CHARGE; emit(s, { type: 'shot-charge', seconds: SHOT_CHARGE }); }
      else { s.ward = r.ward; emit(s, { type: 'ward', seconds: r.ward }); }
    }
  }
  s.dashHeld = !!input.dash;
}
// Breaker Shot: a straight band from the pilot along the orbit's tangent. With the pilot at
// (0, R) and "ahead" along +x, a hazard at (radius, angle) sits `along` = radius sin(angle)
// down the band and `side` = radius cos(angle) - R off its centre line (outward positive);
// it is shattered when its body overlaps the band of SHOT_LANES beams, from SHOT_BACK behind
// the ship to rules.shot ahead. It never reaches crossers, beams, jets, flares, wells or
// Darkn1de's attacks.
function inShot(s, R, radius, angle, size) {
  if (!(angle > -.2 && angle < SHOT_ARC)) return false;
  const along = radius * fsin(angle), side = radius * fcos(angle) - R;
  return along > -SHOT_BACK && along < s.rules.shot && Math.abs(side) < SHOT_HALF * SHOT_LANES + size;
}
function shatter(s, kind, id, radius, angle) {
  s.shattered++;
  emit(s, { type: 'shatter', kind, id, radius, angle });
}
// Ice burst: a body within rules.burst of the pilot (centre to edge), at most BURST_ARC away.
function inBurst(s, R, radius, angle, size) {
  return angle > -BURST_ARC && angle < BURST_ARC && polarDist(radius, R, angle) < s.rules.burst + size;
}
// Shatters every debris object, mine and comet (past its warning) that the shot (burst
// false) or the Ice burst (true) reaches. Never called while a hazard list is being walked.
function shatterReached(s, R, burst) {
  for (let i = 0, a = s.objects; i < a.length; i++) {
    const o = a[i];
    if (!o.checked && isHazard(o) && (burst ? inBurst(s, R, o.radius, o.angle, o.size) : inShot(s, R, o.radius, o.angle, o.size))) {
      o.checked = o.collected = true; shatter(s, o.type, o.id, o.radius, o.angle);
    }
  }
  let n = 0;
  for (let i = 0, a = s.mines; i < a.length; i++) {
    const m = a[i];
    if (!m.checked && (burst ? inBurst(s, R, m.radius, m.angle, m.size) : inShot(s, R, m.radius, m.angle, m.size))) shatter(s, 'mine', m.id, m.radius, m.angle); else a[n++] = m;
  }
  s.mines.length = n;
  n = 0;
  for (let i = 0, a = s.comets; i < a.length; i++) {
    const c = a[i];
    if (!c.checked && c.warning <= 0 && (burst ? inBurst(s, R, c.radius, c.angle, c.size) : inShot(s, R, c.radius, c.angle, c.size))) shatter(s, 'comet', c.id, c.radius, c.angle); else a[n++] = c;
  }
  s.comets.length = n;
}
function fireShot(s) {
  const R = pilotRadius(s), shot = { type: 'shot', radius: R, reach: s.rules.shot, hits: 0 }, before = s.shattered;
  emit(s, shot);
  shatterReached(s, R, false);
  shot.hits = s.shattered - before;
}
// The hit that breaks a ward (a ward-break event this tick) sets off its Ice burst once the
// hazard lists are settled, at the end of the tick.
function burstWard(s, R) {
  const ev = s.events;
  let broke = false;
  for (let i = 0; i < ev.length; i++) if (ev[i].type === 'ward-break') broke = true;
  if (!broke) return;
  const burst = { type: 'burst', radius: R, reach: s.rules.burst, hits: 0 }, before = s.shattered;
  emit(s, burst);
  shatterReached(s, R, true);
  burst.hits = s.shattered - before;
}
function movePilot(s, input) {
  const r = s.rules, lane = s.radius;
  const gravity = (.46 + Math.max(0, .72 - lane) * .32) * tideFactor(s, s.clock) * r.gravity;
  let pull = 0;
  for (let i = 0; i < s.wells.length; i++) {
    const w = s.wells[i];
    if (!(w.angle < .8 && w.angle > -.4)) continue;
    const d = toGeo(s, w.radius) - lane;
    if (d < .35 && d > -.35) pull += d > 0 ? WELL_PULL : -WELL_PULL; // a mild pull toward its lane
  }
  s.velocity += ((thrustActive(s, input.boost) ? r.thrust : -r.dive) - gravity + pull - s.velocity * r.drag) * DT;
  s.velocity = clamp(s.velocity, -r.vmax, r.vmax);
  s.radius += s.velocity * DT;
  if (s.radius > LANE_MAX) { s.radius = LANE_MAX; s.velocity = Math.min(0, s.velocity); }
  if (s.radius < LANE_MIN) {
    if (die(s, r.whitehole ? CAUSE.whitehole : isInverted(s) ? CAUSE.horizonInverted : CAUSE.horizon)) return;
    s.radius = LANE_MIN; s.velocity = Math.max(0, s.velocity);
  }
}
function updateHeat(s, R) {
  const r = s.rules;
  let gain = s.radius < r.heatEdge ? ((r.heatEdge - s.radius) * 180 + 3) * r.heatGain : -25;
  if (inHotLane(s, R)) gain = Math.max(0, gain) + COMET_HEAT * r.heatGain; // hot comet lanes heat fast
  s.heat = clamp(s.heat + gain * DT, 0, 100);
  if (s.heat >= r.heatMax) die(s, CAUSE.heat);
}
function scoreTime(s) {
  s.multiplier = 1 + clamp((.94 - s.radius) / .45, 0, 1) * 4;
  if (s.multiplier >= 4) s.deepTime += DT;
  const rate = DT * (32 + s.time * .10) * s.multiplier * (1 + comboBonus(s.combo));
  // Depth pays time only at 3x or deeper, at a higher rate.
  if (s.course.format !== 'depth') addScore(s, rate); else if (s.multiplier >= 3) addScore(s, rate * DEPTH_RATE);
}
function bountyValue(s, id) {
  return id === 'chain' ? s.maxCombo : id === 'shards' ? s.shards : id === 'close' ? s.nearMisses
    : id === 'survive' ? s.time : id === 'deep' ? s.deepTime : s.phaseThroughs;
}
function checkBounties(s) {
  for (let i = 0; i < s.bounties.length; i++) {
    const b = s.bounties[i];
    if (b.done || bountyValue(s, b.id) < b.target) continue;
    b.done = true; addLump(s, b.reward);
    emit(s, { type: 'bounty', id: b.id, target: b.target, reward: b.reward });
  }
}
// The committed corridor always reaches at least KEEP seconds ahead, so every new knot is
// announced before the pilot could have needed it. When waves run late (retries, gate
// and mine leads, skipped waves), a planner-only knot (no hazards) extends it.
function extendCorridor(s) {
  const last = lastKnot(s), from = since(s, last);
  for (let i = 0; i < EXTEND_STEPS.length; i++) {
    const T = from + EXTEND_STEPS[i], c = chooseLane(s, T, last.c, 0);
    if (c === c) { pushKnot(s, T, c, c); return; }
  }
  if (corridorPath(s)) return;
  s.planFaults++; // the corridor could not be extended: tests assert this never happens
}
function spawnAll(s) {
  if (lastKnot(s).t < s.clock + KEEP) extendCorridor(s);
  if (s.clock >= s.nextWave) spawnWave(s);
  if (!s.stormStarted && s.clock >= s.plan.firstCrosser) { s.stormStarted = true; emit(s, { type: 'storm-start' }); }
  // Crossers pause during the Breachstorm, which brings its own claws and spears.
  if (s.stormStarted && s.darkStage !== 2 && s.clock >= s.nextCrosser && s.crossers.length < 2) spawnCrosser(s);
  const comets = activePhase(s, 'comets');
  if (comets && s.clock >= s.nextComet && s.comets.length < (comets.light ? 1 : 2)) spawnComet(s, comets);
}

export function step(s, input) {
  if (!input) input = NO_INPUT;
  s.events = [];
  if (!s.alive) return s;
  s.time += DT; s.tick++;
  if (s.tick === 1) emit(s, { type: 'course', format: s.course.format, ship: s.course.ship, anomalies: s.course.anomalies.slice() });
  const slow = s.timers.slow > 0, fdt = slow ? DT * .6 : DT;
  s.fieldUnits += slow ? 3 : 5; s.clock = s.fieldUnits / 300;
  tickTimers(s);
  directBoss(s);
  directPhases(s);
  s.phase = Math.max(0, s.phase - DT);
  if (s.ward > 0 && (s.ward = Math.max(0, s.ward - DT)) === 0) emit(s, { type: 'ward-end' });
  s.guard = Math.max(0, s.guard - DT);
  // A charging Breaker Shot fires SHOT_CHARGE s after its press, from where the pilot is now.
  if (s.charge > 0 && (s.charge -= DT) < DT / 2) { s.charge = 0; fireShot(s); }
  handleDash(s, input);
  s.energy = Math.min(100, s.energy + DT * s.rules.recharge);
  const prevLane = s.radius, prevR = pilotRadius(s);
  movePilot(s, input);
  if (!s.alive) return s;
  let R = pilotRadius(s);
  updateHeat(s, R);
  if (!s.alive) return s;
  s.comboClock = Math.max(0, s.comboClock - DT);
  if (s.comboClock <= 0 && s.combo > 0) { emit(s, { type: 'combo-lost', combo: s.combo }); s.combo = 0; }
  scoreTime(s);
  spawnAll(s);
  checkPulsar(s, fdt, prevLane);
  const jets = activePhase(s, 'jets');
  if (jets && s.jets && s.alive) updateJets(s, jets);
  const flares = activePhase(s, 'flares');
  if (flares && s.flare && s.alive) updateFlare(s, fdt, flares);
  const before = R;
  R = movePortals(s, fdt, R);
  const sweepFrom = R === before ? prevR : R; // a teleport is not a sweep
  advanceBreach(s, fdt, sweepFrom, R);
  moveObjects(s, fdt, R);
  moveCrossers(s, fdt, sweepFrom, R);
  moveGates(s, fdt, R);
  movePowerups(s, fdt, R);
  moveMines(s, fdt, R);
  moveWells(s, fdt, R);
  moveComets(s, fdt, R);
  if (!s.alive) return s;
  if (s.rules.burst > 0) burstWard(s, R);
  checkBounties(s);
  if (s.course.format === 'sprint' && s.tick >= SPRINT_TICKS) {
    addLump(s, SPRINT_BONUS); s.alive = false; s.cause = 'complete';
    emit(s, { type: 'finish', score: s.score, bonus: SPRINT_BONUS });
  } else if (s.tick >= MAX_TICKS) {
    // The verifier replays at most MAX_TICKS inputs and rejects a run still alive after
    // them, so every flight ends here, as complete and without a bonus.
    s.alive = false; s.cause = 'complete';
    emit(s, { type: 'finish', score: s.score, bonus: 0 });
  }
  return s;
}
