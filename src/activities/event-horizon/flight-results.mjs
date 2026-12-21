// Results screen copy for v13: a format-aware heading, the course summary,
// bounties, gates and power-ups. Pure model plus a small DOM renderer.
import { ANOMALY_COPY, BOUNTY_COPY, FINISH_COPY, FORMAT_COPY, GATE_COPY, POWERUP_COPY, anomalyBonus, bountyProgress,
  curseBonus, finishKind, gateKind, percent, points, shipName } from './course-copy.mjs';
import { courseIcon } from './course-icons.mjs';

export const completed = run => !run.alive && run.cause === 'complete';

// lost: the season's usual crash headline (for example "ORBIT LOST").
export function resultHeading(run, lost) {
  const format = run.course?.format;
  if (completed(run)) return FINISH_COPY[finishKind(run)].heading;
  if (format === 'bossrush') return (run.bossRound || 0) > 0 ? `BOSS RUSH · ${run.bossRound} ROUND${run.bossRound === 1 ? '' : 'S'} CLEARED` : 'BOSS RUSH OVER';
  if (format === 'sprint') return 'SPRINT CUT SHORT';
  if (format === 'depth') return 'DEPTH RUN OVER';
  return lost;
}

export function completeDescription(run, log) {
  // Only a sprint has a finish bonus; the ten-minute limit never says "+0".
  const bonus = log?.finishBonus > 0 ? ` Finish bonus +${points(log.finishBonus)}.` : '';
  return `${FINISH_COPY[finishKind(run)].text}${bonus}`;
}

// Lines for the course summary list: [{term, text, kind?, icon?, items?}]. `icon` is a
// course-icons id ({group, id}); `items` splits a line into icon chips for the screen.
export function resultLines(run, log = {}) {
  const course = run.course;
  if (!course) return [];
  const lines = [];
  const anomalies = course.anomalies.map(id => `${ANOMALY_COPY[id]?.name ?? id}${anomalyBonus(id) > 0 ? ` ${percent(anomalyBonus(id))}` : ''}`);
  lines.push({ term: 'Course', text: `${course.daily ? 'Daily · ' : ''}${FORMAT_COPY[course.format]?.name ?? course.format} · ${anomalies.join(', ') || 'No anomalies'} · ${shipName(course.ship)}`, icon: { group: 'format', id: course.format } });
  const curse = (log.gates ?? []).filter(id => gateKind(id) === 'curse').reduce((sum, id) => sum + curseBonus(id), 0);
  const total = course.scoreBonus + curse;
  if (total > 0) lines.push({ term: 'Score bonus', text: `${percent(total)} on running score${curse > 0 ? ` (curses ${percent(curse)})` : ''}`, icon: { group: 'misc', id: 'bonus' } });
  const bountyText = b => b.done ? `${BOUNTY_COPY[b.id]?.name} done · +${points(b.reward)}` : `${BOUNTY_COPY[b.id]?.name} ${bountyProgress(run, b).label}`;
  lines.push({ term: 'Bounties', text: run.bounties.map(bountyText).join(' · '), kind: run.bounties.some(b => b.done) ? 'good' : '',
    items: run.bounties.map(b => ({ text: bountyText(b), icon: b.done ? { group: 'misc', id: 'check' } : { group: 'bounty', id: b.id }, kind: b.done ? 'good' : '' })) });
  const gates = log.gates ?? [];
  const gateText = id => `${GATE_COPY[id]?.name ?? id}${gateKind(id) === 'curse' ? ' (curse)' : ''}`;
  lines.push({ term: 'Gates', text: gates.length ? gates.map(gateText).join(', ') : 'None taken',
    items: gates.map(id => ({ text: gateText(id), icon: { group: 'gate', id }, kind: gateKind(id) === 'curse' ? 'curse' : 'boon' })) });
  const ups = Object.entries(log.powerups ?? {});
  const upText = ([id, n]) => `${POWERUP_COPY[id]?.name ?? id}${n > 1 ? ` ×${n}` : ''}`;
  lines.push({ term: 'Power-ups', text: ups.length ? ups.map(upText).join(', ') : 'None collected',
    items: ups.map(entry => ({ text: upText(entry), icon: { group: 'powerup', id: entry[0] }, kind: 'powerup' })) });
  if (course.format === 'bossrush' || (run.bossRound || 0) > 0) lines.push({ term: 'Darkn1de', text: `${run.bossRound || 0} defeated`, icon: { group: 'format', id: 'bossrush' } });
  return lines;
}

// Weekly league: "resets Monday 00:00 UTC · in 2d 5h" from the server's resetsAt.
export function weeklyReset(resetsAt, now = Date.now()) {
  const at = Date.parse(resetsAt);
  if (!Number.isFinite(at)) return 'Resets Monday 00:00 UTC.';
  const minutes = Math.max(1, Math.ceil((at - now) / 60000)), days = Math.floor(minutes / 1440), hours = Math.floor(minutes % 1440 / 60);
  return `Resets Monday 00:00 UTC · in ${days ? `${days}d ${hours}h` : hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`}.`;
}
// The weekly league line shown after a Daily (from GET /weekly).
export function weeklyStanding(data) {
  if (!data) return '';
  const day = Number.isInteger(data.dayIndex) ? ` · day ${data.dayIndex + 1} of 7` : '';
  if (!data.self) return `Weekly league: no Daily score yet this week${day}.`;
  const s = data.self, days = Number(s.days) || 0;
  return `Weekly league: #${s.rank}${data.pilots ? ` of ${points(data.pilots)}` : ''} · ${points(s.score)} total · ${days} day${days === 1 ? '' : 's'} flown${day}.`;
}

// Each row arrives in sequence (--i drives the CSS stagger); icons are decorative.
export function renderResultLines(node, lines, doc = document) {
  const span = (className, text) => { const n = doc.createElement('span'); n.className = className; if (text !== undefined) n.textContent = text; return n; };
  const iconBox = icon => { const box = span('summary-icon'); box.append(courseIcon(icon.group, icon.id, doc)); return box; };
  node.replaceChildren(...lines.flatMap((line, i) => {
    const dt = doc.createElement('dt'), dd = doc.createElement('dd');
    dt.textContent = line.term;
    if (line.items?.length) {
      for (const item of line.items) {
        const chip = span('summary-item');
        if (item.kind) chip.dataset.kind = item.kind;
        chip.append(iconBox(item.icon), span('summary-text', item.text));
        dd.append(chip);
      }
    } else {
      if (line.icon) dd.append(iconBox(line.icon));
      dd.append(span('summary-text', line.text));
    }
    if (line.kind) dd.dataset.kind = line.kind;
    dt.style.setProperty('--i', String(i)); dd.style.setProperty('--i', String(i));
    return [dt, dd];
  }));
  node.hidden = lines.length === 0;
}

