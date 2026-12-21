// What the player sees, hears and feels for each v13 engine event. Pure: given an
// event and the run it came from, return a feedback description; game.mjs applies
// it with its existing toast, burst, juice, sound and haptic helpers. Keeping the
// mapping here keeps game.mjs small and lets tests check every event has feedback.
import { GATE_COPY, POWERUP_COPY, BOUNTY_COPY, gateKind, curseBonus, percent, points, controlCopy, FINISH_COPY, finishKind, abilityName } from './course-copy.mjs';

// Every v13 event this module answers (the v12 events stay in game.mjs).
export const COURSE_EVENTS = Object.freeze(['course', 'gate-offer', 'gate-pass', 'gate-miss', 'powerup', 'powerup-end',
  'shield-break', 'crystal', 'portal', 'mine-near', 'flare-warn', 'jet-warn', 'comet', 'bounty', 'boss-defeated', 'finish',
  'shot-charge', 'shot', 'shatter', 'ward', 'ward-break', 'burst', 'ward-end']);

// Haptic patterns (ms). Short for pickups, longer and patterned for rewards.
const HAPTIC = { pickup: 18, boon: [20, 30, 20], curse: [50], shield: [40, 30, 40], portal: [15, 20, 15], bounty: [30, 30, 60], boss: [40, 30, 40, 30, 120], finish: [40, 40, 40, 40, 200],
  charge: 12, shot: [10, 20, 45], ward: [15, 20, 15], burst: [30, 20, 60] };
// Particle and flash colours (presentation only).
export const COLORS = { boon: '#8ff7ff', curse: '#ff7a8a', powerup: '#ffe08a', shield: '#9fd8ff', crystal: '#d9b8ff', portal: '#b48cff', bounty: '#ffd76a', finish: '#ffe7a3' };

// Geometric inner/outer half for a jet warning (the engine's side is in lanes).
export function jetHalf(e, run) {
  const laneInner = e.side === 0;
  return (run?.rules?.whitehole ? !laneInner : laneInner) ? 'inner' : 'outer';
}

const MAX_SHATTER_SOUNDS = 6;
// Which shatter of this tick an event is (0 for the first): each cracks a little later and higher.
function shatterIndex(e, run) {
  let n = 0;
  for (const other of run?.events ?? []) { if (other === e) return n; if (other.type === 'shatter') n++; }
  return 0;
}
const shipAbility = run => abilityName(run?.course?.ship ?? 0);

