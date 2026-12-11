import { COLORWAYS, ColorwayId, PRODUCTS } from '../../data/catalog';
import {
  DemoCustomerRecord,
  DemoEmailPreview,
  DemoOrderRecord,
  DemoOrderStatus,
  DemoOverviewResponse,
  DemoProductRecord,
} from '../../lib/api';

export interface DemoCategoryRecord {
  id: string;
  name: string;
  slug: string;
  description: string;
  badgeText: string;
  featured: boolean;
  isSystem: boolean;
}

export interface DemoDiscountRecord {
  id: string;
  code: string;
  description: string;
  kind: 'percentage' | 'fixed' | 'free_shipping';
  value: number;
  minOrderDollars: number;
  active: boolean;
  usageCount: number;
  expiresAt: string;
}

export interface DemoReviewRecord {
  id: string;
  productId: string;
  productName: string;
  colorwayName: string;
  customerName: string;
  rating: number;
  title: string;
  body: string;
  verified: boolean;
  status: 'published' | 'hidden';
  adminReply: string | null;
  createdAt: string;
}

export interface DemoMediaAsset {
  id: string;
  title: string;
  altText: string;
  variantStyle: 'over-ear' | 'studio' | 'slim' | 'open-back';
  defaultColorway: ColorwayId;
  customImageUrl?: string | null;
  assignedProductId?: string | null;
  dimensions: string;
  format: 'SVG Studio Vector' | 'Custom Image Preview';
  createdAt: string;
}

export interface DemoStoreSettings {
  storeName: string;
  supportEmail: string;
  currencyCode: 'USD' | 'EUR' | 'GBP';
  freeShippingThreshold: number;
  flatShippingFee: number;
  trialDays: number;
  warrantyYears: number;
  lowStockThreshold: number;
  autoTaxEnabled: boolean;
  orderConfirmationPreviewEnabled: boolean;
  storefrontAnnouncement: string;
}

export interface ExtendedDemoSandboxState {
  categories: DemoCategoryRecord[];
  discounts: DemoDiscountRecord[];
  reviews: DemoReviewRecord[];
  mediaAssets: DemoMediaAsset[];
  settings: DemoStoreSettings;
}

const OVERVIEW_STORAGE_KEY = 'orbia_demo_overview_fallback_v1';
const EXTENDED_STORAGE_KEY = 'orbia_demo_extended_sandbox_v1';

const DEFAULT_CATEGORIES: DemoCategoryRecord[] = [
  {
    id: 'cat-noise-cancelling',
    name: 'Noise Cancelling',
    slug: 'noise-cancelling',
    description: 'Closed-back headphones built for flights, trains, and shared workspaces.',
    badgeText: 'Flagship ANC',
    featured: true,
    isSystem: true,
  },
  {
    id: 'cat-premium-sound',
    name: 'Premium Sound',
    slug: 'premium-sound',
    description: 'Reference-tuned acoustic models for mixing, mastering, and critical listening.',
    badgeText: 'Studio Reference',
    featured: true,
    isSystem: true,
  },
  {
    id: 'cat-wireless-freedom',
    name: 'Wireless Freedom',
    slug: 'wireless-freedom',
    description: 'Featherweight everyday Bluetooth headphones for long commutes and walks.',
    badgeText: 'Featherweight',
    featured: true,
    isSystem: true,
  },
  {
    id: 'cat-everyday-audio',
    name: 'Everyday Audio',
    slug: 'everyday-audio',
    description: 'Balanced daily drivers and open-back desk headphones with replaceable cushions.',
    badgeText: 'Daily Listening',
    featured: false,
    isSystem: true,
  },
];

