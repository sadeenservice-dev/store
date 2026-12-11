# ORBIA — Acoustic Hardware Storefront & Multi-Tenant Architecture Showcase

**Concept project. Not a real store.**

ORBIA is an editorial flagship headphone e-commerce store and engineering portfolio built with **TypeScript, React 19, Tailwind CSS v4, Express REST routes, Prisma / PostgreSQL migrations (`prisma/schema.prisma`), and Node 22 built-in relational SQLite (`node:sqlite`)** for zero-friction local execution.

Every meaningful UI component and backend boundary carries a live **Explain this site** annotation (`E` key) and a zero-friction **Demo Admin Sandbox** (`/admin`) that provisions an isolated tenant copy of the store in one click (`< 1.5s`).

---

## Local Setup in Under 5 Commands

```bash
git clone <your-repo-url> orbia && cd orbia
cp .env.example .env
npm install
npm run db:seed && npm run dev
```

Open `http://localhost:3000` (or `http://localhost:3000/admin` for the zero-login Demo Admin sandbox).

### Database & Test Scripts

| Script | Purpose |
| :--- | :--- |
| `npm run dev` | Start full-stack server with startup env validation (`src/server/env.ts`) |
| `npm run db:migrate` | Ensure relational multi-tenant tables and indexes exist |
| `npm run db:seed` | Deterministically seed `"seed"` tenant (4 models, 16 variants, 25 customers, 30 orders) |
| `npm run db:reset` | Drop, recreate, and re-seed the database to a clean slate |
| `npm test` | Run Vitest unit & HTTP integration tests (pricing, stock race, cart merge, tenant isolation, webhook idempotency) |
| `npm run test:e2e` | Run Playwright E2E flow (`store -> cart -> test checkout -> admin order verification`) |
| `npm run lint` | Run strict TypeScript type-checking (`tsc --noEmit`) |

---

## Entity-Relationship Diagram (Mermaid)

Every table holding visitor-editable state includes a `tenantId` column (`"seed"` for canonical template rows, `"demo_<id>"` for isolated visitor sandboxes). All monetary values are stored strictly as **integer cents**.

```mermaid
erDiagram
    Tenant ||--o{ User : "scopes (optional)"
    Tenant ||--o{ Product : "owns (CASCADE)"
    Tenant ||--o{ Variant : "owns (CASCADE)"
    Tenant ||--o{ Cart : "owns (CASCADE)"
    Tenant ||--o{ Customer : "owns (CASCADE)"
    Tenant ||--o{ Order : "owns (CASCADE)"
    Tenant ||--o{ ApiLog : "records (CASCADE, cap 200)"

    User ||--o{ Session : "authenticates (CASCADE)"
    User ||--o{ Cart : "owns"
    User ||--o{ Order : "places (SET NULL)"

    Product ||--|{ Variant : "has 4 colorways (CASCADE)"
    Variant ||--o{ CartItem : "referenced by (CASCADE)"
    Variant ||--o{ OrderItem : "purchased in (RESTRICT)"

    Cart ||--o{ CartItem : "contains (CASCADE)"
    Customer ||--o{ Order : "associated with (SET NULL)"
    Order ||--|{ OrderItem : "contains (CASCADE)"
    Order ||--o{ OrderEvent : "logs timeline (CASCADE)"
    Order ||--o{ WebhookEvent : "idempotency key"

    Tenant {
        string id PK "'seed' or 'demo_...'"
        enum kind "seed | demo"
        datetime createdAt
        datetime expiresAt "24h TTL for demo"
        boolean tourCompleted
    }

    User {
        string id PK
        string email UK
        string passwordHash "salted scrypt"
        enum role "customer | demo_admin | admin"
        string tenantId FK
    }

    Product {
        string id PK
        string tenantId FK
        string slug "UNIQUE(tenantId, slug)"
        string name
        string description
        string category
        enum status "active | archived"
        int basePriceCents "integer cents"
        int salePriceCents "nullable integer cents"
    }

    Variant {
        string id PK
        string tenantId FK
        string productId FK
        string colorName
        string colorHex
        string sku "UNIQUE(tenantId, sku)"
        int stock
        int reservedStock
    }

    Cart {
        string id PK
        string tenantId FK
        string userId FK
        string guestToken "signed HttpOnly cookie"
        datetime updatedAt
    }

    CartItem {
        string id PK
        string cartId FK
        string variantId FK
        int quantity
        int unitPriceCents "price snapshot in cents"
    }

    Order {
        string id PK
        string tenantId FK
        string userId FK
        string email
        enum status "pending | paid | packed | shipped | delivered | refunded"
        int subtotalCents
        int shippingCents
        int totalCents
        string stripeSessionId UK
        datetime createdAt
    }

    OrderItem {
        string id PK
        string orderId FK
        string variantId FK
        string name
        string colorName
        int quantity
        int unitPriceCents
    }

    OrderEvent {
        string id PK
        string orderId FK
        string type
        string note
        datetime createdAt
    }

    ApiLog {
        string id PK
        string tenantId FK
        string method
        string path
        int status
        int durationMs
        datetime createdAt
    }
```

