// Canvas 2D fallback for the v13 course (used when WebGL is unavailable). Simple, fair
// and readable rather than pretty: the same danger regions as the WebGL layer
// (course-geometry.mjs), the mirrored and white-hole layouts, and every telegraph.
//
// game.mjs calls:
//   beginCanvasWorld(ctx, g, run, mode)  at the start of the world pass (in blackHole());
//                                         mirrors the world for retro courses. It does not
//                                         save(): the frame's own save/restore brackets it.
//   drawCourseLanes(ctx, g, look)        right after the hole art (replaces its lane layer)
//   drawCourseCanvas(ctx, g, run, mode, t, reduced)   after the objects, before the ship
// Text drawn while the world is mirrored stays upright (installUprightText).
import { ENGINE, courseLook, laneMarks, screenAngle, polarPoint, polarDistance, flareRegion, jetRegion,
  hotLaneRegion, flareEta, cometEta, wellPull, bentByWell, drawRadius, magnetReach, mirrorAlign, runKey } from './course-geometry.mjs';
import { LANE_COPY } from './course-copy.mjs';
import { TONES, gateTone, drawGate, drawPowerUp, drawMine, drawMineHalo, drawGravityWell, drawPortal, drawCometHead } from './entity-art.mjs';
import { createAbilityMemo, trackAbilities, chargeView, shotView, shatterAge, wardView, laneOffset, SHOT_BAND, SHOT_LANE, SHOT_LANES } from './ability-fx.mjs';

const TAU = Math.PI * 2;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const EMPTY = [];
const list = value => Array.isArray(value) ? value : EMPTY;

// Wraps ctx.fillText once: when the current transform is mirrored (a < 0), each string
// is drawn un-mirrored at its mirrored anchor, with left/right alignment swapped so it
// stays on the same side of what it labels.
export function installUprightText(ctx) {
  if (ctx.__uprightText) return;
  const raw = ctx.fillText;
  ctx.fillText = function fillText(value, x, y, maxWidth) {
    if (this.getTransform().a >= 0) return maxWidth === undefined ? raw.call(this, value, x, y) : raw.call(this, value, x, y, maxWidth);
    this.save(); this.translate(x, y); this.scale(-1, 1);
    this.textAlign = mirrorAlign(this.textAlign, true);
    if (maxWidth === undefined) raw.call(this, value, 0, 0); else raw.call(this, value, 0, 0, maxWidth);
    this.restore();
  };
  ctx.__uprightText = true;
}

export function beginCanvasWorld(ctx, g, run, mode, lobbyCourse = null, lobby = undefined) {
  installUprightText(ctx);
  const look = courseLook(run, mode, lobbyCourse, lobby);
  if (look.mirror) { ctx.translate(2 * g.cx, 0); ctx.scale(-1, 1); }
  return look;
}

