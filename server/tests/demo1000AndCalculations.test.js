require('./helpers/testSecurityEnv');
const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const User = require('../models/User');
const Trade = require('../models/Trade');
const Playbook = require('../models/Playbook');
const Goal = require('../models/Goal');
const authRoutes = require('../routes/authRoutes');
const tradeRoutes = require('../routes/tradeRoutes');
const analyticsRoutes = require('../routes/analyticsRoutes');
const reviewRoutes = require('../routes/reviewRoutes');
const aiRoutes = require('../routes/aiRoutes');
const { attachRequestId, notFoundHandler, errorHandler } = require('../middleware/errorHandler');
const { generateDemoTrades, DEMO_TRADE_COUNT } = require('../utils/demoTradeGenerator');

function buildTestApp() {
  const app = express();
  app.use(attachRequestId);
  app.use(express.json({ limit: '5mb' }));
  app.use('/api/auth', authRoutes);
  app.use('/api/trades', tradeRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/reviews', reviewRoutes);
  app.use('/api/ai', aiRoutes);
  app.use('/api', notFoundHandler);
  app.use(errorHandler);
  return app;
}

async function jsonRequest(baseUrl, method, path, token = null, body = null) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      Connection: 'close',
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

describe('@protrader 1,000-Trade Demo Seed & Full Calculation Verification', () => {
  let mongoServer;
  let server;
  let baseUrl;

  before(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'demo_1000_verification_jwt_secret_key_999';
    mongoServer = await MongoMemoryServer.create();
    const uri = mongoServer.getUri();
    await mongoose.connect(uri);
    await Promise.all([Trade.syncIndexes(), User.syncIndexes(), Goal.syncIndexes()]);

    const app = buildTestApp();
    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });

  beforeEach(async () => {
    await Promise.all([
      Trade.deleteMany({}),
      User.deleteMany({}),
      Playbook.deleteMany({}),
      Goal.deleteMany({})
    ]);
  });

  it('seeds exactly 1,000 deterministic trades for @protrader and verifies KPIs, winrate, win days, breakdowns, reviews, curve, AI coach & pagination', async () => {
    const generated = generateDemoTrades(DEMO_TRADE_COUNT);
    assert.equal(generated.length, 1000);

    // 1. Call POST /api/auth/demo twice to confirm idempotent upgrade & seeding
    const demo1 = await jsonRequest(baseUrl, 'POST', '/api/auth/demo');
    assert.equal(demo1.status, 200);
    assert.equal(demo1.data.success, true);
    assert.equal(demo1.data.user.userId, '@protrader');
    assert.equal(demo1.data.user.isDemo, true);

    const demo2 = await jsonRequest(baseUrl, 'POST', '/api/auth/demo');
    assert.equal(demo2.status, 200);
    const demoToken = demo2.data.token;

    const dbCount = await Trade.countDocuments({ userId: demo2.data.user.id });
    assert.equal(dbCount, 1000, 'Repeated demo logins must maintain exactly 1,000 demo trades');

    // Verify demo read-only protection remains active
    const blockCreate = await jsonRequest(baseUrl, 'POST', '/api/trades', demoToken, {
      tradeName: 'Unauthorized Demo Insert',
      date: '2026-12-21',
      instrument: 'EURUSD',
      result: 'WIN',
      rr: 2
    });
    assert.equal(blockCreate.status, 403);
    assert.equal(blockCreate.data.code, 'DEMO_READ_ONLY');

    // 2. Verify /api/analytics/kpis exact math across all 1,000 trades
    const kpiRes = await jsonRequest(baseUrl, 'GET', '/api/analytics/kpis', demoToken);
    assert.equal(kpiRes.status, 200);
    const s = kpiRes.data.stats;
    assert.equal(s.totalTrades, 1000);
    assert.equal(s.pendingOrUnknownTrades, 0);
    assert.equal(s.winningTrades, 550);
    assert.equal(s.losingTrades, 350);
    assert.equal(s.breakEvenTrades, 100);
    assert.equal(Number(s.winRate.toFixed(4)), 55);
    assert.ok(Math.abs(s.winRateExcludingBE - (550 / 900) * 100) < 0.0001);
    assert.equal(Number(s.lossRate.toFixed(4)), 35);
    assert.equal(Math.round(s.avgLossUSD), -100);
    assert.equal(s.avgWinUSD > 0, true);
    assert.equal(s.totalProfit > 0, true);

    const expectedUsdPF = (s.avgWinUSD * s.winningTrades) / (Math.abs(s.avgLossUSD) * s.losingTrades);
    assert.ok(Math.abs(s.profitFactor - expectedUsdPF) < 0.0001, 'R Profit Factor and USD Profit Factor must agree');

    // 3. Verify /api/analytics/breakdowns sums match 1,000 across every dimension + dynamic MoM R:R trend fields
    const bkRes = await jsonRequest(baseUrl, 'GET', '/api/analytics/breakdowns', demoToken);
    assert.equal(bkRes.status, 200);
    const bk = bkRes.data.data;

    const sumCount = (arr) => (arr || []).reduce((acc, row) => acc + Number(row.count || 0), 0);
    assert.equal(sumCount(bk.setups), 1000);
    assert.equal(sumCount(bk.sessions), 1000);
    assert.equal(sumCount(bk.biases), 1000);
    assert.equal(sumCount(bk.emotions), 1000);
    assert.equal(sumCount(bk.instruments), 1000);
    assert.equal(sumCount(bk.directions), 1000);
    assert.equal(sumCount(bk.riskBuckets), 1000);
    assert.equal(sumCount(bk.monthly), 1000);
    assert.equal(sumCount(bk.yearly), 1000);
    assert.equal(sumCount(bk.weekdays), 1000);
    assert.ok(bk.momTrends.curAvgRR > 0);
    assert.ok(bk.momTrends.lastAvgRR > 0);

    // 4. Verify Calendar Win Days, Loss Days & Break-Even Days across ALL active months
    const uniqueMonths = bk.monthly.map((m) => m._id);
    assert.ok(uniqueMonths.length >= 10, `Expected trades spanning >=10 months, got ${uniqueMonths.length}`);

    const allCalDays = new Map();
    for (const monthStr of uniqueMonths) {
      const calRes = await jsonRequest(baseUrl, 'GET', `/api/analytics/calendar?month=${monthStr}`, demoToken);
      assert.equal(calRes.status, 200);
      for (const [dateKey, entry] of Object.entries(calRes.data.days || {})) {
        if (dateKey.startsWith(monthStr)) {
          allCalDays.set(dateKey, entry);
        }
      }
    }

    let calTotalTrades = 0;
    let winDays = 0;
    let lossDays = 0;
    let beDays = 0;

    for (const dayEntry of allCalDays.values()) {
      calTotalTrades += dayEntry.tradesCount;
      if (dayEntry.profitUSD > 0 || (dayEntry.profitUSD === 0 && dayEntry.pips > 0)) {
        winDays += 1;
      } else if (dayEntry.profitUSD < 0 || (dayEntry.profitUSD === 0 && dayEntry.pips < 0)) {
        lossDays += 1;
      } else {
        beDays += 1;
      }
    }

    assert.equal(allCalDays.size, 250, 'Expected exactly 250 active trading days across the 1,000 trades');
    assert.equal(calTotalTrades, 1000, 'Calendar day totals must equal 1,000 trades');
    assert.equal(winDays, 175, 'Expected exactly 175 net Winning Days');
    assert.equal(lossDays, 50, 'Expected exactly 50 net Losing Days');
    assert.equal(beDays, 25, 'Expected exactly 25 exact Break-Even Days ($0 / 0 pips)');
    assert.equal(Number(((winDays / allCalDays.size) * 100).toFixed(1)), 70.0);

    // 5. Verify /api/trades pagination & quick filter counts across all 1,000 records
    const todayStr = generated[0].date;
    const tradesRes = await jsonRequest(baseUrl, 'GET', `/api/trades?page=1&limit=15&todayDate=${todayStr}`, demoToken);
    assert.equal(tradesRes.status, 200);
    assert.equal(tradesRes.data.trades.length, 15);
    assert.equal(tradesRes.data.totalCount, 1000);
    assert.equal(tradesRes.data.totalPages, 67);
    assert.equal(tradesRes.data.filterCounts['All Trades'], 1000);
    assert.equal(tradesRes.data.filterCounts['Winning Trades'], 550);
    assert.equal(tradesRes.data.filterCounts['Losing Trades'], 350);
    assert.equal(tradesRes.data.filterCounts['Breakeven Trades'], 100);
    assert.equal(tradesRes.data.filterCounts['Pending / Draft'], 0);
    assert.equal(tradesRes.data.filterCounts.Today, 4);

    // Verify last page returns remainder cleanly (66 * 15 = 990 -> page 67 has 10 rows)
    const lastPageRes = await jsonRequest(baseUrl, 'GET', `/api/trades?page=67&limit=15&todayDate=${todayStr}`, demoToken);
    assert.equal(lastPageRes.status, 200);
    assert.equal(lastPageRes.data.trades.length, 10);

    // 6. Verify /api/analytics/equity-curve matches exact cumulative totals across all 1,000 trades
    const curveRes = await jsonRequest(baseUrl, 'GET', '/api/analytics/equity-curve', demoToken);
    assert.equal(curveRes.status, 200);
    const curve = curveRes.data.curve;
    assert.equal(curve.length, 1000);
    assert.equal(curve[curve.length - 1].cumulativePips, s.totalPips);
    assert.ok(Math.abs(curve[curve.length - 1].cumulativeR - s.totalR) < 0.1);
    const curveProfitSum = curve.reduce((sum, pt) => sum + Number(pt.takeProfitUSD || 0), 0);
    assert.equal(curveProfitSum, s.totalProfit);

    // 7. Verify /api/reviews and /api/ai/coach agree with KPI totals
    const [reviewRes, coachRes] = await Promise.all([
      jsonRequest(baseUrl, 'GET', `/api/reviews?todayDate=${todayStr}`, demoToken),
      jsonRequest(baseUrl, 'GET', '/api/ai/coach', demoToken)
    ]);

    assert.equal(reviewRes.status, 200);
    const edge = reviewRes.data.reviews.matrices.strengths.edge;
    const avoid = reviewRes.data.reviews.matrices.avoidance;
    assert.equal(edge.count, 1000);
    assert.equal(edge.wins, 550);
    assert.equal(edge.losses, 350);
    assert.equal(edge.be, 100);
    assert.equal(Number(edge.winRate.toFixed(4)), 55);
    assert.equal(edge.netProfit, s.totalProfit);
    assert.ok(Math.abs(edge.profitFactor - s.profitFactor) < 0.0001);
    assert.equal(avoid.edgeLeak.lossCount, 350);
    assert.equal(avoid.edgeLeak.grossLoss, edge.grossLoss);
    assert.equal(typeof avoid.disciplineLeak.mistakeRatePct, 'number');
    assert.equal(typeof avoid.disciplineLeak.earlyExitPct, 'number');
    assert.equal(reviewRes.data.reviews.daily.tradeCount, 4);

    assert.equal(coachRes.status, 200);
    assert.equal(coachRes.data.data.summary.totalTrades, 1000);
    assert.equal(coachRes.data.data.summary.winRate, 55);
    assert.equal(coachRes.data.data.summary.totalProfitUSD, Math.round(s.totalProfit));
  });
});
