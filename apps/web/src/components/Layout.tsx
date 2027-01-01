import type { ComponentChildren } from 'preact';
import { useLocation } from 'preact-iso';
import { pointsToCents } from '@leap/shared';
import { useAuth } from '../lib/auth';
import { formatMoney, formatPoints } from '../lib/format';
import { usePoints } from '../lib/points';
import { Toaster } from './Toast';

const adminLinks = [
  ['/admin/review', 'Review'],
  ['/admin/cashouts', 'Cash-outs'],
  ['/admin/redemptions', 'Prizes'],
  ['/admin/missions', 'Missions'],
  ['/admin/templates', 'Templates'],
  ['/admin/badges', 'Badges'],
  ['/admin/users', 'Users'],
  ['/admin/storage', 'Storage'],
  ['/admin/settings', 'Settings'],
] as const;

export function Layout({ children }: { children: ComponentChildren }) {
  const { user, logout } = useAuth();
  const { path, route } = useLocation();
  // Refetched on every navigation, so approvals made meanwhile show up.
  const points = usePoints(path);
  const link = (href: string, label: string) => (
    <a href={href} class={path === href ? 'active' : undefined}>
      {label}
    </a>
  );

  return (
    <>
      <header class="topbar">
        <a href="/" class="brand">🐸 Leap</a>
        <nav>
          {link('/', 'My missions')}
          {link('/points', 'My points')}
          {link('/badges', 'My badges')}
          {user?.role === 'admin' && adminLinks.map(([href, label]) => link(href, label))}
        </nav>
        <div class="who">
          {points && (
            <a
              href="/points"
              class="points-badge"
              title={`≈ ${formatMoney(pointsToCents(points.available, points.settings.pointsPerUnit), points.settings.currency)} available`}
            >
              ⭐ {formatPoints(points.balance)}
            </a>
          )}
          <span>
            {user?.name} {user?.role === 'admin' && <span class="badge">admin</span>}
          </span>
          <button
            class="link"
            onClick={async () => {
              await logout();
              route('/login');
            }}
          >
            Log out
          </button>
        </div>
      </header>
      <main>{children}</main>
      <Toaster />
    </>
  );
}
