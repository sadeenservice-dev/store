import React from 'react';
import { BatteryIcon, FeatherComfortIcon, ShippingBoxIcon, SoundWaveIcon } from './Icons';

const BENEFITS = [
  {
    id: 'sound',
    icon: SoundWaveIcon,
    title: '40mm beryllium drivers',
    detail: '10 Hz–40 kHz wide-band acoustic tuning with zero artificial bass bloom.',
  },
  {
    id: 'comfort',
    icon: FeatherComfortIcon,
    title: '250 g balanced frame',
    detail: 'Breathable memory foam distributes clamp force evenly all day.',
  },
  {
    id: 'battery',
    icon: BatteryIcon,
    title: '40-hour battery',
    detail: 'A 10-minute USB-C fast charge adds 5 hours of wireless playback.',
  },
  {
    id: 'shipping',
    icon: ShippingBoxIcon,
    title: 'Free shipping over $250',
    detail: 'Tracked 2-day delivery with a 30-day home trial and 2-year warranty.',
  },
];

export const BenefitsStrip: React.FC = () => {
  return (
    <section aria-label="Key specifications and guarantees" className="py-6 sm:py-8">
      <div className="max-w-[1320px] mx-auto px-4 sm:px-8">
        <div
          data-explain="benefits-strip"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 sm:gap-8 py-7 border-y border-[var(--nv-border)]"
        >
          {BENEFITS.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.id} className="flex items-start gap-3.5">
                <div className="pt-0.5 shrink-0 text-[var(--nv-ink)]">
                  <Icon className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-[var(--nv-ink)]">{item.title}</h2>
                  <p className="text-[13px] leading-relaxed text-[var(--nv-muted)] mt-1">
                    {item.detail}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
