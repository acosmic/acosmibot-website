import { Fragment, type ReactNode } from 'react';
import { RoleName } from '@/components/ui/RoleName';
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
  function display(value: unknown, path: string): ReactNode {
    if (value == null || value === '') return 'None';
    if (typeof value === 'boolean') return value ? 'On' : 'Off';
    if (Array.isArray(value)) return value.length ? value.map((v,i) => <Fragment key={i}>{i > 0 && ', '}{display(v, path)}</Fragment>) : 'None';
    if (typeof value === 'object') {
      return Object.keys(value).length ? Object.entries(value).map(([k,v],i) => <Fragment key={k}>{i > 0 && ' · '}{label(k)} {display(v,k)}</Fragment>) : 'None';
    }
    if (/role_ids?$/.test(path)) {
      const role = roles?.find(r => r.id === String(value));
      if (role) return <RoleName role={role} />;
    }
    if (/channel(s|_ids?)?$/.test(path)) {
      const channel = channels?.find(c => c.id === String(value));
      if (channel) return '#' + channel.name;
    }
    return String(value);
  }
  return <dl className="setup-changes">
    {changes.map(c => <div key={c.path}>
      <dt>{c.label ?? label(c.path)}</dt>
      <dd><span>{display(c.before,c.path)}</span> → {display(c.after,c.path)}</dd>
    </div>)}
  </dl>;
}
