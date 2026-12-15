import type { Mission } from '@leap/shared';
import { useState } from 'preact/hooks';
import { ProgressBar } from '../components/ProgressBar';
import { api } from '../lib/api';
import { formatDate, formatGoal } from '../lib/format';
import { useData } from '../lib/hooks';

export function MyMissions() {
  const { data, error, reload } = useData(api.me.missions);

  return (
    <section>
      <h1>My missions</h1>
      {error && <p class="error">{error}</p>}
      {data?.length === 0 && <p class="muted">No missions yet. Your admin will assign some soon.</p>}
      <div class="grid">
        {data?.map((m) => <MissionCard key={m.id} mission={m} onChange={reload} />)}
      </div>
    </section>
  );
}

function MissionCard({ mission, onChange }: { mission: Mission; onChange: () => void }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const { progress } = mission;
  const full = progress.approved + progress.pending >= progress.target;

  const log = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.me.logCompletion(mission.id, note || undefined);
      setNote('');
      onChange();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <article class={`card mission ${progress.complete ? 'done' : ''}`}>
      <p class="mission-desc">{mission.description}</p>
      <p class="muted small">Goal: {formatGoal(mission.targetCount, mission.period)}</p>
      <ProgressBar progress={progress} />
      {progress.complete ? (
        <p class="success">✓ Mission complete{mission.period !== 'once' && ' for this period'}!</p>
      ) : full ? (
        <p class="muted small">Waiting for admin review.</p>
      ) : (
        <form onSubmit={log} class="row">
          <input
            placeholder="Note (optional)"
            value={note}
            onInput={(e) => setNote(e.currentTarget.value)}
            maxLength={1000}
          />
          <button disabled={busy}>I did it</button>
        </form>
      )}
      {error && <p class="error">{error}</p>}
      <button class="link small" onClick={() => setShowHistory(!showHistory)}>
        {showHistory ? 'Hide' : 'Show'} history
      </button>
      {showHistory && <History mission={mission} onChange={onChange} />}
    </article>
  );
}

function History({ mission, onChange }: { mission: Mission; onChange: () => void }) {
  // `mission` is a new object after every reload of the list, so the history refetches along with it.
  const { data } = useData(() => api.me.completions(mission.id), [mission]);
  if (!data) return null;
  if (data.length === 0) return <p class="muted small">Nothing logged yet.</p>;
  return (
    <ul class="history">
      {data.map((c) => (
        <li key={c.id}>
          <span class={`status ${c.status}`}>{c.status}</span>
          <span class="small">{formatDate(c.createdAt)}</span>
          {c.note && <span class="small muted">"{c.note}"</span>}
          {c.status === 'pending' && (
            <button
              class="link small"
              onClick={async () => {
                await api.me.withdraw(c.id);
                onChange();
              }}
            >
              withdraw
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
