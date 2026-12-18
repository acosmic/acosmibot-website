// Player-facing words for every engine id: formats, anomalies, phases, wave
// formations, gate effects, power-ups, bounties, ships, sectors and weekdays.
// This is the ONE place that names them; course-copy.test.mjs fails if the
// engine exports an id that has no copy here.
//
// Presentation only. Numbers the engine exports (ship stats, bounty targets,
// anomaly bonuses on the course descriptor) are read from the engine or the
// descriptor at runtime, never copied here.
import { createRun, step, pilotRadius, isInverted, GATE_BOONS, GATE_CURSES, SHIPS } from './sim.mjs';

export const FORMAT_COPY = Object.freeze({
  endless: { name: 'Endless', short: 'ENDLESS', rule: 'Survive as long as you can.' },
  sprint: { name: 'Sprint', short: 'SPRINT', rule: 'Three minutes at double pace. Finish for a bonus.' },
  depth: { name: 'Depth', short: 'DEPTH', rule: 'Time scores only at 3× or deeper.' },
  bossrush: { name: 'Boss Rush', short: 'BOSS RUSH', rule: 'Darkn1de arrives at 0:20 and keeps coming back.' },
});

export const ANOMALY_COPY = Object.freeze({
  heavy: { name: 'Heavy Gravity', short: 'Heavy', rule: 'The hole pulls harder.' },
  light: { name: 'Low Gravity', short: 'Light', rule: 'A floatier orbit with slower falls.' },
  retro: { name: 'Retrograde', short: 'Retro', rule: 'The orbit is mirrored. Same rules.' },
  dense: { name: 'Dense Field', short: 'Dense', rule: 'Faster debris in tighter waves.' },
  inverted: { name: 'Inverted Thrust', short: 'Inverted', rule: 'Release to climb. Hold to dive.' },
  starved: { name: 'Starved Core', short: 'Starved', rule: 'Phase Shift charges only from shards.' },
  hotzone: { name: 'Hot Zone', short: 'Hot zone', rule: 'Heat starts further out.' },
  whitehole: { name: 'White Hole', short: 'White hole', rule: 'Gravity pushes outward. The outer edge kills.' },
});

// Banner titles stay upper case: seasonal copy swaps some of them by exact text.
export const PHASE_COPY = Object.freeze({
  convoy: { name: 'DEBRIS FIELD', short: 'Debris field', cue: 'Ride the staircase' },
  tide: { name: 'GRAVITY TIDE', short: 'Gravity tide', cue: 'Gravity surges · hold your orbit' },
  pulsar: { name: 'PULSAR SWEEP', short: 'Pulsar', cue: 'Stay ahead of the ring' },
  flares: { name: 'STELLAR FLARES', short: 'Flares', cue: 'Stay beyond the marked reach' },
  jets: { name: 'POLAR JETS', short: 'Jets', cue: 'Switch halves before each jet fires' },
  wells: { name: 'GRAVITY WELL', short: 'Gravity well', cue: 'Keep clear of its lane · it pulls' },
  rift: { name: 'RIFT', short: 'Rift', cue: 'Touch a portal to jump lanes' },
  comets: { name: 'COMET RUN', short: 'Comets', cue: 'Leave the warned lane early' },
  mines: { name: 'MINEFIELD', short: 'Mines', cue: 'Shake the mines with a late move' },
});
// Kinds that specialState() reports besides the phase deck.
export const STAGE_COPY = Object.freeze({
  orbit: { name: 'OPEN ORBIT', short: 'Open orbit' },
  asteroids: { name: 'ASTEROID STORM', short: 'Asteroid storm' },
  inversion: { name: 'INVERSION', short: 'Inversion' },
  breachstorm: { name: 'BREACHSTORM', short: 'Breachstorm' },
});

export const FORMATION_COPY = Object.freeze({
  classic: { name: 'Classic' }, wallgap: { name: 'Wall and gap' }, doublegap: { name: 'Double gap' },
  spiral: { name: 'Spiral' }, zigzag: { name: 'Zigzag' }, pincer: { name: 'Pincer' },
  shardarc: { name: 'Shard arc' }, checker: { name: 'Checkerboard' },
});

// Every gate label is the effect's name plus exactly five words (tested).
export const GATE_COPY = Object.freeze({
  magnet: { name: 'Magnet', blurb: 'Shards drift toward your ship' },
  shield: { name: 'Shield', blurb: 'A shield that recharges itself' },
  overcharge: { name: 'Overcharge', blurb: 'Phase Shift recharges much faster' },
  coolant: { name: 'Coolant', blurb: 'Heat builds up more slowly' },
  longchain: { name: 'Long Chain', blurb: 'Combos stay alive for longer' },
  lens: { name: 'Lens', blurb: 'Close calls count from further' },
  glass: { name: 'Glass Hull', blurb: 'Overheat sooner for more points' },
  overdrive: { name: 'Overdrive', blurb: 'Faster field for more points' },
  blinddive: { name: 'Blind Dive', blurb: 'Hazards appear closer, more points' },
  ballast: { name: 'Ballast', blurb: 'Heavier fall for more points' },
});
export const gateKind = id => GATE_CURSES.includes(id) ? 'curse' : 'boon';

