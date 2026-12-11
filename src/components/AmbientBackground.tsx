import React from 'react';
import { AppView } from '../types';

interface AmbientBackgroundProps {
  view?: AppView;
}

/**
 * Reusable website-wide ambient studio lighting layer.
 * Uses CSS variables and ::before / ::after pseudo-elements for theme-specific
 * layered radial gradients and 32s-38s transform-based ambient movement.
 */
export const AmbientBackground: React.FC<AmbientBackgroundProps> = ({ view = 'store' }) => {
  const isAutomatedBrowser =
    typeof navigator !== 'undefined' && Boolean(navigator.webdriver);

  return (
    <div
      aria-hidden="true"
      data-testid="ambient-lighting-layer"
      data-ambient-view={view}
      data-ambient-static={isAutomatedBrowser ? 'true' : undefined}
      className="nv-ambient-canvas"
    />
  );
};
