require('./helpers/testSecurityEnv');
const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');

const User = require('../models/User');
const Trade = require('../models/Trade');
const MT5Account = require('../models/MT5Account');
const MT5Position = require('../models/MT5Position');
const authRoutes = require('../routes/authRoutes');
const tradeRoutes = require('../routes/tradeRoutes');
const mt5Routes = require('../routes/mt5Routes');
const { attachRequestId, notFoundHandler, errorHandler } = require('../middleware/errorHandler');
const { buildBaseTradeIdentifier, isCanonicalTradeIdentifier } = require('../utils/tradeClassification');
const { ensureDemoAccount1000Trades, DEMO_TRADE_COUNT } = require('../utils/demoTradeGenerator');

function buildTestApp() {
  const app = express();
  app.use(attachRequestId);
  app.use(express.json({ limit: '5mb' }));
  app.use('/api/auth', authRoutes);
  app.use('/api/trades', tradeRoutes);
  app.use('/api/mt5', mt5Routes);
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

describe('Automatic Canonical Trade Identifier & Chronological Sequencing', () => {
  let mongoServer;
  let server;
  let baseUrl;
  let userToken;
  let userId;

  before(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'trade_identifier_test_jwt_secret_12345';
    mongoServer = await MongoMemoryServer.create();
    const uri = mongoServer.getUri();
    await mongoose.connect(uri);
    await Promise.all([Trade.syncIndexes(), User.syncIndexes(), MT5Account.syncIndexes(), MT5Position.syncIndexes()]);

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
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  beforeEach(async () => {
    await Promise.all([
      Trade.deleteMany({}),
      User.deleteMany({}),
      MT5Account.deleteMany({}),
      MT5Position.deleteMany({})
    ]);
    const createdUser = await User.create({
      name: 'Trader One',
      userId: '@trader_one_test',
      email: 'trader1@example.com',
      password: 'Password123!'
    });
    userId = createdUser._id;
    userToken = jwt.sign(
      { id: createdUser._id.toString(), tokenVersion: 0 },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
  });

  it('auto-generates <pair><DD><MM><YYYY><HH><mm> when tradeName is omitted (e.g. gold261220261619)', async () => {
    const res = await jsonRequest(baseUrl, 'POST', '/api/trades', userToken, {
      instrument: 'GOLD',
      date: '2026-12-26',
      time: '16:19',
      direction: 'Buy',
      result: 'WIN',
      rr: 2,
      pips: 40,
      takeProfit: 200
    });

    assert.equal(res.status, 201);
    assert.equal(res.data.trade.tradeName, 'gold261220261619');
    assert.equal(buildBaseTradeIdentifier('GOLD', '2026-12-26', '16:19'), 'gold261220261619');
  });

  it('appends sequential 1, 2, 3 suffixes for multiple trades in the same minute and re-sequences on delete/edit', async () => {
    const baseBody = {
      instrument: 'GOLD',
      date: '2026-12-26',
      time: '16:11',
      direction: 'Buy',
      result: 'WIN',
      rr: 2,
      pips: 30,
      takeProfit: 150
    };

    const r1 = await jsonRequest(baseUrl, 'POST', '/api/trades', userToken, { ...baseBody, autoIdentifier: true });
    assert.equal(r1.status, 201);
    assert.equal(r1.data.trade.tradeName, 'gold261220261611');

    const r2 = await jsonRequest(baseUrl, 'POST', '/api/trades', userToken, { ...baseBody, autoIdentifier: true });
    assert.equal(r2.status, 201);
    assert.equal(r2.data.trade.tradeName, 'gold2612202616112');

    const r3 = await jsonRequest(baseUrl, 'POST', '/api/trades', userToken, { ...baseBody, autoIdentifier: true });
    assert.equal(r3.status, 201);
    assert.equal(r3.data.trade.tradeName, 'gold2612202616113');

    const listRes = await jsonRequest(baseUrl, 'GET', '/api/trades?sortBy=date&order=asc', userToken);
    assert.equal(listRes.status, 200);
    assert.deepEqual(
      listRes.data.trades.map((t) => t.tradeName),
      ['gold2612202616111', 'gold2612202616112', 'gold2612202616113']
    );

    // Move 2nd trade to 16:25 -> updates moved trade to gold261220261625 & remaining 16:11 pair to 1, 2
    const updRes = await jsonRequest(baseUrl, 'PUT', `/api/trades/${r2.data.trade._id}`, userToken, {
      time: '16:25',
      autoIdentifier: true
    });
    assert.equal(updRes.status, 200);
    assert.equal(updRes.data.trade.tradeName, 'gold261220261625');

    // Delete 3rd trade -> remaining singleton at 16:11 reverts cleanly to gold261220261611
    const delRes = await jsonRequest(baseUrl, 'DELETE', `/api/trades/${r3.data.trade._id}`, userToken);
    assert.equal(delRes.status, 200);

    const afterList = await jsonRequest(baseUrl, 'GET', '/api/trades?sortBy=date&order=asc', userToken);
    assert.deepEqual(
      afterList.data.trades.map((t) => t.tradeName),
      ['gold261220261611', 'gold261220261625']
    );
  });

  it('sorts entries chronologically by date and time in both asc and desc orders', async () => {
    const entries = [
      { instrument: 'EURUSD', date: '2026-12-25', time: '09:30', direction: 'Buy', result: 'WIN', rr: 1.5, pips: 15, takeProfit: 150, autoIdentifier: true },
      { instrument: 'GOLD', date: '2026-12-26', time: '16:19', direction: 'Sell', result: 'LOSS', rr: 1, pips: 10, takeProfit: -100, autoIdentifier: true },
      { instrument: 'GOLD', date: '2026-12-26', time: '08:05', direction: 'Buy', result: 'WIN', rr: 2, pips: 20, takeProfit: 200, autoIdentifier: true }
    ];
    for (const e of entries) {
      const r = await jsonRequest(baseUrl, 'POST', '/api/trades', userToken, e);
      assert.equal(r.status, 201);
    }

    const ascRes = await jsonRequest(baseUrl, 'GET', '/api/trades?sortBy=date&order=asc', userToken);
    assert.deepEqual(
      ascRes.data.trades.map((t) => t.tradeName),
      ['eurusd251220260930', 'gold261220260805', 'gold261220261619']
    );

    const descRes = await jsonRequest(baseUrl, 'GET', '/api/trades?sortBy=date&order=desc', userToken);
    assert.deepEqual(
      descRes.data.trades.map((t) => t.tradeName),
      ['gold261220261619', 'gold261220260805', 'eurusd251220260930']
    );
  });

  it('converts legacy manual trade names on POST /api/trades/standardize and MT5 journal audit', async () => {
    await jsonRequest(baseUrl, 'POST', '/api/trades', userToken, {
      tradeName: 'Legacy Manual Liquidity Trade',
      instrument: 'EURUSD',
      date: '2026-12-20',
      time: '14:05',
      direction: 'Buy',
      result: 'WIN',
      rr: 2,
      pips: 25,
      takeProfit: 200
    });
    await jsonRequest(baseUrl, 'POST', '/api/trades', userToken, {
      tradeName: 'Another Same Minute Trade',
      instrument: 'EURUSD',
      date: '2026-12-20',
      time: '14:05',
      direction: 'Sell',
      result: 'LOSS',
      rr: 1,
      pips: 10,
      takeProfit: -100
    });

    const stdRes = await jsonRequest(baseUrl, 'POST', '/api/trades/standardize', userToken);
    assert.equal(stdRes.status, 200);
    assert.equal(stdRes.data.updatedCount, 2);

    const listRes = await jsonRequest(baseUrl, 'GET', '/api/trades?sortBy=date&order=asc', userToken);
    assert.deepEqual(
      listRes.data.trades.map((t) => t.tradeName),
      ['eurusd2012202614051', 'eurusd2012202614052']
    );

    // MT5 pending trade journal audit conversion
    const mt5Trade = await Trade.create({
      userId,
      tradeName: 'MT5 #999888 (XAUUSD)',
      date: '2026-12-26',
      time: '11:30',
      instrument: 'XAUUSD',
      direction: 'Buy',
      result: 'WIN',
      rr: 1.5,
      pips: 15,
      takeProfit: 150,
      takeProfitUSD: 150,
      isFromMT5: true,
      journalStatus: 'pending'
    });

    const auditRes = await jsonRequest(baseUrl, 'POST', `/api/mt5/positions/${mt5Trade._id}/journal`, userToken, {
      setupRating: 'A+',
      session: 'London',
      journalStatus: 'completed',
      notes: 'Audited entry'
    });
    assert.equal(auditRes.status, 200);
    assert.equal(auditRes.data.trade.tradeName, 'xauusd261220261130');
  });

  it('upgrades existing Demo @protrader account when old non-canonical trade names exist', async () => {
    const demoReg = await jsonRequest(baseUrl, 'POST', '/api/auth/demo', null, {});
    assert.equal(demoReg.status, 200);

    const demoUserId = demoReg.data.user._id || demoReg.data.user.id;
    const demoList = await jsonRequest(baseUrl, 'GET', '/api/trades?limit=5&sortBy=date&order=desc', demoReg.data.token);
    assert.equal(demoList.status, 200);
    assert.equal(demoList.data.totalCount, DEMO_TRADE_COUNT);
    for (const t of demoList.data.trades) {
      assert.equal(isCanonicalTradeIdentifier(t.tradeName, t.instrument, t.date, t.time), true);
    }

    // Simulate legacy non-canonical tradeName on demo_seed_v1_0001
    await Trade.updateOne(
      { userId: demoUserId, clientRequestId: 'demo_seed_v1_0001' },
      { $set: { tradeName: 'EURUSD London Confirmation (Expansion #1)' } }
    );

    const upgraded = await ensureDemoAccount1000Trades(demoUserId);
    assert.ok(Array.isArray(upgraded) && upgraded.length === DEMO_TRADE_COUNT);

    const refreshed = await Trade.findOne({ userId: demoUserId, clientRequestId: 'demo_seed_v1_0001' }).lean();
    assert.equal(isCanonicalTradeIdentifier(refreshed.tradeName, refreshed.instrument, refreshed.date, refreshed.time), true);
  });
});
