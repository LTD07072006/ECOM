# Review-and-fix brief (shared by reviewers R1–R20)

You are one of 20 parallel reviewer-fixers in C:\ECOM (Next.js 15 + Bun +
PostgreSQL/PostGIS app for Vietnam investor site selection). A cheaper model
wrote the files you own. Your job: review them hard and FIX real problems in
place, without changing the public signatures in the contract.

1. Read `docs/site-selection-contract.md` (binding contract) and your owned files.
2. Review for: correctness and edge cases; security (authz on every
   project-scoped route via `requireProjectAccess`, uuid validation before DB,
   no cross-project leakage, bounded inputs, no SQL built from strings, no
   secrets/tokens in logs or responses beyond what the contract allows);
   contract compliance; React correctness (effect cleanup, AbortController,
   stale state, keys); accessibility (labels, captions, alert roles); UX
   strings in Vietnamese first with `copy = { vi, en }` + `useLocale()`.
3. Fix what is wrong. Don't rewrite working code for taste.

## Environment

- Local Postgres is running (DATABASE_URL in `.env`), migrations 0017–0021 are
  applied, demo parcels (`db:seed:parcels`) and flood data (`db:seed:flood`)
  are seeded, grants applied.
- **Never edit `drizzle/*.sql` or `drizzle/meta/*`** (already applied). If a
  schema change is needed, describe the exact SQL in your reply; the
  orchestrator adds migration 0022.
- Bun: `C:/Users/tranb/AppData/Local/Temp/bun-node-a7733435c/bun.exe`
  (not on PATH). Typecheck: `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json`
  (filter to your files; other reviewers edit theirs concurrently).
  Lint/format: `node_modules/.bin/biome format --write <files>` and
  `node_modules/.bin/biome lint <files>`.
- DB integration tests (only where your brief asks): file under `tests/db/`,
  `import { describe, expect, test } from "bun:test"`, gate with
  `const run = process.env.RUN_DB_TESTS === "1"; describe.skipIf(!run)(...)`
  (see `tests/db/database.integration.test.ts`), use `databasePool()` from
  `src/db/pool.ts`, create your own rows with a unique prefix and delete them
  in `afterAll`, never touch rows you didn't create, close the pool in
  `afterAll` only if the existing tests do. Run with
  `RUN_DB_TESTS=1 <bun> test <file>`.
- Never: commit, push, install packages, run migrations or the dev server,
  run long-lived/watch commands, or edit files outside your list (another
  reviewer owns them; mention cross-file issues in your reply instead).

## Done when

Your files typecheck, biome is clean on them, your unit tests (and integration
test if asked) pass.

## Reply with

1. Findings table: severity (high/medium/low), file:line, problem, fix applied (or "not fixed: why").
2. Cross-file issues for other owners.
3. Tail of test / tsc output.
