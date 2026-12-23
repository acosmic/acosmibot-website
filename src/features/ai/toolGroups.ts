import type { AiToolName } from './useAiConfig';

/** Plain-language groups for the AI tool switches. Any tool missing here lands in the last group. */
const TOOL_GROUPS: { title: string; tools: AiToolName[] }[] = [
  { title: 'Search', tools: ['web_search', 'image_search', 'docs_search', 'weather'] },
  {
    title: 'Media',
    tools: ['image_generation', 'image_analysis', 'clip_generation', 'create_emote', 'emote_info'],
  },
  {
    title: 'Server',
    tools: [
      'channel_summary',
      'server_stats',
      'global_stats',
      'discord_info',
      'manage_reminders',
      'draft_poll',
      'member_memory',
      'ai_credit_settings',
    ],
  },
  { title: 'Fun', tools: ['wow_character', 'lol_lookup', 'bird_of_the_day', 'bird_audio'] },
];

export const groupTools = (available: AiToolName[]) => {
  const grouped = new Set(TOOL_GROUPS.flatMap((group) => group.tools));
  const leftovers = available.filter((name) => !grouped.has(name));
  return TOOL_GROUPS.map((group, index) => ({
    title: group.title,
    tools: [
      ...group.tools.filter((name) => available.includes(name)),
      ...(index === TOOL_GROUPS.length - 1 ? leftovers : []),
    ],
  })).filter((group) => group.tools.length > 0);
};
