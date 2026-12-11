import React, { useEffect, useRef, useState } from 'react';
import { CloseIcon } from '../../components/Icons';
import { ApiTraceEntry } from '../../lib/apiTelemetry';
import { ArchitectureDiagram } from '../under-the-hood/ArchitectureDiagram';
import { CodeHighlight } from '../under-the-hood/CodeHighlight';
import {
  ADR_RECORDS,
  IMPROVEMENTS_NEXT,
  SIMPLIFIED_SCOPE,
} from '../under-the-hood/engineeringContent';
import { buildGithubUrl, getCodeSlice } from './codeSnippets';
import { EXPLANATIONS, ExplainEntry } from './explanations';

export type PanelTopView = 'element' | 'architecture' | 'decisions' | 'metrics' | 'request';
export type ElementTab = 'why' | 'how' | 'code' | 'tradeoffs';

interface ExplainPanelProps {
  isOpen: boolean;
  entry: ExplainEntry | null;
  dotNumber: number | null;
  topView: PanelTopView;
  elementTab: ElementTab;
  activeTrace: ApiTraceEntry | null;
  allTraces: ApiTraceEntry[];
  anchorLeft?: boolean;
  tourActive?: boolean;
  onChangeTopView: (view: PanelTopView) => void;
  onChangeElementTab: (tab: ElementTab) => void;
  onSelectExplainId: (id: string) => void;
  onSelectTrace: (trace: ApiTraceEntry) => void;
  onRunLiveProbe: () => Promise<void>;
  probeRunning: boolean;
  onClose: () => void;
}

const BACKEND_IDS = [
  'api-cart-route',
  'db-catalog-query',
  'db-inventory-lock',
  'zod-validation',
];

