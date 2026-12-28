require('./helpers/testSecurityEnv');
const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const User = require('../models/User');
const Trade = require('../models/Trade');
const analyticsRoutes = require('../routes/analyticsRoutes');
const reviewRoutes = require('../routes/reviewRoutes');
const { attachRequestId, notFoundHandler, errorHandler } = require('../middleware/errorHandler');

function buildApp() {
  const app = express();
  app.use(attachRequestId);
  app.use(express.json({ limit: '5mb' }));
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/reviews', reviewRoutes);
  app.use('/api', notFoundHandler);
  app.use(errorHandler);
  return app;
}

async function getJson(baseUrl, path, token) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'GET',
    headers: {
      Connection: 'close',
      Authorization: `Bearer ${token}`
    }
  });
  return { status: res.status, data: await res.json() };
}

describe('Cross-Endpoint Mathematical & Formula Accuracy Audit', () => {
  let mongoServer;
  let server;
  let baseUrl;
  let trader;
  let token;

  before(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'formula_audit_secret_987654321';
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    await Promise.all([Trade.syncIndexes(), User.syncIndexes()]);

    trader = await User.create({
      name: 'Formula Auditor',
      userId: '@formulaauditor',
      email: 'audit@tradejourn.test',
      password: 'StrongPassword123!'
    });
    token = jwt.sign({ id: trader._id.toString(), tokenVersion: trader.tokenVersion }, process.env.JWT_SECRET, { expiresIn: '1h' });

    await new Promise((resolve) => {
      server = http.createServer(buildApp());
      server.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) await new Promise((r) => server.close(r));
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });

  beforeEach(async () => {
    await Trade.deleteMany({ userId: trader._id });
  });

  it('handles 0-trade account safely with finite zeros across all analytics and reviews endpoints', async () => {
    const todayDate = '2026-12-28';
    const [kpis, breakdowns, earlyExits, curve, cal, reviews] = await Promise.all([
      getJson(baseUrl, '/api/analytics/kpis', token),
      getJson(baseUrl, `/api/analytics/breakdowns?todayDate=${todayDate}`, token),
      getJson(baseUrl, '/api/analytics/early-exits', token),
      getJson(baseUrl, '/api/analytics/equity-curve', token),
      getJson(baseUrl, '/api/analytics/calendar?month=2026-12', token),
      getJson(baseUrl, `/api/reviews?todayDate=${todayDate}`, token)
    ]);

    assert.equal(kpis.status, 200);
    assert.equal(kpis.data.stats.totalTrades, 0);
    assert.equal(kpis.data.stats.totalProfit, 0);
    assert.equal(kpis.data.stats.winRate, 0);
    assert.equal(kpis.data.stats.profitFactor, 0);
    assert.equal(kpis.data.stats.earlyExitCount, 0);
    assert.equal(kpis.data.stats.disciplineScoreAverage, 0);

    assert.equal(breakdowns.status, 200);
    assert.equal(breakdowns.data.data.setups.length, 0);
    assert.equal(earlyExits.data.data.earlyExitCount, 0);
    assert.equal(curve.data.curve.length, 0);
    assert.deepEqual(cal.data.days, {});

    assert.equal(reviews.data.reviews.daily.hasData, false);
    assert.equal(reviews.data.reviews.weekly.hasData, false);
    assert.equal(reviews.data.reviews.monthly.hasData, false);
    assert.equal(reviews.data.reviews.yearly.hasData, false);
    assert.equal(reviews.data.reviews.matrices, null);
  });

  it('maintains exact mathematical parity across KPIs, Breakdowns, Early Exits, Equity Curve, Calendar, and Reviews', async () => {
    const todayDate = '2026-12-28';

    await Trade.create([
      // T1: Daily WIN (+500 USD, +50 pips, +2.5R, discipline 100)
      {
        userId: trader._id,
        tradeName: 'eurusd281220260900',
        date: '2026-12-28',
        time: '09:00',
        instrument: 'EURUSD',
        direction: 'Buy',
        bias: 'Bullish',
        session: 'London',
        setupRating: 'A+',
        confirmation: 'Yes',
        emotion: 'Calm',
        mistakes: ['None'],
        reasonEarlyExit: 'None',
        result: 'WIN',
        rr: 2.5,
        takeProfit: 500,
        pips: 50
      },
      // T2: Daily WIN (+300 USD, +30 pips, +1.5R, discipline 100)
      {
        userId: trader._id,
        tradeName: 'xauusd281220261400',
        date: '2026-12-28',
        time: '14:00',
        instrument: 'XAUUSD',
        direction: 'Sell',
        bias: 'Bearish',
        session: 'London',
        setupRating: 'A',
        confirmation: 'Yes',
        emotion: 'Focused',
        mistakes: ['None'],
        reasonEarlyExit: 'None',
        result: 'WIN',
        rr: 1.5,
        takeProfit: 300,
        pips: 30
      },
      // T3: Weekly BE (0 USD, 0 pips, 0R, discipline 87.5 -> 25+12.5+25+25)
      {
        userId: trader._id,
        tradeName: 'gbpusd261220261000',
        date: '2026-12-26',
        time: '10:00',
        instrument: 'GBPUSD',
        direction: 'Buy',
        bias: 'Neutral',
        session: 'London',
        setupRating: 'B',
        confirmation: 'Partial',
        emotion: 'Calm',
        mistakes: ['None'],
        reasonEarlyExit: 'None',
        result: 'BE',
        rr: 2,
        takeProfit: 200, // Planned target should be zeroed for BE realized output
        pips: 20
      },
      // T4: Weekly LOSS (-200 USD, -25 pips, -1R, discipline 0, Early Exit)
      {
        userId: trader._id,
        tradeName: 'btcusd231220260400',
        date: '2026-12-23',
        time: '04:00',
        instrument: 'BTCUSD',
        direction: 'Buy',
        bias: 'Bullish',
        session: 'Asian',
        setupRating: 'C',
        confirmation: 'No',
        emotion: 'Fear',
        mistakes: ['FOMO'],
        reasonEarlyExit: 'News Fear',
        result: 'LOSS',
        rr: 2,
        takeProfit: 200, // Positive input on LOSS must negate to -200
        pips: 25
      },
      // T5: Monthly LOSS (-300 USD, -30 pips, -1R, discipline 0, Early Exit)
      {
        userId: trader._id,
        tradeName: 'xauusd101220261600',
        date: '2026-12-10',
        time: '16:00',
        instrument: 'XAUUSD',
        direction: 'Sell',
        bias: 'Bearish',
        session: 'New York',
        setupRating: 'D',
        confirmation: 'No',
        emotion: 'Revenge',
        mistakes: ['Revenge Trading'],
        reasonEarlyExit: 'Manual Cut',
        result: 'LOSS',
        rr: 1,
        takeProfit: -300,
        pips: -30
      },
      // T6: Yearly WIN (+400 USD, +40 pips, +2R, discipline 100)
      {
        userId: trader._id,
        tradeName: 'eurusd150620261330',
        date: '2026-06-15',
        time: '13:30',
        instrument: 'EURUSD',
        direction: 'Buy',
        bias: 'Bullish',
        session: 'London + New York',
        setupRating: 'A+',
        confirmation: 'Yes',
        emotion: 'Calm',
        mistakes: ['None'],
        reasonEarlyExit: 'None',
        result: 'WIN',
        rr: 2,
        takeProfit: 400,
        pips: 40
      },
      // T7: PENDING trade must be excluded from all realized aggregations
      {
        userId: trader._id,
        tradeName: 'nas100281220261700',
        date: '2026-12-28',
        time: '17:00',
        instrument: 'NAS100',
        direction: 'Buy',
        session: 'New York',
        setupRating: 'A+',
        result: 'PENDING',
        rr: 10,
        takeProfit: 9999,
        pips: 999
      },
      // T8: DRAFT trade must be excluded from all realized aggregations
      {
        userId: trader._id,
        tradeName: 'eurusd281220261730',
        date: '2026-12-28',
        time: '17:30',
        instrument: 'EURUSD',
        direction: 'Sell',
        session: 'London',
        setupRating: 'C',
        journalStatus: 'draft',
        result: '',
        rr: 5,
        takeProfit: 5555,
        pips: 500
      }
    ]);

    const [kpis, breakdowns, earlyExits, curve, cal, reviews] = await Promise.all([
      getJson(baseUrl, '/api/analytics/kpis', token),
      getJson(baseUrl, `/api/analytics/breakdowns?todayDate=${todayDate}`, token),
      getJson(baseUrl, '/api/analytics/early-exits', token),
      getJson(baseUrl, '/api/analytics/equity-curve', token),
      getJson(baseUrl, '/api/analytics/calendar?month=2026-12', token),
      getJson(baseUrl, `/api/reviews?todayDate=${todayDate}`, token)
    ]);

    assert.equal(kpis.status, 200);
    const s = kpis.data.stats;
    assert.equal(s.totalTrades, 6);
    assert.equal(s.pendingOrUnknownTrades, 2);
    assert.equal(s.winningTrades, 3);
    assert.equal(s.losingTrades, 2);
    assert.equal(s.breakEvenTrades, 1);
    assert.equal(s.winRate, 50);
    assert.equal(s.winRateExcludingBE, 60);
    assert.equal(s.totalProfit, 700);
    assert.ok(Math.abs(s.avgProfit - (700 / 6)) < 1e-6);
    assert.equal(s.avgWinUSD, 400);
    assert.equal(s.avgLossUSD, -250);
    assert.equal(s.bestTradeUSD, 500);
    assert.equal(s.worstTradeUSD, -300);
    assert.equal(s.totalPips, 65);
    assert.equal(s.pipsGain, 120);
    assert.equal(s.loosePips, 55);
    assert.equal(s.totalR, 4);
    assert.equal(s.profitFactor, 3);
    assert.equal(s.earlyExitCount, 2);
    assert.ok(Math.abs(s.disciplineScoreAverage - (387.5 / 6)) < 1e-6);

    // Cross-check Early Exits endpoint against KPIs
    assert.equal(earlyExits.data.data.totalTrades, 6);
    assert.equal(earlyExits.data.data.earlyExitCount, 2);
    assert.ok(Math.abs(earlyExits.data.data.pct - (2 / 6) * 100) < 1e-6);

    // Cross-check Equity Curve totals against KPIs
    const c = curve.data.curve;
    assert.equal(c.length, 6);
    assert.equal(c[c.length - 1].cumulativeR, 4);
    assert.equal(c[c.length - 1].cumulativePips, 65);
    assert.equal(c.reduce((acc, pt) => acc + pt.takeProfitUSD, 0), 700);

    // Cross-check Breakdowns sums against KPIs (no double counting, PENDING/DRAFT excluded)
    const bd = breakdowns.data.data;
    assert.equal(bd.sessions.reduce((sum, x) => sum + x.count, 0), 6);
    assert.equal(bd.sessions.reduce((sum, x) => sum + x.totalProfit, 0), 700);
    assert.equal(bd.setups.reduce((sum, x) => sum + x.totalProfit, 0), 700);
    assert.equal(bd.directions.reduce((sum, x) => sum + x.totalProfit, 0), 700);
    assert.equal(bd.instruments.reduce((sum, x) => sum + x.totalProfit, 0), 700);
    assert.equal(bd.mistakes.length, 2);

    // Cross-check Calendar 2026-12 sums against Monthly Review (2026-11-28..2026-12-28)
    const decDays = Object.values(cal.data.days);
    assert.equal(decDays.reduce((sum, d) => sum + d.tradesCount, 0), 5);
    assert.equal(decDays.reduce((sum, d) => sum + d.profitUSD, 0), 300);

    // Cross-check /api/reviews across all 4 periods and all-time matrices
    const r = reviews.data.reviews;
    assert.equal(r.daily.tradeCount, 2);
    assert.equal(r.daily.wins, 2);
    assert.equal(r.daily.losses, 0);
    assert.equal(r.daily.totalProfitUSD, 800);
    assert.equal(r.daily.hasLosses, false);
    assert.equal(r.daily.worstTrade, null);
    assert.deepEqual(r.daily.dateRange, { startDate: '2026-12-28', endDate: '2026-12-28' });

    assert.equal(r.weekly.tradeCount, 4);
    assert.equal(r.weekly.wins, 2);
    assert.equal(r.weekly.losses, 1);
    assert.equal(r.weekly.be, 1);
    assert.equal(r.weekly.totalProfitUSD, 600);
    assert.equal(r.weekly.earlyExits, 1);
    assert.equal(r.weekly.avgDiscipline, 71.875);

    assert.equal(r.monthly.tradeCount, 5);
    assert.equal(r.monthly.totalProfitUSD, 300);
    assert.equal(r.monthly.earlyExits, 2);
    assert.equal(r.monthly.avgDiscipline, 57.5);

    assert.equal(r.yearly.tradeCount, 6);
    assert.equal(r.yearly.wins, 3);
    assert.equal(r.yearly.losses, 2);
    assert.equal(r.yearly.be, 1);
    assert.equal(r.yearly.totalProfitUSD, 700);
    assert.equal(r.yearly.earlyExits, 2);
    assert.ok(Math.abs(r.yearly.avgDiscipline - s.disciplineScoreAverage) < 1e-6);

    // Verify Strengths/Weaknesses matrices multi-item expansion & break-even threshold rules
    assert.equal(r.matrices.totalCount, 6);
    assert.equal(r.matrices.strengths.edge.netProfit, 700);
    assert.ok(Math.abs(r.matrices.strengths.habits.avgDiscipline - s.disciplineScoreAverage) < 1e-6);
    assert.equal(r.matrices.avoidance.allSessions.map((x) => x.name).join(','), 'New York,Asian');
    assert.equal(r.matrices.avoidance.allSetups.map((x) => x.name).join(','), 'D,C');
    // XAUUSD (+300 and -300 = 0, 1W vs 1L) is NOT dragging; only BTCUSD (-200) is
    assert.deepEqual(r.matrices.avoidance.allInstruments.map((x) => x.name), ['BTCUSD']);
    assert.deepEqual(r.matrices.avoidance.disciplineLeak.rankedMistakes.map((x) => x.name), ['Revenge Trading', 'FOMO']);
  });
});
