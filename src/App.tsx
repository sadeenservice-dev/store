/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { AmbientBackground } from './components/AmbientBackground';
import { BenefitsStrip } from './components/BenefitsStrip';
import { BestsellersBento, StorefrontProduct } from './components/BestsellersBento';
import { Header } from './components/Header';
import { Hero } from './components/Hero';
import { MobileStickyBar } from './components/MobileStickyBar';
import { NewsletterFooter } from './components/NewsletterFooter';
import { CollectionCardItem, ColorwayId, PRODUCTS } from './data/catalog';
import { AuthProvider, useAuth } from './features/auth/AuthContext';
import { EXPLANATIONS } from './features/explain-mode/explanations';

const CollectionsSection = lazy(() =>
  import('./components/CollectionsSection').then((m) => ({ default: m.CollectionsSection }))
);
const ComparisonTable = lazy(() =>
  import('./components/ComparisonTable').then((m) => ({ default: m.ComparisonTable }))
);
const FeatureSpotlight = lazy(() =>
  import('./components/FeatureSpotlight').then((m) => ({ default: m.FeatureSpotlight }))
);
const FaqSection = lazy(() =>
  import('./components/FaqSection').then((m) => ({ default: m.FaqSection }))
);
const AccountPage = lazy(() =>
  import('./features/account/AccountPage').then((m) => ({ default: m.AccountPage }))
);
const AdminPage = lazy(() =>
  import('./features/admin/AdminPage').then((m) => ({ default: m.AdminPage }))
);
const CartDrawer = lazy(() =>
  import('./features/cart/CartDrawer').then((m) => ({ default: m.CartDrawer }))
);
import {
  addServerCartItem,
  fetchProducts,
  fetchServerCart,
  mergeServerCart,
  updateServerCartItem,
} from './lib/api';
import { AppView } from './types';
import {
  addItemToCart,
  CartItem,
  getCartCount,
  loadCartFromStorage,
  removeCartItem,
  saveCartToStorage,
  updateCartItemQuantity,
} from './utils/storeLogic';

const EXPLAIN_STORAGE_KEY = 'orbia_explain_mode';

const ExplainSystem = lazy(() => import('./features/explain-mode/ExplainSystem'));

function readExplainPreference(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(EXPLAIN_STORAGE_KEY) === 'on';
  } catch {
    return false;
  }
}

function saveExplainPreference(active: boolean): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(EXPLAIN_STORAGE_KEY, active ? 'on' : 'off');
    }
  } catch {
    // Ignore storage errors in restricted browsing modes
  }
}

function pathToAppView(pathname: string): AppView {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/admin') return 'admin';
  if (clean === '/account') return 'account';
  return 'store';
}

function appViewToPath(view: AppView): string {
  if (view === 'admin') return '/admin';
  if (view === 'account') return '/account';
  return '/';
}

