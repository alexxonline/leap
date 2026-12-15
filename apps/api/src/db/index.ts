import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';
import * as schema from './schema';

export { schema };

/**
 * Driver-agnostic database type. Both the better-sqlite3 (local) and the
 * Cloudflare D1 drizzle instances satisfy it, so app code never depends on the
 * driver. Always `await` queries and avoid driver-specific APIs (e.g.
 * better-sqlite3's synchronous transactions) to stay D1-compatible.
 */
export type Db = BaseSQLiteDatabase<'sync' | 'async', unknown, typeof schema>;
