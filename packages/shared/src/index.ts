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
  /** Points credited for each approved completion. */
  points: number;
  /** Extra points credited once per period when the target is reached. */
  bonusPoints: number;
  /** Badge earned once per period when the target is reached; null means none. */
  badgeId: number | null;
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
  points: number;
  bonusPoints: number;
  /** Badge earned by reaching the target, with how many of it the user holds now. */
  badge: HeldBadge | null;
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

// ---- Points ----

export const POINT_ENTRY_KINDS = ['completion', 'bonus', 'cashout', 'badge'] as const;
export type PointEntryKind = (typeof POINT_ENTRY_KINDS)[number];

export const CASHOUT_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type CashoutStatus = (typeof CASHOUT_STATUSES)[number];

/** Global settings for converting points to money, editable by admins. */
export interface PointsSettings {
  /** How many points make one unit of `currency` (e.g. 100 points = 1 EUR). */
  pointsPerUnit: number;
  /** ISO 4217 code, e.g. "EUR". */
  currency: string;
  /** Smallest number of points a user can cash out in one request. */
  minCashoutPoints: number;
}

export const DEFAULT_POINTS_SETTINGS: PointsSettings = { pointsPerUnit: 100, currency: 'EUR', minCashoutPoints: 1000 };

/** Money value of `points` in cents (rounded down). */
export function pointsToCents(points: number, pointsPerUnit: number): number {
  return Math.floor((points * 100) / pointsPerUnit);
}

/** One line of a user's points ledger. `amount` is negative for cash-outs. */
export interface PointEntry {
  id: number;
  kind: PointEntryKind;
  amount: number;
  createdAt: number;
  /** Mission description, for completion, bonus and badge entries. */
  description: string | null;
  /** Badge that was converted to points, for badge entries. */
  badgeName: string | null;
  /** Start of the period a bonus was earned for (0 for `once` missions). */
  periodStart: number | null;
  cashoutId: number | null;
}

export interface PointsBalance {
  /** Sum of the ledger: everything earned minus approved cash-outs. */
  balance: number;
  /** Points held by a pending cash-out request. */
  held: number;
  /** What the user can request now: `balance - held`. */
  available: number;
  settings: PointsSettings;
}

export interface Cashout {
  id: number;
  points: number;
  /** Rate and currency saved when the request was made. */
  pointsPerUnit: number;
  currency: string;
  amountCents: number;
  status: CashoutStatus;
  createdAt: number;
  reviewedAt: number | null;
}

export interface AdminCashout extends Cashout {
  userId: number;
  userName: string;
  userEmail: string;
}

// ---- Badges ----

export const REDEMPTION_STATUSES = ['pending', 'delivered', 'rejected'] as const;
export type RedemptionStatus = (typeof REDEMPTION_STATUSES)[number];

/** True for exactly one emoji (including flags and multi-codepoint sequences). */
export function isEmoji(value: string): boolean {
  return (
    /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(value) && [...new Intl.Segmenter().segment(value)].length === 1
  );
}

/** A badge definition, created by admins and attached to mission templates. */
export interface Badge {
  id: number;
  name: string;
  emoji: string;
  /** Background color, as `#rrggbb`. */
  color: string;
  /** Real-world prize a user gets for redeeming one. */
  prize: string;
  /** How many unredeemed copies each user can hold. */
  maxHeld: number;
  /** Points credited instead of the badge when the user already holds `maxHeld`. */
  points: number;
  createdAt: number;
  archivedAt: number | null;
}

export interface HeldBadge extends Omit<Badge, 'createdAt' | 'archivedAt'> {
  /** Unredeemed copies the user holds, including those with a pending redemption. */
  held: number;
}

/** One unredeemed copy of a badge. */
export interface BadgeAward {
  id: number;
  /** Prize saved when the badge was earned, so later edits don't change it. */
  prize: string;
  createdAt: number;
  /** True while a redemption request waits for an admin. */
  requested: boolean;
}

/** A badge the user holds or can earn from an active mission. */
export interface MyBadge extends HeldBadge {
  awards: BadgeAward[];
}

/** A request to swap one earned badge for its prize. */
export interface Redemption {
  id: number;
  badgeName: string;
  emoji: string;
  color: string;
  prize: string;
  status: RedemptionStatus;
  createdAt: number;
  reviewedAt: number | null;
}

export interface AdminRedemption extends Redemption {
  userId: number;
  userName: string;
  userEmail: string;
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
