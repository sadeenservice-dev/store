import { describe, expect, it } from 'vitest';
import {
  addItemToCart,
  calculateFreeShippingProgress,
  calculateSubtotal,
  calculateTotalSavings,
  getCartCount,
  loadCartFromStorage,
  removeCartItem,
  saveCartToStorage,
  updateCartItemQuantity,
  validateNewsletterEmail,
} from './storeLogic';

describe('storeLogic pure cart & pricing utilities', () => {
  it('adds new colorway variants and increments existing variants', () => {
    let cart = addItemToCart([], 'orbia-one', 'midnight');
    expect(cart).toHaveLength(1);
    expect(cart[0].quantity).toBe(1);
    expect(cart[0].colorwayName).toBe('Midnight');

    cart = addItemToCart(cart, 'orbia-one', 'midnight');
    expect(cart).toHaveLength(1);
    expect(cart[0].quantity).toBe(2);

    cart = addItemToCart(cart, 'orbia-one', 'sage');
    expect(cart).toHaveLength(2);
    expect(getCartCount(cart)).toBe(3);
  });

  it('handles quantity steppers, totals, savings, and item removal', () => {
    let cart = addItemToCart([], 'orbia-air', 'sky');
    const key = cart[0].key;

    cart = updateCartItemQuantity(cart, key, 3);
    expect(cart[0].quantity).toBe(3);
    expect(calculateSubtotal(cart)).toBe(249 * 3);
    expect(calculateTotalSavings(cart)).toBe(30 * 3);

    cart = updateCartItemQuantity(cart, key, 0);
    expect(cart).toHaveLength(0);

    let cart2 = addItemToCart([], 'orbia-studio', 'stone');
    cart2 = removeCartItem(cart2, cart2[0].key);
    expect(cart2).toHaveLength(0);
  });

  it('tracks the $250 free-shipping threshold without rounding $249 to 100%', () => {
    const empty = calculateFreeShippingProgress(0);
    expect(empty.remaining).toBe(250);
    expect(empty.unlocked).toBe(false);

    const airOnly = calculateFreeShippingProgress(249);
    expect(airOnly.remaining).toBe(1);
    expect(airOnly.percent).toBe(99);
    expect(airOnly.unlocked).toBe(false);

    const unlocked = calculateFreeShippingProgress(349);
    expect(unlocked.remaining).toBe(0);
    expect(unlocked.percent).toBe(100);
    expect(unlocked.unlocked).toBe(true);
  });

  it('persists and recovers cleanly from corrupt browser storage', () => {
    const memory: Record<string, string> = {};
    const mockStorage = {
      getItem: (k: string) => memory[k] ?? null,
      setItem: (k: string, v: string) => {
        memory[k] = v;
      },
    };

    const emptyLoaded = loadCartFromStorage(mockStorage);
    expect(emptyLoaded.items).toHaveLength(0);
    expect(emptyLoaded.error).toBeNull();

    const initial = addItemToCart([], 'orbia-one', 'sage');
    expect(saveCartToStorage(initial, mockStorage)).toBeNull();

    const loaded = loadCartFromStorage(mockStorage);
    expect(loaded.error).toBeNull();
    expect(loaded.items).toHaveLength(1);
    expect(loaded.items[0].colorway).toBe('sage');

    const corruptLoaded = loadCartFromStorage({ getItem: () => '{bad json' });
    expect(corruptLoaded.items).toHaveLength(0);
    expect(corruptLoaded.error).toBeTruthy();
  });

  it('validates newsletter email inputs cleanly', () => {
    expect(validateNewsletterEmail('').valid).toBe(false);
    expect(validateNewsletterEmail('not-an-email').valid).toBe(false);
    expect(validateNewsletterEmail('designer@orbia.concept').valid).toBe(true);
  });
});
