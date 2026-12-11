import React, { useEffect, useState } from 'react';
import { COLORWAYS, ColorwayId, ProductModel } from '../data/catalog';
import { formatCurrency } from '../utils/storeLogic';

interface MobileStickyBarProps {
  product: ProductModel;
  colorway: ColorwayId;
  isCartOpen: boolean;
  onAddToCart: (productId: string, colorway: ColorwayId) => void;
  onVisibilityChange?: (visible: boolean) => void;
}

export const MobileStickyBar: React.FC<MobileStickyBarProps> = ({
  product,
  colorway,
  isCartOpen,
  onAddToCart,
  onVisibilityChange,
}) => {
  const [pastMainBlock, setPastMainBlock] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const colorName = COLORWAYS[colorway]?.name ?? 'Midnight';

  // Detect when the main product block (#shop) has scrolled out of view above the viewport
  useEffect(() => {
    const checkPosition = () => {
      const shopEl = document.getElementById('shop');
      if (!shopEl) {
        setPastMainBlock(false);
        return;
      }
      const rect = shopEl.getBoundingClientRect();
      // Main product block scrolled above viewport bottom edge < 80px -> reveal sticky CTA
      setPastMainBlock(rect.bottom < 80);
    };

    const shopEl = document.getElementById('shop');
    let observer: IntersectionObserver | null = null;
    if (shopEl && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          setPastMainBlock(!entry.isIntersecting && entry.boundingClientRect.bottom < 80);
        },
        { threshold: 0 }
      );
      observer.observe(shopEl);
    }

    checkPosition();
    window.addEventListener('scroll', checkPosition, { passive: true });
    return () => {
      if (observer) observer.disconnect();
      window.removeEventListener('scroll', checkPosition);
    };
  }, []);

  // Hide bar while an input field or virtual mobile keyboard is active
  useEffect(() => {
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        setKeyboardOpen(true);
      }
    };

    const onFocusOut = () => {
      window.setTimeout(() => {
        const active = document.activeElement as HTMLElement | null;
        const isInput =
          Boolean(active) &&
          (active?.tagName === 'INPUT' ||
            active?.tagName === 'TEXTAREA' ||
            active?.tagName === 'SELECT');
        setKeyboardOpen(isInput);
      }, 60);
    };

    const onViewportResize = () => {
      if (!window.visualViewport) return;
      const ratio = window.visualViewport.height / window.innerHeight;
      if (ratio < 0.76) {
        setKeyboardOpen(true);
      } else {
        const active = document.activeElement as HTMLElement | null;
        const isInput =
          Boolean(active) &&
          (active?.tagName === 'INPUT' ||
            active?.tagName === 'TEXTAREA' ||
            active?.tagName === 'SELECT');
        if (!isInput) setKeyboardOpen(false);
      }
    };

    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    window.visualViewport?.addEventListener('resize', onViewportResize);

    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      window.visualViewport?.removeEventListener('resize', onViewportResize);
    };
  }, []);

  const visible = pastMainBlock && !isCartOpen && !keyboardOpen;

  useEffect(() => {
    onVisibilityChange?.(visible);
  }, [visible, onVisibilityChange]);

  if (!visible) {
    return null;
  }

  return (
    <div
      data-testid="mobile-sticky-bar"
      className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[var(--nv-border)] bg-[var(--nv-nav-bg)] backdrop-blur-md px-4 pt-2 flex items-center justify-between gap-3"
      style={{ paddingBottom: 'max(0.65rem, env(safe-area-inset-bottom))' }}
    >
      <div className="min-w-0">
        <p className="text-sm font-semibold text-[var(--nv-ink)] truncate">
          {product.name} · {colorName}
        </p>
        <p className="text-xs text-[var(--nv-muted)] tabular-nums">
          {formatCurrency(product.price)} · Free 2-day shipping
        </p>
      </div>

      <button
        type="button"
        onClick={() => onAddToCart(product.id, colorway)}
        className="min-h-[44px] px-5 py-2.5 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-sm font-medium hover:bg-[var(--nv-accent-hover)] whitespace-nowrap shrink-0 cursor-pointer"
      >
        Add to cart
      </button>
    </div>
  );
};
