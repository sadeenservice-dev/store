import { ColorwayId, ProductModel } from '../data/catalog';
import { CartItem } from '../utils/storeLogic';
import { recordApiTrace } from './apiTelemetry';

export type OrderStatusValue = 'pending' | 'paid' | 'packed' | 'shipped' | 'delivered' | 'refunded';

export interface ApiVariant {
  id: string;
  sku: string;
  colorway: ColorwayId;
  colorwayName: string;
  swatchHex: string;
  stock: number;
  reservedStock?: number;
}

export interface ApiProduct extends ProductModel {
  slug: string;
  basePriceCents?: number;
  salePriceCents?: number | null;
  priceCents?: number;
  wasPriceCents?: number | null;
  status?: 'active' | 'archived';
  variants: ApiVariant[];
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: 'customer' | 'admin';
}

export interface AuthMeResponse {
  user: AuthUser | null;
  needsAdminBootstrap: boolean;
  passcodeEnabled: boolean;
  demoAdminActive?: boolean;
}

export interface OrderItemRecord {
  id: string;
  product_id: string;
  product_name: string;
  colorway_name: string;
  unitPriceCents?: number;
  unit_price: number;
  quantity: number;
}

export interface OrderRecord {
  id: string;
  customerEmail: string;
  customerName: string;
  shippingAddress: string;
  status: OrderStatusValue;
  paymentMode: string;
  stripeSessionId?: string | null;
  subtotalCents?: number;
  shippingCents?: number;
  totalCents?: number;
  subtotal: number;
  shippingFee: number;
  total: number;
  createdAt: string;
  items: OrderItemRecord[];
}

export interface CheckoutResponse {
  order: {
    id: string;
    status: OrderStatusValue;
    paymentMode: 'STRIPE_TEST';
    subtotalCents?: number;
    shippingCents?: number;
    totalCents?: number;
    subtotal: number;
    shippingFee: number;
    total: number;
    items: Array<{
      productId: string;
      variantId: string;
      productName: string;
      colorway: ColorwayId;
      colorwayName: string;
      unitPriceCents?: number;
      unitPrice: number;
      quantity: number;
    }>;
  };
  checkout: {
    mode: 'stripe_test_api' | 'simulated_test_mode';
    sessionId: string;
    checkoutUrl: string | null;
    testModeNotice: string;
  };
}

export interface ApiLogRecord {
  id: string;
  method: string;
  path: string;
  status: number;
  durationMs: number;
  createdAt: string;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  fields?: Record<string, string[]>;
  requestId?: string;

  constructor(
    message: string,
    status: number,
    code?: string,
    fields?: Record<string, string[]>,
    requestId?: string
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.requestId = requestId;
  }
}

function parseJsonSafe(raw: BodyInit | null | undefined): unknown {
  if (typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && 'password' in parsed) {
      return { ...parsed, password: '••••••••' };
    }
    return parsed;
  } catch {
    return raw;
  }
}

const DEMO_TOKEN_STORAGE_KEY = 'orbia_demo_token_v1';
let memoryDemoToken: string | null = null;

