import http from 'node:http';
import { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { createApiApp } from './app';
import { getDb } from './db';
import {
  bulkUpdateDemoStock,
  cleanupExpiredDemoTenants,
  createDemoProduct,
  createDemoTenant,
  DemoNotFoundError,
  getDemoAdminOverview,
  listDemoStorefrontProducts,
  resetDemoTenant,
  resolveDemoTenant,
  restoreDemoProduct,
  simulateDemoCustomerOrder,
  softDeleteDemoProduct,
  updateDemoOrderStatus,
  updateDemoProduct,
} from './demoRepository';
import { sanitizePlainText } from './schemas';

describe('demoRepository tenant isolation, quotas, and cleanup', () => {
  it('isolates visitor tenants from each other and from the global catalog', () => {
    const db = getDb(':memory:');
    const a = createDemoTenant(db);
    const b = createDemoTenant(db);

    // Tenant A creates a product (with XSS attempt sanitized) and updates flagship price
    const created = createDemoProduct(db, a.context, {
      name: '<script>alert(1)</script>ORBIA Planar',
      collectionTag: 'Premium Sound',
      oneLiner: 'Studio planar reference headphones.',
      price: 599,
      wasPrice: 649,
      batteryHours: '34 hours',
      ancSpec: 'Passive -24 dB',
      weightGrams: '275 g',
      driverSpec: '50mm planar',
      variantStyle: 'studio',
      defaultColorway: 'midnight',
      initialStock: 9,
    });
    expect(created.name).toBe('alert(1)ORBIA Planar');

    updateDemoProduct(db, a.context, 'orbia-one', { price: 299 });
    bulkUpdateDemoStock(db, a.context, [
      { variantId: 'orbia-one__midnight', stock: 42 },
      { variantId: 'orbia-one__sky', stock: 18 },
    ]);

    const overviewA = getDemoAdminOverview(db, a.context, '30d');
    const overviewB = getDemoAdminOverview(db, b.context, '30d');

    expect(overviewA.products.length).toBe(5);
    expect(overviewA.products.find((p) => p.id === 'orbia-one')?.price).toBe(299);
    expect(
      overviewA.products
        .find((p) => p.id === 'orbia-one')
        ?.variants.find((v) => v.colorway === 'midnight')?.stock
    ).toBe(42);

    // Tenant B remains completely untouched
    expect(overviewB.products.length).toBe(4);
    expect(overviewB.products.find((p) => p.id === 'orbia-one')?.price).toBe(349);
    expect(overviewB.orders.length).toBe(30);

    // Tenant B cannot mutate Tenant A's newly created product or variants
    expect(() =>
      updateDemoProduct(db, b.context, created.id, { price: 1 })
    ).toThrow(DemoNotFoundError);

    expect(() =>
      bulkUpdateDemoStock(db, b.context, [{ variantId: `${created.id}__midnight`, stock: 99 }])
    ).toThrow(DemoNotFoundError);

    // Real seed tenant row in unified products table remains untouched ($399 base, $349 sale)
    const realRow = db
      .prepare(`SELECT base_price_cents, sale_price_cents FROM products WHERE tenant_id = 'seed' AND slug = 'orbia-one'`)
      .get() as { base_price_cents: number; sale_price_cents: number | null };
    expect(realRow.base_price_cents).toBe(39900);
    expect(realRow.sale_price_cents).toBe(34900);

    // Soft delete & restore in Tenant A
    softDeleteDemoProduct(db, a.context, created.id);
    expect(listDemoStorefrontProducts(db, a.context).some((p) => p.id === created.id)).toBe(false);
    restoreDemoProduct(db, a.context, created.id);
    expect(listDemoStorefrontProducts(db, a.context).some((p) => p.id === created.id)).toBe(true);

    // Archive / unarchive hides from storefront and restores seamlessly
    updateDemoProduct(db, a.context, created.id, { archived: true });
    expect(listDemoStorefrontProducts(db, a.context).some((p) => p.id === created.id)).toBe(false);
    updateDemoProduct(db, a.context, created.id, { archived: false });
    expect(listDemoStorefrontProducts(db, a.context).some((p) => p.id === created.id)).toBe(true);

    // Seeded tenant starts with 25 synthetic @demo.orbia.example customers and 30 orders
    expect(overviewB.customers.length).toBe(25);
    expect(overviewB.customers.every((c) => c.email.endsWith('@demo.orbia.example'))).toBe(true);
    expect(overviewB.orders.length).toBe(30);

    db.close();
  });

  it('restores seed on reset and sweeps expired tenants via 24h cleanup job', () => {
    const db = getDb(':memory:');
    const a = createDemoTenant(db);
    const b = createDemoTenant(db);

    updateDemoProduct(db, a.context, 'orbia-one', { price: 199 });
    const sim = simulateDemoCustomerOrder(db, a.context, {
      productId: 'orbia-one',
      colorway: 'midnight',
      quantity: 1,
    });
    expect(sim.order.isSimulated).toBe(true);
    expect(sim.emailPreview.simulatedNote).toContain('disabled in demo mode');

    const statusUpdate = updateDemoOrderStatus(db, a.context, sim.order.id, 'packed');
    expect(statusUpdate.order.status).toBe('packed');
    expect(statusUpdate.order.timeline.length).toBe(2);

    // Instant reset restores Tenant A back to seed
    resetDemoTenant(db, a.context);
    const resetOverview = getDemoAdminOverview(db, a.context, '30d');
    expect(resetOverview.products.length).toBe(4);
    expect(resetOverview.products.find((p) => p.id === 'orbia-one')?.price).toBe(349);
    expect(resetOverview.orders.length).toBe(30);

    // Backdate Tenant A past 24h TTL and run cleanup
    db.prepare(`UPDATE tenants SET expires_at = datetime('now', '-2 hours') WHERE id = ?`).run(
      a.context.tenantId
    );
    const swept = cleanupExpiredDemoTenants(db);
    expect(swept).toBe(1);
    expect(resolveDemoTenant(db, a.context.tenantId)).toBeNull();
    expect(resolveDemoTenant(db, b.context.tenantId)).not.toBeNull();

    const orphanOrders = db
      .prepare(`SELECT COUNT(*) AS count FROM orders WHERE tenant_id = ?`)
      .get(a.context.tenantId) as { count: number };
    expect(orphanOrders.count).toBe(0);

    expect(sanitizePlainText('<b>Hello</b>\u0000 World')).toBe('Hello World');
    db.close();
  });
});

describe('Demo Admin HTTP end-to-end flow', () => {
  it('auto-provisions cookie, scopes storefront catalog, bulk-updates stock, simulates order, records ApiLogs, and resets', async () => {
    const db = getDb(':memory:');
    const app = createApiApp(db);
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

    const { port } = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      // 1. Visitor creates zero-friction session via POST /api/demo/start in < 1.5s
      const startMs = Date.now();
      const sessRes = await fetch(`${baseUrl}/api/demo/start`, {
        method: 'POST',
        headers: { 'X-Requested-With': 'orbia-client' },
      });
      const elapsedMs = Date.now() - startMs;
      expect(sessRes.status).toBe(200);
      expect(elapsedMs).toBeLessThan(1500);
      const setCookie = sessRes.headers.get('set-cookie') ?? '';
      expect(setCookie).toContain('orbia_demo_session=');
      const cookiePair = setCookie.split(';')[0];

      // Prime tenant catalog cache (MISS -> HIT)
      const primeMiss = await fetch(`${baseUrl}/api/products`, {
        headers: { Cookie: cookiePair },
      });
      expect(primeMiss.headers.get('x-cache')).toBe('MISS');
      const primeHit = await fetch(`${baseUrl}/api/products`, {
        headers: { Cookie: cookiePair },
      });
      expect(primeHit.headers.get('x-cache')).toBe('HIT');

      // 2. Edit product price in Visitor A's sandbox (immediately revalidates products:${tenantId} tag)
      const patchRes = await fetch(`${baseUrl}/api/admin/products/orbia-one`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'orbia-client',
          Cookie: cookiePair,
        },
        body: JSON.stringify({ price: 289 }),
      });
      expect(patchRes.status).toBe(200);

      // 3. Storefront WITH Visitor A's cookie reflects $289 (cache revalidated -> MISS); WITHOUT cookie remains $349
      const scopedStoreRes = await fetch(`${baseUrl}/api/products`, {
        headers: { Cookie: cookiePair },
      });
      expect(scopedStoreRes.headers.get('x-cache')).toBe('MISS');
      const scopedStore = (await scopedStoreRes.json()) as {
        data: { demoMode: boolean; products: Array<{ id: string; price: number }> };
        requestId: string;
      };
      expect(scopedStore.requestId).toBeTruthy();
      expect(scopedStore.data.demoMode).toBe(true);
      expect(scopedStore.data.products.find((p) => p.id === 'orbia-one')?.price).toBe(289);

      const globalStore = (await fetch(`${baseUrl}/api/products`).then((r) => r.json())) as {
        data: { demoMode: boolean; products: Array<{ id: string; price: number }> };
        requestId: string;
      };
      expect(globalStore.data.demoMode).toBe(false);
      expect(globalStore.data.products.find((p) => p.id === 'orbia-one')?.price).toBe(349);

      // 4. Bulk stock endpoint works cleanly via PATCH /api/admin/inventory
      const bulkRes = await fetch(`${baseUrl}/api/admin/inventory`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'orbia-client',
          Cookie: cookiePair,
        },
        body: JSON.stringify({
          updates: [{ variantId: 'orbia-one__sky', stock: 25 }],
        }),
      });
      expect(bulkRes.status).toBe(200);

      // 5. Simulate customer order via POST /api/admin/simulate-order decrements stock & returns email preview
      const simRes = await fetch(`${baseUrl}/api/admin/simulate-order`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'orbia-client',
          Cookie: cookiePair,
        },
        body: JSON.stringify({ productId: 'orbia-one', colorway: 'sky', quantity: 2 }),
      });
      expect(simRes.status).toBe(201);
      const simData = (await simRes.json()) as {
        data: {
          order: { id: string; status: string };
          emailPreview: { subject: string };
        };
      };
      expect(simData.data.order.status).toBe('paid');
      expect(simData.data.emailPreview.subject).toContain(simData.data.order.id);

      // 6. GET /api/admin/stats includes captured tenant API request logs
      const overviewRes = (await fetch(`${baseUrl}/api/admin/stats`, {
        headers: { Cookie: cookiePair },
      }).then((r) => r.json())) as {
        data: { apiLogs: Array<{ method: string; path: string; status: number }> };
      };
      expect(overviewRes.data.apiLogs.length).toBeGreaterThan(0);

      // 7. POST /api/demo/reset restores $349 for Visitor A
      const resetRes = await fetch(`${baseUrl}/api/demo/reset`, {
        method: 'POST',
        headers: {
          'X-Requested-With': 'orbia-client',
          Cookie: cookiePair,
        },
      });
      expect(resetRes.status).toBe(200);
      const resetJson = (await resetRes.json()) as {
        data: { products: Array<{ id: string; price: number }> };
      };
      expect(resetJson.data.products.find((p) => p.id === 'orbia-one')?.price).toBe(349);

      // 8. Cron cleanup endpoint executes cleanly
      const cronRes = (await fetch(`${baseUrl}/api/cron/cleanup-demos`, {
        method: 'POST',
        headers: { 'X-Requested-With': 'orbia-client' },
      }).then((r) => r.json())) as { data: { deletedTenants: number } };
      expect(typeof cronRes.data.deletedTenants).toBe('number');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      db.close();
    }
  });
});

