import type { HeldBadge, Mission, Period } from '@leap/shared';
import { useState } from 'preact/hooks';
import { Medal } from '../components/Medal';
import { ProgressBar } from '../components/ProgressBar';
import { ProofInput, ProofView } from '../components/ProofInput';
import { Rings } from '../components/Rings';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDate, formatEndsIn, formatGoal, formatPoints, formatReward } from '../lib/format';
import { useData } from '../lib/hooks';

const PERIOD_ICONS: Record<Period, string> = { once: '🎯', daily: '☀️', weekly: '📅', monthly: '🗓️' };
const PERIOD_NAMES: Record<Period, string> = { once: 'One-off', daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly' };

export function MyMissions() {
  const { data, error, reload } = useData(api.me.missions);

  return (
    <section>
      {error && <p class="error">{error}</p>}
      {data?.length === 0 && (
        <>
          <h1>My missions</h1>
          <p class="muted">No missions yet. Your admin will assign some soon.</p>
        </>
      )}
      {data && data.length > 0 && (
        <>
          <Summary missions={data} />
          <h2 class="section-title">
            My missions <small>Periods use UTC · weeks start Monday</small>
          </h2>
          <div class="grid">
            {data.map((m) => <MissionCard key={m.id} mission={m} onChange={reload} />)}
          </div>
        </>
      )}
    </section>
  );
}

function Summary({ missions }: { missions: Mission[] }) {
  const { user } = useAuth();
  let target = 0, approved = 0, pending = 0, complete = 0;
  for (const { progress: p } of missions) {
    target += p.target;
    approved += Math.min(p.approved, p.target);
    pending += p.pending;
    if (p.complete) complete++;
  }
  const goals = approved / target;
  const logged = Math.min(1, (approved + pending) / target);
  const name = user?.name ?? '';
  const heading = complete === missions.length ? `All done, ${name}! 🎉` : approved > 0 ? `Nice work, ${name}` : `Let's go, ${name}`;

  return (
    <section class="summary">
      <Rings
        value={`${Math.round(goals * 100)}%`}
        caption="of goals"
        rings={[
          { value: goals, color: 'var(--accent)' },
          { value: complete / missions.length, color: 'var(--blue)' },
          { value: logged, color: 'var(--pending)' },
        ]}
      />
      <div>
        <h1>{heading}</h1>
        <p class="muted">
          {complete} of {missions.length} missions complete
          {pending > 0 && ` · ${pending} waiting for review`}
        </p>
        <ul class="ring-keys">
          <li style={{ '--key': 'var(--accent)' }}>Goals approved {approved}/{target}</li>
          <li style={{ '--key': 'var(--blue)' }}>Missions complete {complete}/{missions.length}</li>
          <li style={{ '--key': 'var(--pending)' }}>Logged, incl. pending {approved + pending}/{target}</li>
        </ul>
      </div>
    </section>
  );
}

function MissionCard({ mission, onChange }: { mission: Mission; onChange: () => void }) {
  const [note, setNote] = useState('');
  const [proof, setProof] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const { progress } = mission;
  const full = progress.approved + progress.pending >= progress.target;
  const endsIn = formatEndsIn(progress.periodEnd);

  const { proofType } = mission;
  const missingProof = proofType !== null && !proof.trim();

  const log = async (e: Event) => {
    e.preventDefault();
    if (missingProof) {
      setError('Add your proof before submitting');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.me.logCompletion(mission.id, { note: note || undefined, proof: proofType ? proof : undefined });
      setNote('');
      setProof('');
      onChange();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <article class={`card mission ${progress.complete ? 'done' : ''}`}>
      <div class="mission-top">
        <span class="mission-icon" aria-hidden="true">{PERIOD_ICONS[mission.period]}</span>
        <div class="mission-title">
          <p class="mission-desc">{mission.description}</p>
          <small class="muted">
            {formatGoal(mission.targetCount, mission.period)}
            {endsIn && ` · ${endsIn}`}
          </small>
          {(mission.points > 0 || mission.bonusPoints > 0) && (
            <small class="reward">⭐ {formatReward(mission.points, mission.bonusPoints)}</small>
          )}
        </div>
        <span class="pill">{PERIOD_NAMES[mission.period]}</span>
      </div>
      {/* A finished one-off mission can't earn its badge again. */}
      {mission.badge && !(progress.complete && mission.period === 'once') && <BadgeReward badge={mission.badge} />}
      <ProgressBar progress={progress} />
      {progress.complete ? (
        <p class="success">✓ Complete{mission.period !== 'once' && ' for this period'}</p>
      ) : full ? (
        <p class="waiting">Waiting for review</p>
      ) : (
        <form onSubmit={log} class={proofType ? 'log-form' : 'row'}>
          {proofType && <ProofInput type={proofType} value={proof} onChange={setProof} />}
          {proofType ? (
            <div class="row">
              {proofType !== 'text' && (
                <input
                  placeholder="Note (optional)"
                  value={note}
                  onInput={(e) => setNote(e.currentTarget.value)}
                  maxLength={1000}
                />
              )}
              <button disabled={busy || missingProof}>I did it</button>
            </div>
          ) : (
            <>
              <input
                placeholder="Note (optional)"
                value={note}
                onInput={(e) => setNote(e.currentTarget.value)}
                maxLength={1000}
              />
              <button disabled={busy}>I did it</button>
            </>
          )}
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

function BadgeReward({ badge }: { badge: HeldBadge }) {
  const atLimit = badge.held >= badge.maxHeld;
  return (
    <div class="with-medal badge-reward">
      <Medal emoji={badge.emoji} color={badge.color} size="small" />
      <small>
        <strong>{badge.name}</strong> badge
        <div class={atLimit ? 'waiting' : 'muted'}>
          {atLimit
            ? `You hold ${badge.held} of ${badge.maxHeld}, so the next one becomes ${formatPoints(badge.points)}`
            : `Prize: ${badge.prize}`}
        </div>
      </small>
    </div>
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
          <ProofView proofType={c.proofType} proof={c.proof} imageSize={c.imageSize} imageUrl={api.me.proofImageUrl(c.id)} />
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
