import { useState } from 'preact/hooks';
import { ProgressBar } from '../../components/ProgressBar';
import { api } from '../../lib/api';
import { formatGoal } from '../../lib/format';
import { useData } from '../../lib/hooks';

export function Missions() {
  const [userId, setUserId] = useState<number | undefined>(undefined);
  const users = useData(api.admin.users);
  const templates = useData(api.admin.templates);
  const missions = useData(() => api.admin.missions(userId), [userId]);

  const [templateId, setTemplateId] = useState<number | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const toggle = (id: number) => {
    const next = new Set(selected);
    next.has(id) ? next.delete(id) : next.add(id);
    setSelected(next);
  };

  const assign = async (e: Event) => {
    e.preventDefault();
    if (!templateId || selected.size === 0) return;
    try {
      await api.admin.assign(templateId, [...selected]);
      setSelected(new Set());
      setError(null);
      missions.reload();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <section>
      <h1>Missions</h1>

      <form class="card" onSubmit={assign}>
        <h2>Assign a mission</h2>
        <label>
          Template
          <select value={templateId ?? ''} onChange={(e) => setTemplateId(Number(e.currentTarget.value) || null)}>
            <option value="">Choose a template…</option>
            {templates.data?.map((t) => (
              <option key={t.id} value={t.id}>
                {t.description} — {formatGoal(t.targetCount, t.period)}
              </option>
            ))}
          </select>
        </label>
        <fieldset>
          <legend>Users</legend>
          <div class="chips">
            {users.data?.map((u) => (
              <label key={u.id} class={`chip ${selected.has(u.id) ? 'on' : ''}`}>
                <input type="checkbox" checked={selected.has(u.id)} onChange={() => toggle(u.id)} />
                {u.name}
              </label>
            ))}
          </div>
        </fieldset>
        {error && <p class="error">{error}</p>}
        <button disabled={!templateId || selected.size === 0}>
          Assign to {selected.size} user{selected.size === 1 ? '' : 's'}
        </button>
      </form>

      <div class="row spread">
        <h2>Active missions</h2>
        <select value={userId ?? ''} onChange={(e) => setUserId(Number(e.currentTarget.value) || undefined)}>
          <option value="">All users</option>
          {users.data?.map((u) => (
            <option key={u.id} value={u.id}>{u.name}</option>
          ))}
        </select>
      </div>
      {missions.data?.length === 0 && <p class="muted">No active missions.</p>}
      <table>
        <tbody>
          {missions.data?.map((m) => (
            <tr key={m.id}>
              <td><strong>{m.userName}</strong></td>
              <td>
                {m.description}
                <div class="small muted">{formatGoal(m.targetCount, m.period)}</div>
              </td>
              <td class="wide"><ProgressBar progress={m.progress} /></td>
              <td class="actions">
                <button
                  class="secondary"
                  onClick={async () => {
                    if (!confirm(`Remove this mission from ${m.userName}?`)) return;
                    await api.admin.archiveMission(m.id);
                    missions.reload();
                  }}
                >
                  Remove
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
