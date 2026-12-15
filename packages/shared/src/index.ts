// Types and helpers shared by the API and the web app.

export const ROLES = ['admin', 'user'] as const;
export type Role = (typeof ROLES)[number];

export const PERIODS = ['once', 'daily', 'weekly', 'monthly'] as const;
export type Period = (typeof PERIODS)[number];

export const COMPLETION_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type CompletionStatus = (typeof COMPLETION_STATUSES)[number];

export interface User {
  id: number;
  email: string;
  name: string;
  role: Role;
  createdAt: number;
}

export interface MissionTemplate {
  id: number;
  description: string;
  targetCount: number;
  period: Period;
  createdAt: number;
  archivedAt: number | null;
}

export interface Progress {
  /** Start of the current period (ms epoch), null for `once`. */
  periodStart: number | null;
  /** End (exclusive) of the current period (ms epoch), null for `once`. */
  periodEnd: number | null;
  approved: number;
  pending: number;
  target: number;
  complete: boolean;
}

export interface Mission {
  id: number;
  templateId: number;
  userId: number;
  createdAt: number;
  archivedAt: number | null;
  description: string;
  targetCount: number;
  period: Period;
  progress: Progress;
}

export interface AdminMission extends Mission {
  userName: string;
  userEmail: string;
}

export interface Completion {
  id: number;
  missionId: number;
  note: string | null;
  status: CompletionStatus;
  createdAt: number;
  reviewedAt: number | null;
}

export interface AdminCompletion extends Completion {
  userId: number;
  userName: string;
  description: string;
}

export const PERIOD_LABELS: Record<Period, string> = {
  once: 'in total',
  daily: 'per day',
  weekly: 'per week',
  monthly: 'per month',
};

/**
 * Bounds of the period containing `now`, in UTC. Weeks start on Monday.
 * Returns null for `once` (the mission has a single all-time period).
 */
export function periodRange(period: Period, now: number = Date.now()): { start: number; end: number } | null {
  const d = new Date(now);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  const day = d.getUTCDate();
  switch (period) {
    case 'once':
      return null;
    case 'daily':
      return { start: Date.UTC(y, m, day), end: Date.UTC(y, m, day + 1) };
    case 'weekly': {
      const offset = (d.getUTCDay() + 6) % 7; // Monday = 0
      return { start: Date.UTC(y, m, day - offset), end: Date.UTC(y, m, day - offset + 7) };
    }
    case 'monthly':
      return { start: Date.UTC(y, m, 1), end: Date.UTC(y, m + 1, 1) };
  }
}
