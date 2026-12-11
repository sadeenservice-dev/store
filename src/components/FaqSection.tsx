import React, { useState } from 'react';
import { FAQS } from '../data/catalog';
import { ChevronDownIcon } from './Icons';

export const FaqSection: React.FC = () => {
  const [openId, setOpenId] = useState<string | null>(FAQS[0].id);

  const toggle = (id: string) => {
    setOpenId((prev) => (prev === id ? null : id));
  };

  return (
    <section aria-labelledby="faq-heading" className="py-10 sm:py-16">
      <div className="max-w-[920px] mx-auto px-4 sm:px-8">
        <div className="mb-6 sm:mb-8">
          <h2
            id="faq-heading"
            className="nv-section-title font-serif-editorial font-normal text-[var(--nv-ink)]"
            style={{ textWrap: 'balance' }}
          >
            Questions about shipping, warranty, and battery
          </h2>
        </div>

        <div
          data-explain="faq-accordion"
          className="divide-y divide-[var(--nv-border)] border-y border-[var(--nv-border)]"
        >
          {FAQS.map((item) => {
            const isOpen = openId === item.id;
            const panelId = `${item.id}-panel`;
            const buttonId = `${item.id}-button`;

            return (
              <div key={item.id}>
                <h3>
                  <button
                    id={buttonId}
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => toggle(item.id)}
                    className="w-full min-h-[56px] py-4 flex items-center justify-between gap-4 text-left text-base font-medium text-[var(--nv-ink)] hover:text-[var(--nv-accent)] transition-colors cursor-pointer"
                  >
                    <span>{item.question}</span>
                    <span className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 text-[var(--nv-ink)]">
                      <ChevronDownIcon
                        className={`w-5 h-5 transition-transform duration-200 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </span>
                  </button>
                </h3>
                <div
                  id={panelId}
                  role="region"
                  aria-labelledby={buttonId}
                  hidden={!isOpen}
                  className="pb-5 pr-4 sm:pr-8 text-base sm:text-sm leading-relaxed text-[var(--nv-muted)]"
                >
                  {item.answer}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
