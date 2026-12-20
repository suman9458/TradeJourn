import seoManifest from '../data/seoManifest.json' with { type: 'json' };

export const DEFAULT_SITE_URL = seoManifest.defaultSiteUrl || 'https://tradejourn.in';

export const normalizePathname = (rawPath = '/') => {
  if (!rawPath || typeof rawPath !== 'string') return '/';
  const [withoutQuery] = rawPath.split(/[?#]/);
  const cleaned = withoutQuery.replace(/\/{2,}/g, '/').trim();
  if (!cleaned || cleaned === '/') return '/';
  return (cleaned.startsWith('/') ? cleaned : `/${cleaned}`).replace(/\/+$/, '').toLowerCase();
};

export const normalizeSiteUrl = (rawUrl) => {
  if (!rawUrl || typeof rawUrl !== 'string') return DEFAULT_SITE_URL;
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_SITE_URL;
  try {
    const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const host = parsed.hostname.toLowerCase();
    // Never leak localhost or temporary dev hosts into canonical/OG/sitemap metadata
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.endsWith('.local') ||
      trimmed.includes('your-production-domain')
    ) {
      return DEFAULT_SITE_URL;
    }
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return DEFAULT_SITE_URL;
  }
};

export const getPublicSiteUrl = () => {
  if (typeof window !== 'undefined' && window.__TRADEJOURN_PUBLIC_ENV__?.siteUrl) {
    return normalizeSiteUrl(window.__TRADEJOURN_PUBLIC_ENV__.siteUrl);
  }
  if (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SITE_URL) {
    return normalizeSiteUrl(import.meta.env.VITE_SITE_URL);
  }
  return DEFAULT_SITE_URL;
};

export const getGoogleVerificationToken = () => {
  if (typeof window !== 'undefined' && window.__TRADEJOURN_PUBLIC_ENV__?.googleSiteVerification) {
    return String(window.__TRADEJOURN_PUBLIC_ENV__.googleSiteVerification).trim();
  }
  if (typeof import.meta !== 'undefined' && import.meta.env?.VITE_GOOGLE_SITE_VERIFICATION) {
    return String(import.meta.env.VITE_GOOGLE_SITE_VERIFICATION).trim();
  }
  return '';
};

export const getSeoRouteEntry = (rawPath = '/') => {
  const pathname = normalizePathname(rawPath);
  const directRoute = seoManifest.routes.find((r) => r.path === pathname);
  if (directRoute) {
    return { ...directRoute, kind: 'route', notFound: false };
  }

  const article = seoManifest.articles.find((a) => a.path === pathname);
  if (article) {
    return {
      ...article,
      h1: article.headline,
      ogType: 'article',
      indexable: true,
      kind: 'article',
      notFound: false,
      breadcrumbs: [
        { name: 'Home', path: '/' },
        { name: 'Blog', path: '/blog' },
        { name: article.headline, path: article.path }
      ]
    };
  }

  return {
    path: pathname,
    title: 'Page Not Found (404) | TradeJourn',
    description: 'The page you requested could not be found on TradeJourn.',
    h1: 'Page Not Found',
    section: 'not-found',
    ogType: 'website',
    indexable: false,
    kind: 'not-found',
    notFound: true,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Not Found', path: pathname }
    ]
  };
};

export const buildOrganizationSchema = (siteUrl = DEFAULT_SITE_URL) => ({
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: seoManifest.siteName,
  url: siteUrl,
  logo: `${siteUrl}/favicon.png`,
  email: seoManifest.supportEmail,
  description:
    'TradeJourn is a trading journal and execution performance analytics platform for Forex, crypto, stock, index, and prop firm traders.'
});

export const buildWebSiteSchema = (siteUrl = DEFAULT_SITE_URL) => ({
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: seoManifest.siteName,
  url: siteUrl,
  potentialAction: {
    '@type': 'SearchAction',
    target: {
      '@type': 'EntryPoint',
      urlTemplate: `${siteUrl}/blog?q={search_term_string}`
    },
    'query-input': 'required name=search_term_string'
  }
});

export const buildSoftwareApplicationSchema = (siteUrl = DEFAULT_SITE_URL) => ({
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: seoManifest.siteName,
  applicationCategory: 'FinanceApplication',
  operatingSystem: 'Web, Windows (MT5 Connector)',
  url: siteUrl,
  description:
    'Digital trading journal, MetaTrader 5 trade sync, R-multiple analytics, psychology tracking, prop firm challenge tracker, and AI Coach.',
  featureList: [
    'Digital trading journal with setup, session, emotion, and mistake tracking',
    'Win Rate, Profit Factor, Expectancy, R-multiple, and equity curve analytics',
    'MetaTrader 5 automated trade and account synchronization',
    'AI Trading Coach grounded in historical trade performance',
    'Prop Firm Challenge drawdown and consistency rule tracking',
    'Chart screenshot upload and lightbox review',
    'CSV ledger and PDF performance report exports'
  ]
});

