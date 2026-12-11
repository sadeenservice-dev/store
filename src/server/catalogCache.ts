import type { DatabaseSync } from 'node:sqlite';
import type { StorefrontProductDTO } from './inventoryService.ts';

export interface CachedCatalogPage {
  products: StorefrontProductDTO[];
  nextCursor: string | null;
  cachedAt: number;
}

const DEFAULT_TTL_MS = 30_000;
const dbTagCaches = new WeakMap<DatabaseSync, Map<string, Map<string, CachedCatalogPage>>>();

export function getCatalogCacheTag(tenantId: string): string {
  return `products:${tenantId}`;
}

function getTenantTagBucket(
  db: DatabaseSync,
  tag: string
): Map<string, CachedCatalogPage> {
  let byTag = dbTagCaches.get(db);
  if (!byTag) {
    byTag = new Map();
    dbTagCaches.set(db, byTag);
  }
  let bucket = byTag.get(tag);
  if (!bucket) {
    bucket = new Map();
    byTag.set(tag, bucket);
  }
  return bucket;
}

export function getCachedCatalogByTag(
  db: DatabaseSync,
  tenantId: string,
  cacheKey: string,
  ttlMs = DEFAULT_TTL_MS
): CachedCatalogPage | null {
  const tag = getCatalogCacheTag(tenantId);
  const bucket = getTenantTagBucket(db, tag);
  const hit = bucket.get(cacheKey);
  if (!hit) return null;
  if (Date.now() - hit.cachedAt > ttlMs) {
    bucket.delete(cacheKey);
    return null;
  }
  return hit;
}

export function setCachedCatalogByTag(
  db: DatabaseSync,
  tenantId: string,
  cacheKey: string,
  value: { products: StorefrontProductDTO[]; nextCursor: string | null }
): CachedCatalogPage {
  const tag = getCatalogCacheTag(tenantId);
  const bucket = getTenantTagBucket(db, tag);
  const entry: CachedCatalogPage = {
    products: value.products,
    nextCursor: value.nextCursor,
    cachedAt: Date.now(),
  };
  bucket.set(cacheKey, entry);
  return entry;
}

export function revalidateTag(db: DatabaseSync, tag: string): void {
  const byTag = dbTagCaches.get(db);
  if (byTag) {
    byTag.delete(tag);
  }
}

export function revalidateTenantCatalog(db: DatabaseSync, tenantId: string): string {
  const tag = getCatalogCacheTag(tenantId);
  revalidateTag(db, tag);
  return tag;
}
