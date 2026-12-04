# Nwoke — Missing Features Implementation Package

**Target repository:** `nwokepraisegod2013-ai/Nwoke`
**Target branch:** `feature/product-ready-upgrade`
**Audited commit:** `852491c557a371c2f41e386f1aaefd5b37862dfd`
**Stack observed:** Next.js 15.5.29, React 19, TypeScript, Prisma 6.19.3, PostgreSQL/Neon, Clerk, Gemini.

This archive contains source code, Prisma additions, a PostgreSQL migration, tests, and an integration checklist. It is not a documentation-only ZIP.

## What the repository audit confirmed

- Notes already have CRUD, folders, favorites, archive/trash flags, version history, share links, comments, and Gemini actions.
- Business Hub already has workspaces, members/invitations, projects, tasks, milestones, and basic role checks.
- Finance already has accounts, categories, budgets, transactions, cash-flow reporting, CSV export, workspace scoping, and Decimal(18,2) monetary amounts.
- The current `BusinessProject` model is very small (name/status/workspace); `BusinessTask` is small (title/status/dueDate/project).
- The current automated suite contains 20 tests, all for note comments. The user's local baseline run passed Prisma validation, TypeScript, tests, lint, and production build.
- The audit identified a time-of-check/time-of-use concern: business membership is checked separately from some project/task mutations. Consistent workspace-row locking across *all* membership and business mutations is required to close it.

## Included code

- `prisma/schema.additions.prisma`: additive Prisma model/field fragment for tags, note attachments, richer project/task metadata, recurring finance rules, and finance audit records.
- `prisma/migrations/20261205090000_nwoke_missing_features/migration.sql`: additive PostgreSQL migration. It does not drop or rewrite existing tables.
- `src/lib/product-upgrade/business-validation.ts`: Zod schemas for richer project/task input.
- `src/lib/product-upgrade/business-write.ts`: transaction-scoped workspace lock + authorization + project/task mutation primitives.
- `src/lib/product-upgrade/note-tags.ts`: normalization and safe tag operations.
- `src/lib/product-upgrade/recurrence.ts`: deterministic recurring-date calculation; does not execute payments or create transactions automatically.
- `src/lib/product-upgrade/finance-audit.ts`: helper for writing audit events inside an existing Prisma transaction.
- `src/lib/product-upgrade/__tests__/recurrence.test.ts`: Vitest coverage for recurrence calculations.
- `integration/INTEGRATION_CHECKLIST.md`: exact manual integration tasks and safeguards.
- `scripts/Apply-NwokeUpgrade.ps1`: guarded copy-only installer. It backs up files it would overwrite, refuses to run if the expected repository root/branch/commit does not match, and does not run migrations.

## Important integration boundary

This is a **code package for the audited gaps**, not a claim that every large product capability (offline sync, file storage provider, invoices/payments, full double-entry accounting, live collaboration, PDF rendering, forecasting UI, etc.) has been fully implemented and tested. Those require provider decisions and broader integration with existing components. They are explicitly listed in the checklist.

Do not apply the SQL migration until you have reviewed the SQL, confirmed the database backup/restore path, and verified that the migration's expected baseline matches your current Neon schema. The PowerShell installer never connects to Neon and never runs Prisma migrations.

## Baseline after integration

Run:

```powershell
npx prisma validate
npx prisma generate
npx tsc --noEmit
npm test
npm run lint
npm run build
```

The package's SQL migration is not automatically deployed. Do not run `prisma migrate deploy` until the schema fragment, migration, and integration changes have been reviewed together.