---

## API Reference Table

All endpoints return a consistent JSON envelope with an `X-Request-Id` header:
- **Success**: `{ "data": <payload>, "requestId": "<uuid>" }`
- **Error**: `{ "error": { "code": "<CODE>", "message": "<human readable>", "fields"?: { ... } }, "requestId": "<uuid>" }`

| Method & Path | Role / Scope | Description |
| :--- | :--- | :--- |
| `GET /api/health` | Public | Liveness & DB readiness probe (`SELECT 1`), uptime, and rate-limiter backend |
| `GET /api/products` | Public / Tenant | List active products with cursor pagination (`cursor`, `limit`, `category`) and tag cache (`products:${tenantId}`) |
| `GET /api/products/:slug` | Public / Tenant | Fetch single product and its 4 colorway variants by slug |
| `GET /api/cart` | Guest / Customer | Read current cart by authenticated `userId` or signed `orbia_guest_cart` cookie |
| `POST /api/cart` (`/api/cart/items`) | Guest / Customer | Add or increment variant in cart with stock validation |
| `PATCH /api/cart` (`/api/cart/items/:key`) | Guest / Customer | Update cart item quantity (`0` removes item) |
| `DELETE /api/cart` | Guest / Customer | Remove single item or clear entire cart |
| `POST /api/cart/merge` | Customer | Merge guest cart into authenticated user cart on login, summing quantities & capping at stock |
| `POST /api/checkout` | Guest / Customer | Recalculate totals in integer cents, atomically decrement stock (`stock >= n`), create `pending` order & Stripe test session |
| `POST /api/webhooks/stripe` | Stripe Webhook | Verify `Stripe-Signature` HMAC-SHA256 and idempotently transition order `pending -> paid` via `webhook_events` |
| `GET /api/account/orders` | Customer | List authenticated customer's order history and timeline events |
| `POST /api/auth/register` | Public | Register customer account with salted `crypto.scryptSync` password hash |
| `POST /api/auth/login` | Public | Authenticate user and issue signed `HttpOnly` session cookie |
| `POST /api/auth/logout` | Customer / Admin | Revoke server session and clear cookie |
| `POST /api/demo/start` | Public | Create isolated demo tenant, clone seed catalog/customers/30 orders in one transaction, set `demo_admin` cookie (`< 1.5s`) |
| `POST /api/demo/reset` | `demo_admin` | Wipe and re-seed the caller's demo tenant back to the template state |
| `GET /api/admin/stats` | `demo_admin` / `admin` | KPI metrics, 7d/30d revenue series, top products, inventory alerts, and latest 200 tenant `ApiLog` entries |
| `GET /api/admin/products` | `demo_admin` / `admin` | List all tenant products including archived items |
| `POST /api/admin/products` | `demo_admin` / `admin` | Create product + 4 colorway variants (capped at 50 products per demo tenant) and revalidate `products:${tenantId}` |
| `PATCH /api/admin/products/:id` | `demo_admin` / `admin` | Update product price, specs, or `active`/`archived` status and revalidate `products:${tenantId}` |
| `DELETE /api/admin/products/:id` | `demo_admin` / `admin` | Soft-delete product (`deletedAt`) with 8-second Undo restore support |
| `PATCH /api/admin/inventory` | `demo_admin` / `admin` | Atomic single or bulk variant stock update inside a transaction |
| `GET /api/admin/orders` | `demo_admin` / `admin` | List tenant orders with status filter and limit |
| `GET /api/admin/orders/:id` | `demo_admin` / `admin` | Get full order details, line items, and `OrderEvent` audit timeline |
| `PATCH /api/admin/orders/:id` | `demo_admin` / `admin` | Advance order status (`pending -> paid -> packed -> shipped -> delivered -> refunded`) and return simulated email preview |
| `POST /api/admin/simulate-order` | `demo_admin` / `admin` | Atomically simulate a customer purchase (capped at 200 orders per tenant) |
| `POST /api/cron/cleanup-demos` | Cron / Internal | Sweep expired demo tenants (`expiresAt <= now`) with `ON DELETE CASCADE` |

