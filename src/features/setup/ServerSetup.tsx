import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ChevronRight, TriangleAlert } from 'lucide-react';
import { configApi } from '@/api/config';
import { embedsApi } from '@/api/embeds';
import { reactionRolesApi, type ReactionRole } from '@/api/reactionRoles';
import { activityMonitorApi } from '@/api/activityMonitor';
import { api } from '@/api/client';
import type { CustomCommand } from '@/features/custom-commands/useCustomCommands';
import { setupUrl, type Task } from './tasks';

interface Row {
  name: string;
  detail: string;
  action: string;
  to: string;
  priority: number;
}

function targetRoles(post: ReactionRole) {
  const options = post.button_configs ?? post.dropdown_config?.options;
  return options?.flatMap(option => option.role_ids) ?? Object.values(post.emoji_role_mappings ?? {}).flat();
}

const tracked: [string, Task, string][] = [
  ['moderation','moderation','Moderation logs'], ['leveling','leveling','Leveling'],
  ['roles','leveling','Level rewards'], ['ai','ai','AI chat'], ['games','games','Game commands'],
  ['event_horizon','games','Event Horizon results'], ['recap','analytics','Weekly recap'],
  ['twitch','twitch','Twitch alerts'], ['youtube','youtube','YouTube alerts'], ['kick','kick','Kick alerts'],
  ['x_alerts','x-alerts','X posts'], ['jail','jail','Jail'], ['spotify','music','Music tracking'],
  ['better_embeds','better-embeds','Social link previews'], ['polymorph','polymorph','Polymorph'],
  ['giveaway','giveaway','Giveaways'], ['banned_users','banned-users','Bot restrictions'],
];