function OrbiaAppShell() {
  const { user } = useAuth();

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof document !== 'undefined' && document.documentElement.classList.contains('dark')) {
      return 'dark';
    }
    return 'light';
  });

  const [activeView, setActiveView] = useState<AppView>(() =>
    typeof window !== 'undefined' ? pathToAppView(window.location.pathname) : 'store'
  );
  const [products, setProducts] = useState<StorefrontProduct[]>(PRODUCTS);
  const [cartItems, setCartItems] = useState<CartItem[]>(() => loadCartFromStorage().items);
  const [storageError, setStorageError] = useState<string | null>(
    () => loadCartFromStorage().error
  );

  const [isCartOpen, setIsCartOpen] = useState(false);
  const [stickyBarVisible, setStickyBarVisible] = useState(false);
  const [highlightedProductId, setHighlightedProductId] = useState<string | null>(null);

  // Explain Mode state (lazy-loaded bundle mounted only after first activation)
  const [explainMode, setExplainMode] = useState<boolean>(() => readExplainPreference());
  const [explainMounted, setExplainMounted] = useState<boolean>(() => readExplainPreference());
  const [pillMenuOpen, setPillMenuOpen] = useState(false);
  const [tourRequestedToken, setTourRequestedToken] = useState(0);
  const [requestedExplainToken, setRequestedExplainToken] = useState<{
    id: string;
    seq: number;
  } | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const pillContainerRef = useRef<HTMLDivElement>(null);

  const [selectedColors, setSelectedColors] = useState<Record<string, ColorwayId>>(() => {
    const initial: Record<string, ColorwayId> = {};
    for (const p of PRODUCTS) {
      initial[p.id] = p.defaultColorway;
    }
    return initial;
  });

  const setExplainState = useCallback((next: boolean, startTour = false) => {
    setExplainMode(next);
    if (next) {
      setExplainMounted(true);
    }
    saveExplainPreference(next);
    setLiveAnnouncement(next ? 'Explain mode turned on.' : 'Explain mode turned off.');
    if (next && startTour) {
      setTourRequestedToken((t) => t + 1);
    }
  }, []);

  // Global E & Esc shortcuts for Explain Mode
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        Boolean(target) &&
        (target?.tagName === 'INPUT' ||
          target?.tagName === 'TEXTAREA' ||
          target?.tagName === 'SELECT' ||
          target?.isContentEditable);

      if (e.key === 'Escape') {
        if (e.defaultPrevented) return;
        if (pillMenuOpen) {
          setPillMenuOpen(false);
          return;
        }
        if (explainMode) {
          setExplainState(false);
        }
        return;
      }

      if (isEditable || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'e' || e.key === 'E') {
        e.preventDefault();
        setPillMenuOpen(false);
        setExplainState(!explainMode);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [explainMode, pillMenuOpen, setExplainState]);

  // Close pill menu when clicking outside
  useEffect(() => {
    if (!pillMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        pillContainerRef.current &&
        !pillContainerRef.current.contains(e.target as Node)
      ) {
        setPillMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [pillMenuOpen]);

  const loadLiveCatalog = useCallback(async () => {
    try {
      const res = await fetchProducts();
      if (Array.isArray(res.products) && res.products.length > 0) {
        setProducts(res.products);
        setSelectedColors((prev) => {
          const next = { ...prev };
          for (const p of res.products) {
            if (!next[p.id]) {
              next[p.id] = p.defaultColorway;
            }
          }
          return next;
        });
      }
    } catch {
      // Keep fallback seed catalog if backend is unavailable
    }
  }, []);

  useEffect(() => {
    void loadLiveCatalog();
  }, [loadLiveCatalog]);

  // Hydrate server cart (merging any guest items) once when signing in; reset to guest storage when signed out
  useEffect(() => {
    if (!user) {
      setCartItems(loadCartFromStorage().items);
      return;
    }
    let active = true;
    const syncOnSignIn = async () => {
      try {
        const guestItems = loadCartFromStorage().items;
        if (guestItems.length > 0) {
          const merged = await mergeServerCart(
            guestItems.map((i) => ({
              productId: i.productId,
              colorway: i.colorway,
              quantity: i.quantity,
            }))
          );
          if (active) {
            setCartItems(merged.items);
            saveCartToStorage([]);
          }
          return;
        }
        const res = await fetchServerCart();
        if (active) setCartItems(res.items);
      } catch {
        // Keep current state on transient fetch error
      }
    };
    void syncOnSignIn();
    return () => {
      active = false;
    };
  }, [user?.id]);

  // Persist guest cart to localStorage when not authenticated
  useEffect(() => {
    if (user) return;
    const saveErr = saveCartToStorage(cartItems);
    if (saveErr) {
      setStorageError(saveErr);
    }
  }, [user, cartItems]);

  const handleAfterAuthSuccess = useCallback(async () => {
    // Handled automatically by the user?.id sync effect
  }, []);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem('orbia_theme', next);
      } catch {
        // Ignore storage errors in restricted browsing modes
      }
      if (next === 'dark') {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
      return next;
    });
  }, []);

  // Sync browser back/forward URLs (/ , /account , /admin)
  useEffect(() => {
    const onPopState = () => {
      setActiveView(pathToAppView(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleNavigateView = useCallback((view: AppView, anchorId?: string) => {
    setActiveView(view);
    if (typeof window !== 'undefined') {
      const targetPath = appViewToPath(view);
      if (window.location.pathname !== targetPath) {
        window.history.pushState(null, '', targetPath);
      }
    }
    if (view === 'store' && anchorId) {
      window.requestAnimationFrame(() => {
        if (anchorId === 'top') {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
          const el = document.getElementById(anchorId);
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const handleViewDemoInStore = useCallback(async () => {
    await loadLiveCatalog();
    handleNavigateView('store', 'shop');
  }, [loadLiveCatalog, handleNavigateView]);

  const handleOpenExplainSandbox = useCallback(() => {
    setExplainState(true);
    setRequestedExplainToken((prev) => ({
      id: 'demo-admin-banner',
      seq: (prev?.seq ?? 0) + 1,
    }));
  }, [setExplainState]);

  const handleSelectColor = useCallback((productId: string, colorway: ColorwayId) => {
    setSelectedColors((prev) => ({ ...prev, [productId]: colorway }));
  }, []);

  const handleAddToCart = useCallback(
    async (productId: string, colorway: ColorwayId) => {
      if (user) {
        try {
          const res = await addServerCartItem({ productId, colorway, quantity: 1 });
          setCartItems(res.items);
          setIsCartOpen(true);
          return;
        } catch {
          // Fallback to client state if server cart fails
        }
      }
      setCartItems((prev) => addItemToCart(prev, productId, colorway, 1));
      setIsCartOpen(true);
    },
    [user]
  );

  const handleUpdateQuantity = useCallback(
    async (key: string, nextQuantity: number) => {
      if (user) {
        try {
          const res = await updateServerCartItem(key, nextQuantity);
          setCartItems(res.items);
          return;
        } catch {
          // Keep current state
        }
      }
      setCartItems((prev) => updateCartItemQuantity(prev, key, nextQuantity));
    },
    [user]
  );

  const handleRemoveItem = useCallback(
    async (key: string) => {
      if (user) {
        try {
          const res = await updateServerCartItem(key, 0);
          setCartItems(res.items);
          return;
        } catch {
          // Keep current state
        }
      }
      setCartItems((prev) => removeCartItem(prev, key));
    },
    [user]
  );

  const handleClearCart = useCallback(() => {
    setCartItems([]);
    if (!user) {
      saveCartToStorage([]);
    }
  }, [user]);

  const jumpToProduct = useCallback((productId: string, colorway?: ColorwayId) => {
    setActiveView('store');
    if (colorway) {
      setSelectedColors((prev) => ({ ...prev, [productId]: colorway }));
    }
    setHighlightedProductId(productId);
    window.requestAnimationFrame(() => {
      const el = document.getElementById(`product-${productId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
    window.setTimeout(() => {
      setHighlightedProductId((curr) => (curr === productId ? null : curr));
    }, 2400);
  }, []);

  const handleShopFeatured = useCallback(
    (colorway: ColorwayId) => {
      jumpToProduct('orbia-one', colorway);
    },
    [jumpToProduct]
  );

  const handleSelectCollection = useCallback(
    (col: CollectionCardItem) => {
      jumpToProduct(col.targetProductId, col.colorway);
    },
    [jumpToProduct]
  );

  // Coordinate views & drawer cleanly when Guided Tour or Related links inspect an element
  const handlePrepareExplainTarget = useCallback((explainId: string) => {
    if (
      explainId === 'cart-drawer' ||
      explainId === 'free-shipping-bar' ||
      explainId === 'checkout-flow'
    ) {
      setActiveView('store');
      setCartItems((prev) => (prev.length === 0 ? addItemToCart(prev, 'orbia-one', 'midnight', 1) : prev));
      setIsCartOpen(true);
      return;
    }

    if (
      explainId === 'admin-console-auth' ||
      explainId.startsWith('demo-')
    ) {
      setIsCartOpen(false);
      handleNavigateView('admin');
      return;
    }

    if (EXPLANATIONS[explainId]?.kind === 'ui') {
      setIsCartOpen(false);
      handleNavigateView('store');
    }
  }, [handleNavigateView]);

  const cartCount = getCartCount(cartItems);
  const featuredProduct = products[0] ?? PRODUCTS[0];
  const featuredColor = selectedColors[featuredProduct.id] ?? featuredProduct.defaultColorway;

  return (
    <div className="relative min-h-screen text-[var(--nv-ink)]">
      <AmbientBackground view={activeView} />

      {/* Polite screen reader announcement for Explain Mode toggle */}
      <div className="sr-only" aria-live="polite">
        {liveAnnouncement}
      </div>

      <Header
        cartCount={cartCount}
        theme={theme}
        activeView={activeView}
        user={user}
        onToggleTheme={handleToggleTheme}
        onOpenCart={() => setIsCartOpen(true)}
        onNavigateView={handleNavigateView}
      />

      <main className="relative z-10">
        {activeView === 'store' && (
          <>
            <Hero onShopFeatured={handleShopFeatured} />

            <BenefitsStrip />

            <BestsellersBento
              products={products}
              selectedColors={selectedColors}
              highlightedProductId={highlightedProductId}
              onSelectColor={handleSelectColor}
              onAddToCart={handleAddToCart}
            />

            <Suspense fallback={null}>
              <CollectionsSection onSelectCollection={handleSelectCollection} />

              <ComparisonTable
                products={products}
                selectedColors={selectedColors}
                onAddToCart={handleAddToCart}
              />

              <FeatureSpotlight />

              <FaqSection />
            </Suspense>
          </>
        )}

        {activeView === 'account' && (
          <Suspense fallback={null}>
            <AccountPage
              onBackToStore={() => handleNavigateView('store', 'top')}
              onAfterAuthSuccess={handleAfterAuthSuccess}
              onOpenAdmin={() => handleNavigateView('admin')}
            />
          </Suspense>
        )}

        {activeView === 'admin' && (
          <Suspense fallback={null}>
            <AdminPage
              onBackToStore={() => handleNavigateView('store', 'top')}
              onViewInStore={handleViewDemoInStore}
              onCatalogMutated={loadLiveCatalog}
              onOpenExplainSandbox={handleOpenExplainSandbox}
            />
          </Suspense>
        )}
      </main>

      {activeView !== 'admin' && <NewsletterFooter onNavigateView={handleNavigateView} />}

      {activeView === 'store' && (
        <MobileStickyBar
          product={featuredProduct}
          colorway={featuredColor}
          isCartOpen={isCartOpen}
          onAddToCart={handleAddToCart}
          onVisibilityChange={setStickyBarVisible}
        />
      )}

      {/* Sole quiet trace when Explain Mode is off (sits above MobileStickyBar / mobile Admin tab bar) */}
      {!isCartOpen && (
        <div
          ref={pillContainerRef}
          data-explain-ui="true"
          data-explain-pill-root="true"
          className={`fixed ${explainMode ? 'z-[62]' : 'z-[45]'} right-4 sm:right-6 flex flex-col items-end gap-2 ${
            (activeView === 'store' && stickyBarVisible) || activeView === 'admin'
              ? 'bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-5'
              : 'bottom-[calc(1.25rem+env(safe-area-inset-bottom))] md:bottom-5'
          }`}
        >
        {pillMenuOpen && (
          <div
            role="menu"
            data-explain-ui="true"
            data-testid="explain-pill-menu"
            className="w-60 rounded-2xl bg-[var(--nv-elevated)] text-[var(--nv-ink)] border border-[var(--nv-border-strong)] shadow-[var(--nv-shadow)] p-1.5 space-y-1"
          >
            <button
              type="button"
              role="menuitem"
              data-explain-ui="true"
              data-testid="explain-menu-toggle-btn"
              onClick={() => {
                setPillMenuOpen(false);
                setExplainState(!explainMode);
              }}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-xs font-medium hover:bg-[var(--nv-surface)] flex items-center justify-between gap-2 cursor-pointer"
            >
              <span>{explainMode ? 'Exit Explain mode' : 'Turn on Explain mode'}</span>
              <kbd className="px-1.5 py-0.5 rounded bg-[var(--nv-surface)] border border-[var(--nv-border)] font-mono text-[10px] text-[var(--nv-muted)]">
                E
              </kbd>
            </button>
            <button
              type="button"
              role="menuitem"
              data-explain-ui="true"
              data-testid="explain-menu-tour-btn"
              onClick={() => {
                setPillMenuOpen(false);
                setExplainState(true, true);
              }}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-xs font-medium text-[var(--nv-accent)] hover:bg-[var(--nv-surface)] cursor-pointer"
            >
              Take the 2-minute tour
            </button>
            <button
              type="button"
              role="menuitem"
              data-explain-ui="true"
              data-testid="explain-menu-admin-demo-btn"
              onClick={() => {
                setPillMenuOpen(false);
                handleNavigateView('admin');
              }}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-xs font-medium text-[var(--nv-ink)] hover:bg-[var(--nv-surface)] border-t border-[var(--nv-border)] pt-2 cursor-pointer"
            >
              Try the admin demo &rarr;
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => setPillMenuOpen((v) => !v)}
          aria-expanded={pillMenuOpen}
          aria-haspopup="menu"
          data-explain-ui="true"
          data-testid="explain-toggle-pill"
          className={`min-h-[44px] px-4 py-2 rounded-full border shadow-[var(--nv-shadow)] text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
            explainMode
              ? 'bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] border-transparent'
              : 'bg-[var(--nv-elevated)] text-[var(--nv-muted)] hover:text-[var(--nv-ink)] border-[var(--nv-border-strong)]'
          }`}
        >
          {explainMode ? 'Explain mode · On' : 'Explain this site'}
        </button>
        </div>
      )}

      <Suspense fallback={null}>
        <CartDrawer
          isOpen={isCartOpen}
          items={cartItems}
          storageError={storageError}
          onClose={() => setIsCartOpen(false)}
          onUpdateQuantity={handleUpdateQuantity}
          onRemoveItem={handleRemoveItem}
          onClearCart={handleClearCart}
          onOrderCompleted={() => void loadLiveCatalog()}
          onNavigateAccount={() => handleNavigateView('account')}
        />
      </Suspense>

      {explainMounted && (
        <Suspense fallback={null}>
          <ExplainSystem
            isActive={explainMode}
            tourRequestedToken={tourRequestedToken}
            requestedExplainToken={requestedExplainToken}
            activeView={activeView}
            isCartOpen={isCartOpen}
            stickyBarVisible={activeView === 'store' && stickyBarVisible}
            onExit={() => setExplainState(false)}
            onPrepareTarget={handlePrepareExplainTarget}
          />
        </Suspense>
      )}
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <OrbiaAppShell />
    </AuthProvider>
  );
}
