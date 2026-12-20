import React from 'react';
import { renderToString } from 'react-dom/server';
import { PublicRouter } from './components/public/PublicRouter';
import { getArticleBySlug } from './data/blogArticles';
import { LANDING_FAQS } from './data/demoLandingData';
import { getSchemasForRoute, getSeoRouteEntry, normalizePathname, renderHeadTagsHtml } from './seo/seoHelpers';

export const renderPublicPage = (rawUrl = '/', options = {}) => {
  const pathname = normalizePathname(rawUrl);
  const routeEntry = getSeoRouteEntry(pathname);
  const siteUrl = options.siteUrl;
  const googleVerification = options.googleVerification || '';

  const article = routeEntry.kind === 'article'
    ? getArticleBySlug(routeEntry.slug)
    : null;
  const faqs = routeEntry.path === '/'
    ? LANDING_FAQS
    : (article?.faqs || []);

  const schemas = getSchemasForRoute(routeEntry, { faqs, article, siteUrl });
  const headHtml = renderHeadTagsHtml(routeEntry, { siteUrl, googleVerification, schemas });

  // Auth routes & private dashboard render clean static shells + noindex head metadata
  if (pathname === '/login' || pathname === '/signup' || pathname === '/dashboard') {
    const authShellHeading = pathname === '/signup'
      ? 'Create your TradeJourn account'
      : pathname === '/dashboard'
        ? 'TradeJourn Trading Workspace'
        : 'Welcome back to TradeJourn';
    return {
      headHtml,
      appHtml: `<main style="min-height:100vh;display:grid;place-items:center;padding:24px;text-align:center;"><div><h1>${authShellHeading}</h1><p>${routeEntry.description}</p></div></main>`,
      routeEntry
    };
  }

  const appHtml = renderToString(
    React.createElement(PublicRouter, {
      currentPath: pathname,
      omitSeoHead: true,
      theme: 'dark',
      isAuthenticated: false
    })
  );

  return {
    headHtml,
    appHtml,
    routeEntry
  };
};
