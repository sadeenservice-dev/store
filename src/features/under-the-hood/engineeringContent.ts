export interface FeatureCodeMapping {
  id: string;
  feature: string;
  filePath: string;
  summary: string;
  snippet: string;
}

export interface AdrEntry {
  id: string;
  title: string;
  problem: string;
  options: string;
  decision: string;
  tradeOff: string;
}

export const FEATURE_CODE_MAPPINGS: FeatureCodeMapping[] = [
  {
    id: 'inventory',
    feature: 'Atomic Inventory & Checkout',
    filePath: 'src/server/inventoryService.ts',
    summary:
      'Runs checkout validation and stock decrements inside SQLite BEGIN IMMEDIATE so concurrent buyers cannot oversell the final unit.',
    snippet: `db.exec('BEGIN IMMEDIATE');
try {
  for (const item of mergedMap.values()) {
    const row = findVariantStmt.get(item.productId, item.colorway);
    if (!row) throw new ProductNotFoundError(item.productId, item.colorway);
    if (row.stock < item.quantity) {
      throw new InsufficientStockError(item.productId, item.colorway, row.stock);
    }
    const res = decrementStockStmt.run(item.quantity, row.variant_id, item.quantity);
    if (res.changes !== 1) {
      throw new InsufficientStockError(item.productId, item.colorway, row.stock);
    }
  }
  const { subtotal, shippingFee, total } = calculateAuthoritativeOrderTotals(lines);
  insertOrderStmt.run(orderId, input.userId ?? null, email, name, addr, subtotal, shippingFee, total);
  db.exec('COMMIT');
} catch (err) {
  db.exec('ROLLBACK');
  throw err;
}`,
  },
  {
    id: 'auth',
    feature: 'Signed HttpOnly Session & CSRF',
    filePath: 'src/server/security.ts',
    summary:
      'Hashes passwords with salted scrypt, signs session cookies via HMAC-SHA256, and verifies CSRF headers on every mutating API route.',
    snippet: `export function verifySessionToken(rawToken: string): string | null {
  const dotIdx = rawToken.indexOf('.');
  if (dotIdx <= 0) return null;
  const sessionId = rawToken.slice(0, dotIdx);
  const providedMac = rawToken.slice(dotIdx + 1);

  const expectedMac = crypto
    .createHmac('sha256', RUNTIME_SESSION_SECRET)
    .update(sessionId)
    .digest('hex');

  const a = Buffer.from(providedMac, 'hex');
  const b = Buffer.from(expectedMac, 'hex');
  if (a.length !== b.length || a.length === 0) return null;
  return crypto.timingSafeEqual(a, b) ? sessionId : null;
}`,
  },
  {
    id: 'cart',
    feature: 'Guest-to-Account Cart Merge',
    filePath: 'src/utils/storeLogic.ts',
    summary:
      'Persists guest bags in localStorage inside try/catch, caps shipping progress at 99% until $250, and merges into SQLite on sign-in.',
    snippet: `export function calculateFreeShippingProgress(
  subtotal: number,
  threshold = FREE_SHIPPING_THRESHOLD
): ShippingProgress {
  const safeSubtotal = Math.max(0, subtotal);
  const remaining = Math.max(0, threshold - safeSubtotal);
  const unlocked = safeSubtotal >= threshold && safeSubtotal > 0;
  const rawPercent = Math.round((safeSubtotal / threshold) * 100);
  const percent = unlocked ? 100 : Math.min(99, rawPercent);
  return { threshold, subtotal: safeSubtotal, remaining, percent, unlocked };
}`,
  },
  {
    id: 'webhook',
    feature: 'Stripe Test Mode & Webhook',
    filePath: 'src/server/stripeService.ts',
    summary:
      'Supports Stripe Test API keys when configured, or a deterministic test-mode simulator so order confirmation webhooks run end-to-end.',
    snippet: `if (stripe && webhookSecret && params.signatureHeader) {
  const event = stripe.webhooks.constructEvent(
    params.rawBody,
    params.signatureHeader,
    webhookSecret
  );
  if (event.type === 'checkout.session.completed') {
    const session = event.data.object as Stripe.Checkout.Session;
    return { verified: true, mode: 'stripe_signature', orderId: session.metadata?.orderId };
  }
}
const parsed = testWebhookSchema.safeParse(params.parsedBody);
if (!parsed.success) throw new Error('Invalid test webhook payload.');
return { verified: true, mode: 'test_mode_webhook', orderId: parsed.data.orderId };`,
  },
];

