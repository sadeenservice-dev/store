import React, { useCallback, useEffect, useState } from 'react';
import {
  fetchMyOrders,
  OrderRecord,
  triggerTestStripeWebhook,
} from '../../lib/api';
import { formatCurrency } from '../../utils/storeLogic';
import { useAuth } from '../auth/AuthContext';

interface AccountPageProps {
  onBackToStore: () => void;
  onAfterAuthSuccess: () => Promise<void>;
  onOpenAdmin: () => void;
}

export const AccountPage: React.FC<AccountPageProps> = ({
  onBackToStore,
  onAfterAuthSuccess,
  onOpenAdmin,
}) => {
  const { user, loading, login, register, logout } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);

  const loadOrders = useCallback(async () => {
    if (!user) {
      setOrders([]);
      return;
    }
    setLoadingOrders(true);
    try {
      const res = await fetchMyOrders();
      setOrders(res.orders);
    } catch {
      setOrders([]);
    } finally {
      setLoadingOrders(false);
    }
  }, [user]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await register(name, email, password);
      }
      await onAfterAuthSuccess();
      setPassword('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmTestOrder = async (orderId: string, sessionId?: string | null) => {
    try {
      await triggerTestStripeWebhook({
        orderId,
        sessionId: sessionId ?? undefined,
      });
      await loadOrders();
    } catch {
      // Ignore transient error
    }
  };

  return (
    <section className="py-10 sm:py-16 min-h-[70vh]">
      <div className="max-w-[1040px] mx-auto px-4 sm:px-8 space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--nv-border)] pb-6">
          <div>
            <h1 className="font-serif-editorial text-3xl sm:text-4xl font-normal text-[var(--nv-ink)]">
              {user ? `Welcome, ${user.name}` : 'Account & order history'}
            </h1>
            <p className="text-sm text-[var(--nv-muted)] mt-1">
              Protected session stored in an HttpOnly HMAC-signed cookie with automatic guest bag merge.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {user?.role === 'admin' && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="min-h-[44px] px-4 py-2 rounded-full border border-[var(--nv-border-strong)] text-xs font-medium text-[var(--nv-ink)] hover:bg-[var(--nv-surface)] cursor-pointer"
              >
                Admin console
              </button>
            )}
            <button
              type="button"
              onClick={onBackToStore}
              className="min-h-[44px] px-4 py-2 rounded-full border border-[var(--nv-border-strong)] text-xs font-medium text-[var(--nv-ink)] hover:bg-[var(--nv-surface)] cursor-pointer"
            >
              Back to storefront
            </button>
          </div>
        </div>

        {loading ? (
          <div className="rounded-3xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-8 text-sm text-[var(--nv-muted)]">
            Checking session...
          </div>
        ) : !user ? (
          <div className="max-w-[460px] rounded-3xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-6 sm:p-8 space-y-6">
            <div className="inline-flex p-1 rounded-full bg-[var(--nv-paper)] border border-[var(--nv-border)] gap-1">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setAuthError(null);
                }}
                className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-medium cursor-pointer ${
                  mode === 'login'
                    ? 'bg-[var(--nv-ink)] text-[var(--nv-paper)]'
                    : 'text-[var(--nv-muted)]'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setAuthError(null);
                }}
                className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-medium cursor-pointer ${
                  mode === 'register'
                    ? 'bg-[var(--nv-ink)] text-[var(--nv-paper)]'
                    : 'text-[var(--nv-muted)]'
                }`}
              >
                Create account
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label htmlFor="acc-name" className="block text-xs font-medium mb-1.5">
                    Full name
                  </label>
                  <input
                    id="acc-name"
                    type="text"
                    autoComplete="name"
                    enterKeyHint="next"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Jordan Taylor"
                    className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base"
                  />
                </div>
              )}

              <div>
                <label htmlFor="acc-email" className="block text-xs font-medium mb-1.5">
                  Email address
                </label>
                <input
                  id="acc-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  enterKeyHint="next"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="listener@domain.com"
                  className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base"
                />
              </div>

              <div>
                <label htmlFor="acc-password" className="block text-xs font-medium mb-1.5">
                  Password (min 8 chars)
                </label>
                <input
                  id="acc-password"
                  type="password"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  enterKeyHint="go"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base"
                />
              </div>

              {authError && (
                <p role="alert" className="text-sm sm:text-xs text-red-700 dark:text-red-400">
                  {authError}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] py-3 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-base sm:text-sm font-medium hover:bg-[var(--nv-accent-hover)] disabled:opacity-60 cursor-pointer"
              >
                {submitting
                  ? 'Please wait...'
                  : mode === 'login'
                  ? 'Sign in & sync bag'
                  : 'Create account'}
              </button>
            </form>
          </div>
        ) : (
          <div className="space-y-8">
            <div className="rounded-3xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs text-[var(--nv-muted)]">Signed in as</p>
                <p className="text-base font-semibold text-[var(--nv-ink)]">
                  {user.email}{' '}
                  <span className="ml-2 px-2 py-0.5 rounded bg-[var(--nv-elevated)] border border-[var(--nv-border)] text-[11px] font-medium">
                    {user.role}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => void logout()}
                className="min-h-[44px] px-4 py-2 rounded-full border border-[var(--nv-border-strong)] text-xs font-medium hover:bg-[var(--nv-elevated)] cursor-pointer"
              >
                Sign out
              </button>
            </div>

            <div className="space-y-4">
              <h2 className="font-serif-editorial text-2xl font-normal text-[var(--nv-ink)]">
                Your orders
              </h2>

              {loadingOrders ? (
                <p className="text-sm text-[var(--nv-muted)]">Loading orders...</p>
              ) : orders.length === 0 ? (
                <div className="rounded-2xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-6 text-sm text-[var(--nv-muted)]">
                  No orders yet. Add a pair of headphones to your bag and place a test-mode checkout order to see it appear here.
                </div>
              ) : (
                <div className="space-y-4">
                  {orders.map((order) => (
                    <article
                      key={order.id}
                      className="rounded-2xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-5 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-xs font-mono text-[var(--nv-muted)]">{order.id}</p>
                          <p className="text-sm font-medium text-[var(--nv-ink)] mt-0.5">
                            {order.shippingAddress}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                              order.status === 'paid'
                                ? 'bg-[var(--nv-accent)] text-[var(--nv-accent-ink)]'
                                : 'bg-[var(--nv-elevated)] border border-[var(--nv-border-strong)] text-[var(--nv-ink)]'
                            }`}
                          >
                            {order.status.toUpperCase()}
                          </span>
                          <span className="text-base font-semibold tabular-nums">
                            {formatCurrency(order.total)}
                          </span>
                        </div>
                      </div>

                      <ul className="border-t border-[var(--nv-border)] pt-3 space-y-1 text-xs text-[var(--nv-muted)]">
                        {order.items.map((item) => (
                          <li key={item.id} className="flex items-center justify-between">
                            <span>
                              {item.product_name} ({item.colorway_name}) × {item.quantity}
                            </span>
                            <span className="tabular-nums">
                              {formatCurrency(item.unit_price * item.quantity)}
                            </span>
                          </li>
                        ))}
                      </ul>

                      {order.status === 'pending' && (
                        <div className="pt-2">
                          <button
                            type="button"
                            onClick={() =>
                              void handleConfirmTestOrder(order.id, order.stripeSessionId)
                            }
                            className="px-4 py-1.5 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-xs font-medium hover:bg-[var(--nv-accent-hover)] cursor-pointer"
                          >
                            Confirm test payment (webhook)
                          </button>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
