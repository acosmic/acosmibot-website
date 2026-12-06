import { useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { configApi, type PersonalityPreviewRequest } from '@/api/config';
import personaCatalog from './personaCatalog.json';
import { personalityDuration } from './personalityDuration';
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
  personality_marketplace_enabled: boolean;
  max_active_traits: number;
  traits: AiTrait[];
  active_personality_effect: AiPersonalityEffect | null;
  active_trait_effects: AiTraitEffect[];
  ambient_enabled: boolean;
  /** Probability (0–0.25) of chiming in on an eligible message. */
  ambient_frequency: number;
  /** Per-channel quiet period after an ambient reply, in seconds (120–86400). */
  ambient_cooldown_seconds: number;
  /** Max ambient replies per server per day (tier-capped). */
  ambient_daily_limit: number;
  /** Opt-in: ambient replies may occasionally generate a meme/image. */
  ambient_images_enabled: boolean;
  /** Share (0.01–0.25) of ambient replies that may include a generated image. */
  ambient_image_chance: number;
  /** Per-channel quiet period after an ambient meme image, in seconds. */
  ambient_image_cooldown_seconds: number;
  /** Max ambient meme images per server per day (tier-capped). */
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
  member_enabled: boolean;
  price_acosmicoins: number;
  duration_minutes: number;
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

export interface AiTrait {
  id: string;
  name: string;
  category: TraitCategory;
  value: string;
  style_note: string;
  built_in: boolean;
  member_enabled: boolean;
  price_acosmicoins: number;
  duration_minutes: number;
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

export type AiToolName = 'ai_credit_settings' | 'image_analysis' | 'image_generation' | 'image_search' | 'channel_summary' | 'web_search' | 'docs_search' | 'weather' | 'wow_character' | 'lol_lookup' | 'manage_reminders' | 'server_stats' | 'discord_info' | 'member_memory' | 'emote_info' | 'create_emote' | 'bird_audio' | 'bird_of_the_day' | 'clip_generation';

export const AI_TOOL_CATALOG: { name: AiToolName; label: string; description: string }[] = [
  { name: 'web_search', label: 'Web Search', description: 'Look up current information on the public web.' },
  { name: 'image_search', label: 'Image Search', description: 'Find an existing image on the live web and attach it to the reply.' },
  { name: 'channel_summary', label: 'Channel Summaries', description: 'Summarize bounded recent history from the current Discord channel within the monthly summary allowance.' },
  { name: 'weather', label: 'Weather', description: 'Fetch live forecasts and weather cards.' },
  { name: 'wow_character', label: 'WoW Characters', description: 'Look up Retail, Classic, and WoW Forever Blizzard profiles with visual character cards, PvP records, and PvE progress.' },
  { name: 'lol_lookup', label: 'League of Legends Lookups', description: 'Look up public League profiles and recent matches on request. Results can be delayed; custom and private matches are excluded.' },
  { name: 'docs_search', label: 'Acosmibot Help', description: 'Ground answers in official feature and command documentation.' },
  { name: 'server_stats', label: 'Server Stats', description: 'Read member, economy, leveling, and game statistics.' },
  { name: 'discord_info', label: 'Discord Info', description: 'Read live channels, roles, events, and member metadata.' },
  { name: 'manage_reminders', label: 'Reminders', description: 'Create and manage member reminders.' },
  { name: 'member_memory', label: 'Member Memory', description: 'Retrieve stored member memories when explicitly relevant.' },
  { name: 'ai_credit_settings', label: 'AI Credit Settings', description: 'Read the requester’s own AI Credit status and preferences.' },
  { name: 'image_analysis', label: 'Image Analysis', description: 'Inspect trusted images attached to the current conversation.' },
  { name: 'image_generation', label: 'Image Generation', description: 'Generate or edit images after the normal confirmation flow.' },
  { name: 'create_emote', label: 'Emote Creation', description: 'Create a Discord emote after confirmation.' },
  { name: 'emote_info', label: 'Emote Inspection', description: 'Inspect custom emote artwork and metadata.' },
  { name: 'bird_of_the_day', label: 'Bird of the Day', description: 'Fetch the daily bird feature.' },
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
    member_enabled: false,
    price_acosmicoins: 0,
    duration_minutes: 10,
    legacy_unstructured: false,
  },

];

BUILT_IN_PERSONALITIES.push(...personaCatalog.map(preset => ({
  id: preset.id, name: preset.name, instructions: '', built_in: true,
  profile: { ...DEFAULT_PROFILE, ...preset.profile, facets: { ...DEFAULT_PROFILE.facets, ...preset.profile.facets } },
  member_enabled: false, price_acosmicoins: 0, duration_minutes: 10, legacy_unstructured: false,
})));

export const BUILT_IN_TRAITS: AiTrait[] = [
  ['maximum-weirdness', 'Maximum Weirdness', 'imagination', 'maximum_weirdness'],
  ['extremely-formal', 'Extremely Formal', 'register', 'extremely_formal'],
  ['ultra-terse', 'Ultra Terse', 'brevity', 'ultra_terse'],
  ['overenthusiastic', 'Overenthusiastic', 'mood', 'overenthusiastic'],
  ['cosmic-melancholy', 'Cosmic Melancholy', 'mood', 'cosmic_melancholy'],
  ['excessively-suspicious', 'Excessively Suspicious', 'attitude', 'excessively_suspicious'],
  ['shakespearean-vocabulary', 'Shakespearean Vocabulary', 'register', 'shakespearean'],
  ['sports-commentator-delivery', 'Sports Commentator Delivery', 'delivery', 'sports_commentator'],
].map(([id, name, category, value]) => ({
  id, name, category: category as TraitCategory, value, style_note: '', built_in: true,
  member_enabled: false, price_acosmicoins: 0, duration_minutes: 10,
}));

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
  personality_marketplace_enabled: false,
  max_active_traits: 3,
  traits: BUILT_IN_TRAITS,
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

function normalizeAiConfig(raw?: Partial<AiConfig>, tier = 'free'): AiConfig {
  const merged = { ...DEFAULT_AI, ...(raw || {}) };
  const savedPersonalities = merged.personalities || [];
  const savedPersonalityById = new Map(savedPersonalities.map(personality => [personality.id, personality]));
  const custom = savedPersonalities.filter(p => !p.built_in);
  const personalities = [
    ...BUILT_IN_PERSONALITIES.map(personality => ({
      ...personality,
      member_enabled: personality.id !== 'default' && Boolean(savedPersonalityById.get(personality.id)?.member_enabled),
      price_acosmicoins: Number(savedPersonalityById.get(personality.id)?.price_acosmicoins) || 0,
      duration_minutes: personalityDuration(savedPersonalityById.get(personality.id)?.duration_minutes),
    })),
    ...custom.map(p => ({
      ...p,
      built_in: false,
      profile: normalizeProfile(p.profile),
      member_enabled: Boolean(p.member_enabled),
      price_acosmicoins: Number(p.price_acosmicoins) || 0,
      duration_minutes: personalityDuration(p.duration_minutes),
      legacy_unstructured: Boolean(p.legacy_unstructured || (!p.profile && p.instructions)),
    })),
  ];

  const savedTraits = merged.traits || [];
  const savedTraitById = new Map(savedTraits.map(trait => [trait.id, trait]));
  const traits = [
    ...BUILT_IN_TRAITS.map(trait => ({
      ...trait,
      member_enabled: Boolean(savedTraitById.get(trait.id)?.member_enabled),
      price_acosmicoins: Number(savedTraitById.get(trait.id)?.price_acosmicoins) || 0,
      duration_minutes: Number(savedTraitById.get(trait.id)?.duration_minutes) || 10,
    })),
    ...savedTraits.filter(trait => !trait.built_in).map(trait => ({
      ...trait,
      built_in: false,
      member_enabled: Boolean(trait.member_enabled),
      price_acosmicoins: Number(trait.price_acosmicoins) || 0,
      duration_minutes: Number(trait.duration_minutes) || 10,
    })),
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
    traits,
    tools: {
      ...DEFAULT_TOOLS,
      web_search: Boolean(raw?.tools?.web_search ?? raw?.web_search ?? true),
      image_search: Boolean(raw?.tools?.image_search ?? raw?.tools?.web_search ?? raw?.web_search ?? true),
      ...(raw?.tools || {}),
    },
    web_search: Boolean(raw?.tools?.web_search ?? raw?.web_search ?? true),
    memory_excluded_channels: normalizeMemoryExcludedChannels(merged.memory_excluded_channels),
    image_moderation: merged.image_moderation === 'low' ? 'low' : 'auto',
    personality_marketplace_enabled: Boolean(merged.personality_marketplace_enabled),
    max_active_traits: Math.min(Math.max(Number(merged.max_active_traits) || 3, 1), 3),
    active_personality_effect: merged.active_personality_effect || null,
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
 * The save body for a Free or Plus server: only the keys every plan may
 * change. The API rejects the whole save with 403 if any Pro/Max key changes,
 * so this stays an explicit allow-list.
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
 * The save body for a Pro or Max server: every editable key, without the two
 * runtime lease keys the API owns. `instructions` follows the chosen
 * built-in; custom personalities are described by their profile instead.
 */
export function advancedAiPayload(form: AiConfig): Partial<AiConfig> {
  const active = form.personalities.find(p => p.id === form.active_personality_id) || form.personalities[0];
  const {
    active_personality_effect: _activePersonalityEffect,
    active_trait_effects: _activeTraitEffects,
    ...editableConfig
  } = form;
  return {
    ...editableConfig,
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
      configApi.upsertHybridSections(guildId, { ai }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['guild', guildId, 'config-hybrid'] });
    },
  });

  const raw = query.data?.data?.settings?.ai;
  const endEffectMutation = useMutation({
    mutationFn: (effect: { kind: 'persona' | 'trait'; id: string; expires_at: string }) => configApi.endAiEffect(guildId, effect),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['guild', guildId, 'config-hybrid'] }),
  });
  const tier = query.data?.data?.premium_tier || 'free';
  const hasAccess = tier === 'pro' || tier === 'max' || tier === 'premium_plus_ai';

  const data = useMemo<AiConfig | undefined>(
    () => query.data ? normalizeAiConfig(raw || {}, tier) : undefined,
    [query.data, raw, tier],
  );

  return {
    data,
    hasAccess,
    tier,
    isLoading: query.isLoading,
    save: mutation.mutate,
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
