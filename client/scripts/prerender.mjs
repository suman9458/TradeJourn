import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientRoot = path.resolve(__dirname, '..');
const distDir = path.join(clientRoot, 'dist');
const ssrDir = path.join(clientRoot, 'dist-ssr');

const manifestRaw = await fs.readFile(path.join(clientRoot, 'src/data/seoManifest.json'), 'utf8');
const seoManifest = JSON.parse(manifestRaw);

const normalizeSiteUrl = (raw) => {
  const fallback = seoManifest.defaultSiteUrl || 'https://tradejourn.in';
  if (!raw || typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return fallback;
  try {
    const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.endsWith('.local') || trimmed.includes('your-production-domain')) {
      return fallback;
    }
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return fallback;
  }
};

const siteUrl = normalizeSiteUrl(process.env.SITE_URL || process.env.VITE_SITE_URL || process.env.CLIENT_URL);
const googleVerification = (process.env.GOOGLE_SITE_VERIFICATION || process.env.VITE_GOOGLE_SITE_VERIFICATION || '').trim();

const templateHtml = await fs.readFile(path.join(distDir, 'index.html'), 'utf8');
const entryServerPath = pathToFileURL(path.join(ssrDir, 'entry-server.js')).href;
const { renderPublicPage } = await import(entryServerPath);

const writeRouteHtml = async (routePath, outFileRelative) => {
  const { headHtml, appHtml } = renderPublicPage(routePath, { siteUrl, googleVerification });
  let html = templateHtml.replace(
    /<!--SEO_HEAD_START-->[\s\S]*?<!--SEO_HEAD_END-->/,
    `<!--SEO_HEAD_START-->\n    ${headHtml}\n    <!--SEO_HEAD_END-->`
  );
  html = html.replace('<!--SSR_OUTLET-->', appHtml);

  const outFile = path.join(distDir, outFileRelative);
  await fs.mkdir(path.dirname(outFile), { recursive: true });
  await fs.writeFile(outFile, html, 'utf8');
};

// 1. Prerender all static public routes, auth noindex routes, blog articles, and 404 page
const targetPaths = [
  ...seoManifest.routes.map((r) => r.path),
  ...seoManifest.articles.map((a) => a.path)
];

for (const routePath of targetPaths) {
  const relFile = routePath === '/' ? 'index.html' : `${routePath.replace(/^\/+/, '')}/index.html`;
  await writeRouteHtml(routePath, relFile);
}

await writeRouteHtml('/__not_found__', '404.html');

// 2. Write static robots.txt and sitemap.xml in dist/ as static-host fallback
const robotsTxt = [
  'User-agent: *',
  'Allow: /',
  'Disallow: /api/',
  'Disallow: /dashboard',
  'Disallow: /login',
  'Disallow: /signup',
  '',
  `Sitemap: ${siteUrl}/sitemap.xml`,
  ''
].join('\n');
await fs.writeFile(path.join(distDir, 'robots.txt'), robotsTxt, 'utf8');

const today = new Date().toISOString().slice(0, 10);
const indexableUrls = [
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

const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${indexableUrls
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
await fs.writeFile(path.join(distDir, 'sitemap.xml'), sitemapXml, 'utf8');

// 3. Remove temporary SSR build artifacts
await fs.rm(ssrDir, { recursive: true, force: true });

console.log(`Prerendered ${targetPaths.length + 1} HTML routes + robots.txt + sitemap.xml for ${siteUrl}`);
