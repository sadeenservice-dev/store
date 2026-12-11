import React, { useCallback, useEffect, useState } from 'react';
import {
  ApiProduct,
  createAdminProduct,
  fetchAdminOverview,
  OrderRecord,
  OrderStatusValue,
  updateAdminOrderStatus,
  updateAdminProduct,
  updateVariantStock,
} from '../../lib/api';
import { formatCurrency } from '../../utils/storeLogic';
import { useAuth } from '../auth/AuthContext';
import { DemoAdminConsole } from './DemoAdminConsole';

interface AdminPageProps {
  onBackToStore: () => void;
  onViewInStore: () => Promise<void>;
  onCatalogMutated: () => Promise<void>;
  onOpenExplainSandbox: () => void;
}

export const AdminPage: React.FC<AdminPageProps> = ({
  onBackToStore,
  onViewInStore,
  onCatalogMutated,
  onOpenExplainSandbox,
}) => {
  const {
    user,
    needsAdminBootstrap,
    passcodeEnabled,
    bootstrapAdmin,
    loginWithPasscode,
    login,
  } = useAuth();

  const [localAdminMode, setLocalAdminMode] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('mode') === 'local') return true;
    }
    return false;
  });

  const [bootName, setBootName] = useState('');
  const [bootEmail, setBootEmail] = useState('');
  const [bootPass, setBootPass] = useState('');
  const [passcode, setPasscode] = useState('');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [authErr, setAuthErr] = useState<string | null>(null);

  const [products, setProducts] = useState<ApiProduct[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [stockDrafts, setStockDrafts] = useState<Record<string, number>>({});
  const [priceDrafts, setPriceDrafts] = useState<Record<string, number>>({});
  const [adminMessage, setAdminMessage] = useState<string | null>(null);

  const [newId, setNewId] = useState('');
  const [newName, setNewName] = useState('');
  const [newPrice, setNewPrice] = useState('299');
  const [newOneLiner, setNewOneLiner] = useState('');
  const [newStock, setNewStock] = useState('12');

  const loadOverview = useCallback(async () => {
    if (user?.role !== 'admin') return;
    try {
      const data = await fetchAdminOverview();
      setProducts(data.products);
      setOrders(data.orders);
      const nextStocks: Record<string, number> = {};
      const nextPrices: Record<string, number> = {};
      for (const p of data.products) {
        nextPrices[p.id] = p.price;
        for (const v of p.variants) {
          nextStocks[v.id] = v.stock;
        }
      }
      setStockDrafts(nextStocks);
      setPriceDrafts(nextPrices);
    } catch (err) {
      setAdminMessage(err instanceof Error ? err.message : 'Unable to load admin data.');
    }
  }, [user]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthErr(null);
    try {
      await bootstrapAdmin(bootName, bootEmail, bootPass);
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : 'Admin setup failed.');
    }
  };

  const handlePasscodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthErr(null);
    try {
      await loginWithPasscode(passcode);
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : 'Invalid passcode.');
    }
  };

  const handleAdminSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthErr(null);
    try {
      await login(loginEmail, loginPass);
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : 'Sign-in failed.');
    }
  };

  const handleSaveStock = async (variantId: string) => {
    setAdminMessage(null);
    const val = stockDrafts[variantId] ?? 0;
    try {
      await updateVariantStock(variantId, val);
      await loadOverview();
      await onCatalogMutated();
      setAdminMessage(`Updated stock for ${variantId} to ${val}.`);
    } catch (err) {
      setAdminMessage(err instanceof Error ? err.message : 'Failed to update stock.');
    }
  };

  const handleSavePrice = async (productId: string) => {
    setAdminMessage(null);
    const price = priceDrafts[productId];
    if (!price || price <= 0) return;
    try {
      await updateAdminProduct(productId, { price });
      await loadOverview();
      await onCatalogMutated();
      setAdminMessage(`Updated ${productId} price to ${formatCurrency(price)}.`);
    } catch (err) {
      setAdminMessage(err instanceof Error ? err.message : 'Failed to update product price.');
    }
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminMessage(null);
    try {
      await createAdminProduct({
        id: newId.trim().toLowerCase(),
        name: newName.trim(),
        collectionTag: 'Everyday Audio',
        oneLiner: newOneLiner.trim(),
        price: Number(newPrice),
        batteryHours: '38 hours',
        ancSpec: 'Adaptive -40 dB',
        weightGrams: '245 g',
        driverSpec: '40mm dynamic',
        quickSpecs: [
          '38-hour battery · USB-C fast charge',
          'Adaptive -40 dB isolation · 4-mic array',
          '245 g balanced frame · Replaceable cushions',
        ],
        variantStyle: 'over-ear',
        initialStock: Number(newStock),
      });
      setNewId('');
      setNewName('');
      setNewOneLiner('');
      await loadOverview();
      await onCatalogMutated();
      setAdminMessage('Created new headphone model and 4 colorway variants.');
    } catch (err) {
      setAdminMessage(err instanceof Error ? err.message : 'Product creation failed.');
    }
  };

  const handleOrderStatusChange = async (
    orderId: string,
    status: OrderStatusValue
  ) => {
    try {
      await updateAdminOrderStatus(orderId, status);
      await loadOverview();
      setAdminMessage(`Order ${orderId} set to ${status}.`);
    } catch (err) {
      setAdminMessage(err instanceof Error ? err.message : 'Unable to update order.');
    }
  };

  if (!localAdminMode && user?.role !== 'admin') {
    return (
      <DemoAdminConsole
        onBackToStore={onBackToStore}
        onViewInStore={onViewInStore}
        onCatalogMutated={onCatalogMutated}
        onOpenExplainSandbox={onOpenExplainSandbox}
        onSwitchToLocalAdmin={() => setLocalAdminMode(true)}
      />
    );
  }

  return (
    <section data-explain="admin-console-auth" className="py-10 sm:py-16 min-h-[70vh]">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-8 space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--nv-border)] pb-6">
          <div>
            <h1 className="font-serif-editorial text-3xl sm:text-4xl font-normal text-[var(--nv-ink)]">
              Local store admin console
            </h1>
            <p className="text-sm text-[var(--nv-muted)] mt-1">
              Global catalog administration (requires admin role).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {user?.role !== 'admin' && (
              <button
                type="button"
                onClick={() => setLocalAdminMode(false)}
                className="min-h-[44px] px-4 py-2 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-xs font-medium cursor-pointer"
              >
                Open Demo Admin sandbox
              </button>
            )}
            <button
              type="button"
              onClick={onBackToStore}
              className="min-h-[44px] px-4 py-2 rounded-full border border-[var(--nv-border-strong)] text-xs font-medium hover:bg-[var(--nv-surface)] cursor-pointer"
            >
              Back to storefront
            </button>
          </div>
        </div>

        {user?.role !== 'admin' ? (
          <div className="max-w-[480px] rounded-3xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-6 sm:p-8 space-y-5">
            {needsAdminBootstrap ? (
              <form onSubmit={handleBootstrap} className="space-y-4" data-testid="admin-bootstrap-form">
                <div>
                  <h2 className="font-serif-editorial text-2xl font-normal">
                    First-run admin setup
                  </h2>
                  <p className="text-sm sm:text-xs text-[var(--nv-muted)] mt-1">
                    No administrator exists yet. Claim the admin account once for this workspace; no hardcoded credentials exist in source control.
                  </p>
                </div>
                <div>
                  <label htmlFor="boot-name" className="block text-xs font-medium mb-1.5">
                    Admin name
                  </label>
                  <input
                    id="boot-name"
                    type="text"
                    autoComplete="name"
                    enterKeyHint="next"
                    required
                    value={bootName}
                    onChange={(e) => setBootName(e.target.value)}
                    placeholder="Lead Engineer"
                    className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base"
                  />
                </div>
                <div>
                  <label htmlFor="boot-email" className="block text-xs font-medium mb-1.5">
                    Admin email
                  </label>
                  <input
                    id="boot-email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    enterKeyHint="next"
                    required
                    value={bootEmail}
                    onChange={(e) => setBootEmail(e.target.value)}
                    placeholder="admin@orbia.concept"
                    className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base"
                  />
                </div>
                <div>
                  <label htmlFor="boot-pass" className="block text-xs font-medium mb-1.5">
                    Admin password (min 8 chars)
                  </label>
                  <input
                    id="boot-pass"
                    type="password"
                    autoComplete="new-password"
                    enterKeyHint="go"
                    required
                    minLength={8}
                    value={bootPass}
                    onChange={(e) => setBootPass(e.target.value)}
                    placeholder="••••••••"
                    className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base"
                  />
                </div>
                {authErr && <p role="alert" className="text-sm sm:text-xs text-red-700 dark:text-red-400">{authErr}</p>}
                <button
                  type="submit"
                  className="w-full min-h-[48px] py-3 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-base sm:text-sm font-medium hover:bg-[var(--nv-accent-hover)] cursor-pointer"
                >
                  Create admin &amp; open console
                </button>
              </form>
            ) : passcodeEnabled ? (
              <form onSubmit={handlePasscodeSubmit} className="space-y-4">
                <h2 className="font-serif-editorial text-2xl font-normal">
                  Enter admin passcode
                </h2>
                <div>
                  <label htmlFor="admin-passcode" className="block text-xs font-medium mb-1.5">
                    Admin passcode
                  </label>
                  <input
                    id="admin-passcode"
                    type="password"
                    enterKeyHint="go"
                    required
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="Configured ADMIN_PASSCODE"
                    className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base"
                  />
                </div>
                {authErr && <p role="alert" className="text-sm sm:text-xs text-red-700 dark:text-red-400">{authErr}</p>}
                <button
                  type="submit"
                  className="w-full min-h-[48px] py-3 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-base sm:text-sm font-medium cursor-pointer"
                >
                  Unlock admin console
                </button>
              </form>
            ) : (
              <form onSubmit={handleAdminSignIn} className="space-y-4">
                <h2 className="font-serif-editorial text-2xl font-normal">
                  Administrator sign in
                </h2>
                <p className="text-sm sm:text-xs text-[var(--nv-muted)]">
                  Sign in with your administrator credentials to manage stock and orders.
                </p>
                <div>
                  <label htmlFor="admin-login-email" className="block text-xs font-medium mb-1.5">
                    Admin email
                  </label>
                  <input
                    id="admin-login-email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    enterKeyHint="next"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="admin@orbia.concept"
                    className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base"
                  />
                </div>
                <div>
                  <label htmlFor="admin-login-pass" className="block text-xs font-medium mb-1.5">
                    Password
                  </label>
                  <input
                    id="admin-login-pass"
                    type="password"
                    autoComplete="current-password"
                    enterKeyHint="go"
                    required
                    value={loginPass}
                    onChange={(e) => setLoginPass(e.target.value)}
                    placeholder="Password"
                    className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base"
                  />
                </div>
                {authErr && <p role="alert" className="text-sm sm:text-xs text-red-700 dark:text-red-400">{authErr}</p>}
                <button
                  type="submit"
                  className="w-full min-h-[48px] py-3 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-base sm:text-sm font-medium cursor-pointer"
                >
                  Sign in as admin
                </button>
              </form>
            )}
          </div>
        ) : (
          <div className="space-y-10" data-testid="admin-dashboard">
            {adminMessage && (
              <div
                role="status"
                className="rounded-xl bg-[var(--nv-surface)] border border-[var(--nv-accent)]/40 px-4 py-3 text-sm sm:text-xs font-medium text-[var(--nv-ink)]"
              >
                {adminMessage}
              </div>
            )}

            {/* Catalog & Variant Stock */}
            <div className="space-y-4">
              <h2 className="font-serif-editorial text-2xl font-normal">
                Products &amp; variant inventory
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {products.map((product) => (
                  <div
                    key={product.id}
                    className="rounded-2xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-5 space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-base font-semibold text-[var(--nv-ink)]">
                          {product.name}
                        </h3>
                        <p className="text-xs font-mono text-[var(--nv-muted)]">{product.id}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          value={priceDrafts[product.id] ?? product.price}
                          onChange={(e) =>
                            setPriceDrafts((prev) => ({
                              ...prev,
                              [product.id]: Number(e.target.value),
                            }))
                          }
                          aria-label={`Price for ${product.name}`}
                          className="w-24 min-h-[44px] px-2.5 py-1.5 rounded-lg bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base md:text-xs tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSavePrice(product.id)}
                          className="min-h-[44px] px-3.5 py-2 rounded-full bg-[var(--nv-ink)] text-[var(--nv-paper)] text-xs font-medium cursor-pointer"
                        >
                          Save price
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2 border-t border-[var(--nv-border)] pt-3">
                      {product.variants.map((variant) => (
                        <div
                          key={variant.id}
                          className="flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-3.5 h-3.5 rounded-full border border-[var(--nv-border-strong)] shrink-0"
                              style={{ backgroundColor: variant.swatchHex }}
                            />
                            <span className="font-medium text-[var(--nv-ink)]">
                              {variant.colorwayName}
                            </span>
                            <span className="text-[var(--nv-muted)] font-mono truncate">
                              {variant.sku}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              inputMode="numeric"
                              min={0}
                              value={stockDrafts[variant.id] ?? variant.stock}
                              onChange={(e) =>
                                setStockDrafts((prev) => ({
                                  ...prev,
                                  [variant.id]: Math.max(0, Number(e.target.value)),
                                }))
                              }
                              aria-label={`Stock for ${product.name} ${variant.colorwayName}`}
                              data-testid={`stock-input-${variant.id}`}
                              className="w-20 min-h-[44px] px-2.5 py-1 rounded-lg bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base md:text-xs tabular-nums"
                            />
                            <button
                              type="button"
                              onClick={() => void handleSaveStock(variant.id)}
                              data-testid={`stock-save-${variant.id}`}
                              className="min-h-[44px] px-3.5 py-1.5 rounded-full border border-[var(--nv-border-strong)] hover:bg-[var(--nv-elevated)] font-medium cursor-pointer"
                            >
                              Update
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Add New Product */}
            <form
              onSubmit={handleCreateProduct}
              className="rounded-3xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-6 space-y-4"
            >
              <h2 className="font-serif-editorial text-2xl font-normal">
                Add headphone model
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label htmlFor="admin-new-id" className="block text-xs font-medium mb-1">
                    Model slug ID
                  </label>
                  <input
                    id="admin-new-id"
                    type="text"
                    required
                    value={newId}
                    onChange={(e) => setNewId(e.target.value)}
                    placeholder="e.g. orbia-pro"
                    className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base"
                  />
                </div>
                <div>
                  <label htmlFor="admin-new-name" className="block text-xs font-medium mb-1">
                    Display name
                  </label>
                  <input
                    id="admin-new-name"
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g. ORBIA Pro"
                    className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base"
                  />
                </div>
                <div>
                  <label htmlFor="admin-new-price" className="block text-xs font-medium mb-1">
                    Price ($)
                  </label>
                  <input
                    id="admin-new-price"
                    type="number"
                    inputMode="numeric"
                    required
                    min={1}
                    value={newPrice}
                    onChange={(e) => setNewPrice(e.target.value)}
                    placeholder="299"
                    className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base"
                  />
                </div>
                <div>
                  <label htmlFor="admin-new-stock" className="block text-xs font-medium mb-1">
                    Stock per finish
                  </label>
                  <input
                    id="admin-new-stock"
                    type="number"
                    inputMode="numeric"
                    required
                    min={0}
                    value={newStock}
                    onChange={(e) => setNewStock(e.target.value)}
                    placeholder="12"
                    className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base"
                  />
                </div>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-end gap-4">
                <div className="flex-1">
                  <label htmlFor="admin-new-oneliner" className="block text-xs font-medium mb-1">
                    Editorial one-liner
                  </label>
                  <input
                    id="admin-new-oneliner"
                    type="text"
                    required
                    value={newOneLiner}
                    onChange={(e) => setNewOneLiner(e.target.value)}
                    placeholder="Concise editorial one-liner"
                    className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base"
                  />
                </div>
                <button
                  type="submit"
                  className="min-h-[48px] px-6 py-2.5 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-base sm:text-sm font-medium hover:bg-[var(--nv-accent-hover)] whitespace-nowrap cursor-pointer"
                >
                  Create model
                </button>
              </div>
            </form>

            {/* Recent Orders */}
            <div className="space-y-4">
              <h2 className="font-serif-editorial text-2xl font-normal">
                Recent orders ({orders.length})
              </h2>
              {orders.length === 0 ? (
                <p className="text-sm text-[var(--nv-muted)]">No orders placed yet.</p>
              ) : (
                <div className="rounded-2xl border border-[var(--nv-border)] overflow-x-auto bg-[var(--nv-surface)]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--nv-border)] text-[var(--nv-muted)]">
                      <tr>
                        <th className="py-3 px-4 font-semibold">Order</th>
                        <th className="py-3 px-4 font-semibold">Customer</th>
                        <th className="py-3 px-4 font-semibold">Items</th>
                        <th className="py-3 px-4 font-semibold">Total</th>
                        <th className="py-3 px-4 font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--nv-border)]">
                      {orders.map((ord) => (
                        <tr key={ord.id}>
                          <td className="py-3 px-4 font-mono">{ord.id}</td>
                          <td className="py-3 px-4">
                            <p className="font-medium text-[var(--nv-ink)]">{ord.customerName}</p>
                            <p className="text-[var(--nv-muted)]">{ord.customerEmail}</p>
                          </td>
                          <td className="py-3 px-4">
                            {ord.items
                              .map((i) => `${i.product_name} (${i.colorway_name}) ×${i.quantity}`)
                              .join(', ')}
                          </td>
                          <td className="py-3 px-4 font-semibold tabular-nums">
                            {formatCurrency(ord.total)}
                          </td>
                          <td className="py-3 px-4">
                            <select
                              value={ord.status}
                              onChange={(e) =>
                                void handleOrderStatusChange(
                                  ord.id,
                                  e.target.value as OrderStatusValue
                                )
                              }
                              aria-label={`Order status for ${ord.id}`}
                              className="min-h-[44px] px-2.5 py-1 rounded-lg bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base md:text-xs capitalize"
                            >
                              <option value="pending">pending</option>
                              <option value="paid">paid</option>
                              <option value="packed">packed</option>
                              <option value="shipped">shipped</option>
                              <option value="delivered">delivered</option>
                              <option value="refunded">refunded</option>
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
