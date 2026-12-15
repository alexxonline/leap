import { defineConfig } from 'drizzle-kit';

// Migrations generated here are plain SQL, so they can be applied to
// Cloudflare D1 later with `wrangler d1 migrations apply` (migrations_dir = "drizzle").
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: { url: process.env.DATABASE_PATH ?? './leap.db' },
});
