// Isolated display states. Never tick the live simulation, send inputs or start a ticket.
// The flight renderer owns the art, lighting, animation and effect transitions.
import { items, ships, S } from './guide-catalog.mjs';
const clamp = (x) => Math.max(0, Math.min(1, x)),
  ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(x)),
  tau = Math.PI * 2;
export function createPreview(item) {
  const { id: k, group } = item,
    boss = group === 'Boss',
    ship = k.startsWith('ship') ? +k[4] : ['burst', 'armor'].includes(k) ? 2 : 0;
  const white = k === 'whitehole',
    season = group === 'Seasons' ? k : 'classic';
  const r = S.createRun(91000 + items.indexOf(item), 0, {
    ship,
    format: 'endless',
    anomalies: S.ANOMALIES.includes(k) ? [k] : [],
  });
  if (S.PHASE_KINDS.includes(k)) r.specials.push({ id: 1, kind: k, start: 0, end: 12, light: false });
  return function sample(t) {
    const a = 1.04 - 0.52 * t,
      go = ease((t - 0.65) / 1.1);
    let y = 0.793,
      label = '',
      phase = false;
    r.time = t;
    r.clock = t;
    r.tick = Math.floor(t * 60);
    r.objects.length = 0;
    r.charge = 0;
    r.ward = 0;
    r.guard = 0;
    r.shield = 0;
    r.bossRound = 0;
    r.darkDefeatedAt = 0;
    for (const key of S.POWERUPS) if (key !== 'shield') r.timers[key] = 0;
    r.powerups.length = 0;
    let index = 0;
    const rock = (rad = 0.79, ang = a, type = 'rock', size = 0.046, id = ++index) => {
      r.objects.push({ type, id, radius: rad, angle: ang, size, shape: id * 31, spin: t * 0.63 + id });
    };
    if (group === 'Anomalies') {
      if (k === 'heavy' || k === 'light') {
        y = 0.99 - 0.42 * ease(t / (k === 'heavy' ? 1.85 : 2.9)) + 0.3 * ease((t - 2.85) / 1.1);
        label = t < 2.85 ? 'RELEASE' : 'THRUST';
      }
      if (k === 'inverted') {
        y = 0.62 + 0.34 * ease(t / 1.85) - 0.34 * ease((t - 2) / 1.85);
        label = t < 2 ? 'RELEASE  /  CLIMB' : 'HOLD  /  DIVE';
      }
      if (k === 'retro') {
        rock(0.79, a);
        y += 0.18 * go;
        label = 'MIRRORED';
      }
      if (k === 'dense') {
        for (let i = 0; i < 5; i++)
          rock(i % 2 ? 0.63 : 0.94, 0.89 + i * 0.29 - t * 0.63, i % 2 ? 'plasma' : 'rock');
      }
      if (k === 'starved') {
        if (a > 0.09) rock(0.79, a, 'shard', 0.038);
        label = a > 0.09 ? 'NO PASSIVE CHARGE' : '+12 ENERGY';
      }
      if (k === 'hotzone') {
        y = 0.68 + 0.24 * go;
        label = t < 1.21 ? 'HEATING' : 'COOLING';
      }
    }
    if (k === 'depth') {
      y = 0.965 - 0.474 * Math.sin((t * Math.PI) / 4) ** 2;
      label = (1 + 4 * clamp((0.94 - y) / 0.45)).toFixed(2) + '×  DEPTH';
    }
    if (k === 'chain') {
      for (let j = 0; j < 3; j++) rock(0.675, a - 0.53 + j * 0.52, 'rock', 0.04);
      label = 'CHAIN  ' + Math.max(0, Math.floor(t - 0.16)) + '×';
    }
    if (k === 'bounty') {
      if (a > 0.09) rock(0.79, a, 'shard', 0.036);
      label = a > 0.09 ? 'SHARDS  39 / 40' : '40 / 40   COMPLETE';
    }
    if (k === 'orbit' || k === 'heat' || k === 'tide' || k === 'inversion') {
      y = 0.96 - (k === 'heat' ? 0.42 : 0.33) * Math.sin((t * Math.PI) / 4) ** 2;
      label =
        t < 2
          ? k === 'inversion'
            ? 'HOLD  /  DIVE'
            : 'RELEASE  /  DIVE'
          : k === 'inversion'
            ? 'RELEASE  /  CLIMB'
            : 'HOLD  /  CLIMB';
      if (k === 'orbit') {
        for (let i = 0; i < 5; i++) {
          let dt = 0.9 + 0.39 * i - t;
          if (dt > 0.11)
            rock(0.96 - 0.33 * Math.sin(((t + dt) * Math.PI) / 4) ** 2, dt * 0.55, 'shard', 0.027);
        }
        rock(0.89, a);
      }
      if (k === 'heat') {
        let heat = clamp((t - 1.1) * 0.55) - clamp((t - 2.75) * 0.68);
        label = t < 1.1 ? 'DIVE' : t < 2.75 ? 'HEAT RISING' : 'COOLING';
        r.heat = 96 * heat;
      }
      if (k === 'tide') {
        label = t < 2 ? 'GRAVITY  +15%' : 'COUNTER WITH THRUST';
      }
    }
    if (k === 'horizon' || white) {
      y = 0.79 + (white ? 1 : -1) * 0.39 * ease(t / 2.9);
      label = t < 2.13 ? 'DRIFTING' : 'BOUNDARY CROSSED';
      r.alive = t < 2.13;
    }
    if (['rock', 'plasma', 'near', 'razor'].includes(k)) {
      rock(0.79, a, k === 'plasma' ? 'plasma' : 'rock');
      y += k === 'near' ? 0.123 : k === 'razor' ? 0.092 : 0.2 * go;
      if (t > 2.25) label = k === 'near' ? '+1  CLOSE CALL' : k === 'razor' ? '+2  RAZOR' : 'CLEAR';
    }
    if (k === 'crystal' || k === 'ship0' || k === 'ship3') {
      phase = t >= 1.25 && t < (k === 'ship3' ? 4.25 : 2.5);
      if (k === 'ship0' || k === 'ship3' || t < 1.8)
        rock(0.79, a, k === 'crystal' ? 'crystal' : 'rock', 0.055);
      if (k === 'ship3') rock(0.79, a + 0.53, 'plasma');
      label = phase
        ? k === 'crystal' && t > 1.8
          ? 'CRYSTAL  +2'
          : ships[ship].ability.toUpperCase()
        : 'APPROACH';
    }
    if (k === 'ship1') {
      const fire = 1.75;
      let delta = fire - t;
      if (delta > 0) {
        r.charge = delta <= S.SHOT_CHARGE ? delta : 0;
        for (let i = 0; i < 3; i++) {
          let d = 0.18 + i * 0.165;
          rock(
            Math.hypot(0.79, d),
            Math.atan2(d, 0.79) + delta * 0.22,
            ['rock', 'crystal', 'plasma'][i],
            0.038,
            i + 1,
          );
        }
      }
      label = t < 1.25 ? 'AIM' : t < fire ? 'CHARGING' : 'BREAKER SHOT';
    }
    if (ship === 2) {
      let armor = k === 'armor';
      r.shield = +(!armor || t < 1.8);
      r.ward = !armor && t >= 0.8 && t < 1.8 ? 4.8 - t : 0;
      r.guard = t >= 1.8 && t < 2.4 ? 0.6 - (t - 1.8) : 0;
      if (t < 1.8 || armor) {
        rock(0.79, a);
        if (!armor) rock(0.906, a + 0.005, 'plasma', 0.037);
      }
      label =
        t < 1.8 ? (armor ? 'ARMOR' : t < 0.8 ? 'READY' : 'ICE SHIELD') : armor ? 'ARMOR SPENT' : 'ICE BURST';
    }
    if (k === 'asteroids' || group === 'Seasons') {
      let u = (t - 1.15) / 2.35;

      const x = 1.18 - Math.max(0, u) * 2.6;
      r.crossers = [
        {
          id: 99,
          type: 'crosser',
          x,
          y: -0.78 - 0.25 * x,
          targetY: -0.78,
          vx: -1.1,
          vy: 0.275,
          warning: Math.max(0, 1.15 - t),
          age: t,
          size: 0.055,
          spin: -3 * t,
          shape: 3,
        },
      ];
      r.stormStarted = true;
      if (t < 1.15) label = 'INCOMING';
      y += 0.173 * go;
      if (group === 'Seasons') {
        if (k === 'christmas') rock(0.65, a + 0.68, 'rock', 0.057, 5);
        rock(0.65, a, 'rock', 0.065);
        rock(0.65, a + 0.34, 'plasma', 0.055);
      }
    }
    if (k === 'tide') rock(0.49, a);
    if (k === 'pulsar') {
      y = 0.68 + 0.366 * ease((t - 0.5) / 2.45);
      label = 'STAY AHEAD';
    }
    if (k === 'jets') {
      let d = t % 2,
        i = t >= 2;
      r.jets = {
        id: 1,
        shot: +i,
        side: +i,
        mode: d < 1.46 ? 'warn' : 'fire',
        eta: 1.46 - d,
        from: i ? 0.765 : 0.45,
        to: i ? 1.08 : 0.765,
      };
      y = 0.66 + 0.292 * ease(t / 1.15) - 0.292 * ease((t - 2) / 1.18);
      label = d < 1.46 ? 'SWITCH HALVES' : 'JET FIRING';
    }
    if (k === 'flares') {
      r.flare = { id: 1, angle: (a + tau) % tau, from: 0.32, to: 0.832, armed: true, reach: 0.832 };
      y = 0.685 + 0.3 * go;
    }
    if (k === 'wells') {
      r.wells = [{ id: 3, angle: a, radius: 0.745, size: 0.05 }];
      rock(0.58 + 0.066 * go, a + 0.18);
      y += 0.185 * go;
    }
    if (k === 'mines') {
      r.mines = [{ id: 3, angle: a, radius: 0.625 + 0.17 * ease(t / 0.92), size: 0.04, commit: 0.61 }];
      y += 0.194 * ease((t - 1) / 0.75);
      label = t < 0.83 ? 'TRACKING' : t < 2 ? 'LOCKED  /  MOVE' : 'CLEAR';
    }
    if (k === 'rift') {
      r.portals = [0.79, 0.99].map((radius, i) => ({
        id: i + 1,
        radius,
        angle: a,
        size: 0.04,
        exit: i,
        pair: 1,
        used: t >= 1.85,
      }));
      if (t >= 1.85) {
        y = 0.99;
        label = 'LANE JUMP';
      }
    }
    if (k === 'comets') {
      let d = t - 2.18;
      r.comets = [
        {
          id: 2,
          angle: Math.min(2.9, -d * 1.6),
          radius: 0.79,
          size: 0.04,
          hot: d > 0 ? 3.5 - d : 0,
          warning: Math.max(0, 0.37 - t),
        },
      ];
      y += 0.18 * go;
      label = d < 0 ? 'LEAVE THE LANE' : 'HOT WAKE';
    }
    if (k === 'shard' || k === 'resonance') {
      if (t < 1.86) rock(0.793, a, k, 0.046);
      else label = k === 'shard' ? '+5 ENERGY' : 'RESONANCE  +1';
    }
    if (k.startsWith('pu-')) {
      let kind = k.slice(3);
      if (t < 1.83) r.powerups = [{ id: 1, kind, angle: a, size: 0.035, radius: 0.793 }];
      else {
        label = item.name.toUpperCase();
        if (kind === 'shield') r.shield = +(t < 3);
        else r.timers[kind] = (kind === 'slow' ? 5 : 8) + 1.83 - t;
      }
      if (kind === 'magnet') {
        // Mirror moveObjects: shards within one radian approach the pilot at 0.3 radii/s.
        const pull = Math.max(0, t - 1.83) * 0.3;
        for (const [id, offset, lane] of [[2, 0.54, 0.65], [3, 0.94, 1.01]]) {
          const angle = a + offset;
          const radius = lane + Math.sign(y - lane) * Math.min(pull, Math.abs(y - lane));
          if (angle > 0.145) rock(radius, angle, 'shard', 0.028, id);
        }
      }
      if (kind === 'shield') {
        rock(0.79, a + 0.61);
        if (t >= 3) {
          r.guard = Math.max(0, 3.6 - t);
          label = 'HIT BLOCKED';
        }
      }
      if (kind === 'slow') rock(0.59, a + 0.74 + 0.21 * Math.max(0, t - 1.83));
      if (kind === 'double' && t > 1.83 && t < 3) rock(0.79, a + 0.63, 'shard', 0.029);
    }
    if (group === 'Gates') {
      let effect = k.slice(5);
      r.gates = [0.575, 0.793, 1.01].map((radius, i) => ({
        id: i + 1,
        effect:
          i === 1
            ? effect
            : i === 0
              ? effect === 'lens'
                ? 'magnet'
                : 'lens'
              : effect === 'glass'
                ? 'ballast'
                : 'glass',
        trio: 1,
        angle: a,
        radius,
        size: 0.05,
        done: t >= 1.82,
      }));
      if (t >= 1.82) label = item.name.toUpperCase() + '  TAKEN';
    }
    if (group === 'Waves' || k === 'convoy') {
      let f = k.slice(5),
        d = a + 0.36;
      if (f === 'classic') for (let l of [0.57, 0.7, 1.01]) rock(l, a, 'rock', 0.033);
      if (f === 'wallgap' || f === 'doublegap') {
        for (let l = 0.5; l < 1.06; l += 0.085)
          if (Math.abs(l - y) > 0.075 && (f === 'wallgap' || l > 0.655)) rock(l, a, 'rock', 0.034);
        if (f === 'doublegap') rock(0.565, a, 'shard', 0.029);
      }
      if (f === 'checker') {
        for (let l of [0.52, 0.65, 0.93, 1.04]) rock(l, a + 0.12, 'rock', 0.033);
        for (let l of [0.57, 1.02]) rock(l, a - 0.12, 'plasma', 0.037);
      }
      if (k === 'convoy') y = 0.64 + 0.25 * clamp((t - 1.3) / 1.4);
      for (let i = 0; i < 6; i++) {
        let b = d - i * 0.144;
        if (f === 'spiral') rock(0.85 - i * 0.061, b, 'rock', 0.038);
        if (f === 'spiral') y = 0.965 + 0.052 * ease((t - 0.25) / 0.85);
        if (f === 'zigzag') rock(0.79 + (i % 2 ? 1 : -1) * 0.145, b, 'rock', 0.036);
        if (f === 'pincer' && i < 3)
          for (let sign of [-1, 1]) rock(0.79 + sign * (0.13 + i * 0.065), b - 0.18, 'rock', 0.036);
        if (f === 'shardarc' || k === 'convoy') {
          let c = k === 'convoy' ? 0.89 - 0.05 * i : 0.79;
          if (i % 2 === 0) for (let j of [-1, 1]) rock(c + j * 0.14, b, 'rock', 0.036);
          if (b > 0.07) rock(c, b, 'shard', 0.022);
        }
      }
    }
    if (boss) {
      r.darkStage = k === 'inversion' ? 1 : 2;
      r.darkArrivedAt = 0;
      r.breachAt = 45;
      r.time = r.clock = (k === 'inversion' ? 10 : 48) + t;
      r.resonance = k === 'pulse' ? 10 : 4;
      if (k === 'spear') {
        r.attacks = [
          {
            type: 'spear',
            id: 1,
            warning: Math.max(0, 1.24 - t),
            x: 1.4 - (t - 1.24) * 1.55,
            y: -0.79,
            vx: -1.55,
            age: t,
          },
        ];
        y += 0.19 * go;
      }
      if (k === 'claw')
        r.attacks = [0.54, 0.62, 0.96, 1.04].map((radius, id) => ({
          id,
          type: 'claw',
          radius,
          angle: Math.min(1, 1.84 - 0.91 * t),
          warning: Math.max(0, 0.9 - t),
          age: t,
        }));
      if (k === 'breachstorm')
        for (let i = 0; i < 4; i++) if (a + i * 0.28 > 0.07) rock(0.79, a + i * 0.28, 'resonance', 0.049);
      if (k === 'pulse' && t > 1.1) {
        r.darkStage = 3;
        r.darkDefeatedAt = 49.1;
        r.bossRound = 1;
        phase = t < 3.6;
        label = 'BREACH SEALED';
      }
    }
    r.radius = white ? 1.53 - y : y;
    r.phase = phase ? 1 : 0;
    if (k === 'ship1' && t >= 1.75 && t < 2.05) label = 'THREE BEAMS';
    if (k === 'heat') r.heat = Math.min(95, Math.max(0, r.heat));
    r.multiplier = 1 + 4 * clamp((0.94 - r.radius) / 0.45);
    r.energy = phase || r.ward || r.charge || (group === 'Ships' && t >= 1.8) ? 0 : 100;
    const state = S.specialState(r);
    if (k === 'pulsar') state.beam = state.beamLane = 0.45 + 0.54 * clamp(t / 3.5);
    return {
      run: r,
      phase: state,
      season,
      ship,
      label,
      boost: label.includes('CLIMB') || label === 'THRUST',
      boss,
    };
  };
}
