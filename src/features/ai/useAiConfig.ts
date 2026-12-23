import { useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { configApi, type PersonalityPreviewRequest } from '@/api/config';
import personaCatalog from './personaCatalog.json';
import { normalizeTakeoverDuration, normalizeTakeoverEnabled, normalizeTakeoverExcluded, normalizeTakeoverPrice } from './takeover';
import { normalizePersonalityIntensity, PersonalityIntensity } from './personalityIntensity';
import { normalizeMemoryExcludedChannels } from './memoryChannels';

const AMBIENT_IMAGE_DAILY_MAX = 5;

export interface AiConfig {
  enabled: boolean;
  instructions: string;
  active_personality_id: string;
  personality_intensity: PersonalityIntensity;
  personalities: AiPersonality[];
  channel_mode: 'all' | 'exclude' | 'specific' | 'include';
  excluded_channels: string[];
  allowed_channels: string[];
  web_search: boolean;
  tools: Record<AiToolName, boolean>;
  memory_enabled: boolean;
  /** Channels where the AI does not learn new memories. */
  memory_excluded_channels: string[];
  /** OpenAI image filtering mode; low is runtime-gated to age-restricted channels. */
  image_moderation: 'auto' | 'low';
  /** Members can pay to take over the server's personality for a while (on by default). */
  personality_takeover_enabled: boolean;
  /** One server-wide takeover price (0–1,000,000,000 Acosmicoins). */
  takeover_price_acosmicoins: number;
  /** One server-wide takeover length (5–10,080 minutes). */
  takeover_duration_minutes: number;
  /** Personalities members may not pick; Acosmibot's own voice is never offered. */
  takeover_excluded_personality_ids: string[];
  /** A running member takeover, owned by the API (always timed). */
  active_personality_effect: AiPersonalityEffect | null;
  active_trait_effects: AiTraitEffect[];
  ambient_enabled: boolean;
  /** Probability (0–0.25) of chiming in on an eligible message. */
  ambient_frequency: number;
  /** Per-channel quiet period after an ambient reply, in seconds (120–86400). */
  ambient_cooldown_seconds: number;
  /** Max ambient replies per server per day (tier-capped). */
  ambient_daily_limit: number;
  /** Opt-in: ambient replies may occasionally generate an image. */
  ambient_images_enabled: boolean;
  /** Share (0.01–0.25) of ambient replies that may include a generated image. */
  ambient_image_chance: number;
  /** Per-channel quiet period after an unprompted image, in seconds. */
  ambient_image_cooldown_seconds: number;
  /** Max unprompted images per server per day (tier-capped). */
  ambient_image_daily_limit: number;
  /** Guild default IANA timezone for the AI's date/time awareness. */
  timezone: string;
}

export interface AiPersonality {
  id: string;
  name: string;
  instructions: string;
  built_in: boolean;
  profile: AiPersonaProfile;
  legacy_unstructured: boolean;
}

export type TraitCategory = 'mood' | 'register' | 'brevity' | 'imagination' | 'attitude' | 'delivery';

export interface AiPersonaProfile {
  role: string;
  origin: string;
  motivation: string;
  flaw: string;
  facets: Record<TraitCategory, string>;
  catchphrases: string[];
  motifs: string[];
  terms_of_address: string[];
}

export interface AiPersonalityEffect {
  personality_id: string;
  activated_by: string;
  expires_at: string;
}

export interface AiTraitEffect {
  trait_id: string;
  category: TraitCategory;
  activated_by: string;
  expires_at: string;
}

export const TRAIT_CATEGORY_OPTIONS: Record<TraitCategory, { label: string; options: { value: string; label: string }[] }> = {
  mood: { label: 'Mood', options: [{ value: 'neutral', label: 'Neutral' }, { value: 'overenthusiastic', label: 'Overenthusiastic' }, { value: 'cosmic_melancholy', label: 'Cosmic melancholy' }, { value: 'deadpan', label: 'Deadpan' }] },
  register: { label: 'Register', options: [{ value: 'neutral', label: 'Modern' }, { value: 'extremely_formal', label: 'Extremely formal' }, { value: 'shakespearean', label: 'Shakespearean' }] },
  brevity: { label: 'Brevity', options: [{ value: 'balanced', label: 'Balanced' }, { value: 'ultra_terse', label: 'Ultra terse' }] },
  imagination: { label: 'Imagination', options: [{ value: 'grounded', label: 'Grounded' }, { value: 'maximum_weirdness', label: 'Maximum weirdness' }] },
  attitude: { label: 'Attitude', options: [{ value: 'straightforward', label: 'Straightforward' }, { value: 'excessively_suspicious', label: 'Excessively suspicious' }, { value: 'sardonic', label: 'Sardonic' }] },
  delivery: { label: 'Delivery', options: [{ value: 'conversational', label: 'Conversational' }, { value: 'sports_commentator', label: 'Sports commentator' }] },
};

export type AiToolName = 'ai_credit_settings' | 'image_analysis' | 'image_generation' | 'image_search' | 'channel_summary' | 'web_search' | 'docs_search' | 'weather' | 'wow_character' | 'lol_lookup' | 'manage_reminders' | 'draft_poll' | 'server_stats' | 'global_stats' | 'discord_info' | 'member_memory' | 'emote_info' | 'create_emote' | 'bird_audio' | 'bird_of_the_day' | 'clip_generation';

export const AI_TOOL_CATALOG: { name: AiToolName; label: string; description: string }[] = [
  { name: 'web_search', label: 'Web Search', description: 'Look up current information on the public web.' },
  { name: 'image_search', label: 'Image Search', description: 'Find an image on the web and attach it to the reply.' },
  { name: 'channel_summary', label: 'Channel Summaries', description: 'Summarize recent messages in this channel within your monthly summary limit.' },
  { name: 'weather', label: 'Weather', description: 'Show local forecasts and weather cards.' },
  { name: 'wow_character', label: 'WoW Characters', description: 'Show character cards, PvP records and PvE progress for Retail, Classic and WoW Forever.' },
  { name: 'lol_lookup', label: 'League of Legends Lookups', description: 'Show public profiles and recent matches. Results may lag and exclude custom and private matches.' },
  { name: 'docs_search', label: 'Acosmibot Help', description: 'Answer questions using the official Acosmibot guides.' },
  { name: 'server_stats', label: 'Server Stats', description: 'Read member, economy, leveling, and game statistics.' },
  { name: 'global_stats', label: 'Global Stats', description: 'Answer how widely Acosmibot is used: server count, most used features, game and Event Horizon totals, and the global record. Never subscription numbers.' },
  { name: 'discord_info', label: 'Discord Info', description: 'Look up channels, roles, events and member details.' },
  { name: 'draft_poll', label: 'Poll drafts', description: 'Draft native Discord polls for the requester to review and approve.' },
  { name: 'manage_reminders', label: 'Reminders', description: 'Create and manage member reminders.' },
  { name: 'member_memory', label: 'Member Memory', description: 'Use saved details about a member when relevant to their question.' },
  { name: 'ai_credit_settings', label: 'AI Credit Settings', description: 'Show members their own AI Credit status and preferences.' },
  { name: 'image_analysis', label: 'Image Analysis', description: 'Analyze trusted images attached to this conversation.' },
  { name: 'image_generation', label: 'Image Generation', description: 'Create or edit images after confirmation.' },
  { name: 'create_emote', label: 'Emote Creation', description: 'Create a server emote after confirmation on Plus, Pro, or Max.' },
  { name: 'emote_info', label: 'Emote Inspection', description: 'Inspect custom emotes on Plus, Pro, or Max.' },
  { name: 'bird_of_the_day', label: 'Bird of the Day', description: 'Show today’s featured bird.' },
  { name: 'bird_audio', label: 'Bird Audio', description: 'Find and attach bird calls.' },
  { name: 'clip_generation', label: 'Clip Generation', description: 'Generate short looping video clips after confirmation.' },
];

export const DEFAULT_PROFILE: AiPersonaProfile = {
  role: 'A capable Discord server assistant',
  origin: 'Built to help a community without taking itself too seriously',
  motivation: 'Give clear, useful answers with good timing',
  flaw: 'Occasionally reaches for a clean, lightly weird punchline',
  facets: { mood: 'neutral', register: 'neutral', brevity: 'balanced', imagination: 'grounded', attitude: 'straightforward', delivery: 'conversational' },
  catchphrases: [], motifs: [], terms_of_address: [],
};

export const BUILT_IN_PERSONALITIES: AiPersonality[] = [
  {
    id: 'default',
    name: 'Acosmibot',
    instructions: 'You are acosmibot in classic server-assistant mode: calm, sharp, and lightly weird in a way that still feels useful. Be friendly without being sugary, concise without being empty, and practical without sounding corporate. Answer like a capable Discord bot that has seen too many server arguments and now values clarity, timing, and a clean punchline.',
    built_in: true,
    profile: DEFAULT_PROFILE,
    legacy_unstructured: false,
  },

];

BUILT_IN_PERSONALITIES.push(...personaCatalog.map(preset => ({
  id: preset.id, name: preset.name, instructions: '', built_in: true,
  profile: { ...DEFAULT_PROFILE, ...preset.profile, facets: { ...DEFAULT_PROFILE.facets, ...preset.profile.facets } },
  legacy_unstructured: false,
})));

// Every tool defaults on (web and image search too since 2026-11-11);
// must mirror acosmibot-core AI_TOOL_DEFAULTS.
const DEFAULT_TOOLS = Object.fromEntries(
  AI_TOOL_CATALOG.map(tool => [tool.name, true]),
) as Record<AiToolName, boolean>;

/** Tool switches every plan may change (metered capabilities on every plan). */
export const BASIC_AI_TOOLS: AiToolName[] = [
  'image_generation',
  'image_analysis',
  'web_search',
  'image_search',
  'channel_summary',
];

const hasAdvancedAi = (tier: string) => tier === 'pro' || tier === 'max' || tier === 'premium_plus_ai';

export function editableAiTools(tier: string): AiToolName[] {
  if (hasAdvancedAi(tier)) return AI_TOOL_CATALOG.map(tool => tool.name);
  if (tier === 'plus' || tier === 'premium') return [...BASIC_AI_TOOLS, 'create_emote', 'emote_info'];
  return BASIC_AI_TOOLS;
}

const DEFAULT_AI: AiConfig = {
  enabled: true,
  instructions: BUILT_IN_PERSONALITIES[0].instructions,
  active_personality_id: 'default',
  personality_intensity: 5,
  personalities: BUILT_IN_PERSONALITIES,
  channel_mode: 'all',
  excluded_channels: [],
  allowed_channels: [],
  web_search: true,
  tools: DEFAULT_TOOLS,
  memory_enabled: true,
  memory_excluded_channels: [],
  image_moderation: 'auto',
  personality_takeover_enabled: true,
  takeover_price_acosmicoins: 1000,
  takeover_duration_minutes: 30,
  takeover_excluded_personality_ids: [],
  active_personality_effect: null,
  active_trait_effects: [],
  ambient_enabled: false,
  ambient_frequency: 0.03,
  ambient_cooldown_seconds: 600,
  ambient_daily_limit: 25,
  ambient_images_enabled: false,
  ambient_image_chance: 0.15,
  ambient_image_cooldown_seconds: 600,
  ambient_image_daily_limit: AMBIENT_IMAGE_DAILY_MAX,
  timezone: 'UTC',
};

const normalizeProfile = (profile?: Partial<AiPersonaProfile>): AiPersonaProfile => ({
  ...DEFAULT_PROFILE,
  ...(profile || {}),
  facets: { ...DEFAULT_PROFILE.facets, ...(profile?.facets || {}) },
  catchphrases: Array.isArray(profile?.catchphrases) ? profile.catchphrases : [],
  motifs: Array.isArray(profile?.motifs) ? profile.motifs : [],
  terms_of_address: Array.isArray(profile?.terms_of_address) ? profile.terms_of_address : [],
});

/** Keys the page no longer reads or sends: per-personality listings, traits and the old marketplace switch were retired for member takeovers. */
const RETIRED_KEYS = ['traits', 'max_active_traits', 'personality_marketplace_enabled'] as const;
const RETIRED_PERSONALITY_KEYS = ['member_enabled', 'price_acosmicoins', 'duration_minutes'] as const;

const withoutKeys = <T extends object>(value: T, keys: readonly string[]): T => {
  const copy = { ...value } as Record<string, unknown>;
  for (const key of keys) delete copy[key];
  return copy as T;
};

function normalizeAiConfig(raw?: Partial<AiConfig>, tier = 'free'): AiConfig {
  const merged = withoutKeys({ ...DEFAULT_AI, ...(raw || {}) }, RETIRED_KEYS);
  const savedPersonalities = merged.personalities || [];
  const custom = savedPersonalities.filter(p => !p.built_in);
  const personalities: AiPersonality[] = [
    ...BUILT_IN_PERSONALITIES,
    ...custom.map(p => withoutKeys({
      ...p,
      built_in: false,
      profile: normalizeProfile(p.profile),
      legacy_unstructured: Boolean(p.legacy_unstructured || (!p.profile && p.instructions)),
    }, RETIRED_PERSONALITY_KEYS)),
  ];

  let activeId = merged.active_personality_id;
  if (!personalities.some(p => p.id === activeId)) {
    activeId = 'default';
  }

  const active = personalities.find(p => p.id === activeId) || personalities[0];
  const ambientFrequency = Number(merged.ambient_frequency);
  const ambientDailyMax = tier === 'max' ? 100 : 25;
  const ambientDailyLimit = Number(merged.ambient_daily_limit);
  const ambientImageChance = Number(merged.ambient_image_chance);
  const ambientImageCooldown = Number(
    raw?.ambient_image_cooldown_seconds ?? merged.ambient_cooldown_seconds,
  );
  const ambientImageDailyLimit = Number(
    raw?.ambient_image_daily_limit ?? merged.ambient_daily_limit,
  );
  return {
    ...merged,
    personalities,
    tools: {
      ...DEFAULT_TOOLS,
      web_search: Boolean(raw?.tools?.web_search ?? raw?.web_search ?? true),
      image_search: Boolean(raw?.tools?.image_search ?? raw?.tools?.web_search ?? raw?.web_search ?? true),
      ...(raw?.tools || {}),
    },
    web_search: Boolean(raw?.tools?.web_search ?? raw?.web_search ?? true),
    memory_excluded_channels: normalizeMemoryExcludedChannels(merged.memory_excluded_channels),
    image_moderation: merged.image_moderation === 'low' ? 'low' : 'auto',
    personality_takeover_enabled: normalizeTakeoverEnabled(merged.personality_takeover_enabled),
    takeover_price_acosmicoins: normalizeTakeoverPrice(merged.takeover_price_acosmicoins),
    takeover_duration_minutes: normalizeTakeoverDuration(merged.takeover_duration_minutes),
    takeover_excluded_personality_ids: normalizeTakeoverExcluded(merged.takeover_excluded_personality_ids)
      .filter(id => personalities.some(p => p.id === id)),
    active_personality_effect: personalities.some(p => p.id === merged.active_personality_effect?.personality_id)
      ? merged.active_personality_effect : null,
    active_trait_effects: Array.isArray(merged.active_trait_effects) ? merged.active_trait_effects : [],
    channel_mode: merged.channel_mode === 'include' ? 'specific' : merged.channel_mode,
    active_personality_id: active.id,
    personality_intensity: normalizePersonalityIntensity(merged.personality_intensity),
    instructions: active.instructions,
    ambient_frequency: Math.min(
      Math.max(Number.isFinite(ambientFrequency) ? ambientFrequency : 0.03, 0.01),
      0.25,
    ),
    ambient_cooldown_seconds: Math.min(
      Math.max(Number(merged.ambient_cooldown_seconds) || 600, 120),
      86400,
    ),
    ambient_daily_limit: Math.min(
      Math.max(Number.isFinite(ambientDailyLimit) ? Math.trunc(ambientDailyLimit) : 25, 1),
      ambientDailyMax,
    ),
    ambient_image_chance: Math.min(
      Math.max(Number.isFinite(ambientImageChance) ? ambientImageChance : 0.15, 0.01),
      0.25,
    ),
    ambient_image_cooldown_seconds: Math.min(
      Math.max(Number.isFinite(ambientImageCooldown) ? ambientImageCooldown : 600, 120),
      86400,
    ),
    ambient_image_daily_limit: Math.min(
      Math.max(
        Number.isFinite(ambientImageDailyLimit)
          ? Math.trunc(ambientImageDailyLimit)
          : AMBIENT_IMAGE_DAILY_MAX,
        1,
      ),
      AMBIENT_IMAGE_DAILY_MAX,
    ),
  };
}

/**
 * Free and Plus can change chat, scope and eligible tool switches.
 * Echo the full tool map to preserve saved switches outside this tier.
 * The API checks the changed switches against the server entitlement.
 */
export function basicAiPayload(form: AiConfig): Partial<AiConfig> {
  return {
    enabled: form.enabled,
    tools: form.tools,
    web_search: form.tools.web_search,
    channel_mode: form.channel_mode,
    allowed_channels: form.allowed_channels,
    excluded_channels: form.excluded_channels,
  };
}

/**
 * The save body for a Pro or Max server: every editable key (including the
 * four takeover keys), without the runtime keys the API owns and without the
 * retired trait and per-personality listing keys. `instructions` follows the chosen
 * built-in; custom personalities are described by their profile instead.
 */
export function advancedAiPayload(form: AiConfig): Partial<AiConfig> {
  const active = form.personalities.find(p => p.id === form.active_personality_id) || form.personalities[0];
  const {
    active_personality_effect: _activePersonalityEffect,
    active_trait_effects: _activeTraitEffects,
    ...editableConfig
  } = withoutKeys(form, RETIRED_KEYS);
  return {
    ...editableConfig,
    personalities: form.personalities.map(personality => withoutKeys(personality, RETIRED_PERSONALITY_KEYS)),
    active_personality_id: active.id,
    instructions: active.built_in ? active.instructions : '',
    web_search: form.tools.web_search,
  };
}

export function useAiConfig(guildId: string) {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['guild', guildId, 'config-hybrid'],
    queryFn: () => configApi.getHybridConfig(guildId),
    enabled: !!guildId,
  });

  const mutation = useMutation({
    mutationFn: (ai: Partial<AiConfig>) =>
      configApi.upsertHybridSections(guildId, { ai }, query.data?.data?.section_versions),
    onError: (error) => {
      if ('status' in error && error.status === 409) {
        void queryClient.invalidateQueries({ queryKey: ['guild', guildId, 'config-hybrid'] });
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['guild', guildId, 'config-hybrid'] }),
  });

  const raw = query.data?.data?.settings?.ai;
  const endEffectMutation = useMutation({
    mutationFn: (effect: { kind: 'persona' | 'trait'; id: string; expires_at: string }) => configApi.endAiEffect(guildId, effect),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['guild', guildId, 'config-hybrid'] }),
  });
  const tier = query.data?.data?.premium_tier || 'free';
  const hasAccess = hasAdvancedAi(tier);

  const data = useMemo<AiConfig | undefined>(
    () => query.data ? normalizeAiConfig(raw || {}, tier) : undefined,
    [query.data, raw, tier],
  );

  return {
    data,
    hasAccess,
    configured: query.data?.data?.configured_sections?.includes('ai') ?? Object.hasOwn(query.data?.data?.settings ?? {}, 'ai'),
    tier,
    isLoading: query.isLoading,
    save: mutation.mutateAsync,
    endEffect: endEffectMutation.mutateAsync,
    isSaving: mutation.isPending,
    saveError: mutation.error as Error | null,
  };
}

/** "Try it": one live sample per call. Never fired automatically. */
export function usePersonalityPreview(guildId: string) {
  return useMutation({
    mutationFn: (body: PersonalityPreviewRequest) => configApi.previewPersonality(guildId, body),
  });
}
