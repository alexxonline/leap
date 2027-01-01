import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { CASHOUT_STATUSES, COMPLETION_STATUSES, PERIODS, POINT_ENTRY_KINDS, PROOF_TYPES, REDEMPTION_STATUSES, ROLES } from '@leap/shared';

// All timestamps are stored as integer milliseconds since epoch (UTC).

export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  role: text('role', { enum: ROLES }).notNull().default('user'),
  createdAt: integer('created_at').notNull(),
});

export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: integer('expires_at').notNull(),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);

/** A badge definition. Each copy a user earns is a row in `badge_awards`. */
export const badges = sqliteTable('badges', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  emoji: text('emoji').notNull(),
  /** Background color, as `#rrggbb`. */
  color: text('color').notNull(),
  prize: text('prize').notNull(),
  /** How many unredeemed copies each user can hold. */
  maxHeld: integer('max_held').notNull(),
  /** Points credited instead of the badge when the user is at the limit. */
  points: integer('points').notNull(),
  createdBy: integer('created_by').references(() => users.id),
  createdAt: integer('created_at').notNull(),
  archivedAt: integer('archived_at'),
});

/** A reusable mission definition. New mission properties belong here. */
export const missionTemplates = sqliteTable('mission_templates', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  description: text('description').notNull(),
  targetCount: integer('target_count').notNull().default(1),
  period: text('period', { enum: PERIODS }).notNull().default('once'),
  /** Proof required to log a completion; null means none. */
  proofType: text('proof_type', { enum: PROOF_TYPES }),
  /** Points credited for each approved completion. */
  points: integer('points').notNull().default(0),
  /** Extra points credited once per period when the target is reached. */
  bonusPoints: integer('bonus_points').notNull().default(0),
  /** Badge earned once per period when the target is reached; null means none. */
  badgeId: integer('badge_id').references(() => badges.id),
  createdBy: integer('created_by').references(() => users.id),
  createdAt: integer('created_at').notNull(),
  archivedAt: integer('archived_at'),
});

/** A template assigned to a user. */
export const missions = sqliteTable(
  'missions',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    templateId: integer('template_id')
      .notNull()
      .references(() => missionTemplates.id),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    assignedBy: integer('assigned_by').references(() => users.id),
    createdAt: integer('created_at').notNull(),
    archivedAt: integer('archived_at'),
  },
  (t) => [index('missions_user_idx').on(t.userId)],
);

/** One logged completion of a mission, reviewed by an admin. */
export const completions = sqliteTable(
  'completions',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    missionId: integer('mission_id')
      .notNull()
      .references(() => missions.id, { onDelete: 'cascade' }),
    note: text('note'),
    /** Snapshot of the template's proof type at logging time. */
    proofType: text('proof_type', { enum: PROOF_TYPES }),
    /** Text, URL, or (for images) a base64 data URL. */
    proof: text('proof'),
    status: text('status', { enum: COMPLETION_STATUSES }).notNull().default('pending'),
    createdAt: integer('created_at').notNull(),
    reviewedAt: integer('reviewed_at'),
    reviewedBy: integer('reviewed_by').references(() => users.id),
  },
  (t) => [index('completions_mission_idx').on(t.missionId, t.createdAt), index('completions_status_idx').on(t.status)],
);

/** A request to turn points into money, reviewed by an admin. */
export const cashouts = sqliteTable(
  'cashouts',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    points: integer('points').notNull(),
    /** Rate and currency saved at request time, so later settings changes don't affect it. */
    pointsPerUnit: integer('points_per_unit').notNull(),
    currency: text('currency').notNull(),
    amountCents: integer('amount_cents').notNull(),
    status: text('status', { enum: CASHOUT_STATUSES }).notNull().default('pending'),
    createdAt: integer('created_at').notNull(),
    reviewedAt: integer('reviewed_at'),
    reviewedBy: integer('reviewed_by').references(() => users.id),
  },
  (t) => [
    index('cashouts_status_idx').on(t.status, t.createdAt),
    // At most one pending request per user, enforced by the database.
    uniqueIndex('cashouts_one_pending_idx').on(t.userId).where(sql`status = 'pending'`),
  ],
);

