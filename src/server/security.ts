import crypto from 'node:crypto';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { getServerEnv } from './env.ts';

export const SESSION_COOKIE_NAME = 'orbia_session';
export const DEMO_SESSION_COOKIE_NAME = 'orbia_demo_session';
export const GUEST_CART_COOKIE_NAME = 'orbia_guest_cart';

function getSessionSecret(): string {
  return getServerEnv().EFFECTIVE_SESSION_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  if (!salt || !originalHex) return false;
  const candidate = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (candidate.length !== original.length) return false;
  return crypto.timingSafeEqual(candidate, original);
}

export function signSessionToken(sessionId: string): string {
  const mac = crypto
    .createHmac('sha256', getSessionSecret())
    .update(sessionId)
    .digest('hex');
  return `${sessionId}.${mac}`;
}

export function verifySessionToken(rawToken: string): string | null {
  const dotIdx = rawToken.indexOf('.');
  if (dotIdx <= 0) return null;
  const sessionId = rawToken.slice(0, dotIdx);
  const providedMac = rawToken.slice(dotIdx + 1);
  if (!sessionId || !/^[0-9a-f]{64}$/i.test(providedMac)) return null;

  const expectedMac = crypto
    .createHmac('sha256', getSessionSecret())
    .update(sessionId)
    .digest('hex');

  const a = Buffer.from(providedMac, 'hex');
  const b = Buffer.from(expectedMac, 'hex');
  if (a.length !== b.length || a.length === 0) return null;
  return crypto.timingSafeEqual(a, b) ? sessionId : null;
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = decodeURIComponent(part.slice(eqIdx + 1).trim());
    if (key) result[key] = val;
  }
  return result;
}

function appendCookie(
  req: Request,
  res: Response,
  name: string,
  value: string,
  maxAgeSec: number
): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const baseParts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isHttps) {
    baseParts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    baseParts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', baseParts.join('; '));
}

export function extractSessionTokenFromRequest(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice('Bearer '.length).trim();
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME] ?? null;
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  appendCookie(req, res, SESSION_COOKIE_NAME, token, 604800);
}

export function clearSessionCookie(req: Request, res: Response): void {
  appendCookie(req, res, SESSION_COOKIE_NAME, '', 0);
}

export function extractDemoSessionTokenFromRequest(req: Request): string | null {
  const headerToken = req.headers['x-orbia-demo-token'];
  if (typeof headerToken === 'string' && headerToken.trim()) {
    return headerToken.trim();
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[DEMO_SESSION_COOKIE_NAME] ?? null;
}

export function setDemoSessionCookie(req: Request, res: Response, token: string): void {
  appendCookie(req, res, DEMO_SESSION_COOKIE_NAME, token, 86400);
}

export function clearDemoSessionCookie(req: Request, res: Response): void {
  appendCookie(req, res, DEMO_SESSION_COOKIE_NAME, '', 0);
}

export function extractGuestCartTokenFromRequest(req: Request): string | null {
  const cookies = parseCookies(req.headers.cookie);
  const raw = cookies[GUEST_CART_COOKIE_NAME];
  if (!raw) return null;
  return verifySessionToken(raw);
}

export function setGuestCartCookie(req: Request, res: Response, guestToken: string): void {
  appendCookie(req, res, GUEST_CART_COOKIE_NAME, signSessionToken(guestToken), 604800);
}

export function clearGuestCartCookie(req: Request, res: Response): void {
  appendCookie(req, res, GUEST_CART_COOKIE_NAME, '', 0);
}

export function securityHeadersMiddleware(req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: https:",
      "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://api.stripe.com",
      "object-src 'none'",
      "base-uri 'self'",
    ].join('; ')
  );
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  if (isHttps) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

export function csrfGuardMiddleware(req: Request, res: Response, next: NextFunction): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }
  if (req.path === '/api/webhooks/stripe' || req.path === '/api/cron/cleanup-demos') {
    next();
    return;
  }

  // Custom headers cannot be sent cross-origin without a CORS preflight, which we do not grant.
  // Checking this first prevents false-positive 403s in sandboxed iframes (Origin: "null")
  // or behind Cloud Run / reverse proxies where internal Host differs from public Origin.
  const requestedWith = req.headers['x-requested-with'];
  const hasDemoToken =
    typeof req.headers['x-orbia-demo-token'] === 'string' &&
    req.headers['x-orbia-demo-token'].trim().length > 0;
  if (requestedWith === 'orbia-client' || hasDemoToken) {
    next();
    return;
  }

  const origin = req.headers.origin;
  const host = req.headers.host;
  const forwardedHostRaw = req.headers['x-forwarded-host'];
  const forwardedHost =
    typeof forwardedHostRaw === 'string' ? forwardedHostRaw.split(',')[0]?.trim() : undefined;

  if (origin && (host || forwardedHost)) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host || (forwardedHost && originHost === forwardedHost)) {
        next();
        return;
      }
      res.status(403).json({
        error: {
          code: 'CSRF_ORIGIN_MISMATCH',
          message: 'Cross-origin mutating request rejected.',
        },
      });
      return;
    } catch {
      res.status(403).json({
        error: {
          code: 'CSRF_INVALID_ORIGIN',
          message: 'Malformed Origin header on mutating request.',
        },
      });
      return;
    }
  }

  res.status(403).json({
    error: {
      code: 'CSRF_VALIDATION_FAILED',
      message: 'CSRF validation failed for mutating request.',
    },
  });
}

export const ALLOWED_SOURCE_FILES: Record<string, string> = {
  'server.ts': 'server.ts',
  'src/server/env.ts': 'src/server/env.ts',
  'src/server/db.ts': 'src/server/db.ts',
  'src/server/inventoryService.ts': 'src/server/inventoryService.ts',
  'src/server/demoRepository.ts': 'src/server/demoRepository.ts',
  'src/server/security.ts': 'src/server/security.ts',
  'src/server/rateLimit.ts': 'src/server/rateLimit.ts',
  'src/server/stripeService.ts': 'src/server/stripeService.ts',
  'src/utils/storeLogic.ts': 'src/utils/storeLogic.ts',
  'src/components/HeadphoneSvg.tsx': 'src/components/HeadphoneSvg.tsx',
  'src/components/BestsellersBento.tsx': 'src/components/BestsellersBento.tsx',
  'src/components/FeatureSpotlight.tsx': 'src/components/FeatureSpotlight.tsx',
  'src/features/cart/CartDrawer.tsx': 'src/features/cart/CartDrawer.tsx',
  'src/features/admin/DemoAdminConsole.tsx': 'src/features/admin/DemoAdminConsole.tsx',
  'src/features/admin/demoSandboxStore.ts': 'src/features/admin/demoSandboxStore.ts',
};

export function resolveSafeSourcePath(
  rootDir: string,
  requestedFile: string
): string | null {
  const allowlisted = ALLOWED_SOURCE_FILES[requestedFile];
  if (!allowlisted) return null;
  const resolvedBase = path.resolve(rootDir);
  const resolvedTarget = path.resolve(resolvedBase, allowlisted);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return resolvedTarget;
}
