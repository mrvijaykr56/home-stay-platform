# Homestay Platform

Full-stack homestay booking, homeowner calendar/payout, caretaker operations PWA, and super-admin platform built with **Spring Boot 4.2 (Java 21)**, **Angular 21 (SSR + SPAs)**, **PostgreSQL 16 (`btree_gist`)**, **Redis 7**, and **RabbitMQ 3**.

## Workspace Structure

```text
homestay-platform/
├── backend/                  # Spring Boot 4.2 modular monolith (catalog, pricing, booking, finance, ops, notification, common)
├── frontend/
│   ├── libs/shared-models/   # Shared DTOs, AuthStateService, INR/IST formatters, ProblemDetail & Toast utilities
│   ├── projects/www/         # Guest Storefront (Angular SSR + SEO JSON-LD)
│   ├── projects/admin/       # Super Admin Console SPA
│   ├── projects/owner/       # Homeowner Portal SPA
│   ├── projects/ops/         # Caretaker PWA
│   ├── e2e/                  # Contract-mocked Playwright E2E specs
│   └── e2e-live/             # Unmocked full-stack Playwright E2E sweep
├── infra/                    # Docker Compose (Postgres 16, Redis 7, RabbitMQ 3)
└── docs/                     # BRD/PRD/Architecture/ERD specs, completion tracker, and audit logs
```

## Quick Start

1. **Configure environment**
   ```powershell
   Copy-Item .env.example .env
   ```
2. **Start databases & broker**
   ```powershell
   docker compose -f infra/docker-compose.yml up -d
   ```
3. **Verify & run backend**
   ```powershell
   cd backend
   .\mvnw.cmd clean verify
   ```
4. **Verify & build frontend**
   ```powershell
   cd frontend
   npm ci
   npm run lint
   npm run build
   npm test
   npx playwright test
   ```
