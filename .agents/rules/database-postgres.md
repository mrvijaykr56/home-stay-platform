---
trigger: model_decision
description: Apply when creating or modifying SQL schemas, Flyway migrations, JPA entities, indexes, or availability queries
---

# PostgreSQL & Flyway Migration Rules

## Versioning & Evolution
- All schema changes MUST be versioned Flyway migrations in `backend/src/main/resources/db/migration/V{n}__{snake_case_desc}.sql`.
- Never edit an already-applied migration file; create a new migration using the expand-and-contract pattern so rollbacks stay compatible.
- Always enable `CREATE EXTENSION IF NOT EXISTS btree_gist;` in `V1__init_schema.sql`.

## Core Data Integrity Constraints
- Enforce `CHECK (check_out > check_in)` on `bookings`.
- Enforce `EXCLUDE USING gist (unit_id WITH =, stay_dates WITH &&)` on `availability_blocks` and `EXCLUDE USING gist (unit_id WITH =, override_dates WITH &&)` on `pricing_overrides`.
- Always construct `DATERANGE` values with half-open bounds `'[)'` (`daterange(check_in, check_out, '[)')`) so same-day turnover (`[Oct 10, Oct 12)` + `[Oct 12, Oct 14)`) succeeds cleanly.
- **Leaf-Unit Blocking Invariant:** `availability_blocks.unit_id` MUST reference a physical `ROOM` unit (never an `ENTIRE_VILLA` aggregate row). Booking an `ENTIRE_VILLA` inserts one block per child `ROOM` sorted by `unit_id ASC` inside a single transaction.

## Audited 16-Table Core Schema
Maintain alignment with `docs/06_DATABASE_ERD.sql`:
1. `users`
2. `properties`
3. `property_caretakers`
4. `property_media`
5. `units`
6. `meal_plans`
7. `pricing_overrides`
8. `coupons`
9. `tax_rules`
10. `bookings`
11. `availability_blocks`
12. `guest_kyc`
13. `invoices`
14. `booking_refunds`
15. `payout_ledger`
16. `outbox_events`
