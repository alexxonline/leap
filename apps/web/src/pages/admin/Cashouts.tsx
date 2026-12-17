import type { AdminCashout, CashoutStatus } from '@leap/shared';
import { useState } from 'preact/hooks';
import { api } from '../../lib/api';
import { formatDate, formatMoney, formatPoints } from '../../lib/format';
import { useData } from '../../lib/hooks';

export function Cashouts() {
  const [status, setStatus] = useState<CashoutStatus>('pending');
  const { data, error, reload } = useData(() => api.admin.cashouts(status), [status]);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const review = async (c: AdminCashout, s: 'approved' | 'rejected') => {
    const money = formatMoney(c.amountCents, c.currency);
    const question =
      s === 'approved'
        ? `Mark ${money} to ${c.userName} as paid? This deducts ${formatPoints(c.points)} from their balance.`
        : `Reject ${c.userName}'s request for ${money}? The points go back to their balance.`;
    if (!confirm(question)) return;
    try {
      await api.admin.reviewCashout(c.id, s);
      setReviewError(null);
    } catch (err) {
      setReviewError((err as Error).message);
    }
    reload();
  };

  return (
    <section>
      <div class="row spread">
        <h1>Cash-outs</h1>
        <select value={status} onChange={(e) => setStatus(e.currentTarget.value as CashoutStatus)}>
          <option value="pending">Pending</option>
          <option value="approved">Paid</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>
      {status === 'pending' && (
        <p class="muted small">Pay the user outside Leap first, then mark the request as paid.</p>
      )}
      {error && <p class="error">{error}</p>}
      {reviewError && <p class="error">{reviewError}</p>}
      {data?.length === 0 && <p class="muted">Nothing here. 🎉</p>}
      <table>
        <tbody>
          {data?.map((c) => (
            <tr key={c.id}>
              <td>
                <strong>{c.userName}</strong>
                <div class="small muted">{c.userEmail}</div>
              </td>
              <td class="small muted">
                {formatDate(c.createdAt)}
                {c.reviewedAt && <div>Reviewed {formatDate(c.reviewedAt)}</div>}
              </td>
              <td class="num">
                <strong>{formatMoney(c.amountCents, c.currency)}</strong>
                <div class="small muted">
                  {formatPoints(c.points)} at {formatPoints(c.pointsPerUnit)}/{c.currency}
                </div>
              </td>
              <td class="actions">
                {c.status === 'pending' && (
                  <>
                    <button onClick={() => review(c, 'approved')}>Mark paid</button>
                    <button class="secondary" onClick={() => review(c, 'rejected')}>Reject</button>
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
