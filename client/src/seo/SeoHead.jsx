import { useEffect } from 'react';
import seoManifest from '../data/seoManifest.json' with { type: 'json' };
import {
  getSeoRouteEntry,
  getPublicSiteUrl,
  getGoogleVerificationToken,
  getSchemasForRoute
} from './seoHelpers';

const upsertMeta = (attrName, attrValue, content) => {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector(`meta[${attrName}="${attrValue}"]`);
  if (!content) {
    if (el) el.remove();
    return;
  }
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
};

const upsertCanonical = (href) => {
  if (typeof document === 'undefined') return;
  let link = document.head.querySelector('link[rel="canonical"]');
  if (!href) {
    if (link) link.remove();
    return;
  }
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
};

export const SeoHead = ({
  pathname = '/',
  title: overrideTitle,
  description: overrideDescription,
  indexable: overrideIndexable,
  faqs = [],
  article = null
}) => {
  useEffect(() => {
    if (typeof document === 'undefined') return;

    const baseEntry = getSeoRouteEntry(pathname);
    const routeEntry = {
      ...baseEntry,
      title: overrideTitle || baseEntry.title,
      description: overrideDescription || baseEntry.description,
      indexable: overrideIndexable !== undefined ? overrideIndexable : baseEntry.indexable
    };

    const siteUrl = getPublicSiteUrl();
    const googleVerification = getGoogleVerificationToken();
    const canonicalUrl = routeEntry.indexable && !routeEntry.notFound
      ? `${siteUrl}${routeEntry.path === '/' ? '/' : routeEntry.path}`
      : '';
    const ogImageUrl = `${siteUrl}${seoManifest.ogImagePath}`;

    document.title = routeEntry.title;
    upsertMeta('name', 'description', routeEntry.description);
    upsertMeta('name', 'robots', routeEntry.indexable ? 'index, follow' : 'noindex, nofollow');
    upsertCanonical(canonicalUrl);

    if (googleVerification && /^[a-zA-Z0-9_-]{10,120}$/.test(googleVerification)) {
      upsertMeta('name', 'google-site-verification', googleVerification);
    }

    upsertMeta('property', 'og:type', routeEntry.ogType || 'website');
    upsertMeta('property', 'og:site_name', seoManifest.siteName);
    upsertMeta('property', 'og:locale', 'en_US');
    upsertMeta('property', 'og:title', routeEntry.title);
    upsertMeta('property', 'og:description', routeEntry.description);
    upsertMeta('property', 'og:url', canonicalUrl || `${siteUrl}${routeEntry.path}`);
    upsertMeta('property', 'og:image', ogImageUrl);
    upsertMeta('property', 'og:image:secure_url', ogImageUrl);
    upsertMeta('property', 'og:image:type', 'image/png');
    upsertMeta('property', 'og:image:width', '1200');
    upsertMeta('property', 'og:image:height', '630');
    upsertMeta('property', 'og:image:alt', seoManifest.ogImageAlt);

    upsertMeta('name', 'twitter:card', 'summary_large_image');
    upsertMeta('name', 'twitter:title', routeEntry.title);
    upsertMeta('name', 'twitter:description', routeEntry.description);
    upsertMeta('name', 'twitter:image', ogImageUrl);
    upsertMeta('name', 'twitter:image:alt', seoManifest.ogImageAlt);

    // Replace runtime JSON-LD scripts cleanly without leaving stale schemas
    document.head.querySelectorAll('script[type="application/ld+json"]').forEach((node) => node.remove());
    const schemas = getSchemasForRoute(routeEntry, { faqs, article, siteUrl });
    schemas.forEach((schemaObj) => {
      const script = document.createElement('script');
      script.type = 'application/ld+json';
      script.setAttribute('data-tj-seo', 'true');
      script.textContent = JSON.stringify(schemaObj);
      document.head.appendChild(script);
    });
  }, [pathname, overrideTitle, overrideDescription, overrideIndexable, faqs, article]);

  return null;
};
