// First-use raster warm-up for the flight HUD (static tier: software rendering or Low).
//
// Chrome rasterises the DOM with Skia Graphite. The first time a kind of drawing is
// used (a dashed border, an icon path, a blurred shadow, a gradient in a clipped box,
// the same drawn into a multisampled tile...), Graphite builds a GPU pipeline for it.
// On a GPU that costs a millisecond or two. On a software GPU (SwiftShader, Chrome's
// fallback on a machine without a usable one) each new pipeline is compiled to CPU code
// on first use: 100-500 ms per pipeline, and the HUD panels needed a few dozen. They
// landed as 200-550 ms frames when a panel first appeared mid-flight (gate offers,
// power-ups, bounties, Darkn1de's stage plates) and as the 700-1,000 ms ready screen.
//
// While the lobby is up this paints copies of the flight HUD, in the states a flight
// shows, in a layer at 0.4% opacity, so the browser compiles those pipelines before
// Launch. The layer is its own compositor layer (will-change: opacity), so the copies
// are rasterised exactly as the real panels are; only the compositor applies the opacity.
// It runs once per page, in groups a few frames apart (one long lobby frame per group
// on a software GPU instead of one very long one), and is cancelled at once by Launch.
// Presentation only: nothing here reads input or writes the run.
import { createCourseHud } from './course-hud.mjs';
import { createFlightHud, play } from './hud-fx.mjs';
import { courseCardModel, showCourseCard } from './course-card.mjs';
import { ICONS, courseIcon } from './course-icons.mjs';
import { GATE_BOONS, GATE_CURSES } from './sim.mjs';

export const WARM_GROUP_MS = 900;   // time between groups: a software GPU rasterises one group in
                                    // 0.3-0.6 s, so the lobby keeps animating in between
export const WARM_TICK_MS = 300;    // the small changes, this long after a group is painted
export const WARM_HOLD_MS = 2800;   // the last group stays this long (CSS entrances run 2.6 s)

// A copy of a live HUD node: same id and classes (so every rule applies), shown.
function copy(doc, id) {
  const node = doc.getElementById(id)?.cloneNode(true);
  if (!node) return null;
  node.hidden = false;
  for (const hidden of node.querySelectorAll('[hidden]')) hidden.hidden = false;
  node.setAttribute('aria-hidden', 'true');
  return node;
}

// Run views for the copies: the lobby run with the states a flight reaches.
function hotRun(run) {
  const bounties = (run.bounties ?? []).map((b, i) => i === 0 ? { ...b, done: true } : b);
  return { ...run, score: 48250, multiplier: 4.4, heat: 92, combo: 64, comboClock: .05, energy: 100, phase: 0, time: 175,
    timers: { magnet: 6, slow: 2, double: 9 }, shield: 1, mods: { [GATE_BOONS[0]]: 2, [GATE_BOONS[3]]: 1, [GATE_CURSES[0]]: 1 },
    course: { ...run.course, format: 'sprint' }, bounties };
}
function calmRun(run) {
  return { ...run, score: 1250, multiplier: 1.6, heat: 55, combo: 12, comboClock: 2, energy: 40, phase: 0, time: 12,
    timers: { magnet: 0, slow: 0, double: 8 }, shield: 0, mods: {}, course: { ...run.course, format: 'depth' } };
}