export const POWERUP_COPY = Object.freeze({
  magnet: { name: 'Magnet', short: 'Magnet', rule: 'Pulls shards in' },
  shield: { name: 'Shield', short: 'Shield', rule: 'Blocks one hit' },
  slow: { name: 'Slow Time', short: 'Slow', rule: 'The field slows down' },
  double: { name: 'Double Score', short: '2× score', rule: 'Doubles running score' },
});

export const BOUNTY_COPY = Object.freeze({
  chain: { name: 'Chain', goal: t => `Reach a ${t}× chain` },
  shards: { name: 'Shards', goal: t => `Collect ${t} shards` },
  close: { name: 'Close calls', goal: t => `Make ${t} close calls` },
  survive: { name: 'Survive', goal: t => `Survive ${clock(t)}` },
  deep: { name: 'Deep time', goal: t => `Spend ${t} s at 4× or deeper` },
  phase: { name: 'Phase through', goal: t => `Phase through ${t} hazards` },
});

export const SHIP_COPY = Object.freeze([
  { name: 'Wayfarer', personality: 'The original. Balanced and honest.' },
  { name: 'Kestrel', personality: 'Quick and eager. Runs hot.' },
  { name: 'Glacier', personality: 'Cool hull, heavy hands.' },
  { name: 'Wraith', personality: 'Lives inside its Phase Shift.' },
]);

// Sector looks (course.sector 0..7). Matches the classic names in sectors.mjs (tested).
export const SECTOR_NAMES = Object.freeze(['Amber Classic', 'Blue Quasar', 'Red Giant', 'Emerald Nebula',
  'Violet Magnetar', 'White Gold', 'Deep Teal', 'Crimson and Ice']);
export const WEEKDAYS = Object.freeze(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);

