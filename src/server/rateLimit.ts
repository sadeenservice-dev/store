import type { NextFunction, Request, Response } from 'express';
import { getServerEnv } from './env.ts';

interface RateBucket {
  count: number;
  resetAt: number;
}

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  name: string;
  keyExtractor?: (req: Request) => string;
}

export function getRateLimiterBackend(): 'upstash_redis' | 'memory' {
  const env = getServerEnv();
  return env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN
    ? 'upstash_redis'
    : 'memory';
}

async function incrementUpstashWindow(
  key: string,
  windowSec: number,
  url: string,
  token: string
): Promise<{ count: number; ttlSec: number } | null> {
  try {
    const res = await fetch(`${url.replace(/\/+$/, '')}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([
        ['INCR', key],
        ['EXPIRE', key, String(windowSec), 'NX'],
        ['TTL', key],
      ]),
    });
    if (!res.ok) return null;
    const payload = (await res.json()) as Array<{ result?: number }>;
    const count = Number(payload?.[0]?.result ?? 1);
    const ttl = Math.max(1, Number(payload?.[2]?.result ?? windowSec));
    return { count, ttlSec: ttl };
  } catch {
    return null;
  }
}

export function createRateLimiter(options: RateLimiterOptions) {
  const buckets = new Map<string, RateBucket>();
  const windowSec = Math.max(1, Math.ceil(options.windowMs / 1000));

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const extraKey = options.keyExtractor ? options.keyExtractor(req) : ip;
    const key = `rl:${options.name}:${extraKey}:${ip}`;
    const env = getServerEnv();

    if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
      const remote = await incrementUpstashWindow(
        key,
        windowSec,
        env.UPSTASH_REDIS_REST_URL,
        env.UPSTASH_REDIS_REST_TOKEN
      );
      if (remote) {
        res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
        res.setHeader('X-RateLimit-Remaining', String(Math.max(0, options.maxRequests - remote.count)));
        if (remote.count > options.maxRequests) {
          res.setHeader('Retry-After', String(remote.ttlSec));
          res.status(429).json({
            error: {
              code: 'RATE_LIMITED',
              message: `Too many requests on ${options.name}. Please wait ${remote.ttlSec}s and try again.`,
            },
          });
          return;
        }
        next();
        return;
      }
    }

    const now = Date.now();
    const existing = buckets.get(key);

    if (!existing || now >= existing.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
      res.setHeader('X-RateLimit-Remaining', String(Math.max(0, options.maxRequests - 1)));
      next();
      return;
    }

    if (existing.count >= options.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
      res.setHeader('X-RateLimit-Remaining', '0');
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: `Too many requests on ${options.name}. Please wait ${retryAfterSec}s and try again.`,
        },
      });
      return;
    }

    existing.count += 1;
    res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, options.maxRequests - existing.count)));
    next();
  };
}
