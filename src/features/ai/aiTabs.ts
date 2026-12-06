// Tabs of the AI Customization page and which of them hold unsaved changes.
// Pure (type-only imports) so `node --test` can load it directly.
import type { AiConfig, AiPersonality } from './useAiConfig';

export type AiTab = 'personality' | 'shop' | 'memory' | 'behavior';

export const DEFAULT_AI_TAB: AiTab = 'personality';

export const AI_TABS: ReadonlyArray<{ id: AiTab; label: string }> = [
  { id: 'personality', label: 'Personality' },
  { id: 'shop', label: 'Member shop' },
  { id: 'memory', label: 'Memory' },
  { id: 'behavior', label: 'Behavior' },
];

/** The tab named by `?tab=`; anything unknown falls back to Personality. */
export function resolveAiTab(value: string | null | undefined): AiTab {
  return AI_TABS.some(tab => tab.id === value) ? value as AiTab : DEFAULT_AI_TAB;
}

const LISTING_KEYS = ['member_enabled', 'price_acosmicoins', 'duration_minutes'] as const;

const withoutListing = (personality: AiPersonality) => {
  const {
    member_enabled: _memberEnabled,
    price_acosmicoins: _price,
    duration_minutes: _duration,
    ...rest
  } = personality;
  return rest;
};

const listing = (personality: AiPersonality) =>
  [personality.id, ...LISTING_KEYS.map(key => personality[key])];

const TAB_KEYS: Record<Exclude<AiTab, 'personality' | 'shop'>, (keyof AiConfig)[]> = {
  memory: ['memory_enabled', 'memory_excluded_channels'],
  behavior: [
    'tools', 'web_search', 'image_moderation', 'channel_mode', 'allowed_channels', 'excluded_channels', 'timezone',
    'ambient_enabled', 'ambient_frequency', 'ambient_cooldown_seconds', 'ambient_daily_limit',
    'ambient_images_enabled', 'ambient_image_chance', 'ambient_image_cooldown_seconds', 'ambient_image_daily_limit',
  ],
};

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const pick = (config: AiConfig, keys: (keyof AiConfig)[]) => keys.map(key => config[key]);

/** Which tabs differ between the saved config and the form. */
export function dirtyAiTabs(saved: AiConfig | undefined, form: AiConfig | undefined): Record<AiTab, boolean> {
  if (!saved || !form) return { personality: false, shop: false, memory: false, behavior: false };
  return {
    personality: !same(
      [saved.active_personality_id, saved.personality_intensity, saved.personalities.map(withoutListing)],
      [form.active_personality_id, form.personality_intensity, form.personalities.map(withoutListing)],
    ),
    shop: !same(
      [saved.personality_marketplace_enabled, saved.max_active_traits, saved.traits, saved.personalities.map(listing)],
      [form.personality_marketplace_enabled, form.max_active_traits, form.traits, form.personalities.map(listing)],
    ),
    memory: !same(pick(saved, TAB_KEYS.memory), pick(form, TAB_KEYS.memory)),
    behavior: !same(pick(saved, TAB_KEYS.behavior), pick(form, TAB_KEYS.behavior)),
  };
}
