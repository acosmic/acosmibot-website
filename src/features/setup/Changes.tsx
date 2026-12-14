import { useParams } from 'react-router-dom';
import { useGuildChannels } from '@/hooks/useGuildChannels';
import { useGuildRoles } from '@/hooks/useGuildRoles';
import type { Change } from '@/hooks/formChanges';

function label(path: string) {
  return path.replace(/role_mappings\.(\d+)(?:\.role_ids)?/, 'Level $1 reward')
    .replace(/exp_per_message/, 'XP per message').replace(/_/g, ' ').replace(/\./g, ' · ')
    .replace(/^./, c => c.toUpperCase());
}

export function Changes({ changes }: {changes: Change[]}) {
  const {guildId = ''} = useParams();
  const {data: roles} = useGuildRoles(guildId);
  const {data: channels} = useGuildChannels(guildId);
  function display(value: unknown, path: string): string {
    if (value == null || value === '') return 'None';
    if (typeof value === 'boolean') return value ? 'On' : 'Off';
    if (Array.isArray(value)) return value.map(v => display(v, path)).join(', ') || 'None';
    if (typeof value === 'object') {
      return Object.entries(value).map(([k,v]) => label(k) + ' ' + display(v,k)).join(' · ') || 'None';
    }
    if (/role_ids?$/.test(path)) {
      const role = roles?.find(r => r.id === String(value));
      if (role) return '@' + role.name;
    }
    if (/channel(s|_ids?)?$/.test(path)) {
      const channel = channels?.find(c => c.id === String(value));
      if (channel) return '#' + channel.name;
    }
    return String(value);
  }
  return <dl className="setup-changes">
    {changes.map(c => <div key={c.path}>
      <dt>{label(c.path)}</dt>
      <dd><span>{display(c.before,c.path)}</span> → {display(c.after,c.path)}</dd>
    </div>)}
  </dl>;
}
