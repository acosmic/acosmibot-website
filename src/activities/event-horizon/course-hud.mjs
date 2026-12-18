// In-flight course HUD: format element, anomaly chips, the two bounties, and the
// active effects row (timed power-ups with draining rings, the shield pip, and
// gate boons/curses). Also the calm gate-offer panel. DOM only, presentation
// only: it reads the run (or a spectator snapshot) and never writes it.
//
// It updates every frame, so every write is guarded: text and attributes change
// only when their value changes. Nothing here is a live region; the few events
// worth announcing go through game.mjs's single polite status line.
import { ANOMALY_COPY, BOUNTY_COPY, GATE_COPY, POWERUP_COPY, anomalyBonus, bountyGoal, bountyProgress,
  clock, curseBonus, gateKind, percent, points } from './course-copy.mjs';
import { courseIcon } from './course-icons.mjs';
import { GATE_BOONS, GATE_CURSES } from './sim.mjs';

// Sprint and depth rules are not exported by the engine; course-copy.test.mjs pins
// both against the engine so they cannot drift.
export const SPRINT_SECONDS = 180;
export const DEPTH_MULTIPLIER = 3;
const NOT_SCHEDULED = 1e8;
const RING = 2 * Math.PI * 10; // circumference of the r=10 timer ring
const TIMED = ['magnet', 'slow', 'double'];
const URGENT_SECONDS = 15;

