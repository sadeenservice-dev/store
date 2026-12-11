import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { COLORWAYS, ColorwayId } from '../data/catalog.ts';
import {
  FREE_SHIPPING_THRESHOLD_CENTS,
  SEED_TENANT_ID,
  STANDARD_SHIPPING_CENTS,
} from './db.ts';
import {
  asTenantContext,
  calculateAuthoritativeOrderCents,
  centsToDollars,
  dollarsToCents,
  InsufficientStockError,
  listCatalogProducts,
  listTenantApiLogs,
  TenantContext,
  TenantId,
} from './inventoryService.ts';
import { sanitizePlainText } from './schemas.ts';

export type DemoTenantId = TenantId;
export type DemoTenantContext = TenantContext;

export type DemoOrderStatus = 'pending' | 'paid' | 'packed' | 'shipped' | 'delivered' | 'refunded';

export interface DemoOrderTimelineEntry {
  status: string;
  label: string;
  timestamp: string;
}

export interface DemoEmailPreview {
  to: string;
  subject: string;
  headline: string;
  body: string;
  simulatedNote: string;
}

export interface DemoVariantDTO {
  id: string;
  sku: string;
  colorway: ColorwayId;
  colorwayName: string;
  swatchHex: string;
  stock: number;
  reservedStock: number;
}

export interface DemoProductDTO {
  id: string;
  slug: string;
  name: string;
  collectionTag: 'Everyday Audio' | 'Premium Sound' | 'Noise Cancelling' | 'Wireless Freedom';
  oneLiner: string;
  basePriceCents: number;
  salePriceCents: number | null;
  priceCents: number;
  wasPriceCents: number | null;
  price: number;
  wasPrice?: number;
  status: 'active' | 'archived';
  archived: boolean;
  placeholderRating: string;
  batteryHours: string;
  ancSpec: string;
  weightGrams: string;
  driverSpec: string;
  quickSpecs: [string, string, string];
  recommended: boolean;
  defaultColorway: ColorwayId;
  variantStyle: 'over-ear' | 'studio' | 'slim' | 'open-back';
  variants: DemoVariantDTO[];
}

export interface DemoOrderItemDTO {
  id: string;
  product_id: string;
  variant_id: string;
  product_name: string;
  colorway_name: string;
  unitPriceCents: number;
  unit_price: number;
  quantity: number;
}

export interface DemoOrderDTO {
  id: string;
  customerId: string | null;
  customerName: string;
  customerEmail: string;
  shippingAddress: string;
  status: DemoOrderStatus;
  paymentMode: string;
  subtotalCents: number;
  shippingCents: number;
  totalCents: number;
  subtotal: number;
  shippingFee: number;
  total: number;
  isSimulated: boolean;
  timeline: DemoOrderTimelineEntry[];
  createdAt: string;
  updatedAt: string;
  items: DemoOrderItemDTO[];
}

export interface DemoCustomerDTO {
  id: string;
  name: string;
  email: string;
  city: string;
  segment: string;
  ordersCount: number;
  lifetimeSpendCents: number;
  lifetimeSpend: number;
  lastOrderAt: string | null;
  recentOrders: Array<{
    id: string;
    totalCents: number;
    total: number;
    status: DemoOrderStatus;
    createdAt: string;
  }>;
}

export interface DemoOverviewDTO {
  tenantId: string;
  role: 'demo_admin' | 'admin';
  expiresAt: string;
  tourCompleted: boolean;
  range: '7d' | '30d';
  metrics: {
    revenueCents: number;
    revenue: number;
    ordersCount: number;
    conversionRate: number;
    avgOrderValueCents: number;
    avgOrderValue: number;
  };
  chart: Array<{
    date: string;
    label: string;
    revenueCents: number;
    revenue: number;
    orders: number;
  }>;
  topProducts: Array<{
    productId: string;
    name: string;
    units: number;
    revenueCents: number;
    revenue: number;
  }>;
  products: DemoProductDTO[];
  lowStockVariants: Array<{
    productId: string;
    productName: string;
    variantId: string;
    sku: string;
    colorwayName: string;
    swatchHex: string;
    stock: number;
  }>;
  customers: DemoCustomerDTO[];
  orders: DemoOrderDTO[];
  apiLogs: Array<{
    id: string;
    method: string;
    path: string;
    status: number;
    durationMs: number;
    createdAt: string;
  }>;
  limits: {
    productsCount: number;
    maxProducts: number;
    ordersCount: number;
    maxOrders: number;
    maxTenantBytes: number;
  };
}

export const MAX_DEMO_PRODUCTS = 50;
export const MAX_DEMO_ORDERS = 200;
export const MAX_DEMO_TENANT_BYTES = 2 * 1024 * 1024;
export const DEMO_TTL_MS = 24 * 60 * 60 * 1000;

export class DemoLimitError extends Error {
  readonly code = 'DEMO_LIMIT_REACHED';
  readonly status = 409;
  constructor(message: string) {
    super(message);
  }
}

export class DemoNotFoundError extends Error {
  readonly code = 'NOT_FOUND';
  readonly status = 404;
  constructor(message: string) {
    super(message);
  }
}

export function asDemoTenantContext(tenantId: string): TenantContext {
  return asTenantContext(tenantId, tenantId === SEED_TENANT_ID ? 'admin' : 'demo_admin');
}