export function getStoredDemoToken(): string | null {
  if (memoryDemoToken) return memoryDemoToken;
  if (typeof window === 'undefined') return null;
  try {
    const saved = window.localStorage.getItem(DEMO_TOKEN_STORAGE_KEY);
    if (saved && saved.trim()) {
      memoryDemoToken = saved.trim();
      return memoryDemoToken;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function setStoredDemoToken(token: string | null): void {
  memoryDemoToken = token && token.trim() ? token.trim() : null;
  if (typeof window === 'undefined') return;
  try {
    if (memoryDemoToken) {
      window.localStorage.setItem(DEMO_TOKEN_STORAGE_KEY, memoryDemoToken);
    } else {
      window.localStorage.removeItem(DEMO_TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const method = (init?.method ?? 'GET').toUpperCase();
  const activeDemoToken = getStoredDemoToken();
  const isDemoEndpoint = path.startsWith('/api/demo-admin') || path.startsWith('/api/demo/');

  const res = await fetch(path, {
    credentials: 'include',
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'orbia-client',
      ...(activeDemoToken ? { 'X-Orbia-Demo-Token': activeDemoToken } : {}),
      ...(isDemoEndpoint ? { 'X-Orbia-Demo-Mode': '1' } : {}),
      ...(init?.headers ?? {}),
    },
  });

  const headerDemoToken = res.headers.get('x-orbia-demo-token');
  if (headerDemoToken && headerDemoToken.trim()) {
    setStoredDemoToken(headerDemoToken.trim());
  }

  const durationMs = Math.max(
    1,
    Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - started)
  );
  const rawPayload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const requestId = typeof rawPayload.requestId === 'string' ? rawPayload.requestId : undefined;
  const unwrapped =
    rawPayload && typeof rawPayload === 'object' && 'data' in rawPayload
      ? rawPayload.data
      : rawPayload;

  if (
    unwrapped &&
    typeof unwrapped === 'object' &&
    'demoToken' in (unwrapped as Record<string, unknown>) &&
    typeof (unwrapped as Record<string, unknown>).demoToken === 'string'
  ) {
    setStoredDemoToken((unwrapped as { demoToken: string }).demoToken);
  }

  if (!path.startsWith('/api/source')) {
    recordApiTrace({
      method,
      path,
      status: res.status,
      durationMs,
      requestBody: parseJsonSafe(init?.body),
      responseBody: rawPayload,
    });
  }

  if (!res.ok) {
    const errObj =
      rawPayload.error && typeof rawPayload.error === 'object'
        ? (rawPayload.error as {
            code?: string;
            message?: string;
            fields?: Record<string, string[]>;
          })
        : null;
    const message =
      errObj?.message ??
      (typeof rawPayload.error === 'string' ? rawPayload.error : `Request failed (${res.status})`);
    const code = errObj?.code ?? (typeof rawPayload.code === 'string' ? rawPayload.code : undefined);
    throw new ApiError(message, res.status, code, errObj?.fields, requestId);
  }

  return unwrapped as T;
}

export function fetchProducts(): Promise<{
  products: ApiProduct[];
  nextCursor: string | null;
  demoMode: boolean;
}> {
  return request('/api/products', { method: 'GET' });
}

export function fetchMe(): Promise<AuthMeResponse> {
  return request('/api/auth/me', { method: 'GET' });
}

export function registerUser(body: {
  name: string;
  email: string;
  password: string;
}): Promise<{ user: AuthUser }> {
  return request('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function loginUser(body: {
  email: string;
  password: string;
}): Promise<{ user: AuthUser }> {
  return request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function logoutUser(): Promise<{ ok: boolean }> {
  return request('/api/auth/logout', { method: 'POST' });
}

export function bootstrapAdminAccount(body: {
  name: string;
  email: string;
  password: string;
}): Promise<{ user: AuthUser }> {
  return request('/api/admin/bootstrap', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function loginAdminPasscode(passcode: string): Promise<{ user: AuthUser }> {
  return request('/api/admin/passcode', {
    method: 'POST',
    body: JSON.stringify({ passcode }),
  });
}

export function fetchServerCart(): Promise<{ items: CartItem[]; ownerType?: string }> {
  return request('/api/cart', { method: 'GET' });
}

export function addServerCartItem(body: {
  productId: string;
  colorway: ColorwayId;
  quantity: number;
}): Promise<{ items: CartItem[] }> {
  return request('/api/cart/items', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function updateServerCartItem(
  key: string,
  quantity: number
): Promise<{ items: CartItem[] }> {
  return request(`/api/cart/items/${encodeURIComponent(key)}`, {
    method: 'PATCH',
    body: JSON.stringify({ quantity }),
  });
}

export function mergeServerCart(
  items: Array<{ productId: string; colorway: ColorwayId; quantity: number }>
): Promise<{ items: CartItem[] }> {
  return request('/api/cart/merge', {
    method: 'POST',
    body: JSON.stringify({ items }),
  });
}

export function submitCheckout(body: {
  fullName: string;
  email: string;
  shippingAddress: string;
  items: Array<{ productId: string; colorway: ColorwayId; quantity: number }>;
}): Promise<CheckoutResponse> {
  return request('/api/checkout', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function triggerTestStripeWebhook(body: {
  orderId: string;
  sessionId?: string;
}): Promise<{
  received: boolean;
  orderId: string;
  status: string;
  mode: string;
  duplicate?: boolean;
}> {
  return request('/api/webhooks/stripe', {
    method: 'POST',
    body: JSON.stringify({
      type: 'checkout.session.completed',
      orderId: body.orderId,
      sessionId: body.sessionId,
    }),
  });
}

export function fetchMyOrders(): Promise<{ orders: OrderRecord[] }> {
  return request('/api/account/orders', { method: 'GET' });
}

export function fetchAdminOverview(): Promise<{
  products: ApiProduct[];
  orders: OrderRecord[];
}> {
  return request('/api/admin/overview', { method: 'GET' });
}

export function createAdminProduct(body: {
  id: string;
  name: string;
  collectionTag: 'Everyday Audio' | 'Premium Sound' | 'Noise Cancelling' | 'Wireless Freedom';
  oneLiner: string;
  price: number;
  wasPrice?: number | null;
  batteryHours: string;
  ancSpec: string;
  weightGrams: string;
  driverSpec: string;
  quickSpecs: [string, string, string];
  variantStyle: 'over-ear' | 'studio' | 'slim' | 'open-back';
  initialStock: number;
}): Promise<{ product: ApiProduct }> {
  return request('/api/admin/products', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function updateAdminProduct(
  productId: string,
  body: { name?: string; oneLiner?: string; price?: number; wasPrice?: number | null }
): Promise<{ product: ApiProduct }> {
  return request(`/api/admin/products/${encodeURIComponent(productId)}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}

export function updateVariantStock(
  variantId: string,
  stock: number
): Promise<{ ok: boolean; variantId: string; stock: number }> {
  return request(`/api/admin/variants/${encodeURIComponent(variantId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ stock }),
  });
}

export function updateAdminOrderStatus(
  orderId: string,
  status: OrderStatusValue
): Promise<{ ok: boolean; orderId: string; status: string }> {
  return request(`/api/admin/orders/${encodeURIComponent(orderId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}

export function fetchSourceCode(file: string): Promise<{
  file: string;
  lines: number;
  content: string;
}> {
  return request(`/api/source?file=${encodeURIComponent(file)}`, { method: 'GET' });
}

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

export interface DemoProductRecord extends ApiProduct {
  slug: string;
  archived: boolean;
}

export interface DemoOrderRecord {
  id: string;
  customerId: string | null;
  customerName: string;
  customerEmail: string;
  shippingAddress: string;
  status: DemoOrderStatus;
  paymentMode: string;
  subtotalCents?: number;
  shippingCents?: number;
  totalCents?: number;
  subtotal: number;
  shippingFee: number;
  total: number;
  isSimulated: boolean;
  timeline: DemoOrderTimelineEntry[];
  createdAt: string;
  updatedAt: string;
  items: Array<OrderItemRecord & { variant_id?: string }>;
}

export interface DemoCustomerRecord {
  id: string;
  name: string;
  email: string;
  city: string;
  segment: string;
  ordersCount: number;
  lifetimeSpendCents?: number;
  lifetimeSpend: number;
  lastOrderAt: string | null;
  recentOrders: Array<{
    id: string;
    totalCents?: number;
    total: number;
    status: DemoOrderStatus;
    createdAt: string;
  }>;
}

export interface DemoOverviewResponse {
  tenantId: string;
  role: 'demo_admin' | 'admin';
  expiresAt: string;
  tourCompleted: boolean;
  range: '7d' | '30d';
  metrics: {
    revenueCents?: number;
    revenue: number;
    ordersCount: number;
    conversionRate: number;
    avgOrderValueCents?: number;
    avgOrderValue: number;
  };
  chart: Array<{
    date: string;
    label: string;
    revenueCents?: number;
    revenue: number;
    orders: number;
  }>;
  topProducts: Array<{
    productId: string;
    name: string;
    units: number;
    revenueCents?: number;
    revenue: number;
  }>;
  products: DemoProductRecord[];
  lowStockVariants: Array<{
    productId: string;
    productName: string;
    variantId: string;
    sku: string;
    colorwayName: string;
    swatchHex: string;
    stock: number;
  }>;
  customers: DemoCustomerRecord[];
  orders: DemoOrderRecord[];
  apiLogs?: ApiLogRecord[];
  limits: {
    productsCount: number;
    maxProducts: number;
    ordersCount: number;
    maxOrders: number;
    maxTenantBytes: number;
  };
}

export async function initDemoSession(): Promise<{
  tenantId: string;
  role: 'demo_admin';
  expiresAt: string;
  tourCompleted: boolean;
  demoToken?: string;
}> {
  try {
    return await request('/api/demo-admin/session', { method: 'POST' });
  } catch {
    return await request('/api/demo-admin/session', { method: 'GET' });
  }
}

export async function exitDemoSession(): Promise<{ ok: boolean }> {
  setStoredDemoToken(null);
  return request('/api/demo-admin/session/exit', { method: 'POST' });
}

export function fetchDemoOverview(range: '7d' | '30d' = '30d'): Promise<DemoOverviewResponse> {
  return request(`/api/demo-admin/overview?range=${range}`, { method: 'GET' });
}

export function resetDemoWorkspace(range: '7d' | '30d' = '30d'): Promise<DemoOverviewResponse> {
  return request(`/api/demo-admin/reset?range=${range}`, { method: 'POST' });
}

export function completeDemoTour(): Promise<{ ok: boolean }> {
  return request('/api/demo-admin/tour-complete', { method: 'POST' });
}

export function createDemoProductApi(body: {
  id?: string;
  name: string;
  collectionTag: 'Everyday Audio' | 'Premium Sound' | 'Noise Cancelling' | 'Wireless Freedom';
  oneLiner: string;
  price: number;
  wasPrice?: number | null;
  batteryHours?: string;
  ancSpec?: string;
  weightGrams?: string;
  driverSpec?: string;
  variantStyle?: 'over-ear' | 'studio' | 'slim' | 'open-back';
  defaultColorway?: ColorwayId;
  initialStock?: number;
}): Promise<{ product: DemoProductRecord }> {
  return request('/api/demo-admin/products', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function updateDemoProductApi(
  productId: string,
  body: {
    name?: string;
    collectionTag?: 'Everyday Audio' | 'Premium Sound' | 'Noise Cancelling' | 'Wireless Freedom';
    oneLiner?: string;
    price?: number;
    wasPrice?: number | null;
    variantStyle?: 'over-ear' | 'studio' | 'slim' | 'open-back';
    defaultColorway?: ColorwayId;
    batteryHours?: string;
    ancSpec?: string;
    weightGrams?: string;
    driverSpec?: string;
    archived?: boolean;
  }
): Promise<{ product: DemoProductRecord }> {
  return request(`/api/demo-admin/products/${encodeURIComponent(productId)}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}

export function duplicateDemoProductApi(
  productId: string
): Promise<{ product: DemoProductRecord }> {
  return request(`/api/demo-admin/products/${encodeURIComponent(productId)}/duplicate`, {
    method: 'POST',
  });
}

export function deleteDemoProductApi(
  productId: string
): Promise<{ ok: boolean; deletedId: string }> {
  return request(`/api/demo-admin/products/${encodeURIComponent(productId)}`, {
    method: 'DELETE',
  });
}

export function restoreDemoProductApi(
  productId: string
): Promise<{ product: DemoProductRecord }> {
  return request(`/api/demo-admin/products/${encodeURIComponent(productId)}/restore`, {
    method: 'POST',
  });
}

export function updateDemoVariantStockApi(
  variantId: string,
  stock: number
): Promise<{ ok: boolean; variantId: string; stock: number }> {
  return request(`/api/demo-admin/variants/${encodeURIComponent(variantId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ stock }),
  });
}

export function bulkUpdateDemoStockApi(
  updates: Array<{ variantId: string; stock: number }>
): Promise<{ ok: boolean; updatedCount: number }> {
  return request('/api/demo-admin/variants/bulk-stock', {
    method: 'PATCH',
    body: JSON.stringify({ updates }),
  });
}

export function updateDemoOrderStatusApi(
  orderId: string,
  status: DemoOrderStatus
): Promise<{ order: DemoOrderRecord; emailPreview: DemoEmailPreview }> {
  return request(`/api/demo-admin/orders/${encodeURIComponent(orderId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}

export function simulateDemoOrderApi(body?: {
  productId?: string;
  colorway?: ColorwayId;
  quantity?: number;
}): Promise<{ order: DemoOrderRecord; emailPreview: DemoEmailPreview }> {
  return request('/api/demo-admin/simulate-order', {
    method: 'POST',
    body: JSON.stringify(body ?? {}),
  });
}
