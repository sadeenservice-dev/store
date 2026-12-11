import React, { useEffect, useRef, useState } from 'react';
import {
  COLORWAYS,
  COLORWAY_ORDER,
  ColorwayId,
  ProductModel,
} from '../data/catalog';
import { ApiVariant } from '../lib/api';
import { formatCurrency } from '../utils/storeLogic';
import { HeadphoneSvg } from './HeadphoneSvg';
import { StarIcon } from './Icons';

export type StorefrontProduct = ProductModel & {
  variants?: ApiVariant[];
};

interface BestsellersBentoProps {
  products: StorefrontProduct[];
  selectedColors: Record<string, ColorwayId>;
  highlightedProductId: string | null;
  onSelectColor: (productId: string, colorway: ColorwayId) => void;
  onAddToCart: (productId: string, colorway: ColorwayId) => void;
}

export const BestsellersBento: React.FC<BestsellersBentoProps> = ({
  products,
  selectedColors,
  highlightedProductId,
  onSelectColor,
  onAddToCart,
}) => {
  const [openSpecsMap, setOpenSpecsMap] = useState<Record<string, boolean>>({});
  const [activeSlide, setActiveSlide] = useState(0);
  const carouselRef = useRef<HTMLDivElement>(null);

  const bentoSpans = [
    'lg:col-span-7',
    'lg:col-span-5',
    'lg:col-span-6',
    'lg:col-span-6',
  ];

  // Sync mobile carousel dot indicator with horizontal scroll position
  useEffect(() => {
    const track = carouselRef.current;
    if (!track) return;

    const handleScroll = () => {
      const cards = Array.from(track.children) as HTMLElement[];
      if (cards.length === 0) return;
      const trackLeft = track.scrollLeft;
      let closestIdx = 0;
      let closestDist = Infinity;
      cards.forEach((card, i) => {
        const dist = Math.abs(card.offsetLeft - track.offsetLeft - trackLeft);
        if (dist < closestDist) {
          closestDist = dist;
          closestIdx = i;
        }
      });
      setActiveSlide(closestIdx);
    };

    track.addEventListener('scroll', handleScroll, { passive: true });
    return () => track.removeEventListener('scroll', handleScroll);
  }, [products.length]);

  const scrollToSlide = (idx: number) => {
    const track = carouselRef.current;
    if (!track) return;
    const targetCard = track.children[idx] as HTMLElement | undefined;
    if (targetCard) {
      targetCard.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'start' });
      setActiveSlide(idx);
    }
  };

  const toggleSpecs = (productId: string) => {
    setOpenSpecsMap((prev) => ({ ...prev, [productId]: !prev[productId] }));
  };

  return (
    <section id="shop" className="py-10 sm:py-16">
      <div className="max-w-[1320px] mx-auto px-4 sm:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 sm:gap-4 mb-6 sm:mb-10">
          <h2
            className="nv-section-title font-serif-editorial font-normal text-[var(--nv-ink)] max-w-[20ch]"
            style={{ textWrap: 'balance' }}
          >
            Bestsellers tuned for daily listening
          </h2>
          <p className="text-base sm:text-sm text-[var(--nv-muted)] max-w-[42ch]">
            Select any finish to preview live studio lighting, or tap specs to inspect acoustic details.
          </p>
        </div>

        {/* Mobile: horizontal scroll-snap carousel (84vw + 16px gap = next card peeks ~12%). Tablet/Desktop: asymmetric Bento grid */}
        <div
          ref={carouselRef}
          data-testid="bestsellers-carousel"
          className="flex overflow-x-auto nv-snap-carousel gap-4 -mx-4 px-4 pb-2 md:mx-0 md:px-0 md:pb-0 md:overflow-visible md:grid md:grid-cols-2 lg:grid-cols-12 md:gap-6"
        >
          {products.map((product, idx) => {
            const activeColor = selectedColors[product.id] ?? product.defaultColorway;
            const colorInfo = COLORWAYS[activeColor];
            const isHighlighted = highlightedProductId === product.id;
            const activeVariant = product.variants?.find((v) => v.colorway === activeColor);
            const isOutOfStock = activeVariant ? activeVariant.stock <= 0 : false;
            const specsOpen = Boolean(openSpecsMap[product.id]);

            return (
              <article
                key={product.id}
                id={`product-${product.id}`}
                data-testid={`product-card-${product.id}`}
                data-explain={idx === 0 ? 'product-cards' : undefined}
                className={`${
                  bentoSpans[idx] ?? 'lg:col-span-6'
                } w-[84vw] max-w-[356px] shrink-0 snap-start md:w-auto md:max-w-none group rounded-2xl bg-[var(--nv-surface)] border nv-hover-lift transition-all duration-200 flex flex-col justify-between overflow-hidden ${
                  isHighlighted
                    ? 'border-[var(--nv-accent)] ring-2 ring-[var(--nv-accent)]/25'
                    : 'border-[var(--nv-border)]'
                }`}
              >
                {/* Visual Stage + Tap/Hover Quick-View 3 Specs */}
                <div className="relative p-5 sm:p-6 pb-2 flex-1 flex flex-col">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-xs text-[var(--nv-muted)] truncate">
                      {product.collectionTag} · {product.driverSpec}
                    </span>

                    {product.wasPrice ? (
                      <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] tabular-nums whitespace-nowrap shrink-0">
                        Save {formatCurrency(product.wasPrice - product.price)}
                      </span>
                    ) : (
                      <span className="text-xs text-[var(--nv-muted)] tabular-nums shrink-0">
                        {product.batteryHours}
                      </span>
                    )}
                  </div>

                  <div
                    className={`relative my-2 flex items-center justify-center rounded-xl bg-[var(--nv-elevated)]/60 border border-[var(--nv-border)] overflow-hidden ${
                      idx < 2 ? 'h-[230px] sm:h-[270px]' : 'h-[220px] sm:h-[245px]'
                    }`}
                  >
                    <HeadphoneSvg
                      colorway={activeColor}
                      variantStyle={product.variantStyle}
                      alt={`${product.name} headphones in ${colorInfo.name}`}
                      className="w-full h-full p-3 transition-transform duration-300 nv-hover-zoom"
                    />

                    {/* Tap-activated on mobile + hover/focus-within on pointer desktop */}
                    <div
                      data-explain={idx === 0 ? 'quick-view-specs' : undefined}
                      className={`pointer-events-none transition-opacity duration-200 absolute inset-x-3 bottom-14 md:bottom-3 rounded-xl border border-[var(--nv-border)] p-3 backdrop-blur-md ${
                        specsOpen
                          ? 'opacity-100'
                          : 'opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100'
                      }`}
                      style={{ backgroundColor: 'var(--nv-glass)' }}
                    >
                      <p className="text-xs font-semibold text-[var(--nv-ink)] mb-1">
                        Key specifications
                      </p>
                      <ul className="space-y-0.5 text-xs leading-snug text-[var(--nv-muted)]">
                        {product.quickSpecs.map((spec) => (
                          <li key={spec}>{spec}</li>
                        ))}
                      </ul>
                    </div>

                    {/* Explicit 44px+ tap toggle for specs so touch devices never depend on hover */}
                    <button
                      type="button"
                      onClick={() => toggleSpecs(product.id)}
                      aria-expanded={specsOpen}
                      data-testid={`quick-specs-toggle-${product.id}`}
                      className="md:hidden absolute bottom-2 right-2 min-h-[44px] px-3.5 rounded-full bg-[var(--nv-elevated)]/90 border border-[var(--nv-border-strong)] text-xs font-medium text-[var(--nv-ink)] backdrop-blur-sm cursor-pointer"
                    >
                      {specsOpen ? 'Hide specs' : 'Specs'}
                    </button>
                  </div>
                </div>

                {/* Product Metadata & Purchase Module */}
                <div className="p-5 sm:p-6 pt-3 flex flex-col gap-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h3 className="text-lg font-semibold text-[var(--nv-ink)]">
                        {product.name}
                      </h3>
                      <p className="text-base sm:text-sm text-[var(--nv-muted)] mt-0.5 leading-snug">
                        {product.oneLiner}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-lg font-semibold tabular-nums text-[var(--nv-ink)]">
                        {formatCurrency(product.price)}
                      </p>
                      {product.wasPrice && (
                        <p className="text-xs tabular-nums line-through text-[var(--nv-muted)]">
                          was {formatCurrency(product.wasPrice)}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Colorway Swatches (40px+ visual, 44x44px tap area, selected color text) + Add to cart */}
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-[var(--nv-border)]">
                    <div className="flex items-center justify-between sm:justify-start gap-2">
                      <div
                        data-explain={idx === 0 ? 'colorway-swatches' : undefined}
                        className="flex items-center gap-2"
                        role="group"
                        aria-label={`Choose finish for ${product.name}`}
                      >
                        {COLORWAY_ORDER.map((cid) => {
                          const c = COLORWAYS[cid];
                          const isSelected = activeColor === cid;
                          return (
                            <button
                              key={cid}
                              type="button"
                              onClick={() => onSelectColor(product.id, cid)}
                              aria-label={`${product.name} in ${c.name}`}
                              aria-pressed={isSelected}
                              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer"
                            >
                              <span
                                className={`w-10 h-10 rounded-full border transition-transform ${
                                  isSelected
                                    ? 'ring-2 ring-[var(--nv-ink)] ring-offset-2 ring-offset-[var(--nv-surface)] scale-100 border-transparent'
                                    : 'border-[var(--nv-border-strong)] scale-90'
                                }`}
                                style={{ backgroundColor: c.swatchHex }}
                              />
                            </button>
                          );
                        })}
                      </div>
                      <span
                        className="text-sm sm:text-xs font-medium text-[var(--nv-ink)] sm:text-[var(--nv-muted)] ml-1 whitespace-nowrap"
                        data-testid={`color-label-${product.id}`}
                      >
                        {colorInfo.name}
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={isOutOfStock}
                      data-explain={idx === 0 ? 'add-to-cart-btn' : undefined}
                      onClick={() => onAddToCart(product.id, activeColor)}
                      className="w-full sm:w-auto min-h-[48px] px-6 py-3 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-base sm:text-sm font-medium hover:bg-[var(--nv-accent-hover)] active:scale-[0.98] disabled:opacity-50 transition-all whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {isOutOfStock ? 'Out of stock' : 'Add to cart'}
                    </button>
                  </div>

                  {/* Clearly Labeled Placeholder Rating */}
                  <p className="flex items-center gap-1.5 text-xs text-[var(--nv-muted)] tabular-nums">
                    <StarIcon className="w-3.5 h-3.5 text-[var(--nv-accent)]" />
                    <span>{product.placeholderRating}</span>
                  </p>
                </div>
              </article>
            );
          })}
        </div>

        {/* Mobile Carousel Dot Indicators (44x44 tap wrapper around crisp visual dot) */}
        <div
          className="md:hidden flex items-center justify-center gap-2 mt-3"
          role="tablist"
          aria-label="Choose featured model card"
        >
          {products.map((product, idx) => {
            const active = activeSlide === idx;
            return (
              <button
                key={product.id}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={`Show ${product.name}`}
                onClick={() => scrollToSlide(idx)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer"
              >
                <span
                  className={`h-2 rounded-full transition-all ${
                    active ? 'w-6 bg-[var(--nv-accent)]' : 'w-2 bg-[var(--nv-border-strong)]'
                  }`}
                />
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
};
