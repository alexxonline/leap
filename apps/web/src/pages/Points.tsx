import { pointsToCents, type Cashout, type PointEntry, type PointsBalance } from '@leap/shared';
import { useState } from 'preact/hooks';
import { toast } from '../components/Toast';
import { api } from '../lib/api';
import { formatDate, formatMoney, formatPoints } from '../lib/format';
import { useData } from '../lib/hooks';
import { refreshPoints, usePoints } from '../lib/points';

export function Points() {
  const balance = usePoints();
  const cashouts = useData(api.me.cashouts);
  const history = useData(api.me.pointsHistory);

  return (
    <section>
      <h1>My points</h1>
      {balance && (
        <>
          <div class="stats">
            <Stat label="Available" points={balance.available} balance={balance} />
            <Stat label="Waiting for payout" points={balance.held} balance={balance} />
            <Stat label="Total balance" points={balance.balance} balance={balance} />
          </div>
          <CashoutForm
            balance={balance}
            hasPending={cashouts.data?.some((c) => c.status === 'pending') ?? false}
            onRequested={() => {
              void refreshPoints();
              void cashouts.reload();
            }}
          />
        </>
      )}

      <h2>Cash-out requests</h2>
      {cashouts.error && <p class="error">{cashouts.error}</p>}
      {cashouts.data?.length === 0 && <p class="muted">No requests yet.</p>}
      {cashouts.data && cashouts.data.length > 0 && <CashoutTable rows={cashouts.data} />}

      <h2>History</h2>
      {history.error && <p class="error">{history.error}</p>}
      {history.data?.length === 0 && <p class="muted">No points yet. Approved missions earn points.</p>}
      {history.data && history.data.length > 0 && <HistoryTable rows={history.data} />}
    </section>
  );
}

function Stat({ label, points, balance }: { label: string; points: number; balance: PointsBalance }) {
  const { pointsPerUnit, currency } = balance.settings;
  return (
    <div class="card">
      <small class="muted">{label}</small>
      <div class="stat-value">{formatPoints(points)}</div>
      <small class="muted">≈ {formatMoney(pointsToCents(points, pointsPerUnit), currency)}</small>
    </div>
  );
}

function CashoutForm(props: { balance: PointsBalance; hasPending: boolean; onRequested: () => void }) {
  const { available, settings } = props.balance;
  const [points, setPoints] = useState(Math.max(available, 0));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tooFew = available < settings.minCashoutPoints;

  const submit = async (e: Event) => {
    e.preventDefault();
    const money = formatMoney(pointsToCents(points, settings.pointsPerUnit), settings.currency);
    if (!confirm(`Request a payout of ${formatPoints(points)} (${money})?`)) return;
    setBusy(true);
    setError(null);
    try {
      await api.me.requestCashout(points);
      toast('Cash-out requested. An admin will review it.', 'success');
      props.onRequested();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form class="card" onSubmit={submit}>
      <h2>Cash out</h2>
      <p class="muted small">
        {formatPoints(settings.pointsPerUnit)} = {formatMoney(100, settings.currency)} · minimum{' '}
        {formatPoints(settings.minCashoutPoints)} per request
      </p>
      {props.hasPending ? (
        <p class="waiting">You have a request waiting for review.</p>
      ) : tooFew ? (
        <p class="muted">
          You need {formatPoints(settings.minCashoutPoints - available)} more to cash out.
        </p>
      ) : (
        <div class="row">
          <input
            type="number"
            min={settings.minCashoutPoints}
            max={available}
            required
            value={points}
            onInput={(e) => setPoints(Number(e.currentTarget.value))}
          />
          <span class="muted">
            = {formatMoney(pointsToCents(points || 0, settings.pointsPerUnit), settings.currency)}
          </span>
          <button disabled={busy}>Request payout</button>
        </div>
      )}
      {error && <p class="error">{error}</p>}
    </form>
  );
}

function CashoutTable({ rows }: { rows: Cashout[] }) {
  return (
    <table>
      <tbody>
        {rows.map((c) => (
          <tr key={c.id}>
            <td><span class={`status ${c.status}`}>{c.status === 'approved' ? 'paid' : c.status}</span></td>
            <td class="small muted">{formatDate(c.createdAt)}</td>
            <td class="num">{formatPoints(c.points)}</td>
            <td class="num"><strong>{formatMoney(c.amountCents, c.currency)}</strong></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const KIND_LABELS: Record<PointEntry['kind'], string> = {
  completion: 'Completed',
  bonus: 'Target bonus',
  cashout: 'Cashed out',
  badge: 'Badge limit reached',
};

function HistoryTable({ rows }: { rows: PointEntry[] }) {
  return (
    <table>
      <tbody>
        {rows.map((e) => (
          <tr key={e.id}>
            <td class="small muted">{formatDate(e.createdAt)}</td>
            <td>
              {KIND_LABELS[e.kind]}
              {e.badgeName && `: ${e.badgeName}`}
              {e.description && <div class="small muted">{e.description}</div>}
            </td>
            <td class={`num ${e.amount < 0 ? 'muted' : 'success'}`}>
              {e.amount > 0 ? '+' : ''}
              {formatPoints(e.amount)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
