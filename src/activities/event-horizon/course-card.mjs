// The launch "course card": the reveal of THIS flight's course (format, anomalies
// with their score bonus, ship, bounties, sector). Standard flights discover their
// course here. It stays up on the ready screen until the pilot presses to start
// (launch-countdown.mjs then counts 3-2-1). Presentation only.
import { ANOMALY_COPY, FORMAT_COPY, WEEKDAYS, anomalyBonus, bountyGoal, percent, points, sectorName, shipName, abilityName } from './course-copy.mjs';
import { courseIcon } from './course-icons.mjs';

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
    ship: `${shipName(course.ship)} · ${abilityName(course.ship)}`.toUpperCase(),
    bounties: course.bounties.map(b => ({ id: b.id, text: `${bountyGoal(b)} · +${points(b.reward)}` })),
    footer: `${sectorName(course.sector)}${course.scoreBonus > 0 ? ` · Course bonus ${percent(course.scoreBonus)}` : ''}`,
    // One plain sentence for the status line (screen readers), said once.
    summary: `${format.name}. ${course.anomalies.length ? course.anomalies.map(id => `${ANOMALY_COPY[id]?.name}${anomalyBonus(id) > 0 ? `, ${percent(anomalyBonus(id))} score` : ''}`).join('; ') : 'No anomalies'}. Ship ${shipName(course.ship)}, ability ${abilityName(course.ship)}.`,
  };
}

function el(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Builds and shows the card. It stays until hideCourseCard.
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
  const scan = el(doc, 'span', 'card-scan'); scan.setAttribute('aria-hidden', 'true');
  node.replaceChildren(scan, ...lines);
  node.hidden = false;
  node.classList.toggle('still', reduced);
  node.classList.remove('show', 'leave'); void node.offsetWidth; node.classList.add('show');
}
export function hideCourseCard(node) { node.hidden = true; node.classList.remove('show', 'leave'); }