/**
 * One row each time a user earns a badge, including when they were at the limit
 * and got points instead. A copy is held while `convertedPoints` is null and it
 * has no delivered redemption (see `heldCount()` in `lib/badges.ts`).
 */
export const badgeAwards = sqliteTable(
  'badge_awards',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    badgeId: integer('badge_id')
      .notNull()
      .references(() => badges.id),
    missionId: integer('mission_id').references(() => missions.id, { onDelete: 'set null' }),
    /** Start of the period the badge was earned for (0 for `once`). */
    periodStart: integer('period_start').notNull(),
    /** Snapshot of the badge's prize when it was earned. */
    prize: text('prize').notNull(),
    /** Points given instead of the badge because the user was at the limit; null if they got the badge. */
    convertedPoints: integer('converted_points'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [
    index('badge_awards_user_idx').on(t.userId, t.badgeId),
    // At most one award per mission and period, which makes awarding idempotent.
    uniqueIndex('badge_awards_period_idx').on(t.missionId, t.periodStart),
  ],
);

/** A request to swap an earned badge for its prize, reviewed by an admin. */
export const redemptions = sqliteTable(
  'redemptions',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    awardId: integer('award_id')
      .notNull()
      .references(() => badgeAwards.id, { onDelete: 'cascade' }),
    status: text('status', { enum: REDEMPTION_STATUSES }).notNull().default('pending'),
    createdAt: integer('created_at').notNull(),
    reviewedAt: integer('reviewed_at'),
    reviewedBy: integer('reviewed_by').references(() => users.id),
  },
  (t) => [
    index('redemptions_status_idx').on(t.status, t.createdAt),
    // A copy can be requested again only after a rejection, enforced by the database.
    uniqueIndex('redemptions_one_open_idx').on(t.awardId).where(sql`status <> 'rejected'`),
  ],
);

/**
 * Points ledger: a user's balance is the sum of `amount`. Entries are written
 * when points are earned or cashed out, so later template changes don't alter them.
 * The unique indexes make crediting idempotent (NULLs never collide in SQLite).
 */
export const pointEntries = sqliteTable(
  'point_entries',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: POINT_ENTRY_KINDS }).notNull(),
    /** Positive when earned, negative for cash-outs. */
    amount: integer('amount').notNull(),
    /** Set on `completion` entries. */
    completionId: integer('completion_id').references(() => completions.id, { onDelete: 'set null' }),
    /** Set on `completion`, `bonus` and `badge` entries. */
    missionId: integer('mission_id').references(() => missions.id, { onDelete: 'set null' }),
    /** Set on `bonus` entries only: start of the period the bonus was earned for (0 for `once`). */
    periodStart: integer('period_start'),
    /** Set on `cashout` entries. */
    cashoutId: integer('cashout_id').references(() => cashouts.id, { onDelete: 'set null' }),
    /** Set on `badge` entries: the award that was converted to points. */
    badgeAwardId: integer('badge_award_id').references(() => badgeAwards.id, { onDelete: 'set null' }),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [
    index('point_entries_user_idx').on(t.userId, t.createdAt),
    uniqueIndex('point_entries_completion_idx').on(t.completionId),
    uniqueIndex('point_entries_bonus_idx').on(t.missionId, t.periodStart),
    uniqueIndex('point_entries_cashout_idx').on(t.cashoutId),
    uniqueIndex('point_entries_badge_award_idx').on(t.badgeAwardId),
  ],
);

/** Global settings: a single row with id 1. */
export const settings = sqliteTable('settings', {
  id: integer('id').primaryKey(),
  pointsPerUnit: integer('points_per_unit').notNull(),
  currency: text('currency').notNull(),
  minCashoutPoints: integer('min_cashout_points').notNull(),
  updatedAt: integer('updated_at').notNull(),
});
