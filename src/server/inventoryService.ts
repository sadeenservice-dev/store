import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { ColorwayId } from '../data/catalog.ts';
import {
  FREE_SHIPPING_THRESHOLD_CENTS,
  SEED_TENANT_ID,
  STANDARD_SHIPPING_CENTS,
} from './db.ts';

export type TenantId = string & { readonly __brand: 'TenantId' };

export interface TenantContext {
  readonly tenantId: TenantId;
  readonly role: 'storefront' | 'customer' | 'demo_admin' | 'admin';
}

export function asTenantContext(
  tenantId: string,
  role: TenantContext['role'] = 'storefront'
): TenantContext {
  return {
    tenantId: tenantId as TenantId,
    role,
  };
}

export const SEED_TENANT_CONTEXT: TenantContext = asTenantContext(SEED_TENANT_ID, 'storefront');

export class InsufficientStockError extends Error {
  readonly code = 'INSUFFICIENT_STOCK';
  readonly productId: string;
  readonly colorway: string;
  readonly available: number;

  constructor(productId: string, colorway: string, available: number) {
    super(
      `Insufficient stock for ${productId} (${colorway}). Only ${available} unit(s) remaining.`
    );
    this.productId = productId;
    this.colorway = colorway;
    this.available = available;
  }
}

export class ProductNotFoundError extends Error {
  readonly code = 'PRODUCT_NOT_FOUND';
  constructor(productId: string, colorway: string) {
    super(`Product variant not found: ${productId} (${colorway}).`);
  }
}

