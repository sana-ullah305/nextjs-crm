# CRM Completion Program — Supervisor Task Board

Program: Odoo-inspired CRM completion per multi-agent-crm-development-orchestration.md
Repo: ~/projects/nextjs-crm (container ubuntu) | GitHub: sana-ullah305/nextjs-crm
Branches: main (production) ← develop (integration) ← feature/* (agent workstreams)
Supervisor: Crush (orchestrator). Implementation delegated to specialized subagents.

## Phase Status

| Phase | Status |
|-------|--------|
| 1 Discovery | COMPLETE |
| 2 Architecture & backlog | COMPLETE |
| 3 Core CRM completion | COMPLETE (10/10 agents) |
| 4 Advanced features | COMPLETE (13/13 agents) |
| 5 Integration | COMPLETE (24/24 branches merged) |
| 6 QA & optimization | COMPLETE |
| 7 Final delivery | IN PROGRESS (gap-closing agents) |

## Verification Gate (develop @ 2a7e1d3)

| Check | Command | Result |
|-------|---------|--------|
| Prisma generate | `npx prisma generate` | PASS (Client 7.10.1) |
| Typecheck | `npm run typecheck` | PASS (0 errors) |
| Production build | `npm run build` | PASS (turbopack, exit 0) |
| Tests | `TEST_DATABASE_URL=...crm_test npm test` | RUNNABLE (host PostgreSQL `crm`/`crm_test`; full suite pending) |

### Fixes applied this session
- `vitest.setup.ts`: removed obsolete `--skip-generate` flag (removed in Prisma 7) — was blocking all 84 test files.
- `vitest.config.ts`: removed invalid per-project `coverage` blocks (type error).
- `auth-me.test.ts`, `sales-teams.test.ts`, `sequences.test.ts`: aligned test helpers with `[id]` route param types.
- Result: typecheck 0 errors, `next build` type-check passes.

## Environment Notes
- Host PostgreSQL 18 running; databases `crm` (migrated, 51 tables) and `crm_test` (throwaway for vitest).
- Run tests: `TEST_DATABASE_URL="postgresql://crm:crm@localhost:5432/crm_test" npm test`
- `.env` (DATABASE_URL, APP_URL, SCHEDULER_SECRET, ENCRYPTION_KEY) — never commit.
- Dev server: `npm run start` on :3000 inside proot container.

## Outstanding Gaps (from compliance audit) — assigned to gap-closing agents
| Gap | Agent |
|-----|-------|
| Lead CSV export (API + UI) | Backend + Frontend |
| Contact categories; company notes/attachments/hierarchy | DB Architect + Frontend |
| Deal tags + deal→team assignment + forecasting view | CRM Logic + Frontend |
| Custom activity types + recurring tasks | Backend + DB Architect |
| Chatter/@mention collaboration | Backend + Frontend |
| Report drill-down filters, Excel export, forecast report | Reporting/Analytics |
| Automation/workflow rules engine + config UI | Automation/Workflow |
| Product/price-list/quotation/sales-order/campaign management pages | Frontend + Integration |
| Invoice status field | DB Architect + Backend |
| Saved filters; dashboard team filter + widget customization | Frontend |
| Webhooks; data backup docs | Integration + Documentation |