const DEFAULT_DISCOUNTS: DemoDiscountRecord[] = [
  {
    id: 'disc-quiet20',
    code: 'QUIET20',
    description: '$40 off orders over $300 across all flagship over-ear models.',
    kind: 'fixed',
    value: 40,
    minOrderDollars: 300,
    active: true,
    usageCount: 18,
    expiresAt: '2027-03-31',
  },
  {
    id: 'disc-studio15',
    code: 'STUDIO15',
    description: '15% off studio reference and open-back models for home setups.',
    kind: 'percentage',
    value: 15,
    minOrderDollars: 250,
    active: true,
    usageCount: 11,
    expiresAt: '2027-06-30',
  },
  {
    id: 'disc-welcome10',
    code: 'WELCOME10',
    description: '10% welcome discount for first-time newsletter subscribers.',
    kind: 'percentage',
    value: 10,
    minOrderDollars: 100,
    active: true,
    usageCount: 24,
    expiresAt: '2027-12-31',
  },
  {
    id: 'disc-freeship',
    code: 'FREESHIP',
    description: 'Waives the $12 shipping fee on orders under the $300 threshold.',
    kind: 'free_shipping',
    value: 12,
    minOrderDollars: 0,
    active: false,
    usageCount: 9,
    expiresAt: '2027-05-15',
  },
];

const DEFAULT_REVIEWS: DemoReviewRecord[] = [
  {
    id: 'rev-101',
    productId: 'orbia-one',
    productName: 'ORBIA One',
    colorwayName: 'Midnight',
    customerName: 'Clara Vance',
    rating: 5,
    title: 'Wore them on a 10-hour flight to Tokyo without ear fatigue',
    body: 'Most noise cancelling headphones press hard against my glasses after two hours. The memory-foam cups on the ORBIA One seal out cabin rumble without that tight clamping feeling.',
    verified: true,
    status: 'published',
    adminReply: 'Thanks Clara! The magnesium yoke was tuned specifically to keep side pressure low with glasses.',
    createdAt: '2026-11-28',
  },
  {
    id: 'rev-102',
    productId: 'orbia-studio',
    productName: 'ORBIA Studio',
    colorwayName: 'Stone',
    customerName: 'Marcus Chen',
    rating: 5,
    title: 'Honest midrange and zero bass bloat over USB-C',
    body: 'I bought these to check vocal mixes away from my studio monitors. The wired USB-C DAC mode is clean, and the magnetic cushions snap off in two seconds for cleaning.',
    verified: true,
    status: 'published',
    adminReply: null,
    createdAt: '2026-11-25',
  },
  {
    id: 'rev-103',
    productId: 'orbia-air',
    productName: 'ORBIA Air',
    colorwayName: 'Sage',
    customerName: 'Elena Rostova',
    rating: 4,
    title: 'Lightest over-ears I own, great for train commutes',
    body: 'At 195 grams you barely notice them in a backpack. ANC is slightly lighter than the ORBIA One, which makes sense for the slimmer cups, but battery life easily lasts me two weeks.',
    verified: true,
    status: 'published',
    adminReply: null,
    createdAt: '2026-11-21',
  },
  {
    id: 'rev-104',
    productId: 'orbia-open',
    productName: 'ORBIA Open',
    colorwayName: 'Sky',
    customerName: 'Devon Brooks',
    rating: 5,
    title: 'Wide soundstage for late-night acoustic sessions',
    body: 'If you listen in a quiet room, the open-back grill gives instruments real breathing room. Guitar strings and piano decay sound much more natural than on sealed cups.',
    verified: true,
    status: 'published',
    adminReply: 'Glad you are enjoying the open-back tuning, Devon!',
    createdAt: '2026-11-18',
  },
  {
    id: 'rev-105',
    productId: 'orbia-one',
    productName: 'ORBIA One',
    colorwayName: 'Sage',
    customerName: 'Hannah Park',
    rating: 5,
    title: 'Physical volume wheel beats touch swipe panels every time',
    body: 'So glad ORBIA kept real tactile controls instead of finicky touch pads that trigger whenever you adjust your hood in the rain.',
    verified: true,
    status: 'published',
    adminReply: null,
    createdAt: '2026-11-14',
  },
];

