import { settingsFetch } from '@/lib/settingsDiagnostics';
import type { SavedFeatureStats } from '@/components/ui/SavedFeaturePlan';
import { api } from './client';
import type { EmbedConfig, EmbedButton } from '@/components/ui/DiscordEmbedPreview';
import { apiBase as runtimeApiBase } from '@/lib/runtimeConfig';

export interface GuildEmbed {
  is_enabled?: boolean;
  id: number;
  name: string;
  message_text: string | null;
  channel_id: string | null;
  embed_config: EmbedConfig;
  buttons: EmbedButton[];
  is_sent: boolean;
}

export interface EmbedStats extends SavedFeatureStats {
  total: number;
  limit: number;
  can_create_more: boolean;
}

export interface EmbedPayload {
  name: string;
  message_text: string;
  channel_id: string | null;
  embed_config: EmbedConfig;
  buttons: EmbedButton[];
}

export type UploadImageType = 'author_icon' | 'footer_icon' | 'thumbnail' | 'image';

export const embedsApi = {
  setActive: (guildId: string, recordId: number, active: boolean) =>
    api.fetch(`/api/guilds/${guildId}/embeds/${recordId}/active`, {
      method: 'PUT', body: JSON.stringify({ active }),
    }),
  list: (guildId: string) =>
    api.fetch<{ success: boolean; embeds: GuildEmbed[] }>(`/api/guilds/${guildId}/embeds`)
      .then((r) => r.embeds ?? []),

  stats: (guildId: string) =>
    api.fetch<{ success: boolean; stats: EmbedStats }>(`/api/guilds/${guildId}/embeds/stats`)
      .then((r) => r.stats),

  get: (guildId: string, embedId: string | number) =>
    api.fetch<{ success: boolean; embed: GuildEmbed }>(`/api/guilds/${guildId}/embeds/${embedId}`)
      .then((r) => r.embed),

  create: (guildId: string, payload: EmbedPayload) =>
    api.fetch<{ success: boolean; embed: GuildEmbed }>(`/api/guilds/${guildId}/embeds`, {
      method: 'POST', body: JSON.stringify(payload),
    }).then((r) => r.embed),

  update: (guildId: string, embedId: string | number, payload: EmbedPayload) =>
    api.fetch<{ success: boolean; embed: GuildEmbed }>(`/api/guilds/${guildId}/embeds/${embedId}`, {
      method: 'PUT', body: JSON.stringify(payload),
    }).then((r) => r.embed),

  remove: (guildId: string, embedId: number) =>
    api.fetch<{ success: boolean }>(`/api/guilds/${guildId}/embeds/${embedId}`, { method: 'DELETE' }),

  send: (guildId: string, embedId: string | number) =>
    api.fetch<{ success: boolean }>(`/api/guilds/${guildId}/embeds/${embedId}/send`, { method: 'POST' }),

  duplicate: (guildId: string, embedId: number) =>
    api.fetch<{ success: boolean }>(`/api/guilds/${guildId}/embeds/${embedId}/duplicate`, { method: 'POST' }),

  // Multipart upload — raw fetch because api.fetch forces a JSON Content-Type.
  uploadImage: async (guildId: string, file: File, imageType: UploadImageType): Promise<string> => {
    const apiBase = runtimeApiBase();
    const formData = new FormData();
    formData.append('image', file);
    formData.append('image_type', imageType);

    const path = `/api/guilds/${guildId}/embeds/upload-image`;
    const { response, body: data } = await settingsFetch(path, apiBase + path, {
      method: 'POST',
      credentials: 'include',
      body: formData,
    });
    if (!response.ok || !data.success) {
      throw new Error(data.message || data.error || 'Failed to upload image');
    }
    return data.url as string;
  },
};
