import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { notificationsApi } from '@/api/notifications';
import { useAuthStore } from '@/store/auth';

/**
 * Bell shown near the avatar in the top nav. Polls the unread count and shows a
 * badge; clicking navigates to the user's profile notifications section where
 * rewards are claimed. Shared by the public and profile navigation bars.
 */
export const NotificationBell: React.FC<{ username: string | null; size?: number }> = ({ username, size = 20 }) => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const userId = useAuthStore((s) => s.user?.id);

  const { data } = useQuery({
    queryKey: ['notifications', 'unread', userId],
    queryFn: () => notificationsApi.unreadCount(),
    enabled: isAuthenticated,
    refetchInterval: 60_000,
    staleTime: 30_000,
  });

  const [open, setOpen] = React.useState(false);
  const trigger = React.useRef<HTMLAnchorElement>(null);
  const preview = useQuery({
    queryKey: ['notifications', 'active', userId],
    queryFn: () => notificationsApi.list(),
    enabled: open && isAuthenticated,
    staleTime: 10_000,
  });
  const items = preview.data?.notifications ?? [];
  const recent = items.slice(0, 3);
  const more = Math.max(0, (preview.data?.total ?? items.length) - recent.length);
  const count = data?.unread_count ?? 0;
  const href = username || userId ? `/u/${encodeURIComponent(username || userId || '')}#notifications` : '/me';

  return (
    <div
      className="notification-bell"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={event => {
        if (!event.currentTarget.contains(document.activeElement)) setOpen(false);
      }}
      onFocus={() => setOpen(true)}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          trigger.current?.focus();
          setOpen(false);
        }
      }}
      onClick={() => setOpen(false)}
    >
      <a
        ref={trigger}
        aria-expanded={open}
        href={href}
        aria-label={count > 0 ? `${count} unread notifications` : 'Notifications'}
        style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', color: 'var(--text-secondary)' }}
      >
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {count > 0 && (
          <span
            style={{
              position: 'absolute', top: -6, right: -7, minWidth: 16, height: 16, padding: '0 4px',
              borderRadius: 8, background: '#ef4444', color: '#fff', fontSize: 10, fontWeight: 700,
              display: 'flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1,
            }}
          >
            {count > 9 ? '9+' : count}
          </span>
        )}
      </a>
      {open && (
        <div className="notification-preview">
          <section aria-label="Recent notifications">
            <strong>Notifications</strong>
            {recent.map(item => (
              <a key={item.id} href={item.type === 'partner_request' ? '/admin#partners' : href}>
                <span aria-hidden>{item.icon || '🔔'}</span>
                <span><strong>{item.title}</strong><small>{item.body}</small></span>
              </a>
            ))}
            {!recent.length && <p role="status">{preview.isLoading ? 'Loading…' :
              preview.isError ? 'Preview unavailable.' : 'You’re all caught up.'}</p>}
            <a href={href}>{more ? `+${more} more` : 'View all notifications'}</a>
          </section>
        </div>
      )}
    </div>
  );
};

export default NotificationBell;