const DEFAULT_MEDIA_ASSETS: DemoMediaAsset[] = [
  {
    id: 'media-over-ear',
    title: 'ORBIA One: Acoustic Over-Ear Silhouette',
    altText: 'ORBIA One flagship over-ear headphones with anodized aluminum yoke',
    variantStyle: 'over-ear',
    defaultColorway: 'midnight',
    assignedProductId: 'orbia-one',
    dimensions: '1200 × 1200 px (Vector)',
    format: 'SVG Studio Vector',
    createdAt: '2026-11-01',
  },
  {
    id: 'media-studio',
    title: 'ORBIA Studio: Dual-Ring Reference Shell',
    altText: 'ORBIA Studio closed-back monitor headphones with machined acoustic ring',
    variantStyle: 'studio',
    defaultColorway: 'stone',
    assignedProductId: 'orbia-studio',
    dimensions: '1200 × 1200 px (Vector)',
    format: 'SVG Studio Vector',
    createdAt: '2026-11-01',
  },
  {
    id: 'media-slim',
    title: 'ORBIA Air: Commuter Slim Frame',
    altText: 'ORBIA Air lightweight wireless commuter headphones',
    variantStyle: 'slim',
    defaultColorway: 'sage',
    assignedProductId: 'orbia-air',
    dimensions: '1200 × 1200 px (Vector)',
    format: 'SVG Studio Vector',
    createdAt: '2026-11-01',
  },
  {
    id: 'media-open-back',
    title: 'ORBIA Open: Perforated Lattice Grill',
    altText: 'ORBIA Open open-back acoustic reference headphones',
    variantStyle: 'open-back',
    defaultColorway: 'sky',
    assignedProductId: 'orbia-open',
    dimensions: '1200 × 1200 px (Vector)',
    format: 'SVG Studio Vector',
    createdAt: '2026-11-01',
  },
];

const DEFAULT_SETTINGS: DemoStoreSettings = {
  storeName: 'ORBIA Acoustic Hardware',
  supportEmail: 'concierge@orbia.concept',
  currencyCode: 'USD',
  freeShippingThreshold: 300,
  flatShippingFee: 12,
  trialDays: 30,
  warrantyYears: 2,
  lowStockThreshold: 8,
  autoTaxEnabled: true,
  orderConfirmationPreviewEnabled: true,
  storefrontAnnouncement: 'Free shipping over $300 · 30-day home audition · 2-year warranty',
};

export function getInitialExtendedSandboxState(): ExtendedDemoSandboxState {
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(EXTENDED_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<ExtendedDemoSandboxState>;
        if (
          Array.isArray(parsed.categories) &&
          Array.isArray(parsed.discounts) &&
          Array.isArray(parsed.reviews) &&
          Array.isArray(parsed.mediaAssets) &&
          parsed.settings
        ) {
          return parsed as ExtendedDemoSandboxState;
        }
      }
    } catch {
      // fall through to defaults
    }
  }
  return {
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    discounts: DEFAULT_DISCOUNTS.map((d) => ({ ...d })),
    reviews: DEFAULT_REVIEWS.map((r) => ({ ...r })),
    mediaAssets: DEFAULT_MEDIA_ASSETS.map((m) => ({ ...m })),
    settings: { ...DEFAULT_SETTINGS },
  };
}

