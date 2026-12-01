import type {
  EventHorizonDailyResultsCardData,
  EventHorizonDailyResultsEntry,
  EventHorizonFlightCardData,
} from './types';

/**
 * Event Horizon flight and Daily results cards — pure, stateless components.
 *
 * Rendered through Satori in the `render-card` Azure function. The flight card
 * (`card: 'event-horizon-flight'`) is posted by the API for every scored Daily
 * Challenge flight and for server records; the results card
 * (`card: 'event-horizon-daily-results'`) is posted by the bot when a day's
 * prizes are paid.
 *
 * Satori constraints as elsewhere: flexbox and absolute positioning only, any
 * element with more than one child is `display: flex`, interpolated text is one
 * template-string child, and no style value is ever `undefined`.
 */

export const FLIGHT_CARD_WIDTH = 1200;
export const FLIGHT_CARD_HEIGHT = 675;
export const RESULTS_CARD_WIDTH = 1200;
const RESULTS_HEADER = 196;
const RESULTS_ROW = 66;
const RESULTS_FOOTER = 92;
export const resultsCardHeight = (rows: number) =>
  RESULTS_HEADER + Math.max(1, Math.min(10, rows)) * RESULTS_ROW + RESULTS_FOOTER;

const FONT = 'Urbanist, sans-serif';
const C = {
  void: '#05060f',
  panel: 'rgba(9, 12, 28, 0.78)',
  line: 'rgba(140, 234, 255, 0.22)',
  cyan: '#8ceaff',
  amber: '#ffb86b',
  gold: '#ffd36b',
  silver: '#d5dcef',
  bronze: '#e59a63',
  text: '#ffffff',
  muted: 'rgba(222, 231, 255, 0.66)',
  faint: 'rgba(222, 231, 255, 0.42)',
} as const;

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

export function formatChallengeDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  return `${MONTHS[Number(match[2]) - 1] ?? match[2]} ${Number(match[3])}`;
}

export const formatNumber = (value: number) => Math.max(0, Math.floor(value)).toLocaleString('en-US');

export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function initial(name: string): string {
  const letter = [...name.trim()][0];
  return letter ? letter.toUpperCase() : '?';
}

/** The key art, scaled so the black hole sits behind the given point. */
function Backdrop({ url, width, height, holeX, holeY, scale, shade }: {
  url: string; width: number; height: number; holeX: number; holeY: number; scale: number; shade: string;
}) {
  // Black hole centre in the 1672x941 key art, as a fraction of its size.
  const artW = 1672 * scale, artH = 941 * scale;
  const left = holeX - artW * 0.29, top = holeY - artH * 0.31;
  return (
    <div style={{ position: 'absolute', left: 0, top: 0, width, height, display: 'flex', overflow: 'hidden', backgroundColor: C.void }}>
      {url ? (
        <img src={url} width={artW} height={artH} style={{ position: 'absolute', left, top, width: artW, height: artH }} />
      ) : (
        <div style={{ display: 'flex' }} />
      )}
      <div style={{ position: 'absolute', left: 0, top: 0, width, height, display: 'flex', backgroundImage: shade }} />
    </div>
  );
}

function Avatar({ url, name, size, ring }: { url: string; name: string; size: number; ring: string }) {
  return (
    <div
      style={{
        display: 'flex', width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center',
        border: `${Math.max(2, Math.round(size / 40))}px solid ${ring}`, backgroundColor: '#141a33', overflow: 'hidden',
        boxShadow: `0 0 ${Math.round(size / 5)}px ${ring}`,
      }}
    >
      {url ? (
        <img src={url} width={size} height={size} style={{ width: size, height: size, borderRadius: size / 2 }} />
      ) : (
        <div style={{ display: 'flex', fontSize: Math.round(size * 0.42), fontWeight: 700, color: C.cyan }}>{initial(name)}</div>
      )}
    </div>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent: string }) {
  return (
    <div
      style={{
        display: 'flex', flexDirection: 'column', width: 272, height: 104, padding: '16px 22px', borderRadius: 18,
        backgroundColor: C.panel, border: `1px solid ${C.line}`,
      }}
    >
      <div style={{ display: 'flex', fontSize: 18, fontWeight: 700, letterSpacing: 3, color: C.faint }}>{label}</div>
      <div style={{ display: 'flex', marginTop: 6, fontSize: 42, fontWeight: 700, color: accent }}>{value}</div>
    </div>
  );
}

function recordBanner(data: EventHorizonFlightCardData): { text: string; detail: string } | null {
  const previousScore = data.previousServerRecord !== null ? `Previous record ${formatNumber(data.previousServerRecord)}` : 'First server record';
  const previousCombo = data.previousComboRecord ? `Previous longest chain ${formatNumber(data.previousComboRecord)}x` : 'First combo record';
  if (data.serverRecord && data.comboRecord) return { text: 'DOUBLE SERVER RECORD', detail: `${previousScore} · ${previousCombo}` };
  if (data.serverRecord) return { text: 'NEW SERVER RECORD', detail: previousScore };
  if (data.comboRecord) return { text: 'NEW COMBO RECORD', detail: previousCombo };
  return null;
}

