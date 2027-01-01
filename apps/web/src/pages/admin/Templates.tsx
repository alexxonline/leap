import { PERIOD_LABELS, PERIODS, PROOF_LABELS, PROOF_TYPES, type Badge, type MissionTemplate, type ProofType } from '@leap/shared';
import { useState } from 'preact/hooks';
import { api, type TemplateInput } from '../../lib/api';
import { formatGoal, formatReward } from '../../lib/format';
import { useData } from '../../lib/hooks';

const empty: TemplateInput = { description: '', targetCount: 1, period: 'once', proofType: null, points: 0, bonusPoints: 0, badgeId: null };

export function Templates() {
  const { data, error, reload } = useData(api.admin.templates);
  const badges = useData(api.admin.badges);
  const [editing, setEditing] = useState<MissionTemplate | null>(null);

  return (
    <section>
      <h1>Mission templates</h1>
      <TemplateForm
        key={editing?.id ?? 'new'}
        initial={editing ?? empty}
        badges={badges.data ?? []}
        title={editing ? 'Edit template' : 'New template'}
        onCancel={editing ? () => setEditing(null) : undefined}
        onSave={async (input) => {
          if (editing) await api.admin.updateTemplate(editing.id, input);
          else await api.admin.createTemplate(input);
          setEditing(null);
          reload();
        }}
      />
      {error && <p class="error">{error}</p>}
      {badges.error && <p class="error">{badges.error}</p>}
      <table>
        <tbody>
          {data?.map((t) => {
            const badge = badges.data?.find((b) => b.id === t.badgeId);
            return (
              <tr key={t.id}>
                <td>{t.description}</td>
                <td class="muted small">
                  {formatGoal(t.targetCount, t.period)}
                  {t.proofType && <div>Proof: {PROOF_LABELS[t.proofType].toLowerCase()}</div>}
                  {(t.points > 0 || t.bonusPoints > 0) && <div>{formatReward(t.points, t.bonusPoints)}</div>}
                  {badge && <div>Badge: {badge.emoji} {badge.name}</div>}
                </td>
                <td class="actions">
                  <button class="secondary" onClick={() => setEditing(t)}>Edit</button>
                  <button
                    class="secondary"
                    onClick={async () => {
                      if (!confirm('Archive this template? Assigned missions keep working.')) return;
                      await api.admin.archiveTemplate(t.id);
                      reload();
                    }}
                  >
                    Archive
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

function TemplateForm(props: {
  initial: TemplateInput;
  badges: Badge[];
  title: string;
  onSave: (input: TemplateInput) => Promise<void>;
  onCancel?: () => void;
}) {
  const [form, setForm] = useState<TemplateInput>({
    description: props.initial.description,
    targetCount: props.initial.targetCount,
    period: props.initial.period,
    proofType: props.initial.proofType,
    points: props.initial.points,
    bonusPoints: props.initial.bonusPoints,
    badgeId: props.initial.badgeId,
  });
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: Event) => {
    e.preventDefault();
    try {
      await props.onSave(form);
      setForm(empty);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <form class="card" onSubmit={submit}>
      <h2>{props.title}</h2>
      <label>
        Description
        <textarea
          required
          rows={2}
          value={form.description}
          onInput={(e) => setForm({ ...form, description: e.currentTarget.value })}
        />
      </label>
      <div class="row">
        <label>
          Times
          <input
            type="number"
            min={1}
            max={1000}
            required
            value={form.targetCount}
            onInput={(e) => setForm({ ...form, targetCount: Number(e.currentTarget.value) })}
          />
        </label>
        <label>
          Period
          <select value={form.period} onChange={(e) => setForm({ ...form, period: e.currentTarget.value as TemplateInput['period'] })}>
            {PERIODS.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
        </label>
        <label>
          Proof
          <select
            value={form.proofType ?? ''}
            onChange={(e) => setForm({ ...form, proofType: (e.currentTarget.value || null) as ProofType | null })}
          >
            <option value="">Not required</option>
            {PROOF_TYPES.map((p) => (
              <option key={p} value={p}>{PROOF_LABELS[p]}</option>
            ))}
          </select>
        </label>
      </div>
      <div class="row">
        <label>
          Points per completion
          <input
            type="number"
            min={0}
            max={1_000_000}
            required
            value={form.points}
            onInput={(e) => setForm({ ...form, points: Number(e.currentTarget.value) })}
          />
        </label>
        <label>
          Bonus for reaching the target
          <input
            type="number"
            min={0}
            max={1_000_000}
            required
            value={form.bonusPoints}
            onInput={(e) => setForm({ ...form, bonusPoints: Number(e.currentTarget.value) })}
          />
        </label>
        <label>
          Badge for reaching the target
          <select
            value={form.badgeId ?? ''}
            onChange={(e) => setForm({ ...form, badgeId: Number(e.currentTarget.value) || null })}
          >
            <option value="">No badge</option>
            {props.badges.map((b) => (
              <option key={b.id} value={b.id}>{b.emoji} {b.name}</option>
            ))}
          </select>
        </label>
      </div>
      <p class="muted small">Goal: {formatGoal(form.targetCount || 1, form.period)}
        {form.proofType && ` · users must attach ${form.proofType === 'image' ? 'an image' : form.proofType === 'link' ? 'a link' : 'a text'} as proof`}
        {(form.points > 0 || form.bonusPoints > 0) && ` · ${formatReward(form.points, form.bonusPoints)}`}
        {form.bonusPoints > 0 && ` (bonus paid once ${PERIOD_LABELS[form.period]})`}
      </p>
      <p class="muted small">Changing points or the badge only affects future approvals; anything already earned stays the same.</p>
      {error && <p class="error">{error}</p>}
      <div class="row">
        <button>Save</button>
        {props.onCancel && <button type="button" class="secondary" onClick={props.onCancel}>Cancel</button>}
      </div>
    </form>
  );
}
