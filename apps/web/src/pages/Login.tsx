import { useLocation } from 'preact-iso';
import { useEffect } from 'preact/hooks';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useData } from '../lib/hooks';

export function Login() {
  const { user, setUser } = useAuth();
  const { route } = useLocation();
  const { data: config } = useData(api.auth.config);
  const users = useData(() => (config?.mode === 'dev' ? api.auth.devUsers() : Promise.resolve([])), [config?.mode]);

  useEffect(() => {
    if (user) route('/', true);
  }, [user]);

  if (!config) return null;

  return (
    <div class="login">
      <h1>🐸 Leap</h1>
      {config.mode === 'dev' ? (
        <div class="card">
          <h2>Login simulator</h2>
          <p class="muted">Development only. Pick a user to sign in as.</p>
          <ul class="user-picker">
            {users.data?.map((u) => (
              <li key={u.id}>
                <button
                  onClick={async () => {
                    setUser(await api.auth.devLogin(u.id));
                    route('/');
                  }}
                >
                  <strong>{u.name}</strong> <span class="muted">{u.email}</span>
                  {u.role === 'admin' && <span class="badge">admin</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div class="card">
          <p>Google login is not implemented yet.</p>
        </div>
      )}
    </div>
  );
}
