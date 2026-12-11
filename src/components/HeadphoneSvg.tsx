import React, { useId, useState, useEffect } from 'react';
import { BRAND_MONOGRAM, BRAND_NAME, COLORWAYS, ColorwayId } from '../data/catalog';

interface HeadphoneSvgProps {
  colorway: ColorwayId;
  variantStyle?: 'over-ear' | 'studio' | 'slim' | 'open-back';
  alt: string;
  className?: string;
  ancState?: 'active' | 'off' | null;
  heroAngle?: boolean;
  explodeProgress?: number; // 0 = assembled studio shot, 1 = acoustic layers separated on scroll
}

export const HeadphoneSvg: React.FC<HeadphoneSvgProps> = ({
  colorway,
  variantStyle = 'over-ear',
  alt,
  className = '',
  ancState = null,
  heroAngle = false,
  explodeProgress = 0,
}) => {
  const uid = useId().replace(/:/g, '');
  const colorwayMeta = COLORWAYS[colorway] ?? COLORWAYS.midnight;
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => setReady(true));
    return () => window.cancelAnimationFrame(id);
  }, []);

  const isStudio = variantStyle === 'studio';
  const isSlim = variantStyle === 'slim';
  const isOpenBack = variantStyle === 'open-back';

  const cupRx = isSlim ? 32 : isStudio ? 39 : 36;
  const cupRy = isSlim ? 50 : isStudio ? 53 : 54;
  const headbandStroke = isSlim ? 13 : isStudio ? 18 : 16;

  // Clamped 0..1 scroll separation math for signature hero moment
  const p = Math.max(0, Math.min(1, explodeProgress));
  const crownLift = -14 * p;
  const shellOutward = 24 * p;
  const cushionInward = 10 * p;
  const driverOpacity = Math.min(1, p * 1.45);
  const heroTilt = heroAngle ? -4 - 6 * p : 0;

  return (
    <div
      className={`relative select-none ${colorwayMeta.cssClass} ${className}`}
      role="img"
      aria-label={alt}
      data-explode-progress={p.toFixed(2)}
    >
      {!ready && (
        <div
          aria-hidden="true"
          className="nv-skeleton absolute inset-4 rounded-2xl bg-[var(--nv-border)]"
        />
      )}

      <svg
        width="360"
        height="320"
        viewBox="0 0 360 320"
        className={`w-full h-full transition-opacity duration-300 ${
          ready ? 'opacity-100' : 'opacity-0'
        }`}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <radialGradient id={`${uid}-floor`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(14, 16, 15, 0.28)" />
            <stop offset="55%" stopColor="rgba(14, 16, 15, 0.11)" />
            <stop offset="100%" stopColor="rgba(14, 16, 15, 0)" />
          </radialGradient>

          <linearGradient id={`${uid}-shell`} x1="15%" y1="10%" x2="88%" y2="90%">
            <stop offset="0%" stopColor="var(--hp-highlight)" />
            <stop offset="35%" stopColor="var(--hp-shell)" />
            <stop offset="100%" stopColor="var(--hp-shell-deep)" />
          </linearGradient>

          <linearGradient id={`${uid}-metal`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--hp-metal-light)" />
            <stop offset="52%" stopColor="var(--hp-metal)" />
            <stop offset="100%" stopColor="var(--hp-shell-deep)" />
          </linearGradient>

          <linearGradient id={`${uid}-cushion`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--hp-cushion-rim)" />
            <stop offset="60%" stopColor="var(--hp-cushion)" />
            <stop offset="100%" stopColor="var(--hp-shell-deep)" />
          </linearGradient>

          <linearGradient id={`${uid}-crown`} x1="50%" y1="0%" x2="50%" y2="100%">
            <stop offset="0%" stopColor="var(--hp-highlight)" />
            <stop offset="55%" stopColor="var(--hp-shell)" />
            <stop offset="100%" stopColor="var(--hp-shell-deep)" />
          </linearGradient>

          <linearGradient id={`${uid}-rim`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="rgba(255,255,255,0.42)" />
            <stop offset="50%" stopColor="rgba(255,255,255,0.08)" />
            <stop offset="100%" stopColor="rgba(255,255,255,0)" />
          </linearGradient>

          <filter id={`${uid}-softshadow`} x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="10" stdDeviation="10" floodColor="#0F1110" floodOpacity="0.16" />
          </filter>
        </defs>

        {/* ANC Spotlight Wave Visuals */}
        {ancState === 'off' && (
          <g opacity="0.55" stroke="var(--nv-muted)" strokeWidth="1.4" strokeDasharray="4 4">
            <path d="M52 145 Q30 186 52 227" />
            <path d="M34 128 Q6 186 34 244" />
            <path d="M308 145 Q330 186 308 227" />
            <path d="M326 128 Q354 186 326 244" />
          </g>
        )}

        {ancState === 'active' && (
          <g>
            <g opacity="0.28" stroke="var(--nv-muted)" strokeWidth="1.2" strokeDasharray="3 4">
              <path d="M36 135 Q14 186 36 237" />
              <path d="M324 135 Q346 186 324 237" />
            </g>
            <g stroke="var(--nv-accent)" strokeWidth="2" strokeLinecap="round" opacity="0.88">
              <path d="M62 140 Q48 186 62 232" />
              <path d="M298 140 Q312 186 298 232" />
            </g>
            <ellipse
              cx="180"
              cy="182"
              rx="102"
              ry="78"
              stroke="var(--nv-accent)"
              strokeOpacity="0.22"
              strokeWidth="1.2"
              strokeDasharray="2 6"
            />
          </g>
        )}

        {/* Main Headphone Assembly */}
        <g
          transform={heroAngle ? `rotate(${heroTilt} 180 165) translate(0, 4)` : undefined}
          filter={`url(#${uid}-softshadow)`}
        >
          {/* Studio Floor Shadow */}
          <ellipse
            cx="180"
            cy="276"
            rx={116 + 14 * p}
            ry="17"
            fill={`url(#${uid}-floor)`}
          />

          {/* Crown / Headband Arch (lifts slightly on scroll) */}
          <g transform={`translate(0, ${crownLift})`}>
            <path
              d="M84 152 C84 68, 276 68, 276 152"
              stroke="var(--hp-cushion)"
              strokeWidth={headbandStroke + 4}
              strokeLinecap="round"
            />
            <path
              d="M82 154 C82 62, 278 62, 278 154"
              stroke={`url(#${uid}-crown)`}
              strokeWidth={headbandStroke}
              strokeLinecap="round"
            />
            <path
              d="M108 106 C138 72, 222 72, 252 106"
              stroke={`url(#${uid}-rim)`}
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            <path
              d="M126 91 C154 74, 206 74, 234 91"
              stroke="rgba(255,255,255,0.22)"
              strokeWidth="1"
              strokeDasharray="2 3"
              strokeLinecap="round"
            />
          </g>

          {/* Left Telescopic Slider & Yoke */}
          <g transform={`translate(${-shellOutward * 0.45}, ${crownLift * 0.4})`}>
            <rect x="75" y="136" width="11" height="34" rx="4" fill={`url(#${uid}-metal)`} />
            <line x1="78" y1="145" x2="83" y2="145" stroke="rgba(255,255,255,0.28)" strokeWidth="1" />
            <line x1="78" y1="151" x2="83" y2="151" stroke="rgba(255,255,255,0.28)" strokeWidth="1" />
            <line x1="78" y1="157" x2="83" y2="157" stroke="rgba(255,255,255,0.28)" strokeWidth="1" />
            <path
              d="M80 168 L74 198 C72 204 75 208 82 208"
              stroke={`url(#${uid}-metal)`}
              strokeWidth="6.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="80" cy="170" r="3.5" fill="var(--hp-metal-light)" />
          </g>

          {/* Right Telescopic Slider & Yoke */}
          <g transform={`translate(${shellOutward * 0.45}, ${crownLift * 0.4})`}>
            <rect x="274" y="136" width="11" height="34" rx="4" fill={`url(#${uid}-metal)`} />
            <line x1="277" y1="145" x2="282" y2="145" stroke="rgba(255,255,255,0.28)" strokeWidth="1" />
            <line x1="277" y1="151" x2="282" y2="151" stroke="rgba(255,255,255,0.28)" strokeWidth="1" />
            <line x1="277" y1="157" x2="282" y2="157" stroke="rgba(255,255,255,0.28)" strokeWidth="1" />
            <path
              d="M280 168 L286 198 C288 204 285 208 278 208"
              stroke={`url(#${uid}-metal)`}
              strokeWidth="6.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="280" cy="170" r="3.5" fill="var(--hp-metal-light)" />
          </g>

          {/* Left Ear Cup Assembly (splits into Cushion, Beryllium Driver Core, and Outer Shell on scroll) */}
          <g transform="translate(106, 206) rotate(-7)">
            {/* Memory foam cushion */}
            <g transform={`translate(${cushionInward}, 0)`}>
              <ellipse cx="14" cy="0" rx={cupRx - 3} ry={cupRy} fill={`url(#${uid}-cushion)`} />
              <ellipse
                cx="18"
                cy="0"
                rx={cupRx - 14}
                ry={cupRy - 13}
                fill="var(--hp-shell-deep)"
                opacity="0.72"
              />
            </g>

            {/* Exposed 40mm Acoustic Driver Core (revealed during scroll separation) */}
            {p > 0.02 && (
              <g opacity={driverOpacity} transform={`translate(${-shellOutward * 0.2}, 0)`}>
                <ellipse
                  cx="2"
                  cy="0"
                  rx={cupRx - 8}
                  ry={cupRy - 12}
                  fill="var(--hp-metal)"
                  stroke="var(--nv-accent)"
                  strokeWidth="1.5"
                />
                <ellipse
                  cx="2"
                  cy="0"
                  rx={cupRx - 17}
                  ry={cupRy - 25}
                  fill="var(--hp-shell-deep)"
                  stroke="var(--hp-metal-light)"
                  strokeWidth="1"
                />
                <circle cx="2" cy="0" r="7" fill="var(--nv-accent)" opacity="0.85" />
              </g>
            )}

            {/* Outer sculpted cup shell */}
            <g transform={`translate(${-shellOutward}, 0)`}>
              <ellipse
                cx="-4"
                cy="0"
                rx={cupRx}
                ry={cupRy - 2}
                fill={`url(#${uid}-shell)`}
                stroke="rgba(255,255,255,0.16)"
                strokeWidth="1.2"
              />
              <ellipse
                cx="-7"
                cy="0"
                rx={cupRx - 9}
                ry={cupRy - 12}
                stroke="var(--hp-highlight)"
                strokeOpacity="0.45"
                strokeWidth="1.4"
              />
              {isOpenBack && (
                <g opacity="0.42" stroke="var(--hp-shell-deep)" strokeWidth="1.3">
                  <line x1="-22" y1="-26" x2="8" y2="-26" />
                  <line x1="-25" y1="-16" x2="11" y2="-16" />
                  <line x1="-27" y1="-6" x2="13" y2="-6" />
                  <line x1="-27" y1="4" x2="13" y2="4" />
                  <line x1="-25" y1="14" x2="11" y2="14" />
                  <line x1="-22" y1="24" x2="8" y2="24" />
                </g>
              )}
              {isStudio && (
                <circle
                  cx="-8"
                  cy="0"
                  r="13"
                  fill={`url(#${uid}-metal)`}
                  stroke="rgba(255,255,255,0.28)"
                  strokeWidth="1"
                />
              )}
              <rect x="-18" y="31" width="6" height="2" rx="1" fill="var(--hp-metal-light)" opacity="0.7" />
              <path
                d="M-24 -26 C-28 -10, -28 10, -24 24"
                stroke="rgba(255,255,255,0.34)"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </g>
          </g>

          {/* Right Ear Cup Assembly */}
          <g transform="translate(254, 206) rotate(7)">
            {/* Memory foam cushion */}
            <g transform={`translate(${-cushionInward}, 0)`}>
              <ellipse cx="-14" cy="0" rx={cupRx - 3} ry={cupRy} fill={`url(#${uid}-cushion)`} />
              <ellipse
                cx="-18"
                cy="0"
                rx={cupRx - 14}
                ry={cupRy - 13}
                fill="var(--hp-shell-deep)"
                opacity="0.72"
              />
            </g>

            {/* Exposed 40mm Acoustic Driver Core */}
            {p > 0.02 && (
              <g opacity={driverOpacity} transform={`translate(${shellOutward * 0.2}, 0)`}>
                <ellipse
                  cx="-2"
                  cy="0"
                  rx={cupRx - 8}
                  ry={cupRy - 12}
                  fill="var(--hp-metal)"
                  stroke="var(--nv-accent)"
                  strokeWidth="1.5"
                />
                <ellipse
                  cx="-2"
                  cy="0"
                  rx={cupRx - 17}
                  ry={cupRy - 25}
                  fill="var(--hp-shell-deep)"
                  stroke="var(--hp-metal-light)"
                  strokeWidth="1"
                />
                <circle cx="-2" cy="0" r="7" fill="var(--nv-accent)" opacity="0.85" />
              </g>
            )}

            {/* Outer sculpted cup shell */}
            <g transform={`translate(${shellOutward}, 0)`}>
              <ellipse
                cx="4"
                cy="0"
                rx={cupRx}
                ry={cupRy - 2}
                fill={`url(#${uid}-shell)`}
                stroke="rgba(255,255,255,0.16)"
                strokeWidth="1.2"
              />
              <ellipse
                cx="7"
                cy="0"
                rx={cupRx - 9}
                ry={cupRy - 12}
                stroke="var(--hp-highlight)"
                strokeOpacity="0.45"
                strokeWidth="1.4"
              />
              {isOpenBack && (
                <g opacity="0.42" stroke="var(--hp-shell-deep)" strokeWidth="1.3">
                  <line x1="-8" y1="-26" x2="22" y2="-26" />
                  <line x1="-11" y1="-16" x2="25" y2="-16" />
                  <line x1="-13" y1="-6" x2="27" y2="-6" />
                  <line x1="-13" y1="4" x2="27" y2="4" />
                  <line x1="-11" y1="14" x2="25" y2="14" />
                  <line x1="-8" y1="24" x2="22" y2="24" />
                </g>
              )}
              {isStudio && (
                <circle
                  cx="8"
                  cy="0"
                  r="13"
                  fill={`url(#${uid}-metal)`}
                  stroke="rgba(255,255,255,0.28)"
                  strokeWidth="1"
                />
              )}
              <rect x="26" y="18" width="4" height="10" rx="2" fill="var(--hp-metal-light)" />
              <circle cx="23" cy="34" r="2.2" fill="var(--hp-metal-light)" />
              <text
                x="7"
                y="3"
                textAnchor="middle"
                fill="var(--hp-highlight)"
                fillOpacity="0.75"
                fontSize="6"
                letterSpacing="1.6"
                fontWeight="600"
              >
                {BRAND_MONOGRAM}
              </text>
            </g>
          </g>
        </g>
      </svg>

      <span className="sr-only">{BRAND_NAME} studio product illustration</span>
    </div>
  );
};
