import React from 'react';
import { COLLECTIONS, CollectionCardItem } from '../data/catalog';
import { HeadphoneSvg } from './HeadphoneSvg';
import { PlusIcon } from './Icons';

interface CollectionsSectionProps {
  onSelectCollection: (item: CollectionCardItem) => void;
}

export const CollectionsSection: React.FC<CollectionsSectionProps> = ({
  onSelectCollection,
}) => {
  return (
    <section id="collection" className="py-10 sm:py-16">
      <div className="max-w-[1320px] mx-auto px-4 sm:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 mb-6 sm:mb-8">
          <h2
            className="nv-section-title font-serif-editorial font-normal text-[var(--nv-ink)]"
            style={{ textWrap: 'balance' }}
          >
            Shop by collection
          </h2>
          <p className="text-base sm:text-sm text-[var(--nv-muted)]">
            Four distinct acoustic profiles tailored to how and where you listen.
          </p>
        </div>

        <div
          data-explain="collection-cards"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6"
        >
          {COLLECTIONS.map((col) => (
            <button
              key={col.id}
              type="button"
              onClick={() => onSelectCollection(col)}
              className="group text-left rounded-2xl bg-[var(--nv-surface)] border border-[var(--nv-border)] overflow-hidden flex flex-col justify-between min-h-[300px] sm:min-h-[360px] nv-hover-lift transition-all duration-200 cursor-pointer"
            >
              {/* Tall SVG visual stage */}
              <div
                className="flex-1 w-full p-5 flex items-center justify-center relative overflow-hidden"
                style={{ background: 'var(--nv-studio-radial)' }}
              >
                <HeadphoneSvg
                  colorway={col.colorway}
                  variantStyle={col.variantStyle}
                  alt={`${col.title} collection headphones`}
                  className="w-full max-w-[210px] sm:max-w-[230px] aspect-square transition-transform duration-300 nv-hover-zoom"
                />
              </div>

              {/* Bottom Label Bar + 44px Visual Indicator */}
              <div className="w-full px-5 py-4 bg-[var(--nv-elevated)] border-t border-[var(--nv-border)] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-base font-semibold text-[var(--nv-ink)] truncate">
                    {col.title}
                  </p>
                  <p className="text-sm sm:text-xs text-[var(--nv-muted)] truncate mt-0.5">
                    {col.subtitle}
                  </p>
                </div>
                <span className="w-11 h-11 rounded-full border border-[var(--nv-border-strong)] flex items-center justify-center text-[var(--nv-ink)] transition-colors shrink-0">
                  <PlusIcon className="w-4 h-4" />
                </span>
              </div>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
};
