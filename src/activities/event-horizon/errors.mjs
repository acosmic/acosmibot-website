const messages = {
  bot_not_installed: 'Add Acosmibot to this server to play Event Horizon. Ask someone with Manage Server permission to install it, or play in a server where Acosmibot is already installed.',
  not_member: 'You must be a member of this server to play Event Horizon.',
  active_run_limit: 'An unfinished flight is blocking this launch. Reconnect to Discord to release your previous flights in this server.',
  session_expired: 'Your flight session expired or was replaced by another Activity. Reconnect to Discord to continue here.',
  rate_limited: 'Too many requests. Please wait a minute before retrying.',
  invalid_version: 'Event Horizon was updated. Close and reopen the Activity to fly the new version.',
  run_unavailable: 'This flight is no longer active. Start a new run.',
  ship_locked: 'That ship is locked. Buy it on its card, or fly the Wayfarer.',
  insufficient_funds: 'Your bank does not have enough Acosmicoins for this ship.',
  ships_unavailable: 'Ships are not available in this version. Close and reopen the Activity.',
};
export async function flightError(response) {
  let body;
  try { body = await response.json(); } catch { body = {}; }
  const code = typeof body?.code === 'string' ? body.code : '';
  const fallback = response.status === 401 || response.status === 403
    ? 'Your Discord session is no longer valid. Reconnect and try again.'
    : response.status === 429 ? 'Too many requests. Please wait a minute before retrying.'
    : `The verified service could not complete that request (${response.status}).`;
  // The parsed body rides along: a short balance carries the shortfall and the bank balance.
  return Object.assign(new Error(Object.hasOwn(messages, code) ? messages[code] : fallback), { code, status: response.status, body });
}
// The player-facing text for a known error code (used before any request is made).
export const errorText = code => Object.hasOwn(messages, code) ? messages[code] : '';
export const needsReconnect = error => error?.status === 401 || error?.status === 403;
