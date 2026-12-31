const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const { createSeoRouter } = require('../routes/seoRoutes');

const startTestServer = async (clientDistPath) => {
  const app = express();
  const { router } = createSeoRouter({ clientDistPath });
  app.use('/', router);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return { server, baseUrl: `http://127.0.0.1:${port}` };
};

test('SEO router serves robots.txt, sitemap.xml, prerendered public HTML, noindex auth pages, and real HTTP 404', async (t) => {
  const distPath = path.resolve(__dirname, '../../client/dist');
  assert.equal(fs.existsSync(path.join(distPath, 'index.html')), true, 'client/dist must be built before running SEO route tests');

  const origSiteUrl = process.env.SITE_URL;
  const origVerify = process.env.GOOGLE_SITE_VERIFICATION;
  const origGa = process.env.GA_MEASUREMENT_ID;
  const origMongo = process.env.MONGODB_URI;

  process.env.SITE_URL = 'https://tradejourn.in';
  process.env.GOOGLE_SITE_VERIFICATION = 'verifyTokenSample12345';
  process.env.GA_MEASUREMENT_ID = 'G-ABC1234567';

  const { server, baseUrl } = await startTestServer(distPath);
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    if (origSiteUrl === undefined) delete process.env.SITE_URL;
    else process.env.SITE_URL = origSiteUrl;
    if (origVerify === undefined) delete process.env.GOOGLE_SITE_VERIFICATION;
    else process.env.GOOGLE_SITE_VERIFICATION = origVerify;
    if (origGa === undefined) delete process.env.GA_MEASUREMENT_ID;
    else process.env.GA_MEASUREMENT_ID = origGa;
    if (origMongo === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = origMongo;
  });

  // 1. robots.txt
  const robotsRes = await fetch(`${baseUrl}/robots.txt`);
  assert.equal(robotsRes.status, 200);
  const robotsTxt = await robotsRes.text();
  assert.match(robotsTxt, /User-agent: \*/);
  assert.match(robotsTxt, /Disallow: \/api\//);
  assert.match(robotsTxt, /Disallow: \/dashboard/);
  assert.match(robotsTxt, /Sitemap: https:\/\/tradejourn\.in\/sitemap\.xml/);

  // 2. sitemap.xml
  const sitemapRes = await fetch(`${baseUrl}/sitemap.xml`);
  assert.equal(sitemapRes.status, 200);
  const sitemapXml = await sitemapRes.text();
  assert.match(sitemapXml, /<loc>https:\/\/tradejourn\.in\/<\/loc>/);
  assert.match(sitemapXml, /<loc>https:\/\/tradejourn\.in\/features<\/loc>/);
  assert.match(sitemapXml, /<loc>https:\/\/tradejourn\.in\/blog\/how-to-calculate-your-trading-win-rate<\/loc>/);
  assert.equal(sitemapXml.includes('/login'), false);
  assert.equal(sitemapXml.includes('/signup'), false);
  assert.equal(sitemapXml.includes('/dashboard'), false);

  // 3. Homepage raw SSR HTML verification
  const homeRes = await fetch(`${baseUrl}/`);
  assert.equal(homeRes.status, 200);
  const homeHtml = await homeRes.text();
  assert.match(homeHtml, /<title>TradeJourn Own Journal Book – Trading Journal &amp; Performance Analytics<\/title>/);
  assert.match(homeHtml, /<link rel="canonical" href="https:\/\/tradejourn\.in\/" \/>/);
  assert.match(homeHtml, /<meta name="robots" content="index, follow" \/>/);
  assert.match(homeHtml, /<meta name="google-site-verification" content="verifyTokenSample12345" \/>/);
  assert.match(homeHtml, /Turn Every Trade Into a Lesson\./);
  assert.match(homeHtml, /application\/ld\+json/);
  assert.equal(homeHtml.includes('MONGODB_URI'), false);

  // 4. Subpage & Blog article raw SSR HTML verification
  const articleRes = await fetch(`${baseUrl}/blog/how-to-calculate-your-trading-win-rate`);
  assert.equal(articleRes.status, 200);
  const articleHtml = await articleRes.text();
  assert.match(articleHtml, /How to Calculate Your Trading Win Rate/);
  assert.match(articleHtml, /<link rel="canonical" href="https:\/\/tradejourn\.in\/blog\/how-to-calculate-your-trading-win-rate" \/>/);
  assert.match(articleHtml, /"@type":"Article"/);

  // 5. Auth & private routes serve noindex
  for (const privRoute of ['/login', '/signup', '/dashboard']) {
    const privRes = await fetch(`${baseUrl}${privRoute}`);
    assert.equal(privRes.status, 200);
    const privHtml = await privRes.text();
    assert.match(privHtml, /<meta name="robots" content="noindex, nofollow" \/>/);
    assert.equal(privHtml.includes('<link rel="canonical"'), false);
  }

  // 6. Unknown routes return real HTTP 404 with noindex
  const notFoundRes = await fetch(`${baseUrl}/non-existent-seo-probe-path`);
  assert.equal(notFoundRes.status, 404);
  assert.equal(notFoundRes.headers.get('x-robots-tag'), 'noindex, nofollow');
  const notFoundHtml = await notFoundRes.text();
  assert.match(notFoundHtml, /Page Not Found/);
  assert.match(notFoundHtml, /<meta name="robots" content="noindex, nofollow" \/>/);
});