export function saveExtendedSandboxState(state: ExtendedDemoSandboxState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(EXTENDED_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

export function resetExtendedSandboxState(): ExtendedDemoSandboxState {
  const fresh: ExtendedDemoSandboxState = {
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    discounts: DEFAULT_DISCOUNTS.map((d) => ({ ...d })),
    reviews: DEFAULT_REVIEWS.map((r) => ({ ...r })),
    mediaAssets: DEFAULT_MEDIA_ASSETS.map((m) => ({ ...m })),
    settings: { ...DEFAULT_SETTINGS },
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(EXTENDED_STORAGE_KEY, JSON.stringify(fresh));
      window.localStorage.removeItem(OVERVIEW_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }
  return fresh;
}

const SEED_STOCK_MATRIX: Record<string, Record<ColorwayId, number>> = {
  'orbia-one': { midnight: 16, stone: 14, sage: 11, sky: 5 },
  'orbia-studio': { midnight: 9, stone: 12, sage: 7, sky: 6 },
  'orbia-air': { midnight: 22, stone: 19, sage: 15, sky: 10 },
  'orbia-open': { midnight: 11, stone: 13, sage: 8, sky: 4 },
};

const SYNTHETIC_CUSTOMERS: Array<{
  id: string;
  name: string;
  email: string;
  city: string;
  segment: string;
}> = [
  { id: 'c01', name: 'Nora Lindqvist', email: 'nora.lindqvist@demo.orbia.example', city: 'Stockholm, SE', segment: 'Repeat Studio' },
  { id: 'c02', name: 'Marcus Vance', email: 'marcus.vance@demo.orbia.example', city: 'Seattle, US', segment: 'First-time Buyer' },
  { id: 'c03', name: 'Hana Takahashi', email: 'hana.takahashi@demo.orbia.example', city: 'Tokyo, JP', segment: 'VIP Collector' },
  { id: 'c04', name: 'Devon Brooks', email: 'devon.brooks@demo.orbia.example', city: 'Toronto, CA', segment: 'Commuter' },
  { id: 'c05', name: 'Claire Moreau', email: 'claire.moreau@demo.orbia.example', city: 'Lyon, FR', segment: 'Sound Designer' },
  { id: 'c06', name: 'Tariq Al-Mansoor', email: 'tariq.mansoor@demo.orbia.example', city: 'Chicago, US', segment: 'Repeat Studio' },
  { id: 'c07', name: 'Elena Rostova', email: 'elena.rostova@demo.orbia.example', city: 'Berlin, DE', segment: 'Mastering Engineer' },
  { id: 'c08', name: 'Samir Patel', email: 'samir.patel@demo.orbia.example', city: 'Austin, US', segment: 'Commuter' },
  { id: 'c09', name: 'Freja Holm', email: 'freja.holm@demo.orbia.example', city: 'Copenhagen, DK', segment: 'Gift Buyer' },
  { id: 'c10', name: 'Lucas Meyer', email: 'lucas.meyer@demo.orbia.example', city: 'Zurich, CH', segment: 'VIP Collector' },
  { id: 'c11', name: 'Maya Chen', email: 'maya.chen@demo.orbia.example', city: 'San Francisco, US', segment: 'Repeat Studio' },
  { id: 'c12', name: 'Owen Gallagher', email: 'owen.gallagher@demo.orbia.example', city: 'Dublin, IE', segment: 'First-time Buyer' },
  { id: 'c13', name: 'Sofia Rossi', email: 'sofia.rossi@demo.orbia.example', city: 'Milan, IT', segment: 'Sound Designer' },
  { id: 'c14', name: 'Kenji Sato', email: 'kenji.sato@demo.orbia.example', city: 'Osaka, JP', segment: 'Mastering Engineer' },
  { id: 'c15', name: 'Amara Okafor', email: 'amara.okafor@demo.orbia.example', city: 'London, UK', segment: 'Repeat Studio' },
  { id: 'c16', name: 'Henrik Solberg', email: 'henrik.solberg@demo.orbia.example', city: 'Oslo, NO', segment: 'Commuter' },
  { id: 'c17', name: 'Isabella Cruz', email: 'isabella.cruz@demo.orbia.example', city: 'Madrid, ES', segment: 'First-time Buyer' },
  { id: 'c18', name: 'Liam Murphy', email: 'liam.murphy@demo.orbia.example', city: 'Melbourne, AU', segment: 'Commuter' },
  { id: 'c19', name: 'Chloe Bernard', email: 'chloe.bernard@demo.orbia.example', city: 'Montreal, CA', segment: 'Gift Buyer' },
  { id: 'c20', name: 'Jonas Weber', email: 'jonas.weber@demo.orbia.example', city: 'Munich, DE', segment: 'Mastering Engineer' },
  { id: 'c21', name: 'Priya Nair', email: 'priya.nair@demo.orbia.example', city: 'Singapore, SG', segment: 'VIP Collector' },
  { id: 'c22', name: 'Mateo Silva', email: 'mateo.silva@demo.orbia.example', city: 'Lisbon, PT', segment: 'Sound Designer' },
  { id: 'c23', name: 'Zoe Kim', email: 'zoe.kim@demo.orbia.example', city: 'Seoul, KR', segment: 'Repeat Studio' },
  { id: 'c24', name: 'Noah Bennett', email: 'noah.bennett@demo.orbia.example', city: 'Portland, US', segment: 'Commuter' },
  { id: 'c25', name: 'Anika Van Dijk', email: 'anika.vandijk@demo.orbia.example', city: 'Amsterdam, NL', segment: 'First-time Buyer' },
];

function buildDefaultProducts(): DemoProductRecord[] {
  return PRODUCTS.map((p) => {
    const colorMap = SEED_STOCK_MATRIX[p.id] ?? { midnight: 12, stone: 12, sage: 10, sky: 8 };
    const variants = (Object.keys(COLORWAYS) as ColorwayId[]).map((colorId) => {
      const c = COLORWAYS[colorId];
      return {
        id: `${p.id}__${colorId}`,
        sku: `${p.id.toUpperCase()}-${colorId.slice(0, 3).toUpperCase()}`,
        colorway: colorId,
        colorwayName: c.name,
        swatchHex: c.swatchHex,
        stock: colorMap[colorId] ?? 10,
      };
    });
    return {
      ...p,
      slug: p.id,
      archived: false,
      status: 'active',
      variants,
    };
  });
}

function buildDefaultOrders(products: DemoProductRecord[]): DemoOrderRecord[] {
  const statuses: DemoOrderStatus[] = ['delivered', 'shipped', 'packed', 'paid', 'pending'];
  const now = Date.now();
  const orders: DemoOrderRecord[] = [];

  for (let i = 0; i < 30; i++) {
    const cust = SYNTHETIC_CUSTOMERS[i % SYNTHETIC_CUSTOMERS.length];
    const prod = products[i % products.length];
    const variant = prod.variants[i % prod.variants.length];
    const qty = i % 5 === 0 ? 2 : 1;
    const subtotal = prod.price * qty;
    const shippingFee = subtotal >= 300 ? 0 : 12;
    const total = subtotal + shippingFee;
    const daysAgo = Math.floor((i * 29) / 30);
    const createdDate = new Date(now - daysAgo * 86_400_000 - (i % 7) * 3_600_000);
    const iso = createdDate.toISOString();
    const status = statuses[i % statuses.length];
    const orderId = `ORD-DEMO-${String(1030 - i)}`;

    orders.push({
      id: orderId,
      customerId: cust.id,
      customerName: cust.name,
      customerEmail: cust.email,
      shippingAddress: `${120 + i * 7} Acoustic Way, ${cust.city}`,
      status,
      paymentMode: 'STRIPE_TEST',
      subtotal,
      shippingFee,
      total,
      isSimulated: i === 0,
      timeline: [
        {
          status: 'paid',
          label: 'Payment authorized in Stripe test mode',
          timestamp: iso.slice(0, 19).replace('T', ' '),
        },
        ...(status !== 'paid' && status !== 'pending'
          ? [
              {
                status,
                label: `Order marked ${status} by warehouse team`,
                timestamp: iso.slice(0, 19).replace('T', ' '),
              },
            ]
          : []),
      ],
      createdAt: iso,
      updatedAt: iso,
      items: [
        {
          id: `item-${orderId}-1`,
          product_id: prod.id,
          product_name: prod.name,
          colorway_name: variant.colorwayName,
          unit_price: prod.price,
          quantity: qty,
        },
      ],
    });
  }

  return orders;
}

export function recomputeOverviewDerivedData(
  base: DemoOverviewResponse,
  range: '7d' | '30d'
): DemoOverviewResponse {
  const days = range === '7d' ? 7 : 30;
  const cutoffMs = Date.now() - days * 86_400_000;

  const activeOrders = base.orders.filter((o) => {
    const t = Date.parse(o.createdAt);
    return (Number.isNaN(t) || t >= cutoffMs) && o.status !== 'refunded';
  });

  const revenue = activeOrders.reduce((sum, o) => sum + o.total, 0);
  const ordersCount = activeOrders.length;
  const avgOrderValue = ordersCount > 0 ? Math.round(revenue / ordersCount) : 0;

  // Build daily chart points
  const chart: DemoOverviewResponse['chart'] = [];
  for (let d = days - 1; d >= 0; d--) {
    const dt = new Date(Date.now() - d * 86_400_000);
    const dateKey = dt.toISOString().slice(0, 10);
    const label = dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const dayOrders = base.orders.filter(
      (o) => o.createdAt.slice(0, 10) === dateKey && o.status !== 'refunded'
    );
    const dayRev = dayOrders.reduce((s, o) => s + o.total, 0);
    chart.push({
      date: dateKey,
      label,
      revenue: dayRev,
      orders: dayOrders.length,
    });
  }

  // Top products
  const prodTotals = new Map<string, { productId: string; name: string; units: number; revenue: number }>();
  for (const ord of activeOrders) {
    for (const item of ord.items) {
      const existing = prodTotals.get(item.product_id) ?? {
        productId: item.product_id,
        name: item.product_name,
        units: 0,
        revenue: 0,
      };
      existing.units += item.quantity;
      existing.revenue += item.unit_price * item.quantity;
      prodTotals.set(item.product_id, existing);
    }
  }
  const topProducts = Array.from(prodTotals.values()).sort((a, b) => b.revenue - a.revenue);

  // Low stock variants (<= 8 units)
  const lowStockVariants: DemoOverviewResponse['lowStockVariants'] = [];
  for (const prod of base.products) {
    if (prod.archived) continue;
    for (const v of prod.variants) {
      if (v.stock <= 8) {
        lowStockVariants.push({
          productId: prod.id,
          productName: prod.name,
          variantId: v.id,
          sku: v.sku,
          colorwayName: v.colorwayName,
          swatchHex: v.swatchHex,
          stock: v.stock,
        });
      }
    }
  }

  // Recompute customer summaries from orders
  const customers: DemoCustomerRecord[] = SYNTHETIC_CUSTOMERS.map((cust) => {
    const custOrders = base.orders.filter(
      (o) => o.customerId === cust.id || o.customerEmail === cust.email
    );
    const lifetimeSpend = custOrders.reduce((s, o) => s + o.total, 0);
    return {
      ...cust,
      ordersCount: custOrders.length,
      lifetimeSpend,
      lastOrderAt: custOrders[0]?.createdAt ?? null,
      recentOrders: custOrders.slice(0, 4).map((o) => ({
        id: o.id,
        total: o.total,
        status: o.status,
        createdAt: o.createdAt,
      })),
    };
  });

  return {
    ...base,
    range,
    metrics: {
      revenue,
      ordersCount,
      conversionRate: 3.8,
      avgOrderValue,
    },
    chart,
    topProducts,
    lowStockVariants,
    customers,
    limits: {
      ...base.limits,
      productsCount: base.products.length,
      ordersCount: base.orders.length,
    },
  };
}

export function getLocalDemoOverview(range: '7d' | '30d' = '30d'): DemoOverviewResponse {
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(OVERVIEW_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as DemoOverviewResponse;
        if (parsed && Array.isArray(parsed.products) && Array.isArray(parsed.orders)) {
          return recomputeOverviewDerivedData(parsed, range);
        }
      }
    } catch {
      // fall back to fresh seed
    }
  }

  const products = buildDefaultProducts();
  const orders = buildDefaultOrders(products);
  const initial: DemoOverviewResponse = {
    tenantId: 'demo_local_sandbox',
    role: 'demo_admin',
    expiresAt: new Date(Date.now() + 86_400_000).toISOString().slice(0, 19).replace('T', ' '),
    tourCompleted: false,
    range,
    metrics: {
      revenue: 0,
      ordersCount: 0,
      conversionRate: 3.8,
      avgOrderValue: 0,
    },
    chart: [],
    topProducts: [],
    products,
    lowStockVariants: [],
    customers: [],
    orders,
    apiLogs: [],
    limits: {
      productsCount: products.length,
      maxProducts: 20,
      ordersCount: orders.length,
      maxOrders: 60,
      maxTenantBytes: 5_242_880,
    },
  };

  const computed = recomputeOverviewDerivedData(initial, range);
  saveLocalDemoOverview(computed);
  return computed;
}

export function saveLocalDemoOverview(overview: DemoOverviewResponse): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(OVERVIEW_STORAGE_KEY, JSON.stringify(overview));
  } catch {
    // ignore storage quota errors
  }
}

export function buildSimulatedEmailPreview(order: DemoOrderRecord): DemoEmailPreview {
  return {
    to: order.customerEmail,
    subject: `Order ${order.id} update: ${order.status.toUpperCase()}`,
    headline: 'Simulated transactional email',
    body: `Hi ${order.customerName}, your ORBIA order (${order.id}) for ${order.items
      .map((i) => `${i.product_name} ×${i.quantity}`)
      .join(', ')} is now ${order.status}.`,
    simulatedNote: 'Real SMTP delivery is disabled in demo mode. Preview shown in-browser only.',
  };
}
