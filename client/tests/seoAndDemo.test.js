import test from 'node:test';
import assert from 'node:assert/strict';

import seoManifest from '../src/data/seoManifest.json' with { type: 'json' };
import { BLOG_ARTICLES, getArticleBySlug } from '../src/data/blogArticles.js';
import {
  DEMO_TRADES,
  FEATURED_EXAMPLE_TRADE,
  LANDING_FAQS,
  computeDemoMetrics
} from '../src/data/demoLandingData.js';
import {
  getSchemasForRoute,
  getSeoRouteEntry,
  normalizeSiteUrl,
  renderHeadTagsHtml
} from '../src/seo/seoHelpers.js';
import { getMeasurementId } from '../src/utils/analytics.js';

test('demo dataset calculations remain mathematically consistent across all KPIs', () => {
  const metrics = computeDemoMetrics(DEMO_TRADES);

  assert.equal(metrics.totalTrades, 12);
  assert.equal(metrics.wins, 7);
  assert.equal(metrics.losses, 4);
  assert.equal(metrics.breakEvens, 1);
  assert.equal(metrics.grossProfit, 1090);
  assert.equal(metrics.grossLoss, 510);
  assert.equal(metrics.netProfit, 580);
  assert.equal(metrics.winRate, 58.3);
  assert.equal(metrics.profitFactor, 2.14);
  assert.equal(metrics.maxDrawdownUSD, 410);
  assert.equal(metrics.bestSession?.session, 'London');
  assert.equal(metrics.bestSession?.netProfit, 600);

  const ny = metrics.sessions.find((s) => s.session === 'New York');
  assert.equal(ny?.netProfit, -20);
  assert.equal(FEATURED_EXAMPLE_TRADE.instrument, 'EUR/USD');
  assert.equal(FEATURED_EXAMPLE_TRADE.rResult, 1.5);
  assert.equal(FEATURED_EXAMPLE_TRADE.profitUSD, 150);
});

test('normalizeSiteUrl rejects localhost and placeholder hosts in favor of canonical production domain', () => {
  assert.equal(normalizeSiteUrl('http://localhost:5173'), 'https://tradejourn.in');
  assert.equal(normalizeSiteUrl('http://127.0.0.1:5000/'), 'https://tradejourn.in');
  assert.equal(normalizeSiteUrl('https://your-production-domain.com'), 'https://tradejourn.in');
  assert.equal(normalizeSiteUrl('https://tradejourn.in/'), 'https://tradejourn.in');
});

test('SEO manifest, unique titles, descriptions, indexability, and 404 flags stay consistent', () => {
  const titles = new Set();
  const descriptions = new Set();

  for (const r of [...seoManifest.routes, ...seoManifest.articles]) {
    if (r.indexable) {
      assert.ok(r.title && r.title.length >= 20, `Missing/short title for ${r.path}`);
      assert.ok(r.description && r.description.length >= 50, `Missing/short description for ${r.path}`);
      assert.ok(!titles.has(r.title), `Duplicate title: ${r.title}`);
      assert.ok(!descriptions.has(r.description), `Duplicate description: ${r.description}`);
      titles.add(r.title);
      descriptions.add(r.description);
    }
  }

  assert.equal(getSeoRouteEntry('/').indexable, true);
  assert.equal(getSeoRouteEntry('/login').indexable, false);
  assert.equal(getSeoRouteEntry('/signup').indexable, false);
  assert.equal(getSeoRouteEntry('/dashboard').indexable, false);

  const unknown = getSeoRouteEntry('/this-route-does-not-exist');
  assert.equal(unknown.notFound, true);
  assert.equal(unknown.indexable, false);
});

test('blog articles include complete sections, FAQs, and match manifest metadata', () => {
  assert.equal(BLOG_ARTICLES.length, 5);
  for (const article of BLOG_ARTICLES) {
    const resolved = getArticleBySlug(article.slug);
    assert.ok(resolved);
    assert.ok(Array.isArray(resolved.sections) && resolved.sections.length >= 3);
    assert.ok(Array.isArray(resolved.faqs) && resolved.faqs.length >= 2);
    assert.ok(resolved.intro && resolved.conclusion);
  }
});

test('structured JSON-LD schemas avoid fabricated ratings/reviews and emit valid head HTML', () => {
  const homeRoute = getSeoRouteEntry('/');
  const homeSchemas = getSchemasForRoute(homeRoute, { faqs: LANDING_FAQS, siteUrl: 'https://tradejourn.in' });
  const types = homeSchemas.map((s) => s['@type']);
  assert.deepEqual(types, ['Organization', 'WebSite', 'SoftwareApplication', 'FAQPage']);

  const serializedHome = JSON.stringify(homeSchemas);
  assert.equal(serializedHome.includes('aggregateRating'), false);

  const headHtml = renderHeadTagsHtml(homeRoute, {
    siteUrl: 'https://tradejourn.in',
    schemas: homeSchemas
  });
  assert.match(headHtml, /<link rel="canonical" href="https:\/\/tradejourn\.in\/" \/>/);
  assert.match(headHtml, /<meta name="robots" content="index, follow" \/>/);
  assert.match(headHtml, /https:\/\/tradejourn\.in\/og-preview\.png/);
  assert.equal(getMeasurementId(), '');
});
