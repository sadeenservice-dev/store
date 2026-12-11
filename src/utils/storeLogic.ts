import {
  COLORWAYS,
  ColorwayId,
  FREE_SHIPPING_THRESHOLD,
  PRODUCTS,
} from '../data/catalog';

export interface CartItem {
  key: string;
  productId: string;
  name: string;
  colorway: ColorwayId;
  colorwayName: string;
  unitPrice: number;
  wasPrice?: number;
  quantity: number;
}

export interface ShippingProgress {
  threshold: number;
  subtotal: number;
  remaining: number;
  percent: number;
  unlocked: boolean;
}

export const CART_STORAGE_KEY = 'orbia_cart_v1';

export function buildCartKey(productId: string, colorway: ColorwayId): string {
  return `${productId}::${colorway}`;
}

export function addItemToCart(
  items: CartItem[],
  productId: string,
  colorway: ColorwayId,
  quantity = 1
): CartItem[] {
  const product = PRODUCTS.find((p) => p.id === productId);
  if (!product || quantity <= 0) {
    return items;
  }

  const colorwayInfo = COLORWAYS[colorway] ?? COLORWAYS[product.defaultColorway];
  const key = buildCartKey(product.id, colorwayInfo.id);
  const existingIndex = items.findIndex((item) => item.key === key);

  if (existingIndex >= 0) {
    return items.map((item, idx) =>
      idx === existingIndex
        ? { ...item, quantity: Math.min(10, item.quantity + quantity) }
        : item
    );
  }

  return [
    ...items,
    {
      key,
      productId: product.id,
      name: product.name,
      colorway: colorwayInfo.id,
      colorwayName: colorwayInfo.name,
      unitPrice: product.price,
      wasPrice: product.wasPrice,
      quantity: Math.min(10, quantity),
    },
  ];
}

export function updateCartItemQuantity(
  items: CartItem[],
  key: string,
  nextQuantity: number
): CartItem[] {
  if (nextQuantity <= 0) {
    return items.filter((item) => item.key !== key);
  }
  const clamped = Math.min(10, Math.floor(nextQuantity));
  return items.map((item) => (item.key === key ? { ...item, quantity: clamped } : item));
}

export function removeCartItem(items: CartItem[], key: string): CartItem[] {
  return items.filter((item) => item.key !== key);
}

export function getCartCount(items: CartItem[]): number {
  return items.reduce((sum, item) => sum + item.quantity, 0);
}

export function calculateSubtotal(items: CartItem[]): number {
  return items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
}

export function calculateTotalSavings(items: CartItem[]): number {
  return items.reduce((sum, item) => {
    if (!item.wasPrice || item.wasPrice <= item.unitPrice) {
      return sum;
    }
    return sum + (item.wasPrice - item.unitPrice) * item.quantity;
  }, 0);
}

export function calculateFreeShippingProgress(
  subtotal: number,
  threshold = FREE_SHIPPING_THRESHOLD
): ShippingProgress {
  const safeSubtotal = Math.max(0, subtotal);
  const remaining = Math.max(0, threshold - safeSubtotal);
  const unlocked = safeSubtotal >= threshold && safeSubtotal > 0;
  const rawPercent = Math.round((safeSubtotal / threshold) * 100);
  const percent = unlocked ? 100 : Math.min(99, rawPercent);
  return {
    threshold,
    subtotal: safeSubtotal,
    remaining,
    percent,
    unlocked,
  };
}

export function formatCurrency(amount: number): string {
  return `$${amount.toLocaleString('en-US', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function loadCartFromStorage(storage?: Pick<Storage, 'getItem'>): {
  items: CartItem[];
  error: string | null;
} {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
    if (!store) {
      return { items: [], error: null };
    }
    const raw = store.getItem(CART_STORAGE_KEY);
    if (!raw) {
      return { items: [], error: null };
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return { items: [], error: 'Your saved bag could not be read, so we started a fresh one.' };
    }
    const validItems = parsed.filter(
      (entry): entry is CartItem =>
        Boolean(entry) &&
        typeof entry.key === 'string' &&
        typeof entry.productId === 'string' &&
        typeof entry.name === 'string' &&
        typeof entry.colorway === 'string' &&
        typeof entry.unitPrice === 'number' &&
        typeof entry.quantity === 'number' &&
        entry.quantity > 0
    );
    return { items: validItems, error: null };
  } catch {
    return {
      items: [],
      error: 'Saved bag data could not be loaded from browser storage.',
    };
  }
}

export function saveCartToStorage(
  items: CartItem[],
  storage?: Pick<Storage, 'setItem'>
): string | null {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
    if (!store) {
      return null;
    }
    store.setItem(CART_STORAGE_KEY, JSON.stringify(items));
    return null;
  } catch {
    return 'Cart updates stay active for this session, though browser storage is unavailable.';
  }
}

export function validateNewsletterEmail(email: string): { valid: boolean; message: string } {
  const trimmed = email.trim();
  if (!trimmed) {
    return { valid: false, message: 'Enter an email address to preview the newsletter confirmation.' };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return { valid: false, message: 'That doesn’t look like a valid email address.' };
  }
  return {
    valid: true,
    message: 'Preview subscribed. Concept demo only, no email was sent.',
  };
}
