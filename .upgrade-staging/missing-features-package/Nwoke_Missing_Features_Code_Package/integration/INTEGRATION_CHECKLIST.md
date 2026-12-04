# Integration checklist — read before merging

## 1. Schema relation fields

Merge `schema.additions.prisma` into the existing `prisma/schema.prisma`. Add these relation fields to existing models:

- `User`: `noteTags NoteTag[]`, `noteAttachments NoteAttachment[]`, `financeAuditLogs FinanceAuditLog[]`, `recurringFinanceRules FinanceRecurringRule[]`.
- `Note`: `tags NoteTagLink[]`, `attachments NoteAttachment[]`.
- `BusinessProject`: scalar fields `description`, `objective`, `startDate`, `endDate`, `budget`, `ownerUserId`, `archivedAt` as shown in the fragment.
- `BusinessTask`: scalar fields `description`, `priority`, `assigneeId`, `completedAt`, `archivedAt` as shown in the fragment.
- `NoteTagLink.note` must point to the existing `Note` model.
- Add a `workspace BusinessWorkspace?` relation to `FinanceRecurringRule` only if you also add `recurringFinanceRules FinanceRecurringRule[]` to `BusinessWorkspace`.

The `BusinessTaskDependency` model in the fragment is intentionally not activated: a correct dependency graph requires named self-relations and cycle detection in the write service. Do not merge that model until the dependency API/tests are implemented.

## 2. Authorization and concurrency

`business-write.ts` locks the `BusinessWorkspace` row before checking membership and writing project/task records. For this to close the membership-revocation race, every operation that changes `BusinessWorkspaceMember`, invitation acceptance, workspace ownership, or any project/task/milestone data must acquire the same workspace row lock first. Update the existing routes as a coordinated change. Do not use this helper as a partial fix while leaving other mutation routes unlocked.

Serializable transactions may need bounded retry handling for PostgreSQL serialization failures (`P2034`). Add retry logic at the request/service boundary before production use.

## 3. Project and task UI/API integration

- Extend `BusinessManager.tsx` forms and types for project description/objective/date/budget/owner.
- Add task priority and assignee controls; derive assignee choices only from workspace members and workspace owner.
- Add archive/restore actions instead of hard-delete for project/task records.
- Update GET routes to select the new fields and return only authorized data.
- Update PATCH routes with `projectCreateSchema`/`taskUpdateSchema`; do not blindly spread request JSON into Prisma `data`.
- Add project/task detail pages, task comments, file upload provider, and activity timeline.

## 4. Notes

- Add tag CRUD endpoints and owner-scoped tag assignment. Verify both the note and every tag belong to the current user in one transaction.
- Add attachment storage using a real private object-storage provider. `storageKey` is an internal key, never a public URL. Enforce MIME allow-list, byte-size limit, signed download URLs, malware scanning policy, and owner/note authorization. Do not store arbitrary client-supplied URLs.
- Add templates with explicit create-from-template behavior. Keep the current note JSON/Tiptap format compatible.
- Archive recovery should be distinct from trash/permanent deletion. Preserve existing note version and share behavior.

## 5. Finance

- Recurring rules are scheduling definitions only. A worker/cron endpoint must claim due rules atomically, use idempotency keys, create transactions and audit rows in the same transaction, and advance `nextRunAt`. Never execute transfers or external payments from recurrence without a separate approved payment integration.
- Add `projectId` to `FinanceTransaction` only after deciding whether the relation is nullable and whether project/workspace ownership must be enforced with a composite constraint or service-level checks.
- Audit every create/update/delete/transfer action in the same database transaction. Audit logs should be append-only in application code.
- Current reports are cash-basis. Do not describe them as accrual accounting or double-entry accounting.
- Invoices, AR/AP, payment tracking, reconciliation, and full double-entry ledger require separate domain models and balancing invariants; do not bolt them onto `FinanceTransaction` as simple status fields.

## 6. Verification and release

1. Create a timestamped backup and inspect `git status`.
2. Merge schema fragment and relation fields.
3. Generate Prisma client; validate schema.
4. Write/verify migration against a Neon branch or restored staging database.
5. Add API routes and UI with tests.
6. Run Prisma validate, TypeScript, tests, lint, production build.
7. Review migration SQL and confirm a recoverable backup before production migration.
8. Deploy only after approval.

No migration is run by the included installer.
