import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SEED_PRODUCTS, SYNTHETIC_CUSTOMERS } from './seedData.ts';

export const SEED_TENANT_ID = 'seed';
export const FREE_SHIPPING_THRESHOLD_CENTS = 25000;
export const STANDARD_SHIPPING_CENTS = 1200;

let singletonDb: DatabaseSync | null = null;

export function resolveDbPath(customPath?: string): string {
  if (customPath) return customPath;
  const envUrl = process.env.DATABASE_URL?.trim();
  if (envUrl && envUrl.startsWith('file:')) {
    const filePart = envUrl.slice('file:'.length);
    return path.isAbsolute(filePart) ? filePart : path.resolve(process.cwd(), filePart);
  }
  return path.resolve(process.cwd(), 'data', 'orbia.db');
}

export function getDb(customPath?: string): DatabaseSync {
  if (!customPath && singletonDb) {
    return singletonDb;
  }

  const dbPath = resolveDbPath(customPath);
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA busy_timeout = 5000;');
  }

  initializeSchemaAndSeed(db);

  if (!customPath) {
    singletonDb = db;
  }
  return db;
}

function toSqliteUtc(date: Date): string {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

function needsSchemaMigration(db: DatabaseSync): boolean {
  const tables = db
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`)
    .all() as Array<{ name: string }>;
  const names = new Set(tables.map((t) => t.name));

  if (!names.has('products')) return false;
  if (!names.has('tenants') || !names.has('order_events') || !names.has('api_logs') || !names.has('webhook_events')) {
    return true;
  }

  const prodCols = db.prepare(`PRAGMA table_info(products)`).all() as Array<{ name: string }>;
  return !prodCols.some((c) => c.name === 'base_price_cents' && c.name) ||
    !prodCols.some((c) => c.name === 'tenant_id');
}

function dropLegacyTables(db: DatabaseSync): void {
  db.exec(`
    PRAGMA foreign_keys = OFF;
    DROP TABLE IF EXISTS demo_order_items;
    DROP TABLE IF EXISTS demo_orders;
    DROP TABLE IF EXISTS demo_customers;
    DROP TABLE IF EXISTS demo_variants;
    DROP TABLE IF EXISTS demo_products;
    DROP TABLE IF EXISTS demo_tenants;
    DROP TABLE IF EXISTS order_events;
    DROP TABLE IF EXISTS order_items;
    DROP TABLE IF EXISTS orders;
    DROP TABLE IF EXISTS cart_items;
    DROP TABLE IF EXISTS carts;
    DROP TABLE IF EXISTS variants;
    DROP TABLE IF EXISTS products;
    DROP TABLE IF EXISTS customers;
    DROP TABLE IF EXISTS api_logs;
    DROP TABLE IF EXISTS webhook_events;
    DROP TABLE IF EXISTS sessions;
    DROP TABLE IF EXISTS users;
    DROP TABLE IF EXISTS tenants;
    PRAGMA foreign_keys = ON;
  `);
}

export function createUnifiedTables(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS tenants (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL CHECK (kind IN ('seed', 'demo')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT,
      tour_completed INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'demo_admin', 'admin')),
      tenant_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      token_hash TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      slug TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
      base_price_cents INTEGER NOT NULL,
      sale_price_cents INTEGER,
      placeholder_rating TEXT NOT NULL DEFAULT '4.9 / 5 · Sample rating',
      battery_hours TEXT NOT NULL DEFAULT '40 hours',
      anc_spec TEXT NOT NULL DEFAULT 'Adaptive -42 dB',
      weight_grams TEXT NOT NULL DEFAULT '250 g',
      driver_spec TEXT NOT NULL DEFAULT '40mm beryllium',
      quick_specs TEXT NOT NULL DEFAULT '[]',
      recommended INTEGER NOT NULL DEFAULT 0,
      default_colorway TEXT NOT NULL DEFAULT 'midnight',
      variant_style TEXT NOT NULL DEFAULT 'over-ear',
      deleted_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
      UNIQUE (tenant_id, slug)
    );

    CREATE TABLE IF NOT EXISTS variants (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      product_id TEXT NOT NULL,
      colorway TEXT NOT NULL,
      color_name TEXT NOT NULL,
      color_hex TEXT NOT NULL,
      sku TEXT NOT NULL,
      stock INTEGER NOT NULL DEFAULT 0,
      reserved_stock INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
      UNIQUE (tenant_id, sku),
      UNIQUE (tenant_id, product_id, colorway)
    );

    CREATE TABLE IF NOT EXISTS carts (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      user_id TEXT,
      guest_token TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE (tenant_id, user_id),
      UNIQUE (tenant_id, guest_token)
    );

    CREATE TABLE IF NOT EXISTS cart_items (
      id TEXT PRIMARY KEY,
      cart_id TEXT NOT NULL,
      variant_id TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      unit_price_cents INTEGER NOT NULL,
      FOREIGN KEY (cart_id) REFERENCES carts(id) ON DELETE CASCADE,
      FOREIGN KEY (variant_id) REFERENCES variants(id) ON DELETE CASCADE,
      UNIQUE (cart_id, variant_id)
    );

    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      city TEXT NOT NULL,
      segment TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      user_id TEXT,
      customer_id TEXT,
      customer_name TEXT NOT NULL,
      email TEXT NOT NULL,
      shipping_address TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'packed', 'shipped', 'delivered', 'refunded')),
      payment_mode TEXT NOT NULL DEFAULT 'STRIPE_TEST',
      subtotal_cents INTEGER NOT NULL,
      shipping_cents INTEGER NOT NULL,
      total_cents INTEGER NOT NULL,
      stripe_session_id TEXT UNIQUE,
      stripe_payment_intent TEXT,
      is_simulated INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      variant_id TEXT NOT NULL,
      product_slug TEXT NOT NULL,
      name TEXT NOT NULL,
      color_name TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      unit_price_cents INTEGER NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
      FOREIGN KEY (variant_id) REFERENCES variants(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS order_events (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      type TEXT NOT NULL,
      note TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS api_logs (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      method TEXT NOT NULL,
      path TEXT NOT NULL,
      status INTEGER NOT NULL,
      duration_ms INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS webhook_events (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL DEFAULT 'stripe',
      order_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      processed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_tenants_kind_expires ON tenants(kind, expires_at);
    CREATE INDEX IF NOT EXISTS idx_users_tenant ON users(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_products_tenant_status ON products(tenant_id, status);
    CREATE INDEX IF NOT EXISTS idx_variants_tenant_product ON variants(tenant_id, product_id);
    CREATE INDEX IF NOT EXISTS idx_carts_tenant ON carts(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_customers_tenant_created ON customers(tenant_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_orders_tenant_status ON orders(tenant_id, status);
    CREATE INDEX IF NOT EXISTS idx_orders_tenant_created ON orders(tenant_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
    CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
    CREATE INDEX IF NOT EXISTS idx_order_events_order ON order_events(order_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_api_logs_tenant_created ON api_logs(tenant_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_webhook_events_order ON webhook_events(order_id);
  `);
}

