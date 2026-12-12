/**
 * Environment helpers for runtime feature gating.
 *
 * Preferred signal is the build-time var REACT_APP_ENVIRONMENT
 * (set to "development" in the dev deploy, "production" in prod).
 * Falls back to hostname so the gate still works if the var is missing.
 * Same pattern as registerServiceWorker.js.
 */

const isProdHost = () => {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  if (!host || host === 'localhost' || host === '127.0.0.1') return false;
  if (host.startsWith('dev.')) return false;
  return host.endsWith('amrnet.org');
};

export function isProduction() {
  const envVar = process.env.REACT_APP_ENVIRONMENT;
  if (envVar === 'production') return true;
  if (envVar === 'development') return false;
  return isProdHost();
}

export function isDevelopment() {
  return !isProduction();
}

/**
 * Whether to show the AMR Insights tab.
 *
 * It is not for release, so it is hidden on every deployed host —
 * dev.amrnet.org included — and shown only on a local dev server, where the
 * plots can still be worked on. The tab and all its graphs stay in the build;
 * set REACT_APP_SHOW_AMR_INSIGHTS=true to bring it back on a deployed host
 * without touching this code.
 *
 * @returns {boolean} True when the tab should render.
 */
export function showAmrInsights() {
  if (process.env.REACT_APP_SHOW_AMR_INSIGHTS === 'true') return true;
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return !host || host === 'localhost' || host === '127.0.0.1';
}