export function ServerSetup({guildId, shortcuts}: {guildId: string; shortcuts: React.ReactNode}) {
  const common = { retry: false, staleTime: 0 };
  const config = useQuery({...common, queryKey: ['guild',guildId,'config-hybrid'], queryFn: () => configApi.getHybridConfig(guildId)});
  const roles = useQuery({...common, queryKey: ['guild',guildId,'reaction-roles'], queryFn: () => reactionRolesApi.list(guildId)});
  const messages = useQuery({...common, queryKey: ['guild',guildId,'embeds'], queryFn: () => embedsApi.list(guildId)});
  const commands = useQuery({...common, queryKey: ['guild',guildId,'custom-commands'],
    queryFn: () => api.fetch<{commands: CustomCommand[]}>(`/api/guilds/${guildId}/custom-commands`)});
  const activity = useQuery({...common, queryKey: ['guild',guildId,'activity-monitor'], queryFn: () => activityMonitorApi.getConfig(guildId)});
  const sources = [config, roles, messages, commands, activity];
  const names = ['Server settings','Reaction Roles','Message builder','Custom commands','Activity roles'];
  const data = config.data?.data;
  const settings = data?.settings ?? {};
  // Only raw sections count. The API also returns defaults for unconfigured features.
  const stored = new Set<string>(data?.configured_sections ?? Object.keys(data?.section_versions ?? settings));
  const channels = new Map<string,string>((data?.available_channels ?? []).map((c:{id:string;name:string}) => [String(c.id), c.name]));
  const roleIds = new Set((data?.available_roles ?? []).map((r:{id:string})=>String(r.id)));
  const rows: Row[] = [];
  const root = '/server/' + guildId + '/';
  function target(id?: string) {
    if (!id || !data?.available_channels) return '';
    return channels.has(String(id)) ? ' · #' + channels.get(String(id)) : ' · Channel unavailable';
  }
  function missing(id?:string) {
    return !!(id && data?.available_channels && !channels.has(String(id)));
  }
  function unavailable(ids: string[]) {
    return !!data?.available_roles && ids.some(id => !roleIds.has(String(id)));
  }

  function messageRow(task: 'embeds'|'reaction-roles', title: string,
    items: {id:number; name:string; channel_id:string|null; is_sent:boolean; active:boolean; broken:boolean}[]) {
    if (!items.length) return;
    const issue = items.find(item => item.broken || missing(item.channel_id ?? undefined));
    const drafts = items.filter(item => !item.is_sent);
    const active = items.filter(item => item.active && item.is_sent);
    const item = issue ?? drafts[0] ?? active[0] ?? items[0];
    const detail = [item.name + target(item.channel_id ?? undefined), issue?.broken && 'Role unavailable',
      active.length + ' live', drafts.length && drafts.length + ' draft' + (drafts.length === 1 ? '' : 's'),
      !item.active && 'Paused'].filter(Boolean).join(' · ');
    const direct = !issue && drafts.length === 1 && item.active;
    rows.push({ name: title, detail, priority: issue ? 0 : drafts.length ? 1 : active.length ? 3 : 2,
      action: issue ? 'Review issue' : direct ? 'Resume draft' : drafts.length ? 'Review drafts' : active.length ? 'Manage' : 'Review and enable',
      to: root + task + (direct ? '/edit/' + item.id + '?setup=1' : '') });
  }
  messageRow('reaction-roles','Reaction Roles',(roles.data ?? []).map(item => ({
    ...item, active: !!item.enabled, broken: unavailable(targetRoles(item)),
  })));
  messageRow('embeds','Message builder',(messages.data ?? []).map(item => ({
    ...item, active: !!item.is_enabled, broken: false,
  })));
  const savedCommands = commands.data?.commands ?? [];
  if (savedCommands.length) rows.push({ name: 'Custom commands', detail: savedCommands.filter(c=>c.is_enabled).length + ' active · ' + savedCommands.length + ' saved',
    action: 'Manage', to: root + 'custom-commands', priority: 3 });
  const rules = activity.data?.rules ?? [];
  if (rules.length) {
    const broken = rules.some(r => unavailable([r.trigger_role_id,r.assigned_role_id].filter(Boolean)));
    rows.push({name:'Activity roles', detail: broken ? 'Role unavailable' : rules.length + ' rules · ' + (activity.data?.enabled ? 'On' : 'Paused'),
      action: broken ? 'Fix roles' : 'Manage', to: setupUrl(guildId, 'activity-monitor'), priority: broken ? 0 : 3});
  }
  for (const [key, task, name] of tracked) {
    const section = settings[key];
    if (!section || !stored.has(key)) continue;
    const channel = section.mod_log_channel_id ?? section.announcement_channel_id ?? section.channel_id ?? section.daily_results_channel_id;
    // XP and reward mappings are saved together in one editor.
    if (key === 'roles' && stored.has('leveling') && settings.leveling) continue;
    const rewards = key === 'leveling' && stored.has('roles') ? settings.roles : section;
    const milestones = Object.keys(rewards?.role_mappings ?? {});
    const badRole = milestones.some(level => {
      const entry = rewards.role_mappings[level];
      return unavailable(Array.isArray(entry) ? entry : entry?.role_ids ?? []);
    });
    const enabled = key === 'event_horizon' ? section.daily_results_enabled : key === 'spotify' ? section.scrobble_enabled : section.enabled;
    const needsChannel = ['moderation','recap','twitch','kick','youtube','x_alerts'].includes(key);
    const broken = badRole || missing(channel) || (enabled && needsChannel && !channel);
    const state = enabled === false ? 'Paused' : enabled === true ? 'On' : 'Saved';
    const info = key === 'leveling' && section.exp_per_message != null ? section.exp_per_message + ' XP per message'
      : milestones.length ? 'Levels ' + milestones.join(', ')
      : key === 'ai' ? (!section.channel_mode || section.channel_mode === 'all') ? 'All channels' : 'Restricted channels'
      : Array.isArray(section.tracked_streamers) ? section.tracked_streamers.map((c:{username:string}) => c.username).join(', ') : '';
    const rewardStatus = key === 'leveling' && stored.has('roles')
      ? (rewards?.enabled ? milestones.length + ' role rewards' : 'Rewards paused') : '';
    rows.push({name, detail: [state + target(channel), info, rewardStatus, badRole && 'Role unavailable',
      broken && !channel && !badRole && 'Choose a channel'].filter(Boolean).join(' · '),
      action: broken ? 'Fix settings' : enabled === false ? 'Review and enable' : 'Manage',
      priority: broken ? 0 : enabled === false ? 2 : 3,
      to: setupUrl(guildId, key === 'event_horizon' ? 'event-horizon' : task) });
  }
  const pending = sources.some(q => q.isPending);
  const failed = sources.some(q => q.isError);
  if (!pending && !failed && !rows.length) return <>{shortcuts}</>;
  return <section className="setup-box setup-management" aria-labelledby="setup-overview">
    <h2 id="setup-overview">Server features</h2>
    {pending && <p role="status">Checking saved settings…</p>}
    {sources.map((q,i) => q.isError && <div className="setup-links" role="alert" key={names[i]}>
      <span>{names[i]} couldn’t load.</span><button onClick={()=>void q.refetch()}>Retry</button>
    </div>)}
    {rows.sort((a,b)=>a.priority-b.priority).map(row =>
      <Link className="setup-record" to={row.to} key={row.name}>
        <div><strong>{row.priority === 0 && <TriangleAlert size={16} aria-hidden/>} {row.name}</strong>
          <small>{row.detail}</small></div><span>{row.action} <ChevronRight size={16} aria-hidden/></span>
      </Link>)}
    <details><summary>Set up another feature</summary>{shortcuts}</details>
  </section>;
}
