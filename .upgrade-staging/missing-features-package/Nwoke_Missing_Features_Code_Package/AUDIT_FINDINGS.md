# Audited missing / partial functionality

Audit source: GitHub branch `feature/product-ready-upgrade`, commit `852491c557a371c2f41e386f1aaefd5b37862dfd`. This is a source-level audit, not a live production penetration test.

## Confirmed existing functionality to preserve

### Notes
- Notes CRUD, favorites, folders, search, rich text editor, autosave/manual save, versions/restore, trash, share links, VIEW/EDIT sharing, expiry/revocation, note comments, Gemini actions.
- Archive flag exists; a complete archive browsing/recovery workflow still needs verification.

### Business Hub
- Workspaces, descriptions, role-based membership, invitations, projects, tasks, milestones, basic team UI and workspace finance entry point.
- Invitation acceptance has hashed tokens, expiry and verified-email checks.
- Current project/task schema is too thin for full project management.
- Project deletion cascades to tasks and milestones; archive/recovery is preferable as the domain grows.
- Membership authorization and mutations need a consistent lock protocol across all relevant routes.

### Finance
- Accounts, categories, budgets, income/expense transactions, workspace scoping, Decimal(18,2) amounts, cash-flow and cash-basis P&L reports, CSV export.
- PDF output is browser print, not a controlled PDF generation pipeline.
- Receipt field exists but a complete private upload/storage pipeline is not confirmed.
- Reconciliation is partial/unavailable.
- Current reports are cash-basis; no claim of accrual/double-entry support.

## Missing or partial features requiring implementation

### Notes
- Tag/label management and tag filters.
- Reusable note templates.
- Private file attachments with signed access.
- Offline editing and conflict-safe synchronization.
- Autosave failure recovery/retry UX.
- Complete activity timeline.
- Advanced filters/sorting/pagination beyond the current bounded list.
- Project-linked notes/documents.

### Business Hub
- Project objectives, descriptions, start/end dates, owners, budgets and archive/restore.
- Task priority, assignees, labels, subtasks, dependency graph/cycle checks, comments and attachments.
- Project documents/notes and activity timeline.
- Project expense association and project financial reports.
- Business analytics and richer milestone progress.
- Consistent workspace locking for membership and all business mutations.

### Finance
- Recurring transaction rules and idempotent scheduler.
- Transfers with atomic dual-account balance effects.
- Invoices, AR/AP and payment tracking.
- Reconciliation workflow.
- Immutable audit trail.
- Project budgets/expenses and project financial reporting.
- Forecasting and threshold alerts.
- Controlled PDF/receipt pipeline.
- Full double-entry accounting only if designed as a separate ledger with balancing constraints.

### Production quality
- Expand automated tests beyond the existing note-comment suite.
- Add API authorization and race-condition tests.
- Add end-to-end flows for notes, invitations, projects, tasks and finance.
- Add observability, alerting, backup/restore drills and documented retention policies.
- Plan Prisma 7 upgrade separately; do not mix major ORM upgrade with domain migrations.
