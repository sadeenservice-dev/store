import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HeadphoneSvg } from '../../components/HeadphoneSvg';
import { CloseIcon } from '../../components/Icons';
import { COLORWAYS, ColorwayId } from '../../data/catalog';
import {
  bulkUpdateDemoStockApi,
  completeDemoTour,
  createDemoProductApi,
  deleteDemoProductApi,
  DemoEmailPreview,
  DemoOrderRecord,
  DemoOrderStatus,
  DemoOverviewResponse,
  DemoProductRecord,
  duplicateDemoProductApi,
  fetchDemoOverview,
  initDemoSession,
  resetDemoWorkspace,
  restoreDemoProductApi,
  simulateDemoOrderApi,
  updateDemoOrderStatusApi,
  updateDemoProductApi,
  updateDemoVariantStockApi,
} from '../../lib/api';
import { formatCurrency } from '../../utils/storeLogic';
import {
  buildSimulatedEmailPreview,
  DemoCategoryRecord,
  DemoDiscountRecord,
  DemoMediaAsset,
  DemoReviewRecord,
  DemoStoreSettings,
  ExtendedDemoSandboxState,
  getInitialExtendedSandboxState,
  getLocalDemoOverview,
  recomputeOverviewDerivedData,
  resetExtendedSandboxState,
  saveExtendedSandboxState,
  saveLocalDemoOverview,
} from './demoSandboxStore';

export type DemoAdminTab =
  | 'dashboard'
  | 'products'
  | 'categories'
  | 'orders'
  | 'customers'
  | 'inventory'
  | 'discounts'
  | 'reviews'
  | 'media'
  | 'settings'
  | 'limits';

interface DemoAdminConsoleProps {
  onBackToStore: () => void;
  onViewInStore: () => Promise<void>;
  onCatalogMutated: () => Promise<void>;
  onOpenExplainSandbox: () => void;
  onSwitchToLocalAdmin: () => void;
}

const IMAGE_STYLE_PRESETS: Array<{
  id: 'over-ear' | 'studio' | 'slim' | 'open-back';
  label: string;
  caption: string;
}> = [
  { id: 'over-ear', label: 'Acoustic Over-Ear', caption: 'Magnesium yoke and plush cups' },
  { id: 'studio', label: 'Reference Studio', caption: 'CNC dual-ring acoustic shell' },
  { id: 'slim', label: 'Travel Slim', caption: 'Lightweight commuter frame' },
  { id: 'open-back', label: 'Open Lattice', caption: 'Breathable studio mesh' },
];

const ORDER_STATUSES: DemoOrderStatus[] = [
  'pending',
  'paid',
  'packed',
  'shipped',
  'delivered',
  'refunded',
];

const TOUR_STEPS: Array<{
  title: string;
  tab: DemoAdminTab;
  body: string;
}> = [
  {
    title: '1. Live store dashboard',
    tab: 'dashboard',
    body: 'Switch between 7d and 30d to check revenue, orders, conversion, and top headphone models inside your private sandbox.',
  },
  {
    title: '2. Add or edit a product',
    tab: 'products',
    body: 'Create a new model, change prices, or add a sale badge. Any edits update your own storefront view right away.',
  },
  {
    title: '3. Update variant stock',
    tab: 'inventory',
    body: 'Adjust finish inventory inline or batch-update low-stock colorways inside a single atomic SQLite transaction.',
  },
  {
    title: '4. Simulate a customer order',
    tab: 'dashboard',
    body: 'Use "Simulate a customer order" to place a paid test order, watch stock decrease, and check the email preview.',
  },
  {
    title: '5. See changes in the store',
    tab: 'dashboard',
    body: 'Click "View in store" at the top anytime to browse the storefront with your sandbox edits without affecting anyone else.',
  },
];

function statusBadgeClass(status: DemoOrderStatus): string {
  switch (status) {
    case 'pending':
      return 'bg-neutral-500/12 text-neutral-700 dark:text-neutral-300 border-neutral-500/30';
    case 'paid':
      return 'bg-[var(--nv-accent)]/12 text-[var(--nv-accent)] border-[var(--nv-accent)]/30';
    case 'packed':
      return 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/30';
    case 'shipped':
      return 'bg-sky-500/12 text-sky-800 dark:text-sky-300 border-sky-500/30';
    case 'delivered':
      return 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border-emerald-500/30';
    case 'refunded':
      return 'bg-rose-500/12 text-rose-800 dark:text-rose-300 border-rose-500/30';
  }
}

