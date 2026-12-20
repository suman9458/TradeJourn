const fs = require('fs');
const path = require('path');

const seoManifest = require('../../client/src/data/seoManifest.json');

const DEFAULT_SITE_URL = seoManifest.defaultSiteUrl || 'https://tradejourn.in';

const resolvePublicSiteUrl = () => {
  const candidates = [
    process.env.SITE_URL,
    process.env.PUBLIC_SITE_URL,
    process.env.CLIENT_URL
  ].filter(Boolean);

  for (const raw of candidates) {
    const trimmed = String(raw).trim().replace(/\/+$/, '');
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
      const host = parsed.hostname.toLowerCase();
      if (
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '::1' ||
        host.endsWith('.local') ||
        trimmed.includes('your-production-domain')
      ) {
        continue;
      }
      return `${parsed.protocol}//${parsed.host}`;
    } catch {
      // Ignore malformed candidate and fall back cleanly
    }
  }

  return DEFAULT_SITE_URL;
};

const normalizePath = (reqPath = '/') => {
  const clean = String(reqPath || '/').split(/[?#]/)[0].replace(/\/{2,}/g, '/').trim();
  if (!clean || clean === '/') return '/';
  return (clean.startsWith('/') ? clean : `/${clean}`).replace(/\/+$/, '').toLowerCase();
};

const KNOWN_PUBLIC_PATHS = new Set([
  ...seoManifest.routes.map((r) => r.path),
  ...seoManifest.articles.map((a) => a.path)
]);

const getPublicEnvConfig = () => {
  const siteUrl = resolvePublicSiteUrl();
  const gaRaw = String(process.env.GA_MEASUREMENT_ID || process.env.VITE_GA_MEASUREMENT_ID || '').trim();
  const gaMeasurementId = /^G-[A-Z0-9]{6,14}$/.test(gaRaw) ? gaRaw : '';
  const gvRaw = String(process.env.GOOGLE_SITE_VERIFICATION || process.env.VITE_GOOGLE_SITE_VERIFICATION || '').trim();
  const googleSiteVerification = /^[a-zA-Z0-9_-]{10,120}$/.test(gvRaw) ? gvRaw : '';

  return {
    siteUrl,
    gaMeasurementId,
    googleSiteVerification
  };
};

const applyRuntimeSeoReplacements = (html, envCfg) => {
  let output = html;

  // Replace default domain with runtime configured SITE_URL if overridden
  if (envCfg.siteUrl && envCfg.siteUrl !== DEFAULT_SITE_URL) {
    output = output.split(DEFAULT_SITE_URL).join(envCfg.siteUrl);
  }

  if (envCfg.googleSiteVerification && !output.includes('name="google-site-verification"')) {
    output = output.replace(
      '<!--SEO_HEAD_END-->',
      `<meta name="google-site-verification" content="${envCfg.googleSiteVerification}" />\n    <!--SEO_HEAD_END-->`
    );
  }

  const publicConfigScript = `<script>window.__TRADEJOURN_PUBLIC_ENV__=${JSON.stringify({
    siteUrl: envCfg.siteUrl,
    gaMeasurementId: envCfg.gaMeasurementId,
    googleSiteVerification: envCfg.googleSiteVerification
  })};</script>`;

  if (output.includes('<!--PUBLIC_ENV_SCRIPT-->')) {
    output = output.replace('<!--PUBLIC_ENV_SCRIPT-->', publicConfigScript);
  } else {
    output = output.replace('</head>', `  ${publicConfigScript}\n  </head>`);
  }

  return output;
};

const createSeoRouter = ({ clientDistPath }) => {
  const express = require('express');
  const router = express.Router();

  // Serve dynamic robots.txt (always ahead of SPA fallback)
  router.get('/robots.txt', (req, res) => {
    const siteUrl = resolvePublicSiteUrl();
    const lines = [
      'User-agent: *',
      'Allow: /',
      'Disallow: /api/',
      'Disallow: /dashboard',
      'Disallow: /login',
      'Disallow: /signup',
      '',
      `Sitemap: ${siteUrl}/sitemap.xml`,
      ''
    ];
    res.type('text/plain').set('Cache-Control', 'public, max-age=3600').send(lines.join('\n'));
  });

  // Serve dynamic sitemap.xml listing strictly indexable public routes & articles
  router.get('/sitemap.xml', (req, res) => {
    const siteUrl = resolvePublicSiteUrl();
    const today = new Date().toISOString().slice(0, 10);

    const urls = [
      ...seoManifest.routes
        .filter((r) => r.indexable)
        .map((r) => ({
          loc: `${siteUrl}${r.path === '/' ? '/' : r.path}`,
          lastmod: today,
          changefreq: r.changefreq || 'weekly',
          priority: r.priority || '0.7'
        })),
      ...seoManifest.articles.map((a) => ({
        loc: `${siteUrl}${a.path}`,
        lastmod: a.updatedAt || a.publishedAt || today,
        changefreq: a.changefreq || 'monthly',
        priority: a.priority || '0.8'
      }))
    ];

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${u.loc}</loc>
    <lastmod>${u.lastmod}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
  )
  .join('\n')}
</urlset>
`;
    res.type('application/xml').set('Cache-Control', 'public, max-age=3600').send(xml);
  });

  // Serve prerendered SEO HTML & real 404 status codes when production dist exists
  const sendPrerenderedFile = (req, res, filePath, statusCode = 200) => {
    fs.readFile(filePath, 'utf8', (err, html) => {
      if (err) {
        return res.status(statusCode === 404 ? 404 : 500).type('text/plain').send(statusCode === 404 ? '404 Not Found' : 'Server Error');
      }
      const envCfg = getPublicEnvConfig();
      const finalHtml = applyRuntimeSeoReplacements(html, envCfg);
      if (statusCode === 404) {
        res.set('X-Robots-Tag', 'noindex, nofollow');
      }
      res.status(statusCode).type('html').set('Cache-Control', 'public, max-age=0, must-revalidate').send(finalHtml);
    });
  };

  router.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();

    // Let express.static handle requests with file extensions (assets, favicon, png, svg, css, js, etc.)
    const ext = path.extname(req.path);
    if (ext && ext !== '.html') return next();

    if (!clientDistPath || !fs.existsSync(clientDistPath)) {
      return next();
    }

    const norm = normalizePath(req.path);

    if (KNOWN_PUBLIC_PATHS.has(norm)) {
      const targetHtml = norm === '/'
        ? path.join(clientDistPath, 'index.html')
        : path.join(clientDistPath, norm.replace(/^\/+/, ''), 'index.html');

      if (fs.existsSync(targetHtml)) {
        return sendPrerenderedFile(req, res, targetHtml, 200);
      }
      const fallbackHtml = path.join(clientDistPath, 'index.html');
      return sendPrerenderedFile(req, res, fallbackHtml, 200);
    }

    // Any unknown non-file path returns real HTTP 404 status with branded noindex 404 page
    const notFoundHtml = path.join(clientDistPath, '404.html');
    if (fs.existsSync(notFoundHtml)) {
      return sendPrerenderedFile(req, res, notFoundHtml, 404);
    }
    const indexHtml = path.join(clientDistPath, 'index.html');
    return sendPrerenderedFile(req, res, indexHtml, 404);
  });

  return { router, resolvePublicSiteUrl, normalizePath, KNOWN_PUBLIC_PATHS };
};

module.exports = {
  createSeoRouter,
  resolvePublicSiteUrl,
  normalizePath,
  KNOWN_PUBLIC_PATHS,
  getPublicEnvConfig,
  applyRuntimeSeoReplacements
};
