require('./helpers/testSecurityEnv');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'competition_test_jwt_secret_2026';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const User = require('../models/User');
const Trade = require('../models/Trade');
const MT5Account = require('../models/MT5Account');
const TradeAuditLog = require('../models/TradeAuditLog');
const tradeRoutes = require('../routes/tradeRoutes');
const competitionRoutes = require('../routes/competitionRoutes');
const { attachRequestId, notFoundHandler, errorHandler } = require('../middleware/errorHandler');
const { signTradeMetadata } = require('../utils/tradeIntegrity');

function buildTestApp() {
  const app = express();
  app.use(attachRequestId);
  app.use(express.json({ limit: '5mb' }));
  app.use('/api/trades', tradeRoutes);
  app.use('/api/competition', competitionRoutes);
  app.use('/api', notFoundHandler);
  app.use(errorHandler);
  return app;
}

function signToken(user) {
  return jwt.sign(
    {
      id: user._id.toString(),
      role: user.role,
      tokenVersion: user.tokenVersion || 0
    },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
}

async function jsonRequest(baseUrl, method, path, { token, body } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      Connection: 'close',
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body !== undefined ? JSON.stringify(body) : undefined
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

describe('Competition Leaderboard API (Top 3 Stage + Top 100 Live Standings)', () => {
  let mongoServer;
  let server;
  let baseUrl;

  before(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    await Promise.all([
      User.init(),
      Trade.init(),
      MT5Account.init(),
      TradeAuditLog.init()
    ]);

    const app = buildTestApp();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await mongoose.disconnect();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      Trade.deleteMany({}),
      MT5Account.deleteMany({}),
      TradeAuditLog.deleteMany({})
    ]);
  });

  it('caps standings at 100 (3 stage + 97 remaining), excludes demo & tampered trades, hides all PII, and reports rank > 100 accurately', async () => {
    // 1. Insert 105 synthetic active users cleanly
    const userDocs = [];
    for (let i = 1; i <= 105; i++) {
      userDocs.push({
        name: `Trader ${String(i).padStart(3, '0')}`,
        userId: `@trader_${String(i).padStart(3, '0')}`,
        email: `trader${i}@private-pii.example`,
        phoneNumber: `+9198000${String(i).padStart(5, '0')}`,
        dob: '1995-04-12',
        password: 'TestPassword@123',
        role: 'user'
      });
    }

    const demoUser = await User.create({
      name: 'Pro Trader',
      userId: '@protrader',
      email: 'protrader@tradejourn.com',
      password: 'DemoPassword@123',
      role: 'demo'
    });

    const zeroTradeUser = await User.create({
      name: 'Observer Zero',
      userId: '@observer_zero',
      email: 'zero@example.com',
      password: 'TestPassword@123',
      role: 'user'
    });

    const createdUsers = await User.create(userDocs);

    // 2. Insert signed verified trades: Trader i earns $(i * 100), so Trader 105 = #1 ($10,500) .. Trader 006 = #100 ($600)
    const tradeDocs = [];
    for (let i = 1; i <= 105; i++) {
      const owner = createdUsers[i - 1];
      const doc = {
        _id: new mongoose.Types.ObjectId(),
        userId: owner._id,
        tradeName: `Verified Setup ${i}`,
        date: '2026-12-28',
        time: '10:30',
        instrument: 'XAUUSD',
        direction: 'Buy',
        bias: 'Bullish',
        session: 'London',
        result: 'WIN',
        rr: 2,
        rResult: 2,
        pips: i * 2,
        takeProfit: i * 100,
        takeProfitUSD: i * 100,
        winFlag: 1,
        lossFlag: 0,
        recordVersion: 1,
        createdAt: new Date()
      };
      signTradeMetadata(doc);
      tradeDocs.push(doc);
    }

    // Add a demo trade worth +$999,999 -> MUST be excluded from competition
    const demoTrade = {
      _id: new mongoose.Types.ObjectId(),
      userId: demoUser._id,
      tradeName: 'Demo Inflated Trade',
      date: '2026-12-28',
      time: '11:00',
      instrument: 'NAS100',
      direction: 'Buy',
      result: 'WIN',
      rr: 10,
      rResult: 10,
      pips: 500,
      takeProfit: 999999,
      takeProfitUSD: 999999,
      winFlag: 1,
      recordVersion: 1,
      createdAt: new Date()
    };
    signTradeMetadata(demoTrade);
    tradeDocs.push(demoTrade);

    // Add a TAMPERED +$5,000,000 trade for Trader 001 (normally rank #105 at $100) -> MUST be excluded!
    const tamperedCheatTrade = {
      _id: new mongoose.Types.ObjectId(),
      userId: createdUsers[0]._id,
      tradeName: 'Cheat Tampered Trade',
      date: '2026-12-29',
      time: '12:00',
      instrument: 'XAUUSD',
      direction: 'Buy',
      result: 'WIN',
      rr: 50,
      rResult: 50,
      pips: 5000,
      takeProfit: 5000000,
      takeProfitUSD: 5000000,
      winFlag: 1,
      recordVersion: 1,
      createdAt: new Date(),
      integritySignature: 'a'.repeat(64), // forged/mismatch signature!
      integrityVersion: 1,
      integrityKeyVersion: 1,
      integrityUpdatedAt: new Date()
    };
    tradeDocs.push(tamperedCheatTrade);

    await Trade.collection.insertMany(tradeDocs);

    // Connect MT5 for Trader 105 (#1) to verify mt5Verified flag
    await MT5Account.create({
      userId: createdUsers[104]._id,
      accountName: 'Live ECN',
      serverName: 'Exness-MT5Real7',
      login: '888111222',
      apiKeyHash: 'secret-connector-key',
      status: 'connected',
      balance: 50000,
      equity: 50000
    });

    // Request leaderboard as Trader 001 (Rank #105, outside Top 100, with 1 tampered trade attempted)
    const trader001Res = await jsonRequest(baseUrl, 'GET', '/api/competition/leaderboard', {
      token: signToken(createdUsers[0])
    });

    assert.equal(trader001Res.status, 200);
    assert.equal(trader001Res.data.success, true);
    assert.equal(trader001Res.data.podium.length, 3, 'Upper stage must have strictly top 3');
    assert.equal(trader001Res.data.standings.length, 97, 'Remaining list must fill ranks 4..100 cleanly');
    assert.equal(trader001Res.data.stats.displayedCount, 100);
    assert.equal(trader001Res.data.stats.totalRankedTraders, 105);

    // Verify Top 3 Stage accuracy
    assert.equal(trader001Res.data.podium[0].rank, 1);
    assert.equal(trader001Res.data.podium[0].userId, '@trader_105');
    assert.equal(trader001Res.data.podium[0].netPnL, 10500);
    assert.equal(trader001Res.data.podium[0].mt5Verified, true);

    assert.equal(trader001Res.data.podium[1].rank, 2);
    assert.equal(trader001Res.data.podium[1].userId, '@trader_104');
    assert.equal(trader001Res.data.podium[1].netPnL, 10400);

    assert.equal(trader001Res.data.podium[2].rank, 3);
    assert.equal(trader001Res.data.podium[2].userId, '@trader_103');
    assert.equal(trader001Res.data.podium[2].netPnL, 10300);

    // Verify Standings start at #4 and end at #100
    assert.equal(trader001Res.data.standings[0].rank, 4);
    assert.equal(trader001Res.data.standings[0].userId, '@trader_102');
    assert.equal(trader001Res.data.standings[96].rank, 100);
    assert.equal(trader001Res.data.standings[96].userId, '@trader_006');
    assert.equal(trader001Res.data.standings[96].netPnL, 600);

    // Verify zero PII exposed anywhere in podium or standings
    const allDisplayed = [...trader001Res.data.podium, ...trader001Res.data.standings];
    for (const item of allDisplayed) {
      assert.equal(item.email, undefined);
      assert.equal(item.phoneNumber, undefined);
      assert.equal(item.dob, undefined);
      assert.equal(item.password, undefined);
      assert.equal(item.securityPin, undefined);
      assert.notEqual(item.userId, '@protrader');
      assert.notEqual(item.userId, '@observer_zero');
    }

    // Verify currentUser (Trader 001): tampered $5M trade excluded -> $100, Rank #105!
    assert.equal(trader001Res.data.currentUser.ranked, true);
    assert.equal(trader001Res.data.currentUser.rank, 105);
    assert.equal(trader001Res.data.currentUser.inTop100, false);
    assert.equal(trader001Res.data.currentUser.netPnL, 100);
    assert.equal(trader001Res.data.currentUser.excludedTamperedCount, 1);
    assert.equal(trader001Res.data.currentUser.gapToTop100, 500); // $600 (#100) - $100 (#105)

    // Verify zero-trade & demo viewers get accurate non-ranked summaries
    const zeroRes = await jsonRequest(baseUrl, 'GET', '/api/competition/leaderboard', {
      token: signToken(zeroTradeUser)
    });
    assert.equal(zeroRes.status, 200);
    assert.equal(zeroRes.data.currentUser.ranked, false);
    assert.equal(zeroRes.data.currentUser.rank, null);

    const demoRes = await jsonRequest(baseUrl, 'GET', '/api/competition/leaderboard', {
      token: signToken(demoUser)
    });
    assert.equal(demoRes.status, 200);
    assert.equal(demoRes.data.currentUser.isDemo, true);
    assert.equal(demoRes.data.currentUser.ranked, false);
  });

  it('updates ranks live when new trades close and respects LOSS/BE/PENDING rules and time periods', async () => {
    const [alice, bob, charlie, dave] = await User.create([
      { name: 'Alice', userId: '@alice', email: 'alice@example.com', password: 'Password@123' },
      { name: 'Bob', userId: '@bob', email: 'bob@example.com', password: 'Password@123' },
      { name: 'Charlie', userId: '@charlie', email: 'charlie@example.com', password: 'Password@123' },
      { name: 'Dave', userId: '@dave', email: 'dave@example.com', password: 'Password@123' }
    ]);

    const aliceToken = signToken(alice);
    const bobToken = signToken(bob);
    const charlieToken = signToken(charlie);
    const daveToken = signToken(dave);

    // Seed verified trades via live POST /api/trades
    // Alice: +$500 (Dec 29)
    await jsonRequest(baseUrl, 'POST', '/api/trades', {
      token: aliceToken,
      body: {
        tradeName: 'Alice Win',
        date: '2026-12-29',
        time: '09:00',
        instrument: 'EURUSD',
        direction: 'Buy',
        result: 'WIN',
        rr: 2,
        pips: 30,
        takeProfit: 500
      }
    });

    // Bob: +$900 (older month Nov 10) + LOSS -$150 even with positive raw takeProfit passed! -> Bob net = +$750
    await jsonRequest(baseUrl, 'POST', '/api/trades', {
      token: bobToken,
      body: {
        tradeName: 'Bob Old Big Win',
        date: '2026-11-10',
        time: '10:00',
        instrument: 'XAUUSD',
        direction: 'Buy',
        result: 'WIN',
        rr: 3,
        pips: 60,
        takeProfit: 900
      }
    });
    await jsonRequest(baseUrl, 'POST', '/api/trades', {
      token: bobToken,
      body: {
        tradeName: 'Bob Recent Loss',
        date: '2026-12-29',
        time: '11:00',
        instrument: 'XAUUSD',
        direction: 'Sell',
        result: 'LOSS',
        rr: 1,
        pips: 15,
        takeProfit: 150 // Positive raw number on LOSS must become -$150
      }
    });

    // Charlie: +$300 (Dec 29) + BE + PENDING $9999 (PENDING must be ignored!)
    await jsonRequest(baseUrl, 'POST', '/api/trades', {
      token: charlieToken,
      body: {
        tradeName: 'Charlie Win',
        date: '2026-12-29',
        time: '10:00',
        instrument: 'GBPUSD',
        direction: 'Buy',
        result: 'WIN',
        rr: 1.5,
        pips: 25,
        takeProfit: 300
      }
    });
    await jsonRequest(baseUrl, 'POST', '/api/trades', {
      token: charlieToken,
      body: {
        tradeName: 'Charlie BE',
        date: '2026-12-29',
        time: '12:00',
        instrument: 'GBPUSD',
        direction: 'Buy',
        result: 'BE',
        rr: 0,
        pips: 0,
        takeProfit: 0
      }
    });
    await jsonRequest(baseUrl, 'POST', '/api/trades', {
      token: charlieToken,
      body: {
        tradeName: 'Charlie Pending Trade',
        date: '2026-12-29',
        time: '13:00',
        instrument: 'NAS100',
        direction: 'Buy',
        result: 'PENDING',
        rr: 5,
        pips: 100,
        takeProfit: 9999
      }
    });

    // Dave: +$200 (Dec 28) -> initially Rank #4 (in standings)
    await jsonRequest(baseUrl, 'POST', '/api/trades', {
      token: daveToken,
      body: {
        tradeName: 'Dave Starter Win',
        date: '2026-12-28',
        time: '15:00',
        instrument: 'EURUSD',
        direction: 'Sell',
        result: 'WIN',
        rr: 2,
        pips: 20,
        takeProfit: 200
      }
    });

    // Poll All-Time leaderboard: Expect #1 Bob ($750), #2 Alice ($500), #3 Charlie ($300) | #4 Dave ($200)
    const beforePoll = await jsonRequest(baseUrl, 'GET', '/api/competition/leaderboard?period=all', {
      token: daveToken
    });
    assert.equal(beforePoll.status, 200);
    assert.deepEqual(
      beforePoll.data.podium.map((u) => [u.rank, u.userId, u.netPnL]),
      [
        [1, '@bob', 750],
        [2, '@alice', 500],
        [3, '@charlie', 300]
      ]
    );
    assert.deepEqual(
      beforePoll.data.standings.map((u) => [u.rank, u.userId, u.netPnL]),
      [[4, '@dave', 200]]
    );
    assert.equal(beforePoll.data.currentUser.rank, 4);

    // Dave closes a massive +$1,000 win live -> total becomes +$1,200! Rank should update IMMEDIATELY to #1!
    const liveWinRes = await jsonRequest(baseUrl, 'POST', '/api/trades', {
      token: daveToken,
      body: {
        tradeName: 'Dave Championship Win',
        date: '2026-12-29',
        time: '17:00',
        instrument: 'XAUUSD',
        direction: 'Buy',
        result: 'WIN',
        rr: 4,
        pips: 120,
        takeProfit: 1000
      }
    });
    assert.equal(liveWinRes.status, 201);

    const afterPoll = await jsonRequest(baseUrl, 'GET', '/api/competition/leaderboard?period=all', {
      token: daveToken
    });
    assert.equal(afterPoll.status, 200);
    assert.deepEqual(
      afterPoll.data.podium.map((u) => [u.rank, u.userId, u.netPnL]),
      [
        [1, '@dave', 1200],
        [2, '@bob', 750],
        [3, '@alice', 500]
      ]
    );
    assert.deepEqual(
      afterPoll.data.standings.map((u) => [u.rank, u.userId, u.netPnL]),
      [[4, '@charlie', 300]]
    );
    assert.equal(afterPoll.data.currentUser.rank, 1);
    assert.equal(afterPoll.data.currentUser.inTop3, true);
    assert.equal(afterPoll.data.podium[0].isCurrentUser, true);

    // Monthly filter (2026-12-01..2026-12-29) excludes Bob's Nov 10 +$900 win -> Bob has only -$150!
    const monthPoll = await jsonRequest(
      baseUrl,
      'GET',
      '/api/competition/leaderboard?period=month&todayDate=2026-12-29',
      { token: bobToken }
    );
    assert.equal(monthPoll.status, 200);
    assert.equal(monthPoll.data.podium[0].userId, '@dave');
    assert.equal(monthPoll.data.standings[0].userId, '@bob');
    assert.equal(monthPoll.data.standings[0].netPnL, -150);

    // Yearly filter (2026-01-01..2026-12-29) includes Bob's Nov 10 +$900 win -> Bob net +$750 (#2 behind Dave)
    const yearPoll = await jsonRequest(
      baseUrl,
      'GET',
      '/api/competition/leaderboard?period=year&todayDate=2026-12-29',
      { token: bobToken }
    );
    assert.equal(yearPoll.status, 200);
    assert.equal(yearPoll.data.podium[0].userId, '@dave');
    assert.equal(yearPoll.data.podium[1].userId, '@bob');
    assert.equal(yearPoll.data.podium[1].netPnL, 750);

    // Weekly filter (Mon 2026-12-28..Tue 2026-12-29) includes Dave (+$1200) and Alice (+$500)
    const weekPoll = await jsonRequest(
      baseUrl,
      'GET',
      '/api/competition/leaderboard?period=week&todayDate=2026-12-29',
      { token: bobToken }
    );
    assert.equal(weekPoll.status, 200);
    assert.equal(weekPoll.data.podium[0].userId, '@dave');
    assert.equal(weekPoll.data.podium[1].userId, '@alice');
  });
});