function el(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
const setText = (node, value) => { if (node.textContent !== value) node.textContent = value; };
const setAttr = (node, key, value) => { if (node.getAttribute(key) !== value) node.setAttribute(key, value); };
const retrigger = (node, name) => { node.classList.remove(name); void node.offsetWidth; node.classList.add(name); };
// Spectators never receive seed, rng or plan, so the key uses only the course itself.
const courseKey = run => run?.course ? `${run.flags}:${run.course.format}:${run.course.anomalies.join('+')}:${run.course.ship}:${(run.course.bounties ?? []).map(b => b.id).join('+')}` : '';

// Format element text and state, from the run alone (players and spectators alike).
export function formatStatus(run) {
  const format = run?.course?.format;
  if (format === 'sprint') {
    const left = Math.max(0, SPRINT_SECONDS - run.time);
    return { text: `SPRINT ${clock(Math.ceil(left))}`, label: `Sprint, ${clock(Math.ceil(left))} left`, state: left <= URGENT_SECONDS ? 'urgent' : 'on' };
  }
  if (format === 'depth') {
    const lit = run.multiplier >= DEPTH_MULTIPLIER;
    return { text: lit ? 'DEPTH · SCORING' : `DEPTH · ${DEPTH_MULTIPLIER}× TO SCORE`, label: lit ? 'Depth: scoring now' : `Depth: dive to ${DEPTH_MULTIPLIER} times or deeper to score`, state: lit ? 'lit' : 'off' };
  }
  if (format === 'bossrush') {
    const round = (run.bossRound || 0) + 1, waiting = (run.darkStage === 0 || run.darkStage === 3) && run.nextBoss < NOT_SCHEDULED;
    if (waiting) {
      const wait = clock(Math.ceil(Math.max(0, run.nextBoss - (run.clock ?? run.time))));
      return { text: `ROUND ${round} IN ${wait}`, label: `Boss rush: round ${round} in ${wait}`, state: 'on' };
    }
    return { text: `BOSS RUSH · ROUND ${round}`, label: `Boss rush, round ${round}`, state: run.darkStage ? 'lit' : 'on' };
  }
  return null;
}

// Active effects, in a stable order: timed power-ups, shield, gate boons, gate curses.
export function effectList(run, maxSeen = {}) {
  const list = [];
  for (const kind of TIMED) {
    const left = run.timers?.[kind] ?? 0;
    if (left > 0) list.push({ key: `pu:${kind}`, group: 'powerup', id: kind, kind: 'timer', left, fraction: Math.min(1, left / Math.max(left, maxSeen[kind] ?? left)), label: `${POWERUP_COPY[kind].name}, ${Math.ceil(left)} seconds left` });
  }
  if (run.shield > 0) list.push({ key: 'shield', group: 'powerup', id: 'shield', kind: 'shield', label: 'Shield ready: blocks one hit' });
  for (const id of [...GATE_BOONS, ...GATE_CURSES]) {
    const level = run.mods?.[id] ?? 0;
    if (level > 0) {
      const curse = gateKind(id) === 'curse';
      list.push({ key: `gate:${id}:${level}`, group: 'gate', id, kind: curse ? 'curse' : 'boon', level,
        label: `${GATE_COPY[id].name} ${curse ? `curse, ${percent(curseBonus(id))} score` : `boon${level > 1 ? `, level ${level}` : ''}`}` });
    }
  }
  return list;
}

export function createCourseHud({ root, feed, doc = document, reduced = () => false }) {
  const format = root.querySelector('.course-format'), chips = root.querySelector('.course-chips');
  const bounties = root.querySelector('.course-bounties'), status = root.querySelector('.course-status');
  let key = '', rows = [], statusKey = '', statusNodes = new Map(), maxSeen = {}, feedTimer = 0, feedTrio = -1;

  function build(run) {
    key = courseKey(run);
    const course = run.course;
    chips.replaceChildren(...course.anomalies.map(id => {
      const chip = el(doc, 'li', 'course-chip'), bonus = anomalyBonus(id);
      chip.dataset.anomaly = id;
      chip.append(courseIcon('anomaly', id, doc), el(doc, 'span', 'chip-name', ANOMALY_COPY[id]?.short ?? id));
      if (bonus > 0) chip.append(el(doc, 'span', 'chip-bonus', percent(bonus)));
      chip.title = `${ANOMALY_COPY[id]?.name}: ${ANOMALY_COPY[id]?.rule}`;
      chip.setAttribute('aria-label', `${ANOMALY_COPY[id]?.name}${bonus > 0 ? `, ${percent(bonus)} score` : ''}. ${ANOMALY_COPY[id]?.rule}`);
      return chip;
    }));
    rows = run.bounties.map(b => {
      const row = el(doc, 'li', 'course-bounty'), bar = el(doc, 'span', 'bounty-bar'), fill = el(doc, 'span', 'bounty-fill');
      const icon = el(doc, 'span', 'bounty-icon'), name = el(doc, 'span', 'bounty-name', BOUNTY_COPY[b.id]?.name ?? b.id), value = el(doc, 'span', 'bounty-value');
      icon.append(courseIcon('bounty', b.id, doc)); bar.append(fill); bar.setAttribute('aria-hidden', 'true');
      row.dataset.bounty = b.id; row.title = `${bountyGoal(b)} · +${points(b.reward)}`;
      row.append(icon, name, value, bar);
      return { row, fill, value, id: b.id, done: false };
    });
    bounties.replaceChildren(...rows.map(r => r.row));
    statusKey = ''; statusNodes = new Map(); status.replaceChildren(); maxSeen = {};
    root.dataset.format = course.format;
  }

  function updateFormat(run) {
    const f = formatStatus(run);
    format.hidden = !f;
    if (!f) return;
    setText(format.querySelector('.format-text'), f.text);
    setAttr(format, 'aria-label', f.label);
    if (format.dataset.state !== f.state) format.dataset.state = f.state;
    if (format.dataset.format !== run.course.format) {
      format.dataset.format = run.course.format;
      format.querySelector('.format-icon').replaceChildren(courseIcon('format', run.course.format, doc));
    }
  }

  function updateBounties(run) {
    run.bounties.forEach((b, i) => {
      const r = rows[i]; if (!r) return;
      const p = bountyProgress(run, b);
      setText(r.value, p.done ? `+${points(b.reward)}` : p.label);
      const width = `${(p.fraction * 100).toFixed(1)}%`;
      if (r.fill.style.width !== width) r.fill.style.width = width;
      setAttr(r.row, 'aria-label', `${BOUNTY_COPY[b.id]?.name}: ${p.done ? `complete, plus ${points(b.reward)} points` : `${p.label}. ${bountyGoal(b)} for ${points(b.reward)} points`}`);
      if (p.done !== r.done) {
        r.done = p.done; r.row.classList.toggle('done', p.done);
        r.row.querySelector('.bounty-icon').replaceChildren(courseIcon(p.done ? 'misc' : 'bounty', p.done ? 'check' : b.id, doc));
        // State-driven, so spectators see the pop too (their snapshots carry no events).
        if (p.done && !reduced()) retrigger(r.row, 'pop');
      }
    });
  }

  function statusItem(item) {
    const li = el(doc, 'li', `course-effect effect-${item.kind}`), badge = el(doc, 'span', 'effect-badge');
    li.dataset.effect = item.id;
    badge.append(courseIcon(item.group, item.id, doc));
    li.append(badge);
    if (item.kind === 'timer') {
      const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.classList.add('effect-ring');
      for (const cls of ['ring-track', 'ring-fill']) {
        const c = doc.createElementNS('http://www.w3.org/2000/svg', 'circle');
        c.setAttribute('cx', '12'); c.setAttribute('cy', '12'); c.setAttribute('r', '10'); c.setAttribute('class', cls);
        svg.append(c);
      }
      li.append(svg);
    }
    if (item.kind === 'curse') li.append(el(doc, 'span', 'effect-mark', '!'));
    if (item.level > 1) li.append(el(doc, 'span', 'effect-level', String(item.level)));
    li.setAttribute('role', 'img');
    return li;
  }

  function updateStatus(run) {
    for (const kind of TIMED) {
      const left = run.timers?.[kind] ?? 0;
      maxSeen[kind] = left > 0 ? Math.max(maxSeen[kind] ?? 0, left) : 0;
    }
    const items = effectList(run, maxSeen), nextKey = items.map(i => i.key).join('|');
    if (nextKey !== statusKey) {
      const fresh = new Map();
      for (const item of items) fresh.set(item.key, statusNodes.get(item.key) ?? statusItem(item));
      const added = items.filter(i => !statusNodes.has(i.key));
      statusNodes = fresh; statusKey = nextKey;
      status.replaceChildren(...fresh.values());
      if (!reduced()) for (const item of added) retrigger(fresh.get(item.key), 'pop');
    }
    for (const item of items) {
      const node = statusNodes.get(item.key);
      setAttr(node, 'aria-label', item.label); node.title = item.label;
      if (item.kind === 'timer') {
        const offset = (RING * (1 - item.fraction)).toFixed(2), fill = node.querySelector('.ring-fill');
        if (fill.style.strokeDashoffset !== offset) fill.style.strokeDashoffset = offset;
      }
    }
    status.hidden = items.length === 0;
  }

  // ---- gate offers ------------------------------------------------------------
  function hideFeed(delay = 0) {
    clearTimeout(feedTimer);
    feedTimer = setTimeout(() => { feed.hidden = true; feed.classList.remove('show', 'resolved'); feedTrio = -1; }, delay);
  }
  function offer(info) {
    feedTrio = info.trio;
    // Outer lanes are higher on screen: list them first so the panel reads like the field.
    const gates = info.gates.slice().sort((a, b) => b.radius - a.radius), place = ['OUTER', 'MIDDLE', 'INNER'];
    const list = el(doc, 'ol', 'gate-list');
    gates.forEach((g, i) => {
      const li = el(doc, 'li', `gate-option gate-${g.kind}`), frame = el(doc, 'span', 'gate-frame');
      li.dataset.effect = g.effect;
      frame.append(courseIcon('gate', g.effect, doc));
      if (g.kind === 'curse') frame.append(el(doc, 'span', 'effect-mark', '!'));
      const text = el(doc, 'span', 'gate-text'), head = el(doc, 'span', 'gate-head');
      head.append(el(doc, 'span', 'gate-lane', place[i]), el(doc, 'strong', 'gate-name', GATE_COPY[g.effect]?.name ?? g.effect),
        el(doc, 'span', 'gate-kind', g.kind === 'curse' ? `CURSE ${percent(curseBonus(g.effect))}` : 'BOON'));
      text.append(head, el(doc, 'span', 'gate-blurb', GATE_COPY[g.effect]?.blurb ?? ''));
      li.append(frame, text);
      list.append(li);
    });
    feed.replaceChildren(el(doc, 'p', 'feed-kicker', 'GATES AHEAD · FLY THROUGH ONE'), list);
    feed.hidden = false; feed.classList.remove('resolved');
    if (reduced()) feed.classList.add('show'); else retrigger(feed, 'show');
    hideFeed(9000);
  }
  function resolve(info) {
    if (feed.hidden || info.trio !== feedTrio) return;
    feed.classList.add('resolved');
    if (info.type === 'pass') for (const li of feed.querySelectorAll('.gate-option')) li.classList.toggle('chosen', li.dataset.effect === info.effect);
    hideFeed(info.type === 'pass' ? 1400 : 600);
  }

  return {
    update(run) {
      if (!run?.course) { root.hidden = true; return; }
      if (courseKey(run) !== key) build(run);
      root.hidden = false;
      updateFormat(run); updateBounties(run); updateStatus(run);
    },
    feed(info) { if (info.type === 'offer') offer(info); else resolve(info); },
    hide() { root.hidden = true; hideFeed(0); },
    reset() { key = ''; rows = []; statusKey = ''; statusNodes = new Map(); maxSeen = {}; root.hidden = true; hideFeed(0); },
  };
}
