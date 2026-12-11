# Changelog

## 1.0.0 — Full-Stack Editorial Storefront & Engineering Showcase
- Added Express + SQLite (`node:sqlite`) backend with Prisma PostgreSQL schema parity (`prisma/schema.prisma`, `prisma/seed.ts`).
- Implemented salted `scrypt` authentication, HMAC-signed `HttpOnly` cookie sessions, CSRF protection, security headers, and route rate limiting.
- Built atomic `BEGIN IMMEDIATE` checkout inventory locking (`src/server/inventoryService.ts`), Stripe Test Mode session generation, and webhook confirmation (`POST /api/webhooks/stripe`).
- Added protected Customer Account order history, Admin console with first-run secure bootstrap, and guest-to-server cart merging.
- Built the **Under the hood** view, floating *"How it’s built"* contextual panel, interactive SVG architecture diagram, ADR cards, Live API explorer, and allowlisted *"View source"* overlays.
- Added Vitest unit/concurrency tests, Playwright E2E checkout spec, GitHub Actions CI, Dockerfile, and Docker Compose setup.
