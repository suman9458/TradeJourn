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
const goalRoutes = require('../routes/goalRoutes');
const tradeRoutes = require('../routes/tradeRoutes');
const { attachRequestId, errorHandler } = require('../middleware/errorHandler');

const jsonRequest = async (baseUrl, method, path, token, body) => {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });
  const data = await res.json();
  return { status: res.status, data };
};

describe('Prop Firm Challenge Persistence & Calculation Suite', () => {
  let mongoServer;
  let server;
  let baseUrl;
  let realUser;
  let demoUser;
  let realToken;
  let demoToken;

  before(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'prop_goals_test_secret_1234567890';
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    await Promise.all([Trade.syncIndexes(), User.syncIndexes(), Goal.syncIndexes()]);

    realUser = await User.create({
      name: 'Prop Trader',
      userId: '@prop_trader_test',
      email: 'prop.trader@example.com',
      password: 'Password123!'
    });
    demoUser = await User.create({
      name: 'Pro Trader (Demo)',
      userId: '@pro_demo_test',
      email: 'protrader@tradejourn.com',
      role: 'demo',
      isDemo: true,
      password: 'Password123!'
    });

    realToken = jwt.sign(
      { id: realUser._id.toString(), tokenVersion: 0 },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    demoToken = jwt.sign(
      { id: demoUser._id.toString(), tokenVersion: 0 },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    const app = express();
    app.use(express.json());
    app.use(attachRequestId);
    app.use('/api/goals', goalRoutes);
    app.use('/api/trades', tradeRoutes);
    app.use(errorHandler);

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
    if (server) await new Promise((r) => server.close(r));
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });

  beforeEach(async () => {
    await Promise.all([Trade.deleteMany({}), Goal.deleteMany({})]);
  });

  it('counts profit/loss strictly after prop challenge enable, excludes previous trades, and stays ON until turned OFF', async () => {
    // Seed 3 previous trades BEFORE turning Prop Challenge ON (should NOT count)
    const prevDates = ['2026-12-20', '2026-12-21', '2026-12-22'];
    for (let i = 0; i < prevDates.length; i++) {
      await jsonRequest(baseUrl, 'POST', '/api/trades', realToken, {
        tradeName: `Pre-Challenge Trade #${i + 1}`,
        date: prevDates[i],
        time: '10:30',
        instrument: 'EURUSD',
        direction: 'Buy',
        result: 'WIN',
        rr: 2,
        pips: 25,
        takeProfit: 3000
      });
    }

    // Small delay so pre-challenge createdAt is strictly before server challengeStartedAt
    await new Promise((r) => setTimeout(r, 40));

    // Enable Prop Firm Challenge ON with startNow: true (server stamps challengeStartedAt)
    const enableRes = await jsonRequest(baseUrl, 'PUT', '/api/goals?todayDate=2026-12-26', realToken, {
      isChallengeActive: true,
      startNow: true,
      accountSize: 50000,
      profitTarget: 5000,
      maxLoss: 5000,
      maxDailyLoss: 2500,
      hasConsistencyRule: true,
      consistencyPct: 50,
      minTradingDays: 2
    });

    assert.equal(enableRes.status, 200);
    assert.equal(enableRes.data.goal.isChallengeActive, true);
    assert.ok(enableRes.data.goal.challengeStartedAt);
    assert.equal(enableRes.data.challengeSummary.challengeTradesCount, 0);
    assert.equal(enableRes.data.challengeSummary.totalNetProfitUSD, 0);

    await new Promise((r) => setTimeout(r, 40));

    // Log 2 winning trades + 1 losing trade + 1 non-prop trade AFTER enabling ON
    await jsonRequest(baseUrl, 'POST', '/api/trades', realToken, {
      tradeName: 'Post-Enable Prop Win #1',
      date: '2026-12-25',
      time: '09:00',
      instrument: 'EURUSD',
      direction: 'Buy',
      result: 'WIN',
      rr: 2,
      pips: 30,
      takeProfit: 3000
    });
    await jsonRequest(baseUrl, 'POST', '/api/trades', realToken, {
      tradeName: 'Post-Enable Prop Loss #1',
      date: '2026-12-25',
      time: '12:00',
      instrument: 'GBPUSD',
      direction: 'Sell',
      result: 'LOSS',
      rr: 1,
      pips: -15,
      takeProfit: -400
    });
    await jsonRequest(baseUrl, 'POST', '/api/trades', realToken, {
      tradeName: 'Post-Enable Prop Win #2',
      date: '2026-12-26',
      time: '10:30',
      instrument: 'XAUUSD',
      direction: 'Buy',
      result: 'WIN',
      rr: 2,
      pips: 28,
      takeProfit: 2700
    });
    await jsonRequest(baseUrl, 'POST', '/api/trades', realToken, {
      tradeName: 'Excluded Personal Trade',
      date: '2026-12-26',
      time: '12:00',
      instrument: 'BTCUSD',
      direction: 'Buy',
      result: 'WIN',
      rr: 2,
      pips: 40,
      takeProfit: 5000,
      isPropTrade: false
    });

    // Subsequent GET /api/goals keeps ON state and counts ONLY the 3 post-enable prop trades
    const getAfter = await jsonRequest(baseUrl, 'GET', '/api/goals?todayDate=2026-12-26', realToken);
    assert.equal(getAfter.status, 200);
    assert.equal(getAfter.data.goal.isChallengeActive, true);
    assert.equal(getAfter.data.challengeSummary.challengeTradesCount, 3);
    assert.equal(getAfter.data.challengeSummary.totalNetProfitUSD, 5300);
    assert.equal(getAfter.data.challengeSummary.worstDailyLossUSD, 0);
    assert.equal(getAfter.data.challengeSummary.todayNetPnL, 2700);
    assert.equal(getAfter.data.challengeSummary.uniqueTradingDays, 2);

    // Explicitly turning OFF clears challengeStartedAt & stops evaluation
    const disableRes = await jsonRequest(baseUrl, 'PUT', '/api/goals?todayDate=2026-12-26', realToken, {
      isChallengeActive: false
    });
    assert.equal(disableRes.status, 200);
    assert.equal(disableRes.data.goal.isChallengeActive, false);
    assert.equal(disableRes.data.goal.challengeStartedAt, null);
    assert.equal(disableRes.data.challengeSummary.challengeTradesCount, 0);
    assert.equal(disableRes.data.challengeSummary.totalNetProfitUSD, 0);
  });

  it('supports read-only previewActive computation for Demo account without mutating DB Goal', async () => {
    await Trade.create([
      {
        userId: demoUser._id,
        tradeName: 'Demo Prop #1',
        date: '2026-12-25',
        time: '09:00',
        instrument: 'XAUUSD',
        direction: 'Buy',
        result: 'WIN',
        rr: 2,
        pips: 35,
        takeProfit: 1200,
        takeProfitUSD: 1200,
        isPropTrade: true
      },
      {
        userId: demoUser._id,
        tradeName: 'Demo Prop #2',
        date: '2026-12-26',
        time: '11:00',
        instrument: 'EURUSD',
        direction: 'Sell',
        result: 'LOSS',
        rr: 1,
        pips: -15,
        takeProfit: -300,
        takeProfitUSD: -300,
        isPropTrade: true
      }
    ]);

    const res = await jsonRequest(
      baseUrl,
      'GET',
      '/api/goals?todayDate=2026-12-26&previewActive=true&previewStartedAt=null',
      demoToken
    );

    assert.equal(res.status, 200);
    // DB goal stays untouched (false), while summary accurately evaluates demo trades
    assert.equal(res.data.goal.isChallengeActive, false);
    assert.equal(res.data.challengeSummary.challengeTradesCount, 2);
    assert.equal(res.data.challengeSummary.totalNetProfitUSD, 900);
    assert.equal(res.data.challengeSummary.worstDailyLossUSD, 300);
    assert.equal(res.data.challengeSummary.todayNetPnL, -300);
    assert.equal(res.data.challengeSummary.uniqueTradingDays, 2);
  });
});
