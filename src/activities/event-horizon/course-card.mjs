// The launch "course card": a short cinematic reveal of THIS flight's course
// (format, anomalies with their score bonus, ship, bounties, sector). Standard
// flights discover their course here. It is skippable (starting to fly hides
// it) and shorter, without motion, in reduced effects. Presentation only.
import { ANOMALY_COPY, FORMAT_COPY, WEEKDAYS, anomalyBonus, bountyGoal, percent, points, sectorName, shipName } from './course-copy.mjs';
import { courseIcon } from './course-icons.mjs';

// Seconds on screen. Extra anomaly lines earn a little more reading time.
export const CARD_SECONDS = 2.5, CARD_SECONDS_REDUCED = 1.6, CARD_EXTRA_LINE = .3, CARD_MAX_SECONDS = 3.4;

// mode: 'daily' | 'standard' | 'casual'
export function courseCardModel(course, mode = 'standard') {
  const kicker = mode === 'daily' ? `DAILY CHALLENGE${course.weekday !== null && course.weekday !== undefined ? ` · ${WEEKDAYS[course.weekday].toUpperCase()}` : ''}`
    : mode === 'casual' ? 'FLIGHT FOR FUN' : 'STANDARD FLIGHT';
  const format = FORMAT_COPY[course.format] ?? FORMAT_COPY.endless;
  const anomalies = course.anomalies.map(id => {
    const bonus = anomalyBonus(id);
    return { id, label: 'ANOMALY', name: (ANOMALY_COPY[id]?.name ?? id).toUpperCase(), bonus: bonus > 0 ? `${percent(bonus)} SCORE` : '', rule: ANOMALY_COPY[id]?.rule ?? '' };
  });
  return {
    kicker, format: format.short, formatId: course.format, rule: format.rule, anomalies,
    ship: shipName(course.ship).toUpperCase(),
    bounties: course.bounties.map(b => ({ id: b.id, text: `${bountyGoal(b)} · +${points(b.reward)}` })),
    footer: `${sectorName(course.sector)}${course.scoreBonus > 0 ? ` · Course bonus ${percent(course.scoreBonus)}` : ''}`,
    // One plain sentence for the status line (screen readers), said once.
    summary: `${format.name}. ${course.anomalies.length ? course.anomalies.map(id => `${ANOMALY_COPY[id]?.name}${anomalyBonus(id) > 0 ? `, ${percent(anomalyBonus(id))} score` : ''}`).join('; ') : 'No anomalies'}. Ship ${shipName(course.ship)}.`,
  };
}

export function cardSeconds(model, reduced) {
  if (reduced) return CARD_SECONDS_REDUCED;
  return Math.min(CARD_MAX_SECONDS, CARD_SECONDS + Math.max(0, model.anomalies.length - 1) * CARD_EXTRA_LINE);
}

function el(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Builds and shows the card. Returns its duration in seconds.
export function showCourseCard(node, model, { reduced = false, doc = document } = {}) {
  const lines = [];
  const head = el(doc, 'div', 'card-line card-head');
  const icon = el(doc, 'span', 'card-format-icon'); icon.append(courseIcon('format', model.formatId, doc));
  head.append(el(doc, 'span', 'card-kicker', model.kicker), icon, el(doc, 'strong', 'card-format', model.format), el(doc, 'span', 'card-rule', model.rule));
  lines.push(head);
  for (const a of model.anomalies) {
    const line = el(doc, 'div', 'card-line card-anomaly'), badge = el(doc, 'span', 'card-icon');
    badge.append(courseIcon('anomaly', a.id, doc));
    const text = el(doc, 'span', 'card-text');
    const title = el(doc, 'span', 'card-title');
    title.append(el(doc, 'span', 'card-label', `${a.label} · `), el(doc, 'strong', '', a.name));
    if (a.bonus) title.append(el(doc, 'span', 'card-bonus', a.bonus));
    text.append(title, el(doc, 'span', 'card-rule', a.rule));
    line.append(badge, text);
    lines.push(line);
  }
  const ship = el(doc, 'div', 'card-line card-meta'), shipIcon = el(doc, 'span', 'card-icon');
  shipIcon.append(courseIcon('misc', 'ship', doc));
  ship.append(shipIcon, el(doc, 'span', 'card-label', 'SHIP · '), el(doc, 'strong', '', model.ship));
  lines.push(ship);
  const bounties = el(doc, 'div', 'card-line card-bounties');
  for (const b of model.bounties) {
    const item = el(doc, 'span', 'card-bounty'), bi = el(doc, 'span', 'card-icon');
    bi.append(courseIcon('bounty', b.id, doc));
    item.append(bi, el(doc, 'span', '', b.text));
    bounties.append(item);
  }
  lines.push(bounties, el(doc, 'div', 'card-line card-footer', model.footer));
  lines.forEach((line, i) => line.style.setProperty('--i', String(i)));
  const seconds = cardSeconds(model, reduced);
  node.style.setProperty('--card-seconds', `${seconds}s`);
  const scan = el(doc, 'span', 'card-scan'); scan.setAttribute('aria-hidden', 'true');
  node.replaceChildren(scan, ...lines);
  node.hidden = false;
  node.classList.toggle('still', reduced);
  node.classList.remove('show'); void node.offsetWidth; node.classList.add('show');
  return seconds;
}
export function hideCourseCard(node) { node.hidden = true; node.classList.remove('show'); }
