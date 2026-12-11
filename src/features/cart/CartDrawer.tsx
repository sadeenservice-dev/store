import React, { useEffect, useRef, useState } from 'react';
import { HeadphoneSvg } from '../../components/HeadphoneSvg';
import { CheckIcon, CloseIcon, MinusIcon, PlusIcon } from '../../components/Icons';
import { PRODUCTS } from '../../data/catalog';
import {
  CheckoutResponse,
  submitCheckout,
  triggerTestStripeWebhook,
} from '../../lib/api';
import {
  calculateFreeShippingProgress,
  calculateSubtotal,
  calculateTotalSavings,
  CartItem,
  formatCurrency,
} from '../../utils/storeLogic';
import { useAuth } from '../auth/AuthContext';

interface CartDrawerProps {
  isOpen: boolean;
  items: CartItem[];
  storageError: string | null;
  onClose: () => void;
  onUpdateQuantity: (key: string, nextQuantity: number) => void;
  onRemoveItem: (key: string) => void;
  onClearCart: () => void;
  onOrderCompleted: () => void;
  onNavigateAccount?: () => void;
}

type DrawerStep = 'bag' | 'checkout' | 'confirmation';

export const CartDrawer: React.FC<CartDrawerProps> = ({
  isOpen,
  items,
  storageError,
  onClose,
  onUpdateQuantity,
  onRemoveItem,
  onClearCart,
  onOrderCompleted,
  onNavigateAccount,
}) => {
  const { user } = useAuth();
  const [step, setStep] = useState<DrawerStep>('bag');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [checkoutResult, setCheckoutResult] = useState<CheckoutResponse | null>(null);
  const [orderStatus, setOrderStatus] = useState<'pending' | 'paid'>('pending');
  const [confirmingWebhook, setConfirmingWebhook] = useState(false);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const touchStartYRef = useRef<number | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  const subtotal = calculateSubtotal(items);
  const savings = calculateTotalSavings(items);
  const shipping = calculateFreeShippingProgress(subtotal);
  const shippingFee = items.length > 0 && !shipping.unlocked ? 12 : 0;

  useEffect(() => {
    if (user) {
      setFullName((prev) => prev || user.name);
      setEmail((prev) => prev || user.email);
    }
  }, [user]);

  useEffect(() => {
    if (!isOpen) return;
    setDragOffsetY(0);
    closeBtnRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) {
      setStep('bag');
      setErrorMsg(null);
      setDragOffsetY(0);
    }
  }, [isOpen]);

  if (!isOpen) {
    return null;
  }

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartYRef.current = e.touches[0]?.clientY ?? null;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (touchStartYRef.current === null) return;
    const delta = (e.touches[0]?.clientY ?? 0) - touchStartYRef.current;
    if (delta > 0) {
      setDragOffsetY(delta);
    }
  };

  const handleTouchEnd = () => {
    if (dragOffsetY > 72) {
      setDragOffsetY(0);
      touchStartYRef.current = null;
      onClose();
      return;
    }
    setDragOffsetY(0);
    touchStartYRef.current = null;
  };

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (fullName.trim().length < 2) {
      setErrorMsg('Enter your full name (at least 2 characters) for the shipping label.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMsg('Enter a valid email address like name@domain.com to receive your test receipt.');
      return;
    }
    if (shippingAddress.trim().length < 6) {
      setErrorMsg('Enter your street address, city, and postal code (at least 6 characters).');
      return;
    }

    setSubmitting(true);
    try {
      const response = await submitCheckout({
        fullName: fullName.trim(),
        email: email.trim(),
        shippingAddress: shippingAddress.trim(),
        items: items.map((i) => ({
          productId: i.productId,
          colorway: i.colorway,
          quantity: i.quantity,
        })),
      });
      setCheckoutResult(response);
      setOrderStatus(response.order.status === 'paid' ? 'paid' : 'pending');
      onClearCart();
      onOrderCompleted();
      setStep('confirmation');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Checkout could not be started. Please check your details and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTriggerWebhook = async () => {
    if (!checkoutResult) return;
    setConfirmingWebhook(true);
    setErrorMsg(null);
    try {
      const res = await triggerTestStripeWebhook({
        orderId: checkoutResult.order.id,
        sessionId: checkoutResult.checkout.sessionId,
      });
      if (String(res.status).toLowerCase() === 'paid') {
        setOrderStatus('paid');
      }
      onOrderCompleted();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Webhook simulation failed.');
    } finally {
      setConfirmingWebhook(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-stretch justify-end">
      <div
        className="fixed inset-0 bg-black/45 backdrop-blur-[2px] transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Shopping cart"
        data-testid="cart-drawer"
        data-explain="cart-drawer"
        style={{
          transform: dragOffsetY > 0 ? `translateY(${dragOffsetY}px)` : undefined,
        }}
        className="nv-explain-panel-anim relative z-10 w-full md:w-[460px] max-h-[90dvh] md:max-h-none md:h-full rounded-t-3xl md:rounded-none bg-[var(--nv-elevated)] text-[var(--nv-ink)] border-t md:border-t-0 md:border-l border-[var(--nv-border)] shadow-2xl flex flex-col overflow-hidden transition-transform duration-150"
      >
        {/* Mobile Swipe-Down Drag Handle + Sheet Header */}
        <div
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          className="shrink-0"
        >
          <div className="md:hidden flex justify-center pt-3 pb-1">
            <span className="w-11 h-1.5 rounded-full bg-[var(--nv-border-strong)]" aria-hidden="true" />
          </div>

          <div className="px-5 sm:px-6 py-3.5 border-b border-[var(--nv-border)] flex items-center justify-between gap-3">
            <div>
              <h2 className="font-serif-editorial text-2xl font-normal">
                {step === 'checkout'
                  ? 'Checkout'
                  : step === 'confirmation'
                  ? 'Order reserved'
                  : 'Your bag'}
              </h2>
              <p className="text-xs text-[var(--nv-muted)]">
                {user ? `Synced to ${user.email}` : 'Guest bag · merges on sign-in'}
              </p>
            </div>
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Close cart"
              className="min-w-[44px] min-h-[44px] rounded-full border border-[var(--nv-border)] flex items-center justify-center text-[var(--nv-ink)] hover:bg-[var(--nv-surface)] transition-colors cursor-pointer"
            >
              <CloseIcon className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Free-shipping bar fixed at top of sheet */}
        {step === 'bag' && (
          <div
            data-explain="free-shipping-bar"
            className="shrink-0 px-5 sm:px-6 py-3.5 bg-[var(--nv-surface)] border-b border-[var(--nv-border)]"
          >
            <p
              className="text-xs font-medium text-[var(--nv-ink)] mb-2 tabular-nums"
              data-testid="shipping-progress-text"
            >
              {items.length === 0
                ? `Free 2-day shipping on orders over ${formatCurrency(shipping.threshold)}.`
                : shipping.unlocked
                ? 'You’ve unlocked free 2-day shipping.'
                : `You’re ${formatCurrency(shipping.remaining)} away from free shipping.`}
            </p>
            <div className="h-1.5 w-full rounded-full bg-[var(--nv-border)] overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--nv-accent)] transition-all duration-300"
                style={{ width: `${shipping.percent}%` }}
              />
            </div>
          </div>
        )}

        {storageError && (
          <div
            role="alert"
            className="mx-5 sm:mx-6 mt-4 p-3 rounded-xl bg-[var(--nv-surface)] border border-[var(--nv-border-strong)] text-xs text-[var(--nv-muted)] shrink-0"
          >
            {storageError}
          </div>
        )}

        {/* Scrollable Sheet Content */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5">
          {step === 'confirmation' && checkoutResult ? (
            <div className="space-y-5" data-testid="checkout-confirmation-view">
              <div className="rounded-2xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--nv-ink)]">
                    Test mode, no real payments
                  </span>
                  <span
                    data-testid="order-status-badge"
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                      orderStatus === 'paid'
                        ? 'bg-[var(--nv-accent)] text-[var(--nv-accent-ink)]'
                        : 'bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-[var(--nv-ink)]'
                    }`}
                  >
                    {orderStatus.toUpperCase()}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-[var(--nv-muted)]">
                  Order <span className="font-mono text-[var(--nv-ink)]">{checkoutResult.order.id}</span> reserved stock inside an atomic SQLite transaction and created Stripe test session{' '}
                  <span className="font-mono text-[var(--nv-ink)]">{checkoutResult.checkout.sessionId}</span>.
                </p>
              </div>

              <div className="space-y-2 text-sm border-y border-[var(--nv-border)] py-3">
                {checkoutResult.order.items.map((line) => (
                  <div key={line.variantId} className="flex items-center justify-between gap-3">
                    <span>
                      {line.productName} ({line.colorwayName}) × {line.quantity}
                    </span>
                    <span className="tabular-nums font-medium">
                      {formatCurrency(line.unitPrice * line.quantity)}
                    </span>
                  </div>
                ))}
                <div className="flex items-center justify-between pt-2 border-t border-[var(--nv-border)] font-semibold tabular-nums">
                  <span>Total</span>
                  <span>{formatCurrency(checkoutResult.order.total)}</span>
                </div>
              </div>

              {errorMsg && (
                <p role="alert" className="text-sm text-red-700 dark:text-red-400">
                  {errorMsg}
                </p>
              )}

              <div className="space-y-2.5 pb-safe">
                {orderStatus !== 'paid' ? (
                  <button
                    type="button"
                    disabled={confirmingWebhook}
                    onClick={handleTriggerWebhook}
                    data-testid="simulate-webhook-btn"
                    className="w-full min-h-[48px] py-3 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-base sm:text-sm font-medium hover:bg-[var(--nv-accent-hover)] disabled:opacity-60 cursor-pointer"
                  >
                    {confirmingWebhook
                      ? 'Dispatching webhook...'
                      : 'Complete test payment (Stripe webhook)'}
                  </button>
                ) : (
                  <div className="rounded-xl bg-[var(--nv-surface)] border border-[var(--nv-accent)]/40 p-3 flex items-center gap-2 text-xs text-[var(--nv-ink)]">
                    <CheckIcon className="w-4 h-4 text-[var(--nv-accent)] shrink-0" />
                    <span>Webhook verified. Order marked PAID in SQLite.</span>
                  </div>
                )}

                {user && onNavigateAccount && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigateAccount();
                    }}
                    className="w-full min-h-[44px] py-2.5 rounded-full border border-[var(--nv-border-strong)] text-sm sm:text-xs font-medium text-[var(--nv-ink)] hover:bg-[var(--nv-surface)] cursor-pointer"
                  >
                    View in Account order history
                  </button>
                )}

                <button
                  type="button"
                  onClick={onClose}
                  className="w-full min-h-[44px] py-2.5 rounded-full border border-[var(--nv-border)] text-sm sm:text-xs font-medium text-[var(--nv-muted)] hover:text-[var(--nv-ink)] cursor-pointer"
                >
                  Continue browsing
                </button>
              </div>
            </div>
          ) : items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-10 space-y-4">
              <p className="font-serif-editorial text-2xl text-[var(--nv-ink)]">
                Your bag is empty
              </p>
              <p className="text-base sm:text-sm text-[var(--nv-muted)] max-w-[30ch]">
                Pick any finish from the lineup to test inventory reservation and Stripe test-mode checkout.
              </p>
              <a
                href="#shop"
                onClick={onClose}
                className="min-h-[48px] inline-flex items-center px-6 py-3 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-base sm:text-sm font-medium hover:bg-[var(--nv-accent-hover)] transition-colors"
              >
                Shop headphones
              </a>
            </div>
          ) : step === 'checkout' ? (
            <form
              onSubmit={handleCheckoutSubmit}
              noValidate
              className="space-y-4 pb-safe"
              data-testid="checkout-form-view"
            >
              <div className="rounded-2xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-4 space-y-1">
                <p className="text-xs font-semibold text-[var(--nv-ink)]">
                  Test mode, no real payments
                </p>
                <p className="text-xs leading-relaxed text-[var(--nv-muted)]">
                  Submitting validates inputs with Zod, reserves stock inside an atomic database transaction, and starts a Stripe test checkout session.
                </p>
              </div>

              <div className="space-y-3.5">
                <div>
                  <label htmlFor="chk-name" className="block text-sm sm:text-xs font-medium text-[var(--nv-ink)] mb-1.5">
                    Full name
                  </label>
                  <input
                    id="chk-name"
                    type="text"
                    inputMode="text"
                    autoComplete="name"
                    enterKeyHint="next"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Alex Mercer"
                    className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base text-[var(--nv-ink)]"
                  />
                </div>

                <div>
                  <label htmlFor="chk-email" className="block text-sm sm:text-xs font-medium text-[var(--nv-ink)] mb-1.5">
                    Receipt email
                  </label>
                  <input
                    id="chk-email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    enterKeyHint="next"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@domain.com"
                    className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base text-[var(--nv-ink)]"
                  />
                </div>

                <div>
                  <label htmlFor="chk-address" className="block text-sm sm:text-xs font-medium text-[var(--nv-ink)] mb-1.5">
                    Shipping address
                  </label>
                  <input
                    id="chk-address"
                    type="text"
                    inputMode="text"
                    autoComplete="street-address"
                    enterKeyHint="done"
                    required
                    value={shippingAddress}
                    onChange={(e) => setShippingAddress(e.target.value)}
                    placeholder="742 Evergreen Terrace, Portland, OR 97205"
                    className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base text-[var(--nv-ink)]"
                  />
                </div>
              </div>

              <div className="space-y-1.5 text-sm pt-2 border-t border-[var(--nv-border)]">
                <div className="flex items-center justify-between text-xs text-[var(--nv-muted)] tabular-nums">
                  <span>Subtotal</span>
                  <span>{formatCurrency(subtotal)}</span>
                </div>
                <div className="flex items-center justify-between text-xs text-[var(--nv-muted)] tabular-nums">
                  <span>Shipping</span>
                  <span>{shippingFee === 0 ? 'Free' : formatCurrency(shippingFee)}</span>
                </div>
                <div className="flex items-center justify-between text-base font-semibold text-[var(--nv-ink)] pt-2 border-t border-[var(--nv-border)] tabular-nums">
                  <span>Test total</span>
                  <span>{formatCurrency(subtotal + shippingFee)}</span>
                </div>
              </div>

              {errorMsg && (
                <p role="alert" className="text-sm text-red-700 dark:text-red-400">
                  {errorMsg}
                </p>
              )}

              <div className="flex flex-col gap-2.5 pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  data-testid="submit-test-checkout-btn"
                  className="w-full min-h-[48px] py-3 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-base sm:text-sm font-medium hover:bg-[var(--nv-accent-hover)] disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Reserving stock...' : 'Place test order'}
                </button>
                <button
                  type="button"
                  onClick={() => setStep('bag')}
                  className="w-full min-h-[44px] py-2.5 rounded-full border border-[var(--nv-border-strong)] text-sm sm:text-xs font-medium text-[var(--nv-ink)] hover:bg-[var(--nv-surface)] cursor-pointer"
                >
                  Back to bag
                </button>
              </div>
            </form>
          ) : (
            <ul className="divide-y divide-[var(--nv-border)]">
              {items.map((item) => {
                const productMeta = PRODUCTS.find((p) => p.id === item.productId);
                return (
                  <li key={item.key} className="py-4 flex gap-4" data-testid={`cart-item-${item.key}`}>
                    <div className="w-20 h-20 rounded-xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-1.5 shrink-0 flex items-center justify-center">
                      <HeadphoneSvg
                        colorway={item.colorway}
                        variantStyle={productMeta?.variantStyle ?? 'over-ear'}
                        alt={`${item.name} in ${item.colorwayName}`}
                        className="w-full h-full"
                      />
                    </div>

                    <div className="flex-1 min-w-0 flex flex-col justify-between">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-base sm:text-sm font-semibold text-[var(--nv-ink)] truncate">
                            {item.name}
                          </h3>
                          <p className="text-xs text-[var(--nv-muted)] mt-0.5">
                            Finish: {item.colorwayName}
                          </p>
                        </div>
                        <p className="text-base sm:text-sm font-semibold tabular-nums text-[var(--nv-ink)] shrink-0">
                          {formatCurrency(item.unitPrice * item.quantity)}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 mt-3">
                        <div className="inline-flex items-center rounded-full border border-[var(--nv-border-strong)] bg-[var(--nv-paper)]">
                          <button
                            type="button"
                            onClick={() => onUpdateQuantity(item.key, item.quantity - 1)}
                            aria-label={`Decrease quantity of ${item.name} (${item.colorwayName})`}
                            className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[var(--nv-ink)] hover:bg-[var(--nv-surface)] rounded-l-full cursor-pointer"
                          >
                            <MinusIcon className="w-4 h-4" />
                          </button>
                          <span
                            className="px-2.5 text-sm font-medium tabular-nums"
                            data-testid={`qty-${item.key}`}
                          >
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateQuantity(item.key, item.quantity + 1)}
                            aria-label={`Increase quantity of ${item.name} (${item.colorwayName})`}
                            className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[var(--nv-ink)] hover:bg-[var(--nv-surface)] rounded-r-full cursor-pointer"
                          >
                            <PlusIcon className="w-4 h-4" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => onRemoveItem(item.key)}
                          aria-label={`Remove ${item.name} (${item.colorwayName})`}
                          className="min-h-[44px] px-2 text-sm sm:text-xs text-[var(--nv-muted)] hover:text-[var(--nv-ink)] underline underline-offset-2 cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Sticky Checkout Footer */}
        {items.length > 0 && step === 'bag' && (
          <div
            className="shrink-0 p-5 sm:p-6 border-t border-[var(--nv-border)] bg-[var(--nv-surface)] space-y-4"
            style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}
          >
            <div className="space-y-1.5 text-sm">
              {savings > 0 && (
                <div className="flex items-center justify-between text-xs text-[var(--nv-accent)] font-medium tabular-nums">
                  <span>Sale savings</span>
                  <span>-{formatCurrency(savings)}</span>
                </div>
              )}
              <div className="flex items-center justify-between text-xs text-[var(--nv-muted)] tabular-nums">
                <span>Shipping</span>
                <span>{shippingFee === 0 ? 'Free' : formatCurrency(shippingFee)}</span>
              </div>
              <div className="flex items-center justify-between text-base font-semibold text-[var(--nv-ink)] pt-1.5 border-t border-[var(--nv-border)] tabular-nums">
                <span>Subtotal</span>
                <span data-testid="cart-subtotal">{formatCurrency(subtotal)}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setStep('checkout')}
              data-testid="drawer-checkout-btn"
              data-explain="checkout-flow"
              className="w-full min-h-[48px] py-3.5 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-base sm:text-sm font-medium hover:bg-[var(--nv-accent-hover)] transition-colors cursor-pointer"
            >
              Checkout
            </button>
          </div>
        )}
      </aside>
    </div>
  );
};
