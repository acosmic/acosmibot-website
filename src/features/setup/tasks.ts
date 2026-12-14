export const tasks = {
  'event-horizon': 'Set up Event Horizon results',
  'reaction-roles': 'Choose member roles', leveling: 'Reward activity', ai: 'Set up AI replies',
  twitch: 'Announce Twitch streams', kick: 'Announce Kick streams', youtube: 'Announce YouTube streams',
  'x-alerts': 'Share X posts', embeds: 'Build a message', 'custom-commands': 'Create a command',
  'activity-monitor': 'Assign activity roles', 'banned-users': 'Restrict bot access',
  moderation: 'Configure moderation logs', music: 'Review music tracking', games: 'Choose games',
  'better-embeds': 'Improve link previews', analytics: 'Schedule weekly recaps', jail: 'Review Jail safeguards',
  polymorph: 'Configure Polymorph', giveaway: 'Set giveaway defaults', 'server-branding': 'Preview server branding',
} as const;

export type Task = keyof typeof tasks;
export const taskTitle = (key: Task) => tasks[key];
export function taskFrom(value?: string | null): Task | undefined {
  return value && Object.hasOwn(tasks, value) ? value as Task : undefined;
}
export function setupUrl(guild: string, task?: Task) {
  if (!task) return `/server/${guild}/overview`;
  if (task === 'event-horizon') return `/server/${guild}/games?setup=1&section=event-horizon`;
  return `/server/${guild}/${task}?setup=1`;
}
export function suggestedPlan(creators: number, commands: number, x: number, analytics: boolean, persona: boolean, roles = 0, embeds = 0) {
  if (persona || x > 1) return 'pro';
  return roles > 1 || embeds > 5 || creators > 1 || commands > 1 || x || analytics ? 'plus' : 'free';
}

const recapKeys = ['commands','reactions','channels','members','ai','social_embeds'] as const;
export function recapSelection(input: string | null) {
  const requested = new Set(input?.split(','));
  return recapKeys.filter(key=>requested.has(key));
}

/** Only carry known task names, guild snowflakes and recap section keys through checkout. */
export function pricingContext(params:URLSearchParams, selectedGuild?:string) {
  const guild = params.get('guild');
  const task = taskFrom(params.get('task'));
  const safe = new URLSearchParams();
  if (!guild || !/^[0-9]{1,20}$/.test(guild) || (selectedGuild && selectedGuild !== guild)) return safe;
  safe.set('guild', guild);
  if (task) safe.set('task',task);
  const capacity = params.get('capacity');
  if (task && capacity && /^[1-9]\d{0,2}$/.test(capacity)) {
    const limits: Partial<Record<Task, number>> = { 'reaction-roles':10, embeds:100, 'custom-commands':25, twitch:5, kick:5, youtube:5 };
    if (Number(capacity) <= (limits[task] ?? 0)) safe.set('capacity',capacity);
  }
  const sections = recapSelection(params.get('sections'));
  if (task === 'analytics' && sections.length) safe.set('sections',sections.join(','));
  return safe;
}
