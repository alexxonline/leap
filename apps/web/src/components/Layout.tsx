import type { ComponentChildren } from 'preact';
import { useLocation } from 'preact-iso';
import { useAuth } from '../lib/auth';
import { Toaster } from './Toast';

const adminLinks = [
  ['/admin/review', 'Review'],
  ['/admin/missions', 'Missions'],
  ['/admin/templates', 'Templates'],
  ['/admin/users', 'Users'],
  ['/admin/storage', 'Storage'],
] as const;

export function Layout({ children }: { children: ComponentChildren }) {
  const { user, logout } = useAuth();
  const { path, route } = useLocation();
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
          {user?.role === 'admin' && adminLinks.map(([href, label]) => link(href, label))}
        </nav>
        <div class="who">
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
