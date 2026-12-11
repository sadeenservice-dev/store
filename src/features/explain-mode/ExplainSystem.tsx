import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CloseIcon } from '../../components/Icons';
import { fetchProducts } from '../../lib/api';
import { ApiTraceEntry, getApiTraces, subscribeApiTraces } from '../../lib/apiTelemetry';
import { AppView } from '../../types';
import { ElementTab, ExplainPanel, PanelTopView } from './ExplainPanel';
import { EXPLANATIONS, GUIDED_TOUR_IDS } from './explanations';

interface DotItem {
  id: string;
  number: number;
  title: string;
  top: number;
  left: number;
  element: HTMLElement;
}

export interface ExplainSystemProps {
  isActive: boolean;
  tourRequestedToken: number;
  requestedExplainToken?: { id: string; seq: number } | null;
  activeView: AppView;
  isCartOpen: boolean;
  stickyBarVisible?: boolean;
  onExit: () => void;
  onPrepareTarget: (explainId: string) => void;
}

export const ExplainSystem: React.FC<ExplainSystemProps> = ({
  isActive,
  tourRequestedToken,
  requestedExplainToken = null,
  activeView,
  isCartOpen,
  stickyBarVisible = false,
  onExit,
  onPrepareTarget,
}) => {
  const [dots, setDots] = useState<DotItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [topView, setTopView] = useState<PanelTopView>('element');
  const [elementTab, setElementTab] = useState<ElementTab>('why');
  const [tourIndex, setTourIndex] = useState<number | null>(null);
  const [traces, setTraces] = useState<ApiTraceEntry[]>([]);
  const [activeTrace, setActiveTrace] = useState<ApiTraceEntry | null>(null);
  const [probeRunning, setProbeRunning] = useState(false);

  // Subscribe to real API telemetry captured in src/lib/api.ts
  useEffect(() => {
    return subscribeApiTraces((entries) => {
      setTraces(entries);
      if (entries.length > 0) {
        setActiveTrace((prev) => prev ?? entries[0]);
      }
    });
  }, []);

  // Sync html.explain-mode-active class cleanly with zero layout shift
  useEffect(() => {
    if (isActive) {
      document.documentElement.classList.add('explain-mode-active');
    } else {
      document.documentElement.classList.remove('explain-mode-active');
      setPanelOpen(false);
      setTourIndex(null);
      setHoveredId(null);
    }
    return () => {
      document.documentElement.classList.remove('explain-mode-active');
    };
  }, [isActive]);

  // Apply data-explain-hovered and data-explain-active attributes to live DOM targets
  useEffect(() => {
    const nodes = document.querySelectorAll<HTMLElement>('[data-explain]');
    nodes.forEach((node) => {
      const id = node.getAttribute('data-explain');
      if (isActive && hoveredId && id === hoveredId) {
        node.setAttribute('data-explain-hovered', 'true');
      } else {
        node.removeAttribute('data-explain-hovered');
      }

      if (isActive && panelOpen && topView === 'element' && selectedId && id === selectedId) {
        node.setAttribute('data-explain-active', 'true');
      } else {
        node.removeAttribute('data-explain-active');
      }
    });
  }, [isActive, hoveredId, panelOpen, topView, selectedId, dots]);

  // Scan visible [data-explain] elements and compute viewport coordinates for numbered dots
  const scanDots = useCallback(() => {
    if (!isActive) {
      setDots([]);
      return;
    }

    const candidates = Array.from(document.querySelectorAll<HTMLElement>('[data-explain]'));
    const nextDots: DotItem[] = [];
    const seen = new Set<string>();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const bannerBottom =
      document.querySelector<HTMLElement>('[data-testid="explain-banner"]')?.getBoundingClientRect()
        .bottom ?? 48;

    for (const el of candidates) {
      const id = el.getAttribute('data-explain');
      if (!id || seen.has(id)) continue;
      const entry = EXPLANATIONS[id];
      if (!entry) continue;

      const rect = el.getBoundingClientRect();
      if (rect.width < 4 || rect.height < 4) continue;
      if (rect.bottom < -40 || rect.top > vh + 40) continue;

      seen.add(id);

      // Place 44x44px tap target (28px visual circle inside) cleanly over top-right corner
      const rawTop = Math.max(bannerBottom + 4, rect.top - 18);
      const rawLeft = Math.min(vw - 46, Math.max(2, rect.right - 22));

      nextDots.push({
        id,
        number: nextDots.length + 1,
        title: entry.title,
        top: Math.round(rawTop),
        left: Math.round(rawLeft),
        element: el,
      });
    }

    setDots(nextDots);
  }, [isActive]);

  useEffect(() => {
    if (!isActive) return;

    scanDots();
    const rafRescan = () => {
      window.requestAnimationFrame(scanDots);
    };

    window.addEventListener('scroll', rafRescan, { passive: true, capture: true });
    window.addEventListener('resize', rafRescan, { passive: true });

    const observer = new MutationObserver(rafRescan);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'hidden', 'style', 'data-explain'],
    });

    const settleTimer = window.setTimeout(scanDots, 180);

    return () => {
      window.removeEventListener('scroll', rafRescan, true);
      window.removeEventListener('resize', rafRescan);
      observer.disconnect();
      window.clearTimeout(settleTimer);
    };
  }, [isActive, activeView, isCartOpen, scanDots]);

  const openElementById = useCallback(
    (id: string, options?: { keepTab?: boolean }) => {
      const entry = EXPLANATIONS[id];
      if (!entry) return;

      onPrepareTarget(id);
      setSelectedId(id);
      setTopView('element');
      if (!options?.keepTab) {
        setElementTab('why');
      }
      setPanelOpen(true);

      // Scroll UI element gently into viewport after any view/drawer transition
      window.setTimeout(() => {
        if (entry.kind === 'ui') {
          const target = document.querySelector<HTMLElement>(`[data-explain="${id}"]`);
          if (target) {
            const rect = target.getBoundingClientRect();
            const outOfView = rect.top < 72 || rect.bottom > window.innerHeight - 60;
            if (outOfView) {
              target.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
          }
        }
        scanDots();
      }, 90);
    },
    [onPrepareTarget, scanDots]
  );

  // Capture-phase click & form submit interceptor while Explain Mode is on
  useEffect(() => {
    if (!isActive) return;

    const handleCaptureClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;

      // Never block Explain Mode's own UI controls (pill, menu, banner, dots, panel, chip, tour bar)
      if (target.closest('[data-explain-ui="true"]')) {
        return;
      }

      e.preventDefault();
      e.stopPropagation();

      const annotated = target.closest<HTMLElement>('[data-explain]');
      if (annotated) {
        const id = annotated.getAttribute('data-explain');
        if (id && EXPLANATIONS[id]) {
          setTourIndex(null);
          openElementById(id);
        }
      }
    };

    const handleCaptureSubmit = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (!target || target.closest('[data-explain-ui="true"]')) return;
      e.preventDefault();
      e.stopPropagation();
      const annotated = target.closest<HTMLElement>('[data-explain]');
      if (annotated) {
        const id = annotated.getAttribute('data-explain');
        if (id && EXPLANATIONS[id]) {
          openElementById(id);
        }
      }
    };

    document.addEventListener('click', handleCaptureClick, true);
    document.addEventListener('submit', handleCaptureSubmit, true);
    return () => {
      document.removeEventListener('click', handleCaptureClick, true);
      document.removeEventListener('submit', handleCaptureSubmit, true);
    };
  }, [isActive, openElementById]);

  const startTour = useCallback(() => {
    setTourIndex(0);
    openElementById(GUIDED_TOUR_IDS[0]);
  }, [openElementById]);

  // Trigger guided tour automatically when requested via pill menu
  useEffect(() => {
    if (isActive && tourRequestedToken > 0) {
      startTour();
    }
  }, [isActive, tourRequestedToken, startTour]);

  // Open a specific element explanation programmatically (e.g. "How this demo sandbox works")
  useEffect(() => {
    if (isActive && requestedExplainToken && requestedExplainToken.seq > 0) {
      setTourIndex(null);
      openElementById(requestedExplainToken.id);
    }
  }, [isActive, requestedExplainToken, openElementById]);

  const handleTourStep = (nextIdx: number) => {
    if (nextIdx < 0 || nextIdx >= GUIDED_TOUR_IDS.length) {
      setTourIndex(null);
      return;
    }
    setTourIndex(nextIdx);
    openElementById(GUIDED_TOUR_IDS[nextIdx]);
  };

  const handleRunLiveProbe = async () => {
    setProbeRunning(true);
    try {
      await fetchProducts();
      const latest = getApiTraces()[0];
      if (latest) {
        setActiveTrace(latest);
      }
    } catch {
      // Errors are still captured or safe to ignore in inspector
    } finally {
      setProbeRunning(false);
    }
  };

  const activeEntry = selectedId ? EXPLANATIONS[selectedId] ?? null : null;
  const activeDotNumber = useMemo(() => {
    if (!selectedId) return null;
    return dots.find((d) => d.id === selectedId)?.number ?? null;
  }, [dots, selectedId]);

  const latestTrace = traces[0] ?? null;

  if (!isActive) {
    return null;
  }

  return (
    <>
      {/* Top Banner */}
      <div
        data-explain-ui="true"
        data-testid="explain-banner"
        className="fixed top-0 inset-x-0 z-[65] pt-safe bg-[var(--nv-ink)] text-[var(--nv-paper)] border-b border-[var(--nv-border-strong)] shadow-md"
      >
        <div className="max-w-[1320px] mx-auto px-3 sm:px-6 min-h-[44px] py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-2 h-2 rounded-full bg-[var(--nv-accent)] ring-2 ring-[var(--nv-paper)]/50 shrink-0"
              aria-hidden="true"
            />
            <p className="font-medium truncate">
              Explain mode is on. Click any element. Press E to exit.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={startTour}
              data-testid="banner-start-tour-btn"
              className="min-h-[34px] px-3 py-1 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-[11px] font-semibold hover:opacity-90 cursor-pointer whitespace-nowrap"
            >
              Take the 2-minute tour
            </button>
            <button
              type="button"
              onClick={() => {
                setTourIndex(null);
                setTopView('architecture');
                setPanelOpen(true);
              }}
              data-testid="banner-architecture-btn"
              className="hidden sm:inline-flex items-center min-h-[34px] px-3 py-1 rounded-full border border-current/25 text-[11px] font-medium hover:bg-white/10 cursor-pointer whitespace-nowrap"
            >
              Architecture &amp; ADRs
            </button>
            <button
              type="button"
              onClick={onExit}
              data-testid="explain-banner-exit"
              aria-label="Exit Explain mode"
              className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded-full border border-current/25 text-[11px] font-medium hover:bg-white/10 cursor-pointer whitespace-nowrap"
            >
              <span>Exit</span>
              <CloseIcon className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Tab-reachable Numbered Dot Overlay (28px visual circle inside 44x44px tap area) */}
      <div
        data-explain-ui="true"
        aria-label="Annotated page elements"
        className="fixed inset-0 z-[55] pointer-events-none"
      >
        {dots.map((dot) => {
          const isSelected = panelOpen && topView === 'element' && selectedId === dot.id;
          return (
            <button
              key={dot.id}
              type="button"
              data-explain-ui="true"
              data-testid={`explain-dot-${dot.id}`}
              aria-label={`Inspect element ${dot.number}: ${dot.title}`}
              style={{
                top: `${dot.top}px`,
                left: `${dot.left}px`,
              }}
              onMouseEnter={() => setHoveredId(dot.id)}
              onMouseLeave={() => setHoveredId((curr) => (curr === dot.id ? null : curr))}
              onFocus={() => setHoveredId(dot.id)}
              onBlur={() => setHoveredId((curr) => (curr === dot.id ? null : curr))}
              onClick={() => {
                setTourIndex(null);
                openElementById(dot.id);
              }}
              className="pointer-events-auto fixed w-11 h-11 rounded-full flex items-center justify-center cursor-pointer group"
            >
              <span
                className={`w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold tabular-nums ring-2 ring-[var(--nv-paper)] shadow-md transition-transform group-hover:scale-110 ${
                  isSelected
                    ? 'bg-[var(--nv-ink)] text-[var(--nv-paper)] scale-110'
                    : 'bg-[var(--nv-accent)] text-[var(--nv-accent-ink)]'
                }`}
              >
                {dot.number}
              </span>
            </button>
          );
        })}
      </div>

      {/* Floating Live API Telemetry Chip */}
      {latestTrace && (
        <div
          data-explain-ui="true"
          data-testid="explain-api-chip"
          className={`fixed z-[60] left-3 sm:left-6 flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--nv-elevated)] text-[var(--nv-ink)] border border-[var(--nv-border-strong)] shadow-[var(--nv-shadow)] text-xs max-w-[calc(100vw-24px)] ${
            tourIndex !== null
              ? 'bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-16'
              : stickyBarVisible
              ? 'bottom-[calc(8.25rem+env(safe-area-inset-bottom))] md:bottom-5'
              : 'bottom-[calc(1.25rem+env(safe-area-inset-bottom))] md:bottom-5'
          }`}
        >
          <span className="font-mono text-[11px] truncate max-w-[180px] sm:max-w-[320px]">
            {latestTrace.method} {latestTrace.path} ·{' '}
            <span className="text-[var(--nv-accent)] font-semibold tabular-nums">
              {latestTrace.durationMs} ms
            </span>{' '}
            · {latestTrace.status}
          </span>
          <button
            type="button"
            data-testid="explain-see-request-btn"
            onClick={() => {
              setActiveTrace(latestTrace);
              setTopView('request');
              setPanelOpen(true);
            }}
            className="min-h-[36px] px-3 py-1 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-[11px] font-medium hover:bg-[var(--nv-accent-hover)] cursor-pointer whitespace-nowrap"
          >
            See request
          </button>
        </div>
      )}

      {/* Guided Tour Controller Bar (sits above panel backdrop at z-[75]) */}
      {tourIndex !== null && (
        <div
          data-explain-ui="true"
          data-testid="explain-tour-bar"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[75] w-[calc(100%-24px)] max-w-[540px] rounded-full bg-[var(--nv-ink)] text-[var(--nv-paper)] border border-[var(--nv-border-strong)] shadow-2xl px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
        >
          <div className="min-w-0 flex items-center gap-2.5">
            <span className="px-2 py-0.5 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] font-semibold tabular-nums shrink-0">
              {tourIndex + 1} / {GUIDED_TOUR_IDS.length}
            </span>
            <span className="truncate font-medium">
              {EXPLANATIONS[GUIDED_TOUR_IDS[tourIndex]]?.title ?? ''}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={tourIndex === 0}
              onClick={() => handleTourStep(tourIndex - 1)}
              data-testid="tour-back-btn"
              className="px-3 py-1 rounded-full border border-current/25 text-[11px] font-medium disabled:opacity-40 hover:bg-white/10 cursor-pointer"
            >
              Back
            </button>
            <button
              type="button"
              onClick={() =>
                tourIndex + 1 >= GUIDED_TOUR_IDS.length
                  ? setTourIndex(null)
                  : handleTourStep(tourIndex + 1)
              }
              data-testid="tour-next-btn"
              className="px-3 py-1 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-[11px] font-semibold hover:opacity-90 cursor-pointer"
            >
              {tourIndex + 1 >= GUIDED_TOUR_IDS.length ? 'Finish' : 'Next'}
            </button>
            <button
              type="button"
              onClick={() => setTourIndex(null)}
              data-testid="tour-skip-btn"
              className="px-2.5 py-1 rounded-full text-[11px] opacity-80 hover:opacity-100 cursor-pointer"
            >
              Skip
            </button>
          </div>
        </div>
      )}

      {/* Explanation Side Panel / Mobile Bottom Sheet */}
      <ExplainPanel
        isOpen={panelOpen}
        entry={activeEntry}
        dotNumber={activeDotNumber}
        topView={topView}
        elementTab={elementTab}
        activeTrace={activeTrace ?? latestTrace}
        allTraces={traces}
        anchorLeft={isCartOpen}
        tourActive={tourIndex !== null}
        onChangeTopView={setTopView}
        onChangeElementTab={setElementTab}
        onSelectExplainId={(id) => openElementById(id)}
        onSelectTrace={(tr) => {
          setActiveTrace(tr);
          setTopView('request');
        }}
        onRunLiveProbe={handleRunLiveProbe}
        probeRunning={probeRunning}
        onClose={() => setPanelOpen(false)}
      />
    </>
  );
};

export default ExplainSystem;
