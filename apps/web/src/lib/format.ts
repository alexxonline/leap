import { PERIOD_LABELS, type Period } from '@leap/shared';

export const formatGoal = (target: number, period: Period) =>
  `${target} time${target === 1 ? '' : 's'} ${PERIOD_LABELS[period]}`;

export const formatDate = (ms: number) =>
  new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