// ---- formatting helpers ------------------------------------------------------
export function clock(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
export const percent = fraction => `+${Math.round((Number(fraction) || 0) * 100)}%`;
export const points = n => Math.floor(Number(n) || 0).toLocaleString('en-US');

// The two ways a flight ends with cause 'complete': a sprint reaching 3:00 (with
// its finish bonus), or any other flight reaching the ten-minute flight limit
// (no bonus: surviving the whole flight is the achievement).
export const finishKind = run => run?.course?.format === 'sprint' ? 'sprint' : 'limit';
export const FINISH_COPY = Object.freeze({
  sprint: {
    heading: 'SPRINT COMPLETE',
    toast: bonus => `SPRINT COMPLETE · +${points(bonus)}`,
    announce: bonus => `Sprint complete. Finish bonus ${points(bonus)} points.`,
    text: 'Three minutes flown to the end.',
  },
  limit: {
    heading: 'TEN MINUTES FLOWN',
    toast: () => 'TEN MINUTES · FLIGHT COMPLETE',
    announce: () => 'Ten minutes flown. You reached the flight limit.',
    text: 'You reached the flight limit: ten minutes in orbit, the longest flight there is.',
  },
});
export const shipName = id => SHIP_COPY[id]?.name ?? 'Unknown ship';
export const sectorName = id => SECTOR_NAMES[id] ?? SECTOR_NAMES[0];
export const phaseName = kind => (PHASE_COPY[kind] ?? STAGE_COPY[kind])?.name ?? 'NEW PHASE';

// Per-anomaly score bonus as a fraction. Read from the engine by building a one-
// anomaly course, so the copy never drifts from the engine's tuning.
const anomalyBonusCache = new Map();
export function anomalyBonus(id) {
  if (!anomalyBonusCache.has(id)) anomalyBonusCache.set(id, createRun(1, 0, { anomalies: [id] }).course.scoreBonus);
  return anomalyBonusCache.get(id);
}

// Curse score bonuses are internal to the engine; measure them once by flying a
// throwaway run through a gate of that curse (presentation only, never the live run).
const curseBonusCache = new Map();
export function curseBonus(id) {
  if (!GATE_CURSES.includes(id)) return 0;
  if (!curseBonusCache.has(id)) {
    const s = createRun(1, 0, { anomalies: [] }), before = s.rules.scoreScale;
    s.gates.push({ id: 999999, trio: 0, effect: id, radius: pilotRadius(s), angle: .01, speed: 0, size: .05, done: false });
    step(s, {});
    curseBonusCache.set(id, Math.round((s.rules.scoreScale - before) * 1000) / 1000);
  }
  return curseBonusCache.get(id);
}

// "ANOMALY · HEAVY GRAVITY  +12% SCORE"
export function anomalyLine(id) {
  const bonus = anomalyBonus(id);
  return `${ANOMALY_COPY[id]?.name ?? id}${bonus > 0 ? ` ${percent(bonus)} score` : ''}`;
}

export function bountyGoal(b) { return BOUNTY_COPY[b.id]?.goal(b.target) ?? `Bounty ${b.target}`; }

// The value a bounty counts, mirrored from the engine's own rule (state fields only).
export function bountyValue(run, id) {
  return id === 'chain' ? run.maxCombo : id === 'shards' ? run.shards : id === 'close' ? run.nearMisses
    : id === 'survive' ? run.time : id === 'deep' ? run.deepTime : run.phaseThroughs;
}
export function bountyProgress(run, b) {
  const raw = Number(bountyValue(run, b.id)) || 0, value = b.done ? b.target : Math.min(b.target, raw);
  const label = b.id === 'survive' ? `${clock(value)}/${clock(b.target)}`
    : b.id === 'deep' ? `${Math.floor(value)}/${b.target} s` : `${Math.floor(value)}/${b.target}`;
  return { value, fraction: b.target > 0 ? Math.min(1, value / b.target) : 1, label, done: !!b.done };
}

// Ship stat bars, normalised across the engine's SHIPS table. Higher is better on
// every bar (heat is inverted into cooling). Bars run 0.3..1 so none looks empty.
export const SHIP_STATS = Object.freeze([
  { key: 'thrust', label: 'Thrust', value: s => s.thrust },
  { key: 'speed', label: 'Top speed', value: s => s.vmax },
  { key: 'cooling', label: 'Cooling', value: s => 1 / s.heat },
  { key: 'shift', label: 'Phase Shift', value: s => s.dash * s.recharge },
]);
export function shipBars(id) {
  return SHIP_STATS.map(stat => {
    const values = SHIPS.map(stat.value), min = Math.min(...values), max = Math.max(...values);
    const v = stat.value(SHIPS[id]);
    return { key: stat.key, label: stat.label, fraction: max > min ? .3 + .7 * (v - min) / (max - min) : 1 };
  });
}

// Which way is "safe" on screen. Under the white hole, gravity pushes outward and
// thrust moves the pilot inward; inversion swaps which input thrusts.
export function controlCopy(run) {
  const white = !!run?.rules?.whitehole, inverted = run?.rules ? isInverted(run) : false;
  const safe = white ? 'inward' : 'outward', fall = white ? 'outward' : 'inward';
  const thrust = inverted ? 'Release' : 'Hold', coast = inverted ? 'Hold' : 'Release';
  return {
    white, inverted, safe, fall,
    holdTitle: inverted ? 'HOLD TO DIVE' : 'HOLD TO BOOST',
    holdHint: inverted ? `Release to climb ${safe}` : `Release to ${white ? 'drift outward' : 'dive inward'}`,
    tip: inverted ? 'SPACE / W / ↑ · HOLD TO DIVE' : 'SPACE / W / ↑ · HOLD TO BOOST',
    armed: inverted ? `Controls inverted. ${thrust} to climb ${safe}.` : white ? 'White hole: release to drift out, boost to move in.' : 'Release to dive. Boost to climb.',
    coolHint: inverted ? `Release boost to move ${safe} and cool down` : `Getting hot — boost ${safe} to cool down`,
    critical: inverted ? 'HEAT CRITICAL — RELEASE TO COOL' : `HEAT CRITICAL — BOOST ${white ? 'IN' : 'OUT'} TO COOL`,
    // The short tag under an overheating ship (both renderers).
    coolTag: inverted ? 'RELEASE TO COOL' : white ? 'BOOST IN TO COOL' : 'BOOST TO COOL',
    canvasLabel: `Flight area. Hold Space, W, Arrow Up, or hold the flight area to ${inverted ? 'dive' : 'boost'} ${inverted ? fall : safe}. ${coast} to move ${inverted ? safe : fall}. Shift activates Phase Shift.`,
    // Same length as the default so the telemetry panel never wraps.
    zone: white ? 'Outer Score' : 'Orbit Score',
  };
}

// Phase banner cue line. Directional cues follow the white hole.
export function phaseCueLine(state, run) {
  const { safe } = controlCopy(run);
  if (state.beam !== null && state.beam !== undefined) return `Move ${safe} ahead of the ring`;
  if (state.gravity > 1) return 'Strong pull · +15% gravity';
  if (state.kinds.length > 1) return 'Double pressure';
  return PHASE_COPY[state.kind]?.cue ?? 'Stay sharp';
}

// The short upper-case cue drawn inside the hole under the phase name (both renderers).
// Directional words follow the white hole: outward is the danger side there.
export function phaseTag(state, run) {
  const { white } = controlCopy(run);
  if (state.beam !== null && state.beam !== undefined) return white ? 'MOVE INWARD' : 'CLIMB OUTWARD';
  if (state.gravity > 1) return 'STRONG PULL +15%';
  if (state.kinds.length > 1) return 'DOUBLE PRESSURE';
  if (state.kind === 'convoy') return 'RIDE THE STAIRCASE';
  return 'NORMAL PULL';
}

// Words drawn on the lanes and the hole's rim (both renderers).
export const LANE_COPY = Object.freeze({
  title: { black: 'EVENT HORIZON', white: 'WHITE HOLE' },
  hot: 'HOT ORBIT · HIGH SCORE',
  deadly: 'DEADLY EDGE',
  safe: 'SAFE WALL',
});
