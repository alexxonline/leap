import { IMAGE_PURGE_STATUSES, type ImagePurgeFilter, type ImagePurgeStatus, type StorageTotal } from '@leap/shared';
import { useEffect, useState } from 'preact/hooks';
import { toast } from '../../components/Toast';
import { api } from '../../lib/api';
import { formatBytes, formatDate } from '../../lib/format';
import { useData } from '../../lib/hooks';
import { shrinkProof } from '../../lib/shrink';

/** Cloudflare D1's maximum database size per plan. */
const D1_LIMITS = [
  { label: 'D1 free plan', bytes: 500 * 1024 ** 2 },
  { label: 'D1 paid plan', bytes: 10 * 1024 ** 3 },
];

const PURGE_LABELS: Record<ImagePurgeStatus, string> = {
  reviewed: 'approved or rejected',
  approved: 'approved',
  rejected: 'rejected',
};

export function Storage() {
  const { data, error, reload } = useData(api.admin.storage);

  return (
    <section>
      <h1>Storage</h1>
      {error && <p class="error">{error}</p>}
      {data && (
        <>
          <Usage images={data.images} text={data.text} />
          <div class="stats">
            {(['pending', 'approved', 'rejected'] as const).map((s) => (
              <div class="card" key={s}>
                <span class={`status ${s}`}>{s}</span>
                <div class="stat-value">{formatBytes(data.byStatus[s].bytes)}</div>
                <small class="muted">
                  {data.byStatus[s].count} image{data.byStatus[s].count === 1 ? '' : 's'}
                </small>
              </div>
            ))}
          </div>
        </>
      )}

      <PurgeCalculator onPurged={reload} />

      {data && data.byUser.length > 0 && (
        <>
          <h2>Images by user</h2>
          <table>
            <tbody>
              {data.byUser.map((u) => (
                <tr key={u.userId}>
                  <td><strong>{u.userName}</strong></td>
                  <td class="num muted small">{u.count} image{u.count === 1 ? '' : 's'}</td>
                  <td class="num">{formatBytes(u.bytes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {data && data.largest.length > 0 && (
        <>
          <h2 style={{ marginTop: '1.5rem' }}>Largest images</h2>
          <table>
            <tbody>
              {data.largest.map((img) => (
                <tr key={img.completionId}>
                  <td>
                    <a href={api.admin.proofImageUrl(img.completionId)} target="_blank" rel="noopener noreferrer" class="proof-thumb">
                      <img src={api.admin.proofImageUrl(img.completionId)} alt="Proof" loading="lazy" />
                    </a>
                  </td>
                  <td>
                    <strong>{img.userName}</strong>
                    <div class="small">{img.description}</div>
                    <div class="small muted">{formatDate(img.createdAt)}</div>
                  </td>
                  <td><span class={`status ${img.status}`}>{img.status}</span></td>
                  <td class="num">{formatBytes(img.bytes)}</td>
                  <td class="actions">
                    {img.status !== 'pending' && (
                      <button
                        class="secondary"
                        onClick={async () => {
                          await shrinkProof(img.completionId, { announceSuccess: true });
                          reload();
                        }}
                      >
                        Shrink
                      </button>
                    )}
                    <button
                      class="secondary"
                      onClick={async () => {
                        const pending = img.status === 'pending' ? ' It is still pending review.' : '';
                        if (!confirm(`Delete this image (${formatBytes(img.bytes)})?${pending}`)) return;
                        try {
                          await api.admin.deleteProof(img.completionId);
                          toast(`Deleted image, freed ${formatBytes(img.bytes)}`, 'success');
                        } catch (err) {
                          toast((err as Error).message, 'error');
                        }
                        reload();
                      }}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}

function Usage({ images, text }: { images: StorageTotal; text: StorageTotal }) {
  const total = images.bytes + text.bytes;
  const avg = images.count ? images.bytes / images.count : 0;
  return (
    <div class="stats">
      <div class="card">
        <small class="muted">Image proofs</small>
        <div class="stat-value">{formatBytes(images.bytes)}</div>
        <small class="muted">
          {images.count} image{images.count === 1 ? '' : 's'}
          {avg > 0 && ` · avg ${formatBytes(Math.round(avg))}`}
        </small>
      </div>
      <div class="card">
        <small class="muted">Text proofs & notes</small>
        <div class="stat-value">{formatBytes(text.bytes)}</div>
        <small class="muted">{text.count} completions</small>
      </div>
      {D1_LIMITS.map((limit) => {
        const share = Math.min(1, total / limit.bytes);
        const room = avg > 0 ? Math.max(0, Math.floor((limit.bytes - total) / avg)) : null;
        return (
          <div class="card" key={limit.label}>
            <small class="muted">{limit.label} ({formatBytes(limit.bytes)})</small>
            <div class="stat-value">{(share * 100).toFixed(share < 0.1 ? 2 : 1)}%</div>
            <div class="meter"><div style={{ width: `${share * 100}%` }} /></div>
            {room !== null && <small class="muted">room for ~{room.toLocaleString()} more images at the average size</small>}
          </div>
        );
      })}
    </div>
  );
}

/** Previews how much a bulk image deletion would free, then runs it. */
function PurgeCalculator({ onPurged }: { onPurged: () => void }) {
  const [filter, setFilter] = useState<ImagePurgeFilter>({ status: 'reviewed', olderThanDays: 30 });
  const [preview, setPreview] = useState<StorageTotal | null>(null);
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let stale = false;
    setPreview(null);
    const timer = setTimeout(() => {
      api.admin
        .purgePreview(filter)
        .then((p) => !stale && setPreview(p))
        .catch((err) => !stale && toast((err as Error).message, 'error'));
    }, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [filter.status, filter.olderThanDays, refresh]);

  const purge = async (e: Event) => {
    e.preventDefault();
    if (!preview?.count) return;
    if (!confirm(`Permanently delete ${preview.count} image${preview.count === 1 ? '' : 's'} (${formatBytes(preview.bytes)})?`)) return;
    setBusy(true);
    try {
      const freed = await api.admin.purge(filter);
      toast(`Deleted ${freed.count} image${freed.count === 1 ? '' : 's'}, freed ${formatBytes(freed.bytes)}`, 'success');
      setRefresh((n) => n + 1);
      onPurged();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form class="card" onSubmit={purge}>
      <h2>Free up space</h2>
      <p class="muted small">
        Delete the images of completions that were reviewed a while ago. The completions stay, and pending ones are never
        touched.
      </p>
      <div class="row">
        <label>
          Completions that are
          <select
            value={filter.status}
            onChange={(e) => setFilter({ ...filter, status: e.currentTarget.value as ImagePurgeStatus })}
          >
            {IMAGE_PURGE_STATUSES.map((s) => (
              <option key={s} value={s}>{PURGE_LABELS[s]}</option>
            ))}
          </select>
        </label>
        <label>
          Reviewed at least (days ago)
          <input
            type="number"
            min={0}
            max={3650}
            value={filter.olderThanDays}
            onInput={(e) => setFilter({ ...filter, olderThanDays: Math.max(0, Number(e.currentTarget.value) || 0) })}
          />
        </label>
      </div>
      <p>
        {preview === null ? (
          <span class="muted">Calculating…</span>
        ) : preview.count === 0 ? (
          <span class="muted">No images match.</span>
        ) : (
          <>
            Would delete <strong>{preview.count}</strong> image{preview.count === 1 ? '' : 's'} and free{' '}
            <strong>{formatBytes(preview.bytes)}</strong>.
          </>
        )}
      </p>
      <button disabled={busy || !preview?.count}>Delete matching images</button>
    </form>
  );
}
