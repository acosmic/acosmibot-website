import { api } from './client';
import type { JailConfig } from '@/types/features';

export interface JailSetupResponse {
  success: boolean;
  message?: string;
  data: {
    guild_id: string;
    settings: {
      jail: JailConfig;
      [key: string]: unknown;
    };
    setup: {
      channel_id: string;
      inmate_role_id: string;
      created_channel: boolean;
      created_role: boolean;
      staff_role_ids: string[];
      warning: string;
    };
  };
}

export type PersonalityPreviewSample = 'match' | 'howto' | 'greeting';

export interface PersonalityPreviewRequest {
  /** The personality to sample: a built-in, a saved custom one or an unsaved draft. */
  personality: { name: string; profile: object };
  intensity: number;
  sample: PersonalityPreviewSample;
}

export interface PersonalityPreviewResponse {
  success: boolean;
  text?: string;
  message?: string;
}

export const configApi = {
  endAiEffect: (guildId: string, effect: { kind: 'persona' | 'trait'; id: string; expires_at: string }) =>
    api.fetch<{ success: boolean }>(`/api/guilds/${guildId}/ai/effects/end`, {
      method: 'POST', body: JSON.stringify(effect),
    }),

  /** One live sample from the real model. Failures: 403 plan, 429 rate limit, 503 bot unreachable, 504 timed out. */
  previewPersonality: async (guildId: string, body: PersonalityPreviewRequest) => {
    const response = await api.fetch<PersonalityPreviewResponse>(`/api/guilds/${guildId}/ai/personality-preview`, {
      method: 'POST', body: JSON.stringify(body),
    });
    if (!response?.success || typeof response.text !== 'string') {
      throw new Error(response?.message || 'Could not get a sample. Try again.');
    }
    return response.text;
  },

  getHybridConfig: (guildId: string) =>
    api.fetch<any>(`/api/guilds/${guildId}/config-hybrid`),

  updateHybridConfig: (guildId: string, settings: any) =>
    api.fetch<any>(`/api/guilds/${guildId}/config-hybrid`, {
      method: 'POST',
      body: JSON.stringify({ settings }),
    }),

  // The API atomically replaces only these top-level sections, so unrelated
  // features are neither revalidated nor exposed to client-side merge races.
  upsertHybridSections: (
    guildId: string,
    partial: Record<string, unknown>,
    versions?: Record<string, string>,
  ) =>
    api.fetch<any>(`/api/guilds/${guildId}/config-hybrid`, {
      method: 'POST',
      body: JSON.stringify({ settings: partial, section_versions: versions }),
    }),

  setupJail: (guildId: string, setup: {
    channel_name: string;
    inmate_role_name: string;
    staff_role_ids: string[];
    enable: boolean;
  }) =>
    api.fetch<JailSetupResponse>(`/api/guilds/${guildId}/jail/setup`, {
      method: 'POST',
      body: JSON.stringify(setup),
    }),
};