// The lane layer: heat zone, multiplier thresholds, deadly edge and safe wall.
export function drawCourseLanes(ctx, g, look, { arc = true } = {}) {
  const marks = laneMarks(look), { cx, cy, r } = g;
  ctx.save(); ctx.translate(cx, cy);
  const [h0, h1] = marks.heat;
  ctx.fillStyle = marks.whitehole ? '#ff613414' : '#ff613409';
  ctx.beginPath(); ctx.arc(0, 0, h1 * r, 0, TAU); ctx.arc(0, 0, h0 * r, 0, TAU, true); ctx.fill();
  ctx.lineWidth = 1;
  ctx.setLineDash([1.5, 9]); ctx.strokeStyle = '#ffd9b02a';
  for (const band of marks.bands) { ctx.beginPath(); ctx.arc(0, 0, band.radius * r, 0, TAU); ctx.stroke(); }
  ctx.setLineDash([3, 12]); ctx.strokeStyle = '#ffb2794d';
  ctx.beginPath(); ctx.arc(0, 0, marks.heatEdge * r, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
  if (!marks.whitehole) {
    ctx.strokeStyle = '#ff92655f'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(0, 0, marks.deadly * r, 0, TAU); ctx.stroke();
    ctx.strokeStyle = '#8bd9ff35'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, marks.safe * r, 0, TAU); ctx.stroke();
  } else {
    const edge = marks.deadly * r;
    ctx.strokeStyle = '#ff5a3c33'; ctx.lineWidth = 9; ctx.beginPath(); ctx.arc(0, 0, edge + 4, 0, TAU); ctx.stroke();
    ctx.strokeStyle = '#ff6a48e6'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.arc(0, 0, edge, 0, TAU); ctx.stroke();
    const teeth = Math.round(TAU * edge / 26), depth = Math.max(4, r * .014);
    ctx.fillStyle = '#ff7a5abf'; ctx.beginPath();
    for (let i = 0; i < teeth; i++) {
      const a = i * TAU / teeth, w = TAU / teeth * .28;
      ctx.moveTo(Math.cos(a - w) * edge, Math.sin(a - w) * edge); ctx.lineTo(Math.cos(a) * (edge + depth), Math.sin(a) * (edge + depth));
      ctx.lineTo(Math.cos(a + w) * edge, Math.sin(a + w) * edge); ctx.closePath();
    }
    ctx.fill();
    ctx.strokeStyle = '#a9e6ff99'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.arc(0, 0, marks.safe * r, 0, TAU); ctx.stroke();
  }
  ctx.restore();
  // Labels (upright even when the world is mirrored).
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const label = (value, radius, angle, color, size, weight = 600) => {
    const p = polarPoint(g, radius, angle);
    ctx.fillStyle = color; ctx.font = `${weight} ${size}px system-ui`; ctx.fillText(value, p.x, p.y);
  };
  const small = Math.max(9, Math.min(12, r * .026));
  ctx.fillStyle = marks.whitehole ? '#e6f4ff' : '#d6b8bb'; ctx.font = `600 ${Math.max(9, r * .028)}px system-ui`;
  // The rim title gives way while Darkn1de fills the hole (phases-fx.mjs holeTextLayout).
  if (arc) ctx.fillText(marks.whitehole ? LANE_COPY.title.white : LANE_COPY.title.black, cx, cy - r * .30);
  if (!marks.whitehole) {
    ctx.fillStyle = '#ffcca9'; ctx.font = `500 ${Math.max(9, r * .025)}px system-ui`; ctx.fillText(LANE_COPY.hot, cx, cy + (marks.heat[0] + marks.heat[1]) / 2 * r);
  } else {
    label(LANE_COPY.hot, (marks.heat[0] + marks.heat[1]) / 2, .78, '#ffcca9', small);
    label(LANE_COPY.deadly, marks.deadly + .05, -.78, '#ff9c84', Math.max(10, Math.min(13, r * .028)), 700);
    label(LANE_COPY.safe, marks.safe + .045, -.9, '#bfe9ff', small);
  }
  for (const band of marks.bands) label(`×${band.multiplier}`, band.radius, -.5, '#ffd9b099', Math.max(9, Math.min(11, r * .024)), 700);
  ctx.restore();
}

// Small per-run memory so a taken gate can flash (spectator snapshots carry no events).
let memo = null;
function memoFor(run) {
  const key = runKey(run);
  if (!memo || memo.key !== key || run.tick < memo.tick) memo = { key, tick: run.tick, gates: new Map(), timers: {}, ability: createAbilityMemo() };
  memo.tick = run.tick;
  return memo;
}
function annular(ctx, cx, cy, r0, r1, a0, a1) {
  ctx.beginPath(); ctx.arc(cx, cy, r1, a0, a1); ctx.arc(cx, cy, r0, a1, a0, true); ctx.closePath();
}
function at(ctx, p, draw) { ctx.save(); ctx.translate(p.x, p.y); draw(); ctx.restore(); }

