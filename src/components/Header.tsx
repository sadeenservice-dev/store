import React, { useEffect, useRef, useState } from 'react';
import { BRAND_NAME } from '../data/catalog';
import { AuthUser } from '../lib/api';
import { AppView } from '../types';
import { CartIcon, CloseIcon, MenuIcon, MoonIcon, SunIcon } from './Icons';

interface HeaderProps {
  cartCount: number;
  theme: 'light' | 'dark';
  activeView: AppView;
  user: AuthUser | null;
  onToggleTheme: () => void;
  onOpenCart: () => void;
  onNavigateView: (view: AppView, anchorId?: string) => void;
}

const STORE_LINKS = [
  { label: 'Shop', anchor: 'shop' },
  { label: 'Collection', anchor: 'collection' },
  { label: 'About', anchor: 'about' },
  { label: 'Learn', anchor: 'learn' },
];

export const Header: React.FC<HeaderProps> = ({
  cartCount,
  theme,
  activeView,
  user,
  onToggleTheme,
  onOpenCart,
  onNavigateView,
}) => {
  const [scrolled, setScrolled] = useState(false);
  const [navHidden, setNavHidden] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const lastScrollYRef = useRef(0);

  useEffect(() => {
    const onScroll = () => {
      const currY = window.scrollY;
      setScrolled(currY > 18);

      const explainOn = document.documentElement.classList.contains('explain-mode-active');
      if (mobileMenuOpen || explainOn || currY <= 96) {
        setNavHidden(false);
      } else {
        const delta = currY - lastScrollYRef.current;
        if (delta > 6) {
          setNavHidden(true);
        } else if (delta < -4) {
          setNavHidden(false);
        }
      }
      lastScrollYRef.current = currY;
    };

    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [mobileMenuOpen]);

  return (
    <>
      {/* 1. Announcement Bar */}
      <div
        className="relative z-10 bg-[var(--nv-ink)] text-[var(--nv-paper)] text-xs sm:text-[13px] leading-tight py-2.5 px-4 text-center"
        style={{ paddingTop: 'max(0.625rem, env(safe-area-inset-top))' }}
      >
        <p className="max-w-7xl mx-auto">
          Free 2-day shipping on orders over $250 <span aria-hidden="true">·</span> 30-day returns
        </p>
      </div>

      {/* 2. Sticky Transparent-to-Frosted Nav (hides on scroll down, returns on scroll up) */}
      <header
        data-explain="nav-cart-counter"
        className={`sticky top-0 z-40 transition-transform transition-colors duration-200 border-b pt-safe ${
          navHidden ? '-translate-y-full' : 'translate-y-0'
        } ${
          scrolled || activeView !== 'store'
            ? 'bg-[var(--nv-nav-bg)] backdrop-blur-md border-[var(--nv-border)]'
            : 'bg-transparent border-transparent'
        }`}
      >
        <div className="max-w-[1320px] mx-auto px-4 sm:px-8 h-14 flex items-center justify-between gap-2 sm:gap-6">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => onNavigateView('store', 'top')}
            className="font-serif-editorial text-xl md:text-2xl font-semibold tracking-tight text-[var(--nv-ink)] whitespace-nowrap shrink-0 min-h-[44px] inline-flex items-center cursor-pointer"
          >
            {BRAND_NAME}
          </button>

          {/* Zone 2: Clean single-line text nav links (Desktop / Tablet) */}
          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-5 lg:gap-7 text-sm font-medium text-[var(--nv-muted)]"
          >
            {STORE_LINKS.map((link) => (
              <button
                key={link.anchor}
                type="button"
                onClick={() => onNavigateView('store', link.anchor)}
                className="hover:text-[var(--nv-ink)] transition-colors py-2 border-b border-transparent hover:border-[var(--nv-ink)] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {link.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Account, Admin, Theme, Cart, Mobile Hamburger (44px+ targets, 8px+ gap) */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigateView('account')}
              data-testid="nav-account"
              className={`hidden md:inline-flex items-center px-3 min-h-[44px] text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === 'account'
                  ? 'text-[var(--nv-accent)] font-semibold'
                  : 'text-[var(--nv-muted)] hover:text-[var(--nv-ink)]'
              }`}
            >
              {user ? user.name.split(' ')[0] : 'Account'}
            </button>

            <button
              type="button"
              onClick={() => onNavigateView('admin')}
              data-testid="nav-admin"
              className={`hidden lg:inline-flex items-center px-3 min-h-[44px] text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === 'admin'
                  ? 'text-[var(--nv-accent)] font-semibold'
                  : 'text-[var(--nv-muted)] hover:text-[var(--nv-ink)]'
              }`}
            >
              Admin
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              data-explain="theme-switch"
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="hidden md:inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-full text-[var(--nv-ink)] hover:bg-[var(--nv-surface)] transition-colors shrink-0 cursor-pointer"
            >
              {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
            </button>

            <button
              type="button"
              onClick={onOpenCart}
              aria-label={`Open cart (${cartCount} ${cartCount === 1 ? 'item' : 'items'})`}
              className="inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] px-3.5 sm:px-4 rounded-full bg-[var(--nv-ink)] text-[var(--nv-paper)] text-xs sm:text-sm font-medium hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CartIcon className="w-4 h-4" />
              <span>
                <span className="hidden sm:inline">Cart </span>
                <span className="tabular-nums font-semibold" data-testid="nav-cart-count">
                  ({cartCount})
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileMenuOpen}
              data-testid="mobile-menu-open-btn"
              className="md:hidden inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-full border border-[var(--nv-border)] text-[var(--nv-ink)] hover:bg-[var(--nv-surface)] transition-colors shrink-0 cursor-pointer"
            >
              <MenuIcon className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Full-Screen Mobile Navigation Sheet (links 20px+, 56px+ rows, safe-area inset) */}
      {mobileMenuOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Site navigation"
          data-testid="mobile-nav-sheet"
          className="md:hidden fixed inset-0 z-50 bg-[var(--nv-paper)] text-[var(--nv-ink)] flex flex-col justify-between px-5 py-4 pt-safe pb-safe overflow-y-auto"
        >
          <div>
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-[var(--nv-border)]">
              <span className="font-serif-editorial text-2xl font-semibold text-[var(--nv-ink)]">
                {BRAND_NAME}
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                data-testid="mobile-menu-close-btn"
                className="min-w-[44px] min-h-[44px] rounded-full border border-[var(--nv-border-strong)] flex items-center justify-center text-[var(--nv-ink)] cursor-pointer"
              >
                <CloseIcon className="w-5 h-5" />
              </button>
            </div>

            <nav aria-label="Mobile menu" className="divide-y divide-[var(--nv-border)] mt-2">
              {STORE_LINKS.map((link) => (
                <button
                  key={link.anchor}
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onNavigateView('store', link.anchor);
                  }}
                  className="w-full min-h-[56px] px-2 flex items-center justify-between text-left text-[20px] font-medium text-[var(--nv-ink)] cursor-pointer"
                >
                  <span>{link.label}</span>
                  <span aria-hidden="true" className="text-[var(--nv-muted)]">
                    &rarr;
                  </span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onNavigateView('account');
                }}
                className="w-full min-h-[56px] px-2 flex items-center justify-between text-left text-[20px] font-medium text-[var(--nv-ink)] cursor-pointer"
              >
                <span>{user ? `Account (${user.name})` : 'Account'}</span>
                <span aria-hidden="true" className="text-[var(--nv-muted)]">
                  &rarr;
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onNavigateView('admin');
                }}
                className="w-full min-h-[56px] px-2 flex items-center justify-between text-left text-[20px] font-medium text-[var(--nv-ink)] cursor-pointer"
              >
                <span>Try the admin demo</span>
                <span aria-hidden="true" className="text-[var(--nv-muted)]">
                  &rarr;
                </span>
              </button>
            </nav>
          </div>

          <div className="pt-6 border-t border-[var(--nv-border)] flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onToggleTheme}
              className="flex-1 min-h-[48px] px-4 rounded-full border border-[var(--nv-border-strong)] flex items-center justify-center gap-2 text-base font-medium text-[var(--nv-ink)] cursor-pointer"
            >
              {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
              <span>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenCart();
              }}
              className="flex-1 min-h-[48px] px-4 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] flex items-center justify-center gap-2 text-base font-medium cursor-pointer"
            >
              <CartIcon className="w-4 h-4" />
              <span>Cart ({cartCount})</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
};
