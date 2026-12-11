import crypto from 'node:crypto';
import fs from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import express, { type NextFunction, type Request, type Response } from 'express';
import type { ColorwayId } from '../data/catalog.ts';
import { SEED_TENANT_ID } from './db.ts';
import {
  asDemoTenantContext,
  bulkUpdateDemoStock,
  cleanupExpiredDemoTenants,
  createDemoProduct,
  createDemoStorefrontOrderAtomic,
  createDemoTenant,
  DemoLimitError,
  DemoNotFoundError,
  duplicateDemoProduct,
  getDemoAdminOverview,
  getDemoOrderDetail,
  markDemoTourCompleted,
  listTenantOrders,
  resetDemoTenant,
  resolveDemoTenant,
  restoreDemoProduct,
  simulateDemoCustomerOrder,
  softDeleteDemoProduct,
  updateDemoOrderStatus,
  updateDemoProduct,
  updateDemoVariantStock,
} from './demoRepository.ts';
import {
  getCatalogCacheTag,
  getCachedCatalogByTag,
  revalidateTenantCatalog,
  setCachedCatalogByTag,
} from './catalogCache.ts';
import { getServerEnv } from './env.ts';
import {
  addCartItem,
  attachStripeSessionToOrder,
  checkDatabaseHealth,
  clearCart,
  ConflictError,
  createOrderAtomic,
  createUserAccount,
  createUserSession,
  deleteSessionById,
  findFirstAdminUser,
  findUserByEmail,
  getCatalogProductBySlug,
  hasAnyAdminUser,
  InsufficientStockError,
  listCartItems,
  listCatalogProducts,
  listUserOrders,
  mergeGuestCartToUserCart,
  NotFoundError,
  processStripeWebhookEvent,
  ProductNotFoundError,
  recordApiLog,
  resolveUserBySessionId,
  SEED_TENANT_CONTEXT,
  TenantContext,
  updateCartItem,
} from './inventoryService.ts';
import { createRateLimiter, getRateLimiterBackend } from './rateLimit.ts';
import {
  adminBootstrapSchema,
  adminCreateProductSchema,
  adminInventoryPatchSchema,
  adminOrdersQuerySchema,
  adminPasscodeLoginSchema,
  adminUpdateOrderSchema,
  adminUpdateProductSchema,
  adminUpdateStockSchema,
  cartDeleteSchema,
  cartLineSchema,
  cartMergeSchema,
  cartUpdateSchema,
  checkoutSchema,
  demoBulkStockSchema,
  demoCreateProductSchema,
  demoOrderStatusUpdateSchema,
  demoSimulateOrderSchema,
  demoUpdateProductSchema,
  loginSchema,
  productsQuerySchema,
  registerSchema,
  zodFieldErrors,
} from './schemas.ts';
import {
  clearDemoSessionCookie,
  clearGuestCartCookie,
  clearSessionCookie,
  csrfGuardMiddleware,
  extractDemoSessionTokenFromRequest,
  extractGuestCartTokenFromRequest,
  extractSessionTokenFromRequest,
  hashPassword,
  hashToken,
  resolveSafeSourcePath,
  securityHeadersMiddleware,
  setDemoSessionCookie,
  setGuestCartCookie,
  setSessionCookie,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from './security.ts';
import { createTestCheckoutSession, verifyStripeWebhookPayload } from './stripeService.ts';

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: 'customer' | 'admin';
}

interface ResolvedDemoSession {
  context: TenantContext;
  expiresAt: string;
  tourCompleted: boolean;
}

interface RequestWithAuth extends Request {
  requestId?: string;
  user?: AuthenticatedUser | null;
  demoTenant?: ResolvedDemoSession | null;
  guestToken?: string | null;
  rawBody?: Buffer;
}

const SERVER_STARTED_AT = Date.now();

function getRequestId(req: RequestWithAuth): string {
  return req.requestId ?? 'unknown';
}

function sendOk<T>(req: RequestWithAuth, res: Response, data: T, status = 200): void {
  res.status(status).json({
    data,
    requestId: getRequestId(req),
  });
}

function sendErr(
  req: RequestWithAuth,
  res: Response,
  status: number,
  code: string,
  message: string,
  fields?: Record<string, string[]>
): void {
  res.status(status).json({
    error: {
      code,
      message,
      ...(fields ? { fields } : {}),
    },
    requestId: getRequestId(req),
  });
}

function createSessionForUser(
  req: Request,
  res: Response,
  db: DatabaseSync,
  userId: string
): void {
  const sessionId = `sess_${crypto.randomUUID()}`;
  const signed = signSessionToken(sessionId);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  createUserSession(db, sessionId, hashToken(signed), userId, expiresAt);
  setSessionCookie(req, res, signed);
}