export class ConflictError extends Error {
  readonly code: string;
  readonly status = 409;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export class NotFoundError extends Error {
  readonly code: string;
  readonly status = 404;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export interface RequestedOrderItem {
  productId: string;
  colorway: ColorwayId;
  quantity: number;
}

export interface CreateOrderInput {
  userId?: string | null;
  guestToken?: string | null;
  fullName: string;
  email: string;
  shippingAddress: string;
  items: RequestedOrderItem[];
}

export interface CreatedOrderResult {
  id: string;
  tenantId: string;
  status: 'pending' | 'paid' | 'packed' | 'shipped' | 'delivered' | 'refunded';
  paymentMode: 'STRIPE_TEST';
  subtotalCents: number;
  shippingCents: number;
  totalCents: number;
  subtotal: number;
  shippingFee: number;
  total: number;
  items: Array<{
    productId: string;
    variantId: string;
    productName: string;
    colorway: ColorwayId;
    colorwayName: string;
    unitPriceCents: number;
    unitPrice: number;
    quantity: number;
  }>;
}

export interface StorefrontVariantDTO {
  id: string;
  sku: string;
  colorway: ColorwayId;
  colorwayName: string;
  swatchHex: string;
  stock: number;
  reservedStock: number;
}

export interface StorefrontProductDTO {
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
  createdAt: string;
  variants: StorefrontVariantDTO[];
}

export interface CartOwner {
  userId?: string | null;
  guestToken?: string | null;
}

export interface CartItemDTO {
  key: string;
  productId: string;
  variantId: string;
  name: string;
  colorway: ColorwayId;
  colorwayName: string;
  unitPriceCents: number;
  unitPrice: number;
  wasPriceCents?: number;
  wasPrice?: number;
  quantity: number;
  availableStock: number;
}

export function centsToDollars(cents: number): number {
  return Number((cents / 100).toFixed(2));
}

export function dollarsToCents(dollars: number): number {
  return Math.round(dollars * 100);
}

export function calculateAuthoritativeOrderCents(
  pricedLines: Array<{ unitPriceCents: number; quantity: number }>
): { subtotalCents: number; shippingCents: number; totalCents: number } {
  const subtotalCents = pricedLines.reduce(
    (sum, line) => sum + Math.round(line.unitPriceCents) * Math.round(line.quantity),
    0
  );
  const shippingCents =
    subtotalCents > 0 && subtotalCents < FREE_SHIPPING_THRESHOLD_CENTS
      ? STANDARD_SHIPPING_CENTS
      : 0;
  return {
    subtotalCents,
    shippingCents,
    totalCents: subtotalCents + shippingCents,
  };
}

export function calculateAuthoritativeOrderTotals(
  pricedLines: Array<{ unitPrice: number; quantity: number }>
): { subtotal: number; shippingFee: number; total: number } {
  const cents = calculateAuthoritativeOrderCents(
    pricedLines.map((line) => ({
      unitPriceCents: dollarsToCents(line.unitPrice),
      quantity: line.quantity,
    }))
  );
  return {
    subtotal: centsToDollars(cents.subtotalCents),
    shippingFee: centsToDollars(cents.shippingCents),
    total: centsToDollars(cents.totalCents),
  };
}

export function checkDatabaseHealth(db: DatabaseSync): boolean {
  const row = db.prepare(`SELECT 1 AS ok`).get() as { ok: number } | undefined;
  return row?.ok === 1;
}

export function listCatalogProducts(
  db: DatabaseSync,
  ctx: TenantContext,
  options: {
    includeArchived?: boolean;
    category?: string;
    cursor?: string;
    limit?: number;
  } = {}
): { products: StorefrontProductDTO[]; nextCursor: string | null } {
  const filters = ['tenant_id = ?', 'deleted_at IS NULL'];
  const params: Array<string | number> = [ctx.tenantId];

  if (!options.includeArchived) {
    filters.push(`status = 'active'`);
  }
  if (options.category) {
    filters.push(`category = ?`);
    params.push(options.category);
  }
  if (options.cursor) {
    filters.push(`slug > ?`);
    params.push(options.cursor);
  }

  const limitClause = options.limit ? `LIMIT ?` : '';
  const queryParams = options.limit ? [...params, options.limit + 1] : params;

  const orderBy = options.cursor || options.limit
    ? `ORDER BY slug ASC`
    : `ORDER BY CASE slug
         WHEN 'orbia-one' THEN 1
         WHEN 'orbia-studio' THEN 2
         WHEN 'orbia-air' THEN 3
         WHEN 'orbia-open' THEN 4
         ELSE 5
       END, created_at ASC, slug ASC`;

  const rows = db
    .prepare(
      `
      SELECT id, slug, name, description, category, status, base_price_cents, sale_price_cents,
             placeholder_rating, battery_hours, anc_spec, weight_grams, driver_spec,
             quick_specs, recommended, default_colorway, variant_style, created_at
      FROM products
      WHERE ${filters.join(' AND ')}
      ${orderBy}
      ${limitClause}
    `
    )
    .all(...queryParams) as Array<Record<string, unknown>>;

  let nextCursor: string | null = null;
  const pageRows =
    options.limit && rows.length > options.limit
      ? ((nextCursor = String(rows[options.limit - 1].slug)), rows.slice(0, options.limit))
      : rows;

  const variantRows = db
    .prepare(
      `
      SELECT id, product_id, sku, colorway, color_name, color_hex, stock, reserved_stock
      FROM variants
      WHERE tenant_id = ?
      ORDER BY id ASC
    `
    )
    .all(ctx.tenantId) as Array<Record<string, unknown>>;

  const slugByProductId = new Map<string, string>();
  for (const r of pageRows) {
    slugByProductId.set(String(r.id), String(r.slug));
  }

  const variantsByProduct = new Map<string, StorefrontVariantDTO[]>();
  for (const v of variantRows) {
    const pid = String(v.product_id);
    const slug = slugByProductId.get(pid);
    if (!slug) continue;

    const colorway = String(v.colorway) as ColorwayId;
    const list = variantsByProduct.get(pid) ?? [];
    list.push({
      id: `${slug}__${colorway}`,
      sku: String(v.sku),
      colorway,
      colorwayName: String(v.color_name),
      swatchHex: String(v.color_hex),
      stock: Number(v.stock),
      reservedStock: Number(v.reserved_stock ?? 0),
    });
    variantsByProduct.set(pid, list);
  }

  const products: StorefrontProductDTO[] = pageRows.map((p) => {
    let quickSpecs: [string, string, string] = [
      '40-hour wireless endurance',
      'Adaptive acoustic isolation',
      'Replaceable magnetic ear cushions',
    ];
    try {
      const parsed = JSON.parse(String(p.quick_specs));
      if (Array.isArray(parsed) && parsed.length >= 3) {
        quickSpecs = [String(parsed[0]), String(parsed[1]), String(parsed[2])];
      }
    } catch {
      // keep fallback tuple
    }

    const basePriceCents = Number(p.base_price_cents);
    const salePriceCents =
      p.sale_price_cents !== null && p.sale_price_cents !== undefined
        ? Number(p.sale_price_cents)
        : null;
    const effectiveCents = salePriceCents ?? basePriceCents;
    const wasPriceCents = salePriceCents !== null ? basePriceCents : null;
    const slug = String(p.slug);
    const status = String(p.status) as 'active' | 'archived';

    return {
      id: slug,
      slug,
      name: String(p.name),
      collectionTag: String(p.category) as StorefrontProductDTO['collectionTag'],
      oneLiner: String(p.description),
      basePriceCents,
      salePriceCents,
      priceCents: effectiveCents,
      wasPriceCents,
      price: centsToDollars(effectiveCents),
      wasPrice: wasPriceCents !== null ? centsToDollars(wasPriceCents) : undefined,
      status,
      archived: status === 'archived',
      placeholderRating: String(p.placeholder_rating),
      batteryHours: String(p.battery_hours),
      ancSpec: String(p.anc_spec),
      weightGrams: String(p.weight_grams),
      driverSpec: String(p.driver_spec),
      quickSpecs,
      recommended: Boolean(p.recommended),
      defaultColorway: String(p.default_colorway) as ColorwayId,
      variantStyle: String(p.variant_style) as StorefrontProductDTO['variantStyle'],
      createdAt: String(p.created_at),
      variants: variantsByProduct.get(String(p.id)) ?? [],
    };
  });

  return { products, nextCursor };
}

export function getCatalogProductBySlug(
  db: DatabaseSync,
  ctx: TenantContext,
  slugOrId: string
): StorefrontProductDTO | null {
  const { products } = listCatalogProducts(db, ctx, { includeArchived: false });
  return products.find((p) => p.slug === slugOrId || p.id === slugOrId) ?? null;
}

export function getOrCreateCartId(
  db: DatabaseSync,
  ctx: TenantContext,
  owner: CartOwner
): string {
  if (owner.userId) {
    const existing = db
      .prepare(`SELECT id FROM carts WHERE tenant_id = ? AND user_id = ?`)
      .get(ctx.tenantId, owner.userId) as { id: string } | undefined;
    if (existing) return existing.id;

    const cartId = `cart_${crypto.randomUUID().slice(0, 12)}`;
    db.prepare(`INSERT INTO carts (id, tenant_id, user_id) VALUES (?, ?, ?)`).run(
      cartId,
      ctx.tenantId,
      owner.userId
    );
    return cartId;
  }

  if (owner.guestToken) {
    const existing = db
      .prepare(`SELECT id FROM carts WHERE tenant_id = ? AND guest_token = ?`)
      .get(ctx.tenantId, owner.guestToken) as { id: string } | undefined;
    if (existing) return existing.id;

    const cartId = `cart_${crypto.randomUUID().slice(0, 12)}`;
    db.prepare(`INSERT INTO carts (id, tenant_id, guest_token) VALUES (?, ?, ?)`).run(
      cartId,
      ctx.tenantId,
      owner.guestToken
    );
    return cartId;
  }

  throw new Error('Cart owner requires either userId or guestToken.');
}

export function listCartItems(
  db: DatabaseSync,
  ctx: TenantContext,
  owner: CartOwner
): CartItemDTO[] {
  const cartId = getOrCreateCartId(db, ctx, owner);
  const rows = db
    .prepare(
      `
      SELECT
        p.slug AS product_slug,
        p.name AS name,
        p.base_price_cents AS base_price_cents,
        p.sale_price_cents AS sale_price_cents,
        v.id AS variant_id,
        v.colorway AS colorway,
        v.color_name AS color_name,
        v.stock AS available_stock,
        ci.quantity AS quantity,
        ci.unit_price_cents AS unit_price_cents
      FROM cart_items ci
      JOIN variants v ON v.id = ci.variant_id
      JOIN products p ON p.id = v.product_id
      WHERE ci.cart_id = ? AND v.tenant_id = ? AND p.tenant_id = ?
      ORDER BY p.name ASC
    `
    )
    .all(cartId, ctx.tenantId, ctx.tenantId) as Array<{
    product_slug: string;
    name: string;
    base_price_cents: number;
    sale_price_cents: number | null;
    variant_id: string;
    colorway: ColorwayId;
    color_name: string;
    available_stock: number;
    quantity: number;
    unit_price_cents: number;
  }>;

  return rows.map((row) => {
    const currentCents = row.sale_price_cents ?? row.base_price_cents;
    const wasPriceCents = row.sale_price_cents !== null ? row.base_price_cents : undefined;
    return {
      key: `${row.product_slug}::${row.colorway}`,
      productId: row.product_slug,
      variantId: row.variant_id,
      name: row.name,
      colorway: row.colorway,
      colorwayName: row.color_name,
      unitPriceCents: currentCents,
      unitPrice: centsToDollars(currentCents),
      wasPriceCents,
      wasPrice: wasPriceCents !== undefined ? centsToDollars(wasPriceCents) : undefined,
      quantity: row.quantity,
      availableStock: row.available_stock,
    };
  });
}

function findTenantVariant(
  db: DatabaseSync,
  ctx: TenantContext,
  productSlug: string,
  colorway: ColorwayId
) {
  return db
    .prepare(
      `
      SELECT v.id AS variant_id, v.stock AS stock, p.base_price_cents, p.sale_price_cents
      FROM variants v
      JOIN products p ON p.id = v.product_id
      WHERE v.tenant_id = ? AND p.tenant_id = ? AND p.slug = ? AND v.colorway = ?
        AND p.deleted_at IS NULL AND p.status = 'active'
    `
    )
    .get(ctx.tenantId, ctx.tenantId, productSlug, colorway) as
    | {
        variant_id: string;
        stock: number;
        base_price_cents: number;
        sale_price_cents: number | null;
      }
    | undefined;
}

export function addCartItem(
  db: DatabaseSync,
  ctx: TenantContext,
  owner: CartOwner,
  input: { productId: string; colorway: ColorwayId; quantity: number }
): CartItemDTO[] {
  const variant = findTenantVariant(db, ctx, input.productId, input.colorway);
  if (!variant) {
    throw new ProductNotFoundError(input.productId, input.colorway);
  }

  const cartId = getOrCreateCartId(db, ctx, owner);
  const existingItem = db
    .prepare(`SELECT id, quantity FROM cart_items WHERE cart_id = ? AND variant_id = ?`)
    .get(cartId, variant.variant_id) as { id: string; quantity: number } | undefined;

  const nextQty = Math.min(10, (existingItem?.quantity ?? 0) + input.quantity);
  if (nextQty > variant.stock) {
    throw new InsufficientStockError(input.productId, input.colorway, variant.stock);
  }

  const unitPriceCents = variant.sale_price_cents ?? variant.base_price_cents;
  if (existingItem) {
    db.prepare(`UPDATE cart_items SET quantity = ?, unit_price_cents = ? WHERE id = ?`).run(
      nextQty,
      unitPriceCents,
      existingItem.id
    );
  } else {
    db.prepare(
      `INSERT INTO cart_items (id, cart_id, variant_id, quantity, unit_price_cents) VALUES (?, ?, ?, ?, ?)`
    ).run(`ci_${crypto.randomUUID().slice(0, 12)}`, cartId, variant.variant_id, nextQty, unitPriceCents);
  }

  db.prepare(`UPDATE carts SET updated_at = datetime('now') WHERE id = ?`).run(cartId);
  return listCartItems(db, ctx, owner);
}

export function updateCartItem(
  db: DatabaseSync,
  ctx: TenantContext,
  owner: CartOwner,
  productId: string,
  colorway: ColorwayId,
  quantity: number
): CartItemDTO[] {
  const variant = findTenantVariant(db, ctx, productId, colorway);
  if (!variant) {
    throw new ProductNotFoundError(productId, colorway);
  }

  const cartId = getOrCreateCartId(db, ctx, owner);
  if (quantity <= 0) {
    db.prepare(`DELETE FROM cart_items WHERE cart_id = ? AND variant_id = ?`).run(
      cartId,
      variant.variant_id
    );
  } else {
    if (quantity > variant.stock) {
      throw new InsufficientStockError(productId, colorway, variant.stock);
    }
    const unitPriceCents = variant.sale_price_cents ?? variant.base_price_cents;
    const existingItem = db
      .prepare(`SELECT id FROM cart_items WHERE cart_id = ? AND variant_id = ?`)
      .get(cartId, variant.variant_id) as { id: string } | undefined;

    if (existingItem) {
      db.prepare(`UPDATE cart_items SET quantity = ?, unit_price_cents = ? WHERE id = ?`).run(
        quantity,
        unitPriceCents,
        existingItem.id
      );
    } else {
      db.prepare(
        `INSERT INTO cart_items (id, cart_id, variant_id, quantity, unit_price_cents) VALUES (?, ?, ?, ?, ?)`
      ).run(`ci_${crypto.randomUUID().slice(0, 12)}`, cartId, variant.variant_id, quantity, unitPriceCents);
    }
  }

  db.prepare(`UPDATE carts SET updated_at = datetime('now') WHERE id = ?`).run(cartId);
  return listCartItems(db, ctx, owner);
}

export function clearCart(db: DatabaseSync, ctx: TenantContext, owner: CartOwner): void {
  if (owner.userId) {
    db.prepare(
      `DELETE FROM cart_items WHERE cart_id IN (SELECT id FROM carts WHERE tenant_id = ? AND user_id = ?)`
    ).run(ctx.tenantId, owner.userId);
  }
  if (owner.guestToken) {
    db.prepare(
      `DELETE FROM cart_items WHERE cart_id IN (SELECT id FROM carts WHERE tenant_id = ? AND guest_token = ?)`
    ).run(ctx.tenantId, owner.guestToken);
  }
}

export function mergeGuestCartToUserCart(
  db: DatabaseSync,
  ctx: TenantContext,
  userId: string,
  guestItems: RequestedOrderItem[],
  guestToken?: string | null
): CartItemDTO[] {
  const userCartId = getOrCreateCartId(db, ctx, { userId });

  const dbGuestLines: RequestedOrderItem[] = [];
  if (guestToken) {
    const rows = db
      .prepare(
        `
        SELECT p.slug AS product_slug, v.colorway AS colorway, ci.quantity AS quantity
        FROM cart_items ci
        JOIN carts c ON c.id = ci.cart_id
        JOIN variants v ON v.id = ci.variant_id
        JOIN products p ON p.id = v.product_id
        WHERE c.tenant_id = ? AND c.guest_token = ?
      `
      )
      .all(ctx.tenantId, guestToken) as Array<{
      product_slug: string;
      colorway: ColorwayId;
      quantity: number;
    }>;
    for (const row of rows) {
      dbGuestLines.push({
        productId: row.product_slug,
        colorway: row.colorway,
        quantity: row.quantity,
      });
    }
  }

  const allIncoming = [...guestItems, ...dbGuestLines];
  const findItem = db.prepare(
    `SELECT id, quantity FROM cart_items WHERE cart_id = ? AND variant_id = ?`
  );

  db.exec('BEGIN IMMEDIATE');
  try {
    for (const guestItem of allIncoming) {
      const variant = findTenantVariant(db, ctx, guestItem.productId, guestItem.colorway);
      if (!variant || variant.stock <= 0) continue;

      const existing = findItem.get(userCartId, variant.variant_id) as
        | { id: string; quantity: number }
        | undefined;
      const combined = Math.min(
        10,
        variant.stock,
        (existing?.quantity ?? 0) + guestItem.quantity
      );
      if (combined <= 0) continue;

      const unitPriceCents = variant.sale_price_cents ?? variant.base_price_cents;
      if (existing) {
        db.prepare(`UPDATE cart_items SET quantity = ?, unit_price_cents = ? WHERE id = ?`).run(
          combined,
          unitPriceCents,
          existing.id
        );
      } else {
        db.prepare(
          `INSERT INTO cart_items (id, cart_id, variant_id, quantity, unit_price_cents) VALUES (?, ?, ?, ?, ?)`
        ).run(
          `ci_${crypto.randomUUID().slice(0, 12)}`,
          userCartId,
          variant.variant_id,
          combined,
          unitPriceCents
        );
      }
    }

    if (guestToken) {
      db.prepare(`DELETE FROM carts WHERE tenant_id = ? AND guest_token = ?`).run(
        ctx.tenantId,
        guestToken
      );
    }

    db.prepare(`UPDATE carts SET updated_at = datetime('now') WHERE id = ?`).run(userCartId);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return listCartItems(db, ctx, { userId });
}

export function createOrderAtomic(
  db: DatabaseSync,
  inputOrCtx: CreateOrderInput | TenantContext,
  maybeInput?: CreateOrderInput
): CreatedOrderResult {
  const ctx: TenantContext =
    'tenantId' in inputOrCtx ? inputOrCtx : SEED_TENANT_CONTEXT;
  const input: CreateOrderInput =
    'tenantId' in inputOrCtx ? (maybeInput as CreateOrderInput) : inputOrCtx;

  const findVariantStmt = db.prepare(`
    SELECT
      v.id AS variant_id,
      v.colorway AS colorway,
      v.color_name AS color_name,
      v.stock AS stock,
      p.slug AS product_slug,
      p.name AS product_name,
      p.base_price_cents AS base_price_cents,
      p.sale_price_cents AS sale_price_cents
    FROM variants v
    JOIN products p ON p.id = v.product_id
    WHERE v.tenant_id = ? AND p.tenant_id = ? AND p.slug = ? AND v.colorway = ?
      AND p.deleted_at IS NULL AND p.status = 'active'
  `);

  const decrementStockStmt = db.prepare(`
    UPDATE variants
    SET stock = stock - ?
    WHERE tenant_id = ? AND id = ? AND stock >= ?
  `);

  const insertOrderStmt = db.prepare(`
    INSERT INTO orders (
      id, tenant_id, user_id, customer_name, email, shipping_address,
      status, payment_mode, subtotal_cents, shipping_cents, total_cents, is_simulated
    ) VALUES (?, ?, ?, ?, ?, ?, 'pending', 'STRIPE_TEST', ?, ?, ?, 0)
  `);

  const insertOrderItemStmt = db.prepare(`
    INSERT INTO order_items (
      id, order_id, variant_id, product_slug, name, color_name, quantity, unit_price_cents
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertOrderEventStmt = db.prepare(`
    INSERT INTO order_events (id, order_id, type, note)
    VALUES (?, ?, ?, ?)
  `);

  db.exec('BEGIN IMMEDIATE');
  try {
    const mergedMap = new Map<string, RequestedOrderItem>();
    for (const rawItem of input.items) {
      const key = `${rawItem.productId}::${rawItem.colorway}`;
      const existing = mergedMap.get(key);
      if (existing) {
        existing.quantity += rawItem.quantity;
      } else {
        mergedMap.set(key, { ...rawItem });
      }
    }

    const resolvedLines: CreatedOrderResult['items'] = [];

    for (const item of mergedMap.values()) {
      const row = findVariantStmt.get(
        ctx.tenantId,
        ctx.tenantId,
        item.productId,
        item.colorway
      ) as
        | {
            variant_id: string;
            colorway: ColorwayId;
            color_name: string;
            stock: number;
            product_slug: string;
            product_name: string;
            base_price_cents: number;
            sale_price_cents: number | null;
          }
        | undefined;

      if (!row) {
        throw new ProductNotFoundError(item.productId, item.colorway);
      }

      if (row.stock < item.quantity) {
        throw new InsufficientStockError(item.productId, item.colorway, row.stock);
      }

      const updateRes = decrementStockStmt.run(
        item.quantity,
        ctx.tenantId,
        row.variant_id,
        item.quantity
      );
      if (updateRes.changes !== 1) {
        throw new InsufficientStockError(item.productId, item.colorway, row.stock);
      }

      const unitPriceCents = row.sale_price_cents ?? row.base_price_cents;
      resolvedLines.push({
        productId: row.product_slug,
        variantId: row.variant_id,
        productName: row.product_name,
        colorway: row.colorway,
        colorwayName: row.color_name,
        unitPriceCents,
        unitPrice: centsToDollars(unitPriceCents),
        quantity: item.quantity,
      });
    }

    const { subtotalCents, shippingCents, totalCents } = calculateAuthoritativeOrderCents(
      resolvedLines
    );
    const orderId = `ord_${crypto.randomUUID().slice(0, 12)}`;

    insertOrderStmt.run(
      orderId,
      ctx.tenantId,
      input.userId ?? null,
      input.fullName,
      input.email.toLowerCase(),
      input.shippingAddress,
      subtotalCents,
      shippingCents,
      totalCents
    );

    for (const line of resolvedLines) {
      insertOrderItemStmt.run(
        `oi_${crypto.randomUUID().slice(0, 12)}`,
        orderId,
        line.variantId,
        line.productId,
        line.productName,
        line.colorwayName,
        line.quantity,
        line.unitPriceCents
      );
    }

    insertOrderEventStmt.run(
      `oe_${crypto.randomUUID().slice(0, 12)}`,
      orderId,
      'order.created',
      'Order created and inventory reserved atomically (status: pending).'
    );

    if (input.userId) {
      db.prepare(
        `DELETE FROM cart_items WHERE cart_id IN (SELECT id FROM carts WHERE tenant_id = ? AND user_id = ?)`
      ).run(ctx.tenantId, input.userId);
    }
    if (input.guestToken) {
      db.prepare(
        `DELETE FROM cart_items WHERE cart_id IN (SELECT id FROM carts WHERE tenant_id = ? AND guest_token = ?)`
      ).run(ctx.tenantId, input.guestToken);
    }

    db.exec('COMMIT');

    return {
      id: orderId,
      tenantId: ctx.tenantId,
      status: 'pending',
      paymentMode: 'STRIPE_TEST',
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

export function attachStripeSessionToOrder(
  db: DatabaseSync,
  ctx: TenantContext,
  orderId: string,
  sessionId: string
): void {
  db.prepare(
    `UPDATE orders SET stripe_session_id = ?, updated_at = datetime('now') WHERE tenant_id = ? AND id = ?`
  ).run(sessionId, ctx.tenantId, orderId);
}

export function processStripeWebhookEvent(
  db: DatabaseSync,
  params: {
    eventId: string;
    orderId: string;
    eventType: string;
    stripePaymentIntent?: string | null;
  }
): { updated: boolean; duplicate: boolean; status: string } {
  db.exec('BEGIN IMMEDIATE');
  try {
    const alreadyProcessed = db
      .prepare(`SELECT id, order_id FROM webhook_events WHERE id = ?`)
      .get(params.eventId) as { id: string; order_id: string } | undefined;

    const existingOrder = db
      .prepare(`SELECT id, status FROM orders WHERE id = ?`)
      .get(params.orderId) as { id: string; status: string } | undefined;

    if (!existingOrder) {
      db.exec('COMMIT');
      return { updated: false, duplicate: false, status: 'not_found' };
    }

    if (alreadyProcessed) {
      db.exec('COMMIT');
      return { updated: false, duplicate: true, status: existingOrder.status };
    }

    db.prepare(
      `INSERT INTO webhook_events (id, provider, order_id, event_type) VALUES (?, 'stripe', ?, ?)`
    ).run(params.eventId, params.orderId, params.eventType);

    if (existingOrder.status === 'paid') {
      db.exec('COMMIT');
      return { updated: false, duplicate: false, status: 'paid' };
    }

    db.prepare(
      `UPDATE orders
       SET status = 'paid',
           stripe_payment_intent = COALESCE(?, stripe_payment_intent),
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(params.stripePaymentIntent ?? null, params.orderId);

    db.prepare(
      `INSERT INTO order_events (id, order_id, type, note) VALUES (?, ?, 'payment.succeeded', ?)`
    ).run(
      `oe_${crypto.randomUUID().slice(0, 12)}`,
      params.orderId,
      `Stripe webhook verified (${params.eventId}).`
    );

    db.exec('COMMIT');
    return { updated: true, duplicate: false, status: 'paid' };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function markOrderPaid(
  db: DatabaseSync,
  orderId: string,
  stripePaymentIntent?: string | null,
  eventId?: string
): { updated: boolean; duplicate?: boolean; status: string } {
  const effectiveEventId =
    eventId ?? `evt_direct_${orderId}_${stripePaymentIntent ?? 'default'}`;
  const res = processStripeWebhookEvent(db, {
    eventId: effectiveEventId,
    orderId,
    eventType: 'checkout.session.completed',
    stripePaymentIntent,
  });
  return {
    updated: res.updated,
    duplicate: res.duplicate,
    status: res.status === 'not_found' ? 'NOT_FOUND' : res.status.toUpperCase(),
  };
}

export function hasAnyAdminUser(db: DatabaseSync): boolean {
  const row = db
    .prepare(`SELECT COUNT(*) AS count FROM users WHERE role = 'admin'`)
    .get() as { count: number };
  return row.count > 0;
}

export function findUserByEmail(db: DatabaseSync, email: string) {
  return db
    .prepare(
      `SELECT id, email, name, password_hash, role, tenant_id FROM users WHERE email = ?`
    )
    .get(email.toLowerCase()) as
    | {
        id: string;
        email: string;
        name: string;
        password_hash: string;
        role: 'customer' | 'demo_admin' | 'admin';
        tenant_id: string | null;
      }
    | undefined;
}

export function findFirstAdminUser(db: DatabaseSync) {
  return db
    .prepare(`SELECT id, email, name, role FROM users WHERE role = 'admin' LIMIT 1`)
    .get() as
    | { id: string; email: string; name: string; role: 'admin' }
    | undefined;
}

export function createUserAccount(
  db: DatabaseSync,
  input: {
    id: string;
    email: string;
    name: string;
    passwordHash: string;
    role: 'customer' | 'admin';
  }
) {
  db.prepare(
    `INSERT INTO users (id, email, name, password_hash, role, tenant_id) VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    input.id,
    input.email.toLowerCase(),
    input.name,
    input.passwordHash,
    input.role,
    SEED_TENANT_ID
  );

  return {
    id: input.id,
    email: input.email.toLowerCase(),
    name: input.name,
    role: input.role,
  };
}

export function createUserSession(
  db: DatabaseSync,
  sessionId: string,
  tokenHash: string,
  userId: string,
  expiresAt: string
): void {
  db.prepare(
    `INSERT INTO sessions (id, token_hash, user_id, expires_at) VALUES (?, ?, ?, ?)`
  ).run(sessionId, tokenHash, userId, expiresAt);
}

export function resolveUserBySessionId(db: DatabaseSync, sessionId: string) {
  const row = db
    .prepare(
      `
      SELECT u.id, u.email, u.name, u.role, s.expires_at
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.id = ?
    `
    )
    .get(sessionId) as
    | {
        id: string;
        email: string;
        name: string;
        role: 'customer' | 'demo_admin' | 'admin';
        expires_at: string;
      }
    | undefined;

  if (!row || new Date(row.expires_at).getTime() <= Date.now()) {
    return null;
  }

  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
  };
}

export function deleteSessionById(db: DatabaseSync, sessionId: string): void {
  db.prepare(`DELETE FROM sessions WHERE id = ?`).run(sessionId);
}

export function listUserOrders(db: DatabaseSync, ctx: TenantContext, userId: string) {
  const orders = db
    .prepare(
      `
      SELECT id, email, customer_name, shipping_address, status, payment_mode,
             stripe_session_id, subtotal_cents, shipping_cents, total_cents, created_at
      FROM orders
      WHERE tenant_id = ? AND user_id = ?
      ORDER BY created_at DESC
    `
    )
    .all(ctx.tenantId, userId) as Array<Record<string, unknown>>;

  const itemStmt = db.prepare(
    `SELECT id, product_slug, name, color_name, unit_price_cents, quantity FROM order_items WHERE order_id = ?`
  );
  const eventStmt = db.prepare(
    `SELECT id, type, note, created_at FROM order_events WHERE order_id = ? ORDER BY created_at ASC`
  );

  return orders.map((ord) => {
    const items = (itemStmt.all(String(ord.id)) as Array<Record<string, unknown>>).map((it) => ({
      id: String(it.id),
      product_id: String(it.product_slug),
      product_name: String(it.name),
      colorway_name: String(it.color_name),
      unitPriceCents: Number(it.unit_price_cents),
      unit_price: centsToDollars(Number(it.unit_price_cents)),
      quantity: Number(it.quantity),
    }));
    const events = (eventStmt.all(String(ord.id)) as Array<Record<string, unknown>>).map((ev) => ({
      id: String(ev.id),
      type: String(ev.type),
      note: String(ev.note),
      createdAt: String(ev.created_at),
    }));
    const subtotalCents = Number(ord.subtotal_cents);
    const shippingCents = Number(ord.shipping_cents);
    const totalCents = Number(ord.total_cents);

    return {
      id: String(ord.id),
      customerEmail: String(ord.email),
      customerName: String(ord.customer_name),
      shippingAddress: String(ord.shipping_address),
      status: String(ord.status),
      paymentMode: String(ord.payment_mode),
      stripeSessionId: ord.stripe_session_id ? String(ord.stripe_session_id) : null,
      subtotalCents,
      shippingCents,
      totalCents,
      subtotal: centsToDollars(subtotalCents),
      shippingFee: centsToDollars(shippingCents),
      total: centsToDollars(totalCents),
      createdAt: String(ord.created_at),
      items,
      events,
    };
  });
}

export function recordApiLog(
  db: DatabaseSync,
  ctx: TenantContext,
  entry: { method: string; path: string; status: number; durationMs: number }
): void {
  const id = `log_${crypto.randomUUID().slice(0, 12)}`;
  db.prepare(
    `INSERT INTO api_logs (id, tenant_id, method, path, status, duration_ms) VALUES (?, ?, ?, ?, ?, ?)`
  ).run(id, ctx.tenantId, entry.method, entry.path, entry.status, entry.durationMs);

  // Retain only the latest 200 ApiLog rows per tenant
  db.prepare(
    `
    DELETE FROM api_logs
    WHERE tenant_id = ?
      AND id NOT IN (
        SELECT id FROM api_logs
        WHERE tenant_id = ?
        ORDER BY created_at DESC, rowid DESC
        LIMIT 200
      )
  `
  ).run(ctx.tenantId, ctx.tenantId);
}

export function listTenantApiLogs(
  db: DatabaseSync,
  ctx: TenantContext,
  limit = 50
): Array<{
  id: string;
  method: string;
  path: string;
  status: number;
  durationMs: number;
  createdAt: string;
}> {
  const capped = Math.max(1, Math.min(200, limit));
  const rows = db
    .prepare(
      `
      SELECT id, method, path, status, duration_ms, created_at
      FROM api_logs
      WHERE tenant_id = ?
      ORDER BY created_at DESC, rowid DESC
      LIMIT ?
    `
    )
    .all(ctx.tenantId, capped) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    method: String(r.method),
    path: String(r.path),
    status: Number(r.status),
    durationMs: Number(r.duration_ms),
    createdAt: String(r.created_at),
  }));
}
