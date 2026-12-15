import React from 'react';
import { tasks, type Task } from '@/features/setup/tasks';
import {
  ArrowLeft,
  BarChart3,
  Bot,
  ChevronDown,
  CircleDollarSign,
  Command,
  CreditCard,
  Eye,
  Gamepad2,
  Gift,
  LayoutDashboard,
  LockKeyhole,
  MessageSquareHeart,
  Music2,
  Orbit,
  Palette,
  PanelTop,
  Radar,
  Shield,
  Shuffle,
  Sparkles,
  Ticket,
  Trophy,
  UserRoundX,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { useLocation, Link, NavLink, useNavigate, useParams } from 'react-router-dom';
import { useGuildStore } from '@/store/guild';
import { useGuildPermissions } from '@/hooks/useGuildPermissions';
import { getGuildTier } from '@/features/analytics/entitlement';
import { PLAN_LABEL, lockedPlanFor, type FeaturePlanRequirement } from '@/lib/plans';

interface NavItemProps {
  to: string;
  icon?: LucideIcon;
  assetIcon?: 'twitch' | 'youtube' | 'kick' | 'x';
  label: string;
  end?: boolean;
  status?: 'soon';
  /** Plan needed on this server's current tier (from lib/plans). */
  plan?: FeaturePlanRequirement | null;
  onClick?: () => void;
}

const planAriaLabel = (label: string, plan: FeaturePlanRequirement): string =>
  plan.scope === 'feature'
    ? `${label}, needs the ${PLAN_LABEL[plan.tier]} plan`
    : `${label}, advanced settings need the ${PLAN_LABEL[plan.tier]} plan`;

const NavItem: React.FC<NavItemProps> = ({ to, icon: Icon, assetIcon, label, end, status, plan, onClick }) => (
  <NavLink
    to={to}
    end={end}
    className={({ isActive }) => `nav-item${isActive ? ' active' : ''}${status ? ` is-${status}` : ''}${plan ? ' is-plus' : ''}`}
    onClick={onClick}
    aria-label={status === 'soon' ? `${label}, coming soon` : plan ? planAriaLabel(label, plan) : undefined}
    title={plan ? planAriaLabel(label, plan) : undefined}
  >
    {({ isActive }) => (
      <>
        <span className="nav-icon">
          {assetIcon ? (
            <img
              src={`/images/acosmibot_${assetIcon}-${isActive ? 'active' : 'inactive'}.svg`}
              width={17}
              height={17}
              alt=""
              aria-hidden="true"
              style={{ objectFit: 'contain' }}
            />
          ) : Icon ? <Icon aria-hidden="true" /> : null}
        </span>
        <span className="nav-text">{label}</span>
        {status
          ? <span className="nav-status nav-status--soon" aria-hidden="true">Soon</span>
          : plan
            ? <span className="nav-status nav-status--plus" aria-hidden="true">{PLAN_LABEL[plan.tier]}</span>
            : <span className="nav-signal" aria-hidden="true" />}
      </>
    )}
  </NavLink>
);

const NavSection: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => {
  const { pathname } = useLocation();
  const active = React.Children.toArray(children).some(child =>
    React.isValidElement<NavItemProps>(child) && (pathname === child.props.to || (!child.props.end && pathname.startsWith(child.props.to + '/'))));
  const [isOpen, setIsOpen] = React.useState(title === 'Start here' || active);
  React.useEffect(() => { if (active) setIsOpen(true); }, [active]);

  return (
    <section className={`nav-section${isOpen ? '' : ' collapsed'}`}>
      <button
        type="button"
        className="nav-section-header"
        onClick={() => setIsOpen((open) => !open)}
        aria-expanded={isOpen}
      >
        <span>{title}</span>
        <ChevronDown className="collapse-arrow" aria-hidden="true" />
      </button>
      {isOpen && <div className="nav-section-content">{children}</div>}
    </section>
  );
};

type Destination = Pick<NavItemProps, 'label' | 'icon' | 'assetIcon' | 'status'> & { id: string };
const sections: { title: string; items: Destination[] }[] = [
  { title: 'Start here', items: [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: '', label: 'Member page', icon: Eye },
    { id: 'billing', label: 'Plan & billing', icon: CreditCard },
  ] },
  { title: 'Conversation', items: [
    { id: 'ai', label: 'AI chat', icon: Bot },
    { id: 'custom-commands', label: 'Custom Commands', icon: Command },
    { id: 'better-embeds', label: 'Social link previews', icon: MessageSquareHeart },
  ] },
  { title: 'Members & rewards', items: [
    { id: 'leveling', label: 'Leveling', icon: Trophy },
    { id: 'reaction-roles', label: 'Reaction Roles', icon: UsersRound },
    { id: 'activity-monitor', label: 'Activity roles', icon: Radar },
    { id: 'music', label: 'Music', icon: Music2 },
    { id: 'giveaway', label: 'Giveaway', icon: Gift },
  ] },
  { title: 'Announcements', items: [
    { id: 'embeds', label: 'Message builder', icon: PanelTop },
    { id: 'twitch', label: 'Twitch', assetIcon: 'twitch' },
    { id: 'youtube', label: 'YouTube', assetIcon: 'youtube' },
    { id: 'kick', label: 'Kick', assetIcon: 'kick' },
    { id: 'x-alerts', label: 'X Posts', assetIcon: 'x' },
  ] },
  { title: 'Safety & moderation', items: [
    { id: 'moderation', label: 'Moderation', icon: Shield },
    { id: 'banned-users', label: 'Bot restrictions', icon: UserRoundX },
    { id: 'jail', label: 'Jail', icon: LockKeyhole },
  ] },
  { title: 'Games & fun', items: [
    { id: 'games', label: 'Games', icon: Gamepad2 },
    { id: 'polymorph', label: 'Polymorph', icon: Shuffle },
  ] },
  { title: 'Insights & identity', items: [
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'server-branding', label: 'Server Branding', icon: Palette },
  ] },
  { title: 'Coming soon', items: [
    { id: 'lottery', label: 'Lottery', icon: Ticket, status: 'soon' },
    { id: 'portals', label: 'Portals', icon: Orbit, status: 'soon' },
  ] },
];

