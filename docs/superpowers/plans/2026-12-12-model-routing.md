# Model routing implementation plan

> **For agentic workers:** Use superpowers:subagent-driven-development or superpowers:executing-plans. Steps use checkbox syntax for tracking.

**Goal:** Let stewards order up to four available chat models across Codex accounts, xKiro and approved OpenAI-compatible groups. Keep credentials in the private gateway. No change to public access or other AI tasks.

**Architecture:** Keep `save.models` and legacy `chat.json` ordered. For custom routes persist `{models,endpoints}` and filter revoked approvals at read time. Empty means rules only. Preserve the 44 s deadline and 22 s attempt cap. Share the remaining time among remaining models so a slow primary cannot starve later fallbacks.

**Tech stack:** Next.js, Zod, Bun, Playwright.

- [x] Test account-specific OAuth prefixes, key additions and approved endpoints in `tests/api/codex-accounts.test.ts` and `tests/api/ai-providers.test.ts`.
- [x] In `tests/api/ai-admin.test.ts` and `tests/db/ai-chat.integration.test.ts`, prove persistence, duplicate and limit checks, and anonymous filtering. Raise the limit in `src/features/ai/admin-settings.ts` only after seeing the new tests fail.
- [x] In `tests/features/cliproxy-chat.test.ts`, exercise timeout, HTTP and invalid payload fallback to a successful fourth model. Adjust `src/features/ai/openai-compatible-chat.ts` and re-run tests. Document the order, limits and rollback.
- [x] In `tests/e2e/ai-admin.spec.ts`, cover keyboard reordering, adding, removing, reload and stale models. Extend `src/app/admin/ai/AdminAi.tsx` with named Codex login and API provider setup. Verify on narrow screens.
- [ ] Run typecheck, lint, format, schema, PostGIS, build, pilot, Chromium and review. Merge after CI and verify the production revision and disabled public chat.
