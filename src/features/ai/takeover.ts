// Member takeover: a member pays one server-wide price and the whole server
// hears the personality they picked for one server-wide duration, then the
// admin's chosen personality comes back. Pure (type-only imports) so
// `node --test` can load it directly. Bounds must mirror acosmibot-core.
import type { AiConfig, AiPersonality } from './useAiConfig';

export const TAKEOVER_PRICE_MIN = 0;
export const TAKEOVER_PRICE_MAX = 1_000_000_000;
export const TAKEOVER_PRICE_DEFAULT = 1000;
export const TAKEOVER_DURATION_MIN = 5;
export const TAKEOVER_DURATION_MAX = 10_080;
export const TAKEOVER_DURATION_DEFAULT = 30;
/** Takeovers are on unless an admin turns them off. */
export const TAKEOVER_ENABLED_DEFAULT = true;

/** Acosmibot's own voice is never offered to members. */
const NEVER_OFFERED = 'default';

type TakeoverForm = Pick<
  AiConfig,
  'personality_takeover_enabled' | 'takeover_price_acosmicoins' | 'takeover_duration_minutes' | 'takeover_excluded_personality_ids'
>;

const boundedInt = (value: unknown, min: number, max: number, fallback: number) => {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return fallback;
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, Math.trunc(number))) : fallback;
};

export const normalizeTakeoverPrice = (value: unknown) =>
  boundedInt(value, TAKEOVER_PRICE_MIN, TAKEOVER_PRICE_MAX, TAKEOVER_PRICE_DEFAULT);

export const normalizeTakeoverDuration = (value: unknown) =>
  boundedInt(value, TAKEOVER_DURATION_MIN, TAKEOVER_DURATION_MAX, TAKEOVER_DURATION_DEFAULT);

/** Unique, non-empty personality ids; Acosmibot's own voice is dropped since it is never offered. */
export function normalizeTakeoverExcluded(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const ids: string[] = [];
  for (const raw of value) {
    if (typeof raw !== 'string') continue;
    const id = raw.trim();
    if (id && id !== NEVER_OFFERED && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

/** Personalities an admin can offer for a takeover (everything except Acosmibot's own voice). */
export const takeoverChoices = (personalities: AiPersonality[]) =>
  personalities.filter(item => item.id !== NEVER_OFFERED);

/** The excluded list after ticking (pickable) or unticking a personality. */
export function setTakeoverPickable(excluded: string[], id: string, pickable: boolean): string[] {
  if (id === NEVER_OFFERED) return excluded;
  return pickable ? excluded.filter(item => item !== id) : excluded.includes(id) ? excluded : [...excluded, id];
}

/** Plain messages for out-of-range values while takeovers are on; empty when the form can be saved. */
export function takeoverErrors(form: Pick<TakeoverForm, 'personality_takeover_enabled' | 'takeover_price_acosmicoins' | 'takeover_duration_minutes'>) {
  const errors: { price?: string; duration?: string } = {};
  if (!form.personality_takeover_enabled) return errors;
  const price = form.takeover_price_acosmicoins;
  const duration = form.takeover_duration_minutes;
  if (!Number.isInteger(price) || price < TAKEOVER_PRICE_MIN || price > TAKEOVER_PRICE_MAX) {
    errors.price = `Use a whole number from ${TAKEOVER_PRICE_MIN} to ${TAKEOVER_PRICE_MAX.toLocaleString('en-US')}.`;
  }
  if (!Number.isInteger(duration) || duration < TAKEOVER_DURATION_MIN || duration > TAKEOVER_DURATION_MAX) {
    errors.duration = `Use a whole number of minutes from ${TAKEOVER_DURATION_MIN} to ${TAKEOVER_DURATION_MAX.toLocaleString('en-US')}.`;
  }
  return errors;
}

/** The saved switch: on when the API does not send it. */
export const normalizeTakeoverEnabled = (value: unknown) =>
  typeof value === 'boolean' ? value : TAKEOVER_ENABLED_DEFAULT;