export function seedCanonicalTenant(db: DatabaseSync): void {
  const existing = db
    .prepare(`SELECT COUNT(*) AS count FROM products WHERE tenant_id = ?`)
    .get(SEED_TENANT_ID) as { count: number };
  if (existing.count > 0) return;

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(
      `INSERT OR IGNORE INTO tenants (id, kind, expires_at, tour_completed) VALUES (?, 'seed', NULL, 1)`
    ).run(SEED_TENANT_ID);

    const insertProduct = db.prepare(`
      INSERT INTO products (
        id, tenant_id, slug, name, description, category, status,
        base_price_cents, sale_price_cents, placeholder_rating,
        battery_hours, anc_spec, weight_grams, driver_spec,
        quick_specs, recommended, default_colorway, variant_style
      ) VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertVariant = db.prepare(`
      INSERT INTO variants (
        id, tenant_id, product_id, colorway, color_name, color_hex, sku, stock, reserved_stock
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
    `);

    const seededProducts: Array<{
      id: string;
      slug: string;
      name: string;
      effectiveCents: number;
      variants: Array<{ id: string; colorName: string }>;
    }> = [];

    for (const product of SEED_PRODUCTS) {
      const productId = `${SEED_TENANT_ID}__${product.slug}`;
      insertProduct.run(
        productId,
        SEED_TENANT_ID,
        product.slug,
        product.name,
        product.oneLiner,
        product.collectionTag,
        product.basePriceCents,
        product.salePriceCents,
        product.placeholderRating,
        product.batteryHours,
        product.ancSpec,
        product.weightGrams,
        product.driverSpec,
        JSON.stringify(product.quickSpecs),
        product.recommended ? 1 : 0,
        product.defaultColorway,
        product.variantStyle
      );

      const variantList: Array<{ id: string; colorName: string }> = [];
      for (const variant of product.variants) {
        const variantId = `${SEED_TENANT_ID}__${product.slug}__${variant.colorway}`;
        insertVariant.run(
          variantId,
          SEED_TENANT_ID,
          productId,
          variant.colorway,
          variant.colorwayName,
          variant.swatchHex,
          variant.sku,
          variant.stock
        );
        variantList.push({ id: variantId, colorName: variant.colorwayName });
      }

      seededProducts.push({
        id: productId,
        slug: product.slug,
        name: product.name,
        effectiveCents: product.salePriceCents ?? product.basePriceCents,
        variants: variantList,
      });
    }

    const nowMs = Date.now();
    const insertCustomer = db.prepare(`
      INSERT INTO customers (id, tenant_id, name, email, city, segment, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const customerIds: string[] = [];
    SYNTHETIC_CUSTOMERS.forEach((cust, idx) => {
      const cid = `${SEED_TENANT_ID}__${cust.key}`;
      const createdAt = toSqliteUtc(new Date(nowMs - (35 + idx * 2) * 86400_000));
      insertCustomer.run(cid, SEED_TENANT_ID, cust.name, cust.email, cust.city, cust.segment, createdAt);
      customerIds.push(cid);
    });

    const insertOrder = db.prepare(`
      INSERT INTO orders (
        id, tenant_id, user_id, customer_id, customer_name, email, shipping_address,
        status, payment_mode, subtotal_cents, shipping_cents, total_cents,
        is_simulated, created_at, updated_at
      ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, 'STRIPE_TEST', ?, ?, ?, 0, ?, ?)
    `);

    const insertOrderItem = db.prepare(`
      INSERT INTO order_items (
        id, order_id, variant_id, product_slug, name, color_name, quantity, unit_price_cents
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertOrderEvent = db.prepare(`
      INSERT INTO order_events (id, order_id, type, note, created_at)
      VALUES (?, ?, ?, ?, ?)
    `);

    const statusPool = [
      'paid',
      'packed',
      'shipped',
      'delivered',
      'delivered',
      'delivered',
      'paid',
      'shipped',
      'delivered',
      'refunded',
    ] as const;

    for (let i = 0; i < 30; i += 1) {
      const custMeta = SYNTHETIC_CUSTOMERS[i % SYNTHETIC_CUSTOMERS.length];
      const custId = customerIds[i % customerIds.length];
      const daysAgo = Math.min(29, i);
      const hourOffset = (i * 5) % 14;
      const orderDate = new Date(nowMs - daysAgo * 86400_000 - hourOffset * 3600_000);
      const createdAt = toSqliteUtc(orderDate);
      const status =
        i < 4
          ? (['paid', 'packed', 'shipped', 'delivered'][i] as (typeof statusPool)[number])
          : statusPool[i % statusPool.length];

      const prod = seededProducts[(i * 3) % seededProducts.length];
      const variant = prod.variants[(i + 1) % prod.variants.length];
      const quantity = i % 7 === 0 ? 2 : 1;
      const subtotalCents = prod.effectiveCents * quantity;
      const shippingCents =
        subtotalCents > 0 && subtotalCents < FREE_SHIPPING_THRESHOLD_CENTS
          ? STANDARD_SHIPPING_CENTS
          : 0;
      const totalCents = subtotalCents + shippingCents;
      const orderId = `${SEED_TENANT_ID}_ord_${String(1041 + (29 - i))}`;

      insertOrder.run(
        orderId,
        SEED_TENANT_ID,
        custId,
        custMeta.name,
        custMeta.email,
        `${210 + i} Mercer Way, ${custMeta.city}`,
        status,
        subtotalCents,
        shippingCents,
        totalCents,
        createdAt,
        createdAt
      );

      insertOrderItem.run(
        `${orderId}_item_1`,
        orderId,
        variant.id,
        prod.slug,
        prod.name,
        variant.colorName,
        quantity,
        prod.effectiveCents
      );

      insertOrderEvent.run(
        `${orderId}_ev_1`,
        orderId,
        'paid',
        'Payment authorized (Stripe test mode)',
        createdAt
      );
      if (status === 'packed' || status === 'shipped' || status === 'delivered') {
        insertOrderEvent.run(
          `${orderId}_ev_2`,
          orderId,
          'packed',
          'Packed at acoustic fulfillment bench',
          toSqliteUtc(new Date(orderDate.getTime() + 3 * 3600_000))
        );
      }
      if (status === 'shipped' || status === 'delivered') {
        insertOrderEvent.run(
          `${orderId}_ev_3`,
          orderId,
          'shipped',
          'Handed to courier (2-day tracking)',
          toSqliteUtc(new Date(orderDate.getTime() + 9 * 3600_000))
        );
      }
      if (status === 'delivered') {
        insertOrderEvent.run(
          `${orderId}_ev_4`,
          orderId,
          'delivered',
          'Delivered to recipient',
          toSqliteUtc(new Date(orderDate.getTime() + 36 * 3600_000))
        );
      }
      if (status === 'refunded') {
        insertOrderEvent.run(
          `${orderId}_ev_5`,
          orderId,
          'refunded',
          'Refunded in demo ledger',
          toSqliteUtc(new Date(orderDate.getTime() + 18 * 3600_000))
        );
      }
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function initializeSchemaAndSeed(db: DatabaseSync): void {
  if (needsSchemaMigration(db)) {
    dropLegacyTables(db);
  }
  createUnifiedTables(db);
  seedCanonicalTenant(db);
}

export function resetAndReseedDatabase(db: DatabaseSync): void {
  dropLegacyTables(db);
  createUnifiedTables(db);
  seedCanonicalTenant(db);
}
