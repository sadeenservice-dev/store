import React, { useState } from 'react';
import { BRAND_NAME, PRODUCTS } from '../data/catalog';
import { AppView } from '../types';
import { validateNewsletterEmail } from '../utils/storeLogic';
import { CheckIcon } from './Icons';

interface NewsletterFooterProps {
  onNavigateView: (view: AppView, anchorId?: string) => void;
}

export const NewsletterFooter: React.FC<NewsletterFooterProps> = ({ onNavigateView }) => {
  const [email, setEmail] = useState('');
  const [feedback, setFeedback] = useState<{ valid: boolean; message: string } | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = validateNewsletterEmail(email);
    setFeedback(res);
    if (res.valid) {
      setEmail('');
    }
  };

  return (
    <footer className="relative z-10 border-t border-[var(--nv-border)] bg-[color-mix(in_srgb,var(--nv-surface)_84%,transparent)] pt-14 pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-[calc(3rem+env(safe-area-inset-bottom))]">
      <div className="max-w-[1320px] mx-auto px-4 sm:px-8">
        {/* Newsletter Signup (UI only) */}
        <div className="rounded-3xl bg-[var(--nv-elevated)] border border-[var(--nv-border)] p-6 sm:p-10 mb-12 grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-center">
          <div className="lg:col-span-6 space-y-2">
            <h2
              className="font-serif-editorial nv-section-title font-normal text-[var(--nv-ink)]"
              style={{ textWrap: 'balance' }}
            >
              Join the {BRAND_NAME} listening notes
            </h2>
            <p className="text-base sm:text-sm text-[var(--nv-muted)] max-w-[44ch]">
              UI-only concept preview for a quiet editorial newsletter signup. No address is saved or transmitted.
            </p>
          </div>

          <form
            data-explain="newsletter-form"
            onSubmit={handleSubmit}
            noValidate
            className="lg:col-span-6"
          >
            <label
              htmlFor="newsletter-email"
              className="block text-xs font-medium text-[var(--nv-muted)] mb-1.5"
            >
              Email address
            </label>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                id="newsletter-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                enterKeyHint="send"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (feedback) setFeedback(null);
                }}
                placeholder="you@domain.com"
                className="flex-1 min-w-0 min-h-[48px] px-4 py-3 rounded-full bg-[var(--nv-paper)] border border-[var(--nv-border-strong)] text-base sm:text-sm text-[var(--nv-ink)] placeholder:text-[var(--nv-muted)]"
              />
              <button
                type="submit"
                className="min-h-[48px] px-6 py-3 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-base sm:text-sm font-medium hover:bg-[var(--nv-accent-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Subscribe
              </button>
            </div>
            {feedback && (
              <p
                role="status"
                className={`mt-2.5 text-sm sm:text-xs flex items-center gap-1.5 ${
                  feedback.valid ? 'text-[var(--nv-accent)] font-medium' : 'text-red-700 dark:text-red-400'
                }`}
              >
                {feedback.valid && <CheckIcon className="w-4 h-4 shrink-0" />}
                <span>{feedback.message}</span>
              </p>
            )}
          </form>
        </div>

        {/* Footer Links Grid */}
        <div
          data-explain="site-footer"
          className="grid grid-cols-2 sm:grid-cols-4 gap-8 pb-10 border-b border-[var(--nv-border)] text-sm"
        >
          <div>
            <p className="font-serif-editorial text-xl font-semibold text-[var(--nv-ink)]">
              {BRAND_NAME}
            </p>
            <p className="text-sm sm:text-xs leading-relaxed text-[var(--nv-muted)] mt-2 max-w-[26ch]">
              Fictional architectural audio brand built as a full-stack editorial storefront portfolio project.
            </p>
          </div>

          <div>
            <h3 className="text-xs font-semibold text-[var(--nv-ink)] mb-2">Headphones</h3>
            <ul className="text-sm sm:text-[13px] text-[var(--nv-muted)]">
              {PRODUCTS.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => onNavigateView('store', `product-${p.id}`)}
                    className="min-h-[44px] w-full text-left flex items-center hover:text-[var(--nv-ink)] cursor-pointer"
                  >
                    {p.name}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold text-[var(--nv-ink)] mb-2">Store</h3>
            <ul className="text-sm sm:text-[13px] text-[var(--nv-muted)]">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigateView('account')}
                  className="min-h-[44px] w-full text-left flex items-center hover:text-[var(--nv-ink)] cursor-pointer"
                >
                  Account &amp; orders
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigateView('admin')}
                  data-testid="footer-admin-demo-btn"
                  className="min-h-[44px] w-full text-left flex items-center hover:text-[var(--nv-ink)] font-medium text-[var(--nv-accent)] cursor-pointer"
                >
                  Try the admin demo
                </button>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold text-[var(--nv-ink)] mb-2">Sections</h3>
            <ul className="text-sm sm:text-[13px] text-[var(--nv-muted)]">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigateView('store', 'shop')}
                  className="min-h-[44px] w-full text-left flex items-center hover:text-[var(--nv-ink)] cursor-pointer"
                >
                  Bestsellers
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigateView('store', 'collection')}
                  className="min-h-[44px] w-full text-left flex items-center hover:text-[var(--nv-ink)] cursor-pointer"
                >
                  Collections
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigateView('store', 'compare')}
                  className="min-h-[44px] w-full text-left flex items-center hover:text-[var(--nv-ink)] cursor-pointer"
                >
                  Comparison
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigateView('store', 'about')}
                  className="min-h-[44px] w-full text-left flex items-center hover:text-[var(--nv-ink)] cursor-pointer"
                >
                  Acoustic Spotlight
                </button>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Note */}
        <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[var(--nv-muted)] text-center sm:text-left">
          <p className="font-medium text-[var(--nv-ink)]">
            Concept project. Not a real store.
          </p>
          <p>
            Placeholder brand name ({BRAND_NAME}) · Built with React, Express, SQLite &amp; Stripe Test Mode
          </p>
        </div>
      </div>
    </footer>
  );
};