// The groups, in order. Each returns the nodes it added.
function groups({ doc, run, layer }) {
  const add = (...nodes) => { const list = nodes.filter(Boolean); layer.append(...list); return list; };
  const hud = (view, ctx, dashView) => {
    const box = doc.createElement('div');
    const top = copy(doc, 'hud'), controls = copy(doc, 'flight-controls');
    box.append(...[top, controls].filter(Boolean));
    const fx = createFlightHud({ root: box, doc });
    fx.setTier('low', true);
    fx.update(view, ctx);
    if (dashView) fx.update(dashView, ctx);
    return box;
  };
  const course = (view, gates, pass) => {
    const root = copy(doc, 'course-hud'), feed = copy(doc, 'course-feed');
    if (!root || !feed) return [];
    const box = doc.createElement('div');
    box.append(root, feed);
    const hudCopy = createCourseHud({ root, feed, doc });
    hudCopy.update(view);
    if (gates) hudCopy.feed({ type: 'offer', trio: 1, gates });
    if (pass) hudCopy.feed({ type: 'pass', trio: 1, effect: pass });
    for (const row of root.querySelectorAll('.course-bounty.done')) row.classList.add('celebrate');
    return [box];
  };
  const gates = [{ effect: GATE_BOONS[0], radius: .9, kind: 'boon' }, { effect: GATE_CURSES[0], radius: .7, kind: 'curse' }, { effect: GATE_BOONS[2], radius: .5, kind: 'boon' }];
  const hot = hotRun(run), calm = calmRun(run);
  return [
    // The ready screen: HUD, controls, course card, start toast.
    () => {
      const card = copy(doc, 'course-card');
      if (card && run.course) showCourseCard(card, courseCardModel(run.course, 'casual'), { doc });
      const toast = copy(doc, 'toast'), rule = copy(doc, 'toast-rule');
      if (toast) { toast.textContent = 'HOLD SPACE · W · ↑ TO BOOST'; toast.dataset.tone = 'info'; }
      return add(hud(calm, { score: 1250, best: 9000, watching: false, dashReady: false, pulseReady: false }), card, toast, rule);
    },
    // Live states: combo tiers, heat, records, Phase Shift ready and pulse; the course HUD.
    () => add(
      hud(hot, { score: 48250, best: 9000, watching: false, dashReady: true, pulseReady: false }, { ...hot, phase: 1 }),
      hud({ ...hot, heat: 70, combo: 30 }, { score: 48250, best: 90000, watching: false, dashReady: true, pulseReady: true }),
      ...course(calm)),
    // Gate offer and a chosen gate; power-ups, shield, boons and curses; a done bounty.
    () => add(...course(hot, gates), ...course({ ...hot, course: { ...hot.course, format: 'bossrush' }, darkStage: 2 }, gates, GATE_BOONS[2])),
    // Phase banner and the other toast tones; every course icon, in a course HUD copy.
    () => {
      const banner = copy(doc, 'phase-banner');
      if (banner) {
        banner.dataset.kind = 'tide';
        banner.querySelector('.banner-kicker').textContent = 'NEW PHASE';
        banner.querySelector('.banner-title').textContent = 'GRAVITY TIDE';
        banner.querySelector('.banner-cue').textContent = 'The hole surges · hold altitude';
        banner.classList.add('show');
      }
      const toasts = ['gold', 'warn', 'violet', 'cyan'].map(tone => {
        const toast = copy(doc, 'toast'); if (!toast) return null;
        toast.textContent = 'BOUNTY · THREAD THE NEEDLE · +2,500'; toast.dataset.tone = tone;
        play(toast, [{ opacity: 0, transform: 'translateY(8px) scale(1.06)' }, { opacity: 1, transform: 'none' }], { duration: 380 });
        return toast;
      });
      const icons = course(calm);
      const chips = icons[0]?.querySelector('.course-chips');
      if (chips) for (const [group, set] of Object.entries(ICONS)) for (const id of Object.keys(set)) {
        const chip = doc.createElement('li'); chip.className = 'course-chip glass';
        chip.append(courseIcon(group, id, doc)); chips.append(chip);
      }
      return add(banner, ...toasts, ...icons);
    },
  ];
}

// Every number in the copies moves by one digit and the icons change colour a little.
function tick(doc, layer) {
  layer.classList.toggle('tick');
  const walker = doc.createTreeWalker?.(layer, 4 /* NodeFilter.SHOW_TEXT */);
  for (let node = walker?.nextNode(); node; node = walker.nextNode()) {
    const text = node.nodeValue, at = text.search(/\d(?!.*\d)/);
    if (at >= 0) node.nodeValue = text.slice(0, at) + ((+text[at] + 1) % 10) + text.slice(at + 1);
  }
}

// Starts the warm-up. game: the #game element (the copies need its tier and tokens);
// run: the lobby's run (a real course). Returns {cancel()}; also ends by itself.
export function warmHud({ game, run, doc = document, groupMs = WARM_GROUP_MS, holdMs = WARM_HOLD_MS, onDone = () => {} }) {
  const layer = doc.createElement('div');
  layer.className = 'hud-warm';
  layer.setAttribute('aria-hidden', 'true');
  layer.inert = true;
  let timer = 0, done = false, index = 0, steps = [];
  const finish = () => { if (done) return; done = true; clearTimeout(timer); layer.remove(); onDone(); };
  const next = () => {
    if (done) return;
    if (index >= steps.length) { finish(); return; }
    try { steps[index++](); } catch (error) { finish(); if (typeof console !== 'undefined') console.warn('HUD warm-up skipped', error); return; }
    // Small changes after the paint, as a flight makes them (a digit, an icon's colour):
    // redrawing part of a tile that is already drawn takes pipelines of its own, most of
    // all in tiles drawn multisampled (an icon or other path in them). Then the next group.
    timer = setTimeout(() => {
      tick(doc, layer);
      timer = setTimeout(next, index >= steps.length ? holdMs : groupMs);
    }, WARM_TICK_MS);
  };
  try {
    game.append(layer);
    steps = groups({ doc, run, layer });
  } catch (error) { finish(); return { cancel() {} }; }
  next();
  return { cancel: finish, get done() { return done; } };
}
