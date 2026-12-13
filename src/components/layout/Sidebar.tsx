import React from 'react';
import { tasks, type Task } from '@/features/setup/tasks';
import {
  ArrowLeft,
  Search,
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

interface SidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ isOpen, onClose }) => {
  const [search,setSearch] = React.useState('');
  const {pathname} = useLocation();
  React.useEffect(()=>setSearch(''),[pathname]);
  const matches = (Object.keys(tasks) as Task[]).filter(id=>{
    const aliases:Partial<Record<Task,string>> = {leveling:'XP levels',games:'Event Horizon blackjack slots',ai:'chat personality memory',moderation:'audit logs','banned-users':'bans restrictions','better-embeds':'social links','reaction-roles':'button dropdown emoji',embeds:'announcement',analytics:'reports statistics'};
    return (id+' '+tasks[id]+' '+(aliases[id]??'')).toLowerCase().replaceAll('-',' ').includes(search.trim().toLowerCase().replaceAll('-',' '));
  });
  const { guildId } = useParams<{ guildId: string }>();
  const { guilds, currentGuild, setSelectedGuildId } = useGuildStore();
  const navigate = useNavigate();
  const { canManage } = useGuildPermissions(guildId);
  const guildTier = getGuildTier(currentGuild ?? undefined);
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
              {matches.map(id=><NavItem key={id} to={`/server/${guildId}/${id}`} icon={Search} label={tasks[id]} onClick={()=>{setSearch('');onClose?.()}}/>)}
            </div>:<>
            <NavSection title="Start here">
              <NavItem to={`/server/${guildId}/overview`} icon={LayoutDashboard} label="Overview" onClick={onClose} />
              <NavItem to={`/server/${guildId}`} icon={Eye} label="Member page" end onClick={onClose} />
              <NavItem to={`/server/${guildId}/billing`} icon={CreditCard} label="Plan &amp; billing" onClick={onClose} />
            </NavSection>
            <NavSection title="Conversation">
              <NavItem to={`/server/${guildId}/ai`} icon={Bot} label="AI chat" plan={lockedPlanFor('ai', guildTier)} onClick={onClose} />
              <NavItem to={`/server/${guildId}/custom-commands`} icon={Command} label="Custom Commands" onClick={onClose} />
              <NavItem to={`/server/${guildId}/better-embeds`} icon={MessageSquareHeart} label="Social link previews" onClick={onClose} />
            </NavSection>
            <NavSection title="Members &amp; rewards">
              <NavItem to={`/server/${guildId}/leveling`} icon={Trophy} label="Leveling" onClick={onClose} />
              <NavItem to={`/server/${guildId}/reaction-roles`} icon={UsersRound} label="Reaction Roles" onClick={onClose} />
              <NavItem to={`/server/${guildId}/activity-monitor`} icon={Radar} label="Activity roles" onClick={onClose} />
              <NavItem to={`/server/${guildId}/music`} icon={Music2} label="Music" onClick={onClose} />
              <NavItem to={`/server/${guildId}/giveaway`} icon={Gift} label="Giveaway" onClick={onClose} />
            </NavSection>
            <NavSection title="Announcements">
              <NavItem to={`/server/${guildId}/embeds`} icon={PanelTop} label="Message builder" onClick={onClose} />
              <NavItem to={`/server/${guildId}/twitch`} assetIcon="twitch" label="Twitch" onClick={onClose} />
              <NavItem to={`/server/${guildId}/youtube`} assetIcon="youtube" label="YouTube" onClick={onClose} />
              <NavItem to={`/server/${guildId}/kick`} assetIcon="kick" label="Kick" onClick={onClose} />
              <NavItem to={`/server/${guildId}/x-alerts`} assetIcon="x" label="X Posts" plan={lockedPlanFor('x-alerts', guildTier)} onClick={onClose} />
            </NavSection>
            <NavSection title="Safety &amp; moderation">
              <NavItem to={`/server/${guildId}/moderation`} icon={Shield} label="Moderation" onClick={onClose} />
              <NavItem to={`/server/${guildId}/banned-users`} icon={UserRoundX} label="Bot restrictions" onClick={onClose} />
              <NavItem to={`/server/${guildId}/jail`} icon={LockKeyhole} label="Jail" onClick={onClose} />
            </NavSection>
            <NavSection title="Games &amp; fun">
              <NavItem to={`/server/${guildId}/games`} icon={Gamepad2} label="Games" onClick={onClose} />
              <NavItem to={`/server/${guildId}/polymorph`} icon={Shuffle} label="Polymorph" onClick={onClose} />
            </NavSection>
            <NavSection title="Insights &amp; identity">
              <NavItem to={`/server/${guildId}/analytics`} icon={BarChart3} label="Analytics" plan={lockedPlanFor('analytics', guildTier)} onClick={onClose} />
              <NavItem
                to={`/server/${guildId}/server-branding`}
                icon={Palette}
                label="Server Branding"
                plan={lockedPlanFor('server-branding', guildTier)}
                onClick={onClose}
              />
            </NavSection>
            <NavSection title="Coming soon">
              <NavItem to={`/server/${guildId}/lottery`} icon={Ticket} label="Lottery" status="soon" onClick={onClose} />
              <NavItem to={`/server/${guildId}/portals`} icon={Orbit} label="Portals" status="soon" onClick={onClose} />
            </NavSection>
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
