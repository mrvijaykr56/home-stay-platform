# Homestay Platform

Full-stack homestay booking, homeowner calendar/payout, caretaker operations PWA, and super-admin platform built with **Spring Boot 4.2 (Java 21)**, **Angular 21 (SSR + SPAs)**, **PostgreSQL 16 (`btree_gist`)**, **Redis 7**, and **RabbitMQ 3**.

## Workspace Structure

```text
homestay-platform/
├── backend/                  # Spring Boot 4.2 modular monolith (catalog, pricing, booking, finance, ops, notification, common)
├── frontend/
│   ├── libs/shared-models/   # Shared DTOs, AuthStateService, guards, INR/IST formatters, ProblemDetail & Toast utilities
│   ├── src/app/
│   │   ├── auth/             # Unified /login (OTP + Password) & /unauthorized (403)
│   │   └── features/         # guest (SSR storefront), owner (/owner/*), ops (/ops/* PWA), admin (/admin/*)
│   ├── proxy.conf.json       # Same-origin dev proxy (/api/** & /media/** -> http://localhost:8080)
│   ├── ngsw-config.json      # Caretaker /api/v1/ops/today offline PWA cache config
│   ├── e2e/                  # Contract-mocked Playwright E2E specs (port 4200)
│   └── e2e-live/             # Unmocked multi-context Playwright E2E sweep (port 4200)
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
   docker compose --env-file .env -f infra/docker-compose.yml up -d
   ```
3. **Verify & run backend (`:8080`)**
   ```powershell
   cd backend
   .\mvnw.cmd clean verify
   ```
4. **Verify, build & run unified frontend (`http://localhost:4200`)**
   ```powershell
   cd frontend
   npm ci
   npm start
   ```
   Full frontend validation suite:
   ```powershell
   npm run lint
   npm run build
   npm test
   npx playwright test
   ```
