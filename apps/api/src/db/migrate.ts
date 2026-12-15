import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { fileURLToPath } from 'node:url';
import { createNodeDb } from './node';

const migrationsFolder = fileURLToPath(new URL('../../drizzle', import.meta.url));
migrate(createNodeDb(), { migrationsFolder });
console.log('Migrations applied');