export const ADR_RECORDS: AdrEntry[] = [
  {
    id: 'ADR-01',
    title: 'Built-in node:sqlite locally with Prisma schema parity',
    problem:
      'Portfolio visitors cloning the repo need zero-config local persistence that works without running a cloud database container first.',
    options: '1) Require managed Postgres at boot, 2) Mock JSON in memory, 3) SQLite via node:sqlite alongside schema.prisma.',
    decision:
      'Use Node 22 built-in node:sqlite for instant local ACID transactions while keeping prisma/schema.prisma ready for PostgreSQL deployment.',
    tradeOff:
      'Single-node file locking scales vertically rather than horizontally, which is documented for multi-region migration.',
  },
  {
    id: 'ADR-02',
    title: 'BEGIN IMMEDIATE transactions for last-unit concurrency',
    problem:
      'Two concurrent checkouts reading stock = 1 at the same instant could both decrement and oversell inventory.',
    options: '1) Application-level read-then-write, 2) Optimistic retry loop, 3) SQLite BEGIN IMMEDIATE + stock >= qty guard.',
    decision:
      'Wrap stock validation, decrement, and order creation inside BEGIN IMMEDIATE with WHERE stock >= ?.',
    tradeOff:
      'Serializes concurrent write transactions for a few milliseconds, trading negligible throughput for strict inventory correctness.',
  },
  {
    id: 'ADR-03',
    title: 'HttpOnly HMAC cookies + CSRF header over localStorage tokens',
    problem:
      'Storing session tokens in localStorage exposes credentials if a script injection bug ever occurs.',
    options: '1) Bearer JWT in localStorage, 2) Signed HttpOnly cookie + X-Requested-With / Origin check.',
    decision:
      'Store session IDs in HttpOnly, SameSite-aware cookies signed with HMAC-SHA256 and validate CSRF on mutating /api routes.',
    tradeOff:
      'Requires credentials: include and matching Origin/X-Requested-With headers on API requests.',
  },
  {
    id: 'ADR-04',
    title: 'CSS-variable inline SVG visuals instead of static PNG sets',
    problem:
      'Sixteen colorway renders (4 models × 4 finishes) plus light/dark studio lighting and exploded hero layers bloat raster payloads.',
    options: '1) 32 raster WebP/PNG assets, 2) Three.js bundle, 3) Shared inline SVG geometry driven by CSS custom properties.',
    decision:
      'Render crisp inline SVG headphone geometry hydrated by .colorway-* CSS custom properties and scroll-linked layer offsets.',
    tradeOff:
      'Stylized studio illustration rather than photorealistic photography, keeping bundle size minimal and colorway swaps instantaneous.',
  },
];

export const IMPROVEMENTS_NEXT = [
  'I would swap the built-in SQLite adapter to PostgreSQL using the included Prisma schema and row-level locking (`SELECT ... FOR UPDATE`) for multi-instance horizontal scaling.',
  'I would add an idempotency key column on `/api/checkout` so flaky mobile connections never create duplicate pending orders.',
  'I would extract the SVG driver geometry into pre-computed view-box presets and add Playwright visual regression snapshots on every PR.',
];

export const SIMPLIFIED_SCOPE = [
  'Runs Express + Vite SPA (`server.ts`) instead of Next.js App Router CLI so the live container preview compiles cleanly with zero external build servers.',
  'Uses Node 22 built-in SQLite (`./data/orbia.db`) out of the box with `prisma/schema.prisma` provided for PostgreSQL.',
  'Stripe checkout runs in Test Mode (`STRIPE_SECRET_KEY` optional): when keys are absent, a deterministic webhook button lets evaluators confirm `PENDING -> PAID` end-to-end without entering card credentials.',
];
