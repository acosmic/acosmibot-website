// Today's Daily forecast, shown under the Daily Challenge button. The course comes
// from the server (`/auth` daily.course or `GET /daily` course): a trimmed
// describeCourse() descriptor (version, daily, weekday, format, ship, anomalies,
// scoreBonus, sector, mirror, bounties). Phase order, patterns and Darkn1de's time
// are left out on purpose so the lobby cannot reveal the seed. It may be null; then the card
// shows only the Daily button and its note. Server data is validated here and
// unknown ids are dropped rather than shown raw.
import { ANOMALY_COPY, BOUNTY_COPY, FORMAT_COPY, SHIP_COPY, WEEKDAYS, anomalyBonus, bountyGoal,
  percent, points, sectorName } from './course-copy.mjs';
import { courseIcon } from './course-icons.mjs';
import { utcDay } from './daily-lobby.mjs';
import { utcWeekday } from './flight-setup.mjs';

// A forecast belongs to one UTC day. After 00:00 UTC it must not be shown under
// the new day's Daily button, and a course whose weekday is not today's never is.
export function freshForecast(course, courseDay, now = Date.now()) {
  if (!course || courseDay !== utcDay(now)) return null;
  if (Number.isInteger(course.weekday) && course.weekday !== utcWeekday(now)) return null;
  return course;
}

// Holds the forecast with its day. tick() (on the lobby timer) notices a new UTC
// day: it drops the old course at once and asks for today's (once per day).
export function createForecastStore({ now = () => Date.now(), refresh = () => {} } = {}) {
  let course = null, day = null, asked = null;
  return {
    set(next, nextDay) { course = next ?? null; day = typeof nextDay === 'string' ? nextDay : utcDay(now()); },
    get current() { return freshForecast(course, day, now()); },
    tick() {
      const today = utcDay(now());
      if (day === null || day === today || asked === today) return false;
      course = null; asked = today; refresh();
      return true;
    },
  };
}

const isId = (table, id) => typeof id === 'string' && Object.hasOwn(table, id);

export function forecastModel(course) {
  if (!course || typeof course !== 'object' || !isId(FORMAT_COPY, course.format)) return null;
  const anomalies = (Array.isArray(course.anomalies) ? course.anomalies : []).filter(id => isId(ANOMALY_COPY, id));
  const bounties = (Array.isArray(course.bounties) ? course.bounties : [])
    .filter(b => b && isId(BOUNTY_COPY, b.id) && Number.isFinite(b.target) && Number.isFinite(b.reward)).slice(0, 2);
  const ship = Number.isInteger(course.ship) && SHIP_COPY[course.ship] ? course.ship : null;
  const format = FORMAT_COPY[course.format];
  return {
    weekday: Number.isInteger(course.weekday) ? WEEKDAYS[course.weekday] ?? null : null,
    format: { id: course.format, name: format.name, rule: format.rule },
    anomalies: anomalies.map(id => ({ id, name: ANOMALY_COPY[id].name, rule: ANOMALY_COPY[id].rule, bonus: anomalyBonus(id) })),
    scoreBonus: Number(course.scoreBonus) || 0,
    ship: ship === null ? null : { id: ship, name: SHIP_COPY[ship].name, personality: SHIP_COPY[ship].personality },
    bounties: bounties.map(b => ({ id: b.id, text: bountyGoal(b), reward: `+${points(b.reward)}` })),
    sector: Number.isInteger(course.sector) ? sectorName(course.sector) : null,
    // Only the format reveals Darkn1de's timing; other days keep it a surprise.
    boss: course.format === 'bossrush' ? 'Darkn1de from 0:20, round after round' : null,
  };
}

function el(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Renders the forecast into `node` (or hides it when there is no course): the format, the ship
// of the day and the anomalies as chips, then every fact in a "Course details" disclosure so
// the Daily card stays short enough to keep the launch buttons on screen.
export function renderForecast(node, course, doc = document) {
  const model = forecastModel(course);
  node.hidden = !model;
  if (!model) { node.replaceChildren(); return null; }
  const chips = el(doc, 'ul', 'forecast-chips');
  chips.setAttribute('aria-label', 'Today’s course');
  const format = el(doc, 'li', 'course-chip glass forecast-format');
  format.append(courseIcon('format', model.format.id, doc), el(doc, 'span', 'chip-name', model.format.name));
  format.title = model.format.rule;
  chips.append(format);
  if (model.ship) chips.append(el(doc, 'li', 'course-chip glass forecast-ship', `Ship of the day · ${model.ship.name}`));
  for (const a of model.anomalies) {
    const chip = el(doc, 'li', 'course-chip glass forecast-anomaly'), icon = courseIcon('anomaly', a.id, doc);
    chip.append(icon, el(doc, 'span', 'chip-name', a.name));
    if (a.bonus > 0) chip.append(el(doc, 'span', 'chip-bonus', percent(a.bonus)));
    chip.title = a.rule;
    chips.append(chip);
  }
  const more = el(doc, 'details', 'forecast-more');
  more.append(el(doc, 'summary', '', 'Course details'));
  const facts = el(doc, 'dl', 'forecast-facts');
  const fact = (term, text) => { facts.append(el(doc, 'dt', '', term), el(doc, 'dd', '', text)); };
  fact(model.format.name, model.format.rule);
  for (const a of model.anomalies) fact(a.name, a.rule);
  if (model.scoreBonus > 0) fact('Score bonus', `${percent(model.scoreBonus)} on running score`);
  // Everyone flies the ship of the day on the Daily, bought or not (ship-shop.mjs).
  if (model.ship) fact('Ship of the day', `${model.ship.name} · ${model.ship.personality}${model.ship.id ? ' Everyone flies it today, owned or not.' : ''}`);
  if (model.bounties.length) fact('Bounties', model.bounties.map(b => `${b.text} (${b.reward})`).join(' · '));
  if (model.boss) fact('Boss', model.boss);
  if (model.sector) fact('Sector', model.sector);
  more.append(facts);
  node.replaceChildren(chips, more);
  return model;
}