export const ExplainPanel: React.FC<ExplainPanelProps> = ({
  isOpen,
  entry,
  dotNumber,
  topView,
  elementTab,
  activeTrace,
  allTraces,
  anchorLeft = false,
  tourActive = false,
  onChangeTopView,
  onChangeElementTab,
  onSelectExplainId,
  onSelectTrace,
  onRunLiveProbe,
  probeRunning,
  onClose,
}) => {
  const panelRef = useRef<HTMLElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const [copied, setCopied] = useState(false);
  const touchStartYRef = useRef<number | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    touchStartYRef.current = e.touches[0].clientY;
    setDragOffsetY(0);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (touchStartYRef.current === null || e.touches.length !== 1) return;
    const delta = e.touches[0].clientY - touchStartYRef.current;
    if (delta > 0) {
      setDragOffsetY(Math.min(delta, 240));
    }
  };

  const handleTouchEnd = () => {
    if (dragOffsetY > 72) {
      setDragOffsetY(0);
      touchStartYRef.current = null;
      onClose();
      return;
    }
    setDragOffsetY(0);
    touchStartYRef.current = null;
  };

  useEffect(() => {
    if (!isOpen) return;
    const prevFocus = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }

      if (e.key === 'Tab' && panelRef.current) {
        const focusable = panelRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      if (prevFocus && typeof prevFocus.focus === 'function' && document.contains(prevFocus)) {
        prevFocus.focus();
      }
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    setCopied(false);
  }, [entry?.id, elementTab]);

  if (!isOpen) return null;

  const activeEntry = entry ?? EXPLANATIONS['hero-animation'];
  const prevEntry = EXPLANATIONS[activeEntry.prev];
  const nextEntry = EXPLANATIONS[activeEntry.next];
  const codeSnippet = getCodeSlice(activeEntry.codeFile, activeEntry.codeLines);
  const githubUrl = buildGithubUrl(activeEntry.codeFile, activeEntry.codeLines);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(codeSnippet);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in restricted contexts
    }
  };

  return (
    <div
      data-explain-ui="true"
      className={`fixed inset-x-0 bottom-0 top-0 md:top-[44px] z-[70] pointer-events-none flex items-end md:items-stretch ${
        anchorLeft ? 'md:justify-start' : 'md:justify-end'
      }`}
    >
      {/* Subtle backdrop on mobile so bottom sheet is easy to dismiss */}
      <div
        data-explain-ui="true"
        onClick={onClose}
        aria-hidden="true"
        className="pointer-events-auto fixed inset-0 md:top-[44px] bg-black/35 md:bg-black/20 backdrop-blur-[1px]"
      />

      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={topView === 'element' ? `Explain: ${activeEntry.title}` : 'Engineering inspector'}
        data-explain-ui="true"
        data-testid="explain-panel"
        style={
          dragOffsetY > 0
            ? { transform: `translateY(${dragOffsetY}px)`, transition: 'none' }
            : undefined
        }
        className={`nv-explain-panel-anim pointer-events-auto relative z-10 w-full md:w-[500px] lg:w-[540px] max-h-[90dvh] md:max-h-none md:h-full bg-[var(--nv-elevated)] text-[var(--nv-ink)] shadow-2xl flex flex-col rounded-t-3xl md:rounded-none border-t md:border-t-0 pb-[env(safe-area-inset-bottom)] overflow-hidden ${
          tourActive ? 'pb-[calc(4.25rem+env(safe-area-inset-bottom))] md:pb-16' : ''
        } ${
          anchorLeft
            ? 'md:border-r border-[var(--nv-border-strong)]'
            : 'md:border-l border-[var(--nv-border-strong)]'
        }`}
      >
        {/* Mobile grab handle + swipe-down-to-close header */}
        <div
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          className="touch-none md:touch-auto"
        >
          <div className="md:hidden flex justify-center pt-3 pb-1">
            <span className="w-10 h-1.5 rounded-full bg-[var(--nv-border-strong)]" aria-hidden="true" />
          </div>

          {/* Panel Header */}
          <div className="px-5 sm:px-6 pt-2.5 pb-3 border-b border-[var(--nv-border)] space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 text-[11px] font-medium">
                  {topView === 'element' && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] font-semibold tabular-nums">
                      {dotNumber !== null
                        ? `#${dotNumber}`
                        : activeEntry.kind === 'backend'
                        ? 'Backend'
                        : 'Element'}
                    </span>
                  )}
                  <span className="text-[var(--nv-muted)] truncate">
                    {topView === 'element'
                      ? activeEntry.kind === 'backend'
                        ? 'Invisible server & database boundary'
                        : 'Interactive storefront element'
                      : topView === 'request'
                      ? 'Live API trace payload'
                      : 'ORBIA engineering notes'}
                  </span>
                </div>
                <h2 className="font-serif-editorial text-xl sm:text-2xl font-normal text-[var(--nv-ink)] leading-snug">
                  {topView === 'element'
                    ? activeEntry.title
                    : topView === 'architecture'
                    ? 'Request & transaction architecture'
                    : topView === 'decisions'
                    ? 'Architecture decision log'
                    : topView === 'metrics'
                    ? 'Metrics & verification'
                    : activeTrace
                    ? `${activeTrace.method} ${activeTrace.path}`
                    : 'Live API requests'}
                </h2>
              </div>

              <button
                ref={closeBtnRef}
                type="button"
                onClick={onClose}
                aria-label="Close explanation panel"
                data-testid="explain-panel-close"
                className="w-11 h-11 rounded-full border border-[var(--nv-border)] flex items-center justify-center text-[var(--nv-ink)] hover:bg-[var(--nv-surface)] transition-colors shrink-0 cursor-pointer"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            {/* Panel View Switcher (keeps Architecture, Decision log, Metrics, Request inside this panel) */}
            <div
              className="flex items-center gap-2 overflow-x-auto pb-0.5"
              role="tablist"
              aria-label="Explain inspector views"
            >
              {(
                [
                  { id: 'element', label: 'Element' },
                  { id: 'architecture', label: 'Architecture' },
                  { id: 'decisions', label: 'Decision log' },
                  { id: 'metrics', label: 'Metrics' },
                  { id: 'request', label: activeTrace ? `Request (${activeTrace.status})` : 'Request' },
                ] as Array<{ id: PanelTopView; label: string }>
              ).map((viewItem) => {
                const selected = topView === viewItem.id;
                return (
                  <button
                    key={viewItem.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    data-testid={`explain-view-${viewItem.id}`}
                    onClick={() => onChangeTopView(viewItem.id)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[var(--nv-ink)] text-[var(--nv-paper)]'
                        : 'bg-[var(--nv-surface)] text-[var(--nv-muted)] hover:text-[var(--nv-ink)]'
                    }`}
                  >
                    {viewItem.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Panel Body */}
        <div className="flex-1 min-w-0 overflow-y-auto px-5 sm:px-6 py-4 space-y-5">
          {topView === 'element' && (
            <>
              {/* Consistent 4-Tab Bar: Why | How | Code | Trade-offs */}
              <div
                className="grid grid-cols-4 gap-1 p-1 rounded-full bg-[var(--nv-surface)] border border-[var(--nv-border)]"
                role="tablist"
                aria-label="Element explanation sections"
              >
                {(
                  [
                    { id: 'why', label: 'Why' },
                    { id: 'how', label: 'How' },
                    { id: 'code', label: 'Code' },
                    { id: 'tradeoffs', label: 'Trade-offs' },
                  ] as Array<{ id: ElementTab; label: string }>
                ).map((tab) => {
                  const selected = elementTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      data-testid={`explain-tab-${tab.id}`}
                      onClick={() => onChangeElementTab(tab.id)}
                      className={`min-h-[44px] py-2 px-2 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[var(--nv-accent)] text-[var(--nv-accent-ink)]'
                          : 'text-[var(--nv-muted)] hover:text-[var(--nv-ink)]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {elementTab === 'why' && (
                <div className="space-y-4" data-testid="explain-content-why">
                  <p className="text-base sm:text-[15px] leading-relaxed text-[var(--nv-ink)]">
                    {activeEntry.why}
                  </p>
                  {activeEntry.apiEndpoint && (
                    <div className="rounded-2xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-4 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold text-[var(--nv-ink)]">
                          Backed by live endpoint
                        </p>
                        <p className="text-xs font-mono text-[var(--nv-accent)] mt-0.5">
                          {activeEntry.apiEndpoint}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onRunLiveProbe()}
                        disabled={probeRunning}
                        className="min-h-[44px] px-4 py-2 rounded-full bg-[var(--nv-ink)] text-[var(--nv-paper)] text-xs font-medium hover:opacity-90 disabled:opacity-60 cursor-pointer"
                      >
                        {probeRunning ? 'Running...' : 'Run live probe'}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {elementTab === 'how' && (
                <div className="space-y-3" data-testid="explain-content-how">
                  <ul className="space-y-2.5">
                    {activeEntry.how.map((line) => (
                      <li
                        key={line}
                        className="rounded-2xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-3.5 text-sm leading-relaxed text-[var(--nv-ink)]"
                      >
                        {line}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {elementTab === 'code' && (
                <div className="space-y-3 min-w-0" data-testid="explain-content-code">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-[var(--nv-ink)] bg-[var(--nv-surface)] px-2.5 py-1.5 rounded-lg border border-[var(--nv-border)] max-w-full truncate">
                      {activeEntry.codeFile} · L{activeEntry.codeLines[0]}–L{activeEntry.codeLines[1]}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopyCode()}
                        className="min-h-[44px] px-3.5 py-1.5 rounded-full border border-[var(--nv-border-strong)] text-xs font-medium hover:bg-[var(--nv-surface)] cursor-pointer"
                      >
                        {copied ? 'Copied' : 'Copy'}
                      </button>
                      <a
                        href={githubUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="explain-github-link"
                        className="min-h-[44px] inline-flex items-center px-3.5 py-1.5 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-xs font-medium hover:bg-[var(--nv-accent-hover)]"
                      >
                        Open in GitHub
                      </a>
                    </div>
                  </div>
                  <CodeHighlight code={codeSnippet} maxHeightClass="max-h-[340px]" />
                </div>
              )}

              {elementTab === 'tradeoffs' && (
                <div className="space-y-4" data-testid="explain-content-tradeoffs">
                  <div className="rounded-2xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-4 text-sm leading-relaxed text-[var(--nv-ink)]">
                    {activeEntry.tradeoffs}
                  </div>
                </div>
              )}

              {/* Quick links to invisible backend pieces */}
              <div className="pt-3 border-t border-[var(--nv-border)] space-y-2.5">
                <p className="text-xs font-medium text-[var(--nv-muted)]">
                  Invisible backend &amp; database pieces
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {BACKEND_IDS.map((bid) => {
                    const bEntry = EXPLANATIONS[bid];
                    if (!bEntry) return null;
                    const isSelected = activeEntry.id === bid;
                    return (
                      <button
                        key={bid}
                        type="button"
                        onClick={() => onSelectExplainId(bid)}
                        className={`px-3 py-1 rounded-full text-xs border transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] border-transparent font-medium'
                            : 'bg-[var(--nv-paper)] text-[var(--nv-muted)] border-[var(--nv-border)] hover:text-[var(--nv-ink)]'
                        }`}
                      >
                        {bEntry.title.replace(/^Backend:\s*/i, '')}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {topView === 'architecture' && (
            <div className="space-y-4" data-testid="explain-view-content-architecture">
              <ArchitectureDiagram />
            </div>
          )}

          {topView === 'decisions' && (
            <div className="space-y-4" data-testid="explain-view-content-decisions">
              <div className="space-y-3">
                {ADR_RECORDS.map((adr) => (
                  <article
                    key={adr.id}
                    className="rounded-2xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-4 space-y-2"
                  >
                    <span className="text-[11px] font-mono font-semibold text-[var(--nv-accent)]">
                      {adr.id}
                    </span>
                    <h3 className="text-sm font-semibold text-[var(--nv-ink)]">{adr.title}</h3>
                    <p className="text-xs leading-relaxed text-[var(--nv-muted)]">
                      <strong className="text-[var(--nv-ink)]">Decision:</strong> {adr.decision}
                    </p>
                    <p className="text-xs leading-relaxed text-[var(--nv-muted)]">
                      <strong className="text-[var(--nv-ink)]">Trade-off:</strong> {adr.tradeOff}
                    </p>
                  </article>
                ))}
              </div>

              <div className="rounded-2xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-4 space-y-2">
                <h3 className="text-sm font-semibold text-[var(--nv-ink)]">What I’d improve next</h3>
                <ul className="space-y-1.5 text-xs leading-relaxed text-[var(--nv-muted)] list-disc pl-4">
                  {IMPROVEMENTS_NEXT.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>

              <div className="rounded-2xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-4 space-y-2">
                <h3 className="text-sm font-semibold text-[var(--nv-ink)]">
                  Intentionally simplified scope
                </h3>
                <ul className="space-y-1.5 text-xs leading-relaxed text-[var(--nv-muted)] list-disc pl-4">
                  {SIMPLIFIED_SCOPE.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {topView === 'metrics' && (
            <div className="space-y-5" data-testid="explain-view-content-metrics">
              <dl className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-4">
                  <dt className="text-xs text-[var(--nv-muted)]">Lighthouse target</dt>
                  <dd className="text-2xl font-semibold tabular-nums mt-1">99 / 100</dd>
                </div>
                <div className="rounded-2xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-4">
                  <dt className="text-xs text-[var(--nv-muted)]">Explain toggle CLS</dt>
                  <dd className="text-2xl font-semibold tabular-nums mt-1">0.00 CLS</dd>
                </div>
                <div className="rounded-2xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-4">
                  <dt className="text-xs text-[var(--nv-muted)]">Product visuals</dt>
                  <dd className="text-2xl font-semibold tabular-nums mt-1">100% SVG</dd>
                </div>
                <div className="rounded-2xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-4">
                  <dt className="text-xs text-[var(--nv-muted)]">Inventory locking</dt>
                  <dd className="text-2xl font-semibold tabular-nums mt-1">BEGIN IMM</dd>
                </div>
              </dl>

              <div className="rounded-2xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-4 space-y-2 text-xs leading-relaxed text-[var(--nv-muted)]">
                <p className="font-semibold text-[var(--nv-ink)]">Zero-cost lazy loading</p>
                <p>
                  This entire Explain panel, numbered dot scanner, and real build-time source snippets sit inside a separate <code className="font-mono">React.lazy</code> chunk that never loads until a visitor turns Explain Mode on.
                </p>
              </div>
            </div>
          )}

          {topView === 'request' && (
            <div className="space-y-4" data-testid="explain-view-content-request">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-[var(--nv-muted)]">
                  Captured live client-to-server HTTP requests
                </p>
                <button
                  type="button"
                  onClick={() => void onRunLiveProbe()}
                  disabled={probeRunning}
                  className="px-3.5 py-1.5 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-xs font-medium hover:bg-[var(--nv-accent-hover)] disabled:opacity-60 cursor-pointer"
                >
                  {probeRunning ? 'Running...' : 'Run GET /api/products'}
                </button>
              </div>

              {allTraces.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {allTraces.slice(0, 6).map((tr) => (
                    <button
                      key={tr.id}
                      type="button"
                      onClick={() => onSelectTrace(tr)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-mono border cursor-pointer ${
                        activeTrace?.id === tr.id
                          ? 'bg-[var(--nv-ink)] text-[var(--nv-paper)] border-transparent'
                          : 'bg-[var(--nv-surface)] text-[var(--nv-muted)] border-[var(--nv-border)] hover:text-[var(--nv-ink)]'
                      }`}
                    >
                      {tr.method} {tr.path} · {tr.status}
                    </button>
                  ))}
                </div>
              )}

              {activeTrace ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--nv-surface)] border border-[var(--nv-border)] px-3.5 py-2.5 text-xs font-mono">
                    <span>
                      {activeTrace.method} {activeTrace.path}
                    </span>
                    <span className="text-[var(--nv-accent)] font-semibold tabular-nums">
                      HTTP {activeTrace.status} · {activeTrace.durationMs} ms
                    </span>
                  </div>

                  {activeTrace.requestBody !== null && (
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-[var(--nv-ink)]">Request JSON</p>
                      <pre className="rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border)] p-3 text-[11px] font-mono overflow-auto max-h-[160px]">
                        {JSON.stringify(activeTrace.requestBody, null, 2)}
                      </pre>
                    </div>
                  )}

                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-[var(--nv-ink)]">Response JSON</p>
                    <pre
                      data-testid="explain-trace-response"
                      className="rounded-xl bg-[var(--nv-paper)] border border-[var(--nv-border)] p-3 text-[11px] font-mono overflow-auto max-h-[260px]"
                    >
                      {JSON.stringify(activeTrace.responseBody, null, 2)}
                    </pre>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onSelectExplainId(activeTrace.explainId);
                      onChangeTopView('element');
                    }}
                    className="w-full py-2 rounded-full border border-[var(--nv-border-strong)] text-xs font-medium hover:bg-[var(--nv-surface)] cursor-pointer"
                  >
                    Inspect handler: {EXPLANATIONS[activeTrace.explainId]?.title ?? activeTrace.explainId}
                  </button>
                </div>
              ) : (
                <p className="rounded-2xl bg-[var(--nv-surface)] border border-[var(--nv-border)] p-4 text-xs text-[var(--nv-muted)]">
                  Click &ldquo;Run GET /api/products&rdquo; above or use the store to capture live requests.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Related Footer Row (Previous & Next annotated elements) */}
        {topView === 'element' && (prevEntry || nextEntry) && (
          <div className="px-5 sm:px-6 py-2 border-t border-[var(--nv-border)] bg-[var(--nv-surface)] flex items-center justify-between gap-3">
            {prevEntry ? (
              <button
                type="button"
                onClick={() => onSelectExplainId(prevEntry.id)}
                data-testid="explain-prev-related"
                className="min-h-[44px] flex items-center text-left text-xs text-[var(--nv-muted)] hover:text-[var(--nv-ink)] truncate max-w-[46%] cursor-pointer"
              >
                <span className="truncate">
                  &larr; Prev: <span className="font-medium text-[var(--nv-ink)]">{prevEntry.title}</span>
                </span>
              </button>
            ) : (
              <span />
            )}

            {nextEntry && (
              <button
                type="button"
                onClick={() => onSelectExplainId(nextEntry.id)}
                data-testid="explain-next-related"
                className="min-h-[44px] flex items-center justify-end text-right text-xs text-[var(--nv-muted)] hover:text-[var(--nv-ink)] truncate max-w-[46%] cursor-pointer"
              >
                <span className="truncate">
                  Next: <span className="font-medium text-[var(--nv-ink)]">{nextEntry.title}</span> &rarr;
                </span>
              </button>
            )}
          </div>
        )}
      </aside>
    </div>
  );
};
