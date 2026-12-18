// How a flight is set up: engine version, seeds and flags, the POST /runs body,
// and the pilot's remembered ship. Pure helpers, so they are unit tested.
import { SHIPS } from './sim.mjs';

export const ENGINE_VERSION = 'event-horizon-v13';
// The lobby and the spectator placeholder animate a fixed standard course.
export const LOBBY_SEED = 42;
const SHIP_KEY = 'eh-ship';
const SHIP_MASK = 3;

// The ship is the seed's two low bits (engine rule). Casual flights pick their own
// random seed and force those bits; a seed of 0 would become 1 inside the engine
// and change the ship, so it is replaced by 4 (also ship 0).
export function casualSeed(ship, random32) {
  const seed = ((random32 >>> 0) & ~SHIP_MASK | (ship & SHIP_MASK)) >>> 0;
  return seed || SHIP_MASK + 1;
}

// Engine flags: bit 0 Daily, bits 1-3 the UTC weekday (0 Monday .. 6 Sunday).
export const dailyFlags = weekday => (1 | ((weekday & 7) << 1)) >>> 0;
export const utcWeekday = (now = Date.now()) => (new Date(now).getUTCDay() + 6) % 7;

// Arguments for createRun from a ticket. The server's flags are authoritative; an
// override only ever exists on dev casual tickets (labs), never on ranked ones.
export function runArgs(ticket) {
  const seed = ticket.seed >>> 0, flags = Number.isInteger(ticket.flags) ? ticket.flags >>> 0 : 0;
  return ticket.override ? [seed, flags, ticket.override] : [seed, flags];
}

// POST /runs body. `ship` is sent for standard flights only: the server rejects it on a Daily.
export function runRequest(mode, ship) {
  return mode === 'daily' ? { version: ENGINE_VERSION, mode: 'daily' } : { version: ENGINE_VERSION, ship: validShip(ship) };
}

export const validShip = id => Number.isInteger(id) && id >= 0 && id < SHIPS.length ? id : 0;
export function readShip(storage) {
  try { return validShip(Number.parseInt(storage?.getItem(SHIP_KEY) ?? '', 10)); } catch { return 0; }
}
export function saveShip(storage, id) {
  const ship = validShip(id);
  try { storage?.setItem(SHIP_KEY, String(ship)); } catch { /* webview storage is optional */ }
  return ship;
}