// Returns {toast, sound, haptic, juice, burst, announce, feed, pop} (all optional).
//   toast:    {text, seconds}            short on-screen line
//   sound:    [name, options]            audio.mjs effect
//   haptic:   pattern                    pilot only, never spectators
//   juice:    {trauma, flash, color, chroma, zoom, speedLines, shock}
//   burst:    {at:'pilot'|{radius,angle}, color, count, ring}
//   announce: text                       one polite live-region line (rare events only)
//   feed:     {type:'offer'|'pass'|'miss', ...} for the gate panel
export function eventFeedback(e, run) {
  switch (e.type) {
    case 'course': return {};
    case 'gate-offer': {
      const gates = e.effects.map((effect, i) => ({ effect, radius: e.radii[i], kind: gateKind(effect) }));
      const names = gates.map(g => GATE_COPY[g.effect]?.name ?? g.effect).join(', ');
      return { sound: ['gateOffer'], feed: { type: 'offer', trio: e.trio, gates }, announce: `Gates ahead: ${names}. Fly through one to keep it for this run.` };
    }
    case 'gate-pass': {
      const kind = gateKind(e.effect), name = (GATE_COPY[e.effect]?.name ?? e.effect).toUpperCase();
      const text = kind === 'curse' ? `CURSE · ${name} · ${percent(curseBonus(e.effect))} SCORE` : `${name}${e.level > 1 ? ` · LEVEL ${e.level}` : ''}`;
      return {
        toast: { text, seconds: 1.8 }, sound: [kind === 'curse' ? 'gateCurse' : 'gateBoon'], haptic: HAPTIC[kind],
        juice: { flash: .22, color: kind === 'curse' ? [1, .45, .5] : [.55, 1, 1], chroma: .5, trauma: .12 },
        burst: { at: 'pilot', color: COLORS[kind], count: 26, ring: 120 },
        feed: { type: 'pass', trio: e.trio, effect: e.effect }, announce: `${kind === 'curse' ? 'Curse' : 'Gate'} taken: ${GATE_COPY[e.effect]?.name ?? e.effect}.`,
      };
    }
    case 'gate-miss': return { toast: { text: 'GATES PASSED BY', seconds: 1.1 }, sound: ['gateMiss'], feed: { type: 'miss', trio: e.trio } };
    case 'powerup': {
      const copy = POWERUP_COPY[e.kind];
      return {
        toast: { text: `${(copy?.name ?? e.kind).toUpperCase()} · ${copy?.rule ?? ''}`, seconds: 1.6 }, sound: ['powerup', { kind: e.kind }], haptic: HAPTIC.pickup,
        juice: { flash: .15, color: [1, .9, .55], speedLines: e.kind === 'slow' ? 0 : .5 }, burst: { at: { radius: e.radius, angle: e.angle }, color: COLORS.powerup, count: 18, ring: 90 },
      };
    }
    case 'powerup-end': return { toast: { text: `${(POWERUP_COPY[e.kind]?.name ?? e.kind).toUpperCase()} ENDED`, seconds: 1 }, sound: ['powerupEnd'] };
    case 'shield-break': return {
      toast: { text: 'SHIELD BROKEN', seconds: 1.4 }, sound: ['shieldBreak'], haptic: HAPTIC.shield,
      juice: { flash: .35, color: [.6, .85, 1], chroma: .9, trauma: .35, shock: 1 }, burst: { at: 'pilot', color: COLORS.shield, count: 34, ring: 160 },
    };
    // Ship abilities. The beam, the shattered hazards and the shield are drawn by the
    // renderers from the run state (ability-fx.mjs), so spectators see them too; these
    // add the words, sounds and feel for the pilot.
    // The press: a rising whine while it charges (the shot follows e.seconds later).
    case 'shot-charge': return { sound: ['shotCharge', { seconds: e.seconds }], haptic: HAPTIC.charge };
    case 'shot': return {
      toast: { text: `${shipAbility(run).toUpperCase()}${e.hits > 0 ? ` · ${e.hits} SHATTERED` : ''}`, seconds: .9 }, sound: ['shot'], haptic: HAPTIC.shot,
      juice: { flash: .22, color: [1, .74, .42], chroma: .6, trauma: .22, speedLines: .5 },
    };
    // A long shot can shatter many at once: the first few crack one after another, the rest only shake.
    case 'shatter': { const index = shatterIndex(e, run); return index < MAX_SHATTER_SOUNDS ? { sound: ['shatter', { index }], juice: { trauma: .06 } } : { juice: { trauma: .03 } }; }
    case 'ward': return {
      toast: { text: `${shipAbility(run).toUpperCase()} UP · BLOCKS ONE HIT`, seconds: 1.2 }, sound: ['wardUp'], haptic: HAPTIC.ward,
      juice: { flash: .14, color: [.75, .92, 1], chroma: .3 },
    };
    // A ward that bursts says so in the burst's own toast (same tick), so the break is silent.
    case 'ward-break': return (run?.rules?.burst ?? 0) > 0 ? { sound: ['wardBreak'], haptic: HAPTIC.shield } : {
      toast: { text: `${shipAbility(run).toUpperCase()} BROKEN · HIT BLOCKED`, seconds: 1.3 }, sound: ['wardBreak'], haptic: HAPTIC.shield,
      juice: { flash: .3, color: [.75, .92, 1], chroma: .8, trauma: .3, shock: .9 },
    };
    case 'burst': return {
      toast: { text: `ICE BURST · ${e.hits > 0 ? `${e.hits} SHATTERED` : 'HIT BLOCKED'}`, seconds: 1.3 }, sound: ['iceBurst', { hits: e.hits }], haptic: HAPTIC.burst,
      juice: { flash: .4, color: [.8, .94, 1], chroma: .9, trauma: .38, shock: 1 },
    };
    case 'ward-end': return { toast: { text: `${shipAbility(run).toUpperCase()} FADED`, seconds: .9 }, sound: ['wardEnd'] };
    case 'crystal': return {
      toast: { text: 'CRYSTAL SHATTERED · +2 CHAIN', seconds: 1 }, sound: ['crystal', { combo: e.combo }], haptic: HAPTIC.pickup,
      juice: { chroma: .5, flash: .1, color: [.85, .7, 1] }, burst: { at: { radius: e.radius, angle: e.angle }, color: COLORS.crystal, count: 22, ring: 70 },
    };
    case 'portal': return {
      toast: { text: 'RIFT JUMP', seconds: .9 }, sound: ['portal'], haptic: HAPTIC.portal,
      juice: { flash: .25, color: [.7, .55, 1], chroma: .8, zoom: .02, shock: .7 }, burst: { at: 'pilot', color: COLORS.portal, count: 24, ring: 110 },
    };
    case 'mine-near': return { sound: ['mineNear'] };
    // A flare announces each pass; only the first pass of a flare gets words.
    case 'flare-warn': return { sound: ['flareWarn'], toast: e.pass <= 1 ? { text: `FLARE · MOVE ${controlCopy(run).safe.toUpperCase()} PAST THE MARK`, seconds: 1.4 } : undefined };
    case 'jet-warn': {
      const half = jetHalf(e, run);
      return { sound: ['jetWarn', { side: half === 'outer' ? 1 : 0 }], toast: { text: `JET · ${half.toUpperCase()} HALF FIRES`, seconds: 1.1 } };
    }
    case 'comet': return { sound: ['cometWarn'], toast: { text: 'COMET INCOMING · CHANGE LANE', seconds: 1.3 } };
    case 'bounty': {
      const name = (BOUNTY_COPY[e.id]?.name ?? e.id).toUpperCase();
      return {
        toast: { text: `BOUNTY · ${name} · +${points(e.reward)}`, seconds: 2.2 }, sound: ['bounty'], haptic: HAPTIC.bounty,
        juice: { flash: .2, color: [1, .9, .5], zoom: .02, speedLines: .6 }, burst: { at: 'pilot', color: COLORS.bounty, count: 30, ring: 130 },
        pop: e.id, announce: `Bounty complete: ${BOUNTY_COPY[e.id]?.name ?? e.id}, plus ${points(e.reward)} points.`,
      };
    }
    case 'boss-defeated': {
      const rush = run?.course?.format === 'bossrush';
      return {
        toast: { text: rush ? `ROUND ${e.round} CLEARED · +${points(e.bonus)} · HE WILL RETURN` : `DARKN1DE DEFEATED · +${points(e.bonus)}`, seconds: 2.6 },
        sound: ['bossBonus'], haptic: HAPTIC.boss, announce: rush ? `Round ${e.round} cleared. Plus ${points(e.bonus)} points.` : `Darkn1de defeated. Plus ${points(e.bonus)} points.`,
      };
    }
    case 'finish': return {
      toast: { text: FINISH_COPY[finishKind(run)].toast(e.bonus), seconds: 2.4 }, announce: FINISH_COPY[finishKind(run)].announce(e.bonus),
      sound: ['finish'], haptic: HAPTIC.finish,
      juice: { flash: .45, color: [1, .92, .65], zoom: .04, speedLines: 1, shock: 1.3 }, burst: { at: 'pilot', color: COLORS.finish, count: 60, ring: 260 },
    };
    default: return null;
  }
}

// What happened in a flight, for the results screen. Fed by live events only, so the
// crash replay (which re-simulates) must not call it.
export function createFlightLog() { return { gates: [], powerups: {}, bounties: [], bosses: 0, finishBonus: 0, crystals: 0, portals: 0 }; }
export function logEvent(log, e) {
  if (e.type === 'gate-pass') log.gates.push(e.effect);
  if (e.type === 'powerup') log.powerups[e.kind] = (log.powerups[e.kind] ?? 0) + 1;
  if (e.type === 'bounty') log.bounties.push(e.id);
  if (e.type === 'boss-defeated') log.bosses = e.round;
  if (e.type === 'finish') log.finishBonus = e.bonus;
  if (e.type === 'crystal') log.crystals++;
  if (e.type === 'portal') log.portals++;
  return log;
}
