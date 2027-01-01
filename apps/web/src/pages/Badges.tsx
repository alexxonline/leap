import type { BadgeAward, MyBadge } from '@leap/shared';
import { useState } from 'preact/hooks';
import { Medal } from '../components/Medal';
import { toast } from '../components/Toast';
import { api } from '../lib/api';
import { formatDate, formatPoints } from '../lib/format';
import { useData } from '../lib/hooks';

export function Badges() {
  const badges = useData(api.me.badges);
  const redemptions = useData(api.me.redemptions);

  return (
    <section>
      <h1>My badges</h1>
      {badges.error && <p class="error">{badges.error}</p>}
      {badges.data?.length === 0 && <p class="muted">No badges yet. None of your missions award one right now.</p>}
      {badges.data && badges.data.length > 0 && (
        <div class="grid">
          {badges.data.map((b) => (
            <BadgeCard
              key={b.id}
              badge={b}
              onRedeemed={() => {
                void badges.reload();
                void redemptions.reload();
              }}
            />
          ))}
        </div>
      )}

      <h2 class="section-title spaced">Prize requests</h2>
      {redemptions.error && <p class="error">{redemptions.error}</p>}
      {redemptions.data?.length === 0 && <p class="muted">No requests yet.</p>}
      {redemptions.data && redemptions.data.length > 0 && (
        <table>
          <tbody>
            {redemptions.data.map((r) => (
              <tr key={r.id}>
                <td><span class={`status ${r.status}`}>{r.status}</span></td>
                <td>
                  <div class="with-medal">
                    <Medal emoji={r.emoji} color={r.color} size="small" />
                    <span>
                      <strong>{r.prize}</strong>
                      <div class="small muted">{r.badgeName}</div>
                    </span>
                  </div>
                </td>
                <td class="small muted">{formatDate(r.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function BadgeCard({ badge, onRedeemed }: { badge: MyBadge; onRedeemed: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const atLimit = badge.held >= badge.maxHeld;

  const redeem = async (award: BadgeAward) => {
    if (!confirm(`Redeem one "${badge.name}" badge for: ${award.prize}?`)) return;
    setBusy(true);
    setError(null);
    try {
      await api.me.redeemBadge(award.id);
      toast('Prize requested. An admin will deliver it.', 'success');
      onRedeemed();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <article class={`card badge-card ${badge.held === 0 ? 'unearned' : ''}`}>
      <div class="with-medal">
        <Medal emoji={badge.emoji} color={badge.color} size="large" />
        <div>
          <p class="mission-desc">{badge.name}</p>
          <small class="muted">{badge.held} of {badge.maxHeld} held</small>
        </div>
      </div>
      {badge.held === 0 && <p class="small muted">Not earned yet. Prize: {badge.prize}</p>}
      {badge.awards.length > 0 && (
        <ul class="awards">
          {badge.awards.map((a) => (
            <li key={a.id}>
              <span>
                {a.prize}
                <div class="small muted">Earned {formatDate(a.createdAt)}</div>
              </span>
              {a.requested ? (
                <span class="status pending">requested</span>
              ) : (
                <button disabled={busy} onClick={() => redeem(a)}>Redeem</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {atLimit && (
        <p class="small waiting">
          You're at the limit. Until a prize is delivered, you'll get {formatPoints(badge.points)} instead of another badge.
        </p>
      )}
      {error && <p class="error">{error}</p>}
    </article>
  );
}
