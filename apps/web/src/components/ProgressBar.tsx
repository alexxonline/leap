import type { Progress } from '@leap/shared';

export function ProgressBar({ progress }: { progress: Progress }) {
  const pct = (n: number) => `${Math.min(100, (n / progress.target) * 100)}%`;
  return (
    <div class="progress">
      <div class="progress-track">
        <div class="progress-approved" style={{ width: pct(progress.approved) }} />
        <div class="progress-pending" style={{ width: pct(progress.pending) }} />
      </div>
      <span class="progress-label">
        {progress.approved}/{progress.target}
        {progress.pending > 0 && <span class="muted"> (+{progress.pending} pending)</span>}
      </span>
    </div>
  );
}
