// Tabs of the AI Customization page and which of them hold unsaved changes.
// Pure (type-only imports) so `node --test` can load it directly.
import type { AiConfig } from './useAiConfig';

export type AiTab = 'personality' | 'memory' | 'behavior';

export const DEFAULT_AI_TAB: AiTab = 'behavior';

export const AI_TABS: ReadonlyArray<{ id: AiTab; label: string }> = [
  { id: 'behavior', label: 'Behavior' },
  { id: 'personality', label: 'Personality' },
  { id: 'memory', label: 'Memory' },
];

/** The tab named by `?tab=`; legacy shop links still open Personality. */
export function resolveAiTab(value: string | null | undefined): AiTab {
  if (value === 'shop') return 'personality';
  return AI_TABS.some(tab => tab.id === value) ? value as AiTab : DEFAULT_AI_TAB;
}

const TAB_KEYS: Record<AiTab, (keyof AiConfig)[]> = {
  personality: [
    'active_personality_id', 'personality_intensity', 'personalities',
    'personality_takeover_enabled', 'takeover_price_acosmicoins', 'takeover_duration_minutes', 'takeover_excluded_personality_ids',
  ],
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
  const dirty = { personality: false, memory: false, behavior: false };
  if (!saved || !form) return dirty;
  for (const tab of Object.keys(TAB_KEYS) as AiTab[]) {
    dirty[tab] = !same(pick(saved, TAB_KEYS[tab]), pick(form, TAB_KEYS[tab]));
  }
  return dirty;
}
