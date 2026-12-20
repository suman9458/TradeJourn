/**
 * Privacy-first Google Analytics 4 loader & consent gate.
 * Analytics remains strictly disabled unless a valid G-XXXXXXXXXX measurement ID
 * is configured AND the visitor explicitly grants consent on public pages.
 * Never transmits private journal records, balances, auth tokens, or query secrets.
 */

const CONSENT_STORAGE_KEY = 'tradejourn_analytics_consent';
const VALID_GA_ID_REGEX = /^G-[A-Z0-9]{6,14}$/;

export const getMeasurementId = () => {
  let raw = '';
  if (typeof window !== 'undefined' && window.__TRADEJOURN_PUBLIC_ENV__?.gaMeasurementId) {
    raw = window.__TRADEJOURN_PUBLIC_ENV__.gaMeasurementId;
  } else if (typeof import.meta !== 'undefined' && import.meta.env?.VITE_GA_MEASUREMENT_ID) {
    raw = import.meta.env.VITE_GA_MEASUREMENT_ID;
  }
  const clean = String(raw || '').trim();
  return VALID_GA_ID_REGEX.test(clean) ? clean : '';
};

export const getAnalyticsConsent = () => {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return 'unset';
  const stored = localStorage.getItem(CONSENT_STORAGE_KEY);
  if (stored === 'granted' || stored === 'denied') return stored;
  return 'unset';
};

export const setAnalyticsConsent = (decision) => {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
  if (decision !== 'granted' && decision !== 'denied') return;
  localStorage.setItem(CONSENT_STORAGE_KEY, decision);
  if (decision === 'granted') {
    initializeAnalyticsIfConsented();
  }
};

export const isAnalyticsEnabled = () => Boolean(getMeasurementId());

let initializedId = '';

export const initializeAnalyticsIfConsented = () => {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  const gaId = getMeasurementId();
  if (!gaId) return false;
  if (getAnalyticsConsent() !== 'granted') return false;
  if (initializedId === gaId) return true;

  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== 'function') {
    window.gtag = function gtag() {
      window.dataLayer.push(arguments);
    };
  }

  window.gtag('js', new Date());
  window.gtag('config', gaId, {
    anonymize_ip: true,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    send_page_view: false
  });

  if (!document.getElementById('tj-ga4-script')) {
    const script = document.createElement('script');
    script.id = 'tj-ga4-script';
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`;
    document.head.appendChild(script);
  }

  initializedId = gaId;
  return true;
};

export const trackPublicPageView = (pathname) => {
  if (typeof window === 'undefined' || typeof window.gtag !== 'function') return;
  const gaId = getMeasurementId();
  if (!gaId || getAnalyticsConsent() !== 'granted') return;

  // Strictly restrict telemetry to sanitized public pathnames (no query params, no dashboard tabs, no PII)
  const cleanPath = String(pathname || '/').split(/[?#]/)[0] || '/';
  if (cleanPath.startsWith('/dashboard') || cleanPath.startsWith('/api')) return;

  window.gtag('event', 'page_view', {
    page_path: cleanPath,
    page_location: `${window.location.origin}${cleanPath}`
  });
};