export function drawCourseCanvas(ctx, g, run, mode, t, reduced) {
  if (mode === 'intro' || !run) return;
  const { cx, cy, r } = g, Rp = drawRadius(run, mode), m = memoFor(run);
  const blink = reduced ? 1 : .65 + .35 * Math.sin(t * 12);
  ctx.save();

  // Flare cone: faint stub when unarmed; armed it shows its reach and the danger zone.
  const flare = flareRegion(run.flare ?? null);
  if (flare) {
    const close = clamp(1 - (flareEta(run.flare) ?? 9) / 1.6, 0, 1), show = flare.lethal;
    annular(ctx, cx, cy, Math.max(.34, show ? flare.from : .34) * r, Math.max(.36, show ? flare.to : .44) * r,
      screenAngle(flare.angle - flare.half), screenAngle(flare.angle + flare.half));
    ctx.fillStyle = `rgba(255,160,80,${show ? .15 + .3 * close : .12})`; ctx.fill();
    if (show) {
      const lo = Math.max(flare.from, ENGINE.LANE_MIN - .03), hi = Math.min(flare.to, ENGINE.LANE_MAX + .03);
      if (hi > lo) {
        annular(ctx, cx, cy, lo * r, hi * r, screenAngle(-flare.half), screenAngle(flare.half));
        ctx.fillStyle = `rgba(255,90,60,${.1 + .25 * close})`; ctx.fill();
        ctx.strokeStyle = `rgba(255,224,176,${.6 + .4 * close})`; ctx.lineWidth = 2.5;
        const edge = flare.from > .5 ? flare.from : flare.to;
        ctx.beginPath(); ctx.arc(cx, cy, edge * r, screenAngle(-flare.half - .12), screenAngle(flare.half + .12)); ctx.stroke();
      }
    }
  }
  // Jets: hatched-looking band during the warning, solid when firing.
  const jet = jetRegion(run.jets ?? null);
  if (jet) {
    const lo = Math.max(jet.from, ENGINE.LANE_MIN - .03), hi = Math.min(jet.to, ENGINE.LANE_MAX + .03);
    annular(ctx, cx, cy, lo * r, hi * r, screenAngle(-.17), screenAngle(.17));
    if (jet.mode === 'warn') {
      ctx.fillStyle = 'rgba(255,90,60,.18)'; ctx.fill();
      ctx.setLineDash([6, 5]); ctx.strokeStyle = `rgba(255,138,61,${blink})`; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
    } else { ctx.fillStyle = 'rgba(255,240,208,.75)'; ctx.fill(); }
  }
  // Comets: lane brackets and countdown while incoming; head; hot band.
  for (const c of list(run.comets)) {
    const radius = c.radius * r, half = ENGINE.HOT_HALF * r, hot = hotLaneRegion(c);
    if (c.angle > 0) {
      annular(ctx, cx, cy, radius - half, radius + half, screenAngle(-.2), screenAngle(.2));
      ctx.fillStyle = 'rgba(255,138,61,.16)'; ctx.fill();
      ctx.strokeStyle = `rgba(255,138,61,${.9 * blink})`; ctx.lineWidth = 2; ctx.stroke();
      const total = ENGINE.COMET_ANGLE / ENGINE.COMET_SPEED + 1.2, p = polarPoint(g, c.radius, .24);
      ctx.strokeStyle = '#fff2c8'; ctx.lineWidth = 3; ctx.beginPath();
      ctx.arc(p.x, p.y, r * .03, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(cometEta(c) / total, 0, 1)); ctx.stroke();
    }
    if (!(c.warning > 0)) {
      const end = Math.max(c.angle, -1.4), start = Math.min(ENGINE.COMET_ANGLE, end + 3);
      ctx.strokeStyle = `rgba(255,138,61,${hot ? .25 + .45 * hot.heat : .18})`; ctx.lineWidth = half * 2;
      ctx.beginPath(); ctx.arc(cx, cy, radius, screenAngle(end), screenAngle(start)); ctx.stroke();
      if (c.angle > -1.2) at(ctx, polarPoint(g, c.radius, c.angle), () => {
        ctx.rotate(Math.atan2(-Math.sin(c.angle), -Math.cos(c.angle))); drawCometHead(ctx, c.size * r * 4);
      });
    }
    if (hot) {
      ctx.strokeStyle = '#ffb070'; ctx.lineWidth = 1.5;
      for (const edge of [hot.from, hot.to]) { ctx.beginPath(); ctx.arc(cx, cy, edge * r, screenAngle(-.5), screenAngle(.5)); ctx.stroke(); }
    }
  }
  // Gravity well: body, lethal ring, its lane ahead, and pull arrows by the ship.
  for (const w of list(run.wells)) {
    const p = polarPoint(g, w.radius, w.angle);
    // Its reach (where it bends rocks) and a curved arrow on every rock it is bending.
    const a0 = screenAngle(w.angle - ENGINE.WELL_BEND_ANGLE), a1 = screenAngle(w.angle + ENGINE.WELL_BEND_ANGLE);
    annular(ctx, cx, cy, Math.max(.3, w.radius - ENGINE.WELL_BEND_RANGE) * r, (w.radius + ENGINE.WELL_BEND_RANGE) * r, a0, a1);
    ctx.fillStyle = 'rgba(255,154,80,.07)'; ctx.fill(); ctx.setLineDash([5, 6]); ctx.strokeStyle = 'rgba(255,176,112,.45)'; ctx.lineWidth = 1.2; ctx.stroke(); ctx.setLineDash([]);
    for (const o of list(run.objects)) {
      if (!bentByWell(o, w)) continue;
      const q = polarPoint(g, o.radius, o.angle), mid = polarPoint(g, o.radius + (w.radius - o.radius) * .2, o.angle - .08), to = polarPoint(g, o.radius + (w.radius - o.radius) * .8, o.angle - .12);
      ctx.strokeStyle = 'rgba(255,192,128,.8)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.quadraticCurveTo(mid.x, mid.y, to.x, to.y); ctx.stroke();
    }
    at(ctx, p, () => drawGravityWell(ctx, w.size * r * 5.2));
    ctx.strokeStyle = '#ffcf8ae6'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(p.x, p.y, w.size * r, 0, TAU); ctx.stroke();
    if (w.angle > 0) {
      ctx.setLineDash([6, 7]); ctx.strokeStyle = 'rgba(255,138,61,.55)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, w.radius * r, screenAngle(-.08), screenAngle(w.angle - w.size * 1.5)); ctx.stroke(); ctx.setLineDash([]);
    }
    const pull = wellPull(w, run);
    if (pull) {
      const base = polarPoint(g, Rp, 0);
      ctx.strokeStyle = '#ffcf8ab3'; ctx.lineWidth = 2; ctx.beginPath();
      for (const side of [-1, 1]) {
        const x = base.x + side * r * .07, y1 = base.y - pull * r * .05;
        ctx.moveTo(x, base.y); ctx.lineTo(x, y1); ctx.moveTo(x - 4, y1 + pull * 4); ctx.lineTo(x, y1); ctx.lineTo(x + 4, y1 + pull * 4);
      }
      ctx.stroke();
    }
  }
  // Portals and their link.
  const portals = list(run.portals);
  for (const p of portals) {
    if (p.used) continue;
    at(ctx, polarPoint(g, p.radius, p.angle), () => drawPortal(ctx, p.size * r * 2.6, p.exit ? 1 : 0));
  }
  for (const a of portals) {
    if (a.exit || a.used) continue;
    const b = portals.find(q => q.pair === a.pair && q !== a);
    if (!b) continue;
    const pa = polarPoint(g, a.radius, a.angle), pb = polarPoint(g, b.radius, b.angle);
    ctx.setLineDash([6, 6]); ctx.strokeStyle = '#a8fff0c0'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke(); ctx.setLineDash([]);
  }
  // Mines: halo while homing, lane marker once committed.
  for (const mine of list(run.mines)) {
    const p = polarPoint(g, mine.radius, mine.angle), rr = mine.size * r, committed = !(mine.angle > mine.commit);
    at(ctx, p, () => { if (!committed) drawMineHalo(ctx, rr * 5.4); drawMine(ctx, rr, committed); });
    if (committed && mine.angle > -.05) {
      const span = (mine.size + ENGINE.HULL) / Math.max(.2, mine.radius);
      annular(ctx, cx, cy, (mine.radius - mine.size) * r, (mine.radius + mine.size) * r, screenAngle(-span), screenAngle(span));
      ctx.fillStyle = 'rgba(255,90,60,.3)'; ctx.fill(); ctx.strokeStyle = '#ff5a3cd9'; ctx.lineWidth = 1.5; ctx.stroke();
    }
  }
  // Gates: bright while open; a taken gate flashes, the rest go slate.
  for (const gate of list(run.gates)) {
    let state = m.gates.get(gate.id);
    if (!state) { state = { status: gate.done ? 'void' : 'open', t0: t }; m.gates.set(gate.id, state); }
    if (state.status === 'open' && gate.done) {
      const members = list(run.gates).filter(h => h.trio === gate.trio);
      const taken = members.find(h => Math.abs(h.angle) < ENGINE.CONTACT_ANGLE + .1 && polarDistance(h.radius, Rp, h.angle) < h.size + ENGINE.HULL + .03);
      for (const h of members) m.gates.set(h.id, { status: !taken ? 'missed' : h === taken ? 'taken' : 'void', t0: t });
      state = m.gates.get(gate.id);
    }
    const p = polarPoint(g, gate.radius, gate.angle), box = Math.ceil((gate.size + ENGINE.HULL) * r * 2 / .78);
    const age = t - state.t0;
    ctx.save(); ctx.translate(p.x, p.y);
    if (state.status === 'taken') { const k = clamp(age / .45, 0, 1); ctx.globalAlpha = 1 - k; ctx.scale(1 + .9 * k, 1 + .9 * k); }
    else if (state.status !== 'open') { ctx.globalAlpha = .35 * (1 - clamp(age / .8, 0, 1)) + .1; ctx.filter = 'grayscale(1)'; }
    // Icons stay upright in a mirrored world.
    if (ctx.getTransform().a < 0) ctx.scale(-1, 1);
    if (ctx.globalAlpha > .01) drawGate(ctx, box, gate.effect);
    ctx.restore();
  }
  // Power-ups.
  const reach = magnetReach(run);
  for (const item of list(run.powerups)) {
    const p = polarPoint(g, item.radius, item.angle), box = Math.ceil((item.size + ENGINE.HULL * .6) * r * 2 / .76);
    ctx.fillStyle = 'rgba(255,215,122,.18)'; ctx.beginPath(); ctx.arc(p.x, p.y, (item.size + reach + ENGINE.HULL) * r * 1.2, 0, TAU); ctx.fill();
    at(ctx, p, () => { if (ctx.getTransform().a < 0) ctx.scale(-1, 1); drawPowerUp(ctx, box, item.kind); });
  }
  // Effects on the ship.
  const ship = polarPoint(g, Rp, 0), size = Math.min(r / 6, 84), timers = run.timers ?? {};
  if ((timers.double ?? 0) > 0) { ctx.fillStyle = 'rgba(255,215,122,.22)'; ctx.beginPath(); ctx.arc(ship.x, ship.y, size * 1.1, 0, TAU); ctx.fill(); }
  if ((timers.magnet ?? 0) > 0 || (run.rules?.magnet ?? 0) > 0) {
    ctx.setLineDash([4, 6]); ctx.strokeStyle = '#5fffd0aa'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(ship.x, ship.y, size * .95, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
  }
  if ((timers.slow ?? 0) > 0) {
    ctx.fillStyle = 'rgba(90,168,255,.08)'; ctx.fillRect(0, 0, cx * 2, cy * 3);
    ctx.strokeStyle = '#7fc4ffcc'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(ship.x, ship.y, size * 1.05, 0, TAU); ctx.stroke();
  }
  if ((run.shield ?? 0) > 0 || (run.guard ?? 0) > 0) {
    ctx.strokeStyle = (run.shield ?? 0) > 0 ? '#ffe7a3' : `rgba(255,231,163,${.3 * blink})`; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(ship.x, ship.y, size * .66, 0, TAU); ctx.stroke();
  }
  let ring = 0;
  for (const [kind, color] of [['magnet', '#5fffd0'], ['slow', '#7fc4ff'], ['double', '#ffd77a']]) {
    const left = timers[kind] ?? 0;
    if (left <= 0) { m.timers[kind] = 0; continue; }
    if (!(m.timers[kind] >= left)) m.timers[kind] = left; // full length = when it started
    ctx.strokeStyle = color; ctx.lineWidth = 2.5; ctx.beginPath();
    ctx.arc(ship.x, ship.y, size * (.72 + ring++ * .09), -Math.PI / 2, -Math.PI / 2 + TAU * clamp(left / m.timers[kind], 0, 1)); ctx.stroke();
  }
  drawAbilities(ctx, g, run, m, t, reduced, ship, size);
  ctx.restore();
}

// Ship abilities (see ability-fx.mjs): the Breaker Shot's beam and shattered hazards, and
// the Ice Shield's raise, hold (with its time left) and break, with its Ice burst.
const scratch = { x: 0, y: 0 };
let pointCamera = null;
const toScreen = (radius, angle) => polarPoint(pointCamera, radius, angle, scratch);
function hexagon(ctx, x, y, radius, turn) {
  ctx.beginPath();
  for (let i = 0; i <= 6; i++) { const a = turn + i * TAU / 6 + Math.PI / 6; if (i) ctx.lineTo(x + Math.cos(a) * radius, y + Math.sin(a) * radius); else ctx.moveTo(x + Math.cos(a) * radius, y + Math.sin(a) * radius); }
}
function drawAbilities(ctx, g, run, m, t, reduced, ship, size) {
  const { cx, cy, r } = g;
  pointCamera = g;
  const a = trackAbilities(m.ability, run, t, toScreen, r), shot = shotView(a, t, reduced);
  // One path with an arc in each of the shot's lanes (screen angles).
  const lanes = (radius, a0, a1) => {
    ctx.beginPath();
    for (let i = 0; i < SHOT_LANES; i++) { const rr = (radius + laneOffset(i)) * r; ctx.moveTo(cx + Math.cos(a0) * rr, cy + Math.sin(a0) * rr); ctx.arc(cx, cy, rr, a0, a1); }
  };
  const charge = chargeView(run);
  if (charge) {
    // Charging: aiming lines along the three lanes and a core of light swelling at the ship.
    const k = charge.k, a0 = screenAngle(0), a1 = screenAngle(charge.reach * Math.min(1, .15 + k * 1.7));
    lanes(charge.radius, a0, a1);
    ctx.strokeStyle = `rgba(255,179,92,${.2 + .55 * k})`; ctx.lineWidth = 1.5 + 1.5 * k; ctx.stroke();
    ctx.strokeStyle = `rgba(255,179,92,${.3 + .6 * k})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(ship.x, ship.y, size * (1.25 - .85 * k), 0, TAU); ctx.stroke();
    ctx.fillStyle = `rgba(255,241,214,${.35 + .5 * k})`;
    ctx.beginPath(); ctx.arc(ship.x, ship.y, size * (.12 + .2 * k), 0, TAU); ctx.fill();
  }
  if (shot) {
    const a0 = screenAngle(-.06), a1 = screenAngle(-.06 + (shot.reach + .06) * shot.front), lane = SHOT_LANE * r;
    annular(ctx, cx, cy, (shot.radius - SHOT_BAND) * r, (shot.radius + SHOT_BAND) * r, a0, a1);
    ctx.fillStyle = `rgba(255,179,92,${.16 * shot.alpha})`; ctx.fill();
    lanes(shot.radius, a0, a1);
    ctx.strokeStyle = `rgba(255,179,92,${.3 * shot.alpha})`; ctx.lineWidth = Math.max(6, lane * .95) * shot.width; ctx.stroke();
    ctx.strokeStyle = `rgba(255,179,92,${.85 * shot.alpha})`; ctx.lineWidth = Math.max(3, lane * .4) * shot.width; ctx.stroke();
    ctx.strokeStyle = `rgba(255,241,214,${Math.min(1, 1.6 * shot.alpha)})`; ctx.lineWidth = Math.max(1.5, lane * .14) * shot.width; ctx.stroke();
  }
  for (const s of a.shatters) {
    const k = shatterAge(s, t);
    if (k < 0) continue;
    const rr = Math.max(4, s.size), out = rr * (1 + 2.2 * k);
    ctx.strokeStyle = s.kind === 'mine' ? `rgba(255,90,60,${1 - k})` : s.ice ? `rgba(191,227,255,${1 - k})` : `rgba(255,179,92,${1 - k})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(s.x, s.y, out, 0, TAU); ctx.stroke();
    // Five fragments flying out (fixed directions: no per-frame randomness).
    ctx.strokeStyle = s.ice ? `rgba(238,249,255,${1 - k})` : `rgba(255,232,200,${1 - k})`; ctx.lineWidth = 2; ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const d = i * TAU / 5 + .4, from = rr * (.4 + 1.6 * k), to = from + rr * .6;
      ctx.moveTo(s.x + Math.cos(d) * from, s.y + Math.sin(d) * from); ctx.lineTo(s.x + Math.cos(d) * to, s.y + Math.sin(d) * to);
    }
    ctx.stroke();
  }
  const w = wardView(a, run, t, reduced);
  if (w.hold || w.ended >= 0) {
    const grow = w.raise >= 0 ? 1.7 - .7 * (1 - (1 - w.raise) * (1 - w.raise)) : w.ended >= 0 ? 1 + .25 * w.ended : 1;
    const alpha = w.raise >= 0 ? .3 + .65 * w.raise : w.ended >= 0 ? .8 * (1 - w.ended) : .9;
    hexagon(ctx, ship.x, ship.y, size * .75 * grow, reduced ? 0 : t * .2);
    ctx.fillStyle = `rgba(200,236,255,${.12 * alpha})`; ctx.fill();
    ctx.strokeStyle = `rgba(236,250,255,${alpha})`; ctx.lineWidth = 2.2; ctx.stroke();
  }
  if (w.hold) {
    ctx.strokeStyle = '#bfe3ffe6'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(ship.x, ship.y, size * .9, -Math.PI / 2, -Math.PI / 2 + TAU * w.left); ctx.stroke();
  }
  if (w.broke >= 0) {
    // The panes fly apart.
    const k = w.broke, d = size * (.75 + 1.2 * k);
    ctx.strokeStyle = `rgba(236,250,255,${1 - k})`; ctx.lineWidth = 2.2; ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a0 = i * TAU / 6 + Math.PI / 6 + k * .5, a1 = a0 + TAU / 6 * .6;
      ctx.moveTo(ship.x + Math.cos(a0) * d, ship.y + Math.sin(a0) * d); ctx.lineTo(ship.x + Math.cos(a1) * d, ship.y + Math.sin(a1) * d);
    }
    ctx.stroke();
  }
  if (w.burst >= 0) {
    // Ice burst: a flash, then a shock ring out to the burst's reach (everything it touches
    // is shattered) with eight icicles thrown to its edge.
    const p = toScreen(a.burst.radius, 0), x = p.x, y = p.y, k = w.burst, fade = (1 - k) * (1 - k), rad = w.reach * r * w.front;
    if (k < .3) { ctx.fillStyle = `rgba(238,249,255,${.5 * (1 - k / .3)})`; ctx.beginPath(); ctx.arc(x, y, Math.max(size, rad * .6), 0, TAU); ctx.fill(); }
    ctx.beginPath(); ctx.arc(x, y, rad, 0, TAU);
    ctx.fillStyle = `rgba(191,227,255,${.3 * fade})`; ctx.fill();
    ctx.strokeStyle = `rgba(238,249,255,${fade})`; ctx.lineWidth = 4; ctx.stroke();
    const turn = reduced ? 0 : k * .6;
    ctx.strokeStyle = `rgba(238,249,255,${fade})`; ctx.lineWidth = 3; ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const d = turn + i * TAU / 8, c = Math.cos(d), s = Math.sin(d), r0 = rad * (.35 + .3 * k), r1 = rad * (.75 + .25 * k);
      ctx.moveTo(x + c * r0, y + s * r0); ctx.lineTo(x + c * r1, y + s * r1);
    }
    ctx.stroke();
  }
}
// Tones are re-exported for the lab's legend.
export { TONES, gateTone };
