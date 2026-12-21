// Flight HUD life: the score odometer and gain flares, the in-flight personal best,
// the multiplier, the heat gauge, the combo meter, the Phase Shift button and the
// HUD's sector tint. DOM only and presentation only: it reads the run (or a
// spectator snapshot) and never writes it.
//
// Rules (hud.md has the full design system):
// - Every moment is found by comparing this frame's state with the last one, so
//   watch mode and the crash replay, which carry no events, get the same moments.
// - Writes are guarded and quantized: nothing is written unless its value changed.
// - One-shot effects use the Web Animations API on transform and opacity. That
//   needs no forced reflow (no class retrigger) and runs on the compositor.
// - Reduced effects and the static tier play no one-shot effect and no loop. State
//   still shows through text, attributes and static styling.
import { comboBonus, comboWindow } from './sim.mjs';
import { heatTier } from './juice.mjs';
import { applyHudTheme } from './hud-theme.mjs';
import { gateKind } from './course-copy.mjs';

export const COMBO_MARKS = Object.freeze([10, 25, 50, 100]);
export const FLARE_MIN = 1000;   // a single-update score gain worth a flare
export const BIG_FLARE = 5000;   // bounty-sized gains flare gold
export const ROLL_PLACE = 3;     // digits at the thousands place and above roll
export const SR_INTERVAL = 1000; // ms between screen-reader score updates
export const HEAT_WARM = 50, HEAT_HOT = 65, HEAT_CRITICAL = 80;
export const COMBO_URGENT = .28;  // share of the chain window left when the meter trembles
export const SHATTER_MIN = 5;     // chains at least this long shatter when they break
export const HEAT_WORDS = Object.freeze({ cool: 'HEAT', warm: 'HEAT', hot: 'HOT ZONE', critical: 'OVERHEAT' });
const TIERS = ['cool', 'warm', 'hot', 'blaze'];

// ---- pure helpers (tested) -------------------------------------------------------
export function comboTier(combo) {
  return combo >= 100 ? 'mythic' : combo >= 50 ? 'nova' : combo >= 25 ? 'blaze' : combo >= 10 ? 'hot' : combo > 0 ? 'live' : '';
}
// The highest milestone passed going from prev to next (0 if none).
export function crossedMark(prev, next, marks = COMBO_MARKS) {
  let hit = 0;
  for (const mark of marks) if (prev < mark && next >= mark) hit = mark;
  return hit;
}
export function heatState(pct) {
  return pct >= HEAT_CRITICAL ? 'critical' : pct >= HEAT_HOT ? 'hot' : pct >= HEAT_WARM ? 'warm' : 'cool';
}
export const scoreGain = (prev, next) => next - prev >= FLARE_MIN ? next - prev : 0;
// 'active' while the ability is working: a Phase Shift or Cloak (phase), or a raised Ice
// Shield (ward), or a Breaker Shot charging up to fire (charge).
export function dashState(run, ready, pulse) {
  return run.phase > 0 || (run.ward ?? 0) > 0 || (run.charge ?? 0) > 0 ? 'active' : pulse ? 'pulse' : ready ? 'ready' : 'charging';
}
// Indexes of the cells that should roll when the score text changes from prev to
// next: changed digits at or above ROLL_PLACE (counted from the right, ignoring
// separators). A length change returns null: the caller rebuilds the cells.
export function rollingCells(prev, next) {
  if (prev.length !== next.length) return null;
  const out = [];
  let place = 0;
  for (let i = next.length - 1; i >= 0; i--) {
    const digit = next[i] >= '0' && next[i] <= '9';
    if (digit && next[i] !== prev[i] && place >= ROLL_PLACE) out.push(i);
    if (digit) place++;
  }
  return out;
}

