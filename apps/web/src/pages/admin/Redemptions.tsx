import type { AdminRedemption, RedemptionStatus } from '@leap/shared';
import { useState } from 'preact/hooks';
import { Medal } from '../../components/Medal';
import { api } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { useData } from '../../lib/hooks';

export function Redemptions() {
  const [status, setStatus] = useState<RedemptionStatus>('pending');
  const { data, error, reload } = useData(() => api.admin.redemptions(status), [status]);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const review = async (r: AdminRedemption, s: 'delivered' | 'rejected') => {
    const question =
      s === 'delivered'
        ? `Mark "${r.prize}" as delivered to ${r.userName}? This uses up their "${r.badgeName}" badge.`
        : `Reject ${r.userName}'s request for "${r.prize}"? They keep the badge.`;
    if (!confirm(question)) return;
    try {
      await api.admin.reviewRedemption(r.id, s);
      setReviewError(null);
    } catch (err) {
      setReviewError((err as Error).message);
    }
    reload();
  };

  return (
    <section>
      <div class="row spread">
        <h1>Prize requests</h1>
        <select value={status} onChange={(e) => setStatus(e.currentTarget.value as RedemptionStatus)}>
          <option value="pending">Pending</option>
          <option value="delivered">Delivered</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>
      {status === 'pending' && (
        <p class="muted small">Give the user their prize first, then mark the request as delivered.</p>
      )}
      {error && <p class="error">{error}</p>}
      {reviewError && <p class="error">{reviewError}</p>}
      {data?.length === 0 && <p class="muted">Nothing here. 🎉</p>}
      <table>
        <tbody>
          {data?.map((r) => (
            <tr key={r.id}>
              <td>
                <strong>{r.userName}</strong>
                <div class="small muted">{r.userEmail}</div>
              </td>
              <td>
                <div class="with-medal">
                  <Medal emoji={r.emoji} color={r.color} size="small" />
                  <span>
                    <strong>{r.prize}</strong>
                    <div class="small muted">{r.badgeName}</div>
                  </span>
                </div>
              </td>
              <td class="small muted">
                {formatDate(r.createdAt)}
                {r.reviewedAt && <div>Reviewed {formatDate(r.reviewedAt)}</div>}
              </td>
              <td class="actions">
                {r.status === 'pending' && (
                  <>
                    <button onClick={() => review(r, 'delivered')}>Mark delivered</button>
                    <button class="secondary" onClick={() => review(r, 'rejected')}>Reject</button>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
