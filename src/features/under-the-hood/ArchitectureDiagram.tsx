import React, { useEffect, useState } from 'react';

type FlowId = 'add-to-cart' | 'checkout';

interface StepSpec {
  id: string;
  label: string;
  activeNodeIndex: number;
  detail: string;
}

const FLOWS: Record<FlowId, { title: string; steps: StepSpec[] }> = {
  'add-to-cart': {
    title: 'Add to cart flow',
    steps: [
      {
        id: 'c1',
        label: '1. React UI',
        activeNodeIndex: 0,
        detail: 'Visitor picks a colorway swatch and clicks Add to cart.',
      },
      {
        id: 'c2',
        label: '2. State & Auth check',
        activeNodeIndex: 1,
        detail: 'Guests persist to localStorage (orbia_cart_v1); signed-in users POST /api/cart/items with CSRF header.',
      },
      {
        id: 'c3',
        label: '3. Stock check',
        activeNodeIndex: 2,
        detail: 'Express + Zod validates productId, colorway, and verifies stock in SQLite variants table.',
      },
      {
        id: 'c4',
        label: '4. Live UI sync',
        activeNodeIndex: 0,
        detail: 'Bag count, subtotal, and $250 free-shipping progress bar update immediately.',
      },
    ],
  },
  checkout: {
    title: 'Checkout + Stripe webhook flow',
    steps: [
      {
        id: 'k1',
        label: '1. Submit checkout',
        activeNodeIndex: 0,
        detail: 'Visitor enters shipping details under "Test mode, no real payments" and submits.',
      },
      {
        id: 'k2',
        label: '2. Zod + CSRF guard',
        activeNodeIndex: 1,
        detail: 'Express verifies Origin / X-Requested-With, rate limit, and checkoutSchema.',
      },
      {
        id: 'k3',
        label: '3. Atomic SQLite TX',
        activeNodeIndex: 2,
        detail: 'BEGIN IMMEDIATE locks writes, checks stock >= qty, decrements variants, and inserts PENDING order.',
      },
      {
        id: 'k4',
        label: '4. Stripe Test Session',
        activeNodeIndex: 3,
        detail: 'Creates Stripe Test Mode checkout session (or deterministic simulated test session).',
      },
      {
        id: 'k5',
        label: '5. Webhook -> PAID',
        activeNodeIndex: 4,
        detail: 'POST /api/webhooks/stripe verifies payload and idempotently marks the order PAID.',
      },
    ],
  },
};

const NODES = [
  { title: 'Client', sub: 'React + Tailwind' },
  { title: 'Server', sub: 'Express + Zod' },
  { title: 'Database', sub: 'SQLite TX' },
  { title: 'Stripe', sub: 'Test Mode' },
  { title: 'Webhooks', sub: 'Order PAID' },
];

