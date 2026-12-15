# Leap

npm-workspaces monorepo: `apps/api` (Hono + Drizzle + SQLite), `apps/web` (Vite + Preact), `packages/shared` (shared types). See README.md.

- Run `npm run typecheck` after changes. Run `npm run db:generate` after editing `apps/api/src/db/schema.ts`.
- The API must stay deployable to Cloudflare Workers + D1. Only use the `Db` type from `apps/api/src/db/index.ts`, always `await` queries, and avoid Node-only APIs outside `src/node.ts` and `src/db/node.ts`.
- Login providers create sessions only through `startSession()` in `apps/api/src/auth/session.ts`.
- New mission properties go on `mission_templates`, and also on the shared `MissionTemplate` / `Mission` types.
- Timestamps are integer ms (UTC). Period logic lives in `periodRange()` in `packages/shared`.