export const buildBreadcrumbSchema = (breadcrumbs = [], siteUrl = DEFAULT_SITE_URL) => {
  if (!Array.isArray(breadcrumbs) || breadcrumbs.length === 0) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: breadcrumbs.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: item.path === '/' ? `${siteUrl}/` : `${siteUrl}${item.path}`
    }))
  };
};

export const buildFaqSchema = (faqs = []) => {
  if (!Array.isArray(faqs) || faqs.length === 0) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.answer
      }
    }))
  };
};

export const buildArticleSchema = (article, siteUrl = DEFAULT_SITE_URL) => {
  if (!article) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: article.headline || article.title,
    description: article.description,
    datePublished: article.publishedAt,
    dateModified: article.updatedAt || article.publishedAt,
    articleSection: article.category || 'Trading Education',
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': `${siteUrl}${article.path}`
    },
    image: [`${siteUrl}${seoManifest.ogImagePath}`],
    author: {
      '@type': 'Organization',
      name: 'TradeJourn Editorial Team'
    },
    publisher: {
      '@type': 'Organization',
      name: seoManifest.siteName,
      logo: {
        '@type': 'ImageObject',
        url: `${siteUrl}/favicon.png`
      }
    }
  };
};

export const getSchemasForRoute = (routeEntry, { faqs = [], article = null, siteUrl = DEFAULT_SITE_URL } = {}) => {
  if (!routeEntry || !routeEntry.indexable) return [];
  const schemas = [];

  if (routeEntry.path === '/') {
    schemas.push(buildOrganizationSchema(siteUrl));
    schemas.push(buildWebSiteSchema(siteUrl));
    schemas.push(buildSoftwareApplicationSchema(siteUrl));
  } else {
    const breadcrumb = buildBreadcrumbSchema(routeEntry.breadcrumbs, siteUrl);
    if (breadcrumb) schemas.push(breadcrumb);
  }

  if (routeEntry.path === '/features' || routeEntry.path === '/trading-journal' || routeEntry.path === '/trading-analytics' || routeEntry.path === '/ai-trading-coach') {
    schemas.push(buildSoftwareApplicationSchema(siteUrl));
  }

  if (article) {
    schemas.push(buildArticleSchema(article, siteUrl));
  }

  if (Array.isArray(faqs) && faqs.length > 0) {
    const faqSchema = buildFaqSchema(faqs);
    if (faqSchema) schemas.push(faqSchema);
  }

  return schemas;
};

const escapeHtml = (str = '') =>
  String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export const renderHeadTagsHtml = (
  routeEntry,
  { siteUrl = DEFAULT_SITE_URL, googleVerification = '', schemas = [] } = {}
) => {
  const cleanSiteUrl = normalizeSiteUrl(siteUrl);
  const pathSuffix = routeEntry.path === '/' ? '/' : routeEntry.path;
  const canonicalUrl = `${cleanSiteUrl}${pathSuffix}`;
  const ogImageUrl = `${cleanSiteUrl}${seoManifest.ogImagePath}`;
  const robotsContent = routeEntry.indexable ? 'index, follow' : 'noindex, nofollow';

  const lines = [
    `<title>${escapeHtml(routeEntry.title)}</title>`,
    `<meta name="description" content="${escapeHtml(routeEntry.description)}" />`,
    `<meta name="robots" content="${robotsContent}" />`
  ];

  if (routeEntry.indexable && !routeEntry.notFound) {
    lines.push(`<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`);
  }

  if (googleVerification && /^[a-zA-Z0-9_-]{10,120}$/.test(googleVerification.trim())) {
    lines.push(`<meta name="google-site-verification" content="${escapeHtml(googleVerification.trim())}" />`);
  }

  lines.push(
    `<meta property="og:type" content="${escapeHtml(routeEntry.ogType || 'website')}" />`,
    `<meta property="og:site_name" content="${escapeHtml(seoManifest.siteName)}" />`,
    `<meta property="og:locale" content="en_US" />`,
    `<meta property="og:title" content="${escapeHtml(routeEntry.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(routeEntry.description)}" />`,
    `<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`,
    `<meta property="og:image" content="${escapeHtml(ogImageUrl)}" />`,
    `<meta property="og:image:secure_url" content="${escapeHtml(ogImageUrl)}" />`,
    `<meta property="og:image:type" content="image/png" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${escapeHtml(seoManifest.ogImageAlt)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(routeEntry.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(routeEntry.description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(ogImageUrl)}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtml(seoManifest.ogImageAlt)}" />`
  );

  schemas.forEach((schemaObj) => {
    lines.push(`<script type="application/ld+json">${JSON.stringify(schemaObj)}</script>`);
  });

  return lines.join('\n    ');
};
