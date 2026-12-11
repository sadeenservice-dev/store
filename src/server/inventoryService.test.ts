import crypto from 'node:crypto';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { createApiApp } from './app';
import { getDb } from './db';
import { resetServerEnvCacheForTests, validateEnv } from './env';
import {
  addCartItem,
  calculateAuthoritativeOrderCents,
  calculateAuthoritativeOrderTotals,
  createOrderAtomic,
  InsufficientStockError,
  listTenantApiLogs,
  markOrderPaid,
  mergeGuestCartToUserCart,
  processStripeWebhookEvent,
  recordApiLog,
  SEED_TENANT_CONTEXT,
} from './inventoryService';
import { checkoutSchema } from './schemas';
import {
  hashPassword,
  resolveSafeSourcePath,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from './security';
import { verifyStripeWebhookPayload } from './stripeService';

describe('inventoryService atomic transactions & pricing', () => {
  it('computes authoritative order totals in integer cents and ignores client-supplied prices', () => {
    const centsUnder = calculateAuthoritativeOrderCents([
      { unitPriceCents: 24900, quantity: 1 },
    ]);
    expect(centsUnder).toEqual({
      subtotalCents: 24900,
      shippingCents: 1200,
      totalCents: 26100,
    });

    const under = calculateAuthoritativeOrderTotals([{ unitPrice: 249, quantity: 1 }]);
    expect(under).toEqual({ subtotal: 249, shippingFee: 12, total: 261 });

    const over = calculateAuthoritativeOrderTotals([{ unitPrice: 349, quantity: 1 }]);
    expect(over).toEqual({ subtotal: 349, shippingFee: 0, total: 349 });

    const db = getDb(':memory:');
    // Even if a client payload includes tampered price/total properties, server recalculates from DB cents
    const order = createOrderAtomic(db, SEED_TENANT_CONTEXT, {
      fullName: 'Tamper Attempt',
      email: 'tamper@orbia.concept',
      shippingAddress: '100 Main St, Portland, OR',
      items: [
        {
          productId: 'orbia-one',
          colorway: 'midnight',
          quantity: 2,
          ...({ unitPriceCents: 100, price: 1 } as Record<string, unknown>),
        },
      ],
    });
    expect(order.subtotalCents).toBe(69800);
    expect(order.shippingCents).toBe(0);
    expect(order.totalCents).toBe(69800);
    db.close();
  });

  it('prevents two concurrent buyers from claiming the last remaining unit (repository + HTTP race)', async () => {
    const db = getDb(':memory:');
    db.prepare(
      `UPDATE variants SET stock = 1 WHERE tenant_id = 'seed' AND product_id = 'seed__orbia-one' AND colorway = 'sky'`
    ).run();

    const firstOrder = createOrderAtomic(db, SEED_TENANT_CONTEXT, {
      fullName: 'Buyer One',
      email: 'one@orbia.concept',
      shippingAddress: '100 Main St, Portland, OR',
      items: [{ productId: 'orbia-one', colorway: 'sky', quantity: 1 }],
    });

    expect(firstOrder.status).toBe('pending');
    expect(firstOrder.total).toBe(349);
    expect(firstOrder.totalCents).toBe(34900);

    expect(() =>
      createOrderAtomic(db, SEED_TENANT_CONTEXT, {
        fullName: 'Buyer Two',
        email: 'two@orbia.concept',
        shippingAddress: '200 Pine St, Seattle, WA',
        items: [{ productId: 'orbia-one', colorway: 'sky', quantity: 1 }],
      })
    ).toThrow(InsufficientStockError);

    // Reset stock to 1 and race two simultaneous HTTP POST /api/checkout requests
    db.prepare(
      `UPDATE variants SET stock = 1 WHERE tenant_id = 'seed' AND product_id = 'seed__orbia-one' AND colorway = 'sky'`
    ).run();

    const app = createApiApp(db);
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const makeCheckout = (buyerIdx: number) =>
        fetch(`${baseUrl}/api/checkout`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'orbia-client',
          },
          body: JSON.stringify({
            fullName: `Concurrent Buyer ${buyerIdx}`,
            email: `buyer${buyerIdx}@orbia.concept`,
            shippingAddress: `${buyerIdx}00 Acoustic Way, Portland, OR`,
            items: [{ productId: 'orbia-one', colorway: 'sky', quantity: 1 }],
          }),
        });

      const [resA, resB] = await Promise.all([makeCheckout(1), makeCheckout(2)]);
      const statuses = [resA.status, resB.status].sort();
      expect(statuses).toEqual([201, 409]);

      const row = db
        .prepare(
          `SELECT stock FROM variants WHERE tenant_id = 'seed' AND product_id = 'seed__orbia-one' AND colorway = 'sky'`
        )
        .get() as { stock: number };
      expect(row.stock).toBe(0);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      db.close();
    }
  });

  it('verifies Stripe HMAC webhook signatures and idempotently marks orders paid', () => {
    const db = getDb(':memory:');
    const order = createOrderAtomic(db, SEED_TENANT_CONTEXT, {
      fullName: 'Listener',
      email: 'listener@orbia.concept',
      shippingAddress: '45 Oak Ave, Austin, TX',
      items: [{ productId: 'orbia-air', colorway: 'sage', quantity: 1 }],
    });

    expect(order.shippingFee).toBe(12);
    expect(order.total).toBe(261);

    // Test real HMAC-SHA256 Stripe-Signature verification when secret is present
    const prevSecret = process.env.STRIPE_WEBHOOK_SECRET;
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_unit_test_secret_123456';
    resetServerEnvCacheForTests();
    try {
      const payloadObj = {
        id: 'evt_hmac_001',
        type: 'checkout.session.completed',
        data: {
          object: {
            metadata: { orderId: order.id },
            payment_intent: 'pi_hmac_001',
          },
        },
      };
      const rawBody = JSON.stringify(payloadObj);
      const ts = Math.floor(Date.now() / 1000);
      const sig = crypto
        .createHmac('sha256', process.env.STRIPE_WEBHOOK_SECRET)
        .update(`${ts}.${rawBody}`, 'utf8')
        .digest('hex');

      const verified = verifyStripeWebhookPayload({
        rawBody,
        signatureHeader: `t=${ts},v1=${sig}`,
        parsedBody: payloadObj,
      });
      expect(verified.mode).toBe('stripe_signature');
      expect(verified.eventId).toBe('evt_hmac_001');
      expect(verified.orderId).toBe(order.id);

      expect(() =>
        verifyStripeWebhookPayload({
          rawBody,
          signatureHeader: `t=${ts},v1=deadbeef`,
          parsedBody: payloadObj,
        })
      ).toThrow(/No signatures found matching the expected signature/i);
    } finally {
      if (prevSecret === undefined) {
        delete process.env.STRIPE_WEBHOOK_SECRET;
      } else {
        process.env.STRIPE_WEBHOOK_SECRET = prevSecret;
      }
      resetServerEnvCacheForTests();
    }

    const firstWebhook = processStripeWebhookEvent(db, {
      eventId: 'evt_test_001',
      orderId: order.id,
      eventType: 'checkout.session.completed',
      stripePaymentIntent: 'pi_test_123',
    });
    expect(firstWebhook).toEqual({ updated: true, duplicate: false, status: 'paid' });

    const duplicateWebhook = processStripeWebhookEvent(db, {
      eventId: 'evt_test_001',
      orderId: order.id,
      eventType: 'checkout.session.completed',
      stripePaymentIntent: 'pi_test_123',
    });
    expect(duplicateWebhook).toEqual({ updated: false, duplicate: true, status: 'paid' });

    const order2 = createOrderAtomic(db, SEED_TENANT_CONTEXT, {
      fullName: 'Listener Two',
      email: 'listener2@orbia.concept',
      shippingAddress: '88 Oak Ave, Austin, TX',
      items: [{ productId: 'orbia-air', colorway: 'sky', quantity: 1 }],
    });
    const first = markOrderPaid(db, order2.id, 'pi_test_456', 'evt_direct_2');
    expect(first).toEqual({ updated: true, duplicate: false, status: 'PAID' });

    const second = markOrderPaid(db, order2.id, 'pi_test_456', 'evt_direct_2');
    expect(second).toEqual({ updated: false, duplicate: true, status: 'PAID' });

    db.close();
  });

  it('persists guest carts, sums and caps quantities at available stock on login merge, and caps api_logs at 200', async () => {
    const db = getDb(':memory:');

    // Direct cart merge test proving quantities sum and cap at available stock
    db.prepare(
      `UPDATE variants SET stock = 3 WHERE tenant_id = 'seed' AND product_id = 'seed__orbia-one' AND colorway = 'midnight'`
    ).run();
    db.prepare(
      `INSERT INTO users (id, email, name, password_hash, role, tenant_id) VALUES ('usr_cap', 'cap@orbia.concept', 'Cap Tester', 'hash', 'customer', 'seed')`
    ).run();
    addCartItem(
      db,
      SEED_TENANT_CONTEXT,
      { userId: 'usr_cap' },
      { productId: 'orbia-one', colorway: 'midnight', quantity: 2 }
    );
    const merged = mergeGuestCartToUserCart(db, SEED_TENANT_CONTEXT, 'usr_cap', [
      { productId: 'orbia-one', colorway: 'midnight', quantity: 2 },
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0].quantity).toBe(3); // 2 + 2 = 4 capped at available stock (3)

    for (let i = 0; i < 210; i++) {
      recordApiLog(db, SEED_TENANT_CONTEXT, {
        method: 'GET',
        path: `/api/products/${i}`,
        status: 200,
        durationMs: 2,
      });
    }
    const logs = listTenantApiLogs(db, SEED_TENANT_CONTEXT, 250);
    expect(logs.length).toBe(200);

    const app = createApiApp(db);
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      // Verify cursor pagination and tag-based caching (X-Cache-Tag: products:seed, MISS -> HIT)
      const page1Res = await fetch(`${baseUrl}/api/products?limit=2`);
      expect(page1Res.headers.get('x-cache-tag')).toBe('products:seed');
      expect(page1Res.headers.get('x-cache')).toBe('MISS');
      const page1 = (await page1Res.json()) as {
        data: { products: Array<{ slug: string }>; nextCursor: string | null };
      };
      expect(page1.data.products).toHaveLength(2);
      expect(page1.data.nextCursor).toBeTruthy();

      const page1Hit = await fetch(`${baseUrl}/api/products?limit=2`);
      expect(page1Hit.headers.get('x-cache')).toBe('HIT');

      const page2Res = await fetch(
        `${baseUrl}/api/products?limit=2&cursor=${encodeURIComponent(page1.data.nextCursor!)}`
      );
      const page2 = (await page2Res.json()) as {
        data: { products: Array<{ slug: string }> };
      };
      expect(page2.data.products.length).toBeGreaterThanOrEqual(1);

      const addRes = await fetch(`${baseUrl}/api/cart/items`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'orbia-client',
        },
        body: JSON.stringify({ productId: 'orbia-air', colorway: 'sage', quantity: 1 }),
      });
      expect(addRes.status).toBe(200);
      const guestCookie = (addRes.headers.get('set-cookie') ?? '').split(';')[0];
      expect(guestCookie).toContain('orbia_guest_cart=');

      const regRes = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'orbia-client',
        },
        body: JSON.stringify({
          name: 'Alex Rivera',
          email: 'alex.merge@orbia.concept',
          password: 'StrongPassword123',
        }),
      });
      expect(regRes.status).toBe(201);
      const authCookie = (regRes.headers.get('set-cookie') ?? '').split(';')[0];

      const mergeRes = await fetch(`${baseUrl}/api/cart/merge`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'orbia-client',
          Cookie: `${guestCookie}; ${authCookie}`,
        },
        body: JSON.stringify({ items: [] }),
      });
      expect(mergeRes.status).toBe(200);
      const mergeBody = (await mergeRes.json()) as {
        data: { items: Array<{ productId: string; quantity: number }> };
        requestId: string;
      };
      expect(mergeBody.requestId).toBeTruthy();
      expect(mergeBody.data.items).toHaveLength(1);
      expect(mergeBody.data.items[0].productId).toBe('orbia-air');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      db.close();
    }
  });
});