export function createApiApp(db: DatabaseSync) {
  const env = getServerEnv();
  const app = express();
  app.set('trust proxy', 1);
  app.use(securityHeadersMiddleware);

  // Request ID, structured JSON request logging, and per-tenant ApiLog persistence
  app.use('/api', (req: RequestWithAuth, res: Response, next: NextFunction) => {
    const requestId = crypto.randomUUID();
    const started = Date.now();
    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);

    res.on('finish', () => {
      const durationMs = Math.max(1, Date.now() - started);
      const cleanPath = req.originalUrl.split('?')[0] || req.path;
      const ctx = req.demoTenant?.context ?? SEED_TENANT_CONTEXT;

      if (env.NODE_ENV !== 'test') {
        console.info(
          JSON.stringify({
            level: 'info',
            requestId,
            method: req.method,
            path: cleanPath,
            status: res.statusCode,
            durationMs,
            tenantId: ctx.tenantId,
          })
        );
      }

      if (!cleanPath.startsWith('/api/source') && cleanPath !== '/api/health') {
        try {
          recordApiLog(db, ctx, {
            method: req.method,
            path: cleanPath,
            status: res.statusCode,
            durationMs,
          });
        } catch {
          // Ignore logging failure if test DB is already closed
        }
      }
    });

    next();
  });

  app.use(
    express.json({
      limit: '256kb',
      verify: (req, _res, buf) => {
        (req as RequestWithAuth).rawBody = buf;
      },
    })
  );

  app.use('/api', csrfGuardMiddleware);

  // Attach authenticated user, demo tenant, and signed guest cart token
  app.use('/api', (req: RequestWithAuth, _res: Response, next: NextFunction) => {
    const rawUserToken = extractSessionTokenFromRequest(req);
    if (rawUserToken) {
      const sessionId = verifySessionToken(rawUserToken);
      if (sessionId) {
        const resolved = resolveUserBySessionId(db, sessionId);
        if (resolved && (resolved.role === 'customer' || resolved.role === 'admin')) {
          req.user = {
            id: resolved.id,
            email: resolved.email,
            name: resolved.name,
            role: resolved.role,
          };
        } else {
          req.user = null;
        }
      } else {
        req.user = null;
      }
    } else {
      req.user = null;
    }

    const rawDemoToken = extractDemoSessionTokenFromRequest(req);
    if (rawDemoToken) {
      const tenantId = verifySessionToken(rawDemoToken);
      req.demoTenant = tenantId ? resolveDemoTenant(db, tenantId) : null;
    } else {
      req.demoTenant = null;
    }

    req.guestToken = extractGuestCartTokenFromRequest(req);
    next();
  });

  const authRateLimit = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 15,
    name: 'auth',
  });
  const checkoutRateLimit = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 12,
    name: 'checkout',
  });
  const demoStartRateLimit = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 10,
    name: 'demo-start',
  });
  const adminWriteRateLimit = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 120,
    name: 'admin-write',
    keyExtractor: (req) =>
      (req as RequestWithAuth).demoTenant?.context.tenantId ??
      (req as RequestWithAuth).user?.id ??
      'anon',
  });
  const readRateLimit = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 180,
    name: 'read',
  });

  function ensureDemoSession(req: RequestWithAuth, res: Response): ResolvedDemoSession {
    if (req.demoTenant) {
      const existingSigned = signSessionToken(req.demoTenant.context.tenantId);
      res.setHeader('X-Orbia-Demo-Token', existingSigned);
      return req.demoTenant;
    }
    const created = createDemoTenant(db);
    const signed = signSessionToken(created.context.tenantId);
    setDemoSessionCookie(req, res, signed);
    res.setHeader('X-Orbia-Demo-Token', signed);
    req.demoTenant = created;
    return created;
  }

  function resolveCartOwner(
    req: RequestWithAuth,
    res: Response,
    createGuestIfMissing: boolean
  ): { ctx: TenantContext; userId?: string; guestToken?: string } {
    const ctx = req.demoTenant?.context ?? SEED_TENANT_CONTEXT;
    if (req.user) {
      return { ctx, userId: req.user.id };
    }
    let guestToken = req.guestToken ?? undefined;
    if (!guestToken && createGuestIfMissing) {
      guestToken = `gst_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
      req.guestToken = guestToken;
      setGuestCartCookie(req, res, guestToken);
    }
    return { ctx, guestToken };
  }

  function requireAuth(req: RequestWithAuth, res: Response): AuthenticatedUser | null {
    if (!req.user) {
      sendErr(req, res, 401, 'UNAUTHORIZED', 'Authentication required. Please sign in first.');
      return null;
    }
    return req.user;
  }

  function requireAdminContext(req: RequestWithAuth, res: Response): TenantContext | null {
    if (req.demoTenant) {
      return req.demoTenant.context;
    }
    if (req.headers['x-orbia-demo-mode'] === '1' || req.query.demo === '1') {
      return ensureDemoSession(req, res).context;
    }
    if (!req.user) {
      sendErr(req, res, 401, 'UNAUTHORIZED', 'Administrator authentication required.');
      return null;
    }
    if (req.user.role !== 'admin') {
      sendErr(req, res, 403, 'FORBIDDEN', 'Administrator privileges are required.');
      return null;
    }
    return asDemoTenantContext(SEED_TENANT_ID);
  }

  // Health & Readiness
  app.get('/api/health', (_req: RequestWithAuth, res) => {
    const req = _req;
    const dbOk = checkDatabaseHealth(db);
    if (!dbOk) {
      sendErr(req, res, 503, 'DB_UNHEALTHY', 'Database health probe failed.');
      return;
    }
    sendOk(req, res, {
      ok: true,
      database: 'sqlite',
      stripeMode: env.STRIPE_SECRET_KEY ? 'stripe_test_api' : 'simulated_test_mode',
      rateLimiter: getRateLimiterBackend(),
      uptimeMs: Date.now() - SERVER_STARTED_AT,
      timestamp: new Date().toISOString(),
    });
  });

  // Catalog Reads (tenant-scoped when demo sandbox active, global seed otherwise)
  app.get('/api/products', readRateLimit, (req: RequestWithAuth, res) => {
    const parsed = productsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      sendErr(
        req,
        res,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message || 'Invalid product query parameters.',
        zodFieldErrors(parsed.error.issues)
      );
      return;
    }

    const demoMode = Boolean(req.demoTenant) && parsed.data.global !== '1';
    const ctx = demoMode && req.demoTenant ? req.demoTenant.context : SEED_TENANT_CONTEXT;
    const cacheTag = getCatalogCacheTag(ctx.tenantId);
    const cacheKey = `${parsed.data.category ?? 'all'}:${parsed.data.cursor ?? ''}:${parsed.data.limit ?? 'all'}`;

    res.setHeader(
      'Cache-Control',
      demoMode ? 'private, no-store' : 'public, max-age=15, stale-while-revalidate=60'
    );
    res.setHeader('X-Cache-Tag', cacheTag);

    const cached = getCachedCatalogByTag(db, ctx.tenantId, cacheKey);
    if (cached) {
      res.setHeader('X-Cache', 'HIT');
      sendOk(req, res, {
        products: cached.products,
        nextCursor: cached.nextCursor,
        demoMode,
        cacheTag,
      });
      return;
    }

    const { products, nextCursor } = listCatalogProducts(db, ctx, {
      includeArchived: false,
      category: parsed.data.category,
      cursor: parsed.data.cursor,
      limit: parsed.data.limit,
    });
    setCachedCatalogByTag(db, ctx.tenantId, cacheKey, { products, nextCursor });
    res.setHeader('X-Cache', 'MISS');

    sendOk(req, res, { products, nextCursor, demoMode, cacheTag });
  });

  app.get('/api/products/:slug', readRateLimit, (req: RequestWithAuth, res) => {
    const demoMode = Boolean(req.demoTenant) && req.query.global !== '1';
    const ctx = demoMode && req.demoTenant ? req.demoTenant.context : SEED_TENANT_CONTEXT;
    const cacheTag = getCatalogCacheTag(ctx.tenantId);
    const product = getCatalogProductBySlug(db, ctx, String(req.params.slug));

    if (!product) {
      sendErr(req, res, 404, 'PRODUCT_NOT_FOUND', 'Product not found.');
      return;
    }

    res.setHeader(
      'Cache-Control',
      demoMode ? 'private, no-store' : 'public, max-age=15, stale-while-revalidate=60'
    );
    res.setHeader('X-Cache-Tag', cacheTag);
    sendOk(req, res, { product, demoMode, cacheTag });
  });

  // Auth Routes
  app.get('/api/auth/me', (req: RequestWithAuth, res) => {
    const passcodeConfigured = Boolean(env.ADMIN_PASSCODE);
    const adminExists = hasAnyAdminUser(db);
    sendOk(req, res, {
      user: req.user ?? null,
      needsAdminBootstrap: !passcodeConfigured && !adminExists,
      passcodeEnabled: passcodeConfigured,
      demoAdminActive: Boolean(req.demoTenant),
    });
  });

  app.post('/api/auth/register', authRateLimit, (req: RequestWithAuth, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      sendErr(
        req,
        res,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message || 'Invalid registration input.',
        zodFieldErrors(parsed.error.issues)
      );
      return;
    }

    const email = parsed.data.email.toLowerCase();
    if (findUserByEmail(db, email)) {
      sendErr(req, res, 409, 'EMAIL_EXISTS', 'An account with this email already exists.');
      return;
    }

    const userId = `usr_${crypto.randomUUID().slice(0, 12)}`;
    const user = createUserAccount(db, {
      id: userId,
      email,
      name: parsed.data.name,
      passwordHash: hashPassword(parsed.data.password),
      role: 'customer',
    });

    createSessionForUser(req, res, db, userId);
    sendOk(req, res, { user }, 201);
  });

  app.post('/api/auth/login', authRateLimit, (req: RequestWithAuth, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      sendErr(
        req,
        res,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message || 'Invalid login credentials.',
        zodFieldErrors(parsed.error.issues)
      );
      return;
    }

    const row = findUserByEmail(db, parsed.data.email);
    if (!row || !verifyPassword(parsed.data.password, row.password_hash)) {
      sendErr(req, res, 401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
      return;
    }

    createSessionForUser(req, res, db, row.id);
    sendOk(req, res, {
      user: {
        id: row.id,
        email: row.email,
        name: row.name,
        role: row.role === 'admin' ? 'admin' : 'customer',
      },
    });
  });

  app.post('/api/auth/logout', (req: RequestWithAuth, res) => {
    const token = extractSessionTokenFromRequest(req);
    if (token) {
      const sessionId = verifySessionToken(token);
      if (sessionId) {
        deleteSessionById(db, sessionId);
      }
    }
    clearSessionCookie(req, res);
    sendOk(req, res, { ok: true });
  });

  // Cart Routes (supports both authenticated userId and signed HttpOnly guestToken cookie)
  app.get('/api/cart', (req: RequestWithAuth, res) => {
    const { ctx, userId, guestToken } = resolveCartOwner(req, res, false);
    if (!userId && !guestToken) {
      sendOk(req, res, { items: [], ownerType: 'guest' });
      return;
    }
    const items = listCartItems(db, ctx, { userId, guestToken });
    sendOk(req, res, { items, ownerType: userId ? 'user' : 'guest' });
  });

  const handleAddCartItem = (req: RequestWithAuth, res: Response) => {
    const parsed = cartLineSchema.safeParse(req.body);
    if (!parsed.success) {
      sendErr(
        req,
        res,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message || 'Invalid cart item payload.',
        zodFieldErrors(parsed.error.issues)
      );
      return;
    }

    const { ctx, userId, guestToken } = resolveCartOwner(req, res, true);
    try {
      const items = addCartItem(db, ctx, { userId, guestToken }, parsed.data);
      sendOk(req, res, { items, ownerType: userId ? 'user' : 'guest' });
    } catch (err) {
      if (err instanceof ProductNotFoundError) {
        sendErr(req, res, 404, err.code, err.message);
        return;
      }
      if (err instanceof InsufficientStockError) {
        sendErr(req, res, 409, err.code, err.message);
        return;
      }
      throw err;
    }
  };

  app.post('/api/cart', handleAddCartItem);
  app.post('/api/cart/items', handleAddCartItem);

  const handlePatchCartItem = (req: RequestWithAuth, res: Response) => {
    const paramKey = typeof req.params.key === 'string' ? req.params.key : undefined;
    const rawBody = (req.body ?? {}) as Record<string, unknown>;
    const bodyKey = typeof rawBody.key === 'string' ? rawBody.key : paramKey;

    const parsedQty = cartUpdateSchema.safeParse({ quantity: rawBody.quantity });
    if (!parsedQty.success) {
      sendErr(
        req,
        res,
        400,
        'VALIDATION_ERROR',
        parsedQty.error.issues[0]?.message || 'Invalid quantity.',
        zodFieldErrors(parsedQty.error.issues)
      );
      return;
    }

    let productId = typeof rawBody.productId === 'string' ? rawBody.productId : '';
    let colorway = (typeof rawBody.colorway === 'string' ? rawBody.colorway : '') as ColorwayId;
    if ((!productId || !colorway) && bodyKey) {
      const [pid, cw] = bodyKey.split('::');
      productId = pid ?? '';
      colorway = (cw ?? '') as ColorwayId;
    }

    if (!productId || !['midnight', 'stone', 'sage', 'sky'].includes(colorway)) {
      sendErr(req, res, 400, 'INVALID_CART_KEY', 'Provide a valid cart item key or productId/colorway.');
      return;
    }

    const { ctx, userId, guestToken } = resolveCartOwner(req, res, true);
    try {
      const items = updateCartItem(
        db,
        ctx,
        { userId, guestToken },
        productId,
        colorway,
        parsedQty.data.quantity
      );
      sendOk(req, res, { items });
    } catch (err) {
      if (err instanceof ProductNotFoundError) {
        sendErr(req, res, 404, err.code, err.message);
        return;
      }
      if (err instanceof InsufficientStockError) {
        sendErr(req, res, 409, err.code, err.message);
        return;
      }
      throw err;
    }
  };

  app.patch('/api/cart', handlePatchCartItem);
  app.patch('/api/cart/items/:key', handlePatchCartItem);

  app.delete('/api/cart', (req: RequestWithAuth, res) => {
    const parsed = cartDeleteSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      sendErr(
        req,
        res,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message || 'Invalid cart delete payload.',
        zodFieldErrors(parsed.error.issues)
      );
      return;
    }

    const { ctx, userId, guestToken } = resolveCartOwner(req, res, false);
    if (!userId && !guestToken) {
      sendOk(req, res, { items: [] });
      return;
    }

    const queryKey = typeof req.query.key === 'string' ? req.query.key : parsed.data.key;
    let productId = parsed.data.productId ?? '';
    let colorway = parsed.data.colorway;
    if ((!productId || !colorway) && queryKey) {
      const [pid, cw] = queryKey.split('::');
      productId = pid ?? '';
      colorway = cw as ColorwayId | undefined;
    }

    if (productId && colorway) {
      try {
        const items = updateCartItem(db, ctx, { userId, guestToken }, productId, colorway, 0);
        sendOk(req, res, { items });
        return;
      } catch (err) {
        if (err instanceof ProductNotFoundError) {
          sendErr(req, res, 404, err.code, err.message);
          return;
        }
        throw err;
      }
    }

    clearCart(db, ctx, { userId, guestToken });
    sendOk(req, res, { items: [] });
  });

  app.post('/api/cart/merge', (req: RequestWithAuth, res) => {
    const user = requireAuth(req, res);
    if (!user) return;

    const parsed = cartMergeSchema.safeParse(req.body ?? { items: [] });
    if (!parsed.success) {
      sendErr(
        req,
        res,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message || 'Invalid merge payload.',
        zodFieldErrors(parsed.error.issues)
      );
      return;
    }

    const ctx = req.demoTenant?.context ?? SEED_TENANT_CONTEXT;
    const items = mergeGuestCartToUserCart(
      db,
      ctx,
      user.id,
      parsed.data.items,
      req.guestToken
    );
    if (req.guestToken) {
      clearGuestCartCookie(req, res);
    }
    sendOk(req, res, { items });
  });

  // Checkout + Stripe Test Mode
  app.post('/api/checkout', checkoutRateLimit, async (req: RequestWithAuth, res) => {
    const parsed = checkoutSchema.safeParse(req.body);
    if (!parsed.success) {
      sendErr(
        req,
        res,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message || 'Invalid checkout form.',
        zodFieldErrors(parsed.error.issues)
      );
      return;
    }

    const ctx = req.demoTenant?.context ?? SEED_TENANT_CONTEXT;
    try {
      const order = req.demoTenant
        ? createDemoStorefrontOrderAtomic(db, req.demoTenant.context, {
            fullName: parsed.data.fullName,
            email: parsed.data.email,
            shippingAddress: parsed.data.shippingAddress,
            items: parsed.data.items,
          })
        : createOrderAtomic(db, ctx, {
            userId: req.user?.id ?? null,
            guestToken: req.guestToken ?? null,
            fullName: parsed.data.fullName,
            email: parsed.data.email,
            shippingAddress: parsed.data.shippingAddress,
            items: parsed.data.items,
          });

      if (req.demoTenant) {
        clearCart(db, ctx, { userId: req.user?.id ?? null, guestToken: req.guestToken ?? null });
      }

      const origin = `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
      const session = await createTestCheckoutSession({
        orderId: order.id,
        email: parsed.data.email,
        origin,
        shippingCents: order.shippingCents,
        items: order.items,
      });

      attachStripeSessionToOrder(db, ctx, order.id, session.sessionId);
      revalidateTenantCatalog(db, ctx.tenantId);

      sendOk(req, res, { order, checkout: session }, 201);
    } catch (err) {
      if (err instanceof InsufficientStockError) {
        sendErr(req, res, 409, err.code, err.message);
        return;
      }
      if (err instanceof ProductNotFoundError) {
        sendErr(req, res, 404, err.code, err.message);
        return;
      }
      if (err instanceof DemoNotFoundError || err instanceof NotFoundError) {
        sendErr(req, res, 404, err.code, err.message);
        return;
      }
      if (err instanceof DemoLimitError || err instanceof ConflictError) {
        sendErr(req, res, 409, err.code, err.message);
        return;
      }
      throw err;
    }
  });

  // Stripe Webhook handler (supports real Stripe signature or deterministic test-mode trigger)
  app.post('/api/webhooks/stripe', (req: RequestWithAuth, res) => {
    try {
      const sigHeader = req.headers['stripe-signature'];
      const verification = verifyStripeWebhookPayload({
        rawBody: req.rawBody ?? JSON.stringify(req.body ?? {}),
        signatureHeader: typeof sigHeader === 'string' ? sigHeader : undefined,
        parsedBody: req.body,
      });

      const result = processStripeWebhookEvent(db, {
        eventId: verification.eventId,
        orderId: verification.orderId,
        eventType: verification.eventType,
        stripePaymentIntent: verification.paymentIntentId,
      });

      if (result.status === 'not_found') {
        sendErr(req, res, 404, 'ORDER_NOT_FOUND', 'Order referenced by webhook was not found.');
        return;
      }

      sendOk(req, res, {
        received: true,
        mode: verification.mode,
        eventId: verification.eventId,
        eventType: verification.eventType,
        orderId: verification.orderId,
        status: result.status,
        duplicate: result.duplicate,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Webhook verification failed.';
      sendErr(req, res, 400, 'WEBHOOK_VERIFICATION_FAILED', msg);
    }
  });

  // Customer Order History
  const handleGetMyOrders = (req: RequestWithAuth, res: Response) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const ctx = req.demoTenant?.context ?? SEED_TENANT_CONTEXT;
    const orders = listUserOrders(db, ctx, user.id);
    sendOk(req, res, { orders });
  };

  app.get('/api/account/orders', handleGetMyOrders);
  app.get('/api/orders', handleGetMyOrders);

  // Zero-Friction Demo Sandbox Session Routes (/api/demo/* & /api/demo-admin/*)
  const handleStartDemoSession = (req: RequestWithAuth, res: Response) => {
    const session = ensureDemoSession(req, res);
    const demoToken = signSessionToken(session.context.tenantId);
    sendOk(req, res, {
      tenantId: session.context.tenantId,
      role: 'demo_admin' as const,
      expiresAt: session.expiresAt,
      tourCompleted: session.tourCompleted,
      demoToken,
    });
  };

  app.post('/api/demo/start', demoStartRateLimit, handleStartDemoSession);
  app.get('/api/demo/start', demoStartRateLimit, handleStartDemoSession);
  app.post('/api/demo-admin/session', demoStartRateLimit, handleStartDemoSession);
  app.get('/api/demo-admin/session', demoStartRateLimit, handleStartDemoSession);

  app.post('/api/demo-admin/session/exit', (req: RequestWithAuth, res) => {
    clearDemoSessionCookie(req, res);
    sendOk(req, res, { ok: true });
  });

  const handleResetDemo = (req: RequestWithAuth, res: Response) => {
    const session = ensureDemoSession(req, res);
    resetDemoTenant(db, session.context);
    revalidateTenantCatalog(db, session.context.tenantId);
    const range = req.query.range === '7d' ? '7d' : '30d';
    const overview = getDemoAdminOverview(db, session.context, range);
    sendOk(req, res, {
      ...overview,
      demoToken: signSessionToken(session.context.tenantId),
    });
  };

  app.post('/api/demo/reset', adminWriteRateLimit, handleResetDemo);
  app.post('/api/demo-admin/reset', adminWriteRateLimit, handleResetDemo);

  app.post('/api/demo-admin/tour-complete', adminWriteRateLimit, (req: RequestWithAuth, res) => {
    const session = ensureDemoSession(req, res);
    markDemoTourCompleted(db, session.context);
    sendOk(req, res, { ok: true });
  });

  app.get('/api/demo-admin/overview', adminWriteRateLimit, (req: RequestWithAuth, res) => {
    const session = ensureDemoSession(req, res);
    const range = req.query.range === '7d' ? '7d' : '30d';
    const overview = getDemoAdminOverview(db, session.context, range);
    sendOk(req, res, {
      ...overview,
      demoToken: signSessionToken(session.context.tenantId),
    });
  });

  // Cron Cleanup Route for Expired Demo Tenants
  app.post('/api/cron/cleanup-demos', (req: RequestWithAuth, res) => {
    if (env.CRON_SECRET) {
      const authHeader = req.headers.authorization ?? '';
      const providedToken = authHeader.startsWith('Bearer ')
        ? authHeader.slice('Bearer '.length).trim()
        : '';
      const expectedDigest = crypto.createHash('sha256').update(env.CRON_SECRET).digest();
      const providedDigest = crypto.createHash('sha256').update(providedToken).digest();
      if (!providedToken || !crypto.timingSafeEqual(expectedDigest, providedDigest)) {
        sendErr(req, res, 401, 'UNAUTHORIZED', 'Invalid cron authorization secret.');
        return;
      }
    }

    const deletedTenants = cleanupExpiredDemoTenants(db);
    sendOk(req, res, { deletedTenants });
  });

  // Admin Bootstrap & Passcode Auth
  app.post('/api/admin/bootstrap', authRateLimit, (req: RequestWithAuth, res) => {
    if (env.ADMIN_PASSCODE) {
      sendErr(
        req,
        res,
        403,
        'BOOTSTRAP_DISABLED',
        'Admin bootstrap is disabled because ADMIN_PASSCODE is configured.'
      );
      return;
    }
    if (hasAnyAdminUser(db)) {
      sendErr(req, res, 409, 'ADMIN_EXISTS', 'An admin account has already been configured.');
      return;
    }

    const parsed = adminBootstrapSchema.safeParse(req.body);
    if (!parsed.success) {
      sendErr(
        req,
        res,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message || 'Invalid admin setup input.',
        zodFieldErrors(parsed.error.issues)
      );
      return;
    }

    if (findUserByEmail(db, parsed.data.email)) {
      sendErr(
        req,
        res,
        409,
        'EMAIL_EXISTS',
        'That email is already registered as a customer account.'
      );
      return;
    }

    const userId = `adm_${crypto.randomUUID().slice(0, 12)}`;
    const user = createUserAccount(db, {
      id: userId,
      email: parsed.data.email,
      name: parsed.data.name,
      passwordHash: hashPassword(parsed.data.password),
      role: 'admin',
    });

    createSessionForUser(req, res, db, userId);
    sendOk(req, res, { user }, 201);
  });

  app.post('/api/admin/passcode', authRateLimit, (req: RequestWithAuth, res) => {
    const configuredPasscode = env.ADMIN_PASSCODE;
    if (!configuredPasscode) {
      sendErr(
        req,
        res,
        400,
        'PASSCODE_NOT_CONFIGURED',
        'ADMIN_PASSCODE is not configured on this environment.'
      );
      return;
    }

    const parsed = adminPasscodeLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      sendErr(req, res, 400, 'VALIDATION_ERROR', 'Passcode is required.');
      return;
    }

    const expectedDigest = crypto.createHash('sha256').update(configuredPasscode).digest();
    const providedDigest = crypto.createHash('sha256').update(parsed.data.passcode).digest();
    if (!crypto.timingSafeEqual(expectedDigest, providedDigest)) {
      sendErr(req, res, 401, 'INVALID_PASSCODE', 'Invalid admin passcode.');
      return;
    }

    let adminUser = findFirstAdminUser(db);
    if (!adminUser) {
      const adminId = `adm_${crypto.randomUUID().slice(0, 12)}`;
      const randomPass = hashPassword(crypto.randomBytes(24).toString('hex'));
      const created = createUserAccount(db, {
        id: adminId,
        email: 'admin@orbia.concept',
        name: 'Store Administrator',
        passwordHash: randomPass,
        role: 'admin',
      });
      adminUser = {
        id: created.id,
        email: created.email,
        name: created.name,
        role: 'admin',
      };
    }

    createSessionForUser(req, res, db, adminUser.id);
    sendOk(req, res, { user: adminUser });
  });

  // Unified Admin REST Endpoints (/api/admin/* works for both demo_admin tenant and authenticated admin)
  const handleAdminStats = (req: RequestWithAuth, res: Response) => {
    const ctx = requireAdminContext(req, res);
    if (!ctx) return;
    const range = req.query.range === '7d' ? '7d' : '30d';
    const overview = getDemoAdminOverview(db, ctx, range);
    sendOk(req, res, overview);
  };

  app.get('/api/admin/stats', readRateLimit, handleAdminStats);
  app.get('/api/admin/overview', readRateLimit, handleAdminStats);

  app.get('/api/admin/products', readRateLimit, (req: RequestWithAuth, res) => {
    const ctx = requireAdminContext(req, res);
    if (!ctx) return;
    const { products } = listCatalogProducts(db, ctx, { includeArchived: true });
    sendOk(req, res, { products });
  });

  app.post('/api/admin/products', adminWriteRateLimit, (req: RequestWithAuth, res) => {
    const ctx = requireAdminContext(req, res);
    if (!ctx) return;

    const parsed = adminCreateProductSchema.safeParse(req.body);
    if (!parsed.success) {
      sendErr(
        req,
        res,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message || 'Invalid product data.',
        zodFieldErrors(parsed.error.issues)
      );
      return;
    }

    try {
      const product = createDemoProduct(db, ctx, parsed.data);
      revalidateTenantCatalog(db, ctx.tenantId);
      sendOk(req, res, { product }, 201);
    } catch (err) {
      if (err instanceof DemoLimitError) {
        sendErr(req, res, 409, err.code, err.message);
        return;
      }
      throw err;
    }
  });

  app.patch('/api/admin/products/:id', adminWriteRateLimit, (req: RequestWithAuth, res) => {
    const ctx = requireAdminContext(req, res);
    if (!ctx) return;

    const parsed = adminUpdateProductSchema.safeParse(req.body);
    if (!parsed.success) {
      sendErr(
        req,
        res,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message || 'Invalid update payload.',
        zodFieldErrors(parsed.error.issues)
      );
      return;
    }

    try {
      const product = updateDemoProduct(db, ctx, String(req.params.id), parsed.data);
      revalidateTenantCatalog(db, ctx.tenantId);
      sendOk(req, res, { product });
    } catch (err) {
      if (err instanceof DemoNotFoundError) {
        sendErr(req, res, 404, err.code, err.message);
        return;
      }
      throw err;
    }
  });

  app.delete('/api/admin/products/:id', adminWriteRateLimit, (req: RequestWithAuth, res) => {
    const ctx = requireAdminContext(req, res);
    if (!ctx) return;
    try {
      const result = softDeleteDemoProduct(db, ctx, String(req.params.id));
      revalidateTenantCatalog(db, ctx.tenantId);
      sendOk(req, res, { ok: true, ...result });
    } catch (err) {
      if (err instanceof DemoNotFoundError) {
        sendErr(req, res, 404, err.code, err.message);
        return;
      }
      throw err;
    }
  });

  app.patch('/api/admin/inventory', adminWriteRateLimit, (req: RequestWithAuth, res) => {
    const ctx = requireAdminContext(req, res);
    if (!ctx) return;

    const parsed = adminInventoryPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      sendErr(
        req,
        res,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message || 'Invalid inventory update payload.',
        zodFieldErrors(parsed.error.issues)
      );
      return;
    }

    try {
      if (parsed.data.updates && parsed.data.updates.length > 0) {
        const result = bulkUpdateDemoStock(db, ctx, parsed.data.updates);
        revalidateTenantCatalog(db, ctx.tenantId);
        sendOk(req, res, { ok: true, ...result });
        return;
      }
      if (parsed.data.variantId && parsed.data.stock !== undefined) {
        const result = updateDemoVariantStock(db, ctx, parsed.data.variantId, parsed.data.stock);
        revalidateTenantCatalog(db, ctx.tenantId);
        sendOk(req, res, { ok: true, ...result });
        return;
      }
      sendErr(req, res, 400, 'VALIDATION_ERROR', 'Provide either updates[] or variantId + stock.');
    } catch (err) {
      if (err instanceof DemoNotFoundError) {
        sendErr(req, res, 404, err.code, err.message);
        return;
      }
      throw err;
    }
  });

  app.patch('/api/admin/variants/:id', adminWriteRateLimit, (req: RequestWithAuth, res) => {
    const ctx = requireAdminContext(req, res);
    if (!ctx) return;

    const parsed = adminUpdateStockSchema.safeParse(req.body);
    if (!parsed.success) {
      sendErr(
        req,
        res,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message || 'Invalid stock quantity.',
        zodFieldErrors(parsed.error.issues)
      );
      return;
    }

    try {
      const result = updateDemoVariantStock(db, ctx, String(req.params.id), parsed.data.stock);
      revalidateTenantCatalog(db, ctx.tenantId);
      sendOk(req, res, { ok: true, ...result });
    } catch (err) {
      if (err instanceof DemoNotFoundError) {
        sendErr(req, res, 404, err.code, err.message);
        return;
      }
      throw err;
    }
  });

  app.get('/api/admin/orders', readRateLimit, (req: RequestWithAuth, res) => {
    const ctx = requireAdminContext(req, res);
    if (!ctx) return;

    const parsed = adminOrdersQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      sendErr(
        req,
        res,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message || 'Invalid order query.',
        zodFieldErrors(parsed.error.issues)
      );
      return;
    }

    const orders = listTenantOrders(db, ctx, {
      status: parsed.data.status,
      limit: parsed.data.limit,
    });
    sendOk(req, res, { orders });
  });

  app.get('/api/admin/orders/:id', readRateLimit, (req: RequestWithAuth, res) => {
    const ctx = requireAdminContext(req, res);
    if (!ctx) return;
    try {
      const order = getDemoOrderDetail(db, ctx, String(req.params.id));
      sendOk(req, res, { order });
    } catch (err) {
      if (err instanceof DemoNotFoundError) {
        sendErr(req, res, 404, err.code, err.message);
        return;
      }
      throw err;
    }
  });

  app.patch('/api/admin/orders/:id', adminWriteRateLimit, (req: RequestWithAuth, res) => {
    const ctx = requireAdminContext(req, res);
    if (!ctx) return;

    const parsed = adminUpdateOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      sendErr(
        req,
        res,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message || 'Invalid order status.',
        zodFieldErrors(parsed.error.issues)
      );
      return;
    }

    try {
      const result = updateDemoOrderStatus(db, ctx, String(req.params.id), parsed.data.status);
      sendOk(req, res, {
        ok: true,
        orderId: result.order.id,
        status: result.order.status,
        order: result.order,
        emailPreview: result.emailPreview,
      });
    } catch (err) {
      if (err instanceof DemoNotFoundError) {
        sendErr(req, res, 404, err.code, err.message);
        return;
      }
      throw err;
    }
  });

  app.post('/api/admin/simulate-order', adminWriteRateLimit, (req: RequestWithAuth, res) => {
    const ctx = requireAdminContext(req, res);
    if (!ctx) return;

    const parsed = demoSimulateOrderSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      sendErr(
        req,
        res,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message || 'Invalid simulation parameters.',
        zodFieldErrors(parsed.error.issues)
      );
      return;
    }

    try {
      const result = simulateDemoCustomerOrder(db, ctx, parsed.data);
      revalidateTenantCatalog(db, ctx.tenantId);
      sendOk(req, res, result, 201);
    } catch (err) {
      if (err instanceof InsufficientStockError) {
        sendErr(req, res, 409, err.code, err.message);
        return;
      }
      if (err instanceof DemoLimitError) {
        sendErr(req, res, 409, err.code, err.message);
        return;
      }
      if (err instanceof DemoNotFoundError) {
        sendErr(req, res, 404, err.code, err.message);
        return;
      }
      throw err;
    }
  });

  // Legacy/Dedicated Demo Sandbox Routes (/api/demo-admin/*) with zero-friction auto-provision
  app.post('/api/demo-admin/products', adminWriteRateLimit, (req: RequestWithAuth, res) => {
    const session = ensureDemoSession(req, res);
    const parsed = demoCreateProductSchema.safeParse(req.body);
    if (!parsed.success) {
      sendErr(
        req,
        res,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message || 'Invalid product details.',
        zodFieldErrors(parsed.error.issues)
      );
      return;
    }
    try {
      const product = createDemoProduct(db, session.context, parsed.data);
      revalidateTenantCatalog(db, session.context.tenantId);
      sendOk(req, res, { product }, 201);
    } catch (err) {
      if (err instanceof DemoLimitError) {
        sendErr(req, res, 409, err.code, err.message);
        return;
      }
      if (err instanceof DemoNotFoundError) {
        sendErr(req, res, 404, err.code, err.message);
        return;
      }
      throw err;
    }
  });

  app.patch('/api/demo-admin/products/:id', adminWriteRateLimit, (req: RequestWithAuth, res) => {
    const session = ensureDemoSession(req, res);
    const parsed = demoUpdateProductSchema.safeParse(req.body);
    if (!parsed.success) {
      sendErr(
        req,
        res,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message || 'Invalid product update.',
        zodFieldErrors(parsed.error.issues)
      );
      return;
    }
    try {
      const product = updateDemoProduct(db, session.context, String(req.params.id), parsed.data);
      revalidateTenantCatalog(db, session.context.tenantId);
      sendOk(req, res, { product });
    } catch (err) {
      if (err instanceof DemoNotFoundError) {
        sendErr(req, res, 404, err.code, err.message);
        return;
      }
      if (err instanceof DemoLimitError) {
        sendErr(req, res, 409, err.code, err.message);
        return;
      }
      throw err;
    }
  });

  app.post(
    '/api/demo-admin/products/:id/duplicate',
    adminWriteRateLimit,
    (req: RequestWithAuth, res) => {
      const session = ensureDemoSession(req, res);
      try {
        const product = duplicateDemoProduct(db, session.context, String(req.params.id));
        revalidateTenantCatalog(db, session.context.tenantId);
        sendOk(req, res, { product }, 201);
      } catch (err) {
        if (err instanceof DemoLimitError) {
          sendErr(req, res, 409, err.code, err.message);
          return;
        }
        if (err instanceof DemoNotFoundError) {
          sendErr(req, res, 404, err.code, err.message);
          return;
        }
        throw err;
      }
    }
  );

  app.delete('/api/demo-admin/products/:id', adminWriteRateLimit, (req: RequestWithAuth, res) => {
    const session = ensureDemoSession(req, res);
    try {
      const result = softDeleteDemoProduct(db, session.context, String(req.params.id));
      revalidateTenantCatalog(db, session.context.tenantId);
      sendOk(req, res, { ok: true, ...result });
    } catch (err) {
      if (err instanceof DemoNotFoundError) {
        sendErr(req, res, 404, err.code, err.message);
        return;
      }
      throw err;
    }
  });

  app.post(
    '/api/demo-admin/products/:id/restore',
    adminWriteRateLimit,
    (req: RequestWithAuth, res) => {
      const session = ensureDemoSession(req, res);
      try {
        const product = restoreDemoProduct(db, session.context, String(req.params.id));
        revalidateTenantCatalog(db, session.context.tenantId);
        sendOk(req, res, { product });
      } catch (err) {
        if (err instanceof DemoNotFoundError) {
          sendErr(req, res, 404, err.code, err.message);
          return;
        }
        throw err;
      }
    }
  );

  // Register bulk-stock BEFORE variants/:id so "bulk-stock" is never treated as :id
  app.patch(
    '/api/demo-admin/variants/bulk-stock',
    adminWriteRateLimit,
    (req: RequestWithAuth, res) => {
      const session = ensureDemoSession(req, res);
      const parsed = demoBulkStockSchema.safeParse(req.body);
      if (!parsed.success) {
        sendErr(
          req,
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message || 'Invalid stock batch.',
          zodFieldErrors(parsed.error.issues)
        );
        return;
      }
      try {
        const result = bulkUpdateDemoStock(db, session.context, parsed.data.updates);
        revalidateTenantCatalog(db, session.context.tenantId);
        sendOk(req, res, { ok: true, ...result });
      } catch (err) {
        if (err instanceof DemoNotFoundError) {
          sendErr(req, res, 404, err.code, err.message);
          return;
        }
        throw err;
      }
    }
  );

  app.patch('/api/demo-admin/variants/:id', adminWriteRateLimit, (req: RequestWithAuth, res) => {
    const session = ensureDemoSession(req, res);
    const parsed = adminUpdateStockSchema.safeParse(req.body);
    if (!parsed.success) {
      sendErr(
        req,
        res,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message || 'Invalid stock quantity.',
        zodFieldErrors(parsed.error.issues)
      );
      return;
    }
    try {
      const result = updateDemoVariantStock(
        db,
        session.context,
        String(req.params.id),
        parsed.data.stock
      );
      revalidateTenantCatalog(db, session.context.tenantId);
      sendOk(req, res, { ok: true, ...result });
    } catch (err) {
      if (err instanceof DemoNotFoundError) {
        sendErr(req, res, 404, err.code, err.message);
        return;
      }
      throw err;
    }
  });

  app.get('/api/demo-admin/orders/:id', adminWriteRateLimit, (req: RequestWithAuth, res) => {
    const session = ensureDemoSession(req, res);
    try {
      const order = getDemoOrderDetail(db, session.context, String(req.params.id));
      sendOk(req, res, { order });
    } catch (err) {
      if (err instanceof DemoNotFoundError) {
        sendErr(req, res, 404, err.code, err.message);
        return;
      }
      throw err;
    }
  });

  app.patch('/api/demo-admin/orders/:id', adminWriteRateLimit, (req: RequestWithAuth, res) => {
    const session = ensureDemoSession(req, res);
    const parsed = demoOrderStatusUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      sendErr(
        req,
        res,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message || 'Invalid order status.',
        zodFieldErrors(parsed.error.issues)
      );
      return;
    }
    try {
      const result = updateDemoOrderStatus(
        db,
        session.context,
        String(req.params.id),
        parsed.data.status
      );
      sendOk(req, res, result);
    } catch (err) {
      if (err instanceof DemoNotFoundError) {
        sendErr(req, res, 404, err.code, err.message);
        return;
      }
      throw err;
    }
  });

  app.post('/api/demo-admin/simulate-order', adminWriteRateLimit, (req: RequestWithAuth, res) => {
    const session = ensureDemoSession(req, res);
    const parsed = demoSimulateOrderSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      sendErr(
        req,
        res,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message || 'Invalid simulation parameters.',
        zodFieldErrors(parsed.error.issues)
      );
      return;
    }
    try {
      const result = simulateDemoCustomerOrder(db, session.context, parsed.data);
      revalidateTenantCatalog(db, session.context.tenantId);
      sendOk(req, res, result, 201);
    } catch (err) {
      if (err instanceof InsufficientStockError) {
        sendErr(req, res, 409, err.code, err.message);
        return;
      }
      if (err instanceof DemoLimitError) {
        sendErr(req, res, 409, err.code, err.message);
        return;
      }
      if (err instanceof DemoNotFoundError) {
        sendErr(req, res, 404, err.code, err.message);
        return;
      }
      throw err;
    }
  });

  // Path-confined Source Viewer Endpoint for Explain Mode code snippets
  app.get('/api/source', readRateLimit, (req: RequestWithAuth, res) => {
    const fileParam = typeof req.query.file === 'string' ? req.query.file.trim() : '';
    const safePath = resolveSafeSourcePath(process.cwd(), fileParam);
    if (!safePath) {
      sendErr(
        req,
        res,
        404,
        'SOURCE_NOT_ALLOWLISTED',
        'Requested source file is not in the public portfolio allowlist.'
      );
      return;
    }

    try {
      const content = fs.readFileSync(safePath, 'utf8');
      const lines = content.split('\n').length;
      sendOk(req, res, { file: fileParam, lines, content });
    } catch {
      sendErr(req, res, 404, 'SOURCE_READ_ERROR', 'Source file could not be read.');
    }
  });

  app.use('/api', (req: RequestWithAuth, res) => {
    sendErr(req, res, 404, 'NOT_FOUND', 'API route not found.');
  });

  app.use((err: unknown, req: RequestWithAuth, res: Response, _next: NextFunction) => {
    console.error(
      JSON.stringify({
        level: 'error',
        requestId: getRequestId(req),
        message: err instanceof Error ? err.message : String(err),
      })
    );
    if (res.headersSent) return;
    sendErr(req, res, 500, 'INTERNAL_ERROR', 'An unexpected server error occurred.');
  });

  return app;
}