const normalize = (s: string) => s.toLowerCase().replace(/[-_&]+/g, ' ').replace(/\s+/g, ' ').trim();

interface SidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ isOpen, onClose }) => {
  const [search,setSearch] = React.useState('');
  const {pathname} = useLocation();
  React.useEffect(()=>setSearch(''),[pathname]);
  const matches = sections.flatMap(s => s.items).filter(({id, label}) => {
    const aliases:Partial<Record<Task,string>> = {leveling:'XP levels',games:'Event Horizon blackjack slots',ai:'chat personality memory',moderation:'audit logs','banned-users':'bans restrictions','better-embeds':'social links','reaction-roles':'button dropdown emoji',embeds:'announcement',analytics:'reports statistics'};
    return normalize([label,id,tasks[id as Task],aliases[id as Task]].join(' ')).includes(normalize(search));
  });
  const { guildId } = useParams<{ guildId: string }>();
  const { guilds, currentGuild, setSelectedGuildId } = useGuildStore();
  const navigate = useNavigate();
  const { canManage } = useGuildPermissions(guildId);
  const guildTier = getGuildTier(currentGuild ?? undefined);
  const renderItem = ({id, ...item}: Destination) => (
    <NavItem key={id} {...item} end={!id} plan={lockedPlanFor(id, guildTier)}
      to={`/server/${guildId}` + (id ? '/' + id : '')} onClick={() => {setSearch(''); onClose?.();}}/>
  );
  const manageableGuilds = guilds.filter(
    (guild) => guild.owner || guild.permissions?.includes('administrator'),
  );
  const memberGuilds = guilds.filter(
    (guild) => !guild.owner && !guild.permissions?.includes('administrator'),
  );

  const handleAdminGuildClick = (id: string) => {
    setSelectedGuildId(id);
    navigate(`/server/${id}/overview`);
    onClose?.();
  };

  const handleMemberGuildClick = (id: string) => {
    navigate(`/server/${id}`);
    onClose?.();
  };

  return (
    <div className="server-navigation">
      <aside className="guild-selector-sidebar" aria-label="Server shortcuts">
        <section className="guild-rail__section" aria-labelledby="admin-servers-label">
          <div className="guild-rail__label" id="admin-servers-label">Admin servers</div>
          <div className="guild-icon-list">
            {manageableGuilds.map((guild) => (
              <button
                type="button"
                key={guild.id}
                className={`guild-icon${guild.id === guildId ? ' active' : ''}`}
                title={`${guild.name} · Admin`}
                aria-label={`Manage ${guild.name}`}
                aria-current={guild.id === guildId ? 'page' : undefined}
                onClick={() => handleAdminGuildClick(guild.id)}
                style={{
                  backgroundImage: guild.icon
                    ? `url(https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png)`
                    : 'none',
                }}
              >
                {!guild.icon && guild.name.charAt(0).toUpperCase()}
              </button>
            ))}
          </div>
        </section>

        <section className="guild-rail__section guild-rail__section--members" aria-labelledby="member-servers-label">
          <div className="guild-rail__label" id="member-servers-label">Member servers</div>
          {memberGuilds.length > 0 ? (
            <div className="guild-icon-list">
              {memberGuilds.map((guild) => (
                <button
                  type="button"
                  key={guild.id}
                  className="guild-icon guild-icon--member"
                  title={`${guild.name} · Member`}
                  aria-label={`View ${guild.name} member page`}
                  onClick={() => handleMemberGuildClick(guild.id)}
                  style={{
                    backgroundImage: guild.icon
                      ? `url(https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png)`
                      : 'none',
                  }}
                >
                  {!guild.icon && guild.name.charAt(0).toUpperCase()}
                </button>
              ))}
            </div>
          ) : (
            <span className="guild-rail__empty">None</span>
          )}
        </section>
      </aside>

      <aside className={`navigation-sidebar${isOpen ? ' open' : ''}`}>
        <div className="sidebar-nav__identity">
          <span>Server setup</span>
          <strong>{currentGuild?.name ?? 'Selected server'}</strong>
          <small>{canManage ? 'Administrator workspace' : 'Member overview'}</small>
        </div>

        <nav className="sidebar-nav" aria-label="Server systems">
          {canManage && <>
            <input className="form-control mb-2" type="search" value={search} placeholder="Find a feature" aria-label="Find a feature"
              onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{if(e.key==='Escape')setSearch('')}} />
            {search.trim() ? <div className="nav-section-content">
              {!matches.length&&<p role="status">No matching features.</p>}
              {matches.map(renderItem)}
            </div>:<>
            {sections.map(section => <NavSection key={section.title} title={section.title}>
              {section.items.map(renderItem)}
            </NavSection>)}
            </>}
          </>}
        </nav>

        <footer className="sidebar-nav__footer">
          <Link to="/servers" onClick={onClose}>
            <ArrowLeft aria-hidden="true" />
            <span>All servers</span>
          </Link>
          <span><CircleDollarSign aria-hidden="true" /> Live configuration</span>
          <span><Sparkles aria-hidden="true" /> Changes apply to Discord</span>
        </footer>
      </aside>
    </div>
  );
};
