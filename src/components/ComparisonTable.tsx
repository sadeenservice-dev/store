import React from 'react';
import { COLORWAYS, ColorwayId, ProductModel } from '../data/catalog';
import { formatCurrency } from '../utils/storeLogic';
import { CheckIcon } from './Icons';

interface ComparisonTableProps {
  products: ProductModel[];
  selectedColors: Record<string, ColorwayId>;
  onAddToCart: (productId: string, colorway: ColorwayId) => void;
}

export const ComparisonTable: React.FC<ComparisonTableProps> = ({
  products,
  selectedColors,
  onAddToCart,
}) => {
  return (
    <section id="compare" className="py-10 sm:py-16">
      <div className="max-w-[1320px] mx-auto px-4 sm:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 mb-6 sm:mb-8">
          <h2
            className="nv-section-title font-serif-editorial font-normal text-[var(--nv-ink)]"
            style={{ textWrap: 'balance' }}
          >
            Compare every model side by side
          </h2>
          <p className="text-base sm:text-sm text-[var(--nv-muted)]">
            All four headphones include USB-C lossless audio and a 30-day home trial.
          </p>
        </div>

        <div data-explain="comparison-table">
          {/* Mobile: Stacked Model Comparison Cards (zero horizontal overflow) */}
          <div className="md:hidden space-y-4">
            {products.map((product) => {
              const activeColor = selectedColors[product.id] ?? product.defaultColorway;
              const colorName = COLORWAYS[activeColor]?.name ?? 'Midnight';
              return (
                <article
                  key={product.id}
                  className={`rounded-2xl border p-5 space-y-4 ${
                    product.recommended
                      ? 'bg-[var(--nv-surface)] border-[var(--nv-accent)]'
                      : 'bg-[var(--nv-elevated)] border-[var(--nv-border)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      {product.recommended && (
                        <p className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--nv-accent)] mb-1">
                          <CheckIcon className="w-3.5 h-3.5" />
                          Best for most people
                        </p>
                      )}
                      <h3 className="text-lg font-semibold text-[var(--nv-ink)]">
                        {product.name}
                      </h3>
                      <p className="text-xs text-[var(--nv-muted)]">Finish: {colorName}</p>
                    </div>
                    <div className="text-right tabular-nums">
                      <p className="text-lg font-semibold text-[var(--nv-ink)]">
                        {formatCurrency(product.price)}
                      </p>
                      {product.wasPrice && (
                        <p className="text-xs line-through text-[var(--nv-muted)]">
                          {formatCurrency(product.wasPrice)}
                        </p>
                      )}
                    </div>
                  </div>

                  <dl className="divide-y divide-[var(--nv-border)] text-sm border-y border-[var(--nv-border)]">
                    <div className="py-2.5 flex items-center justify-between gap-3">
                      <dt className="text-[var(--nv-muted)]">Battery life</dt>
                      <dd className="font-medium tabular-nums">{product.batteryHours}</dd>
                    </div>
                    <div className="py-2.5 flex items-center justify-between gap-3">
                      <dt className="text-[var(--nv-muted)]">Noise cancelling</dt>
                      <dd className="font-medium tabular-nums">{product.ancSpec}</dd>
                    </div>
                    <div className="py-2.5 flex items-center justify-between gap-3">
                      <dt className="text-[var(--nv-muted)]">Weight</dt>
                      <dd className="font-medium tabular-nums">{product.weightGrams}</dd>
                    </div>
                    <div className="py-2.5 flex items-center justify-between gap-3">
                      <dt className="text-[var(--nv-muted)]">Drivers</dt>
                      <dd className="font-medium">{product.driverSpec}</dd>
                    </div>
                  </dl>

                  <button
                    type="button"
                    onClick={() => onAddToCart(product.id, activeColor)}
                    className="w-full min-h-[48px] px-5 py-3 rounded-full bg-[var(--nv-ink)] text-[var(--nv-paper)] text-base font-medium hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    Add to cart
                  </button>
                </article>
              );
            })}
          </div>

          {/* Tablet / Desktop: Sticky First Column + Horizontal Scroll Inside Container */}
          <div className="hidden md:block rounded-3xl border border-[var(--nv-border)] bg-[var(--nv-elevated)] overflow-x-auto">
            <table className="w-full min-w-[680px] text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--nv-border)]">
                  <th
                    scope="col"
                    className="sticky left-0 z-10 bg-[var(--nv-elevated)] py-5 px-6 text-xs font-medium text-[var(--nv-muted)] w-[18%] border-r border-[var(--nv-border)]"
                  >
                    Specification
                  </th>
                  {products.map((product) => (
                    <th
                      key={product.id}
                      scope="col"
                      className={`py-5 px-5 align-bottom w-[20.5%] ${
                        product.recommended
                          ? 'bg-[var(--nv-surface)] border-x border-[var(--nv-border)]'
                          : ''
                      }`}
                    >
                      {product.recommended && (
                        <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--nv-accent)] mb-1.5">
                          <CheckIcon className="w-3.5 h-3.5" />
                          Best for most people
                        </p>
                      )}
                      <div className="text-base font-semibold text-[var(--nv-ink)]">
                        {product.name}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--nv-border)] text-sm">
                <tr>
                  <th
                    scope="row"
                    className="sticky left-0 z-10 bg-[var(--nv-elevated)] py-4 px-6 font-medium text-[var(--nv-muted)] border-r border-[var(--nv-border)]"
                  >
                    Battery life
                  </th>
                  {products.map((p) => (
                    <td
                      key={p.id}
                      className={`py-4 px-5 tabular-nums ${
                        p.recommended ? 'bg-[var(--nv-surface)] border-x border-[var(--nv-border)]' : ''
                      }`}
                    >
                      {p.batteryHours}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th
                    scope="row"
                    className="sticky left-0 z-10 bg-[var(--nv-elevated)] py-4 px-6 font-medium text-[var(--nv-muted)] border-r border-[var(--nv-border)]"
                  >
                    Noise cancelling
                  </th>
                  {products.map((p) => (
                    <td
                      key={p.id}
                      className={`py-4 px-5 tabular-nums ${
                        p.recommended ? 'bg-[var(--nv-surface)] border-x border-[var(--nv-border)]' : ''
                      }`}
                    >
                      {p.ancSpec}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th
                    scope="row"
                    className="sticky left-0 z-10 bg-[var(--nv-elevated)] py-4 px-6 font-medium text-[var(--nv-muted)] border-r border-[var(--nv-border)]"
                  >
                    Weight
                  </th>
                  {products.map((p) => (
                    <td
                      key={p.id}
                      className={`py-4 px-5 tabular-nums ${
                        p.recommended ? 'bg-[var(--nv-surface)] border-x border-[var(--nv-border)]' : ''
                      }`}
                    >
                      {p.weightGrams}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th
                    scope="row"
                    className="sticky left-0 z-10 bg-[var(--nv-elevated)] py-4 px-6 font-medium text-[var(--nv-muted)] border-r border-[var(--nv-border)]"
                  >
                    Driver architecture
                  </th>
                  {products.map((p) => (
                    <td
                      key={p.id}
                      className={`py-4 px-5 ${
                        p.recommended ? 'bg-[var(--nv-surface)] border-x border-[var(--nv-border)]' : ''
                      }`}
                    >
                      {p.driverSpec}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th
                    scope="row"
                    className="sticky left-0 z-10 bg-[var(--nv-elevated)] py-4 px-6 font-medium text-[var(--nv-muted)] border-r border-[var(--nv-border)]"
                  >
                    Price
                  </th>
                  {products.map((p) => (
                    <td
                      key={p.id}
                      className={`py-4 px-5 font-semibold tabular-nums ${
                        p.recommended ? 'bg-[var(--nv-surface)] border-x border-[var(--nv-border)]' : ''
                      }`}
                    >
                      {formatCurrency(p.price)}
                      {p.wasPrice && (
                        <span className="ml-2 text-xs font-normal line-through text-[var(--nv-muted)]">
                          {formatCurrency(p.wasPrice)}
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th
                    scope="row"
                    className="sticky left-0 z-10 bg-[var(--nv-elevated)] py-5 px-6 font-medium text-[var(--nv-muted)] border-r border-[var(--nv-border)]"
                  >
                    Purchase
                  </th>
                  {products.map((p) => {
                    const activeColor = selectedColors[p.id] ?? p.defaultColorway;
                    return (
                      <td
                        key={p.id}
                        className={`py-5 px-5 ${
                          p.recommended ? 'bg-[var(--nv-surface)] border-x border-[var(--nv-border)]' : ''
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onAddToCart(p.id, activeColor)}
                          className="w-full min-h-[44px] py-2.5 px-4 rounded-full bg-[var(--nv-ink)] text-[var(--nv-paper)] text-xs font-medium hover:opacity-90 transition-opacity whitespace-nowrap cursor-pointer"
                        >
                          Add to cart
                        </button>
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
};