describe('security, env & Zod validation guards', () => {
  it('validates environment variables cleanly and rejects invalid production config', () => {
    resetServerEnvCacheForTests();
    const ok = validateEnv({ NODE_ENV: 'test', PORT: '3000' } as NodeJS.ProcessEnv);
    expect(ok.PORT).toBe(3000);
    expect(ok.EFFECTIVE_SESSION_SECRET.length).toBeGreaterThanOrEqual(24);

    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        ENFORCE_ENV: 'true',
        SESSION_SECRET: 'short',
      } as NodeJS.ProcessEnv)
    ).toThrow(/SESSION_SECRET/i);
  });

  it('rejects invalid checkout payloads with Zod', () => {
    const bad = checkoutSchema.safeParse({
      fullName: 'A',
      email: 'invalid',
      shippingAddress: '123',
      items: [],
    });
    expect(bad.success).toBe(false);
  });

  it('verifies salted scrypt passwords and rejects tampered HMAC session cookies', () => {
    const hash = hashPassword('AcousticSilence!2026');
    expect(verifyPassword('AcousticSilence!2026', hash)).toBe(true);
    expect(verifyPassword('WrongPassword', hash)).toBe(false);

    const signed = signSessionToken('sess_12345');
    expect(verifySessionToken(signed)).toBe('sess_12345');
    expect(verifySessionToken(`${signed}tamper`)).toBeNull();
  });

  it('blocks directory traversal on the source viewer allowlist', () => {
    const valid = resolveSafeSourcePath(process.cwd(), 'src/server/inventoryService.ts');
    expect(valid).toBeTruthy();

    expect(resolveSafeSourcePath(process.cwd(), '../../.env')).toBeNull();
    expect(resolveSafeSourcePath(process.cwd(), 'package.json')).toBeNull();
  });
});