function toSqliteUtc(date: Date): string {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

function buildEmailPreview(
  order: {
    id: string;
    customerName: string;
    customerEmail: string;
    total: number;
    status: DemoOrderStatus;
  },
  headline?: string
): DemoEmailPreview {
  const statusCopy: Record<DemoOrderStatus, { subject: string; body: string }> = {
    pending: {
      subject: `ORBIA order ${order.id} reserved`,
      body: `Hi ${order.customerName}, your order totaling $${order.total.toFixed(0)} is awaiting payment confirmation.`,
    },
    paid: {
      subject: `ORBIA order ${order.id} confirmed`,
      body: `Hi ${order.customerName}, your test order totaling $${order.total.toFixed(0)} has been confirmed and queued for acoustic inspection.`,
    },
    packed: {
      subject: `ORBIA order ${order.id} is packed`,
      body: `Hi ${order.customerName}, your headphones passed bench calibration and are sealed for courier pickup.`,
    },
    shipped: {
      subject: `ORBIA order ${order.id} is on the way`,
      body: `Hi ${order.customerName}, your parcel has departed the warehouse with 2-day courier tracking.`,
    },
    delivered: {
      subject: `ORBIA order ${order.id} was delivered`,
      body: `Hi ${order.customerName}, your order has arrived. Your 30-day home trial begins today.`,
    },
    refunded: {
      subject: `ORBIA order ${order.id} refunded`,
      body: `Hi ${order.customerName}, a test-mode refund of $${order.total.toFixed(0)} has been issued to your demo card.`,
    },
  };

  const copy = statusCopy[order.status];
  return {
    to: order.customerEmail,
    subject: copy.subject,
    headline: headline ?? `Simulated email (${order.status})`,
    body: copy.body,
    simulatedNote: 'Preview only: outbound email delivery is disabled in demo mode.',
  };
}

function cloneSeedIntoTenant(db: DatabaseSync, tenantId: TenantId): void {
  const seedProducts = db
    .prepare(
      `SELECT id, slug, name, description, category, status, base_price_cents, sale_price_cents,
              placeholder_rating, battery_hours, anc_spec, weight_grams, driver_spec,
              quick_specs, recommended, default_colorway, variant_style, created_at
       FROM products WHERE tenant_id = ? AND deleted_at IS NULL`
    )
    .all(SEED_TENANT_ID) as Array<Record<string, unknown>>;

  const insertProduct = db.prepare(`
    INSERT INTO products (
      id, tenant_id, slug, name, description, category, status,
      base_price_cents, sale_price_cents, placeholder_rating,
      battery_hours, anc_spec, weight_grams, driver_spec,
      quick_specs, recommended, default_colorway, variant_style, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const productIdMap = new Map<string, string>();
  const slugByOldProductId = new Map<string, string>();
  for (const p of seedProducts) {
    const oldPid = String(p.id);
    const slug = String(p.slug);
    const newProdId = `${tenantId}__${slug}`;
    productIdMap.set(oldPid, newProdId);
    slugByOldProductId.set(oldPid, slug);
    insertProduct.run(
      newProdId,
      tenantId,
      slug,
      String(p.name),
      String(p.description),
      String(p.category),
      String(p.status),
      Number(p.base_price_cents),
      p.sale_price_cents !== null && p.sale_price_cents !== undefined
        ? Number(p.sale_price_cents)
        : null,
      String(p.placeholder_rating),
      String(p.battery_hours),
      String(p.anc_spec),
      String(p.weight_grams),
      String(p.driver_spec),
      String(p.quick_specs),
      Number(p.recommended),
      String(p.default_colorway),
      String(p.variant_style),
      String(p.created_at)
    );
  }

  const seedVariants = db
    .prepare(
      `SELECT id, product_id, colorway, color_name, color_hex, sku, stock, reserved_stock
       FROM variants WHERE tenant_id = ?`
    )
    .all(SEED_TENANT_ID) as Array<Record<string, unknown>>;

  const insertVariant = db.prepare(`
    INSERT INTO variants (
      id, tenant_id, product_id, colorway, color_name, color_hex, sku, stock, reserved_stock
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const variantIdMap = new Map<string, string>();
  for (const v of seedVariants) {
    const oldPid = String(v.product_id);
    const newPid = productIdMap.get(oldPid);
    const slug = slugByOldProductId.get(oldPid);
    if (!newPid || !slug) continue;
    const newVarId = `${tenantId}__${slug}__${String(v.colorway)}`;
    variantIdMap.set(String(v.id), newVarId);
    insertVariant.run(
      newVarId,
      tenantId,
      newPid,
      String(v.colorway),
      String(v.color_name),
      String(v.color_hex),
      String(v.sku),
      Number(v.stock),
      Number(v.reserved_stock ?? 0)
    );
  }

  const seedCustomers = db
    .prepare(
      `SELECT id, name, email, city, segment, created_at FROM customers WHERE tenant_id = ?`
    )
    .all(SEED_TENANT_ID) as Array<Record<string, unknown>>;

  const insertCustomer = db.prepare(`
    INSERT INTO customers (id, tenant_id, name, email, city, segment, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const customerIdMap = new Map<string, string>();
  for (const c of seedCustomers) {
    const oldCid = String(c.id);
    const suffix = oldCid.includes('__') ? oldCid.split('__').slice(1).join('__') : oldCid;
    const newCid = `${tenantId}__${suffix}`;
    customerIdMap.set(oldCid, newCid);
    insertCustomer.run(
      newCid,
      tenantId,
      String(c.name),
      String(c.email),
      String(c.city),
      String(c.segment),
      String(c.created_at)
    );
  }

  const seedOrders = db
    .prepare(
      `SELECT id, customer_id, customer_name, email, shipping_address, status, payment_mode,
              subtotal_cents, shipping_cents, total_cents, is_simulated, created_at, updated_at
       FROM orders WHERE tenant_id = ?`
    )
    .all(SEED_TENANT_ID) as Array<Record<string, unknown>>;

  const insertOrder = db.prepare(`
    INSERT INTO orders (
      id, tenant_id, user_id, customer_id, customer_name, email, shipping_address,
      status, payment_mode, subtotal_cents, shipping_cents, total_cents,
      is_simulated, created_at, updated_at
    ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const orderIdMap = new Map<string, string>();
  for (const o of seedOrders) {
    const oldOid = String(o.id);
    const shortSuffix = oldOid.replace(/^seed_/, '');
    const newOid = `dord_${tenantId.slice(-6)}_${shortSuffix}`;
    orderIdMap.set(oldOid, newOid);
    const mappedCustomer = o.customer_id ? customerIdMap.get(String(o.customer_id)) ?? null : null;
    insertOrder.run(
      newOid,
      tenantId,
      mappedCustomer,
      String(o.customer_name),
      String(o.email),
      String(o.shipping_address),
      String(o.status),
      String(o.payment_mode),
      Number(o.subtotal_cents),
      Number(o.shipping_cents),
      Number(o.total_cents),
      Number(o.is_simulated ?? 0),
      String(o.created_at),
      String(o.updated_at)
    );
  }

  const seedItems = db
    .prepare(
      `SELECT oi.order_id, oi.variant_id, oi.product_slug, oi.name, oi.color_name, oi.quantity, oi.unit_price_cents
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.tenant_id = ?`
    )
    .all(SEED_TENANT_ID) as Array<Record<string, unknown>>;

  const insertOrderItem = db.prepare(`
    INSERT INTO order_items (
      id, order_id, variant_id, product_slug, name, color_name, quantity, unit_price_cents
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  seedItems.forEach((it, idx) => {
    const newOid = orderIdMap.get(String(it.order_id));
    const newVid = variantIdMap.get(String(it.variant_id));
    if (!newOid || !newVid) return;
    insertOrderItem.run(
      `doi_${tenantId.slice(-6)}_${idx}`,
      newOid,
      newVid,
      String(it.product_slug),
      String(it.name),
      String(it.color_name),
      Number(it.quantity),
      Number(it.unit_price_cents)
    );
  });

  const seedEvents = db
    .prepare(
      `SELECT oe.order_id, oe.type, oe.note, oe.created_at
       FROM order_events oe
       JOIN orders o ON o.id = oe.order_id
       WHERE o.tenant_id = ?`
    )
    .all(SEED_TENANT_ID) as Array<Record<string, unknown>>;

  const insertEvent = db.prepare(`
    INSERT INTO order_events (id, order_id, type, note, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);

  seedEvents.forEach((ev, idx) => {
    const newOid = orderIdMap.get(String(ev.order_id));
    if (!newOid) return;
    insertEvent.run(
      `doe_${tenantId.slice(-6)}_${idx}`,
      newOid,
      String(ev.type),
      String(ev.note),
      String(ev.created_at)
    );
  });
}

export function createDemoTenant(db: DatabaseSync): {
  context: TenantContext;
  expiresAt: string;
  tourCompleted: boolean;
} {
  const rawId = `dt_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const ctx = asDemoTenantContext(rawId);
  const expiresAt = toSqliteUtc(new Date(Date.now() + DEMO_TTL_MS));

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(
      `INSERT INTO tenants (id, kind, expires_at, tour_completed) VALUES (?, 'demo', ?, 0)`
    ).run(ctx.tenantId, expiresAt);
    cloneSeedIntoTenant(db, ctx.tenantId);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return { context: ctx, expiresAt, tourCompleted: false };
}

export function resolveDemoTenant(
  db: DatabaseSync,
  rawTenantId: string
): { context: TenantContext; expiresAt: string; tourCompleted: boolean } | null {
  const row = db
    .prepare(`SELECT id, kind, expires_at, tour_completed FROM tenants WHERE id = ? AND kind = 'demo'`)
    .get(rawTenantId) as
    | { id: string; kind: string; expires_at: string | null; tour_completed: number }
    | undefined;

  if (!row || !row.expires_at) return null;

  const expiresMs = Date.parse(row.expires_at.replace(' ', 'T') + 'Z');
  if (!Number.isFinite(expiresMs) || expiresMs <= Date.now()) {
    db.prepare(`DELETE FROM tenants WHERE id = ?`).run(row.id);
    return null;
  }

  return {
    context: asDemoTenantContext(row.id),
    expiresAt: row.expires_at,
    tourCompleted: Boolean(row.tour_completed),
  };
}

export function resetDemoTenant(
  db: DatabaseSync,
  ctx: TenantContext
): { expiresAt: string; tourCompleted: boolean } {
  const nextExpiry = toSqliteUtc(new Date(Date.now() + DEMO_TTL_MS));

  db.exec('BEGIN IMMEDIATE');
  try {
    const exists = db
      .prepare(`SELECT id, kind, tour_completed FROM tenants WHERE id = ?`)
      .get(ctx.tenantId) as { id: string; kind: string; tour_completed: number } | undefined;
    if (!exists || exists.kind !== 'demo') {
      throw new DemoNotFoundError('Demo sandbox session expired.');
    }

    db.prepare(`DELETE FROM api_logs WHERE tenant_id = ?`).run(ctx.tenantId);
    db.prepare(`DELETE FROM orders WHERE tenant_id = ?`).run(ctx.tenantId);
    db.prepare(`DELETE FROM customers WHERE tenant_id = ?`).run(ctx.tenantId);
    db.prepare(`DELETE FROM carts WHERE tenant_id = ?`).run(ctx.tenantId);
    db.prepare(`DELETE FROM variants WHERE tenant_id = ?`).run(ctx.tenantId);
    db.prepare(`DELETE FROM products WHERE tenant_id = ?`).run(ctx.tenantId);

    db.prepare(`UPDATE tenants SET expires_at = ? WHERE id = ?`).run(nextExpiry, ctx.tenantId);
    cloneSeedIntoTenant(db, ctx.tenantId);

    db.exec('COMMIT');
    return { expiresAt: nextExpiry, tourCompleted: Boolean(exists.tour_completed) };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function markDemoTourCompleted(db: DatabaseSync, ctx: TenantContext): void {
  db.prepare(`UPDATE tenants SET tour_completed = 1 WHERE id = ?`).run(ctx.tenantId);
}

export function cleanupExpiredDemoTenants(db: DatabaseSync): number {
  const result = db
    .prepare(
      `DELETE FROM tenants WHERE kind = 'demo' AND expires_at IS NOT NULL AND datetime(expires_at) <= datetime('now')`
    )
    .run();
  return Number(result.changes ?? 0);
}

export function startDemoCleanupJob(db: DatabaseSync): NodeJS.Timeout {
  cleanupExpiredDemoTenants(db);
  const timer = setInterval(() => {
    try {
      cleanupExpiredDemoTenants(db);
    } catch {
      // Ignore transient cleanup error on shutdown
    }
  }, 60 * 60 * 1000);
  timer.unref();
  return timer;
}

export function listDemoStorefrontProducts(
  db: DatabaseSync,
  ctx: TenantContext
): DemoProductDTO[] {
  return listCatalogProducts(db, ctx, { includeArchived: false }).products;
}

function hydrateTenantOrders(db: DatabaseSync, ctx: TenantContext): DemoOrderDTO[] {
  const orderRows = db
    .prepare(
      `
      SELECT id, customer_id, customer_name, email, shipping_address,
             status, payment_mode, subtotal_cents, shipping_cents, total_cents,
             is_simulated, created_at, updated_at
      FROM orders
      WHERE tenant_id = ?
      ORDER BY created_at DESC, id DESC
    `
    )
    .all(ctx.tenantId) as Array<Record<string, unknown>>;

  const itemRows = db
    .prepare(
      `
      SELECT oi.id, oi.order_id, oi.variant_id, oi.product_slug, oi.name, oi.color_name,
             oi.unit_price_cents, oi.quantity
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
      WHERE o.tenant_id = ?
    `
    )
    .all(ctx.tenantId) as Array<Record<string, unknown>>;

  const eventRows = db
    .prepare(
      `
      SELECT oe.order_id, oe.type, oe.note, oe.created_at
      FROM order_events oe
      JOIN orders o ON o.id = oe.order_id
      WHERE o.tenant_id = ?
      ORDER BY oe.created_at ASC, oe.rowid ASC
    `
    )
    .all(ctx.tenantId) as Array<Record<string, unknown>>;

  const itemsByOrder = new Map<string, DemoOrderItemDTO[]>();
  const prefix = `${ctx.tenantId}__`;
  for (const item of itemRows) {
    const orderId = String(item.order_id);
    const rawVid = String(item.variant_id);
    const list = itemsByOrder.get(orderId) ?? [];
    const unitPriceCents = Number(item.unit_price_cents);
    list.push({
      id: String(item.id),
      product_id: String(item.product_slug),
      variant_id: rawVid.startsWith(prefix) ? rawVid.slice(prefix.length) : rawVid,
      product_name: String(item.name),
      colorway_name: String(item.color_name),
      unitPriceCents,
      unit_price: centsToDollars(unitPriceCents),
      quantity: Number(item.quantity),
    });
    itemsByOrder.set(orderId, list);
  }

  const eventsByOrder = new Map<string, DemoOrderTimelineEntry[]>();
  for (const ev of eventRows) {
    const orderId = String(ev.order_id);
    const list = eventsByOrder.get(orderId) ?? [];
    list.push({
      status: String(ev.type),
      label: String(ev.note),
      timestamp: String(ev.created_at),
    });
    eventsByOrder.set(orderId, list);
  }

  return orderRows.map((ord) => {
    const subtotalCents = Number(ord.subtotal_cents);
    const shippingCents = Number(ord.shipping_cents);
    const totalCents = Number(ord.total_cents);
    return {
      id: String(ord.id),
      customerId: ord.customer_id ? String(ord.customer_id) : null,
      customerName: String(ord.customer_name),
      customerEmail: String(ord.email),
      shippingAddress: String(ord.shipping_address),
      status: String(ord.status) as DemoOrderStatus,
      paymentMode: String(ord.payment_mode),
      subtotalCents,
      shippingCents,
      totalCents,
      subtotal: centsToDollars(subtotalCents),
      shippingFee: centsToDollars(shippingCents),
      total: centsToDollars(totalCents),
      isSimulated: Boolean(ord.is_simulated),
      timeline: eventsByOrder.get(String(ord.id)) ?? [],
      createdAt: String(ord.created_at),
      updatedAt: String(ord.updated_at),
      items: itemsByOrder.get(String(ord.id)) ?? [],
    };
  });
}

export function listTenantOrders(
  db: DatabaseSync,
  ctx: TenantContext,
  options: { status?: string; limit?: number } = {}
): DemoOrderDTO[] {
  const all = hydrateTenantOrders(db, ctx);
  const filtered =
    options.status && options.status !== 'all'
      ? all.filter((o) => o.status === options.status)
      : all;
  return options.limit ? filtered.slice(0, options.limit) : filtered;
}

export function getDemoAdminOverview(
  db: DatabaseSync,
  ctx: TenantContext,
  range: '7d' | '30d' = '30d'
): DemoOverviewDTO {
  const tenantRow = db
    .prepare(`SELECT expires_at, tour_completed FROM tenants WHERE id = ?`)
    .get(ctx.tenantId) as { expires_at: string | null; tour_completed: number } | undefined;

  if (!tenantRow) {
    throw new DemoNotFoundError('Demo sandbox session expired.');
  }

  const products = listCatalogProducts(db, ctx, { includeArchived: true }).products;
  const orders = hydrateTenantOrders(db, ctx);
  const apiLogs = listTenantApiLogs(db, ctx, 200);

  const days = range === '7d' ? 7 : 30;
  const cutoffMs = Date.now() - days * 86400_000;

  const filteredOrders = orders.filter((o) => {
    const ts = Date.parse(o.createdAt.replace(' ', 'T') + 'Z');
    return Number.isFinite(ts) ? ts >= cutoffMs : true;
  });

  const paidOrders = filteredOrders.filter((o) => o.status !== 'refunded');
  const revenueCents = paidOrders.reduce((sum, o) => sum + o.totalCents, 0);
  const ordersCount = filteredOrders.length;
  const avgOrderValueCents =
    paidOrders.length > 0 ? Math.round(revenueCents / paidOrders.length) : 0;
  const syntheticSessions = days * 46 + ordersCount * 3;
  const conversionRate = Number(((ordersCount / Math.max(1, syntheticSessions)) * 100).toFixed(1));

  const buckets = new Map<
    string,
    { date: string; label: string; revenueCents: number; revenue: number; orders: number }
  >();
  for (let d = days - 1; d >= 0; d -= 1) {
    const dt = new Date(Date.now() - d * 86400_000);
    const key = dt.toISOString().slice(0, 10);
    const label = dt.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
    buckets.set(key, { date: key, label, revenueCents: 0, revenue: 0, orders: 0 });
  }

  for (const o of filteredOrders) {
    const dayKey = o.createdAt.slice(0, 10);
    const bucket = buckets.get(dayKey);
    if (bucket) {
      bucket.orders += 1;
      if (o.status !== 'refunded') {
        bucket.revenueCents += o.totalCents;
        bucket.revenue = centsToDollars(bucket.revenueCents);
      }
    }
  }

  const productTotals = new Map<
    string,
    { productId: string; name: string; units: number; revenueCents: number; revenue: number }
  >();
  for (const o of paidOrders) {
    for (const item of o.items) {
      const curr = productTotals.get(item.product_id) ?? {
        productId: item.product_id,
        name: item.product_name,
        units: 0,
        revenueCents: 0,
        revenue: 0,
      };
      curr.units += item.quantity;
      curr.revenueCents += item.unitPriceCents * item.quantity;
      curr.revenue = centsToDollars(curr.revenueCents);
      productTotals.set(item.product_id, curr);
    }
  }
  const topProducts = Array.from(productTotals.values())
    .sort((a, b) => b.revenueCents - a.revenueCents)
    .slice(0, 5);

  const lowStockVariants: DemoOverviewDTO['lowStockVariants'] = [];
  for (const p of products) {
    if (p.archived) continue;
    for (const v of p.variants) {
      if (v.stock <= 8) {
        lowStockVariants.push({
          productId: p.id,
          productName: p.name,
          variantId: v.id,
          sku: v.sku,
          colorwayName: v.colorwayName,
          swatchHex: v.swatchHex,
          stock: v.stock,
        });
      }
    }
  }
  lowStockVariants.sort((a, b) => a.stock - b.stock);

  const customerRows = db
    .prepare(
      `SELECT id, name, email, city, segment FROM customers WHERE tenant_id = ? ORDER BY id ASC`
    )
    .all(ctx.tenantId) as Array<{
    id: string;
    name: string;
    email: string;
    city: string;
    segment: string;
  }>;

  const ordersByCustomerId = new Map<string, DemoOrderDTO[]>();
  for (const ord of orders) {
    if (!ord.customerId) continue;
    const list = ordersByCustomerId.get(ord.customerId) ?? [];
    list.push(ord);
    ordersByCustomerId.set(ord.customerId, list);
  }

  const customers: DemoCustomerDTO[] = customerRows.map((c) => {
    const cOrders = ordersByCustomerId.get(c.id) ?? [];
    const spendCents = cOrders
      .filter((o) => o.status !== 'refunded')
      .reduce((sum, o) => sum + o.totalCents, 0);
    return {
      id: c.id,
      name: c.name,
      email: c.email,
      city: c.city,
      segment: c.segment,
      ordersCount: cOrders.length,
      lifetimeSpendCents: spendCents,
      lifetimeSpend: centsToDollars(spendCents),
      lastOrderAt: cOrders[0]?.createdAt ?? null,
      recentOrders: cOrders.slice(0, 6).map((o) => ({
        id: o.id,
        totalCents: o.totalCents,
        total: o.total,
        status: o.status,
        createdAt: o.createdAt,
      })),
    };
  });

  return {
    tenantId: ctx.tenantId,
    role: ctx.role === 'admin' ? 'admin' : 'demo_admin',
    expiresAt: tenantRow.expires_at ?? toSqliteUtc(new Date(Date.now() + DEMO_TTL_MS)),
    tourCompleted: Boolean(tenantRow.tour_completed),
    range,
    metrics: {
      revenueCents,
      revenue: centsToDollars(revenueCents),
      ordersCount,
      conversionRate,
      avgOrderValueCents,
      avgOrderValue: centsToDollars(avgOrderValueCents),
    },
    chart: Array.from(buckets.values()),
    topProducts,
    products,
    lowStockVariants,
    customers,
    orders,
    apiLogs,
    limits: {
      productsCount: products.length,
      maxProducts: MAX_DEMO_PRODUCTS,
      ordersCount: orders.length,
      maxOrders: MAX_DEMO_ORDERS,
      maxTenantBytes: MAX_DEMO_TENANT_BYTES,
    },
  };
}

function slugifyName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 44);
  return base || `orbia-model-${crypto.randomUUID().slice(0, 4)}`;
}

function findTenantProductRow(
  db: DatabaseSync,
  ctx: TenantContext,
  publicIdOrSlug: string
) {
  return db
    .prepare(
      `SELECT * FROM products WHERE tenant_id = ? AND (slug = ? OR id = ?)`
    )
    .get(ctx.tenantId, publicIdOrSlug, publicIdOrSlug) as Record<string, unknown> | undefined;
}

function resolvePricingCents(
  priceDollars?: number,
  wasPriceDollars?: number | null,
  basePriceCentsInput?: number,
  salePriceCentsInput?: number | null
): { basePriceCents: number; salePriceCents: number | null } {
  if (basePriceCentsInput !== undefined) {
    return {
      basePriceCents: basePriceCentsInput,
      salePriceCents: salePriceCentsInput ?? null,
    };
  }
  const priceCents = dollarsToCents(priceDollars ?? 299);
  const wasCents =
    wasPriceDollars !== undefined && wasPriceDollars !== null
      ? dollarsToCents(wasPriceDollars)
      : null;

  if (wasCents && wasCents > priceCents) {
    return { basePriceCents: wasCents, salePriceCents: priceCents };
  }
  return { basePriceCents: priceCents, salePriceCents: null };
}

export function createDemoProduct(
  db: DatabaseSync,
  ctx: TenantContext,
  input: {
    id?: string;
    name: string;
    collectionTag: DemoProductDTO['collectionTag'];
    oneLiner: string;
    price?: number;
    wasPrice?: number | null;
    basePriceCents?: number;
    salePriceCents?: number | null;
    batteryHours: string;
    ancSpec: string;
    weightGrams: string;
    driverSpec: string;
    quickSpecs?: [string, string, string];
    variantStyle: DemoProductDTO['variantStyle'];
    defaultColorway?: ColorwayId;
    initialStock: number;
  }
): DemoProductDTO {
  const countRow = db
    .prepare(
      `SELECT COUNT(*) AS count FROM products WHERE tenant_id = ? AND deleted_at IS NULL`
    )
    .get(ctx.tenantId) as { count: number };

  if (countRow.count >= MAX_DEMO_PRODUCTS) {
    throw new DemoLimitError(
      `Demo sandbox limit reached (${MAX_DEMO_PRODUCTS} active products max). Delete or reset demo data to add more.`
    );
  }

  let slug = input.id ? input.id.toLowerCase() : slugifyName(input.name);
  const existingSlug = db
    .prepare(`SELECT id FROM products WHERE tenant_id = ? AND slug = ?`)
    .get(ctx.tenantId, slug);

  if (existingSlug) {
    if (input.id) {
      throw new DemoLimitError(`A product with slug "${slug}" already exists in this workspace.`);
    }
    slug = `${slug.slice(0, 42)}-${crypto.randomUUID().slice(0, 4)}`;
  }

  const internalProductId = `${ctx.tenantId}__${slug}`;
  const { basePriceCents, salePriceCents } = resolvePricingCents(
    input.price,
    input.wasPrice,
    input.basePriceCents,
    input.salePriceCents
  );
  const quickSpecs: [string, string, string] = input.quickSpecs ?? [
    `${input.batteryHours} battery · USB-C fast charge`,
    `${input.ancSpec} · Acoustic beamforming`,
    `${input.weightGrams} chassis · Replaceable cushions`,
  ];

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(
      `
      INSERT INTO products (
        id, tenant_id, slug, name, description, category, status,
        base_price_cents, sale_price_cents, placeholder_rating,
        battery_hours, anc_spec, weight_grams, driver_spec,
        quick_specs, recommended, default_colorway, variant_style
      ) VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, '4.9 / 5 · Sample rating', ?, ?, ?, ?, ?, 0, ?, ?)
    `
    ).run(
      internalProductId,
      ctx.tenantId,
      slug,
      sanitizePlainText(input.name),
      sanitizePlainText(input.oneLiner),
      input.collectionTag,
      basePriceCents,
      salePriceCents,
      sanitizePlainText(input.batteryHours),
      sanitizePlainText(input.ancSpec),
      sanitizePlainText(input.weightGrams),
      sanitizePlainText(input.driverSpec),
      JSON.stringify(quickSpecs),
      input.defaultColorway ?? 'midnight',
      input.variantStyle
    );

    const insertVariant = db.prepare(`
      INSERT INTO variants (
        id, tenant_id, product_id, colorway, color_name, color_hex, sku, stock, reserved_stock
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
    `);

    const skuPrefix = slug.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'ORB';
    for (const cid of ['midnight', 'stone', 'sage', 'sky'] as ColorwayId[]) {
      const meta = COLORWAYS[cid];
      insertVariant.run(
        `${ctx.tenantId}__${slug}__${cid}`,
        ctx.tenantId,
        internalProductId,
        cid,
        meta.name,
        meta.swatchHex,
        `ORB-${skuPrefix}-${cid.toUpperCase()}`,
        input.initialStock
      );
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const created = listCatalogProducts(db, ctx, { includeArchived: true }).products.find(
    (p) => p.id === slug
  );
  if (!created) {
    throw new DemoNotFoundError('Created product could not be reloaded.');
  }
  return created;
}

export function updateDemoProduct(
  db: DatabaseSync,
  ctx: TenantContext,
  publicIdOrSlug: string,
  patch: {
    name?: string;
    collectionTag?: DemoProductDTO['collectionTag'];
    oneLiner?: string;
    price?: number;
    wasPrice?: number | null;
    basePriceCents?: number;
    salePriceCents?: number | null;
    variantStyle?: DemoProductDTO['variantStyle'];
    defaultColorway?: ColorwayId;
    batteryHours?: string;
    ancSpec?: string;
    weightGrams?: string;
    driverSpec?: string;
    archived?: boolean;
    status?: 'active' | 'archived';
  }
): DemoProductDTO {
  const existing = findTenantProductRow(db, ctx, publicIdOrSlug);
  if (!existing || existing.deleted_at) {
    throw new DemoNotFoundError('Product not found in this workspace.');
  }

  const currentEffectiveCents =
    existing.sale_price_cents !== null && existing.sale_price_cents !== undefined
      ? Number(existing.sale_price_cents)
      : Number(existing.base_price_cents);
  const currentWasCents =
    existing.sale_price_cents !== null && existing.sale_price_cents !== undefined
      ? Number(existing.base_price_cents)
      : null;

  let nextBaseCents = Number(existing.base_price_cents);
  let nextSaleCents: number | null =
    existing.sale_price_cents !== null && existing.sale_price_cents !== undefined
      ? Number(existing.sale_price_cents)
      : null;

  if (patch.basePriceCents !== undefined || patch.salePriceCents !== undefined) {
    nextBaseCents = patch.basePriceCents ?? nextBaseCents;
    nextSaleCents =
      patch.salePriceCents !== undefined ? patch.salePriceCents : nextSaleCents;
  } else if (patch.price !== undefined || patch.wasPrice !== undefined) {
    const resolved = resolvePricingCents(
      patch.price ?? centsToDollars(currentEffectiveCents),
      patch.wasPrice !== undefined
        ? patch.wasPrice
        : currentWasCents !== null
        ? centsToDollars(currentWasCents)
        : null
    );
    nextBaseCents = resolved.basePriceCents;
    nextSaleCents = resolved.salePriceCents;
  }

  const nextStatus =
    patch.status ??
    (patch.archived !== undefined
      ? patch.archived
        ? 'archived'
        : 'active'
      : (String(existing.status) as 'active' | 'archived'));

  db.prepare(
    `
    UPDATE products
    SET name = ?,
        category = ?,
        description = ?,
        base_price_cents = ?,
        sale_price_cents = ?,
        variant_style = ?,
        default_colorway = ?,
        battery_hours = ?,
        anc_spec = ?,
        weight_grams = ?,
        driver_spec = ?,
        status = ?,
        updated_at = datetime('now')
    WHERE tenant_id = ? AND id = ?
  `
  ).run(
    patch.name !== undefined ? sanitizePlainText(patch.name) : String(existing.name),
    patch.collectionTag ?? String(existing.category),
    patch.oneLiner !== undefined ? sanitizePlainText(patch.oneLiner) : String(existing.description),
    nextBaseCents,
    nextSaleCents,
    patch.variantStyle ?? String(existing.variant_style),
    patch.defaultColorway ?? String(existing.default_colorway),
    patch.batteryHours ?? String(existing.battery_hours),
    patch.ancSpec ?? String(existing.anc_spec),
    patch.weightGrams ?? String(existing.weight_grams),
    patch.driverSpec ?? String(existing.driver_spec),
    nextStatus,
    ctx.tenantId,
    String(existing.id)
  );

  const updated = listCatalogProducts(db, ctx, { includeArchived: true }).products.find(
    (p) => p.id === String(existing.slug)
  );
  if (!updated) {
    throw new DemoNotFoundError('Updated product not found.');
  }
  return updated;
}

export function duplicateDemoProduct(
  db: DatabaseSync,
  ctx: TenantContext,
  publicIdOrSlug: string
): DemoProductDTO {
  const source = listCatalogProducts(db, ctx, { includeArchived: true }).products.find(
    (p) => p.id === publicIdOrSlug
  );
  if (!source) {
    throw new DemoNotFoundError('Source product not found.');
  }

  const countRow = db
    .prepare(
      `SELECT COUNT(*) AS count FROM products WHERE tenant_id = ? AND deleted_at IS NULL`
    )
    .get(ctx.tenantId) as { count: number };

  if (countRow.count >= MAX_DEMO_PRODUCTS) {
    throw new DemoLimitError(
      `Demo sandbox limit reached (${MAX_DEMO_PRODUCTS} active products max).`
    );
  }

  let suffix = 1;
  let candidateSlug = `${source.slug}-copy`;
  while (
    db
      .prepare(`SELECT id FROM products WHERE tenant_id = ? AND slug = ?`)
      .get(ctx.tenantId, candidateSlug)
  ) {
    suffix += 1;
    candidateSlug = `${source.slug}-copy-${suffix}`;
  }

  const internalProductId = `${ctx.tenantId}__${candidateSlug}`;

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(
      `
      INSERT INTO products (
        id, tenant_id, slug, name, description, category, status,
        base_price_cents, sale_price_cents, placeholder_rating,
        battery_hours, anc_spec, weight_grams, driver_spec,
        quick_specs, recommended, default_colorway, variant_style
      ) VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `
    ).run(
      internalProductId,
      ctx.tenantId,
      candidateSlug,
      `${source.name} (Copy)`,
      source.oneLiner,
      source.collectionTag,
      source.basePriceCents,
      source.salePriceCents,
      source.placeholderRating,
      source.batteryHours,
      source.ancSpec,
      source.weightGrams,
      source.driverSpec,
      JSON.stringify(source.quickSpecs),
      source.defaultColorway,
      source.variantStyle
    );

    const insertVariant = db.prepare(`
      INSERT INTO variants (
        id, tenant_id, product_id, colorway, color_name, color_hex, sku, stock, reserved_stock
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
    `);

    const skuPrefix = candidateSlug.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 7);
    for (const v of source.variants) {
      insertVariant.run(
        `${ctx.tenantId}__${candidateSlug}__${v.colorway}`,
        ctx.tenantId,
        internalProductId,
        v.colorway,
        v.colorwayName,
        v.swatchHex,
        `ORB-${skuPrefix}-${v.colorway.toUpperCase()}`,
        v.stock
      );
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const created = listCatalogProducts(db, ctx, { includeArchived: true }).products.find(
    (p) => p.id === candidateSlug
  );
  if (!created) {
    throw new DemoNotFoundError('Duplicated product could not be reloaded.');
  }
  return created;
}

export function softDeleteDemoProduct(
  db: DatabaseSync,
  ctx: TenantContext,
  publicIdOrSlug: string
): { deletedId: string } {
  const existing = findTenantProductRow(db, ctx, publicIdOrSlug);
  if (!existing || existing.deleted_at) {
    throw new DemoNotFoundError('Product not found.');
  }
  db.prepare(
    `UPDATE products SET deleted_at = datetime('now'), status = 'archived', updated_at = datetime('now') WHERE tenant_id = ? AND id = ?`
  ).run(ctx.tenantId, String(existing.id));
  return { deletedId: String(existing.slug) };
}

export function restoreDemoProduct(
  db: DatabaseSync,
  ctx: TenantContext,
  publicIdOrSlug: string
): DemoProductDTO {
  const existing = findTenantProductRow(db, ctx, publicIdOrSlug);
  if (!existing) {
    throw new DemoNotFoundError('Product not found to restore.');
  }
  db.prepare(
    `UPDATE products SET deleted_at = NULL, status = 'active', updated_at = datetime('now') WHERE tenant_id = ? AND id = ?`
  ).run(ctx.tenantId, String(existing.id));

  const restored = listCatalogProducts(db, ctx, { includeArchived: true }).products.find(
    (p) => p.id === String(existing.slug)
  );
  if (!restored) {
    throw new DemoNotFoundError('Restored product not found.');
  }
  return restored;
}

function resolveTenantVariantInternalId(
  db: DatabaseSync,
  ctx: TenantContext,
  publicVariantId: string
): string | null {
  const candidate = publicVariantId.startsWith(`${ctx.tenantId}__`)
    ? publicVariantId
    : `${ctx.tenantId}__${publicVariantId}`;
  const row = db
    .prepare(`SELECT id FROM variants WHERE tenant_id = ? AND (id = ? OR id = ?)`)
    .get(ctx.tenantId, candidate, publicVariantId) as { id: string } | undefined;
  return row ? row.id : null;
}

export function updateDemoVariantStock(
  db: DatabaseSync,
  ctx: TenantContext,
  publicVariantId: string,
  stock: number
): { variantId: string; stock: number } {
  const internalVariantId = resolveTenantVariantInternalId(db, ctx, publicVariantId);
  if (!internalVariantId) {
    throw new DemoNotFoundError('Variant not found in this workspace.');
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    const res = db
      .prepare(`UPDATE variants SET stock = ? WHERE tenant_id = ? AND id = ?`)
      .run(stock, ctx.tenantId, internalVariantId);
    if (res.changes === 0) {
      throw new DemoNotFoundError('Variant not found.');
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return { variantId: publicVariantId, stock };
}

export function bulkUpdateDemoStock(
  db: DatabaseSync,
  ctx: TenantContext,
  updates: Array<{ variantId: string; stock: number }>
): { updatedCount: number } {
  db.exec('BEGIN IMMEDIATE');
  try {
    const stmt = db.prepare(
      `UPDATE variants SET stock = ? WHERE tenant_id = ? AND id = ?`
    );
    let updatedCount = 0;
    for (const item of updates) {
      const internalVariantId = resolveTenantVariantInternalId(db, ctx, item.variantId);
      if (!internalVariantId) {
        throw new DemoNotFoundError(`Variant "${item.variantId}" does not belong to your workspace.`);
      }
      const res = stmt.run(item.stock, ctx.tenantId, internalVariantId);
      updatedCount += Number(res.changes ?? 0);
    }
    db.exec('COMMIT');
    return { updatedCount };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function getDemoOrderDetail(
  db: DatabaseSync,
  ctx: TenantContext,
  orderId: string
): DemoOrderDTO {
  const order = hydrateTenantOrders(db, ctx).find((o) => o.id === orderId);
  if (!order) {
    throw new DemoNotFoundError('Order not found in this workspace.');
  }
  return order;
}

export function updateDemoOrderStatus(
  db: DatabaseSync,
  ctx: TenantContext,
  orderId: string,
  nextStatus: DemoOrderStatus
): { order: DemoOrderDTO; emailPreview: DemoEmailPreview } {
  const current = db
    .prepare(`SELECT id FROM orders WHERE tenant_id = ? AND id = ?`)
    .get(ctx.tenantId, orderId) as { id: string } | undefined;

  if (!current) {
    throw new DemoNotFoundError('Order not found.');
  }

  const labelMap: Record<DemoOrderStatus, string> = {
    pending: 'Awaiting payment confirmation',
    paid: 'Payment recorded (Stripe test mode)',
    packed: 'Order packed and acoustic QC passed',
    shipped: 'Dispatched via 2-day demo courier',
    delivered: 'Marked delivered to recipient',
    refunded: 'Refunded in demo ledger (no real card touched)',
  };

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(
      `UPDATE orders SET status = ?, updated_at = datetime('now') WHERE tenant_id = ? AND id = ?`
    ).run(nextStatus, ctx.tenantId, orderId);

    db.prepare(
      `INSERT INTO order_events (id, order_id, type, note) VALUES (?, ?, ?, ?)`
    ).run(`oe_${crypto.randomUUID().slice(0, 12)}`, orderId, nextStatus, labelMap[nextStatus]);

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const updated = getDemoOrderDetail(db, ctx, orderId);
  const emailPreview = buildEmailPreview(updated);
  return { order: updated, emailPreview };
}

export function simulateDemoCustomerOrder(
  db: DatabaseSync,
  ctx: TenantContext,
  options: {
    productId?: string;
    colorway?: ColorwayId;
    quantity?: number;
  } = {}
): { order: DemoOrderDTO; emailPreview: DemoEmailPreview } {
  const countRow = db
    .prepare(`SELECT COUNT(*) AS count FROM orders WHERE tenant_id = ?`)
    .get(ctx.tenantId) as { count: number };

  if (countRow.count >= MAX_DEMO_ORDERS) {
    throw new DemoLimitError(
      `Demo sandbox limit reached (${MAX_DEMO_ORDERS} orders max). Reset demo data to continue.`
    );
  }

  const quantity = Math.max(1, Math.min(3, options.quantity ?? 1));

  db.exec('BEGIN IMMEDIATE');
  let orderId = '';
  try {
    let variantRow:
      | {
          variant_id: string;
          product_slug: string;
          product_name: string;
          color_name: string;
          unit_price_cents: number;
          stock: number;
        }
      | undefined;

    if (options.productId && options.colorway) {
      variantRow = db
        .prepare(
          `
          SELECT v.id AS variant_id, p.slug AS product_slug, p.name AS product_name,
                 v.color_name AS color_name,
                 COALESCE(p.sale_price_cents, p.base_price_cents) AS unit_price_cents,
                 v.stock AS stock
          FROM variants v
          JOIN products p ON p.id = v.product_id
          WHERE v.tenant_id = ? AND p.tenant_id = ? AND p.slug = ? AND v.colorway = ?
            AND p.deleted_at IS NULL AND p.status = 'active'
        `
        )
        .get(ctx.tenantId, ctx.tenantId, options.productId, options.colorway) as typeof variantRow;
    } else {
      variantRow = db
        .prepare(
          `
          SELECT v.id AS variant_id, p.slug AS product_slug, p.name AS product_name,
                 v.color_name AS color_name,
                 COALESCE(p.sale_price_cents, p.base_price_cents) AS unit_price_cents,
                 v.stock AS stock
          FROM variants v
          JOIN products p ON p.id = v.product_id
          WHERE v.tenant_id = ? AND p.tenant_id = ?
            AND p.deleted_at IS NULL AND p.status = 'active' AND v.stock >= ?
          ORDER BY v.stock DESC
          LIMIT 1
        `
        )
        .get(ctx.tenantId, ctx.tenantId, quantity) as typeof variantRow;
    }

    if (!variantRow) {
      throw new DemoNotFoundError('No active in-stock variant available to place a simulated order.');
    }

    if (variantRow.stock < quantity) {
      throw new InsufficientStockError(
        options.productId ?? variantRow.product_slug,
        options.colorway ?? 'variant',
        variantRow.stock
      );
    }

    const decRes = db
      .prepare(
        `UPDATE variants SET stock = stock - ? WHERE tenant_id = ? AND id = ? AND stock >= ?`
      )
      .run(quantity, ctx.tenantId, variantRow.variant_id, quantity);

    if (decRes.changes !== 1) {
      throw new InsufficientStockError(
        variantRow.product_slug,
        variantRow.color_name,
        variantRow.stock
      );
    }

    const customers = db
      .prepare(`SELECT id, name, email, city FROM customers WHERE tenant_id = ?`)
      .all(ctx.tenantId) as Array<{ id: string; name: string; email: string; city: string }>;

    const chosenCustomer =
      customers[Math.floor(Math.random() * customers.length)] ?? {
        id: null,
        name: 'Jordan Mercer',
        email: 'jordan.mercer@demo.orbia.example',
        city: 'Portland, US',
      };

    const { subtotalCents, shippingCents, totalCents } = calculateAuthoritativeOrderCents([
      { unitPriceCents: variantRow.unit_price_cents, quantity },
    ]);

    const nowSql = toSqliteUtc(new Date());
    orderId = `dord_${crypto.randomUUID().slice(0, 10)}`;

    db.prepare(
      `
      INSERT INTO orders (
        id, tenant_id, customer_id, customer_name, email, shipping_address,
        status, payment_mode, subtotal_cents, shipping_cents, total_cents,
        is_simulated, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'paid', 'STRIPE_TEST', ?, ?, ?, 1, ?, ?)
    `
    ).run(
      orderId,
      ctx.tenantId,
      chosenCustomer.id,
      chosenCustomer.name,
      chosenCustomer.email,
      `418 Alder Ave, ${chosenCustomer.city}`,
      subtotalCents,
      shippingCents,
      totalCents,
      nowSql,
      nowSql
    );

    db.prepare(
      `
      INSERT INTO order_items (
        id, order_id, variant_id, product_slug, name, color_name, quantity, unit_price_cents
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `
    ).run(
      `doi_${crypto.randomUUID().slice(0, 10)}`,
      orderId,
      variantRow.variant_id,
      variantRow.product_slug,
      variantRow.product_name,
      variantRow.color_name,
      quantity,
      variantRow.unit_price_cents
    );

    db.prepare(
      `INSERT INTO order_events (id, order_id, type, note, created_at) VALUES (?, ?, 'paid', ?, ?)`
    ).run(
      `oe_${crypto.randomUUID().slice(0, 10)}`,
      orderId,
      'Simulated customer checkout paid (Stripe test mode)',
      nowSql
    );

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const order = getDemoOrderDetail(db, ctx, orderId);
  const emailPreview = buildEmailPreview(order, 'Simulated order confirmation preview');
  return { order, emailPreview };
}

export function createDemoStorefrontOrderAtomic(
  db: DatabaseSync,
  ctx: TenantContext,
  input: {
    fullName: string;
    email: string;
    shippingAddress: string;
    items: Array<{ productId: string; colorway: ColorwayId; quantity: number }>;
  }
) {
  const countRow = db
    .prepare(`SELECT COUNT(*) AS count FROM orders WHERE tenant_id = ?`)
    .get(ctx.tenantId) as { count: number };

  if (countRow.count >= MAX_DEMO_ORDERS) {
    throw new DemoLimitError(
      `Demo sandbox limit reached (${MAX_DEMO_ORDERS} orders max). Reset demo data to continue.`
    );
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    const mergedMap = new Map<string, { productId: string; colorway: ColorwayId; quantity: number }>();
    for (const rawItem of input.items) {
      const key = `${rawItem.productId}::${rawItem.colorway}`;
      const existing = mergedMap.get(key);
      if (existing) {
        existing.quantity += rawItem.quantity;
      } else {
        mergedMap.set(key, { ...rawItem });
      }
    }

    const findVariant = db.prepare(`
      SELECT v.id AS variant_id, v.colorway AS colorway, v.color_name AS color_name, v.stock AS stock,
             p.slug AS product_slug, p.name AS product_name,
             COALESCE(p.sale_price_cents, p.base_price_cents) AS unit_price_cents
      FROM variants v
      JOIN products p ON p.id = v.product_id
      WHERE v.tenant_id = ? AND p.tenant_id = ? AND p.slug = ? AND v.colorway = ?
        AND p.deleted_at IS NULL AND p.status = 'active'
    `);
    const decStock = db.prepare(
      `UPDATE variants SET stock = stock - ? WHERE tenant_id = ? AND id = ? AND stock >= ?`
    );

    const resolvedLines: Array<{
      productId: string;
      variantId: string;
      productName: string;
      colorway: ColorwayId;
      colorwayName: string;
      unitPriceCents: number;
      unitPrice: number;
      quantity: number;
    }> = [];

    for (const item of mergedMap.values()) {
      const row = findVariant.get(ctx.tenantId, ctx.tenantId, item.productId, item.colorway) as
        | {
            variant_id: string;
            colorway: ColorwayId;
            color_name: string;
            stock: number;
            product_slug: string;
            product_name: string;
            unit_price_cents: number;
          }
        | undefined;

      if (!row) {
        throw new DemoNotFoundError(`Product variant not found: ${item.productId} (${item.colorway}).`);
      }
      if (row.stock < item.quantity) {
        throw new InsufficientStockError(item.productId, item.colorway, row.stock);
      }

      const decRes = decStock.run(item.quantity, ctx.tenantId, row.variant_id, item.quantity);
      if (decRes.changes !== 1) {
        throw new InsufficientStockError(item.productId, item.colorway, row.stock);
      }

      resolvedLines.push({
        productId: row.product_slug,
        variantId: row.variant_id,
        productName: row.product_name,
        colorway: row.colorway,
        colorwayName: row.color_name,
        unitPriceCents: row.unit_price_cents,
        unitPrice: centsToDollars(row.unit_price_cents),
        quantity: item.quantity,
      });
    }

    const subtotalCents = resolvedLines.reduce(
      (sum, l) => sum + l.unitPriceCents * l.quantity,
      0
    );
    const shippingCents =
      subtotalCents > 0 && subtotalCents < FREE_SHIPPING_THRESHOLD_CENTS
        ? STANDARD_SHIPPING_CENTS
        : 0;
    const totalCents = subtotalCents + shippingCents;
    const nowSql = toSqliteUtc(new Date());
    const orderId = `dord_${crypto.randomUUID().slice(0, 10)}`;

    db.prepare(
      `
      INSERT INTO orders (
        id, tenant_id, customer_id, customer_name, email, shipping_address,
        status, payment_mode, subtotal_cents, shipping_cents, total_cents,
        is_simulated, created_at, updated_at
      ) VALUES (?, ?, NULL, ?, ?, ?, 'pending', 'STRIPE_TEST', ?, ?, ?, 0, ?, ?)
    `
    ).run(
      orderId,
      ctx.tenantId,
      sanitizePlainText(input.fullName),
      input.email.toLowerCase(),
      sanitizePlainText(input.shippingAddress),
      subtotalCents,
      shippingCents,
      totalCents,
      nowSql,
      nowSql
    );

    const insertItem = db.prepare(`
      INSERT INTO order_items (
        id, order_id, variant_id, product_slug, name, color_name, quantity, unit_price_cents
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const line of resolvedLines) {
      insertItem.run(
        `doi_${crypto.randomUUID().slice(0, 10)}`,
        orderId,
        line.variantId,
        line.productId,
        line.productName,
        line.colorwayName,
        line.quantity,
        line.unitPriceCents
      );
    }

    db.prepare(
      `INSERT INTO order_events (id, order_id, type, note, created_at) VALUES (?, ?, 'order.created', ?, ?)`
    ).run(
      `oe_${crypto.randomUUID().slice(0, 10)}`,
      orderId,
      'Storefront checkout reserved stock inside tenant sandbox (status: pending)',
      nowSql
    );

    db.exec('COMMIT');

    return {
      id: orderId,
      tenantId: ctx.tenantId,
      status: 'pending' as const,
      paymentMode: 'STRIPE_TEST' as const,
      subtotalCents,
      shippingCents,
      totalCents,
      subtotal: centsToDollars(subtotalCents),
      shippingFee: centsToDollars(shippingCents),
      total: centsToDollars(totalCents),
      items: resolvedLines,
    };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function markDemoOrderPaid(
  db: DatabaseSync,
  ctx: TenantContext,
  orderId: string
): { updated: boolean; status: string } {
  const row = db
    .prepare(`SELECT status FROM orders WHERE tenant_id = ? AND id = ?`)
    .get(ctx.tenantId, orderId) as { status: string } | undefined;
  if (!row) {
    return { updated: false, status: 'not_found' };
  }
  if (row.status === 'paid') {
    return { updated: false, status: 'paid' };
  }
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(
      `UPDATE orders SET status = 'paid', updated_at = datetime('now') WHERE tenant_id = ? AND id = ?`
    ).run(ctx.tenantId, orderId);
    db.prepare(
      `INSERT INTO order_events (id, order_id, type, note) VALUES (?, ?, 'payment.succeeded', ?)`
    ).run(
      `oe_${crypto.randomUUID().slice(0, 10)}`,
      orderId,
      'Payment confirmed (Stripe test-mode webhook)'
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return { updated: true, status: 'paid' };
}
