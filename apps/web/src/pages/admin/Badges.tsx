import { isEmoji, type Badge } from '@leap/shared';
import { useState } from 'preact/hooks';
import { Medal } from '../../components/Medal';
import { api, type BadgeInput } from '../../lib/api';
import { formatPoints } from '../../lib/format';
import { useData } from '../../lib/hooks';

const SUGGESTED_EMOJI = ['🏆', '🥇', '⭐', '🔥', '💪', '📚', '🎯', '🚀', '🧠', '🌱'];

const empty: BadgeInput = { name: '', emoji: '🏆', color: '#e8b93a', prize: '', maxHeld: 1, points: 0 };

export function Badges() {
  const { data, error, reload } = useData(api.admin.badges);
  const [editing, setEditing] = useState<Badge | null>(null);
  const [archiveError, setArchiveError] = useState<string | null>(null);

  const archive = async (b: Badge) => {
    if (!confirm(`Archive "${b.name}"? Missions stop awarding it. Badges already earned can still be redeemed.`)) return;
    try {
      await api.admin.archiveBadge(b.id);
      setArchiveError(null);
      if (editing?.id === b.id) setEditing(null);
    } catch (err) {
      setArchiveError((err as Error).message);
    }
    reload();
  };

  return (
    <section>
      <h1>Badges</h1>
      <BadgeForm
        key={editing?.id ?? 'new'}
        initial={editing ?? empty}
        title={editing ? 'Edit badge' : 'New badge'}
        onCancel={editing ? () => setEditing(null) : undefined}
        onSave={async (input) => {
          if (editing) await api.admin.updateBadge(editing.id, input);
          else await api.admin.createBadge(input);
          setEditing(null);
          reload();
        }}
      />
      {error && <p class="error">{error}</p>}
      {archiveError && <p class="error">{archiveError}</p>}
      {data?.length === 0 && <p class="muted">No badges yet. Create one, then pick it on a mission template.</p>}
      <table>
        <tbody>
          {data?.map((b) => (
            <tr key={b.id}>
              <td>
                <div class="with-medal">
                  <Medal emoji={b.emoji} color={b.color} />
                  <strong>{b.name}</strong>
                </div>
              </td>
              <td>{b.prize}</td>
              <td class="small muted">
                Up to {b.maxHeld} per user
                <div>{formatPoints(b.points)} at the limit</div>
              </td>
              <td class="actions">
                <button class="secondary" onClick={() => setEditing(b)}>Edit</button>
                <button class="secondary" onClick={() => archive(b)}>Archive</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function BadgeForm(props: {
  initial: BadgeInput;
  title: string;
  onSave: (input: BadgeInput) => Promise<void>;
  onCancel?: () => void;
}) {
  const { name, emoji, color, prize, maxHeld, points } = props.initial;
  const [form, setForm] = useState<BadgeInput>({ name, emoji, color, prize, maxHeld, points });
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: Event) => {
    e.preventDefault();
    if (!isEmoji(form.emoji.trim())) {
      setError('Use a single emoji');
      return;
    }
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
      <div class="badge-design">
        <Medal emoji={form.emoji} color={form.color} size="large" />
        <label>
          Emoji
          <input
            class="emoji-input"
            required
            value={form.emoji}
            onInput={(e) => setForm({ ...form, emoji: e.currentTarget.value })}
          />
        </label>
        <label>
          Color
          <input type="color" value={form.color} onInput={(e) => setForm({ ...form, color: e.currentTarget.value })} />
        </label>
        <div class="emoji-picks" role="group" aria-label="Suggested emoji">
          {SUGGESTED_EMOJI.map((s) => (
            <button key={s} type="button" class="secondary" aria-label={`Use ${s}`} onClick={() => setForm({ ...form, emoji: s })}>
              {s}
            </button>
          ))}
        </div>
      </div>
      <div class="row fields">
        <label>
          Name
          <input required maxLength={60} value={form.name} onInput={(e) => setForm({ ...form, name: e.currentTarget.value })} />
        </label>
        <label>
          Prize
          <input
            required
            maxLength={200}
            placeholder="e.g. A book of your choice"
            value={form.prize}
            onInput={(e) => setForm({ ...form, prize: e.currentTarget.value })}
          />
        </label>
      </div>
      <div class="row">
        <label>
          Most a user can hold
          <input
            type="number"
            min={1}
            max={1000}
            required
            value={form.maxHeld}
            onInput={(e) => setForm({ ...form, maxHeld: Number(e.currentTarget.value) })}
          />
        </label>
        <label>
          Points when at the limit
          <input
            type="number"
            min={0}
            max={1_000_000}
            required
            value={form.points}
            onInput={(e) => setForm({ ...form, points: Number(e.currentTarget.value) })}
          />
        </label>
      </div>
      <p class="muted small">
        A user who already holds {form.maxHeld} gets {form.points > 0 ? formatPoints(form.points) : 'nothing'} instead of
        another badge. Badges already earned keep the prize they had when they were earned.
      </p>
      {error && <p class="error">{error}</p>}
      <div class="row">
        <button>Save</button>
        {props.onCancel && <button type="button" class="secondary" onClick={props.onCancel}>Cancel</button>}
      </div>
    </form>
  );
}
