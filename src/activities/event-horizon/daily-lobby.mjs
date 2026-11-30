// One Daily Challenge attempt per pilot per server each UTC day. Before it is
// used, the lobby offers only the Daily button; afterwards only Launch flight.
// The server enforces the same rule when a Daily run is requested.
export const utcDay = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);

// attemptedDay: the UTC day whose attempt this pilot has used (from the API's
// auth `daily` status or a Daily ticket), or null.
export function dailyOffered({ ranked, casual, watching = false, attemptedDay = null, now = Date.now() }) {
  return !!ranked && !casual && !watching && attemptedDay !== utcDay(now);
}

// The UTC day the API says was used, or null when today's attempt is still open.
export function attemptedFromAuth(daily) {
  return daily && daily.attempted === true && typeof daily.challengeDate === 'string' ? daily.challengeDate : null;
}
