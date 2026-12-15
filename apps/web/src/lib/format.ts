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
