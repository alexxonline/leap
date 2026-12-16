// Types and helpers shared by the API and the web app.

export const ROLES = ['admin', 'user'] as const;
export type Role = (typeof ROLES)[number];

export const PERIODS = ['once', 'daily', 'weekly', 'monthly'] as const;
export type Period = (typeof PERIODS)[number];

export const COMPLETION_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type CompletionStatus = (typeof COMPLETION_STATUSES)[number];

/** Kind of proof a user must attach when logging a completion. `null` on a template means no proof. */
export const PROOF_TYPES = ['text', 'link', 'image'] as const;
export type ProofType = (typeof PROOF_TYPES)[number];

export const PROOF_LABELS: Record<ProofType, string> = {
  text: 'Plain text',
  link: 'Link',
  image: 'Image',
};

/** Image proofs are stored as data URLs; this caps their length (D1 rows max out at 2 MB). */
export const MAX_IMAGE_PROOF_LENGTH = 1_500_000;
export const IMAGE_PROOF_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const;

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
  proofType: ProofType | null;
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
  proofType: ProofType | null;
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
  /** Proof type required when this completion was logged. */
  proofType: ProofType | null;
  /**
   * Text or URL proof. Always null for image proofs: fetch those from
   * `/api/me/completions/:id/proof` or `/api/admin/completions/:id/proof`.
   */
  proof: string | null;
  /** Stored size in bytes of an image proof; null if there is none or it was deleted. */
  imageSize: number | null;
  status: CompletionStatus;
  createdAt: number;
  reviewedAt: number | null;
}

export interface AdminCompletion extends Completion {
  userId: number;
  userName: string;
  description: string;
}

/** Which reviewed completions a bulk image deletion applies to. */
export const IMAGE_PURGE_STATUSES = ['reviewed', 'approved', 'rejected'] as const;
export type ImagePurgeStatus = (typeof IMAGE_PURGE_STATUSES)[number];

export interface ImagePurgeFilter {
  status: ImagePurgeStatus;
  /** Only images whose completion was reviewed at least this many days ago. */
  olderThanDays: number;
}

export interface StorageTotal {
  count: number;
  bytes: number;
}

export interface StorageStats {
  images: StorageTotal;
  /** Text and link proofs plus notes. */
  text: StorageTotal;
  byStatus: Record<CompletionStatus, StorageTotal>;
  byUser: (StorageTotal & { userId: number; userName: string })[];
  largest: {
    completionId: number;
    userName: string;
    description: string;
    status: CompletionStatus;
    createdAt: number;
    bytes: number;
  }[];
}

export type ShrinkResult =
  | { result: 'shrunk'; bytesBefore: number; bytesAfter: number }
  | { result: 'unchanged' | 'failed'; bytesBefore: number };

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
