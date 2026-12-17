import type { AdminCompletion, CompletionStatus } from '@leap/shared';
import { useState } from 'preact/hooks';
import { ProofView } from '../../components/ProofInput';
import { api } from '../../lib/api';
import { formatBytes, formatDate } from '../../lib/format';
import { shrinkProof } from '../../lib/shrink';
import { useData } from '../../lib/hooks';

export function Review() {
  const [status, setStatus] = useState<CompletionStatus>('pending');
  const { data, error, reload } = useData(() => api.admin.completions(status), [status]);

  const [reviewError, setReviewError] = useState<string | null>(null);

  const review = async (c: AdminCompletion, s: 'approved' | 'rejected') => {
    try {
      await api.admin.review(c.id, s);
      setReviewError(null);
    } catch (err) {
      setReviewError((err as Error).message);
      return;
    }
    // The review is saved; shrinking is a separate, best-effort step that toasts on failure.
    if (c.proofType === 'image' && c.imageSize !== null) await shrinkProof(c.id);
    reload();
  };

  const deleteImage = async (c: AdminCompletion) => {
    const warning = c.status === 'pending' ? ' It is still pending, so you will have to review it without the image.' : '';
    if (!confirm(`Delete this image proof (${formatBytes(c.imageSize ?? 0)})?${warning}`)) return;
    try {
      await api.admin.deleteProof(c.id);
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
                {c.proofType && (
                  <div>
                    <ProofView
                      proofType={c.proofType}
                      proof={c.proof}
                      imageSize={c.imageSize}
                      imageUrl={api.admin.proofImageUrl(c.id)}
                    />
                    {c.proofType === 'image' && c.imageSize !== null && (
                      <span class="small muted">
                        {formatBytes(c.imageSize)} ·{' '}
                        <button class="link small" onClick={() => deleteImage(c)}>delete image</button>
                      </span>
                    )}
                  </div>
                )}
              </td>
              <td class="small muted">{formatDate(c.createdAt)}</td>
              <td class="actions">
                {/* Reviews are final, so only pending completions can be reviewed. */}
                {c.status === 'pending' && (
                  <>
                    <button onClick={() => review(c, 'approved')}>Approve</button>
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
