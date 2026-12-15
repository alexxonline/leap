import { ROLES, type Role } from '@leap/shared';
import { useState } from 'preact/hooks';
import { api, type UserInput } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useData } from '../../lib/hooks';

const empty: UserInput = { email: '', name: '', role: 'user' };

export function Users() {
  const { user: me } = useAuth();
  const { data, error, reload } = useData(api.admin.users);
  const [form, setForm] = useState<UserInput>(empty);
  const [formError, setFormError] = useState<string | null>(null);

  const create = async (e: Event) => {
    e.preventDefault();
    try {
      await api.admin.createUser(form);
      setForm(empty);
      setFormError(null);
      reload();
    } catch (err) {
      setFormError((err as Error).message);
    }
  };

  return (
    <section>
      <h1>Users</h1>
      <form class="card" onSubmit={create}>
        <h2>Add user</h2>
        <p class="muted small">With Google login, the email decides who can sign in.</p>
        <div class="row">
          <input required placeholder="Name" value={form.name} onInput={(e) => setForm({ ...form, name: e.currentTarget.value })} />
          <input required type="email" placeholder="Email" value={form.email} onInput={(e) => setForm({ ...form, email: e.currentTarget.value })} />
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.currentTarget.value as Role })}>
            {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
          <button>Add</button>
        </div>
        {formError && <p class="error">{formError}</p>}
      </form>
      {error && <p class="error">{error}</p>}
      <table>
        <tbody>
          {data?.map((u) => (
            <tr key={u.id}>
              <td><strong>{u.name}</strong></td>
              <td class="muted">{u.email}</td>
              <td class="actions">
                <select
                  value={u.role}
                  disabled={u.id === me?.id}
                  onChange={async (e) => {
                    await api.admin.updateUser(u.id, { role: e.currentTarget.value as Role });
                    reload();
                  }}
                >
                  {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