export const ArchitectureDiagram: React.FC = () => {
  const [flowId, setFlowId] = useState<FlowId>('checkout');
  const [stepIdx, setStepIdx] = useState(0);
  const [playing, setPlaying] = useState(false);

  const flow = FLOWS[flowId];
  const currentStep = flow.steps[stepIdx] ?? flow.steps[0];

  useEffect(() => {
    if (!playing) return;
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const intervalMs = reducedMotion ? 1600 : 1150;

    const timer = window.setInterval(() => {
      setStepIdx((prev) => {
        if (prev + 1 >= flow.steps.length) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [playing, flow.steps.length]);

  const selectFlow = (next: FlowId) => {
    setPlaying(false);
    setFlowId(next);
    setStepIdx(0);
  };

  return (
    <div
      className="rounded-3xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-6 sm:p-8 space-y-6"
      data-testid="architecture-diagram"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-serif-editorial text-2xl sm:text-3xl font-normal text-[var(--nv-ink)]">
            Interactive request architecture
          </h2>
          <p className="text-sm text-[var(--nv-muted)] mt-1">
            Step through how requests travel across the client, Express API, SQLite transactions, and Stripe test webhooks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 rounded-full bg-[var(--nv-paper)] border border-[var(--nv-border)]">
            <button
              type="button"
              onClick={() => selectFlow('add-to-cart')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium cursor-pointer ${
                flowId === 'add-to-cart'
                  ? 'bg-[var(--nv-ink)] text-[var(--nv-paper)]'
                  : 'text-[var(--nv-muted)] hover:text-[var(--nv-ink)]'
              }`}
            >
              Add to cart
            </button>
            <button
              type="button"
              onClick={() => selectFlow('checkout')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium cursor-pointer ${
                flowId === 'checkout'
                  ? 'bg-[var(--nv-ink)] text-[var(--nv-paper)]'
                  : 'text-[var(--nv-muted)] hover:text-[var(--nv-ink)]'
              }`}
            >
              Checkout
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              if (stepIdx >= flow.steps.length - 1) setStepIdx(0);
              setPlaying((p) => !p);
            }}
            data-testid="arch-play-btn"
            className="px-4 py-2 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-xs font-medium hover:bg-[var(--nv-accent-hover)] cursor-pointer"
          >
            {playing ? 'Pause' : 'Play flow'}
          </button>

          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setStepIdx((prev) => (prev + 1) % flow.steps.length);
            }}
            data-testid="arch-step-btn"
            className="px-3.5 py-2 rounded-full border border-[var(--nv-border-strong)] text-xs font-medium hover:bg-[var(--nv-elevated)] cursor-pointer"
          >
            Next step
          </button>
        </div>
      </div>

      {/* Inline SVG Node Graph */}
      <div className="rounded-2xl bg-[var(--nv-paper)] border border-[var(--nv-border)] p-4 overflow-x-auto">
        <svg
          viewBox="0 0 920 140"
          role="img"
          aria-label={`Architecture diagram showing ${flow.title}: ${currentStep.label}`}
          className="w-full min-w-[660px] h-auto"
        >
          {NODES.map((node, idx) => {
            const x = 20 + idx * 182;
            const isActive = currentStep.activeNodeIndex === idx;
            const isAvailable = flowId === 'checkout' || idx <= 2;

            return (
              <g key={node.title} opacity={isAvailable ? 1 : 0.35}>
                {idx < NODES.length - 1 && (
                  <line
                    x1={x + 148}
                    y1={70}
                    x2={x + 182}
                    y2={70}
                    stroke={isActive ? 'var(--nv-accent)' : 'var(--nv-border-strong)'}
                    strokeWidth={isActive ? 2.5 : 1.5}
                    strokeDasharray={isActive ? 'none' : '4 4'}
                  />
                )}
                <rect
                  x={x}
                  y={28}
                  width={148}
                  height={84}
                  rx={16}
                  fill={isActive ? 'var(--nv-accent)' : 'var(--nv-elevated)'}
                  stroke={isActive ? 'var(--nv-accent)' : 'var(--nv-border-strong)'}
                  strokeWidth={isActive ? 2 : 1.2}
                />
                <text
                  x={x + 74}
                  y={64}
                  textAnchor="middle"
                  fontSize="14"
                  fontWeight="600"
                  fill={isActive ? 'var(--nv-accent-ink)' : 'var(--nv-ink)'}
                >
                  {node.title}
                </text>
                <text
                  x={x + 74}
                  y={86}
                  textAnchor="middle"
                  fontSize="11"
                  fill={isActive ? 'var(--nv-accent-ink)' : 'var(--nv-muted)'}
                >
                  {node.sub}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Step Selector Pills & Annotation */}
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {flow.steps.map((step, idx) => (
            <button
              key={step.id}
              type="button"
              onClick={() => {
                setPlaying(false);
                setStepIdx(idx);
              }}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                idx === stepIdx
                  ? 'bg-[var(--nv-ink)] text-[var(--nv-paper)] border-transparent'
                  : 'bg-[var(--nv-paper)] text-[var(--nv-muted)] border-[var(--nv-border)] hover:text-[var(--nv-ink)]'
              }`}
            >
              {step.label}
            </button>
          ))}
        </div>

        <p
          className="text-sm text-[var(--nv-ink)] bg-[var(--nv-elevated)] border border-[var(--nv-border)] rounded-xl px-4 py-3"
          data-testid="arch-step-detail"
        >
          {currentStep.detail}
        </p>
      </div>
    </div>
  );
};
