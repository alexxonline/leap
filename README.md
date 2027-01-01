# 🐸 Leap

Gamified improvement missions. Admins create **mission templates**, assign them to **users**, users log completions, and admins approve or reject each one.

## Stack

| Part | Tech |
| --- | --- |
| `apps/api` | Node + [Hono](https://hono.dev), Drizzle ORM, SQLite (better-sqlite3) |
| `apps/web` | Vite + Preact + preact-iso |
| `packages/shared` | Types and period logic shared by both |

## Getting started

```bash
npm install
npm run db:reset      # create leap.db, run migrations, seed demo data
npm run dev           # API on :8787, web on http://localhost:5173
```

Open http://localhost:5173 and pick a user in the **login simulator**. The seed data has:
- `Admin` (admin)
- `Ana` with "Read for 30 minutes, 17×/month" and "Gym, 3×/week" (image proof)
- `Bruno` with "Finish the onboarding course, 1× in total" (link proof)

## Domain model

- **users**: `role` is `admin` or `user`.
- **mission_templates**: `description`, `targetCount`, `period` (`once | daily | weekly | monthly`), `proofType` (`text | link | image`, or null for no proof). Add new mission properties here.
- **missions**: a template assigned to a user. Removing a mission archives it (soft delete).
- **completions**: logged by the user, starting as `pending`. An admin sets them to `approved` or `rejected`. If the template requires proof, the completion must carry it; `proofType` is snapshotted on the completion. Image proofs are resized in the browser and stored as data URLs (≤1.5 MB; the server checks the file signature and caps the request body), served by `GET /api/{me,admin}/completions/:id/proof`. After an admin reviews the completion, the web app calls `POST /api/admin/completions/:id/proof/shrink`, which shrinks the image to a 100px-wide JPEG thumbnail ([`@cf-wasm/photon`](https://www.npmjs.com/package/@cf-wasm/photon), WASM, runs on Node and Workers). It's a separate request so that if it fails (e.g. the CPU limit on the Workers free plan), the review is already saved and the original image is kept; the admin gets a toast. The admin **Storage** page shows how much space proofs use, and lets you shrink or delete single images, or bulk-delete images of completions reviewed more than N days ago.
- **sessions**: cookie sessions, shared by every login provider.
- **point_entries**: the points ledger; a user's balance is the sum of `amount`.
- **cashouts**: requests to turn points into money, reviewed by an admin.
- **badges**: a name, emoji and color, a prize, `maxHeld` (how many unredeemed copies each user can hold) and `points` (given instead when a user is at that limit). A template can award one badge.
- **badge_awards**: one row each time a user earns a badge, or gets points instead (`convertedPoints`).
- **redemptions**: requests to swap an earned badge for its prize, reviewed by an admin.
- **settings**: one row (id 1) with the conversion rate (`pointsPerUnit`), `currency` and `minCashoutPoints`. Defaults apply until an admin saves the **Settings** page.

**Points:** templates have `points` (per approved completion) and `bonusPoints` (once per mission per period, when an approval brings the period to its target, even if that approval comes after the period ended; once in total for `once` missions). Points are written to the ledger at approval time, so editing a template doesn't change past earnings. Reviews are final: only pending completions can be reviewed. Unique indexes on `point_entries` make each credit idempotent.

**Cash-outs:** a user requests N points (at least the minimum, at most their available balance), and the current rate and currency are saved on the request. A partial unique index allows one pending request per user. Pending requests hold their points (`available = balance - held`). The admin pays outside the app, then marks the request paid, which writes a negative ledger entry, or rejects it, which releases the points.

**Badges:** a badge is earned under the same rule as bonus points: once per mission per period, when an approval brings the period to its target. Every mission awarding the same badge counts toward its limit. The limit is checked at approval time, inside the insert, so simultaneous approvals can't exceed it. The prize is saved on the award, so editing a badge doesn't change copies already earned, and lowering `maxHeld` never removes any. To redeem, a user requests the prize for one copy. The copy still counts toward the limit until an admin marks the prize delivered; if the request is rejected, the user keeps the badge and can ask again. Archiving a badge removes it from its templates, but earned copies stay redeemable.

**Progress:** a mission is complete for the current period when the number of *approved* completions logged in that period reaches `targetCount`. A completion belongs to the period it was **logged** in, not the period it was approved in. Periods use UTC, and weeks start on Monday (`packages/shared/src/index.ts`). Users can't log more than the target (approved + pending) in a period.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | API + web with hot reload |
| `npm run typecheck` | `tsc` in every workspace |
| `npm run build` | Build the web app |
| `npm test` | API tests, against an in-memory database |
| `npm run test:e2e` | Browser tests, with their own ports and database. Run `npx playwright install chromium` once first |
| `npm run db:generate` | Generate a SQL migration after editing `apps/api/src/db/schema.ts` |
| `npm run db:migrate` / `db:seed` / `db:reset` | Apply migrations, seed demo data, or wipe and recreate |

## Path to production (Cloudflare D1 + Google login)

The code is built so this is mostly additive:

1. **D1.** `createApp()` in `apps/api/src/app.ts` takes a `resolveDeps(env)` function, and app code uses the driver-agnostic `Db` type. Add `src/worker.ts`:
   ```ts
   import { drizzle } from 'drizzle-orm/d1';
   import { createApp } from './app';
   import { schema } from './db';
   export default createApp((env: any) => ({
     db: drizzle(env.DB, { schema }),
     config: { authMode: 'google', secureCookies: true },
   }));
   ```
   Then add a `wrangler.toml` with a D1 binding and `migrations_dir = "drizzle"`. The generated migrations are plain SQL and work with `wrangler d1 migrations apply`.
   Rules for staying D1-compatible: always `await` queries, don't use better-sqlite3 transactions (use `db.batch` on D1 when needed), and keep `IN (...)` lists under about 100 bound parameters.
2. **Google login.** Add `src/auth/google.ts` next to `auth/dev.ts`. Verify the Google ID token, look up the user by email (admins add users from the Users page), then call `startSession(c, user.id)`. Set `AUTH_MODE=google` so the dev simulator routes return 404.
3. **Web.** Serve `apps/web/dist` with Cloudflare Pages or Workers static assets, on the same origin as `/api`.