// ---- tiny DOM helpers -------------------------------------------------------------
// Text changes mutate the existing text node: replacing it costs a layout-object rebuild.
const setText = (node, value) => {
  if (!node || node.textContent === value) return;
  const t = node.firstChild;
  if (t && t.nodeType === 3 && !t.nextSibling) t.data = value; else node.textContent = value;
};
const setData = (node, key, value) => { if (node && node.dataset[key] !== value) node.dataset[key] = value; };
const setVar = (node, name, value) => { if (node && node.style.getPropertyValue(name) !== value) node.style.setProperty(name, value); };
const running = new WeakMap();
// Starts a one-shot animation, cancelling the element's previous one.
export function play(el, frames, options) {
  if (!el || typeof el.animate !== 'function') return null;
  running.get(el)?.cancel();
  const animation = el.animate(frames, options);
  running.set(el, animation);
  return animation;
}
const POP = (scale, ms = 260) => [[{ transform: `scale(${scale})` }, { transform: 'scale(1)' }], { duration: ms, easing: 'cubic-bezier(.2,1.6,.4,1)' }];

// The toast line: a typographic moment with a tone (cyan default, gold reward,
// violet Phase Shift, warn danger). The text stays put for screen readers; motion
// is an entrance and, for timed lines, a late fade.
export function showToast(node, text, { seconds = 1.6, tone = '', animate = true } = {}) {
  node.textContent = text;
  setData(node, 'tone', tone || 'info');
  if (!animate) return;
  play(node, [
    { opacity: 0, transform: 'translateY(8px) scale(1.06)' },
    { opacity: 1, transform: 'translateY(0) scale(1)', offset: .6 },
    { opacity: 1, transform: 'none' },
  ], { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' });
  const rule = node.ownerDocument?.getElementById?.('toast-rule');
  if (rule) play(rule, [{ transform: 'scaleX(0)', opacity: 1 }, { transform: 'scaleX(1)', opacity: 1, offset: .5 }, { transform: 'scaleX(1)', opacity: 0 }],
    { duration: Math.min(700, seconds * 1000), easing: 'ease-out' });
}

// Toast tones for the v13 course events (game.mjs passes its own for the rest).
const EVENT_TONES = { bounty: 'gold', finish: 'gold', 'boss-defeated': 'gold', powerup: 'gold', 'powerup-end': 'info', crystal: 'violet', portal: 'violet',
  'shield-break': 'warn', comet: 'warn', 'jet-warn': 'warn', 'flare-warn': 'warn', 'gate-miss': 'info',
  shot: 'gold', ward: 'cyan', 'ward-break': 'warn', burst: 'cyan', 'ward-end': 'info' };
export function toastTone(e) {
  if (e?.type === 'gate-pass') return gateKind(e.effect) === 'curse' ? 'warn' : 'cyan';
  return EVENT_TONES[e?.type] ?? 'info';
}

// ---- the controller -----------------------------------------------------------------
export function createFlightHud({ root, doc = document, reduced = () => false }) {
  const q = sel => root.querySelector(sel);
  const scoreBlock = q('.score-block'), digits = q('.score-digits'), scoreSr = q('#score-sr'), best = q('#best');
  const gain = q('.score-gain'), flare = q('.score-flare');
  const mult = q('#multiplier'), telemetry = q('.telemetry');
  const gauge = q('#heat-gauge'), heatMeter = q('#heat'), heatPct = q('.heat-pct'), heatLabel = q('.heat-label'), vent = q('.heat-vent');
  const combo = q('#combo-block'), comboCount = q('#combo-count'), comboBonusText = q('#combo-bonus'), comboFill = q('#combo-timer-fill');
  const comboBurst = q('.combo-burst'), comboGhost = q('.combo-ghost'), shards = [...root.querySelectorAll('.combo-shards i')];
  const dash = q('#dash'), dashIgnite = q('.dash-ignite'), dashSweep = q('.dash-sweep');
  // Per-frame custom properties go on the few elements that read them, not on a parent:
  // an inherited property set on a parent restyles its whole subtree on every change.
  const heatReaders = ['.heat-fill', '.heat-glow'].map(q).filter(Boolean);
  const chargeReaders = ['.charge-flow', '.dash-ring-fill', '.dash-ring-flow'].map(q).filter(Boolean);
  const chargeFlow = q('.charge-flow'), ringFlow = q('.dash-ring-flow');
  const theme = (sector, season) => applyHudTheme(root, sector, season);
  const format = new Intl.NumberFormat();
  let prev = null, cells = [], text = '', srAt = 0, fx = 'full', flowAt = 0, popAt = 0;
  const allowed = () => !reduced() && fx !== 'static';

  function buildCells(next) {
    cells = [...next].map(ch => {
      const cell = doc.createElement('span');
      cell.className = ch >= '0' && ch <= '9' ? 'd' : 'd sep';
      cell.textContent = ch;
      return cell;
    });
    digits.replaceChildren(...cells);
  }

  function updateScore(shown, target, ctx, first) {
    const next = format.format(Math.floor(shown));
    if (next !== text) {
      const rolls = first ? null : rollingCells(text, next);
      if (!rolls) { buildCells(next); if (!first && allowed()) play(digits, ...POP(1.08, 220)); }
      else {
        for (let i = 0; i < next.length; i++) setText(cells[i], next[i]);
        if (allowed()) for (const i of rolls) play(cells[i], [{ transform: 'translateY(-.32em)', opacity: .35 }, { transform: 'none', opacity: 1 }], { duration: 150, easing: 'cubic-bezier(.2,.8,.2,1)' });
      }
      text = next;
    }
    // Screen readers get the settled value at a calm rate, never each rolling digit.
    const now = performance.now();
    if (first || now - srAt >= SR_INTERVAL) { srAt = now; setText(scoreSr, format.format(Math.floor(target))); }
    // Big gains flare and show the amount; gold for bounty-sized rewards.
    const gained = first ? 0 : scoreGain(prev.target, target);
    if (gained && allowed()) {
      gain.textContent = `+${format.format(Math.round(gained))}`;
      setData(gain, 'tone', gained >= BIG_FLARE ? 'gold' : 'cyan');
      play(gain, [{ opacity: 0, transform: 'translateY(6px) scale(.9)' }, { opacity: 1, transform: 'translateY(-2px) scale(1.04)', offset: .18 },
        { opacity: 1, transform: 'translateY(-8px)', offset: .7 }, { opacity: 0, transform: 'translateY(-16px)' }], { duration: 950, easing: 'ease-out' });
      setData(flare, 'tone', gained >= BIG_FLARE ? 'gold' : 'cyan');
      play(flare, [{ opacity: .95, transform: 'scaleX(.4)' }, { opacity: 0, transform: 'scaleX(1.25)' }], { duration: 700, easing: 'cubic-bezier(.2,.8,.2,1)' });
      play(scoreBlock, [{ transform: 'scale(1.035)' }, { transform: 'scale(1)' }], { duration: 320, easing: 'cubic-bezier(.2,1.6,.4,1)' });
    }
    // Passing the personal best in flight (the pilot only; best 0 means no record yet).
    const record = !ctx.watching && ctx.best > 0 && target > ctx.best;
    let crossed = false;
    if (record !== (scoreBlock.dataset.record === 'true')) {
      scoreBlock.dataset.record = String(record);
      crossed = record && !first;
      if (crossed && allowed()) play(scoreBlock, [{ transform: 'scale(1.08)' }, { transform: 'scale(1)' }], { duration: 600, easing: 'cubic-bezier(.2,1.6,.4,1)' });
    }
    setText(best, record ? 'NEW PERSONAL BEST' : `BEST ${format.format(Math.floor(ctx.best))}`);
    return crossed;
  }

  function updateMultiplier(run, first) {
    const tenths = Math.round(run.multiplier * 10);
    if (!first && tenths === prev.tenths) return tenths;
    setText(mult, `${(tenths / 10).toFixed(1)}×`);
    setVar(mult, '--depth', Math.min(1, Math.max(0, (run.multiplier - 1) / 4)).toFixed(2));
    const tier = heatTier(run.multiplier);
    if (mult.dataset.tier !== tier) {
      const rising = !first && TIERS.indexOf(tier) > TIERS.indexOf(mult.dataset.tier);
      mult.dataset.tier = tier; telemetry.dataset.tier = tier;
      if (rising && allowed()) play(mult, ...POP(1.35, 450));
    }
    return tenths;
  }

  function updateHeat(run, ctx, first) {
    const pct = Math.round(Math.min(100, Math.max(0, run.heat / (run.rules?.heatMax ?? 100) * 100)));
    if (first || pct !== prev.heat) {
      for (const node of heatReaders) setVar(node, '--heat', String(pct));
      setText(heatPct, `${pct}%`);
      if (heatMeter.value !== pct) heatMeter.value = pct;
      setText(heatMeter, `${pct}%`);
      const label = `Heat ${pct} percent`;
      if (heatMeter.getAttribute('aria-label') !== label) heatMeter.setAttribute('aria-label', label);
      const state = heatState(pct);
      if (gauge.dataset.state !== state) { gauge.dataset.state = state; setText(heatLabel, HEAT_WORDS[state]); telemetry.dataset.heat = state; }
    }
    // Phase Shift vents heat: a coolant wash while phased, a plume when it starts. A
    // venting Ice Shield washes for its first second.
    const venting = run.phase > 0 || ((run.ward ?? 0) > (run.rules?.ward ?? 0) - 1 && (run.rules?.vent ?? 0) > 0);
    if (first || venting !== prev.venting) {
      gauge.dataset.vent = String(venting);
      if (venting && !first && allowed()) play(vent, [{ opacity: 0, transform: 'translateY(4px) scaleY(.4)' }, { opacity: 1, transform: 'translateY(-6px) scaleY(1)', offset: .25 }, { opacity: 0, transform: 'translateY(-18px) scaleY(1.4)' }], { duration: 900, easing: 'ease-out' });
    }
    return { pct, venting };
  }

  function shatter(lostText) {
    comboGhost.textContent = lostText;
    play(comboGhost, [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.45) translateY(-3px)' }], { duration: 520, easing: 'ease-out' });
    shards.forEach((shard, i) => {
      const angle = -Math.PI * .9 + i / (shards.length - 1) * Math.PI * .8 + (Math.random() - .5) * .3, dist = 26 + Math.random() * 22;
      play(shard, [{ opacity: 1, transform: 'translate(0,0) rotate(0deg)' },
        { opacity: 0, transform: `translate(${(Math.cos(angle) * dist).toFixed(1)}px,${(Math.sin(angle) * dist + 14).toFixed(1)}px) rotate(${Math.round((Math.random() - .5) * 300)}deg)` }],
      { duration: 620 + i * 25, easing: 'cubic-bezier(.2,.7,.4,1)' });
    });
  }

  function updateCombo(run, first) {
    const n = run.combo, active = n > 0;
    if (first || n !== prev.combo) {
      const was = first ? 0 : prev.combo;
      setText(comboCount, active ? `${n}×` : '—');
      setText(comboBonusText, active ? `+${Math.round(comboBonus(n) * 100)}% score` : 'Skim hazards to chain');
      setData(combo, 'active', String(active));
      const tier = comboTier(n);
      if ((combo.dataset.tier ?? '') !== tier) { if (tier) combo.dataset.tier = tier; else delete combo.dataset.tier; }
      if (!first && allowed()) {
        const mark = crossedMark(was, n);
        if (mark) {
          play(comboBurst, [{ opacity: .95, transform: 'scale(.35)' }, { opacity: 0, transform: 'scale(2.4)' }], { duration: 700, easing: 'cubic-bezier(.15,.7,.3,1)' });
          play(comboCount, ...POP(1.38, 520));
        } else if (n > was && performance.now() - popAt > 280) { popAt = performance.now(); play(comboCount, ...POP(Math.min(1.3, 1.16 + n / 400), 240)); }
        else if (n === 0 && was >= SHATTER_MIN) shatter(`${was}×`);
      }
    }
    // The chain window drains; the meter trembles when it is about to drop.
    const left = active ? Math.min(1, Math.max(0, run.comboClock / comboWindow(n))) : 0;
    const step = Math.round(left * 200);
    if (first || step !== prev.comboStep) {
      comboFill.style.transform = `translateX(${(step / 2 - 100).toFixed(1)}%)`;
      setData(combo, 'urgent', String(active && n >= 3 && left < COMBO_URGENT));
    }
    return step;
  }

  function updateDash(run, ctx, first) {
    const charge = ctx.pulseReady ? 100 : Math.floor(Math.min(100, Math.max(0, run.energy)));
    if (first || charge !== prev.charge) for (const node of chargeReaders) setVar(node, '--charge', String(charge));
    // Energy flows through the charge fill when it rises (a short pass, not a constant loop).
    const now = performance.now();
    if (!first && charge > prev.charge && charge < 100 && now - flowAt > 650 && allowed()) {
      flowAt = now;
      play(chargeFlow, [{ transform: 'translateX(-24px)' }, { transform: 'translateX(0)' }], { duration: 600, pseudoElement: '::before' });
      play(ringFlow, [{ transform: 'rotate(0deg)', opacity: .9 }, { transform: 'rotate(90deg)', opacity: 0 }], { duration: 600, easing: 'ease-out' });
    }
    const state = dashState(run, ctx.dashReady, ctx.pulseReady);
    if (first || state !== prev.dash) {
      dash.dataset.state = state;
      if (!first && allowed()) {
        if ((state === 'ready' || state === 'pulse') && prev.dash === 'charging') {
          play(dashIgnite, [{ opacity: 1, transform: 'scale(.6)' }, { opacity: 0, transform: 'scale(1.9)' }], { duration: 650, easing: 'cubic-bezier(.15,.7,.3,1)' });
          play(dash, ...POP(1.08, 380));
        }
        // A shot fires and the charge empties at once: the same ignition as a Phase Shift.
        if (state === 'active' || (state === 'charging' && prev.charge >= 100 && charge < 50)) {
          play(dashIgnite, [{ opacity: 1, transform: 'scale(.9)' }, { opacity: 0, transform: 'scale(2.6)' }], { duration: 520, easing: 'ease-out' });
          play(dashSweep, [{ opacity: .9, transform: 'rotate(0deg)' }, { opacity: 0, transform: 'rotate(360deg)' }], { duration: 700, easing: 'cubic-bezier(.3,.6,.3,1)' });
        }
      }
    }
    return { charge, state };
  }

  return {
    // ctx: {score: displayed score, best, watching, dashReady, pulseReady, season}
    // Returns 'record' on the frame the pilot passes their personal best.
    update(run, ctx) {
      const first = prev === null;
      theme(run.course?.sector, ctx.season);
      const crossed = updateScore(ctx.score, run.score, ctx, first);
      const tenths = updateMultiplier(run, first);
      const heat = updateHeat(run, ctx, first);
      const comboStep = updateCombo(run, first);
      const d = updateDash(run, ctx, first);
      prev = { target: run.score, tenths, heat: heat.pct, venting: heat.venting, combo: run.combo, comboStep, charge: d.charge, dash: d.state };
      return crossed ? 'record' : '';
    },
    // A new flight, the crash replay, or a new pilot to watch: no carry-over moments.
    reset() { prev = null; },
    // tier: pipeline tier; software: software renderer.
    setTier(tier, software) {
      fx = software || tier === 'low' ? 'static' : tier === 'medium' ? 'lite' : 'full';
      setData(root, 'hudFx', fx);
    },
    theme,
  };
}
