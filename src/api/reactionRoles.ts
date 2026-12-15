import type { SavedFeatureStats } from '@/components/ui/SavedFeaturePlan';
import { api } from './client';

export interface RRButtonConfig {
  label: string;
  style: number; // 1 Primary, 2 Secondary, 3 Success, 4 Danger
  emoji?: string;
  role_ids: string[];
}

export interface RRDropdownOption {
  label: string;
  description?: string;
  emoji?: string;
  role_ids: string[];
}

export interface RRDropdownConfig {
  placeholder?: string;
  options: RRDropdownOption[];
}

/** Reaction-role embed config — flat strings, color is hex WITHOUT '#'
 *  (different shape from the embeds feature's nested config with int color). */
export interface RREmbedConfig {
  title?: string;
  description?: string;
  color?: string;
  thumbnail?: string;
  image?: string;
  footer?: string;
}

export type RRInteractionType = 'emoji' | 'button' | 'dropdown';

export interface ReactionRole {
  enabled?: boolean;
  id: number;
  name: string;
  /** Snowflake — always a string: as a JS number it would round and corrupt on save. */
  channel_id: string | null;
  message_id?: string | null;
  text_content: string | null;
  allow_removal: boolean;
  interaction_type: RRInteractionType;
  embed_config?: RREmbedConfig | null;
  emoji_role_mappings?: Record<string, string[]>;
  button_configs?: RRButtonConfig[];
  dropdown_config?: RRDropdownConfig;
  is_sent: boolean;
}

export interface RRStats extends SavedFeatureStats {
  total: number;
  max: number;
  remaining: number;
}

export type RRPayload = Omit<ReactionRole, 'id' | 'is_sent'> & { suppress_role_pings?: boolean };

const unwrap = <T>(p: Promise<{ success: boolean; data?: T; message?: string }>): Promise<T> =>
  p.then((r) => {
    if (!r.success) throw new Error(r.message || 'Request failed');
    return r.data as T;
  });

export const reactionRolesApi = {
  setActive: (guildId: string, recordId: number, active: boolean) =>
    api.fetch(`/api/guilds/${guildId}/reaction-roles/${recordId}/active`, {
      method: 'PUT', body: JSON.stringify({ active }),
    }),
  list: (guildId: string) =>
    unwrap<ReactionRole[]>(api.fetch(`/api/guilds/${guildId}/reaction-roles`)).then((d) => d ?? []),

  stats: (guildId: string) =>
    api.fetch<{ success: boolean; stats: RRStats }>(`/api/guilds/${guildId}/reaction-roles/stats`)
      .then((r) => r.stats),

  get: (guildId: string, rrId: string | number) =>
    unwrap<ReactionRole>(api.fetch(`/api/guilds/${guildId}/reaction-roles/${rrId}`)),

  create: (guildId: string, payload: RRPayload) =>
    unwrap<ReactionRole>(api.fetch(`/api/guilds/${guildId}/reaction-roles`, {
      method: 'POST', body: JSON.stringify(payload),
    })),

  update: (guildId: string, rrId: string | number, payload: RRPayload) =>
    api.fetch<{ success: boolean; message?: string; discord_message_updated?: boolean; data?: ReactionRole }>(
      `/api/guilds/${guildId}/reaction-roles/${rrId}`, { method: 'PUT', body: JSON.stringify(payload) },
    ).then((r) => {
      if (!r.success) throw new Error(r.message || 'Request failed');
      return r;
    }),

  remove: (guildId: string, rrId: number) =>
    api.fetch<{ success: boolean; message?: string; discord_message_deleted?: boolean }>(
      `/api/guilds/${guildId}/reaction-roles/${rrId}`, { method: 'DELETE' }),

  send: (guildId: string, rrId: string | number, suppressRolePings: boolean) =>
    api.fetch<{ success: boolean; message?: string }>(`/api/guilds/${guildId}/reaction-roles/${rrId}/send`, {
      method: 'POST', body: JSON.stringify({ suppress_role_pings: suppressRolePings }),
    }),

  duplicate: (guildId: string, rrId: number) =>
    api.fetch<{ success: boolean; data: ReactionRole }>(`/api/guilds/${guildId}/reaction-roles/${rrId}/duplicate`, { method: 'POST' }),
};
