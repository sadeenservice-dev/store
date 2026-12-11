import React, { useEffect, useRef, useState } from 'react';
import { BRAND_NAME, COLORWAYS, COLORWAY_ORDER, ColorwayId, PRODUCTS } from '../data/catalog';
import { formatCurrency } from '../utils/storeLogic';
import { HeadphoneSvg } from './HeadphoneSvg';

interface HeroProps {
  onShopFeatured: (colorway: ColorwayId) => void;
}

export const Hero: React.FC<HeroProps> = ({ onShopFeatured }) => {
  const featured = PRODUCTS[0]; // ORBIA One
  const [heroColor, setHeroColor] = useState<ColorwayId>('midnight');
  const [scrollExplode, setScrollExplode] = useState(0);
  const [tapExploded, setTapExploded] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [heroVisible, setHeroVisible] = useState(true);
  const heroRef = useRef<HTMLElement>(null);
  const activeColorMeta = COLORWAYS[heroColor];

  // Track viewport width to use light tap-to-explode on phone and scroll separation on tablet/desktop
  useEffect(() => {
    const checkViewport = () => setIsMobileViewport(window.innerWidth < 768);
    checkViewport();
    window.addEventListener('resize', checkViewport, { passive: true });
    return () => window.removeEventListener('resize', checkViewport);
  }, []);

  // Pause hero animation & scroll tracking when hero is scrolled off-screen
  useEffect(() => {
    const node = heroRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        setHeroVisible(entries[0]?.isIntersecting ?? true);
      },
      { threshold: 0.05 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion || isMobileViewport || !heroVisible) {
      if (reducedMotion) {
        setScrollExplode(0);
      }
      return;
    }

    let rafId = 0;
    const updateProgress = () => {
      rafId = 0;
      const maxScroll = 360;
      const next = Math.max(0, Math.min(1, window.scrollY / maxScroll));
      setScrollExplode(next);
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateProgress);
      }
    };

    updateProgress();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isMobileViewport, heroVisible]);

  const effectiveExplode = isMobileViewport ? (tapExploded ? 1 : 0) : scrollExplode;

  return (
    <section ref={heroRef} id="top" className="pt-2 pb-10 sm:pt-6 sm:pb-16 lg:pb-20">
      <div className="max-w-[1320px] mx-auto px-4 sm:px-8">
        <div
          className="nv-hero-shell rounded-3xl border border-[var(--nv-border)] overflow-hidden flex flex-col justify-between"
          style={{ background: 'var(--nv-studio-radial)' }}
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch flex-1">
            {/* Left / Top Mobile-First Stack: Headline, Benefit, CTA, Finish Swatches */}
            <div className="lg:col-span-6 p-5 sm:p-10 lg:p-14 flex flex-col justify-between gap-6">
              <div className="space-y-4 sm:space-y-6">
                <h1
                  className="nv-hero-stagger-1 nv-hero-title font-serif-editorial font-normal text-[var(--nv-ink)] max-w-[15ch]"
                  style={{ textWrap: 'balance' }}
                >
                  Quiet the world, keep every detail.
                </h1>

                <p className="nv-hero-stagger-2 text-base sm:text-lg leading-relaxed text-[var(--nv-muted)] max-w-[44ch]">
                  40mm beryllium drivers paired with brushed magnesium and adaptive -42 dB noise cancelling.
                </p>

                {/* Primary & Secondary CTAs (48px / 44px tap targets, 8px+ gap) */}
                <div className="nv-hero-stagger-3 flex flex-wrap items-center gap-3 pt-1">
                  <a
                    href="#shop"
                    className="inline-flex items-center justify-center min-h-[48px] px-7 py-3 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-base sm:text-sm font-medium hover:bg-[var(--nv-accent-hover)] transition-colors whitespace-nowrap shrink-0"
                  >
                    Shop headphones
                  </a>
                  <a
                    href="#compare"
                    className="inline-flex items-center justify-center min-h-[48px] px-6 py-3 rounded-full border border-[var(--nv-border-strong)] text-[var(--nv-ink)] text-base sm:text-sm font-medium hover:bg-[var(--nv-elevated)] transition-colors whitespace-nowrap shrink-0"
                  >
                    Compare models
                  </a>
                </div>

                {/* Desktop acoustic cue */}
                <p className="hidden md:block nv-hero-stagger-3 text-xs sm:text-[13px] text-[var(--nv-muted)] pt-1">
                  {effectiveExplode > 0.25
                    ? 'Acoustic assembly separated: 40mm beryllium driver core exposed'
                    : 'Scroll down to rotate and separate the internal driver layers'}
                </p>
              </div>

              {/* Studio Finish Switcher (40px+ visual swatches inside 44px tap targets) */}
              <div className="nv-hero-stagger-3 pt-4 border-t border-[var(--nv-border)] flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm text-[var(--nv-muted)]">
                  Finish:{' '}
                  <span className="font-semibold text-[var(--nv-ink)]">{activeColorMeta.name}</span>
                </div>
                <div
                  className="flex items-center gap-2"
                  role="group"
                  aria-label="Select hero headphone finish"
                >
                  {COLORWAY_ORDER.map((cid) => {
                    const c = COLORWAYS[cid];
                    const selected = heroColor === cid;
                    return (
                      <button
                        key={cid}
                        type="button"
                        onClick={() => setHeroColor(cid)}
                        aria-label={`Preview ${c.name} finish`}
                        aria-pressed={selected}
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer"
                      >
                        <span
                          className={`w-10 h-10 rounded-full border transition-transform ${
                            selected
                              ? 'ring-2 ring-[var(--nv-ink)] ring-offset-2 ring-offset-[var(--nv-surface)] scale-100 border-transparent'
                              : 'border-[var(--nv-border-strong)] scale-90'
                          }`}
                          style={{ backgroundColor: c.swatchHex }}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Right / Bottom Mobile Stage: Dramatic Visual + Pinned Full-Width Glass Card */}
            <div className="lg:col-span-6 relative min-h-[340px] sm:min-h-[430px] lg:min-h-[520px] flex flex-col items-center justify-between pt-4 pb-3 px-3 sm:p-8 lg:p-10 lg:border-l border-t lg:border-t-0 border-[var(--nv-border)] overflow-hidden">
              <div
                data-explain="hero-animation"
                className="nv-hero-stagger-4 w-full max-w-[420px] flex flex-col items-center my-auto"
              >
                <button
                  type="button"
                  onClick={() => setTapExploded((v) => !v)}
                  aria-pressed={tapExploded}
                  aria-label={
                    tapExploded
                      ? 'Assemble headphone driver layers'
                      : 'Separate headphone driver layers'
                  }
                  className="md:hidden w-full flex flex-col items-center cursor-pointer"
                >
                  <div
                    className={`w-full max-w-[330px] scale-[1.12] origin-center transition-transform duration-300 ${
                      !tapExploded ? 'nv-mobile-idle-sway' : ''
                    } ${!heroVisible ? 'nv-anim-paused' : ''}`}
                  >
                    <HeadphoneSvg
                      colorway={heroColor}
                      variantStyle="over-ear"
                      heroAngle
                      explodeProgress={effectiveExplode}
                      alt={`${featured.name} wireless headphones in ${activeColorMeta.name}`}
                      className="w-full aspect-[9/8]"
                    />
                  </div>
                  <span className="mt-1 mb-2 text-xs font-medium text-[var(--nv-muted)]">
                    {tapExploded
                      ? '40mm driver exposed · Tap to assemble'
                      : 'Tap headphones to separate layers'}
                  </span>
                </button>

                <div className="hidden md:block w-full pb-14">
                  <HeadphoneSvg
                    colorway={heroColor}
                    variantStyle="over-ear"
                    heroAngle
                    explodeProgress={effectiveExplode}
                    alt={`${featured.name} wireless headphones in ${activeColorMeta.name}`}
                    className="w-full aspect-[9/8]"
                  />
                </div>
              </div>

              {/* Floating Glass Featured Product Card: Full-width pinned at bottom on phone, floating corner card on sm+ */}
              <div
                data-explain="floating-product-card"
                className="nv-hero-stagger-3 w-full sm:w-[330px] sm:absolute sm:right-6 sm:bottom-6 rounded-2xl border border-[var(--nv-border)] p-4 backdrop-blur-md shadow-[var(--nv-shadow)] flex items-center justify-between gap-4"
                style={{ backgroundColor: 'var(--nv-glass)' }}
              >
                <div className="min-w-0">
                  <p className="text-base sm:text-sm font-semibold text-[var(--nv-ink)] truncate">
                    {featured.name}
                  </p>
                  <p className="text-xs text-[var(--nv-muted)] truncate mt-0.5">
                    40-hr battery · Adaptive -42 dB ANC
                  </p>
                  <p className="text-base sm:text-sm font-semibold tabular-nums text-[var(--nv-ink)] mt-1">
                    {formatCurrency(featured.price)}{' '}
                    {featured.wasPrice && (
                      <span className="text-xs font-normal line-through text-[var(--nv-muted)] ml-1">
                        {formatCurrency(featured.wasPrice)}
                      </span>
                    )}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onShopFeatured(heroColor)}
                  className="min-h-[44px] min-w-[76px] px-5 py-2.5 rounded-full bg-[var(--nv-ink)] text-[var(--nv-paper)] text-sm sm:text-xs font-medium hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Shop
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
