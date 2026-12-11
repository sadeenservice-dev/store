export interface ApiTraceEntry {
  id: string;
  method: string;
  path: string;
  status: number;
  durationMs: number;
  requestBody: unknown;
  responseBody: unknown;
  explainId: string;
  timestamp: string;
}

type TelemetryListener = (entries: ApiTraceEntry[]) => void;

const MAX_ENTRIES = 12;
let entries: ApiTraceEntry[] = [];
const listeners = new Set<TelemetryListener>();

export function mapPathToExplainId(path: string): string {
  if (path.startsWith('/api/cart')) return 'api-cart-route';
  if (path.startsWith('/api/checkout') || path.startsWith('/api/webhooks/stripe')) {
    return 'db-inventory-lock';
  }
  if (path.startsWith('/api/products')) return 'db-catalog-query';
  if (path.startsWith('/api/auth') || path.startsWith('/api/admin')) {
    return 'admin-console-auth';
  }
  return 'zod-validation';
}

export function recordApiTrace(entry: Omit<ApiTraceEntry, 'id' | 'timestamp' | 'explainId'>): void {
  const fullEntry: ApiTraceEntry = {
    ...entry,
    id: `tr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    explainId: mapPathToExplainId(entry.path),
    timestamp: new Date().toISOString(),
  };
  entries = [fullEntry, ...entries].slice(0, MAX_ENTRIES);
  for (const listener of listeners) {
    listener(entries);
  }
}

export function getApiTraces(): ApiTraceEntry[] {
  return entries;
}

export function subscribeApiTraces(listener: TelemetryListener): () => void {
  listeners.add(listener);
  listener(entries);
  return () => {
    listeners.delete(listener);
  };
}
