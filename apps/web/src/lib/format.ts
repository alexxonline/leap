import { PERIOD_LABELS, type Period } from '@leap/shared';

export const formatGoal = (target: number, period: Period) =>
  `${target} time${target === 1 ? '' : 's'} ${PERIOD_LABELS[period]}`;

export const formatDate = (ms: number) =>
  new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** "ends in 5 days" / "ends in 9 h" for a period end (ms), or null for `once`. */
export const formatEndsIn = (end: number | null, now = Date.now()) => {
  if (end === null) return null;
  const hours = Math.max(0, Math.ceil((end - now) / 3_600_000));
  if (hours < 48) return `ends in ${hours} h`;
  return `ends in ${Math.ceil(hours / 24)} days`;
};

/** "512 B" / "4.2 KB" / "1.3 MB" (base 1024). */
export const formatBytes = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`;
};

/** "1,250 pts" */
export const formatPoints = (points: number) => `${points.toLocaleString()} pt${Math.abs(points) === 1 ? '' : 's'}`;

/** "+10 pts each · +50 bonus" */
export const formatReward = (points: number, bonusPoints: number) =>
  [points > 0 && `+${formatPoints(points)} each`, bonusPoints > 0 && `+${formatPoints(bonusPoints)} bonus`]
    .filter(Boolean)
    .join(' · ');

/** "€12.50" for 1250 cents in EUR. */
export const formatMoney = (cents: number, currency: string) =>
  (cents / 100).toLocaleString(undefined, { style: 'currency', currency });
