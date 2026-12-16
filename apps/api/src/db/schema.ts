import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { COMPLETION_STATUSES, PERIODS, PROOF_TYPES, ROLES } from '@leap/shared';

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

/** A reusable mission definition. New mission properties belong here. */
export const missionTemplates = sqliteTable('mission_templates', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  description: text('description').notNull(),
  targetCount: integer('target_count').notNull().default(1),
  period: text('period', { enum: PERIODS }).notNull().default('once'),
  /** Proof required to log a completion; null means none. */
  proofType: text('proof_type', { enum: PROOF_TYPES }),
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