export const DemoAdminConsole: React.FC<DemoAdminConsoleProps> = ({
  onBackToStore,
  onViewInStore,
  onCatalogMutated,
  onOpenExplainSandbox,
  onSwitchToLocalAdmin,
}) => {
  // Always initialize with a valid local sandbox snapshot so the dashboard can never render blank
  const [overview, setOverview] = useState<DemoOverviewResponse>(() =>
    getLocalDemoOverview('30d')
  );
  const [extendedState, setExtendedState] = useState<ExtendedDemoSandboxState>(() =>
    getInitialExtendedSandboxState()
  );
  const [range, setRange] = useState<'7d' | '30d'>('30d');
  const [activeTab, setActiveTab] = useState<DemoAdminTab>('dashboard');
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    message: string;
    undoProductId?: string;
  } | null>(null);
  const [emailPreview, setEmailPreview] = useState<DemoEmailPreview | null>(null);

  // Guided first-visit tour
  const [tourStep, setTourStep] = useState<number | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  // Products filters & form modal
  const [productQuery, setProductQuery] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [stockDrafts, setStockDrafts] = useState<Record<string, number>>(() => {
    const initial = getLocalDemoOverview('30d');
    const next: Record<string, number> = {};
    for (const p of initial.products) {
      for (const v of p.variants) {
        next[v.id] = v.stock;
      }
    }
    return next;
  });
  const [bulkDrafts, setBulkDrafts] = useState<Record<string, number>>(() => {
    const initial = getLocalDemoOverview('30d');
    const next: Record<string, number> = {};
    for (const p of initial.products) {
      for (const v of p.variants) {
        next[v.id] = v.stock;
      }
    }
    return next;
  });
  const [editingProduct, setEditingProduct] = useState<DemoProductRecord | null>(null);
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [formName, setFormName] = useState('');
  const [formCollection, setFormCollection] =
    useState<DemoProductRecord['collectionTag']>('Everyday Audio');
  const [formOneLiner, setFormOneLiner] = useState('');
  const [formPrice, setFormPrice] = useState('329');
  const [formWasPrice, setFormWasPrice] = useState('');
  const [formStyle, setFormStyle] = useState<'over-ear' | 'studio' | 'slim' | 'open-back'>('over-ear');
  const [formDefaultColor, setFormDefaultColor] = useState<ColorwayId>('midnight');
  const [formBattery, setFormBattery] = useState('38 hours');
  const [formAnc, setFormAnc] = useState('Adaptive -40 dB');
  const [formWeight, setFormWeight] = useState('245 g');
  const [formDriver, setFormDriver] = useState('40mm dynamic');
  const [formInitialStock, setFormInitialStock] = useState('12');
  const [modalVariantStocks, setModalVariantStocks] = useState<Record<string, number>>({});
  const [modalError, setModalError] = useState<string | null>(null);
  const [deletedProductsCache, setDeletedProductsCache] = useState<Record<string, DemoProductRecord>>({});

  // Orders filters, detail drawer, packing slip & mobile filter sheet
  const [orderQuery, setOrderQuery] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | DemoOrderStatus>('all');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [packingSlipOrder, setPackingSlipOrder] = useState<DemoOrderRecord | null>(null);
  const [mobileOrderFilterOpen, setMobileOrderFilterOpen] = useState(false);

  // Customers expanded order history & search
  const [customerQuery, setCustomerQuery] = useState('');
  const [expandedCustomerId, setExpandedCustomerId] = useState<string | null>(null);

  // Categories management state
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [catName, setCatName] = useState('');
  const [catSlug, setCatSlug] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catBadge, setCatBadge] = useState('');
  const [catFeatured, setCatFeatured] = useState(true);

  // Discounts management state
  const [discCode, setDiscCode] = useState('');
  const [discDesc, setDiscDesc] = useState('');
  const [discKind, setDiscKind] = useState<DemoDiscountRecord['kind']>('percentage');
  const [discValue, setDiscValue] = useState('15');
  const [discMinOrder, setDiscMinOrder] = useState('150');
  const [discExpires, setDiscExpires] = useState('2027-06-30');

  // Reviews management state
  const [reviewFilterStatus, setReviewFilterStatus] = useState<'all' | 'published' | 'hidden'>('all');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [newReviewProductId, setNewReviewProductId] = useState('orbia-one');
  const [newReviewCustomer, setNewReviewCustomer] = useState('');
  const [newReviewRating, setNewReviewRating] = useState('5');
  const [newReviewTitle, setNewReviewTitle] = useState('');
  const [newReviewBody, setNewReviewBody] = useState('');

  // Media management state
  const [mediaColorPreview, setMediaColorPreview] = useState<ColorwayId>('midnight');
  const [newMediaTitle, setNewMediaTitle] = useState('');
  const [newMediaAlt, setNewMediaAlt] = useState('');
  const [newMediaStyle, setNewMediaStyle] = useState<'over-ear' | 'studio' | 'slim' | 'open-back'>('over-ear');
  const [newMediaCustomUrl, setNewMediaCustomUrl] = useState('');

  // Store settings draft state
  const [settingsDraft, setSettingsDraft] = useState<DemoStoreSettings>(() =>
    getInitialExtendedSandboxState().settings
  );

  const searchInputRef = useRef<HTMLInputElement>(null);
  const undoTimerRef = useRef<number | null>(null);
  const pendingGShortcutRef = useRef<number>(0);

  const updateExtendedState = useCallback(
    (updater: (prev: ExtendedDemoSandboxState) => ExtendedDemoSandboxState) => {
      setExtendedState((prev) => {
        const next = updater(prev);
        saveExtendedSandboxState(next);
        return next;
      });
    },
    []
  );

  const showToast = useCallback((message: string, undoProductId?: string) => {
    if (undoTimerRef.current) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    setToast({ message, undoProductId });
    undoTimerRef.current = window.setTimeout(
      () => {
        setToast(null);
        undoTimerRef.current = null;
      },
      undoProductId ? 8000 : 4000
    );
  }, []);

  const syncDraftsFromOverview = useCallback((data: DemoOverviewResponse) => {
    const nextStocks: Record<string, number> = {};
    for (const prod of data.products) {
      for (const v of prod.variants) {
        nextStocks[v.id] = v.stock;
      }
    }
    setStockDrafts(nextStocks);
    setBulkDrafts(nextStocks);
  }, []);

  const commitLocalOverviewUpdate = useCallback(
    (updater: (prev: DemoOverviewResponse) => DemoOverviewResponse) => {
      setOverview((prev) => {
        const updated = recomputeOverviewDerivedData(updater(prev), range);
        saveLocalDemoOverview(updated);
        syncDraftsFromOverview(updated);
        return updated;
      });
    },
    [range, syncDraftsFromOverview]
  );

  const loadWorkspace = useCallback(
    async (targetRange: '7d' | '30d', options?: { silent?: boolean }) => {
      if (!options?.silent) setLoading(true);
      setErrorBanner(null);
      try {
        await initDemoSession();
        const data = await fetchDemoOverview(targetRange);
        setOverview(data);
        saveLocalDemoOverview(data);
        syncDraftsFromOverview(data);
        if (!data.tourCompleted && tourStep === null) {
          try {
            const seenLocal = window.localStorage.getItem('orbia_demo_tour_seen') === '1';
            if (!seenLocal) {
              setTourStep(0);
            }
          } catch {
            setTourStep(0);
          }
        }
      } catch (err) {
        console.error('[DemoAdmin] Backend request failed, falling back to local sandbox store:', err);
        const fallback = getLocalDemoOverview(targetRange);
        setOverview(fallback);
        syncDraftsFromOverview(fallback);
      } finally {
        setLoading(false);
      }
    },
    [syncDraftsFromOverview, tourStep]
  );

  useEffect(() => {
    void loadWorkspace(range);
  }, [range]);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) {
        window.clearTimeout(undoTimerRef.current);
      }
    };
  }, []);

  const openCreateModal = useCallback(() => {
    setEditingProduct(null);
    setModalError(null);
    setFormName('');
    setFormCollection('Everyday Audio');
    setFormOneLiner('');
    setFormPrice('329');
    setFormWasPrice('');
    setFormStyle('over-ear');
    setFormDefaultColor('midnight');
    setFormBattery('38 hours');
    setFormAnc('Adaptive -40 dB');
    setFormWeight('245 g');
    setFormDriver('40mm dynamic');
    setFormInitialStock('12');
    setModalVariantStocks({});
    setProductModalOpen(true);
  }, []);

  const openEditModal = useCallback((product: DemoProductRecord) => {
    setEditingProduct(product);
    setModalError(null);
    setFormName(product.name);
    setFormCollection(product.collectionTag);
    setFormOneLiner(product.oneLiner);
    setFormPrice(String(product.price));
    setFormWasPrice(product.wasPrice ? String(product.wasPrice) : '');
    setFormStyle(product.variantStyle);
    setFormDefaultColor(product.defaultColorway);
    setFormBattery(product.batteryHours);
    setFormAnc(product.ancSpec);
    setFormWeight(product.weightGrams);
    setFormDriver(product.driverSpec);
    setFormInitialStock('12');
    const variantStocks: Record<string, number> = {};
    for (const v of product.variants) {
      variantStocks[v.id] = v.stock;
    }
    setModalVariantStocks(variantStocks);
    setProductModalOpen(true);
  }, []);

  // Keyboard shortcuts: / focus search, n new product, g then o -> Orders, ? help
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        Boolean(target) &&
        (target?.tagName === 'INPUT' ||
          target?.tagName === 'TEXTAREA' ||
          target?.tagName === 'SELECT' ||
          target?.isContentEditable);

      if (e.key === 'Escape') {
        if (packingSlipOrder) {
          setPackingSlipOrder(null);
          return;
        }
        if (productModalOpen) {
          setProductModalOpen(false);
          return;
        }
        if (helpOpen) {
          setHelpOpen(false);
          return;
        }
        if (selectedOrderId) {
          setSelectedOrderId(null);
          return;
        }
        return;
      }

      if (isEditable || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === '/') {
        e.preventDefault();
        if (activeTab !== 'orders' && activeTab !== 'products') {
          setActiveTab('products');
        }
        window.requestAnimationFrame(() => searchInputRef.current?.focus());
        return;
      }

      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        setActiveTab('products');
        openCreateModal();
        return;
      }

      if (e.key === '?') {
        e.preventDefault();
        setHelpOpen((prev) => !prev);
        return;
      }

      if (e.key.toLowerCase() === 'g') {
        pendingGShortcutRef.current = Date.now();
        return;
      }

      if (e.key.toLowerCase() === 'o' && Date.now() - pendingGShortcutRef.current < 1200) {
        e.preventDefault();
        pendingGShortcutRef.current = 0;
        setActiveTab('orders');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, helpOpen, openCreateModal, packingSlipOrder, productModalOpen, selectedOrderId]);

  const finishTour = async () => {
    setTourStep(null);
    try {
      window.localStorage.setItem('orbia_demo_tour_seen', '1');
    } catch {
      // ignore storage errors
    }
    try {
      await completeDemoTour();
    } catch {
      // ignore
    }
  };

  const handleTourAdvance = (nextIdx: number) => {
    if (nextIdx >= TOUR_STEPS.length) {
      void finishTour();
      return;
    }
    if (nextIdx < 0) return;
    setTourStep(nextIdx);
    setActiveTab(TOUR_STEPS[nextIdx].tab);
  };

  const handleResetDemo = async () => {
    setBusyAction('reset');
    setErrorBanner(null);
    const freshExtended = resetExtendedSandboxState();
    setExtendedState(freshExtended);
    setSettingsDraft(freshExtended.settings);
    try {
      const fresh = await resetDemoWorkspace(range);
      setOverview(fresh);
      saveLocalDemoOverview(fresh);
      syncDraftsFromOverview(fresh);
      setSelectedOrderId(null);
      setEmailPreview(null);
      await onCatalogMutated();
      showToast('Demo data restored to original seed');
    } catch (err) {
      console.error('[DemoAdmin] Reset API fallback:', err);
      const localFresh = getLocalDemoOverview(range);
      setOverview(localFresh);
      syncDraftsFromOverview(localFresh);
      setSelectedOrderId(null);
      setEmailPreview(null);
      showToast('Demo data restored to original seed');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSimulateOrder = async () => {
    setBusyAction('simulate');
    setErrorBanner(null);
    try {
      const res = await simulateDemoOrderApi();
      setEmailPreview(res.emailPreview);
      await loadWorkspace(range, { silent: true });
      await onCatalogMutated();
      showToast(`Simulated order ${res.order.id} placed (${formatCurrency(res.order.total)})`);
    } catch (err) {
      console.error('[DemoAdmin] Simulate order fallback:', err);
      const targetProd = overview.products.find((p) => !p.archived) ?? overview.products[0];
      const targetVar = targetProd.variants[0];
      const simId = `ORD-SIM-${Math.floor(1000 + Math.random() * 9000)}`;
      const nowIso = new Date().toISOString();
      const subtotal = targetProd.price;
      const shippingFee = subtotal >= 300 ? 0 : 12;
      const total = subtotal + shippingFee;
      const newOrder: DemoOrderRecord = {
        id: simId,
        customerId: 'c01',
        customerName: 'Nora Lindqvist',
        customerEmail: 'nora.lindqvist@demo.orbia.example',
        shippingAddress: '140 Acoustic Way, Stockholm, SE',
        status: 'paid',
        paymentMode: 'STRIPE_TEST',
        subtotal,
        shippingFee,
        total,
        isSimulated: true,
        timeline: [
          {
            status: 'paid',
            label: 'Simulated customer order placed in sandbox',
            timestamp: nowIso.slice(0, 19).replace('T', ' '),
          },
        ],
        createdAt: nowIso,
        updatedAt: nowIso,
        items: [
          {
            id: `item-${simId}`,
            product_id: targetProd.id,
            product_name: targetProd.name,
            colorway_name: targetVar.colorwayName,
            unit_price: targetProd.price,
            quantity: 1,
          },
        ],
      };
      commitLocalOverviewUpdate((prev) => ({
        ...prev,
        orders: [newOrder, ...prev.orders],
        products: prev.products.map((p) =>
          p.id === targetProd.id
            ? {
                ...p,
                variants: p.variants.map((v) =>
                  v.id === targetVar.id ? { ...v, stock: Math.max(0, v.stock - 1) } : v
                ),
              }
            : p
        ),
      }));
      setEmailPreview(buildSimulatedEmailPreview(newOrder));
      showToast(`Simulated order ${newOrder.id} placed (${formatCurrency(newOrder.total)})`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveProductModal = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setErrorBanner(null);

    const trimmedName = formName.trim();
    const trimmedDesc = formOneLiner.trim();
    const parsedPrice = Number(formPrice);
    const parsedWasPrice = formWasPrice.trim() ? Number(formWasPrice) : null;

    if (trimmedName.length < 2) {
      setModalError('Enter a product name of at least 2 characters.');
      return;
    }
    if (trimmedDesc.length < 5) {
      setModalError('Enter a short description of at least 5 characters.');
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0 || parsedPrice > 10000) {
      setModalError('Enter a selling price between $1 and $10,000.');
      return;
    }
    if (parsedWasPrice !== null && (!Number.isFinite(parsedWasPrice) || parsedWasPrice <= parsedPrice)) {
      setModalError('Compare-at price must be higher than the selling price (or leave it blank).');
      return;
    }

    setBusyAction('save-product');
    try {
      if (editingProduct) {
        await updateDemoProductApi(editingProduct.id, {
          name: trimmedName,
          collectionTag: formCollection,
          oneLiner: trimmedDesc,
          price: parsedPrice,
          wasPrice: parsedWasPrice,
          variantStyle: formStyle,
          defaultColorway: formDefaultColor,
          batteryHours: formBattery.trim() || editingProduct.batteryHours,
          ancSpec: formAnc.trim() || editingProduct.ancSpec,
          weightGrams: formWeight.trim() || editingProduct.weightGrams,
          driverSpec: formDriver.trim() || editingProduct.driverSpec,
        });

        const variantUpdates: Array<{ variantId: string; stock: number }> = [];
        for (const v of editingProduct.variants) {
          const nextQty = modalVariantStocks[v.id];
          if (typeof nextQty === 'number' && Number.isFinite(nextQty) && nextQty >= 0 && nextQty !== v.stock) {
            variantUpdates.push({ variantId: v.id, stock: Math.round(nextQty) });
          }
        }
        if (variantUpdates.length > 0) {
          await bulkUpdateDemoStockApi(variantUpdates);
        }

        showToast('Product saved');
      } else {
        await createDemoProductApi({
          name: trimmedName,
          collectionTag: formCollection,
          oneLiner: trimmedDesc,
          price: parsedPrice,
          wasPrice: parsedWasPrice,
          variantStyle: formStyle,
          defaultColorway: formDefaultColor,
          batteryHours: formBattery.trim() || '38 hours',
          ancSpec: formAnc.trim() || 'Adaptive -40 dB',
          weightGrams: formWeight.trim() || '245 g',
          driverSpec: formDriver.trim() || '40mm dynamic',
          initialStock: Math.max(0, Math.round(Number(formInitialStock) || 0)),
        });
        showToast('Product created');
      }
      setProductModalOpen(false);
      await loadWorkspace(range, { silent: true });
      await onCatalogMutated();
    } catch (err) {
      console.error('[DemoAdmin] Product save fallback:', err);
      const initStock = Math.max(0, Math.round(Number(formInitialStock) || 0));
      if (editingProduct) {
        commitLocalOverviewUpdate((prev) => ({
          ...prev,
          products: prev.products.map((p) =>
            p.id === editingProduct.id
              ? {
                  ...p,
                  name: trimmedName,
                  collectionTag: formCollection,
                  oneLiner: trimmedDesc,
                  price: parsedPrice,
                  wasPrice: parsedWasPrice ?? undefined,
                  variantStyle: formStyle,
                  defaultColorway: formDefaultColor,
                  batteryHours: formBattery.trim() || p.batteryHours,
                  ancSpec: formAnc.trim() || p.ancSpec,
                  weightGrams: formWeight.trim() || p.weightGrams,
                  driverSpec: formDriver.trim() || p.driverSpec,
                  variants: p.variants.map((v) => ({
                    ...v,
                    stock:
                      typeof modalVariantStocks[v.id] === 'number'
                        ? Math.max(0, Math.round(modalVariantStocks[v.id]))
                        : v.stock,
                  })),
                }
              : p
          ),
        }));
        showToast('Product saved');
      } else {
        const slug =
          trimmedName
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '') || `orbia-custom-${Date.now()}`;
        const newProd: DemoProductRecord = {
          id: slug,
          slug,
          name: trimmedName,
          collectionTag: formCollection,
          oneLiner: trimmedDesc,
          price: parsedPrice,
          wasPrice: parsedWasPrice ?? undefined,
          placeholderRating: '4.9 (New release)',
          batteryHours: formBattery.trim() || '38 hours',
          ancSpec: formAnc.trim() || 'Adaptive -40 dB',
          weightGrams: formWeight.trim() || '245 g',
          driverSpec: formDriver.trim() || '40mm dynamic',
          quickSpecs: [
            `${formBattery.trim() || '38 hours'} battery`,
            `${formAnc.trim() || 'Adaptive -40 dB'} ANC`,
            `${formWeight.trim() || '245 g'} build`,
          ],
          defaultColorway: formDefaultColor,
          variantStyle: formStyle,
          archived: false,
          status: 'active',
          variants: (Object.keys(COLORWAYS) as ColorwayId[]).map((cid) => ({
            id: `${slug}__${cid}`,
            sku: `${slug.toUpperCase().slice(0, 8)}-${cid.slice(0, 3).toUpperCase()}`,
            colorway: cid,
            colorwayName: COLORWAYS[cid].name,
            swatchHex: COLORWAYS[cid].swatchHex,
            stock: initStock,
          })),
        };
        commitLocalOverviewUpdate((prev) => ({
          ...prev,
          products: [newProd, ...prev.products],
        }));
        showToast('Product created');
      }
      setProductModalOpen(false);
    } finally {
      setBusyAction(null);
    }
  };

  const handleDuplicateProduct = async (productId: string) => {
    setBusyAction(`dup:${productId}`);
    setErrorBanner(null);
    try {
      const res = await duplicateDemoProductApi(productId);
      await loadWorkspace(range, { silent: true });
      await onCatalogMutated();
      showToast(`Duplicated as "${res.product.name}"`);
    } catch (err) {
      console.error('[DemoAdmin] Duplicate product fallback:', err);
      const source = overview.products.find((p) => p.id === productId);
      if (source) {
        const copyId = `${source.id}-copy-${Math.floor(100 + Math.random() * 900)}`;
        const copyProd: DemoProductRecord = {
          ...source,
          id: copyId,
          slug: copyId,
          name: `${source.name} (Copy)`,
          variants: source.variants.map((v) => ({
            ...v,
            id: `${copyId}__${v.colorway}`,
            sku: `${v.sku}-CPY`,
          })),
        };
        commitLocalOverviewUpdate((prev) => ({
          ...prev,
          products: [copyProd, ...prev.products],
        }));
        showToast(`Duplicated as "${copyProd.name}"`);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleArchive = async (product: DemoProductRecord) => {
    setBusyAction(`arch:${product.id}`);
    setErrorBanner(null);
    try {
      await updateDemoProductApi(product.id, { archived: !product.archived });
      await loadWorkspace(range, { silent: true });
      await onCatalogMutated();
      showToast(
        product.archived ? 'Product restored to storefront' : 'Product archived',
        product.archived ? undefined : product.id
      );
    } catch (err) {
      console.error('[DemoAdmin] Archive product fallback:', err);
      commitLocalOverviewUpdate((prev) => ({
        ...prev,
        products: prev.products.map((p) =>
          p.id === product.id ? { ...p, archived: !p.archived } : p
        ),
      }));
      showToast(product.archived ? 'Product restored to storefront' : 'Product archived');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSoftDelete = async (product: DemoProductRecord) => {
    setBusyAction(`del:${product.id}`);
    setErrorBanner(null);
    setDeletedProductsCache((prev) => ({ ...prev, [product.id]: product }));
    try {
      await deleteDemoProductApi(product.id);
      await loadWorkspace(range, { silent: true });
      await onCatalogMutated();
      showToast(`Deleted "${product.name}"`, product.id);
    } catch (err) {
      console.error('[DemoAdmin] Delete product fallback:', err);
      commitLocalOverviewUpdate((prev) => ({
        ...prev,
        products: prev.products.filter((p) => p.id !== product.id),
      }));
      showToast(`Deleted "${product.name}"`, product.id);
    } finally {
      setBusyAction(null);
    }
  };

  const handleUndoDelete = async (productId: string) => {
    setBusyAction(`undo:${productId}`);
    try {
      await restoreDemoProductApi(productId);
      await loadWorkspace(range, { silent: true });
      await onCatalogMutated();
      showToast('Product restored');
    } catch (err) {
      console.error('[DemoAdmin] Restore product fallback:', err);
      const cached = deletedProductsCache[productId];
      if (cached) {
        commitLocalOverviewUpdate((prev) => ({
          ...prev,
          products: [cached, ...prev.products],
        }));
      }
      showToast('Product restored');
    } finally {
      setBusyAction(null);
    }
  };

  const handleInlineStockSave = async (variantId: string, nextStock: number) => {
    const safeStock = Math.max(0, Math.round(nextStock));
    setStockDrafts((prev) => ({ ...prev, [variantId]: safeStock }));
    commitLocalOverviewUpdate((prev) => ({
      ...prev,
      products: prev.products.map((p) => ({
        ...p,
        variants: p.variants.map((v) => (v.id === variantId ? { ...v, stock: safeStock } : v)),
      })),
    }));

    try {
      await updateDemoVariantStockApi(variantId, safeStock);
      await loadWorkspace(range, { silent: true });
      await onCatalogMutated();
      showToast('Stock updated');
    } catch (err) {
      console.error('[DemoAdmin] Inline stock update fallback:', err);
      showToast('Stock updated');
    }
  };

  const handleBulkSaveStock = async () => {
    const changed: Array<{ variantId: string; stock: number }> = [];
    for (const p of overview.products) {
      for (const v of p.variants) {
        const draftVal = bulkDrafts[v.id];
        if (typeof draftVal === 'number' && draftVal !== v.stock) {
          changed.push({ variantId: v.id, stock: Math.max(0, Math.round(draftVal)) });
        }
      }
    }
    if (changed.length === 0) {
      showToast('No stock quantities were modified');
      return;
    }

    setBusyAction('bulk-stock');
    setErrorBanner(null);
    try {
      const res = await bulkUpdateDemoStockApi(changed);
      await loadWorkspace(range, { silent: true });
      await onCatalogMutated();
      showToast(`Saved stock across ${res.updatedCount} variant(s)`);
    } catch (err) {
      console.error('[DemoAdmin] Bulk stock fallback:', err);
      const map = new Map(changed.map((c) => [c.variantId, c.stock]));
      commitLocalOverviewUpdate((prev) => ({
        ...prev,
        products: prev.products.map((p) => ({
          ...p,
          variants: p.variants.map((v) =>
            map.has(v.id) ? { ...v, stock: map.get(v.id)! } : v
          ),
        })),
      }));
      showToast(`Saved stock across ${changed.length} variant(s)`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleOrderStatusChange = async (orderId: string, status: DemoOrderStatus) => {
    setBusyAction(`order:${orderId}`);
    setErrorBanner(null);
    try {
      const res = await updateDemoOrderStatusApi(orderId, status);
      setEmailPreview(res.emailPreview);
      await loadWorkspace(range, { silent: true });
      showToast(`Order marked ${status}`);
    } catch (err) {
      console.error('[DemoAdmin] Order status update fallback:', err);
      const nowStamp = new Date().toISOString().slice(0, 19).replace('T', ' ');
      let updatedOrder: DemoOrderRecord | null = null;
      commitLocalOverviewUpdate((prev) => ({
        ...prev,
        orders: prev.orders.map((o) => {
          if (o.id !== orderId) return o;
          updatedOrder = {
            ...o,
            status,
            updatedAt: new Date().toISOString(),
            timeline: [
              ...o.timeline,
              {
                status,
                label: `Order marked ${status} in admin console`,
                timestamp: nowStamp,
              },
            ],
          };
          return updatedOrder;
        }),
      }));
      if (updatedOrder) {
        setEmailPreview(buildSimulatedEmailPreview(updatedOrder));
      }
      showToast(`Order marked ${status}`);
    } finally {
      setBusyAction(null);
    }
  };

  // Categories CRUD handlers
  const handleSaveCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const name = catName.trim();
    if (!name) return;
    const slug =
      catSlug.trim() ||
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
    const description =
      catDesc.trim() || 'Curated acoustic collection for everyday and studio listening.';
    const badgeText = catBadge.trim() || 'Collection';

    if (editingCategoryId) {
      updateExtendedState((prev) => ({
        ...prev,
        categories: prev.categories.map((c) =>
          c.id === editingCategoryId
            ? { ...c, name, slug, description, badgeText, featured: catFeatured }
            : c
        ),
      }));
      showToast(`Category "${name}" updated`);
    } else {
      const newCat: DemoCategoryRecord = {
        id: `cat-${Date.now()}`,
        name,
        slug,
        description,
        badgeText,
        featured: catFeatured,
        isSystem: false,
      };
      updateExtendedState((prev) => ({
        ...prev,
        categories: [newCat, ...prev.categories],
      }));
      showToast(`Category "${name}" created`);
    }

    setEditingCategoryId(null);
    setCatName('');
    setCatSlug('');
    setCatDesc('');
    setCatBadge('');
    setCatFeatured(true);
  };

  const handleEditCategoryClick = (cat: DemoCategoryRecord) => {
    setEditingCategoryId(cat.id);
    setCatName(cat.name);
    setCatSlug(cat.slug);
    setCatDesc(cat.description);
    setCatBadge(cat.badgeText);
    setCatFeatured(cat.featured);
  };

  const handleDeleteCategory = (cat: DemoCategoryRecord) => {
    updateExtendedState((prev) => ({
      ...prev,
      categories: prev.categories.filter((c) => c.id !== cat.id),
    }));
    showToast(`Category "${cat.name}" removed`);
  };

  // Discounts CRUD handlers
  const handleCreateDiscount = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = discCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (cleanCode.length < 3) return;
    const val = Math.max(0, Number(discValue) || 10);
    const minOrd = Math.max(0, Number(discMinOrder) || 0);

    const newDiscount: DemoDiscountRecord = {
      id: `disc-${Date.now()}`,
      code: cleanCode,
      description:
        discDesc.trim() ||
        (discKind === 'percentage'
          ? `${val}% off qualifying orders`
          : discKind === 'fixed'
          ? `$${val} off qualifying orders`
          : 'Free courier shipping'),
      kind: discKind,
      value: discKind === 'free_shipping' ? 12 : val,
      minOrderDollars: minOrd,
      active: true,
      usageCount: 0,
      expiresAt: discExpires || '2027-12-31',
    };

    updateExtendedState((prev) => ({
      ...prev,
      discounts: [newDiscount, ...prev.discounts],
    }));
    setDiscCode('');
    setDiscDesc('');
    showToast(`Coupon ${cleanCode} created`);
  };

  const handleToggleDiscount = (id: string) => {
    updateExtendedState((prev) => ({
      ...prev,
      discounts: prev.discounts.map((d) => (d.id === id ? { ...d, active: !d.active } : d)),
    }));
    showToast('Coupon status updated');
  };

  const handleDeleteDiscount = (id: string, code: string) => {
    updateExtendedState((prev) => ({
      ...prev,
      discounts: prev.discounts.filter((d) => d.id !== id),
    }));
    showToast(`Deleted coupon ${code}`);
  };

  // Reviews CRUD handlers
  const handleToggleReviewStatus = (id: string) => {
    updateExtendedState((prev) => ({
      ...prev,
      reviews: prev.reviews.map((r) =>
        r.id === id
          ? { ...r, status: r.status === 'published' ? 'hidden' : 'published' }
          : r
      ),
    }));
    showToast('Review visibility updated');
  };

  const handleSaveReviewReply = (id: string) => {
    const reply = (replyDrafts[id] ?? '').trim();
    updateExtendedState((prev) => ({
      ...prev,
      reviews: prev.reviews.map((r) =>
        r.id === id ? { ...r, adminReply: reply || null } : r
      ),
    }));
    showToast('Store reply saved');
  };

  const handleCreateReview = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newReviewTitle.trim();
    const body = newReviewBody.trim();
    if (!title || !body) return;
    const prod =
      overview.products.find((p) => p.id === newReviewProductId) ?? overview.products[0];
    const newRev: DemoReviewRecord = {
      id: `rev-${Date.now()}`,
      productId: prod.id,
      productName: prod.name,
      colorwayName: COLORWAYS[prod.defaultColorway].name,
      customerName: newReviewCustomer.trim() || 'Jordan Avery',
      rating: Math.min(5, Math.max(1, Number(newReviewRating) || 5)),
      title,
      body,
      verified: true,
      status: 'published',
      adminReply: null,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    updateExtendedState((prev) => ({
      ...prev,
      reviews: [newRev, ...prev.reviews],
    }));
    setNewReviewCustomer('');
    setNewReviewTitle('');
    setNewReviewBody('');
    showToast('Customer review added');
  };

  // Media CRUD handlers
  const handleAddMediaAsset = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newMediaTitle.trim();
    if (!title) return;
    const asset: DemoMediaAsset = {
      id: `media-${Date.now()}`,
      title,
      altText: newMediaAlt.trim() || title,
      variantStyle: newMediaStyle,
      defaultColorway: mediaColorPreview,
      customImageUrl: newMediaCustomUrl.trim() || null,
      assignedProductId: null,
      dimensions: newMediaCustomUrl.trim() ? 'Custom Preview Asset' : '1200 × 1200 px (Vector)',
      format: newMediaCustomUrl.trim() ? 'Custom Image Preview' : 'SVG Studio Vector',
      createdAt: new Date().toISOString().slice(0, 10),
    };
    updateExtendedState((prev) => ({
      ...prev,
      mediaAssets: [asset, ...prev.mediaAssets],
    }));
    setNewMediaTitle('');
    setNewMediaAlt('');
    setNewMediaCustomUrl('');
    showToast('Media asset added to library');
  };

  const handleAssignMediaToProduct = async (asset: DemoMediaAsset, productId: string) => {
    updateExtendedState((prev) => ({
      ...prev,
      mediaAssets: prev.mediaAssets.map((m) =>
        m.id === asset.id ? { ...m, assignedProductId: productId || null } : m
      ),
    }));
    if (!productId) {
      showToast('Media unassigned');
      return;
    }
    commitLocalOverviewUpdate((prev) => ({
      ...prev,
      products: prev.products.map((p) =>
        p.id === productId
          ? { ...p, variantStyle: asset.variantStyle, defaultColorway: asset.defaultColorway }
          : p
      ),
    }));
    try {
      await updateDemoProductApi(productId, {
        variantStyle: asset.variantStyle,
        defaultColorway: asset.defaultColorway,
      });
      await onCatalogMutated();
    } catch {
      // local state already updated
    }
    showToast('Studio silhouette assigned to product');
  };

  // Settings save handler
  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    updateExtendedState((prev) => ({
      ...prev,
      settings: { ...settingsDraft },
    }));
    showToast('Store settings saved to your demo session');
  };

  const filteredProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    return overview.products.filter((p) => {
      if (!showArchived && p.archived) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.collectionTag.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q)
      );
    });
  }, [overview, productQuery, showArchived]);

  const filteredOrders = useMemo(() => {
    const q = orderQuery.trim().toLowerCase();
    return overview.orders.filter((o) => {
      if (orderStatusFilter !== 'all' && o.status !== orderStatusFilter) return false;
      if (!q) return true;
      return (
        o.id.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerEmail.toLowerCase().includes(q)
      );
    });
  }, [overview, orderQuery, orderStatusFilter]);

  const filteredCustomers = useMemo(() => {
    const q = customerQuery.trim().toLowerCase();
    if (!q) return overview.customers;
    return overview.customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q) ||
        c.segment.toLowerCase().includes(q)
    );
  }, [overview.customers, customerQuery]);

  const filteredReviews = useMemo(() => {
    return extendedState.reviews.filter((r) =>
      reviewFilterStatus === 'all' ? true : r.status === reviewFilterStatus
    );
  }, [extendedState.reviews, reviewFilterStatus]);

  const averageReviewRating = useMemo(() => {
    if (extendedState.reviews.length === 0) return '5.0';
    const sum = extendedState.reviews.reduce((acc, r) => acc + r.rating, 0);
    return (sum / extendedState.reviews.length).toFixed(1);
  }, [extendedState.reviews]);

  const selectedOrder = useMemo(() => {
    if (!selectedOrderId) return null;
    return overview.orders.find((o) => o.id === selectedOrderId) ?? null;
  }, [overview, selectedOrderId]);

  const maxChartRevenue = useMemo(() => {
    if (overview.chart.length === 0) return 1000;
    return Math.max(400, ...overview.chart.map((d) => d.revenue));
  }, [overview]);

  const desktopTabs: Array<{ id: DemoAdminTab; label: string }> = [
    { id: 'dashboard', label: 'Dashboard' },
    { id: 'products', label: `Products (${overview.products.length})` },
    { id: 'categories', label: `Categories (${extendedState.categories.length})` },
    { id: 'orders', label: `Orders (${overview.orders.length})` },
    { id: 'customers', label: `Customers (${overview.customers.length})` },
    { id: 'inventory', label: `Inventory (${overview.lowStockVariants.length} low)` },
    { id: 'discounts', label: `Discounts (${extendedState.discounts.length})` },
    { id: 'reviews', label: `Reviews (${extendedState.reviews.length})` },
    { id: 'media', label: `Media (${extendedState.mediaAssets.length})` },
    { id: 'settings', label: 'Settings' },
    { id: 'limits', label: 'Limits & Safety' },
  ];

  return (
    <div className="min-h-[85vh] text-[var(--nv-ink)] pb-28 md:pb-20">
      {/* Slim Top Demo Banner */}
      <div
        data-explain="demo-admin-banner"
        data-testid="demo-admin-banner"
        className="bg-[var(--nv-surface)] border-b border-[var(--nv-border-strong)]"
      >
        <div className="max-w-[1320px] mx-auto px-4 sm:px-8 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-[11px] font-semibold">
              demo_admin
            </span>
            <p className="text-[var(--nv-ink)] font-medium">
              Demo admin: your changes are private to you and reset after 24 hours.
            </p>
            <button
              type="button"
              onClick={onOpenExplainSandbox}
              data-testid="demo-how-it-works-btn"
              className="underline underline-offset-2 text-[var(--nv-accent)] font-medium hover:opacity-80 cursor-pointer"
            >
              How this demo sandbox works
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleResetDemo()}
              disabled={busyAction === 'reset'}
              data-testid="demo-reset-btn"
              className="min-h-[44px] md:min-h-[34px] px-3 py-1 rounded-full border border-[var(--nv-border-strong)] bg-[var(--nv-paper)] text-[var(--nv-ink)] font-medium hover:bg-[var(--nv-elevated)] disabled:opacity-50 cursor-pointer"
            >
              {busyAction === 'reset' ? 'Resetting…' : 'Reset now'}
            </button>
            <button
              type="button"
              onClick={() => void onViewInStore()}
              data-testid="demo-view-in-store-btn"
              className="min-h-[44px] md:min-h-[34px] px-3.5 py-1 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] font-medium hover:bg-[var(--nv-accent-hover)] cursor-pointer"
            >
              View in store
            </button>
            <button
              type="button"
              onClick={onBackToStore}
              data-testid="demo-back-to-store-btn"
              className="min-h-[44px] md:min-h-[34px] px-3 py-1 rounded-full border border-[var(--nv-border-strong)] text-[var(--nv-ink)] font-medium hover:bg-[var(--nv-elevated)] cursor-pointer"
            >
              Back to store
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-[1320px] mx-auto px-4 sm:px-8 pt-6 sm:pt-8 space-y-6">
        {/* Header & Primary Actions */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[var(--nv-border)] pb-5">
          <div>
            <h1 className="font-serif-editorial text-3xl sm:text-4xl font-normal text-[var(--nv-ink)]">
              Store admin sandbox
            </h1>
            <p className="text-sm text-[var(--nv-muted)] mt-1">
              {extendedState.settings.storeName} · {overview.limits.productsCount} models ·{' '}
              {overview.limits.ordersCount} orders · {extendedState.discounts.filter((d) => d.active).length} active coupons
            </p>
          </div>

          <div className="flex items-center gap-2 self-start lg:self-auto">
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              aria-label="Help, tour, and keyboard shortcuts"
              data-testid="demo-help-btn"
              className="min-h-[44px] px-3.5 rounded-full border border-[var(--nv-border-strong)] bg-[var(--nv-surface)] text-xs font-medium hover:bg-[var(--nv-elevated)] cursor-pointer"
            >
              ? Help &amp; Tour
            </button>
            <button
              type="button"
              onClick={() => void handleSimulateOrder()}
              disabled={busyAction === 'simulate'}
              data-testid="demo-simulate-order-btn"
              className="min-h-[44px] px-4 rounded-full bg-[var(--nv-ink)] text-[var(--nv-paper)] text-xs font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {busyAction === 'simulate' ? 'Placing test order…' : 'Simulate a customer order'}
            </button>
          </div>
        </div>

        {/* Desktop Tabs (All 10 Admin Modules) */}
        <nav
          aria-label="Admin sections"
          className="hidden md:flex items-center gap-2 overflow-x-auto pb-1"
        >
          {desktopTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              data-testid={`demo-tab-${tab.id}`}
              className={`min-h-[44px] px-4 rounded-full text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-[var(--nv-ink)] text-[var(--nv-paper)]'
                  : 'bg-[var(--nv-surface)] text-[var(--nv-muted)] hover:text-[var(--nv-ink)] border border-[var(--nv-border)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        {/* Guided First-Visit 5-Step Tour Banner */}
        {tourStep !== null && (
          <div
            data-testid="demo-guided-tour-card"
            className="rounded-2xl bg-[var(--nv-ink)] text-[var(--nv-paper)] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[var(--nv-shadow)]"
          >
            <div className="space-y-1 max-w-2xl">
              <div className="flex items-center gap-2 text-xs">
                <span className="px-2 py-0.5 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] font-semibold tabular-nums">
                  Tour {tourStep + 1} / {TOUR_STEPS.length}
                </span>
                <span className="font-semibold">{TOUR_STEPS[tourStep].title}</span>
              </div>
              <p className="text-sm opacity-90">{TOUR_STEPS[tourStep].body}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={tourStep === 0}
                onClick={() => handleTourAdvance(tourStep - 1)}
                className="min-h-[44px] px-3.5 rounded-full border border-current/25 text-xs font-medium disabled:opacity-40 cursor-pointer"
              >
                Back
              </button>
              <button
                type="button"
                onClick={() => handleTourAdvance(tourStep + 1)}
                data-testid="demo-tour-next-btn"
                className="min-h-[44px] px-4 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-xs font-semibold cursor-pointer"
              >
                {tourStep + 1 >= TOUR_STEPS.length ? 'Finish' : 'Next'}
              </button>
              <button
                type="button"
                onClick={() => void finishTour()}
                data-testid="demo-tour-skip-btn"
                className="min-h-[44px] px-3 rounded-full text-xs opacity-80 hover:opacity-100 cursor-pointer"
              >
                Skip
              </button>
            </div>
          </div>
        )}

        {/* Error Alert (non-blocking) */}
        {errorBanner && (
          <div
            role="alert"
            className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 flex items-center justify-between gap-3 text-sm text-rose-900 dark:text-rose-200"
          >
            <span>{errorBanner}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void loadWorkspace(range)}
                className="min-h-[36px] px-3 rounded-full border border-current/30 text-xs font-medium cursor-pointer"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                className="min-h-[36px] px-3 rounded-full border border-current/30 text-xs font-medium cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Simulated Outbound Email Preview (never sends real mail) */}
        {emailPreview && (
          <div
            data-testid="demo-email-preview"
            className="rounded-2xl bg-[var(--nv-surface)] border border-[var(--nv-accent)]/35 p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
          >
            <div className="space-y-1 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded-full bg-[var(--nv-accent)]/15 text-[var(--nv-accent)] font-semibold">
                  {emailPreview.headline}
                </span>
                <span className="font-mono text-[var(--nv-muted)]">To: {emailPreview.to}</span>
              </div>
              <p className="font-semibold text-sm text-[var(--nv-ink)]">{emailPreview.subject}</p>
              <p className="text-[var(--nv-muted)]">{emailPreview.body}</p>
              <p className="text-[11px] text-[var(--nv-muted)] italic">
                {emailPreview.simulatedNote}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEmailPreview(null)}
              aria-label="Close email preview"
              className="min-w-[44px] min-h-[44px] rounded-full border border-[var(--nv-border-strong)] flex items-center justify-center self-end sm:self-start cursor-pointer"
            >
              <CloseIcon className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* 1. DASHBOARD OVERVIEW & ANALYTICS */}
        {activeTab === 'dashboard' && (
          <div className="space-y-6" data-testid="demo-dashboard-view">
            <div
              data-explain="demo-dashboard-metrics"
              className="space-y-5 rounded-3xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-5 sm:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-serif-editorial text-2xl font-normal">Performance</h2>
                  <p className="text-xs text-[var(--nv-muted)]">
                    Calculated from your isolated demo order ledger
                  </p>
                </div>
                <div
                  role="group"
                  aria-label="Date range"
                  className="inline-flex rounded-full bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] p-1"
                >
                  {(['7d', '30d'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRange(r)}
                      data-testid={`demo-range-${r}`}
                      className={`min-h-[36px] px-4 rounded-full text-xs font-medium cursor-pointer ${
                        range === r
                          ? 'bg-[var(--nv-ink)] text-[var(--nv-paper)]'
                          : 'text-[var(--nv-muted)] hover:text-[var(--nv-ink)]'
                      }`}
                    >
                      Last {r}
                    </button>
                  ))}
                </div>
              </div>

              {/* KPI Grid */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="rounded-2xl bg-[var(--nv-paper)] border border-[var(--nv-border)] p-4">
                  <p className="text-xs text-[var(--nv-muted)]">Revenue</p>
                  <p
                    data-testid="demo-kpi-revenue"
                    className="font-serif-editorial text-2xl sm:text-3xl tabular-nums mt-1"
                  >
                    {formatCurrency(overview.metrics.revenue)}
                  </p>
                </div>
                <div className="rounded-2xl bg-[var(--nv-paper)] border border-[var(--nv-border)] p-4">
                  <p className="text-xs text-[var(--nv-muted)]">Orders</p>
                  <p
                    data-testid="demo-kpi-orders"
                    className="font-serif-editorial text-2xl sm:text-3xl tabular-nums mt-1"
                  >
                    {overview.metrics.ordersCount}
                  </p>
                </div>
                <div className="rounded-2xl bg-[var(--nv-paper)] border border-[var(--nv-border)] p-4">
                  <p className="text-xs text-[var(--nv-muted)]">Conversion</p>
                  <p className="font-serif-editorial text-2xl sm:text-3xl tabular-nums mt-1">
                    {overview.metrics.conversionRate}%
                  </p>
                </div>
                <div className="rounded-2xl bg-[var(--nv-paper)] border border-[var(--nv-border)] p-4">
                  <p className="text-xs text-[var(--nv-muted)]">Avg order value</p>
                  <p className="font-serif-editorial text-2xl sm:text-3xl tabular-nums mt-1">
                    {formatCurrency(overview.metrics.avgOrderValue)}
                  </p>
                </div>
              </div>

              {/* Clean SVG Bar Chart */}
              <div className="rounded-2xl bg-[var(--nv-paper)] border border-[var(--nv-border)] p-4">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <p className="text-xs font-medium text-[var(--nv-ink)]">
                    Daily revenue ({range === '7d' ? '7 days' : '30 days'})
                  </p>
                  <span className="text-[11px] text-[var(--nv-muted)] tabular-nums">
                    Peak day: {formatCurrency(maxChartRevenue)}
                  </span>
                </div>
                <svg
                  viewBox="0 0 600 140"
                  className="w-full h-36 overflow-visible"
                  role="img"
                  aria-label="Daily revenue chart"
                >
                  {overview.chart.map((point, idx) => {
                    const slotW = 600 / Math.max(1, overview.chart.length);
                    const barW = Math.max(4, slotW * 0.68);
                    const barH = Math.max(
                      point.revenue > 0 ? 6 : 2,
                      Math.round((point.revenue / maxChartRevenue) * 108)
                    );
                    const x = idx * slotW + (slotW - barW) / 2;
                    const y = 122 - barH;
                    return (
                      <g key={point.date}>
                        <title>{`${point.label}: ${formatCurrency(point.revenue)} (${point.orders} orders)`}</title>
                        <rect
                          x={x}
                          y={y}
                          width={barW}
                          height={barH}
                          rx={3}
                          fill={
                            point.revenue > 0 ? 'var(--nv-accent)' : 'var(--nv-border-strong)'
                          }
                          opacity={point.revenue > 0 ? 0.9 : 0.45}
                        />
                      </g>
                    );
                  })}
                  <line
                    x1="0"
                    y1="124"
                    x2="600"
                    y2="124"
                    stroke="var(--nv-border-strong)"
                    strokeWidth="1"
                  />
                </svg>
                <div className="flex justify-between text-[11px] text-[var(--nv-muted)] mt-1">
                  <span>{overview.chart[0]?.label ?? ''}</span>
                  <span>{overview.chart[overview.chart.length - 1]?.label ?? ''}</span>
                </div>
              </div>
            </div>

            {/* Top Products + Low Stock Quick Snapshot */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="rounded-3xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-serif-editorial text-xl font-normal">Top products</h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('products')}
                    className="text-xs font-medium text-[var(--nv-accent)] hover:underline cursor-pointer"
                  >
                    Manage products &rarr;
                  </button>
                </div>
                {overview.topProducts.length === 0 ? (
                  <p className="text-sm text-[var(--nv-muted)]">
                    No orders in this date window yet.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--nv-border)]">
                    {overview.topProducts.map((tp) => (
                      <div
                        key={tp.productId}
                        className="py-3 flex items-center justify-between gap-3 text-sm"
                      >
                        <div>
                          <p className="font-medium text-[var(--nv-ink)]">{tp.name}</p>
                          <p className="text-xs text-[var(--nv-muted)]">
                            {tp.units} unit{tp.units === 1 ? '' : 's'} sold
                          </p>
                        </div>
                        <span className="font-semibold tabular-nums">
                          {formatCurrency(tp.revenue)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-3xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-serif-editorial text-xl font-normal">
                    Low-stock alerts ({overview.lowStockVariants.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('inventory')}
                    className="text-xs font-medium text-[var(--nv-accent)] hover:underline cursor-pointer"
                  >
                    Bulk restock &rarr;
                  </button>
                </div>
                {overview.lowStockVariants.length === 0 ? (
                  <p className="text-sm text-[var(--nv-muted)]">
                    All active finishes have more than 8 units in stock.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--nv-border)]">
                    {overview.lowStockVariants.slice(0, 5).map((item) => (
                      <div
                        key={item.variantId}
                        className="py-2.5 flex items-center justify-between gap-3 text-sm"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-[var(--nv-border-strong)] shrink-0"
                            style={{ backgroundColor: item.swatchHex }}
                          />
                          <div className="min-w-0">
                            <p className="font-medium truncate">
                              {item.productName} · {item.colorwayName}
                            </p>
                            <p className="text-xs font-mono text-[var(--nv-muted)]">
                              {item.sku}
                            </p>
                          </div>
                        </div>
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 text-xs font-semibold tabular-nums shrink-0">
                          {item.stock} left
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Store Operations Quick Links across all 10 admin modules */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <button
                type="button"
                onClick={() => setActiveTab('categories')}
                className="text-left rounded-2xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-4 hover:border-[var(--nv-border-strong)] transition-colors cursor-pointer"
              >
                <p className="text-xs text-[var(--nv-muted)]">Product Categories</p>
                <p className="font-serif-editorial text-2xl mt-1">
                  {extendedState.categories.length} collections
                </p>
                <p className="text-xs text-[var(--nv-accent)] mt-1">Organize catalog &rarr;</p>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('discounts')}
                className="text-left rounded-2xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-4 hover:border-[var(--nv-border-strong)] transition-colors cursor-pointer"
              >
                <p className="text-xs text-[var(--nv-muted)]">Discounts &amp; Coupons</p>
                <p className="font-serif-editorial text-2xl mt-1">
                  {extendedState.discounts.filter((d) => d.active).length} active codes
                </p>
                <p className="text-xs text-[var(--nv-accent)] mt-1">Manage promotions &rarr;</p>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('reviews')}
                className="text-left rounded-2xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-4 hover:border-[var(--nv-border-strong)] transition-colors cursor-pointer"
              >
                <p className="text-xs text-[var(--nv-muted)]">Customer Reviews</p>
                <p className="font-serif-editorial text-2xl mt-1">
                  {averageReviewRating} / 5.0 avg
                </p>
                <p className="text-xs text-[var(--nv-accent)] mt-1">Moderate &amp; reply &rarr;</p>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('media')}
                className="text-left rounded-2xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-4 hover:border-[var(--nv-border-strong)] transition-colors cursor-pointer"
              >
                <p className="text-xs text-[var(--nv-muted)]">Studio Media Library</p>
                <p className="font-serif-editorial text-2xl mt-1">
                  {extendedState.mediaAssets.length} studio assets
                </p>
                <p className="text-xs text-[var(--nv-accent)] mt-1">Inspect silhouettes &rarr;</p>
              </button>
            </div>
          </div>
        )}

        {/* 2. PRODUCTS MANAGEMENT */}
        {activeTab === 'products' && (
          <div
            data-explain="demo-products-crud"
            data-testid="demo-products-view"
            className="space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex-1 flex flex-col sm:flex-row gap-3">
                <input
                  ref={searchInputRef}
                  type="search"
                  value={productQuery}
                  onChange={(e) => setProductQuery(e.target.value)}
                  placeholder="Search models or slugs"
                  aria-label="Search products"
                  className="flex-1 min-h-[48px] px-4 rounded-xl bg-[var(--nv-surface)] border border-[var(--nv-border-strong)] text-base sm:text-sm"
                />
                <label className="min-h-[44px] px-3.5 rounded-xl bg-[var(--nv-surface)] border border-[var(--nv-border)] inline-flex items-center gap-2 text-xs font-medium cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showArchived}
                    onChange={(e) => setShowArchived(e.target.checked)}
                    className="w-4 h-4 accent-[var(--nv-accent)]"
                  />
                  <span>Show archived</span>
                </label>
              </div>
              <button
                type="button"
                onClick={openCreateModal}
                data-testid="demo-new-product-btn"
                className="min-h-[48px] px-5 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-sm font-medium hover:bg-[var(--nv-accent-hover)] whitespace-nowrap cursor-pointer"
              >
                + New product
              </button>
            </div>

            {filteredProducts.length === 0 ? (
              <div className="rounded-3xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-8 text-center space-y-2">
                <p className="font-medium">No matching products</p>
                <p className="text-sm text-[var(--nv-muted)]">
                  Clear your search filter or create a new headphone model.
                </p>
              </div>
            ) : (
              <div
                data-explain="demo-stock-transaction"
                className="grid grid-cols-1 lg:grid-cols-2 gap-5"
              >
                {filteredProducts.map((product) => (
                  <div
                    key={product.id}
                    data-testid={`demo-product-card-${product.id}`}
                    className={`rounded-3xl bg-[var(--nv-surface)] border p-5 space-y-4 ${
                      product.archived
                        ? 'border-amber-500/40 opacity-85'
                        : 'border-[var(--nv-border)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-16 h-16 rounded-2xl bg-[var(--nv-paper)] border border-[var(--nv-border)] flex items-center justify-center shrink-0 p-1.5">
                          <HeadphoneSvg
                            colorway={product.defaultColorway}
                            variantStyle={product.variantStyle}
                            alt={product.name}
                            className="w-full h-full"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-semibold truncate">{product.name}</h3>
                            {product.archived && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[11px] font-semibold">
                                Archived
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[var(--nv-muted)]">
                            {product.collectionTag} · <span className="font-mono">{product.id}</span>
                          </p>
                          <div className="flex items-baseline gap-2 mt-1">
                            <span
                              data-testid={`demo-product-price-${product.id}`}
                              className="text-sm font-semibold tabular-nums"
                            >
                              {formatCurrency(product.price)}
                            </span>
                            {product.wasPrice && (
                              <span className="text-xs text-[var(--nv-muted)] line-through tabular-nums">
                                {formatCurrency(product.wasPrice)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    <p className="text-xs text-[var(--nv-muted)] leading-relaxed">
                      {product.oneLiner}
                    </p>

                    {/* Action bar */}
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => openEditModal(product)}
                        data-testid={`demo-edit-product-${product.id}`}
                        className="min-h-[44px] px-3.5 rounded-full border border-[var(--nv-border-strong)] bg-[var(--nv-paper)] text-xs font-medium hover:bg-[var(--nv-elevated)] cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDuplicateProduct(product.id)}
                        className="min-h-[44px] px-3.5 rounded-full border border-[var(--nv-border-strong)] bg-[var(--nv-paper)] text-xs font-medium hover:bg-[var(--nv-elevated)] cursor-pointer"
                      >
                        Duplicate
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleArchive(product)}
                        className="min-h-[44px] px-3.5 rounded-full border border-[var(--nv-border-strong)] bg-[var(--nv-paper)] text-xs font-medium hover:bg-[var(--nv-elevated)] cursor-pointer"
                      >
                        {product.archived ? 'Unarchive' : 'Archive'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSoftDelete(product)}
                        data-testid={`demo-delete-product-${product.id}`}
                        className="min-h-[44px] px-3.5 rounded-full border border-rose-500/35 text-rose-700 dark:text-rose-300 text-xs font-medium hover:bg-rose-500/10 cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>

                    {/* Inline Variant Stock Rows */}
                    <div className="border-t border-[var(--nv-border)] pt-3 space-y-2">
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
                            <span className="font-medium">{variant.colorwayName}</span>
                            <span className="text-[var(--nv-muted)] font-mono truncate">
                              {variant.sku}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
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
                              data-testid={`demo-stock-input-${variant.id}`}
                              className="w-20 min-h-[44px] px-2.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base md:text-xs tabular-nums"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                void handleInlineStockSave(
                                  variant.id,
                                  stockDrafts[variant.id] ?? variant.stock
                                )
                              }
                              data-testid={`demo-stock-save-${variant.id}`}
                              className="min-h-[44px] px-3.5 rounded-full border border-[var(--nv-border-strong)] bg-[var(--nv-paper)] hover:bg-[var(--nv-elevated)] font-medium cursor-pointer"
                            >
                              Save
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 3. PRODUCT CATEGORIES */}
        {activeTab === 'categories' && (
          <div data-testid="demo-categories-view" className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <form
                onSubmit={handleSaveCategory}
                className="rounded-3xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-5 space-y-3.5 self-start"
              >
                <h2 className="font-serif-editorial text-2xl font-normal">
                  {editingCategoryId ? 'Edit category' : 'Add category'}
                </h2>
                <div>
                  <label htmlFor="demo-cat-name" className="block text-xs font-medium mb-1">
                    Category name
                  </label>
                  <input
                    id="demo-cat-name"
                    type="text"
                    required
                    value={catName}
                    onChange={(e) => setCatName(e.target.value)}
                    placeholder="Spatial Mastering"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base sm:text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="demo-cat-slug" className="block text-xs font-medium mb-1">
                    URL slug
                  </label>
                  <input
                    id="demo-cat-slug"
                    type="text"
                    value={catSlug}
                    onChange={(e) => setCatSlug(e.target.value)}
                    placeholder="spatial-mastering"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base sm:text-sm font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="demo-cat-badge" className="block text-xs font-medium mb-1">
                    Collection badge
                  </label>
                  <input
                    id="demo-cat-badge"
                    type="text"
                    value={catBadge}
                    onChange={(e) => setCatBadge(e.target.value)}
                    placeholder="Studio Edition"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base sm:text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="demo-cat-desc" className="block text-xs font-medium mb-1">
                    Description
                  </label>
                  <textarea
                    id="demo-cat-desc"
                    rows={3}
                    value={catDesc}
                    onChange={(e) => setCatDesc(e.target.value)}
                    placeholder="Describe who this collection is tuned for."
                    className="w-full p-3 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base sm:text-sm"
                  />
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={catFeatured}
                    onChange={(e) => setCatFeatured(e.target.checked)}
                    className="w-4 h-4 accent-[var(--nv-accent)]"
                  />
                  <span>Feature on storefront collections grid</span>
                </label>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="submit"
                    data-testid="demo-save-category-btn"
                    className="flex-1 min-h-[44px] px-4 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-xs font-semibold cursor-pointer"
                  >
                    {editingCategoryId ? 'Save category' : 'Add category'}
                  </button>
                  {editingCategoryId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCategoryId(null);
                        setCatName('');
                        setCatSlug('');
                        setCatDesc('');
                        setCatBadge('');
                      }}
                      className="min-h-[44px] px-4 rounded-full border border-[var(--nv-border-strong)] text-xs font-medium cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </form>

              <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
                {extendedState.categories.map((cat) => {
                  const matchingCount = overview.products.filter(
                    (p) =>
                      !p.archived &&
                      p.collectionTag.toLowerCase() === cat.name.toLowerCase()
                  ).length;
                  return (
                    <div
                      key={cat.id}
                      data-testid={`demo-category-card-${cat.slug}`}
                      className="rounded-3xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="px-2.5 py-0.5 rounded-full bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-[11px] font-semibold">
                            {cat.badgeText}
                          </span>
                          {cat.featured && (
                            <span className="text-[11px] font-semibold text-[var(--nv-accent)]">
                              Featured
                            </span>
                          )}
                        </div>
                        <h3 className="text-lg font-semibold">{cat.name}</h3>
                        <p className="text-xs font-mono text-[var(--nv-muted)]">/{cat.slug}</p>
                        <p className="text-xs text-[var(--nv-muted)] leading-relaxed">
                          {cat.description}
                        </p>
                      </div>
                      <div className="pt-3 border-t border-[var(--nv-border)] flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium">
                          {matchingCount} active model{matchingCount === 1 ? '' : 's'}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleEditCategoryClick(cat)}
                            className="min-h-[36px] px-3 rounded-full border border-[var(--nv-border-strong)] bg-[var(--nv-paper)] font-medium cursor-pointer"
                          >
                            Edit
                          </button>
                          {!cat.isSystem && (
                            <button
                              type="button"
                              onClick={() => handleDeleteCategory(cat)}
                              className="min-h-[36px] px-3 rounded-full border border-rose-500/40 text-rose-700 dark:text-rose-300 font-medium cursor-pointer"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* 4. ORDERS MANAGEMENT */}
        {activeTab === 'orders' && (
          <div
            data-explain="demo-orders-workflow"
            data-testid="demo-orders-view"
            className="space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <input
                ref={searchInputRef}
                type="search"
                value={orderQuery}
                onChange={(e) => setOrderQuery(e.target.value)}
                placeholder="Search orders, customer, or email"
                aria-label="Search orders"
                className="flex-1 min-h-[48px] px-4 rounded-xl bg-[var(--nv-surface)] border border-[var(--nv-border-strong)] text-base sm:text-sm"
              />

              {/* Mobile Filter Sheet Trigger */}
              <button
                type="button"
                onClick={() => setMobileOrderFilterOpen(true)}
                data-testid="demo-mobile-order-filter-btn"
                className="sm:hidden min-h-[48px] px-4 rounded-xl border border-[var(--nv-border-strong)] bg-[var(--nv-surface)] text-sm font-medium flex items-center justify-between cursor-pointer"
              >
                <span>Status filter: {orderStatusFilter}</span>
                <span>Choose &rarr;</span>
              </button>

              {/* Desktop Filter Pills */}
              <div className="hidden sm:flex flex-wrap gap-1.5">
                {(['all', ...ORDER_STATUSES] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setOrderStatusFilter(status)}
                    data-testid={`demo-order-filter-${status}`}
                    className={`min-h-[44px] px-3.5 rounded-full text-xs font-medium capitalize cursor-pointer ${
                      orderStatusFilter === status
                        ? 'bg-[var(--nv-ink)] text-[var(--nv-paper)]'
                        : 'bg-[var(--nv-surface)] border border-[var(--nv-border)] text-[var(--nv-muted)] hover:text-[var(--nv-ink)]'
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>
            </div>

            {filteredOrders.length === 0 ? (
              <div className="rounded-3xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-8 text-center space-y-2">
                <p className="font-medium">No matching orders</p>
                <p className="text-sm text-[var(--nv-muted)]">
                  Try clearing filters or click "Simulate a customer order" to create one now.
                </p>
              </div>
            ) : (
              <>
                {/* Mobile Stacked Order Cards */}
                <div className="md:hidden space-y-3">
                  {filteredOrders.map((ord) => (
                    <button
                      key={ord.id}
                      type="button"
                      onClick={() => setSelectedOrderId(ord.id)}
                      data-testid={`demo-order-card-${ord.id}`}
                      className="w-full text-left rounded-2xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-4 space-y-2.5 cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold">{ord.id}</span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full border text-[11px] font-semibold capitalize ${statusBadgeClass(
                            ord.status
                          )}`}
                        >
                          {ord.status}
                        </span>
                      </div>
                      <div>
                        <p className="font-medium text-sm">{ord.customerName}</p>
                        <p className="text-xs text-[var(--nv-muted)] truncate">
                          {ord.items
                            .map((i) => `${i.product_name} (${i.colorway_name}) ×${i.quantity}`)
                            .join(', ')}
                        </p>
                      </div>
                      <div className="flex items-center justify-between pt-1 border-t border-[var(--nv-border)] text-xs">
                        <span className="text-[var(--nv-muted)]">{ord.createdAt.slice(0, 10)}</span>
                        <span className="font-semibold tabular-nums">
                          {formatCurrency(ord.total)}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>

                {/* Desktop Orders Table */}
                <div className="hidden md:block rounded-3xl border border-[var(--nv-border)] bg-[var(--nv-surface)] overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--nv-border)] text-[var(--nv-muted)]">
                      <tr>
                        <th className="py-3.5 px-4 font-semibold">Order</th>
                        <th className="py-3.5 px-4 font-semibold">Customer</th>
                        <th className="py-3.5 px-4 font-semibold">Items</th>
                        <th className="py-3.5 px-4 font-semibold">Date</th>
                        <th className="py-3.5 px-4 font-semibold">Total</th>
                        <th className="py-3.5 px-4 font-semibold">Status</th>
                        <th className="py-3.5 px-4 font-semibold text-right">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--nv-border)]">
                      {filteredOrders.map((ord) => (
                        <tr
                          key={ord.id}
                          data-testid={`demo-order-row-${ord.id}`}
                          className="hover:bg-[var(--nv-paper)]/60"
                        >
                          <td className="py-3 px-4 font-mono">
                            <span>{ord.id}</span>
                            {ord.isSimulated && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-[var(--nv-accent)]/15 text-[var(--nv-accent)] text-[10px] font-sans font-semibold">
                                Sim
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-medium text-[var(--nv-ink)]">{ord.customerName}</p>
                            <p className="text-[var(--nv-muted)]">{ord.customerEmail}</p>
                          </td>
                          <td className="py-3 px-4">
                            {ord.items
                              .map((i) => `${i.product_name} (${i.colorway_name}) ×${i.quantity}`)
                              .join(', ')}
                          </td>
                          <td className="py-3 px-4 text-[var(--nv-muted)] tabular-nums">
                            {ord.createdAt.slice(0, 10)}
                          </td>
                          <td className="py-3 px-4 font-semibold tabular-nums">
                            {formatCurrency(ord.total)}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex px-2.5 py-0.5 rounded-full border text-[11px] font-semibold capitalize ${statusBadgeClass(
                                ord.status
                              )}`}
                            >
                              {ord.status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => setSelectedOrderId(ord.id)}
                              data-testid={`demo-order-open-${ord.id}`}
                              className="min-h-[36px] px-3 rounded-full border border-[var(--nv-border-strong)] bg-[var(--nv-paper)] hover:bg-[var(--nv-elevated)] font-medium cursor-pointer"
                            >
                              Inspect
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        )}

        {/* 5. CUSTOMERS MANAGEMENT */}
        {activeTab === 'customers' && (
          <div
            data-explain="demo-customers-directory"
            data-testid="demo-customers-view"
            className="space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-serif-editorial text-2xl font-normal">
                  Synthetic customer directory
                </h2>
                <p className="text-xs text-[var(--nv-muted)] mt-0.5">
                  All profiles use fictional @demo.orbia.example addresses. Real customer accounts are completely isolated.
                </p>
              </div>
              <input
                type="search"
                value={customerQuery}
                onChange={(e) => setCustomerQuery(e.target.value)}
                placeholder="Search customer, city, or segment"
                aria-label="Search customers"
                className="sm:w-72 min-h-[44px] px-3.5 rounded-xl bg-[var(--nv-surface)] border border-[var(--nv-border-strong)] text-base sm:text-xs"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredCustomers.map((cust) => {
                const expanded = expandedCustomerId === cust.id;
                return (
                  <div
                    key={cust.id}
                    className="rounded-2xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-semibold text-base">{cust.name}</h3>
                          <span className="px-2 py-0.5 rounded-full bg-[var(--nv-paper)] border border-[var(--nv-border)] text-[11px] text-[var(--nv-muted)]">
                            {cust.segment}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--nv-muted)] truncate">{cust.email}</p>
                        <p className="text-xs text-[var(--nv-muted)]">{cust.city}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-semibold tabular-nums text-sm">
                          {formatCurrency(cust.lifetimeSpend)}
                        </p>
                        <p className="text-xs text-[var(--nv-muted)]">
                          {cust.ordersCount} order{cust.ordersCount === 1 ? '' : 's'}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setExpandedCustomerId(expanded ? null : cust.id)}
                      aria-expanded={expanded}
                      className="min-h-[44px] w-full px-3.5 rounded-xl border border-[var(--nv-border-strong)] bg-[var(--nv-paper)] text-xs font-medium flex items-center justify-between cursor-pointer"
                    >
                      <span>{expanded ? 'Hide order history' : 'View order history'}</span>
                      <span>{expanded ? '−' : '+'}</span>
                    </button>

                    {expanded && (
                      <div className="border-t border-[var(--nv-border)] pt-2.5 space-y-2">
                        {cust.recentOrders.length === 0 ? (
                          <p className="text-xs text-[var(--nv-muted)]">
                            No orders recorded for this customer yet.
                          </p>
                        ) : (
                          cust.recentOrders.map((ro) => (
                            <div
                              key={ro.id}
                              className="flex items-center justify-between gap-2 text-xs"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveTab('orders');
                                  setSelectedOrderId(ro.id);
                                }}
                                className="font-mono text-[var(--nv-accent)] underline cursor-pointer"
                              >
                                {ro.id}
                              </button>
                              <span className="capitalize text-[var(--nv-muted)]">
                                {ro.status}
                              </span>
                              <span className="font-semibold tabular-nums">
                                {formatCurrency(ro.total)}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 6. INVENTORY & STOCK */}
        {activeTab === 'inventory' && (
          <div
            data-explain="demo-inventory-bulk"
            data-testid="demo-inventory-view"
            className="space-y-6"
          >
            <div className="rounded-3xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-serif-editorial text-2xl font-normal">
                    Low-stock &amp; bulk stock editor
                  </h2>
                  <p className="text-xs text-[var(--nv-muted)] mt-0.5">
                    Edit multiple colorway quantities and commit them in one atomic SQLite BEGIN IMMEDIATE transaction.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleBulkSaveStock()}
                  disabled={busyAction === 'bulk-stock'}
                  data-testid="demo-bulk-stock-save-btn"
                  className="min-h-[48px] px-5 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-sm font-medium hover:bg-[var(--nv-accent-hover)] disabled:opacity-50 cursor-pointer"
                >
                  {busyAction === 'bulk-stock' ? 'Saving batch…' : 'Save all stock updates'}
                </button>
              </div>

              {overview.lowStockVariants.length > 0 && (
                <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-4 space-y-2">
                  <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                    Low-stock alert ({overview.lowStockVariants.length} finish
                    {overview.lowStockVariants.length === 1 ? '' : 'es'} at 8 units or fewer)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {overview.lowStockVariants.map((item) => (
                      <span
                        key={item.variantId}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--nv-paper)] border border-amber-500/30 text-xs font-medium"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: item.swatchHex }}
                        />
                        {item.productName} ({item.colorwayName}):{' '}
                        <strong className="tabular-nums">{item.stock}</strong>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {overview.products
                  .filter((p) => !p.archived)
                  .map((prod) => (
                    <div
                      key={prod.id}
                      className="rounded-2xl bg-[var(--nv-paper)] border border-[var(--nv-border)] p-4 space-y-3"
                    >
                      <p className="font-semibold text-sm">{prod.name}</p>
                      <div className="space-y-2">
                        {prod.variants.map((v) => (
                          <div
                            key={v.id}
                            className="flex items-center justify-between gap-3 text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-3.5 h-3.5 rounded-full border border-[var(--nv-border-strong)] shrink-0"
                                style={{ backgroundColor: v.swatchHex }}
                              />
                              <span className="font-medium truncate">{v.colorwayName}</span>
                              <span className="font-mono text-[var(--nv-muted)] hidden sm:inline">
                                {v.sku}
                              </span>
                            </div>
                            <input
                              type="number"
                              inputMode="numeric"
                              min={0}
                              value={bulkDrafts[v.id] ?? v.stock}
                              onChange={(e) =>
                                setBulkDrafts((prev) => ({
                                  ...prev,
                                  [v.id]: Math.max(0, Number(e.target.value)),
                                }))
                              }
                              aria-label={`Bulk stock ${prod.name} ${v.colorwayName}`}
                              data-testid={`demo-bulk-input-${v.id}`}
                              className="w-24 min-h-[44px] px-3 rounded-xl bg-[var(--nv-surface)] border border-[var(--nv-border-strong)] text-base md:text-xs tabular-nums"
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        )}

        {/* 7. DISCOUNTS & COUPONS */}
        {activeTab === 'discounts' && (
          <div data-testid="demo-discounts-view" className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <form
                onSubmit={handleCreateDiscount}
                className="rounded-3xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-5 space-y-3.5 self-start"
              >
                <h2 className="font-serif-editorial text-2xl font-normal">Create coupon code</h2>
                <div>
                  <label htmlFor="demo-disc-code" className="block text-xs font-medium mb-1">
                    Coupon code
                  </label>
                  <input
                    id="demo-disc-code"
                    type="text"
                    required
                    value={discCode}
                    onChange={(e) => setDiscCode(e.target.value.toUpperCase())}
                    placeholder="SPRING25"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base sm:text-sm font-mono uppercase"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="demo-disc-kind" className="block text-xs font-medium mb-1">
                      Discount type
                    </label>
                    <select
                      id="demo-disc-kind"
                      value={discKind}
                      onChange={(e) => setDiscKind(e.target.value as DemoDiscountRecord['kind'])}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base sm:text-xs"
                    >
                      <option value="percentage">Percentage (%)</option>
                      <option value="fixed">Fixed ($)</option>
                      <option value="free_shipping">Free Shipping</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="demo-disc-val" className="block text-xs font-medium mb-1">
                      Value
                    </label>
                    <input
                      id="demo-disc-val"
                      type="number"
                      min={1}
                      disabled={discKind === 'free_shipping'}
                      value={discKind === 'free_shipping' ? '12' : discValue}
                      onChange={(e) => setDiscValue(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base sm:text-sm tabular-nums"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="demo-disc-min" className="block text-xs font-medium mb-1">
                      Min order ($)
                    </label>
                    <input
                      id="demo-disc-min"
                      type="number"
                      min={0}
                      value={discMinOrder}
                      onChange={(e) => setDiscMinOrder(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base sm:text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="demo-disc-exp" className="block text-xs font-medium mb-1">
                      Expires on
                    </label>
                    <input
                      id="demo-disc-exp"
                      type="date"
                      value={discExpires}
                      onChange={(e) => setDiscExpires(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base sm:text-xs"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="demo-disc-desc" className="block text-xs font-medium mb-1">
                    Promotion note
                  </label>
                  <input
                    id="demo-disc-desc"
                    type="text"
                    value={discDesc}
                    onChange={(e) => setDiscDesc(e.target.value)}
                    placeholder="Seasonal promotion for wireless models"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base sm:text-sm"
                  />
                </div>
                <button
                  type="submit"
                  data-testid="demo-create-discount-btn"
                  className="w-full min-h-[44px] px-4 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-xs font-semibold cursor-pointer"
                >
                  Create coupon
                </button>
              </form>

              <div className="lg:col-span-2 space-y-3">
                {extendedState.discounts.map((disc) => (
                  <div
                    key={disc.id}
                    data-testid={`demo-discount-card-${disc.code}`}
                    className="rounded-3xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-3 py-1 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] font-mono text-sm font-semibold">
                          {disc.code}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                            disc.active
                              ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                              : 'bg-neutral-500/15 text-neutral-600 dark:text-neutral-300'
                          }`}
                        >
                          {disc.active ? 'Active' : 'Paused'}
                        </span>
                        <span className="text-xs font-semibold text-[var(--nv-accent)]">
                          {disc.kind === 'percentage'
                            ? `${disc.value}% OFF`
                            : disc.kind === 'fixed'
                            ? `${formatCurrency(disc.value)} OFF`
                            : 'FREE SHIPPING'}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--nv-muted)]">{disc.description}</p>
                      <p className="text-[11px] text-[var(--nv-muted)]">
                        Min spend: {formatCurrency(disc.minOrderDollars)} · Redeemed {disc.usageCount} times · Expires {disc.expiresAt}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleDiscount(disc.id)}
                        className="min-h-[40px] px-3.5 rounded-full border border-[var(--nv-border-strong)] bg-[var(--nv-paper)] text-xs font-medium cursor-pointer"
                      >
                        {disc.active ? 'Pause' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteDiscount(disc.id, disc.code)}
                        className="min-h-[40px] px-3.5 rounded-full border border-rose-500/35 text-rose-700 dark:text-rose-300 text-xs font-medium cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 8. REVIEWS & RATINGS */}
        {activeTab === 'reviews' && (
          <div data-testid="demo-reviews-view" className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-serif-editorial text-2xl font-normal">
                  Customer reviews &amp; ratings ({averageReviewRating} / 5.0)
                </h2>
                <p className="text-xs text-[var(--nv-muted)]">
                  Moderate verified buyer reviews or post an official store response.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {(['all', 'published', 'hidden'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setReviewFilterStatus(st)}
                    className={`min-h-[40px] px-3.5 rounded-full text-xs font-medium capitalize cursor-pointer ${
                      reviewFilterStatus === st
                        ? 'bg-[var(--nv-ink)] text-[var(--nv-paper)]'
                        : 'bg-[var(--nv-surface)] border border-[var(--nv-border)] text-[var(--nv-muted)]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <form
                onSubmit={handleCreateReview}
                className="rounded-3xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-5 space-y-3.5 self-start"
              >
                <h3 className="font-serif-editorial text-xl font-normal">Log a test review</h3>
                <div>
                  <label htmlFor="demo-rev-prod" className="block text-xs font-medium mb-1">
                    Product model
                  </label>
                  <select
                    id="demo-rev-prod"
                    value={newReviewProductId}
                    onChange={(e) => setNewReviewProductId(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base sm:text-xs"
                  >
                    {overview.products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="demo-rev-cust" className="block text-xs font-medium mb-1">
                      Reviewer name
                    </label>
                    <input
                      id="demo-rev-cust"
                      type="text"
                      value={newReviewCustomer}
                      onChange={(e) => setNewReviewCustomer(e.target.value)}
                      placeholder="Jordan Avery"
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base sm:text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="demo-rev-rating" className="block text-xs font-medium mb-1">
                      Rating
                    </label>
                    <select
                      id="demo-rev-rating"
                      value={newReviewRating}
                      onChange={(e) => setNewReviewRating(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base sm:text-xs"
                    >
                      <option value="5">5 Stars</option>
                      <option value="4">4 Stars</option>
                      <option value="3">3 Stars</option>
                      <option value="2">2 Stars</option>
                      <option value="1">1 Star</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label htmlFor="demo-rev-title" className="block text-xs font-medium mb-1">
                    Headline
                  </label>
                  <input
                    id="demo-rev-title"
                    type="text"
                    required
                    value={newReviewTitle}
                    onChange={(e) => setNewReviewTitle(e.target.value)}
                    placeholder="Crystal clear acoustic staging"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base sm:text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="demo-rev-body" className="block text-xs font-medium mb-1">
                    Review comment
                  </label>
                  <textarea
                    id="demo-rev-body"
                    rows={3}
                    required
                    value={newReviewBody}
                    onChange={(e) => setNewReviewBody(e.target.value)}
                    placeholder="Share listening impressions and comfort notes."
                    className="w-full p-3 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base sm:text-xs"
                  />
                </div>
                <button
                  type="submit"
                  data-testid="demo-add-review-btn"
                  className="w-full min-h-[44px] px-4 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-xs font-semibold cursor-pointer"
                >
                  Publish review
                </button>
              </form>

              <div className="lg:col-span-2 space-y-4">
                {filteredReviews.map((rev) => (
                  <div
                    key={rev.id}
                    data-testid={`demo-review-card-${rev.id}`}
                    className="rounded-3xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-amber-500 font-semibold text-xs">
                            {'★'.repeat(rev.rating)}
                            {'☆'.repeat(5 - rev.rating)}
                          </span>
                          <span className="text-xs font-semibold">{rev.productName}</span>
                          <span className="text-xs text-[var(--nv-muted)]">
                            ({rev.colorwayName})
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize ${
                              rev.status === 'published'
                                ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                                : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                            }`}
                          >
                            {rev.status}
                          </span>
                        </div>
                        <h3 className="font-semibold text-sm mt-1">{rev.title}</h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleReviewStatus(rev.id)}
                        className="min-h-[36px] px-3 rounded-full border border-[var(--nv-border-strong)] bg-[var(--nv-paper)] text-xs font-medium cursor-pointer"
                      >
                        {rev.status === 'published' ? 'Hide review' : 'Publish review'}
                      </button>
                    </div>
                    <p className="text-xs text-[var(--nv-muted)] leading-relaxed">{rev.body}</p>
                    <p className="text-[11px] text-[var(--nv-muted)]">
                      {rev.customerName} · Verified Buyer · {rev.createdAt}
                    </p>
                    {rev.adminReply && (
                      <div className="rounded-2xl bg-[var(--nv-paper)] border border-[var(--nv-border)] p-3 text-xs">
                        <p className="font-semibold text-[var(--nv-accent)]">ORBIA Team Response</p>
                        <p className="text-[var(--nv-muted)] mt-0.5">{rev.adminReply}</p>
                      </div>
                    )}
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={replyDrafts[rev.id] ?? rev.adminReply ?? ''}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [rev.id]: e.target.value }))
                        }
                        placeholder="Write an official store reply…"
                        aria-label={`Reply to ${rev.customerName}`}
                        className="flex-1 min-h-[40px] px-3 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveReviewReply(rev.id)}
                        className="min-h-[40px] px-3.5 rounded-full bg-[var(--nv-ink)] text-[var(--nv-paper)] text-xs font-medium cursor-pointer"
                      >
                        Save reply
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 9. MEDIA & IMAGE MANAGEMENT */}
        {activeTab === 'media' && (
          <div data-testid="demo-media-view" className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-serif-editorial text-2xl font-normal">
                  Studio SVG &amp; media asset library
                </h2>
                <p className="text-xs text-[var(--nv-muted)]">
                  Preview acoustic silhouettes across all four anodized finishes or register a new studio asset.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-[var(--nv-muted)]">Preview colorway:</span>
                {(Object.keys(COLORWAYS) as ColorwayId[]).map((cid) => (
                  <button
                    key={cid}
                    type="button"
                    onClick={() => setMediaColorPreview(cid)}
                    className={`min-h-[36px] px-3 rounded-full border text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                      mediaColorPreview === cid
                        ? 'border-[var(--nv-ink)] bg-[var(--nv-ink)] text-[var(--nv-paper)]'
                        : 'border-[var(--nv-border-strong)] bg-[var(--nv-surface)]'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-white/30"
                      style={{ backgroundColor: COLORWAYS[cid].swatchHex }}
                    />
                    <span>{COLORWAYS[cid].name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <form
                onSubmit={handleAddMediaAsset}
                className="rounded-3xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-5 space-y-3.5 self-start"
              >
                <h3 className="font-serif-editorial text-xl font-normal">Register studio asset</h3>
                <div>
                  <label htmlFor="demo-media-title" className="block text-xs font-medium mb-1">
                    Asset title
                  </label>
                  <input
                    id="demo-media-title"
                    type="text"
                    required
                    value={newMediaTitle}
                    onChange={(e) => setNewMediaTitle(e.target.value)}
                    placeholder="ORBIA Reference: Planar Cutaway"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base sm:text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="demo-media-style" className="block text-xs font-medium mb-1">
                    Studio vector geometry
                  </label>
                  <select
                    id="demo-media-style"
                    value={newMediaStyle}
                    onChange={(e) =>
                      setNewMediaStyle(
                        e.target.value as 'over-ear' | 'studio' | 'slim' | 'open-back'
                      )
                    }
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base sm:text-xs"
                  >
                    {IMAGE_STYLE_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="demo-media-alt" className="block text-xs font-medium mb-1">
                    Accessibility alt text
                  </label>
                  <input
                    id="demo-media-alt"
                    type="text"
                    value={newMediaAlt}
                    onChange={(e) => setNewMediaAlt(e.target.value)}
                    placeholder="Three-quarter studio view of ORBIA headphones"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base sm:text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="demo-media-url" className="block text-xs font-medium mb-1">
                    Optional custom image URL (preview only)
                  </label>
                  <input
                    id="demo-media-url"
                    type="url"
                    value={newMediaCustomUrl}
                    onChange={(e) => setNewMediaCustomUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base sm:text-xs font-mono"
                  />
                </div>
                <button
                  type="submit"
                  data-testid="demo-add-media-btn"
                  className="w-full min-h-[44px] px-4 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-xs font-semibold cursor-pointer"
                >
                  Add to media library
                </button>
              </form>

              <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
                {extendedState.mediaAssets.map((asset) => (
                  <div
                    key={asset.id}
                    data-testid={`demo-media-card-${asset.id}`}
                    className="rounded-3xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-5 space-y-3 flex flex-col justify-between"
                  >
                    <div className="space-y-3">
                      <div className="h-40 rounded-2xl bg-[var(--nv-paper)] border border-[var(--nv-border)] flex items-center justify-center p-4">
                        {asset.customImageUrl ? (
                          <img
                            src={asset.customImageUrl}
                            alt={asset.altText}
                            className="max-h-full max-w-full object-contain rounded-lg"
                          />
                        ) : (
                          <HeadphoneSvg
                            colorway={mediaColorPreview}
                            variantStyle={asset.variantStyle}
                            alt={asset.altText}
                            className="h-full w-auto"
                          />
                        )}
                      </div>
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-mono text-[var(--nv-muted)]">
                            {asset.format}
                          </span>
                          <span className="text-[11px] text-[var(--nv-muted)]">
                            {asset.dimensions}
                          </span>
                        </div>
                        <h3 className="font-semibold text-sm mt-1">{asset.title}</h3>
                        <p className="text-xs text-[var(--nv-muted)] mt-0.5">
                          Alt: {asset.altText}
                        </p>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[var(--nv-border)] flex items-center justify-between gap-2 text-xs">
                      <label htmlFor={`assign-${asset.id}`} className="text-[var(--nv-muted)]">
                        Assign model:
                      </label>
                      <select
                        id={`assign-${asset.id}`}
                        value={asset.assignedProductId ?? ''}
                        onChange={(e) => void handleAssignMediaToProduct(asset, e.target.value)}
                        className="min-h-[36px] px-2.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-xs"
                      >
                        <option value="">Unassigned</option>
                        {overview.products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 10. STORE SETTINGS */}
        {activeTab === 'settings' && (
          <div data-testid="demo-settings-view" className="space-y-6">
            <form
              onSubmit={handleSaveSettings}
              className="rounded-3xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-6 space-y-5 max-w-3xl"
            >
              <div>
                <h2 className="font-serif-editorial text-2xl font-normal">
                  Storefront &amp; checkout settings
                </h2>
                <p className="text-xs text-[var(--nv-muted)] mt-0.5">
                  Configure your sandbox store profile, free shipping threshold, warranty policy, and announcement bar.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="demo-set-name" className="block text-xs font-medium mb-1">
                    Store display name
                  </label>
                  <input
                    id="demo-set-name"
                    type="text"
                    value={settingsDraft.storeName}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({ ...prev, storeName: e.target.value }))
                    }
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base sm:text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="demo-set-email" className="block text-xs font-medium mb-1">
                    Support email
                  </label>
                  <input
                    id="demo-set-email"
                    type="email"
                    value={settingsDraft.supportEmail}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({ ...prev, supportEmail: e.target.value }))
                    }
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base sm:text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="demo-set-freeship" className="block text-xs font-medium mb-1">
                    Free shipping threshold ($)
                  </label>
                  <input
                    id="demo-set-freeship"
                    type="number"
                    min={0}
                    value={settingsDraft.freeShippingThreshold}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({
                        ...prev,
                        freeShippingThreshold: Math.max(0, Number(e.target.value)),
                      }))
                    }
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base sm:text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="demo-set-flatfee" className="block text-xs font-medium mb-1">
                    Standard shipping fee ($)
                  </label>
                  <input
                    id="demo-set-flatfee"
                    type="number"
                    min={0}
                    value={settingsDraft.flatShippingFee}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({
                        ...prev,
                        flatShippingFee: Math.max(0, Number(e.target.value)),
                      }))
                    }
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base sm:text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="demo-set-trial" className="block text-xs font-medium mb-1">
                    Home audition trial window (days)
                  </label>
                  <input
                    id="demo-set-trial"
                    type="number"
                    min={1}
                    value={settingsDraft.trialDays}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({
                        ...prev,
                        trialDays: Math.max(1, Number(e.target.value)),
                      }))
                    }
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base sm:text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="demo-set-warranty" className="block text-xs font-medium mb-1">
                    Hardware warranty coverage (years)
                  </label>
                  <input
                    id="demo-set-warranty"
                    type="number"
                    min={1}
                    value={settingsDraft.warrantyYears}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({
                        ...prev,
                        warrantyYears: Math.max(1, Number(e.target.value)),
                      }))
                    }
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base sm:text-sm tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="demo-set-announce" className="block text-xs font-medium mb-1">
                  Storefront announcement bar
                </label>
                <input
                  id="demo-set-announce"
                  type="text"
                  value={settingsDraft.storefrontAnnouncement}
                  onChange={(e) =>
                    setSettingsDraft((prev) => ({
                      ...prev,
                      storefrontAnnouncement: e.target.value,
                    }))
                  }
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base sm:text-sm"
                />
              </div>

              <div className="flex flex-col sm:flex-row gap-4 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsDraft.autoTaxEnabled}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({ ...prev, autoTaxEnabled: e.target.checked }))
                    }
                    className="w-4 h-4 accent-[var(--nv-accent)]"
                  />
                  <span>Calculate regional tax automatically at checkout</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsDraft.orderConfirmationPreviewEnabled}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({
                        ...prev,
                        orderConfirmationPreviewEnabled: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 accent-[var(--nv-accent)]"
                  />
                  <span>Show in-browser transactional email previews</span>
                </label>
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="submit"
                  data-testid="demo-save-settings-btn"
                  className="min-h-[44px] px-6 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-xs font-semibold cursor-pointer"
                >
                  Save store settings
                </button>
              </div>
            </form>
          </div>
        )}

        {/* 11. LIMITS & SAFETY */}
        {activeTab === 'limits' && (
          <div
            data-explain="demo-sandbox-limits"
            data-testid="demo-limits-view"
            className="space-y-6"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="rounded-3xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-6 space-y-4">
                <h2 className="font-serif-editorial text-2xl font-normal">
                  Sandbox quotas &amp; isolation
                </h2>
                <div className="space-y-3 text-xs">
                  <div>
                    <div className="flex justify-between mb-1">
                      <span>Products in your tenant</span>
                      <span className="font-semibold tabular-nums">
                        {overview.limits.productsCount} / {overview.limits.maxProducts}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[var(--nv-paper)] overflow-hidden">
                      <div
                        className="h-full bg-[var(--nv-accent)]"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round(
                              (overview.limits.productsCount / overview.limits.maxProducts) * 100
                            )
                          )}%`,
                        }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between mb-1">
                      <span>Orders in your tenant</span>
                      <span className="font-semibold tabular-nums">
                        {overview.limits.ordersCount} / {overview.limits.maxOrders}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[var(--nv-paper)] overflow-hidden">
                      <div
                        className="h-full bg-[var(--nv-accent)]"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round(
                              (overview.limits.ordersCount / overview.limits.maxOrders) * 100
                            )
                          )}%`,
                        }}
                      />
                    </div>
                  </div>

                  <p className="text-[var(--nv-muted)] pt-2 leading-relaxed">
                    Tenant ID: <code className="font-mono">{overview.tenantId}</code> · Expires
                    automatically after 24 hours ({overview.expiresAt} UTC) via scheduled SQLite
                    cleanup. Image uploads use studio SVG presets and safe preview URLs.
                  </p>
                </div>
              </div>

              <div className="rounded-3xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-6 space-y-4">
                <h2 className="font-serif-editorial text-2xl font-normal">
                  Disabled production controls
                </h2>
                <div className="space-y-3">
                  {[
                    {
                      title: 'API Keys & Payment Secrets',
                      reason: 'Stripe live keys and server signing secrets are hidden.',
                    },
                    {
                      title: 'Production SMTP / Outbound Email',
                      reason: 'Emails render as in-app previews so no real inbox is hit.',
                    },
                    {
                      title: 'User Roles & Admin Invites',
                      reason: 'Demo role is locked to restricted demo_admin.',
                    },
                    {
                      title: 'Export Real Customer PII',
                      reason: 'All demo accounts are synthetic @demo.orbia.example records.',
                    },
                  ].map((item) => (
                    <div
                      key={item.title}
                      title="Disabled in demo"
                      className="rounded-2xl bg-[var(--nv-paper)] border border-[var(--nv-border)] p-3.5 flex items-center justify-between gap-3 opacity-80"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold">{item.title}</p>
                        <p className="text-[11px] text-[var(--nv-muted)]">{item.reason}</p>
                      </div>
                      <span
                        title="Disabled in demo"
                        className="px-2.5 py-1 rounded-full bg-[var(--nv-surface)] border border-[var(--nv-border-strong)] text-[11px] font-medium text-[var(--nv-muted)] shrink-0"
                      >
                        Disabled in demo
                      </span>
                    </div>
                  ))}
                </div>

                <div className="pt-2 border-t border-[var(--nv-border)] flex flex-wrap items-center justify-between gap-3 text-xs">
                  <span className="text-[var(--nv-muted)]">
                    Running locally and want the full admin console?
                  </span>
                  <button
                    type="button"
                    onClick={onSwitchToLocalAdmin}
                    data-testid="demo-switch-local-admin-btn"
                    className="min-h-[44px] px-4 rounded-full border border-[var(--nv-border-strong)] font-medium hover:bg-[var(--nv-elevated)] cursor-pointer"
                  >
                    Switch to local admin login
                  </button>
                </div>
              </div>
            </div>

            {/* Tenant API Logs (last 200 persisted per tenant) */}
            <div className="rounded-3xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-serif-editorial text-2xl font-normal">
                    Tenant API request logs
                  </h2>
                  <p className="text-xs text-[var(--nv-muted)]">
                    Last {overview.apiLogs?.length ?? 0} request(s) captured for this tenant (capped at 200 rows).
                  </p>
                </div>
              </div>
              {!overview.apiLogs || overview.apiLogs.length === 0 ? (
                <p className="text-xs text-[var(--nv-muted)]">
                  No API logs recorded for this workspace yet.
                </p>
              ) : (
                <div className="rounded-2xl border border-[var(--nv-border)] overflow-x-auto bg-[var(--nv-paper)]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--nv-border)] text-[var(--nv-muted)]">
                      <tr>
                        <th className="py-2.5 px-3 font-semibold">Method</th>
                        <th className="py-2.5 px-3 font-semibold">Path</th>
                        <th className="py-2.5 px-3 font-semibold">Status</th>
                        <th className="py-2.5 px-3 font-semibold">Duration</th>
                        <th className="py-2.5 px-3 font-semibold">Timestamp (UTC)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--nv-border)] font-mono">
                      {overview.apiLogs.slice(0, 25).map((log) => (
                        <tr key={log.id}>
                          <td className="py-2 px-3 font-semibold">{log.method}</td>
                          <td className="py-2 px-3">{log.path}</td>
                          <td className="py-2 px-3 tabular-nums">{log.status}</td>
                          <td className="py-2 px-3 tabular-nums">{log.durationMs} ms</td>
                          <td className="py-2 px-3 text-[var(--nv-muted)]">{log.createdAt}</td>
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

      {/* MOBILE BOTTOM TAB BAR (< 768px) */}
      <nav
        aria-label="Mobile admin navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[var(--nv-elevated)] border-t border-[var(--nv-border-strong)] pb-safe"
      >
        <div className="grid grid-cols-4 h-16">
          {(
            [
              { id: 'dashboard', label: 'Dashboard' },
              { id: 'orders', label: 'Orders' },
              { id: 'products', label: 'Products' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setMobileMoreOpen(false);
                setActiveTab(tab.id);
              }}
              data-testid={`mobile-tab-${tab.id}`}
              className={`min-h-[44px] flex flex-col items-center justify-center text-xs font-medium cursor-pointer ${
                activeTab === tab.id ? 'text-[var(--nv-accent)] font-semibold' : 'text-[var(--nv-muted)]'
              }`}
            >
              <span>{tab.label}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => setMobileMoreOpen(true)}
            data-testid="mobile-tab-more"
            className={`min-h-[44px] flex flex-col items-center justify-center text-xs font-medium cursor-pointer ${
              activeTab !== 'dashboard' && activeTab !== 'orders' && activeTab !== 'products'
                ? 'text-[var(--nv-accent)] font-semibold'
                : 'text-[var(--nv-muted)]'
            }`}
          >
            <span>More</span>
          </button>
        </div>
      </nav>

      {/* Mobile "More" Sheet */}
      {mobileMoreOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="More admin sections"
          className="md:hidden fixed inset-0 z-50 bg-black/45 flex items-end"
          onClick={() => setMobileMoreOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-h-[85dvh] overflow-y-auto rounded-t-3xl bg-[var(--nv-paper)] border-t border-[var(--nv-border-strong)] p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] space-y-2"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[var(--nv-border)]">
              <p className="font-serif-editorial text-xl">More admin sections</p>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                aria-label="Close menu"
                className="min-w-[44px] min-h-[44px] rounded-full border border-[var(--nv-border-strong)] flex items-center justify-center"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>
            {(
              [
                { id: 'categories', label: 'Product Categories' },
                { id: 'inventory', label: 'Inventory & Low Stock' },
                { id: 'customers', label: 'Synthetic Customers' },
                { id: 'discounts', label: 'Discounts & Coupons' },
                { id: 'reviews', label: 'Reviews & Ratings' },
                { id: 'media', label: 'Studio Media Library' },
                { id: 'settings', label: 'Store Settings' },
                { id: 'limits', label: 'Sandbox Limits & Safety' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMoreOpen(false);
                }}
                className="w-full min-h-[48px] px-3 rounded-xl text-left text-base font-medium hover:bg-[var(--nv-surface)] flex items-center justify-between"
              >
                <span>{item.label}</span>
                <span>&rarr;</span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setMobileMoreOpen(false);
                setTourStep(0);
                setActiveTab('dashboard');
              }}
              className="w-full min-h-[48px] px-3 rounded-xl text-left text-base font-medium text-[var(--nv-accent)] hover:bg-[var(--nv-surface)]"
            >
              Restart 5-step admin tour
            </button>
          </div>
        </div>
      )}

      {/* Mobile Order Filter Bottom Sheet */}
      {mobileOrderFilterOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Filter orders by status"
          className="sm:hidden fixed inset-0 z-50 bg-black/45 flex items-end"
          onClick={() => setMobileOrderFilterOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full rounded-t-3xl bg-[var(--nv-paper)] border-t border-[var(--nv-border-strong)] p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] space-y-2"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[var(--nv-border)]">
              <p className="font-serif-editorial text-xl">Filter by order status</p>
              <button
                type="button"
                onClick={() => setMobileOrderFilterOpen(false)}
                aria-label="Close status filter"
                className="min-w-[44px] min-h-[44px] rounded-full border border-[var(--nv-border-strong)] flex items-center justify-center"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>
            {(['all', ...ORDER_STATUSES] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => {
                  setOrderStatusFilter(status);
                  setMobileOrderFilterOpen(false);
                }}
                className={`w-full min-h-[52px] px-4 rounded-xl text-left text-base font-medium capitalize flex items-center justify-between ${
                  orderStatusFilter === status
                    ? 'bg-[var(--nv-ink)] text-[var(--nv-paper)]'
                    : 'bg-[var(--nv-surface)] text-[var(--nv-ink)]'
                }`}
              >
                <span>{status}</span>
                {orderStatusFilter === status && <span>Active</span>}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* CREATE / EDIT PRODUCT MODAL */}
      {productModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingProduct ? 'Edit product' : 'Create product'}
          className="fixed inset-0 z-50 bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setProductModalOpen(false)}
        >
          <form
            onSubmit={handleSaveProductModal}
            onClick={(e) => e.stopPropagation()}
            data-testid="demo-product-modal"
            className="w-full sm:max-w-xl max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] p-5 sm:p-7 space-y-4 pb-safe"
          >
            <div className="flex items-center justify-between border-b border-[var(--nv-border)] pb-3">
              <h2 className="font-serif-editorial text-2xl font-normal">
                {editingProduct ? `Edit ${editingProduct.name}` : 'Create new headphone model'}
              </h2>
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                aria-label="Close product dialog"
                className="min-w-[44px] min-h-[44px] rounded-full border border-[var(--nv-border-strong)] flex items-center justify-center cursor-pointer"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            {modalError && (
              <div
                role="alert"
                data-testid="demo-product-modal-error"
                className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-sm sm:text-xs text-rose-900 dark:text-rose-200"
              >
                {modalError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="demo-prod-name" className="block text-xs font-medium mb-1">
                  Product name
                </label>
                <input
                  id="demo-prod-name"
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="ORBIA Reference"
                  className="w-full min-h-[48px] px-3.5 rounded-xl bg-[var(--nv-surface)] border border-[var(--nv-border-strong)] text-base"
                />
              </div>
              <div>
                <label htmlFor="demo-prod-collection" className="block text-xs font-medium mb-1">
                  Collection
                </label>
                <select
                  id="demo-prod-collection"
                  value={formCollection}
                  onChange={(e) =>
                    setFormCollection(e.target.value as DemoProductRecord['collectionTag'])
                  }
                  className="w-full min-h-[48px] px-3.5 rounded-xl bg-[var(--nv-surface)] border border-[var(--nv-border-strong)] text-base"
                >
                  <option value="Everyday Audio">Everyday Audio</option>
                  <option value="Premium Sound">Premium Sound</option>
                  <option value="Noise Cancelling">Noise Cancelling</option>
                  <option value="Wireless Freedom">Wireless Freedom</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="demo-prod-desc" className="block text-xs font-medium mb-1">
                Short description
              </label>
              <input
                id="demo-prod-desc"
                type="text"
                required
                minLength={5}
                value={formOneLiner}
                onChange={(e) => setFormOneLiner(e.target.value)}
                placeholder="Open-stage planar accuracy with magnesium acoustic cups."
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-[var(--nv-surface)] border border-[var(--nv-border-strong)] text-base"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label htmlFor="demo-prod-price" className="block text-xs font-medium mb-1">
                  Price ($)
                </label>
                <input
                  id="demo-prod-price"
                  type="number"
                  inputMode="numeric"
                  required
                  min={1}
                  value={formPrice}
                  onChange={(e) => setFormPrice(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl bg-[var(--nv-surface)] border border-[var(--nv-border-strong)] text-base tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="demo-prod-was" className="block text-xs font-medium mb-1">
                  Compare at / Sale was ($)
                </label>
                <input
                  id="demo-prod-was"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={formWasPrice}
                  onChange={(e) => setFormWasPrice(e.target.value)}
                  placeholder="Optional"
                  className="w-full min-h-[48px] px-3.5 rounded-xl bg-[var(--nv-surface)] border border-[var(--nv-border-strong)] text-base tabular-nums"
                />
              </div>
              {!editingProduct && (
                <div>
                  <label htmlFor="demo-prod-stock" className="block text-xs font-medium mb-1">
                    Stock per finish
                  </label>
                  <input
                    id="demo-prod-stock"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={formInitialStock}
                    onChange={(e) => setFormInitialStock(e.target.value)}
                    className="w-full min-h-[48px] px-3.5 rounded-xl bg-[var(--nv-surface)] border border-[var(--nv-border-strong)] text-base tabular-nums"
                  />
                </div>
              )}
            </div>

            {/* Preset Studio SVG Image Picker */}
            <div>
              <p className="text-xs font-medium mb-1.5">
                Studio silhouette preset
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {IMAGE_STYLE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setFormStyle(preset.id)}
                    className={`p-2.5 rounded-2xl border text-left transition-colors cursor-pointer ${
                      formStyle === preset.id
                        ? 'border-[var(--nv-accent)] bg-[var(--nv-accent)]/10'
                        : 'border-[var(--nv-border)] bg-[var(--nv-surface)]'
                    }`}
                  >
                    <div className="h-14 flex items-center justify-center mb-1.5">
                      <HeadphoneSvg
                        colorway={formDefaultColor}
                        variantStyle={preset.id}
                        alt={preset.label}
                        className="h-full w-auto"
                      />
                    </div>
                    <p className="text-[11px] font-semibold truncate">{preset.label}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="demo-prod-color" className="block text-xs font-medium mb-1">
                  Default finish
                </label>
                <select
                  id="demo-prod-color"
                  value={formDefaultColor}
                  onChange={(e) => setFormDefaultColor(e.target.value as ColorwayId)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl bg-[var(--nv-surface)] border border-[var(--nv-border-strong)] text-base"
                >
                  {Object.values(COLORWAYS).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="demo-prod-battery" className="block text-xs font-medium mb-1">
                  Battery life
                </label>
                <input
                  id="demo-prod-battery"
                  type="text"
                  value={formBattery}
                  onChange={(e) => setFormBattery(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl bg-[var(--nv-surface)] border border-[var(--nv-border-strong)] text-base"
                />
              </div>
              <div>
                <label htmlFor="demo-prod-anc" className="block text-xs font-medium mb-1">
                  Isolation / ANC
                </label>
                <input
                  id="demo-prod-anc"
                  type="text"
                  value={formAnc}
                  onChange={(e) => setFormAnc(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl bg-[var(--nv-surface)] border border-[var(--nv-border-strong)] text-base"
                />
              </div>
              <div>
                <label htmlFor="demo-prod-driver" className="block text-xs font-medium mb-1">
                  Driver &amp; weight
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    id="demo-prod-driver"
                    type="text"
                    aria-label="Driver specification"
                    value={formDriver}
                    onChange={(e) => setFormDriver(e.target.value)}
                    className="w-full min-h-[48px] px-3 rounded-xl bg-[var(--nv-surface)] border border-[var(--nv-border-strong)] text-base"
                  />
                  <input
                    id="demo-prod-weight"
                    type="text"
                    aria-label="Weight specification"
                    value={formWeight}
                    onChange={(e) => setFormWeight(e.target.value)}
                    className="w-full min-h-[48px] px-3 rounded-xl bg-[var(--nv-surface)] border border-[var(--nv-border-strong)] text-base"
                  />
                </div>
              </div>
            </div>

            {editingProduct && editingProduct.variants.length > 0 && (
              <div className="rounded-2xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-3.5 space-y-2.5">
                <p className="text-xs font-semibold">Colorway variants &amp; stock</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {editingProduct.variants.map((variant) => (
                    <div
                      key={variant.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border)] px-3 py-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-[var(--nv-border-strong)] shrink-0"
                          style={{ backgroundColor: variant.swatchHex }}
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-medium truncate">{variant.colorwayName}</p>
                          <p className="text-[11px] font-mono text-[var(--nv-muted)] truncate">
                            {variant.sku}
                          </p>
                        </div>
                      </div>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        aria-label={`Modal stock for ${variant.colorwayName}`}
                        value={modalVariantStocks[variant.id] ?? variant.stock}
                        onChange={(e) =>
                          setModalVariantStocks((prev) => ({
                            ...prev,
                            [variant.id]: Math.max(0, Number(e.target.value)),
                          }))
                        }
                        className="w-20 min-h-[44px] px-2.5 rounded-lg bg-[var(--nv-surface)] border border-[var(--nv-border-strong)] text-base sm:text-xs tabular-nums"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                className="min-h-[48px] px-5 rounded-full border border-[var(--nv-border-strong)] text-sm font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyAction === 'save-product'}
                data-testid="demo-save-product-submit"
                className="min-h-[48px] px-6 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-sm font-medium hover:bg-[var(--nv-accent-hover)] disabled:opacity-50 cursor-pointer"
              >
                {busyAction === 'save-product'
                  ? 'Saving…'
                  : editingProduct
                  ? 'Save changes'
                  : 'Create product'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ORDER DETAIL DRAWER / SHEET */}
      {selectedOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Order ${selectedOrder.id}`}
          className="fixed inset-0 z-50 bg-black/45 flex justify-end"
          onClick={() => setSelectedOrderId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            data-testid="demo-order-detail-drawer"
            className="w-full sm:max-w-lg h-full bg-[var(--nv-paper)] border-l border-[var(--nv-border-strong)] p-5 sm:p-7 overflow-y-auto space-y-5 pb-safe"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[var(--nv-border)] pb-4">
              <div>
                <p className="font-mono text-xs text-[var(--nv-muted)]">{selectedOrder.id}</p>
                <h2 className="font-serif-editorial text-2xl font-normal">
                  {selectedOrder.customerName}
                </h2>
                <p className="text-xs text-[var(--nv-muted)]">{selectedOrder.customerEmail}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrderId(null)}
                aria-label="Close order details"
                className="min-w-[44px] min-h-[44px] rounded-full border border-[var(--nv-border-strong)] flex items-center justify-center cursor-pointer"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="demo-detail-status" className="text-xs font-medium">
                  Fulfillment status
                </label>
                <select
                  id="demo-detail-status"
                  value={selectedOrder.status}
                  onChange={(e) =>
                    void handleOrderStatusChange(
                      selectedOrder.id,
                      e.target.value as DemoOrderStatus
                    )
                  }
                  data-testid="demo-order-status-select"
                  className="min-h-[44px] px-3 rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base sm:text-xs capitalize"
                >
                  {ORDER_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <p className="text-xs text-[var(--nv-muted)]">
                Shipping to: {selectedOrder.shippingAddress}
              </p>
              <button
                type="button"
                onClick={() => setPackingSlipOrder(selectedOrder)}
                data-testid="demo-print-packing-slip-btn"
                className="w-full min-h-[44px] rounded-full border border-[var(--nv-border-strong)] bg-[var(--nv-paper)] text-xs font-medium hover:bg-[var(--nv-elevated)] cursor-pointer"
              >
                View printable packing slip
              </button>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-[var(--nv-muted)]">Line items</h3>
              <div className="rounded-2xl border border-[var(--nv-border)] divide-y divide-[var(--nv-border)] bg-[var(--nv-surface)]">
                {selectedOrder.items.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-medium">{item.product_name}</p>
                      <p className="text-[var(--nv-muted)]">
                        {item.colorway_name} · Qty {item.quantity}
                      </p>
                    </div>
                    <span className="font-semibold tabular-nums">
                      {formatCurrency(item.unit_price * item.quantity)}
                    </span>
                  </div>
                ))}
                <div className="p-3.5 flex items-center justify-between text-sm font-semibold">
                  <span>Total ({selectedOrder.paymentMode})</span>
                  <span className="tabular-nums">{formatCurrency(selectedOrder.total)}</span>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-[var(--nv-muted)]">Order timeline</h3>
              <ol className="space-y-2.5 border-l-2 border-[var(--nv-border-strong)] pl-4 ml-1">
                {selectedOrder.timeline.map((step, i) => (
                  <li key={`${step.status}-${i}`} className="text-xs">
                    <p className="font-medium text-[var(--nv-ink)] capitalize">{step.status}</p>
                    <p className="text-[var(--nv-muted)]">{step.label}</p>
                    <p className="text-[11px] font-mono text-[var(--nv-muted)]">
                      {step.timestamp} UTC
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      )}

      {/* PRINTABLE PACKING SLIP MODAL */}
      {packingSlipOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Printable packing slip"
          className="fixed inset-0 z-[60] bg-black/50 flex items-center justify-center p-4"
          onClick={() => setPackingSlipOrder(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            data-testid="demo-packing-slip-modal"
            className="w-full max-w-lg rounded-3xl bg-white text-neutral-900 p-6 sm:p-8 shadow-2xl space-y-5"
          >
            <div className="flex items-start justify-between border-b border-neutral-200 pb-4">
              <div>
                <p className="font-serif-editorial text-2xl font-semibold">ORBIA</p>
                <p className="text-xs text-neutral-500">Demo Packing Slip · Concept Warehouse</p>
              </div>
              <div className="text-right text-xs font-mono">
                <p>{packingSlipOrder.id}</p>
                <p className="text-neutral-500">{packingSlipOrder.createdAt.slice(0, 10)}</p>
              </div>
            </div>

            <div className="text-xs space-y-1">
              <p className="font-semibold text-neutral-500">Ship To</p>
              <p className="font-medium text-sm">{packingSlipOrder.customerName}</p>
              <p>{packingSlipOrder.shippingAddress}</p>
            </div>

            <table className="w-full text-xs border-y border-neutral-200">
              <thead>
                <tr className="text-left text-neutral-500 border-b border-neutral-200">
                  <th className="py-2">Model &amp; Finish</th>
                  <th className="py-2 text-right">Qty</th>
                </tr>
              </thead>
              <tbody>
                {packingSlipOrder.items.map((item) => (
                  <tr key={item.id} className="border-b border-neutral-100 last:border-0">
                    <td className="py-2">
                      {item.product_name} ({item.colorway_name})
                    </td>
                    <td className="py-2 text-right tabular-nums">{item.quantity}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="flex items-center justify-end gap-2 print:hidden">
              <button
                type="button"
                onClick={() => setPackingSlipOrder(null)}
                className="min-h-[44px] px-4 rounded-full border border-neutral-300 text-xs font-medium cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[44px] px-5 rounded-full bg-neutral-900 text-white text-xs font-medium cursor-pointer"
              >
                Print slip
              </button>
            </div>
          </div>
        </div>
      )}

      {/* HELP & KEYBOARD SHORTCUTS MODAL */}
      {helpOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Help and keyboard shortcuts"
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => setHelpOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--nv-border)] pb-3">
              <h2 className="font-serif-editorial text-2xl font-normal">
                Admin guide &amp; shortcuts
              </h2>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                aria-label="Close help"
                className="min-w-[44px] min-h-[44px] rounded-full border border-[var(--nv-border-strong)] flex items-center justify-center cursor-pointer"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between py-1.5 border-b border-[var(--nv-border)]">
                <span>Focus search input</span>
                <kbd className="px-2 py-0.5 rounded bg-[var(--nv-surface)] border border-[var(--nv-border-strong)] font-mono">
                  /
                </kbd>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-[var(--nv-border)]">
                <span>New product</span>
                <kbd className="px-2 py-0.5 rounded bg-[var(--nv-surface)] border border-[var(--nv-border-strong)] font-mono">
                  n
                </kbd>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-[var(--nv-border)]">
                <span>Go to Orders</span>
                <kbd className="px-2 py-0.5 rounded bg-[var(--nv-surface)] border border-[var(--nv-border-strong)] font-mono">
                  g then o
                </kbd>
              </div>
              <div className="flex items-center justify-between py-1.5">
                <span>Explain mode</span>
                <kbd className="px-2 py-0.5 rounded bg-[var(--nv-surface)] border border-[var(--nv-border-strong)] font-mono">
                  e
                </kbd>
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setHelpOpen(false);
                  setTourStep(0);
                  setActiveTab('dashboard');
                }}
                className="w-full min-h-[44px] rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-xs font-medium cursor-pointer"
              >
                Restart 5-step guided tour
              </button>
              <button
                type="button"
                onClick={() => {
                  setHelpOpen(false);
                  onOpenExplainSandbox();
                }}
                className="w-full min-h-[44px] rounded-full border border-[var(--nv-border-strong)] text-xs font-medium cursor-pointer"
              >
                Inspect sandbox architecture (Explain mode)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* UNDO / CONFIRMATION TOAST (8 seconds when Undo is present) */}
      {toast && (
        <div
          role="status"
          data-testid="demo-toast"
          className="fixed bottom-[calc(8.25rem+env(safe-area-inset-bottom))] md:bottom-6 left-4 sm:left-6 z-[60] max-w-[calc(100vw-32px)] rounded-full bg-[var(--nv-ink)] text-[var(--nv-paper)] px-4 py-2.5 shadow-2xl flex items-center gap-3 text-xs"
        >
          <span>{toast.message}</span>
          {toast.undoProductId && (
            <button
              type="button"
              onClick={() => {
                const id = toast.undoProductId!;
                setToast(null);
                void handleUndoDelete(id);
              }}
              data-testid="demo-toast-undo-btn"
              className="px-3 py-1 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] font-semibold cursor-pointer"
            >
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
};
