import { pointsToCents, type PointsSettings } from '@leap/shared';
import { useState } from 'preact/hooks';
import { toast } from '../../components/Toast';
import { api } from '../../lib/api';
import { formatMoney, formatPoints } from '../../lib/format';
import { useData } from '../../lib/hooks';

export function Settings() {
  const { data, error } = useData(api.admin.settings);
  return (
    <section>
      <h1>Settings</h1>
      {error && <p class="error">{error}</p>}
      {data && <SettingsForm initial={data} />}
    </section>
  );
}

function SettingsForm({ initial }: { initial: PointsSettings }) {
  const [form, setForm] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const validCurrency = /^[A-Z]{3}$/.test(form.currency);

  const submit = async (e: Event) => {
    e.preventDefault();
    try {
      setForm(await api.admin.saveSettings(form));
      setError(null);
      toast('Settings saved', 'success');
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <form class="card" onSubmit={submit}>
      <h2>Points and cash-outs</h2>
      <div class="row">
        <label>
          Points per 1 {validCurrency ? form.currency : 'unit'}
          <input
            type="number"
            min={1}
            required
            value={form.pointsPerUnit}
            onInput={(e) => setForm({ ...form, pointsPerUnit: Number(e.currentTarget.value) })}
          />
        </label>
        <label>
          Currency
          <input
            required
            maxLength={3}
            pattern="[A-Za-z]{3}"
            value={form.currency}
            onInput={(e) => setForm({ ...form, currency: e.currentTarget.value.toUpperCase() })}
          />
        </label>
        <label>
          Minimum cash-out (points)
          <input
            type="number"
            min={1}
            required
            value={form.minCashoutPoints}
            onInput={(e) => setForm({ ...form, minCashoutPoints: Number(e.currentTarget.value) })}
          />
        </label>
      </div>
      {validCurrency && form.pointsPerUnit > 0 && (
        <p class="muted small">
          {formatPoints(form.pointsPerUnit)} = {formatMoney(100, form.currency)}. The smallest payout is{' '}
          {formatMoney(pointsToCents(form.minCashoutPoints, form.pointsPerUnit), form.currency)}. Changes
          apply to new requests only; pending requests keep the rate they were made with.
        </p>
      )}
      {error && <p class="error">{error}</p>}
      <button>Save</button>
    </form>
  );
}
