import type { CompletionStatus } from '@leap/shared';
import { useState } from 'preact/hooks';
import { api } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { useData } from '../../lib/hooks';

export function Review() {
  const [status, setStatus] = useState<CompletionStatus>('pending');
  const { data, error, reload } = useData(() => api.admin.completions(status), [status]);

  const [reviewError, setReviewError] = useState<string | null>(null);

  const review = async (id: number, s: 'approved' | 'rejected') => {
    try {
      await api.admin.review(id, s);
      setReviewError(null);
      reload();
    } catch (err) {
      setReviewError((err as Error).message);
    }
  };

  return (
    <section>
      <div class="row spread">
        <h1>Review completions</h1>
        <select value={status} onChange={(e) => setStatus(e.currentTarget.value as CompletionStatus)}>
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>
      {error && <p class="error">{error}</p>}
      {reviewError && <p class="error">{reviewError}</p>}
      {data?.length === 0 && <p class="muted">Nothing here. 🎉</p>}
      <table>
        <tbody>
          {data?.map((c) => (
            <tr key={c.id}>
              <td><strong>{c.userName}</strong></td>
              <td>
                {c.description}
                {c.note && <div class="small muted">"{c.note}"</div>}
              </td>
              <td class="small muted">{formatDate(c.createdAt)}</td>
              <td class="actions">
                {c.status !== 'approved' && <button onClick={() => review(c.id, 'approved')}>Approve</button>}
                {c.status !== 'rejected' && (
                  <button class="secondary" onClick={() => review(c.id, 'rejected')}>Reject</button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
