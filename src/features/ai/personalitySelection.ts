// Pure rules for choosing and copying the server's AI personality. Kept free
// of runtime imports so `node --test` can load this file directly.
import type { AiConfig, AiPersonality } from './useAiConfig';

export const DEFAULT_PERSONALITY_ID = 'default';
export const MAX_CUSTOM_PERSONALITIES = 12;
/** Intensity a voice starts at when the server moves off plain Acosmibot. */
export const SWITCH_FROM_DEFAULT_INTENSITY = 3;

type SelectionForm = Pick<AiConfig, 'active_personality_id' | 'personalities'>;

/**
 * The member's timed personality running in the SAVED config, or null. While
 * one runs, core stores the server's base personality as Acosmibot whatever is
 * saved, so the dashboard must not offer to change it. Timed traits do not count.
 */
export function activeTimedPersonality(
  saved: Pick<AiConfig, 'active_personality_effect'> | undefined,
  now: number = Date.now(),
): AiConfig['active_personality_effect'] {
  const effect = saved?.active_personality_effect;
  if (!effect) return null;
  const expires = Date.parse(effect.expires_at);
  return Number.isFinite(expires) && expires > now ? effect : null;
}

/** A name not used by any item yet, at most 48 characters. */
export function uniqueName(base: string, items: { name: string }[]): string {
  let name = base.slice(0, 48);
  for (let i = 2; items.some(item => item.name.toLowerCase() === name.toLowerCase()); i++) {
    const suffix = ` ${i}`;
    name = `${base.slice(0, 48 - suffix.length)}${suffix}`;
  }
  return name;
}

export const customCount = (personalities: AiPersonality[]) =>
  personalities.filter(item => !item.built_in).length;

/**
 * Form changes that make `id` the server's chosen personality. Moving from
 * the default Acosmibot to another voice starts intensity at 3 of 5 (the
 * slider has no effect on Acosmibot, so the stored value may be stale).
 * Intensity is never changed in any other case.
 */
export function choosePersonality(form: SelectionForm, id: string): Partial<AiConfig> {
  const target = form.personalities.find(item => item.id === id);
  if (!target || form.active_personality_id === id) return {};
  return {
    active_personality_id: target.id,
    instructions: target.instructions,
    ...(form.active_personality_id === DEFAULT_PERSONALITY_ID && target.id !== DEFAULT_PERSONALITY_ID
      ? { personality_intensity: SWITCH_FROM_DEFAULT_INTENSITY }
      : {}),
  };
}

/** A new custom personality copied from `source` (not yet added to the form). */
export function copyOf(source: AiPersonality, newId: string, personalities: AiPersonality[]): AiPersonality {
  return {
    id: newId,
    name: uniqueName(`${source.name} Copy`, personalities),
    instructions: '',
    built_in: false,
    profile: structuredClone(source.profile),
    member_enabled: false,
    price_acosmicoins: 0,
    duration_minutes: 10,
    legacy_unstructured: false,
  };
}

/**
 * Form changes that add an editable copy of `sourceId`. When the source is the
 * server's chosen personality, the choice moves to the copy so saving puts the
 * edited copy live, not the untouched original (unless `keepSelection`, used
 * while a member's timed personality runs). Returns null when the source
 * does not exist or the custom-personality limit is reached.
 */
export function customizePersonality(
  form: SelectionForm,
  sourceId: string,
  newId: string,
  options: { keepSelection?: boolean } = {},
): Partial<AiConfig> | null {
  const source = form.personalities.find(item => item.id === sourceId);
  if (!source || customCount(form.personalities) >= MAX_CUSTOM_PERSONALITIES) return null;
  const copy = copyOf(source, newId, form.personalities);
  const personalities = [...form.personalities, copy];
  if (options.keepSelection || form.active_personality_id !== sourceId) return { personalities };
  return { personalities, ...choosePersonality({ ...form, personalities }, copy.id) };
}

/** Form changes that add a new custom personality built from `profile`. */
export function createPersonality(
  form: SelectionForm,
  newId: string,
  profile: AiPersonality['profile'],
): Partial<AiConfig> | null {
  if (customCount(form.personalities) >= MAX_CUSTOM_PERSONALITIES) return null;
  const personality: AiPersonality = {
    id: newId,
    name: uniqueName('My Personality', form.personalities),
    instructions: '',
    built_in: false,
    profile: structuredClone(profile),
    member_enabled: false,
    price_acosmicoins: 0,
    duration_minutes: 10,
    legacy_unstructured: false,
  };
  return { personalities: [...form.personalities, personality] };
}

/**
 * Form changes that remove a custom personality. Removing the chosen one
 * returns the server to Acosmibot. Built-ins and a personality a member is
 * currently using (`leasedId`) cannot be removed; those return null.
 */
export function removePersonality(form: SelectionForm, id: string, leasedId?: string | null): Partial<AiConfig> | null {
  const target = form.personalities.find(item => item.id === id);
  if (!target || target.built_in || leasedId === id) return null;
  const fallback = form.personalities.find(item => item.id === DEFAULT_PERSONALITY_ID);
  return {
    personalities: form.personalities.filter(item => item.id !== id),
    ...(form.active_personality_id === id && fallback
      ? { active_personality_id: fallback.id, instructions: fallback.instructions }
      : {}),
  };
}