---

## Engineering Decision Log

### 1. Why PostgreSQL (Relational SQL) over MongoDB?
E-commerce orders, inventory reservations, and multi-tenant sandboxes have strict relational invariants: an `OrderItem` must reference a valid `Variant`, a `CartItem` must join against live product pricing, and deleting an expired `Tenant` must cleanly cascade across products, variants, carts, customers, orders, and logs. PostgreSQL (paired with Prisma migrations and Node's built-in relational SQLite in local dev) enforces foreign keys (`ON DELETE CASCADE` / `RESTRICT`), composite uniqueness (`UNIQUE(tenantId, slug)`, `UNIQUE(tenantId, sku)`), and ACID transactions at the database engine level rather than relying on application-side cleanup code.

### 2. Why Integer Cents Instead of Floating-Point Numbers?
IEEE 754 floating-point math introduces representation errors (`0.1 + 0.2 === 0.30000000000000004`) that cause penny discrepancies across subtotals, discount comparisons, and Stripe payment intents. Every monetary column (`basePriceCents`, `salePriceCents`, `unitPriceCents`, `subtotalCents`, `shippingCents`, `totalCents`) is stored and summed as a 32-bit integer in cents (`$349.00` = `34900`), and the server recalculates every cart and order total from database prices on every request—never trusting client-submitted prices.

### 3. Why a Database Transaction and Conditional Update for Stock?
If two shoppers check out simultaneously when `stock = 1`, a naive `SELECT stock` followed by `UPDATE stock = stock - 1` in application memory suffers from a Time-of-Check to Time-of-Use (TOCTOU) race condition and oversells inventory. By wrapping order creation in an immediate transaction (`BEGIN IMMEDIATE` / `SELECT ... FOR UPDATE`) and executing a conditional atomic update (`UPDATE variants SET stock = stock - :qty WHERE tenant_id = :tenantId AND id = :id AND stock >= :qty`), the database serializes concurrent writers. If `changes === 0`, the transaction rolls back immediately and returns `HTTP 409 INSUFFICIENT_STOCK`.

### 4. Why Webhooks for Payment Confirmation Instead of Redirect URLs?
A shopper's browser tab can close, lose connectivity, or forge query parameters between completing payment on Stripe and returning to the store's success URL. Therefore, `POST /api/checkout` creates the order in `pending` status, and only the cryptographically verified `POST /api/webhooks/stripe` handler (checking the `Stripe-Signature` HMAC-SHA256 payload and deduplicating `eventId` in `webhook_events`) is trusted to transition the order to `paid` and append a `payment.succeeded` `OrderEvent`.

### 5. Why Row-Level `tenantId` Scoping Instead of a Separate Database per Visitor?
Provisioning a separate database or schema per visitor adds connection-pool overhead, slow cold-start migrations, and file-descriptor exhaustion under traffic spikes. Storing all visitor sandboxes in shared tables keyed by a branded `TenantContext` (`tenantId = "seed"` for the template catalog and `tenantId = "demo_<id>"` for each visitor) allows `POST /api/demo/start` to clone the 4 products, 16 variants, 25 customers, and 30 orders in a single `< 15ms` transaction, while an hourly cleanup job sweeps expired sandboxes with a single `DELETE FROM tenants WHERE kind = 'demo' AND expires_at <= now` statement.
