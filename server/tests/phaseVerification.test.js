const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const User = require('../models/User');
const Trade = require('../models/Trade');
const Goal = require('../models/Goal');
const tradeRoutes = require('../routes/tradeRoutes');
const analyticsRoutes = require('../routes/analyticsRoutes');
const reviewRoutes = require('../routes/reviewRoutes');
const goalRoutes = require('../routes/goalRoutes');
const { attachRequestId, notFoundHandler, errorHandler } = require('../middleware/errorHandler');
const { updateGoalSchema } = require('../validators/goalValidators');
const { isValidCalendarDate, isValidTimeHHmm, normalizeTradeResult } = require('../utils/tradeClassification');
const migration002 = require('../migrations/002_trade_schema_and_indexes');

function buildTestApp() {
  const app = express();
  app.use(attachRequestId);
  app.use(express.json({ limit: '5mb' }));
  app.use('/api/trades', tradeRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/reviews', reviewRoutes);
  app.use('/api/goals', goalRoutes);
  app.use('/api', notFoundHandler);
  app.use(errorHandler);
  return app;
}

async function jsonRequest(baseUrl, method, path, token, body = null, extraHeaders = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      Connection: 'close',
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...extraHeaders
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
  return { status: res.status, headers: res.headers, data };
}

function buildBulkTradeDocs(userId, count, startDate = '2026-01-01') {
  const docs = new Array(count);
  const baseDate = new Date(`${startDate}T00:00:00.000Z`).getTime();
  const instruments = ['EURUSD', 'XAUUSD', 'GBPUSD', 'NAS100', 'BTCUSD', 'NIFTY50'];
  const sessions = ['London', 'New York', 'Asian'];
  const ratings = ['A+', 'A', 'B+', 'B'];

  for (let i = 0; i < count; i++) {
    const dayOffset = Math.floor(i / 4) % 360;
    const d = new Date(baseDate + dayOffset * 86400000).toISOString().slice(0, 10);
    const mod = i % 5; // 2 WIN, 2 LOSS, 1 BE per 5 trades -> 40% WIN, 40% LOSS, 20% BE
    const result = mod === 0 || mod === 1 ? 'WIN' : (mod === 2 || mod === 3 ? 'LOSS' : 'BE');
    const isWin = result === 'WIN';
    const isLoss = result === 'LOSS';

    docs[i] = {
      userId,
      tradeName: `Bulk Execution #${i + 1}`,
      date: d,
      time: `${String(8 + (i % 10)).padStart(2, '0')}:15`,
      instrument: instruments[i % instruments.length],
      direction: i % 2 === 0 ? 'Buy' : 'Sell',
      bias: i % 2 === 0 ? 'Bullish' : 'Bearish',
      session: sessions[i % sessions.length],
      setupRating: ratings[i % ratings.length],
      result,
      rr: 2,
      rResult: isWin ? 2 : isLoss ? -1 : 0,
      pips: isWin ? 40 : isLoss ? -20 : 0,
      takeProfit: isWin ? 200 : isLoss ? -100 : 0,
      takeProfitUSD: isWin ? 200 : isLoss ? -100 : 0,
      winFlag: isWin ? 1 : 0,
      lossFlag: isLoss ? 1 : 0,
      earlyExitFlag: 0,
      emotionalTradeFlag: 0,
      mistakes: ['None'],
      isPropTrade: true,
      tradeGrade: 'Elite',
      createdAt: new Date(),
      updatedAt: new Date()
    };
  }
  return docs;
}

describe('Phase 1-11 Full Verification: Direction, Classification, >1k Scale, Dates, Duplicates & Performance', () => {
  let mongoServer;
  let server;
  let baseUrl;
  let userA;
  let userB;
  let tokenA;
  let tokenB;

  before(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'phase_verification_jwt_secret_key_987654';
    mongoServer = await MongoMemoryServer.create();
    const uri = mongoServer.getUri();
    await mongoose.connect(uri);
    await Promise.all([Trade.syncIndexes(), Goal.syncIndexes()]);

    userA = await User.create({
      name: 'Trader Alpha',
      userId: '@traderalpha',
      email: 'alpha@tradejourn.test',
      password: 'StrongPassword123!'
    });
    userB = await User.create({
      name: 'Trader Beta',
      userId: '@traderbeta',
      email: 'beta@tradejourn.test',
      password: 'StrongPassword123!'
    });

    tokenA = jwt.sign({ id: userA._id.toString(), tokenVersion: userA.tokenVersion }, process.env.JWT_SECRET, { expiresIn: '1h' });
    tokenB = jwt.sign({ id: userB._id.toString(), tokenVersion: userB.tokenVersion }, process.env.JWT_SECRET, { expiresIn: '1h' });

    const app = buildTestApp();
    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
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
      Goal.deleteMany({})
    ]);
  });

  it('1 & 2. Persists BUY->SELL and SELL->BUY updates in MongoDB while preserving independent market bias', async () => {
    const createRes = await jsonRequest(baseUrl, 'POST', '/api/trades', tokenA, {
      tradeName: 'Direction Persistence Test',
      date: '2026-04-15',
      time: '09:30',
      instrument: 'EURUSD',
      direction: 'Buy',
      bias: 'Bullish',
      session: 'London',
      result: 'WIN',
      rr: 2,
      pips: 35,
      takeProfit: 200
    });
    assert.equal(createRes.status, 201);
    const id = createRes.data.trade._id;
    assert.equal(createRes.data.trade.direction, 'Buy');
    assert.equal(createRes.data.trade.bias, 'Bullish');

    // Update Buy -> Sell (must persist and keep independent bias Bullish)
    const put1 = await jsonRequest(baseUrl, 'PUT', `/api/trades/${id}`, tokenA, { direction: 'Sell' });
    assert.equal(put1.status, 200);
    assert.equal(put1.data.trade.direction, 'Sell');
    assert.equal(put1.data.trade.bias, 'Bullish');

    // Simulated refresh / re-login read from MongoDB
    const getAfterPut1 = await jsonRequest(baseUrl, 'GET', `/api/trades/${id}`, tokenA);
    assert.equal(getAfterPut1.status, 200);
    assert.equal(getAfterPut1.data.trade.direction, 'Sell');
    assert.equal(getAfterPut1.data.trade.bias, 'Bullish');

    // Update Sell -> Buy (legacy lowercase accepted and normalized)
    const put2 = await jsonRequest(baseUrl, 'PUT', `/api/trades/${id}`, tokenA, { direction: 'buy' });
    assert.equal(put2.status, 200);
    assert.equal(put2.data.trade.direction, 'Buy');

    const dbDoc = await Trade.findById(id).lean();
    assert.equal(dbDoc.direction, 'Buy');
    assert.equal(dbDoc.bias, 'Bullish');
  });

  it('3, 4 & 5. Enforces canonical WIN/LOSS/BE/PENDING classification across filters, KPIs, reviews, and exports', async () => {
    // 1. Real WIN
    await jsonRequest(baseUrl, 'POST', '/api/trades', tokenA, {
      tradeName: 'Clean Win',
      date: '2026-05-10',
      time: '10:00',
      instrument: 'XAUUSD',
      direction: 'Buy',
      result: 'WIN',
      rr: 2.0,
      pips: 50,
      takeProfit: 300
    });

    // 2. LOSS with positive planned RR & positive raw pips entered (must stay LOSS and flip sign!)
    await jsonRequest(baseUrl, 'POST', '/api/trades', tokenA, {
      tradeName: 'Positive Pips Loss',
      date: '2026-05-11',
      time: '11:00',
      instrument: 'EURUSD',
      direction: 'Sell',
      result: 'LOSS',
      rr: 3.0,
      pips: 25,
      takeProfit: 100
    });

    // 3. BE trade (must be excluded from Winning Trades & Losing Trades and contribute 0 profit/pips/PF)
    await jsonRequest(baseUrl, 'POST', '/api/trades', tokenA, {
      tradeName: 'Zero BE Trade',
      date: '2026-05-12',
      time: '12:00',
      instrument: 'GBPUSD',
      direction: 'Buy',
      result: 'BE',
      rr: 2.5,
      pips: 12,
      takeProfit: 80
    });

    // 4. Pending trade with positive RR (must NOT count as WIN or COMPLETED!)
    await jsonRequest(baseUrl, 'POST', '/api/trades', tokenA, {
      tradeName: 'Open Pending Idea',
      date: '2026-05-13',
      time: '13:00',
      instrument: 'NAS100',
      direction: 'Buy',
      result: 'PENDING',
      rr: 4.0,
      pips: 0,
      takeProfit: 0
    });

    // 5. Corrupt legacy doc in MongoDB directly with missing result & positive rr (must classify UNKNOWN, not WIN!)
    await Trade.collection.insertOne({
      userId: userA._id,
      tradeName: 'Legacy Missing Result',
      date: '2026-05-14',
      time: '14:00',
      instrument: 'USDJPY',
      direction: 'Buy',
      rr: 3.0,
      pips: 0,
      takeProfit: 0,
      takeProfitUSD: 0,
      createdAt: new Date(),
      updatedAt: new Date()
    });

    const [winRes, lossRes, beRes, pendRes, kpiRes, revRes] = await Promise.all([
      jsonRequest(baseUrl, 'GET', '/api/trades?view=Winning%20Trades&todayDate=2026-05-14', tokenA),
      jsonRequest(baseUrl, 'GET', '/api/trades?view=Losing%20Trades&todayDate=2026-05-14', tokenA),
      jsonRequest(baseUrl, 'GET', '/api/trades?view=Breakeven%20Trades&todayDate=2026-05-14', tokenA),
      jsonRequest(baseUrl, 'GET', '/api/trades?view=Pending%20%2F%20Draft&todayDate=2026-05-14', tokenA),
      jsonRequest(baseUrl, 'GET', '/api/analytics/kpis', tokenA),
      jsonRequest(baseUrl, 'GET', '/api/reviews?todayDate=2026-05-14', tokenA)
    ]);

    assert.equal(winRes.data.trades.length, 1);
    assert.equal(winRes.data.trades[0].tradeName, 'Clean Win');

    assert.equal(lossRes.data.trades.length, 1);
    assert.equal(lossRes.data.trades[0].tradeName, 'Positive Pips Loss');
    assert.equal(lossRes.data.trades[0].pips, -25);
    assert.equal(lossRes.data.trades[0].takeProfit, -100);

    assert.equal(beRes.data.trades.length, 1);
    assert.equal(beRes.data.trades[0].tradeName, 'Zero BE Trade');
    assert.equal(beRes.data.trades[0].pips, 0);
    assert.equal(beRes.data.trades[0].takeProfit, 0);

    assert.equal(pendRes.data.trades.length, 2);

    // Filter counts consistency and zero overlap
    assert.equal(winRes.data.filterCounts['Winning Trades'], 1);
    assert.equal(winRes.data.filterCounts['Losing Trades'], 1);
    assert.equal(winRes.data.filterCounts['Breakeven Trades'], 1);
    assert.equal(winRes.data.filterCounts['Pending / Draft'], 2);

    // KPI accuracy: 3 completed trades (1 WIN, 1 LOSS, 1 BE)
    const stats = kpiRes.data.stats;
    assert.equal(stats.totalTrades, 3);
    assert.equal(stats.pendingOrUnknownTrades, 2);
    assert.equal(stats.winningTrades, 1);
    assert.equal(stats.losingTrades, 1);
    assert.equal(stats.breakEvenTrades, 1);
    assert.equal(stats.totalProfit, 200); // 300 - 100 + 0 (BE/pending excluded)
    assert.equal(stats.totalPips, 25); // 50 - 25 + 0
    assert.equal(stats.profitFactor, 2.0); // winR 2.0 / lossR 1.0 (BE excluded)

    // Reviews bestTrade is WIN only, worstTrade is LOSS only
    assert.equal(revRes.data.reviews.weekly.bestTrade.tradeName, 'Clean Win');
    assert.equal(revRes.data.reviews.weekly.worstTrade.tradeName, 'Positive Pips Loss');
  });

  it('6 & 7. Handles 0, 10, 1,000, 1,001, and 10,000+ trades accurately with matching Dashboard/Ledger counts & full CSV export', async () => {
    // 0 trades
    const zeroKpi = await jsonRequest(baseUrl, 'GET', '/api/analytics/kpis', tokenA);
    const zeroLedger = await jsonRequest(baseUrl, 'GET', '/api/trades', tokenA);
    assert.equal(zeroKpi.data.stats.totalTrades, 0);
    assert.equal(zeroLedger.data.totalCount, 0);
    assert.equal(zeroLedger.data.filterCounts['All Trades'], 0);

    // 10 trades
    await Trade.insertMany(buildBulkTradeDocs(userA._id, 10), { ordered: false });
    const kpi10 = await jsonRequest(baseUrl, 'GET', '/api/analytics/kpis', tokenA);
    assert.equal(kpi10.data.stats.totalTrades, 10);

    // 1,000 -> 1,001 -> 10,000 trades
    await Trade.insertMany(buildBulkTradeDocs(userA._id, 991, '2026-02-01'), { ordered: false }); // total = 1,001
    const [kpi1001, ledger1001, bk1001, csv1001] = await Promise.all([
      jsonRequest(baseUrl, 'GET', '/api/analytics/kpis', tokenA),
      jsonRequest(baseUrl, 'GET', '/api/trades?limit=20&page=51', tokenA),
      jsonRequest(baseUrl, 'GET', '/api/analytics/breakdowns?year=2026&todayDate=2026-12-01', tokenA),
      jsonRequest(baseUrl, 'GET', '/api/trades/export/csv', tokenA)
    ]);
    assert.equal(kpi1001.data.stats.totalTrades, 1001);
    assert.equal(ledger1001.data.totalCount, 1001);
    assert.equal(ledger1001.data.trades.length, 1); // Page 51 with limit 20 has exactly the 1,001st trade!
    assert.equal(bk1001.data.data.instruments.reduce((s, x) => s + x.count, 0), 1001);
    const csvLines = String(csv1001.data).trim().split(/\r?\n/);
    assert.equal(csvLines.length, 1002); // 1 header + all 1,001 rows (not capped at 1,000!)

    // Expand to 10,000 total trades
    await Trade.insertMany(buildBulkTradeDocs(userA._id, 8999, '2026-03-01'), { ordered: false }); // total = 10,000
    const t0 = Date.now();
    const [kpi10k, ledger10k, cal10k] = await Promise.all([
      jsonRequest(baseUrl, 'GET', '/api/analytics/kpis', tokenA),
      jsonRequest(baseUrl, 'GET', '/api/trades?page=1&limit=15&todayDate=2026-06-15', tokenA),
      jsonRequest(baseUrl, 'GET', '/api/analytics/calendar?month=2026-03', tokenA)
    ]);
    const elapsed10k = Date.now() - t0;

    assert.equal(kpi10k.data.stats.totalTrades, 10000);
    assert.equal(ledger10k.data.totalCount, 10000);
    assert.equal(ledger10k.data.filterCounts['All Trades'], 10000);
    // Exact distribution across 10 + 991 + 8,999 batches (each starting i=0 mod 5 at WIN)
    assert.equal(ledger10k.data.filterCounts['Winning Trades'], 4001);
    assert.equal(ledger10k.data.filterCounts['Losing Trades'], 4000);
    assert.equal(ledger10k.data.filterCounts['Breakeven Trades'], 1999);
    assert.equal(kpi10k.data.stats.winningTrades, 4001);
    assert.equal(kpi10k.data.stats.losingTrades, 4000);
    assert.equal(kpi10k.data.stats.breakEvenTrades, 1999);
    assert.ok(Object.keys(cal10k.data.days).length > 0);

    // Prop Goals challengeSummary accurately evaluates across ALL 10,000 trades without 1,000 cap
    await jsonRequest(baseUrl, 'PUT', '/api/goals', tokenA, {
      isChallengeActive: true,
      challengeStartedAt: '2025-01-01T00:00:00.000Z',
      accountSize: 100000,
      profitTarget: 10000,
      maxLoss: 10000,
      maxDailyLoss: 5000,
      hasConsistencyRule: true,
      consistencyPct: 50,
      minTradingDays: 5
    });
    const goal10k = await jsonRequest(baseUrl, 'GET', '/api/goals?todayDate=2026-06-15', tokenA);
    assert.equal(goal10k.status, 200);
    assert.equal(goal10k.data.challengeSummary.challengeTradesCount, 10000);

    console.log(`[Benchmark] 10,000 trades KPI + Ledger + Calendar parallel latency: ${elapsed10k}ms`);
  });

  it('Scale & Index Benchmark: 100,000 simulated trades use IXSCAN and return paginated query & counts fast', async () => {
    const bulk10k = buildBulkTradeDocs(userA._id, 10000, '2025-01-01');
    for (let batch = 0; batch < 10; batch++) {
      await Trade.collection.insertMany(bulk10k.map(d => ({ ...d })));
    }
    const count = await Trade.countDocuments({ userId: userA._id });
    assert.equal(count, 100000);

    // Check Mongo query plan uses our userId-prefixed compound index (IXSCAN, NOT COLLSCAN!)
    const explain = await Trade.find({ userId: userA._id })
      .sort({ date: -1, time: -1, _id: -1 })
      .skip(0)
      .limit(15)
      .lean()
      .explain('executionStats');

    const winningPlanStr = JSON.stringify(explain.queryPlanner?.winningPlan || {});
    assert.match(winningPlanStr, /IXSCAN/);
    assert.equal(explain.executionStats?.nReturned, 15);
    assert.ok(
      explain.executionStats?.totalDocsExamined <= 15,
      `Expected <= 15 docs examined with covering sort index, got ${explain.executionStats?.totalDocsExamined}`
    );

    const tStart = Date.now();
    const res100k = await jsonRequest(baseUrl, 'GET', '/api/trades?page=1&limit=15&todayDate=2025-06-15', tokenA);
    const ledgerLatency100k = Date.now() - tStart;

    assert.equal(res100k.status, 200);
    assert.equal(res100k.data.totalCount, 100000);
    assert.equal(res100k.data.filterCounts['All Trades'], 100000);
    assert.equal(res100k.data.filterCounts['Winning Trades'], 40000);
    assert.equal(res100k.data.filterCounts['Losing Trades'], 40000);
    assert.equal(res100k.data.filterCounts['Breakeven Trades'], 20000);
    console.log(
      `[Benchmark] 100,000 trades: Ledger latency=${ledgerLatency100k}ms, docsExamined=${explain.executionStats.totalDocsExamined}, executionTimeMillis=${explain.executionStats.executionTimeMillis}`
    );
  });

  it('8 & 9. Rejects invalid calendar dates (2026-02-31, non-leap 2026-02-29) & invalid time, accepts leap-year 2024-02-29', async () => {
    assert.equal(isValidCalendarDate('2026-02-31'), false);
    assert.equal(isValidCalendarDate('2026-02-29'), false);
    assert.equal(isValidCalendarDate('2024-02-29'), true);
    assert.equal(isValidTimeHHmm('24:00'), false);
    assert.equal(isValidTimeHHmm('09:45'), true);

    const badFeb31 = await jsonRequest(baseUrl, 'POST', '/api/trades', tokenA, {
      tradeName: 'Invalid Feb 31',
      date: '2026-02-31',
      time: '10:00',
      instrument: 'EURUSD',
      direction: 'Buy',
      result: 'WIN'
    });
    assert.equal(badFeb31.status, 400);
    assert.equal(badFeb31.data.code, 'VALIDATION_ERROR');

    const badNonLeap = await jsonRequest(baseUrl, 'POST', '/api/trades', tokenA, {
      tradeName: 'Invalid Non-Leap Feb 29',
      date: '2026-02-29',
      time: '10:00',
      instrument: 'EURUSD',
      direction: 'Buy',
      result: 'WIN'
    });
    assert.equal(badNonLeap.status, 400);
    assert.equal(badNonLeap.data.code, 'VALIDATION_ERROR');

    const badTime = await jsonRequest(baseUrl, 'POST', '/api/trades', tokenA, {
      tradeName: 'Invalid Hour 25',
      date: '2026-03-15',
      time: '25:30',
      instrument: 'EURUSD',
      direction: 'Buy',
      result: 'WIN'
    });
    assert.equal(badTime.status, 400);
    assert.equal(badTime.data.code, 'VALIDATION_ERROR');

    const goodLeap = await jsonRequest(baseUrl, 'POST', '/api/trades', tokenA, {
      tradeName: 'Valid Leap Day',
      date: '2024-02-29',
      time: '14:30',
      instrument: 'EURUSD',
      direction: 'Buy',
      result: 'WIN',
      rr: 1.5,
      pips: 20,
      takeProfit: 100
    });
    assert.equal(goodLeap.status, 201);
    assert.equal(goodLeap.data.trade.date, '2024-02-29');

    // Legacy historical ISO date-string doc remains accessible & classifies cleanly
    await Trade.collection.insertOne({
      userId: userA._id,
      tradeName: 'Historical ISO Date Trade',
      date: '2026-10-31T14:30:00.000Z',
      time: '14:30',
      instrument: 'BTCUSD',
      direction: 'Sell',
      result: 'WIN',
      pips: 100,
      takeProfit: 250,
      takeProfitUSD: 250,
      rResult: 2.5,
      createdAt: new Date(),
      updatedAt: new Date()
    });
    const listHist = await jsonRequest(baseUrl, 'GET', '/api/trades', tokenA);
    assert.ok(listHist.data.trades.some(t => t.tradeName === 'Historical ISO Date Trade'));

    // Calendar periods verification: Today vs This Week (Mon-Sun) vs This Month
    // Suppose todayDate is Wednesday 2026-08-05: Monday is 2026-08-03, Month start is 2026-08-01
    await Promise.all([
      jsonRequest(baseUrl, 'POST', '/api/trades', tokenA, { tradeName: 'Cal Today', date: '2026-08-05', time: '09:00', instrument: 'EURUSD', direction: 'Buy', result: 'WIN', takeProfit: 50 }),
      jsonRequest(baseUrl, 'POST', '/api/trades', tokenA, { tradeName: 'Cal Monday', date: '2026-08-03', time: '09:00', instrument: 'EURUSD', direction: 'Buy', result: 'WIN', takeProfit: 50 }),
      jsonRequest(baseUrl, 'POST', '/api/trades', tokenA, { tradeName: 'Cal Saturday Prev Week', date: '2026-08-01', time: '09:00', instrument: 'EURUSD', direction: 'Buy', result: 'WIN', takeProfit: 50 })
    ]);
    const calCheck = await jsonRequest(baseUrl, 'GET', '/api/trades?todayDate=2026-08-05', tokenA);
    assert.equal(calCheck.data.filterCounts['Today'], 1);
    assert.equal(calCheck.data.filterCounts['This Week'], 2); // Mon Aug 03 + Wed Aug 05
    assert.equal(calCheck.data.filterCounts['This Month'], 3); // Aug 01 + Aug 03 + Aug 05
  });

  it('10 & 11. Prevents duplicate trade creation on idempotency retries while allowing separate legitimate identical trades and reporting suspected duplicates without deletion', async () => {
    const idempKey = 'client-retry-id-001';
    const basePayload = {
      tradeName: 'London NY Open Re-Entry',
      date: '2026-06-10',
      time: '08:30',
      instrument: 'XAUUSD',
      direction: 'Buy',
      result: 'WIN',
      rr: 2,
      pips: 40,
      takeProfit: 150
    };

    // Double-click / network retry with same Idempotency-Key -> ONLY 1 DB record created
    const [r1, r2] = await Promise.all([
      jsonRequest(baseUrl, 'POST', '/api/trades', tokenA, basePayload, { 'Idempotency-Key': idempKey }),
      jsonRequest(baseUrl, 'POST', '/api/trades', tokenA, basePayload, { 'Idempotency-Key': idempKey })
    ]);
    assert.ok([200, 201, 409].includes(r1.status));
    assert.ok([200, 201, 409].includes(r2.status));
    assert.equal(await Trade.countDocuments({ userId: userA._id }), 1);

    // Separate intentional re-entry with different client request ID MUST succeed
    const legitimate2 = await jsonRequest(baseUrl, 'POST', '/api/trades', tokenA, {
      ...basePayload,
      clientRequestId: 'client-legitimate-second-entry-002'
    }, { 'Idempotency-Key': 'client-legitimate-second-entry-002' });
    assert.equal(legitimate2.status, 201);
    assert.equal(await Trade.countDocuments({ userId: userA._id }), 2);

    // Non-destructive duplicate detection flags them for review without deleting any trade
    const dupReport = await jsonRequest(baseUrl, 'GET', '/api/trades/duplicates', tokenA);
    assert.equal(dupReport.status, 200);
    assert.equal(dupReport.data.totalSuspectedGroups, 1);
    assert.equal(dupReport.data.duplicateGroups[0].count, 2);
    assert.equal(await Trade.countDocuments({ userId: userA._id }), 2);
  });

  it('15 & 16 & Schema/Migration: Enforces user isolation, strict schema validation, dry-run migration safety & prop goals parity', async () => {
    const aRes = await jsonRequest(baseUrl, 'POST', '/api/trades', tokenA, {
      tradeName: 'User A Confidential',
      date: '2026-07-01',
      time: '09:00',
      instrument: 'XAUUSD',
      direction: 'Buy',
      result: 'WIN',
      pips: 30,
      takeProfit: 300,
      unknownSmuggledField: 'should-not-persist'
    });
    assert.equal(aRes.status, 201);
    const dbDoc = await Trade.findById(aRes.data.trade._id).lean();
    assert.equal(dbDoc.unknownSmuggledField, undefined);

    // Goal validator accepts Challenge fields cleanly and rejects garbage unknown keys via strip
    const parsedGoal = updateGoalSchema.parse({
      isChallengeActive: true,
      accountSize: 25000,
      profitTarget: 1500,
      bogusField: 'drop-me'
    });
    assert.equal(parsedGoal.isChallengeActive, true);
    assert.equal(parsedGoal.accountSize, 25000);
    assert.equal(parsedGoal.bogusField, undefined);

    // User B cannot see User A's trade, KPIs, duplicates, or export
    const [bList, bKpi, bDup, bPut] = await Promise.all([
      jsonRequest(baseUrl, 'GET', '/api/trades', tokenB),
      jsonRequest(baseUrl, 'GET', '/api/analytics/kpis', tokenB),
      jsonRequest(baseUrl, 'GET', '/api/trades/duplicates', tokenB),
      jsonRequest(baseUrl, 'PUT', `/api/trades/${aRes.data.trade._id}`, tokenB, { direction: 'Sell' })
    ]);
    assert.equal(bList.data.totalCount, 0);
    assert.equal(bKpi.data.stats.totalTrades, 0);
    assert.equal(bDup.data.totalSuspectedGroups, 0);
    assert.ok([403, 404].includes(bPut.status));

    // Dry-run migration executes without modifying or deleting documents
    await Trade.collection.insertOne({
      userId: userA._id,
      tradeName: 'Needs Normalization Legacy',
      date: '2026-07-02',
      direction: 'sell',
      result: 'Win',
      pips: -15,
      takeProfit: 50,
      createdAt: new Date(),
      updatedAt: new Date()
    });
    const beforeCount = await Trade.countDocuments({});
    await migration002.up(mongoose.connection.db, { dryRun: true });
    const afterDryRunDoc = await Trade.collection.findOne({ tradeName: 'Needs Normalization Legacy' });
    assert.equal(await Trade.countDocuments({}), beforeCount);
    assert.equal(afterDryRunDoc.result, 'Win'); // Untouched in dry-run!

    // Applying migration normalizes cleanly without deleting any docs
    await migration002.up(mongoose.connection.db, { dryRun: false });
    const afterApplyDoc = await Trade.collection.findOne({ tradeName: 'Needs Normalization Legacy' });
    assert.equal(await Trade.countDocuments({}), beforeCount);
    assert.equal(normalizeTradeResult(afterApplyDoc), 'WIN');
    assert.equal(afterApplyDoc.direction, 'Sell');
  });
});
