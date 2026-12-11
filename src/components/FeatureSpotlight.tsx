import React, { useState } from 'react';
import { BRAND_NAME } from '../data/catalog';
import { HeadphoneSvg } from './HeadphoneSvg';

export const FeatureSpotlight: React.FC = () => {
  const [ancEnabled, setAncEnabled] = useState(true);

  return (
    <section id="about" className="py-10 sm:py-16">
      <div className="max-w-[1320px] mx-auto px-4 sm:px-8 space-y-10 sm:space-y-16">
        {/* Block 1: Interactive Noise Cancelling Spotlight */}
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch rounded-3xl bg-[var(--nv-surface)] border border-[var(--nv-border)] overflow-hidden">
          <div
            className="lg:col-span-6 p-6 sm:p-12 flex flex-col items-center justify-center relative min-h-[290px] sm:min-h-[340px]"
            style={{ background: 'var(--nv-studio-radial)' }}
          >
            <HeadphoneSvg
              colorway="midnight"
              variantStyle="over-ear"
              ancState={ancEnabled ? 'active' : 'off'}
              alt={
                ancEnabled
                  ? `${BRAND_NAME} One showing active -42 dB noise cancellation barrier`
                  : `${BRAND_NAME} One with active noise cancellation turned off`
              }
              className="w-full max-w-[300px] sm:max-w-[330px] aspect-[9/8]"
            />

            {/* Acoustic readout bar */}
            <div className="mt-4 w-full max-w-[340px] flex items-center justify-between text-xs border-t border-[var(--nv-border)] pt-3">
              <span className="text-[var(--nv-muted)]">
                {ancEnabled ? 'Cabin & street attenuation' : 'Natural ambient pass-through'}
              </span>
              <span
                className="font-semibold tabular-nums text-[var(--nv-ink)]"
                data-testid="anc-readout"
              >
                {ancEnabled ? '-42 dB isolated' : '0 dB transparency'}
              </span>
            </div>
          </div>

          <div className="lg:col-span-6 p-6 sm:p-12 lg:p-14 flex flex-col justify-center gap-5 sm:gap-6">
            <h2
              className="nv-section-title font-serif-editorial font-normal text-[var(--nv-ink)]"
              style={{ textWrap: 'balance' }}
            >
              Adaptive silence without cabin pressure
            </h2>

            <p className="text-base leading-relaxed text-[var(--nv-muted)] max-w-[46ch]">
              Six external and internal microphones sample ambient sound 48,000 times per second, cancelling low-frequency engine hum and café chatter while preserving vocal clarity and natural room air.
            </p>

            {/* Interactive ANC Toggle (44px+ buttons, 8px gap) */}
            <div className="pt-1 flex flex-wrap items-center gap-3">
              <div
                data-explain="anc-toggle"
                className="inline-flex flex-wrap sm:flex-nowrap items-center gap-2 p-1 rounded-full bg-[var(--nv-paper)] border border-[var(--nv-border)]"
                role="group"
                aria-label="Preview active noise cancelling"
              >
                <button
                  type="button"
                  onClick={() => setAncEnabled(true)}
                  aria-pressed={ancEnabled}
                  className={`min-h-[44px] px-4 py-2 rounded-full text-sm sm:text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    ancEnabled
                      ? 'bg-[var(--nv-accent)] text-[var(--nv-accent-ink)]'
                      : 'text-[var(--nv-muted)] hover:text-[var(--nv-ink)]'
                  }`}
                >
                  ANC On (-42 dB)
                </button>
                <button
                  type="button"
                  onClick={() => setAncEnabled(false)}
                  aria-pressed={!ancEnabled}
                  className={`min-h-[44px] px-4 py-2 rounded-full text-sm sm:text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    !ancEnabled
                      ? 'bg-[var(--nv-ink)] text-[var(--nv-paper)]'
                      : 'text-[var(--nv-muted)] hover:text-[var(--nv-ink)]'
                  }`}
                >
                  ANC Off (Transparency)
                </button>
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-6 pt-4 border-t border-[var(--nv-border)]">
              <div>
                <dt className="text-xs text-[var(--nv-muted)]">Sampling rate</dt>
                <dd className="text-lg font-semibold tabular-nums text-[var(--nv-ink)] mt-0.5">
                  48 kHz real-time
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--nv-muted)]">Wind-noise floor</dt>
                <dd className="text-lg font-semibold tabular-nums text-[var(--nv-ink)] mt-0.5">
                  3.2 dB reduction
                </dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Block 2: Comfort & Materials Spotlight */}
        <div
          id="learn"
          className="grid grid-cols-1 lg:grid-cols-12 items-stretch rounded-3xl bg-[var(--nv-elevated)] border border-[var(--nv-border)] overflow-hidden"
        >
          <div className="lg:col-span-6 p-6 sm:p-12 lg:p-14 flex flex-col justify-center gap-5 sm:gap-6 order-2 lg:order-1">
            <h2
              className="nv-section-title font-serif-editorial font-normal text-[var(--nv-ink)]"
              style={{ textWrap: 'balance' }}
            >
              Balanced for eight-hour sessions
            </h2>

            <p className="text-base leading-relaxed text-[var(--nv-muted)] max-w-[46ch]">
              A cast magnesium yoke distributes 250 grams across a wide 28mm crown pad, eliminating temple pinch. Magnetic memory-foam cushions snap off cleanly and remain user-replaceable for years.
            </p>

            <dl className="grid grid-cols-3 gap-4 pt-4 border-t border-[var(--nv-border)]">
              <div>
                <dt className="text-xs text-[var(--nv-muted)]">Total mass</dt>
                <dd className="text-lg font-semibold tabular-nums text-[var(--nv-ink)] mt-0.5">
                  250 g
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--nv-muted)]">Clamp force</dt>
                <dd className="text-lg font-semibold tabular-nums text-[var(--nv-ink)] mt-0.5">
                  3.8 N
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--nv-muted)]">Cushion depth</dt>
                <dd className="text-lg font-semibold tabular-nums text-[var(--nv-ink)] mt-0.5">
                  24 mm
                </dd>
              </div>
            </dl>
          </div>

          <div
            className="lg:col-span-6 p-6 sm:p-12 flex items-center justify-center min-h-[280px] sm:min-h-[320px] order-1 lg:order-2 lg:border-l border-b lg:border-b-0 border-[var(--nv-border)]"
            style={{ background: 'var(--nv-studio-radial)' }}
          >
            <HeadphoneSvg
              colorway="stone"
              variantStyle="studio"
              alt={`${BRAND_NAME} Studio in Stone finish highlighting memory-foam cushions and magnesium yoke`}
              className="w-full max-w-[300px] sm:max-w-[330px] aspect-[9/8]"
            />
          </div>
        </div>
      </div>
    </section>
  );
};