export function EventHorizonFlightCard({ data }: { data: EventHorizonFlightCardData }) {
  const daily = data.mode === 'daily';
  const banner = recordBanner(data);
  const accent = daily ? C.amber : C.cyan;
  const eyebrow = daily ? `DAILY CHALLENGE · ${formatChallengeDate(data.challengeDate ?? '')}` : 'RANKED FLIGHT';
  const rank = daily && data.dailyRank
    ? (data.dailyPilots ? `#${data.dailyRank} OF ${data.dailyPilots} TODAY` : `#${data.dailyRank} TODAY`)
    : '';
  return (
    <div
      style={{
        position: 'relative', display: 'flex', width: FLIGHT_CARD_WIDTH, height: FLIGHT_CARD_HEIGHT,
        fontFamily: FONT, color: C.text, overflow: 'hidden', backgroundColor: C.void,
      }}
    >
      <Backdrop
        url={data.backgroundImageUrl ?? ''} width={FLIGHT_CARD_WIDTH} height={FLIGHT_CARD_HEIGHT}
        holeX={290} holeY={338} scale={1.15}
        shade="linear-gradient(90deg, rgba(5,6,15,0.30) 0%, rgba(5,6,15,0.55) 38%, rgba(5,6,15,0.90) 58%, rgba(5,6,15,0.96) 100%)"
      />
      {/* Left: the pilot, framed by the black hole. */}
      <div style={{ position: 'absolute', left: 0, top: 0, width: 580, height: FLIGHT_CARD_HEIGHT, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <Avatar url={data.avatarUrl} name={data.playerName} size={300} ring={accent} />
        <div style={{ display: 'flex', marginTop: 28, maxWidth: 480, fontSize: 40, fontWeight: 700, color: C.text }}>{data.playerName}</div>
      </div>
      {/* Right: the flight. */}
      <div style={{ position: 'absolute', left: 600, top: 0, width: 560, height: FLIGHT_CARD_HEIGHT, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        <div style={{ display: 'flex', fontSize: 18, fontWeight: 700, letterSpacing: 5, color: C.faint }}>EVENT HORIZON</div>
        <div style={{ display: 'flex', marginTop: 4, fontSize: 24, fontWeight: 700, letterSpacing: 4, color: accent }}>{eyebrow}</div>
        {banner ? (
          <div style={{ display: 'flex', flexDirection: 'column', marginTop: 16, padding: '10px 18px', borderRadius: 14, backgroundColor: 'rgba(255,184,107,0.16)', border: `1px solid ${C.amber}` }}>
            <div style={{ display: 'flex', fontSize: 26, fontWeight: 700, letterSpacing: 3, color: C.gold }}>{banner.text}</div>
            <div style={{ display: 'flex', marginTop: 2, fontSize: 18, color: C.muted }}>{banner.detail}</div>
          </div>
        ) : (
          <div style={{ display: 'flex' }} />
        )}
        <div style={{ display: 'flex', marginTop: 18, fontSize: 18, fontWeight: 700, letterSpacing: 4, color: C.faint }}>SCORE</div>
        <div style={{ display: 'flex', fontSize: 112, fontWeight: 700, lineHeight: 1, color: C.text }}>{formatNumber(data.score)}</div>
        {rank ? (
          <div style={{ display: 'flex', marginTop: 14, alignSelf: 'flex-start', padding: '6px 16px', borderRadius: 999, backgroundColor: accent, color: '#1a1206', fontSize: 22, fontWeight: 700, letterSpacing: 2 }}>{rank}</div>
        ) : (
          <div style={{ display: 'flex' }} />
        )}
        <div style={{ display: 'flex', flexWrap: 'wrap', marginTop: 26, width: 560, gap: 16 }}>
          <Stat label="SURVIVED" value={formatClock(data.survivalSeconds)} accent={C.text} />
          <Stat label="LONGEST CHAIN" value={`${formatNumber(data.maxCombo)}x`} accent={data.comboRecord ? C.gold : C.cyan} />
          <Stat label="CLOSE CALLS" value={formatNumber(data.nearMisses)} accent={C.text} />
          <Stat label="SHARDS" value={formatNumber(data.shards)} accent={C.cyan} />
        </div>
      </div>
    </div>
  );
}

const PLACE_COLORS = [C.gold, C.silver, C.bronze];

function ResultsRow({ entry, top }: { entry: EventHorizonDailyResultsEntry; top: number }) {
  const medal = PLACE_COLORS[entry.place - 1];
  const paid = entry.amount > 0;
  return (
    <div
      style={{
        position: 'absolute', left: 48, top, width: RESULTS_CARD_WIDTH - 96, height: RESULTS_ROW - 10,
        display: 'flex', alignItems: 'center', padding: '0 20px', borderRadius: 16,
        backgroundColor: entry.place === 1 ? 'rgba(255,211,107,0.14)' : C.panel,
        border: `1px solid ${entry.place === 1 ? 'rgba(255,211,107,0.55)' : C.line}`,
      }}
    >
      <div
        style={{
          display: 'flex', width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
          backgroundColor: medal ?? 'rgba(140,234,255,0.12)', color: medal ? '#1a1206' : C.muted, fontSize: 20, fontWeight: 700,
        }}
      >
        {String(entry.place)}
      </div>
      <div style={{ display: 'flex', marginLeft: 16 }}>
        <Avatar url={entry.avatarUrl} name={entry.name} size={42} ring={medal ?? C.line} />
      </div>
      <div style={{ display: 'flex', marginLeft: 16, width: 330, fontSize: 26, fontWeight: 700, color: C.text, overflow: 'hidden' }}>{entry.name}</div>
      <div style={{ display: 'flex', width: 190, justifyContent: 'flex-end', fontSize: 28, fontWeight: 700, color: C.text }}>{formatNumber(entry.score)}</div>
      <div style={{ display: 'flex', width: 110, justifyContent: 'flex-end', fontSize: 22, color: C.muted }}>{formatClock(entry.survivalSeconds)}</div>
      <div style={{ display: 'flex', width: 110, justifyContent: 'flex-end', fontSize: 22, color: C.cyan }}>{`${formatNumber(entry.maxCombo)}x`}</div>
      <div style={{ display: 'flex', width: 170, justifyContent: 'flex-end', fontSize: 24, fontWeight: 700, color: paid ? C.amber : C.faint }}>
        {paid ? `+${formatNumber(entry.amount)}` : '—'}
      </div>
    </div>
  );
}

export function EventHorizonDailyResultsCard({ data }: { data: EventHorizonDailyResultsCardData }) {
  const entries = data.entries.slice(0, 10);
  const height = resultsCardHeight(entries.length);
  const cut = data.pilots < data.fullPilots;
  const footer = cut
    ? `${data.pilots} ${data.pilots === 1 ? 'pilot' : 'pilots'} flew · fewer than ${data.fullPilots}, so prizes were cut to ${data.pilots}/${data.fullPilots} · ${formatNumber(data.totalPaid)} Acosmicoins paid`
    : `${data.pilots} pilots flew the same course · ${formatNumber(data.totalPaid)} Acosmicoins paid to the top ${Math.min(5, data.pilots)}`;
  return (
    <div
      style={{
        position: 'relative', display: 'flex', width: RESULTS_CARD_WIDTH, height,
        fontFamily: FONT, color: C.text, overflow: 'hidden', backgroundColor: C.void,
      }}
    >
      <Backdrop
        url={data.backgroundImageUrl ?? ''} width={RESULTS_CARD_WIDTH} height={height}
        holeX={575} holeY={120} scale={1.2}
        shade="linear-gradient(180deg, rgba(5,6,15,0.50) 0%, rgba(5,6,15,0.86) 17%, rgba(5,6,15,0.985) 26%, rgba(5,6,15,0.985) 100%)"
      />
      <div style={{ position: 'absolute', left: 48, top: 44, display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', fontSize: 20, fontWeight: 700, letterSpacing: 4, color: C.amber }}>
          {`EVENT HORIZON · DAILY CHALLENGE · ${formatChallengeDate(data.challengeDate)}`}
        </div>
        <div style={{ display: 'flex', marginTop: 8, fontSize: 54, fontWeight: 700, color: C.text }}>Final standings</div>
      </div>
      <div style={{ position: 'absolute', left: 68, top: RESULTS_HEADER - 30, width: RESULTS_CARD_WIDTH - 136, display: 'flex', fontSize: 16, fontWeight: 700, letterSpacing: 3, color: C.faint }}>
        <div style={{ display: 'flex', width: 444 }}>PILOT</div>
        <div style={{ display: 'flex', width: 190, justifyContent: 'flex-end' }}>SCORE</div>
        <div style={{ display: 'flex', width: 110, justifyContent: 'flex-end' }}>TIME</div>
        <div style={{ display: 'flex', width: 110, justifyContent: 'flex-end' }}>CHAIN</div>
        <div style={{ display: 'flex', width: 170, justifyContent: 'flex-end' }}>PRIZE</div>
      </div>
      {entries.map((entry, index) => (
        <ResultsRow key={entry.place} entry={entry} top={RESULTS_HEADER + index * RESULTS_ROW} />
      ))}
      <div style={{ position: 'absolute', left: 48, top: height - RESULTS_FOOTER + 26, width: RESULTS_CARD_WIDTH - 96, display: 'flex', justifyContent: 'space-between', fontSize: 20, color: C.muted }}>
        <div style={{ display: 'flex' }}>{footer}</div>
        <div style={{ display: 'flex', color: C.cyan, fontWeight: 700 }}>New course is live</div>
      </div>
    </div>
  );
}
