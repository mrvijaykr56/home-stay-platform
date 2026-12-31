---
description: Autonomous iterative workflow to build, test, find issues, fix root causes, and re-test until the entire application is 100% complete
---

# Autonomous Build → Test → Find Issue → Fix → Re-Test Loop

Execute this workflow continuously, work item by work item, until every checkbox in `docs/APP_COMPLETION_TRACKER.md` is `[x]` and `docs/ISSUE_LOG.md` has zero open P0/P1 issues.

## Step 1: Select Next Work Item
1. Read `docs/APP_COMPLETION_TRACKER.md` and `docs/ISSUE_LOG.md`.
2. **Priority Rule:** If any `OPEN` P0 or P1 bug exists in `docs/ISSUE_LOG.md`, fix it BEFORE starting any new feature.
3. Otherwise, select the next unchecked (`[ ]`) item in sprint order.

## Step 2: Plan (Planning Mode)
1. Read the relevant sections of `docs/01_BRD.md` through `docs/08_BACKLOG_QA_RUNBOOK.md`.
2. Produce a concise Implementation Plan listing exact files to create/modify, DB migrations (if any), and exact tests to write.
3. Confirm the plan violates zero invariants in `AGENTS.md`. Wait for user approval when running in review-driven mode.

## Step 3: Build + Write Automated Tests Together
1. Implement backend code/migrations and/or frontend components cleanly within module boundaries.
2. Write automated tests in the same pass:
   - **Backend:** JUnit 5 unit tests + `@SpringBootTest` Testcontainers (PostgreSQL 16 + Redis 7) integration tests.
   - **Frontend:** Angular component/service unit tests + Playwright E2E specs using `data-testid` selectors.

## Step 4: Run Full Verification Gate
Run all applicable commands and inspect the full output:
- Backend: `cd backend && mvn clean verify`
- Frontend: `cd frontend && npm run lint && npm run build && npm run test -- --watch=false`
- E2E (when stack is up): `cd frontend && npx playwright test`

## Step 5: Adversarial Issue Hunt (Mandatory)
Even when all tests pass green, invoke `.agents/skills/qa-audit-and-fix/SKILL.md` to actively probe for:
- Concurrency/deadlock bugs (simultaneous holds, entire-villa vs room race conditions, webhook replays).
- RBAC/IDOR leaks (Owner A targeting Owner B's property/payouts, Guest accessing Caretaker/Admin routes).
- Boundary math defects (same-day turnover `[Oct 10, Oct 12)` + `[Oct 12, Oct 14)`, BigDecimal rounding, 0-night or negative guest counts, coupon floor checks).
- Outbox failure recovery (ensuring no dual-write to RabbitMQ).
- SSR hydration mismatches, mobile viewport overflow (390x844), and missing loading/empty/double-click states.

## Step 6: Log → Failing Test → Fix → Re-Test Loop
For every test failure or newly discovered defect:
1. Log it in `docs/ISSUE_LOG.md` with Severity (`P0`/`P1`/`P2`), repro command, and root cause.
2. Write an automated **failing regression test** reproducing the exact defect.
3. Apply the minimal, clean root-cause fix (never disable assertions, weaken DB constraints, or skip tests).
4. Re-run Step 4 (full verification gate).
5. Mark the entry `VERIFIED_FIXED` in `docs/ISSUE_LOG.md` only after the regression test AND full suite pass green.

## Anti-Spin Safety Guardrail
- If the **same single issue** fails 3 consecutive fix attempts, **STOP**, document all 3 hypotheses and full stack traces in `docs/ISSUE_LOG.md`, mark status `ESCALATED`, and ask the user for guidance.

## Step 7: Commit & Loop
1. Update `docs/APP_COMPLETION_TRACKER.md` with `[x]` and verification summary.
2. Create an atomic Git commit (`feat(module): ...` or `fix(module): ...`).
3. Immediately return to **Step 1** until all 4 Sprints and the Final Release Gate are 100% checked off.
