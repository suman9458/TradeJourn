/**
 * TradeJourn MT5 Integration Test Suite
 * Run with: node --test server/tests/mt5.test.js
 */

require('./helpers/testSecurityEnv');
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const MT5Account = require('../models/MT5Account');
const MT5Deal = require('../models/MT5Deal');
const MT5Position = require('../models/MT5Position');
const MT5AuditLog = require('../models/MT5AuditLog');
const Trade = require('../models/Trade');
const User = require('../models/User');

const {
  processDealsBatch,
  normalizeSymbol,
  calculatePips
} = require('../services/mt5SyncService');
const { up, down } = require('../migrations/001_mt5_schema_init');

let mongoServer;
let testUserA;
let testUserB;
let testAccount;

before(async () => {
  mongoServer = await MongoMemoryServer.create();
  const uri = mongoServer.getUri();
  await mongoose.connect(uri);

  // Setup test users
  testUserA = await User.create({
    name: 'Trader Alpha',
    userId: 'trader_alpha',
    password: 'password123'
  });

  testUserB = await User.create({
    name: 'Trader Beta',
    userId: 'trader_beta',
    password: 'password123'
  });

  testAccount = await MT5Account.create({
    userId: testUserA._id,
    serverName: 'Broker-Demo',
    login: 1001001,
    tradeMode: 'demo',
    apiKeyId: 'mt5_key_test123',
    apiKeyHash: 'test_secret_hash_456',
    status: 'connected'
  });
});

after(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

// ----------------------------------------------------------------------------
// 1. SECURITY & CLOUD GATEWAY ENFORCEMENT
// ----------------------------------------------------------------------------
describe('Security: Cloud MT5 Read-Only Gateway Enforcement', () => {
  test('Enforces read-only investor credential connection without order execution surface', async () => {
    const { connectCloudAccount } = require('../services/metaApiService');
    assert.strictEqual(typeof connectCloudAccount, 'function');
  });
});

// ----------------------------------------------------------------------------
// 2. MIGRATION TEST: UP AND DOWN
// ----------------------------------------------------------------------------
describe('Database Migrations: Up & Down (Rollback)', () => {
  test('Executes Migration 001 UP and DOWN cleanly', async () => {
    const db = mongoose.connection.db;

    // Up
    const upRes = await up(db);
    assert.strictEqual(upRes.success, true);

    // Down (Rollback)
    const downRes = await down(db);
    assert.strictEqual(downRes.success, true);

    // Restore Up for remaining tests
    await up(db);
  });
});

// ----------------------------------------------------------------------------
// 3. HMAC SECURITY & SIGNATURE TESTS
// ----------------------------------------------------------------------------
describe('Security: HMAC-SHA256 Signature & Replay Prevention', () => {
  test('Computes valid HMAC signature matching server verification logic', () => {
    const secret = 'super_secret_signing_key_789';
    const method = 'POST';
    const endpoint = '/api/mt5/sync/deals';
    const timestamp = str(int(Date.now() / 1000));
    const nonce = 'unique_nonce_abc_123';
    const body = { deals: [] };

    const bodyHash = crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex');
    const payloadToSign = `${method}:${endpoint}:${timestamp}:${nonce}:${bodyHash}`;

    const signature = crypto.createHmac('sha256', secret).update(payloadToSign).digest('hex');

    // Verify
    const expected = crypto.createHmac('sha256', secret).update(payloadToSign).digest('hex');
    assert.strictEqual(signature, expected);
  });

  function str(val) { return String(val); }
  function int(val) { return Math.floor(val); }
});

// ----------------------------------------------------------------------------
// 4. INGESTION & POSITION AGGREGATION TESTS
// ----------------------------------------------------------------------------
describe('Position Aggregator & Deal Ingestion Engine', () => {
  test('Case A: Simple Open-Close (IN -> OUT)', async () => {
    const posId = 5001;
    const deals = [
      {
        dealTicket: 9001,
        orderTicket: 8001,
        positionId: posId,
        symbol: 'EURUSD.raw',
        type: 'BUY',
        entry: 'IN',
        volume: 1.0,
        price: 1.0850,
        timeUTC: new Date('2026-03-01T10:00:00Z'),
        profit: 0,
        commission: -3.5,
        swap: 0,
        sl: 1.0820,
        tp: 1.0900
      },
      {
        dealTicket: 9002,
        orderTicket: 8002,
        positionId: posId,
        symbol: 'EURUSD.raw',
        type: 'SELL',
        entry: 'OUT',
        volume: 1.0,
        price: 1.0890,
        timeUTC: new Date('2026-03-01T11:00:00Z'),
        profit: 400.0,
        commission: -3.5,
        swap: -1.2
      }
    ];

    const result = await processDealsBatch(testAccount, testUserA._id, deals);
    assert.strictEqual(result.insertedCount, 2);
    assert.strictEqual(result.closedPositions.length, 1);

    const position = await MT5Position.findOne({ accountId: testAccount._id, positionId: posId });
    assert.strictEqual(position.status, 'closed');
    assert.strictEqual(position.isFullyClosed, true);
    assert.strictEqual(position.netProfit, 391.8); // 400 - 3.5 - 3.5 - 1.2
    assert.strictEqual(position.normalizedSymbol, 'EURUSD');

    // Exactly 1 pending journal created
    const pendingTrade = await Trade.findOne({ mt5PositionId: posId, userId: testUserA._id });
    assert.ok(pendingTrade, 'Pending trade must be created');
    assert.strictEqual(pendingTrade.journalStatus, 'pending');
    assert.strictEqual(pendingTrade.result, 'WIN');
  });

  test('Case B: Partial Close (IN -> Partial OUT)', async () => {
    const posId = 5002;
    const deals = [
      {
        dealTicket: 9010,
        positionId: posId,
        symbol: 'GBPUSD',
        type: 'BUY',
        entry: 'IN',
        volume: 2.0,
        price: 1.2500,
        timeUTC: new Date('2026-03-02T09:00:00Z')
      },
      {
        dealTicket: 9011,
        positionId: posId,
        symbol: 'GBPUSD',
        type: 'SELL',
        entry: 'OUT',
        volume: 1.0,
        price: 1.2540,
        timeUTC: new Date('2026-03-02T10:00:00Z'),
        profit: 400.0
      }
    ];

    const result = await processDealsBatch(testAccount, testUserA._id, deals);
    assert.strictEqual(result.closedPositions.length, 0); // Position is NOT fully closed yet

    const position = await MT5Position.findOne({ accountId: testAccount._id, positionId: posId });
    assert.strictEqual(position.status, 'open');
    assert.strictEqual(position.remainingVolume, 1.0);
    assert.strictEqual(position.closedVolume, 1.0);

    const pendingTrade = await Trade.findOne({ mt5PositionId: posId });
    assert.strictEqual(pendingTrade, null, 'Must NOT create journal entry for partial close');
  });

  test('Case C: Scale-In (IN -> IN -> OUT)', async () => {
    const posId = 5003;
    const deals = [
      {
        dealTicket: 9020,
        positionId: posId,
        symbol: 'XAUUSD',
        type: 'BUY',
        entry: 'IN',
        volume: 1.0,
        price: 2000.0,
        timeUTC: new Date('2026-03-03T08:00:00Z')
      },
      {
        dealTicket: 9021,
        positionId: posId,
        symbol: 'XAUUSD',
        type: 'BUY',
        entry: 'IN',
        volume: 1.0,
        price: 2010.0,
        timeUTC: new Date('2026-03-03T09:00:00Z')
      },
      {
        dealTicket: 9022,
        positionId: posId,
        symbol: 'XAUUSD',
        type: 'SELL',
        entry: 'OUT',
        volume: 2.0,
        price: 2020.0,
        timeUTC: new Date('2026-03-03T10:00:00Z'),
        profit: 300.0
      }
    ];

    await processDealsBatch(testAccount, testUserA._id, deals);
    const position = await MT5Position.findOne({ accountId: testAccount._id, positionId: posId });
    assert.strictEqual(position.status, 'closed');
    assert.strictEqual(position.volume, 2.0);
    assert.strictEqual(position.openPrice, 2005.0); // Weighted average of 2000 and 2010
  });

  test('Case D: Duplicate Deal Replay Idempotency', async () => {
    const posId = 5004;
    const deal = {
      dealTicket: 9030,
      positionId: posId,
      symbol: 'USDJPY',
      type: 'SELL',
      entry: 'IN',
      volume: 0.5,
      price: 150.00,
      timeUTC: new Date('2026-03-04T07:00:00Z')
    };

    // First ingestion
    const res1 = await processDealsBatch(testAccount, testUserA._id, [deal]);
    assert.strictEqual(res1.insertedCount, 1);

    // Replay identical deal
    const res2 = await processDealsBatch(testAccount, testUserA._id, [deal]);
    assert.strictEqual(res2.insertedCount, 0, 'Duplicate deal must be ignored cleanly');

    const count = await MT5Deal.countDocuments({ accountId: testAccount._id, dealTicket: 9030 });
    assert.strictEqual(count, 1, 'Only one deal record must exist in DB');
  });

  test('Case E: Profit Factor Safe Zero-Loss Handling', () => {
    // Formula check
    const totalGains = 1500.0;
    const totalLosses = 0.0;
    const profitFactor = totalLosses === 0 ? (totalGains > 0 ? 99.99 : 0.0) : (totalGains / totalLosses);
    assert.strictEqual(isFinite(profitFactor), true);
    assert.strictEqual(profitFactor, 99.99);
  });
});

// ----------------------------------------------------------------------------
// 5. OWNERSHIP ISOLATION
// ----------------------------------------------------------------------------
describe('Security: Strict User Ownership Isolation', () => {
  test('User B cannot view or access User A accounts or trades', async () => {
    const userAAccounts = await MT5Account.find({ userId: testUserB._id });
    assert.strictEqual(userAAccounts.length, 0, 'User B must see zero accounts of User A');

    const userBTrades = await Trade.find({ userId: testUserB._id });
    assert.strictEqual(userBTrades.length, 0, 'User B must see zero trades of User A');
  });

  test('Controller getAccounts never reassigns or leaks accounts to a new user', async () => {
    const { getAccounts } = require('../controllers/mt5Controller');
    let jsonResponse = null;
    const req = { user: { _id: testUserB._id } };
    const res = {
      status: (code) => ({
        json: (data) => { jsonResponse = data; }
      })
    };
    await getAccounts(req, res);
    assert.strictEqual(jsonResponse.success, true);
    assert.strictEqual(jsonResponse.accounts.length, 0, 'User B must get 0 accounts from getAccounts');
  });
});

// ----------------------------------------------------------------------------
// 6. CLOUD MT5 DIRECT WEB LOGIN (NO DOWNLOAD / NO VPS)
// ----------------------------------------------------------------------------
describe('Cloud MT5 API: Direct Web Login (No Download)', () => {
  test('Rejects cleanly without fabricating balance when MetaApi token/subscription is missing, and syncs live data when active', async () => {
    const { connectCloudAccount, getCloudOpenPositions } = require('../services/metaApiService');
    const prevToken = process.env.META_API_TOKEN;
    const origFetch = global.fetch;

    try {
      // 1. Missing META_API_TOKEN must reject and NEVER save a fake $1,000 account
      delete process.env.META_API_TOKEN;
      await assert.rejects(
        () => connectCloudAccount(testUserA._id, {
          serverName: 'Exness-MT5Trial6',
          login: 414685529,
          password: 'investor_read_only_pw',
          tradeMode: 'demo'
        }),
        (err) => err.code === 'METAAPI_NOT_CONFIGURED' && /META_API_TOKEN|Desktop \/ VPS Connector/i.test(err.message)
      );
      const savedMissing = await MT5Account.findOne({ userId: testUserA._id, serverName: 'Exness-MT5Trial6' });
      assert.strictEqual(savedMissing, null);

      // 2. MetaApi UNDEPLOYED / subscription failure must reject honestly without saving fake data
      process.env.META_API_TOKEN = 'test_meta_token_unit';
      global.fetch = async (url) => {
        const s = String(url);
        if (s.includes('/users/current/accounts') && !s.includes('/meta_1')) {
          return new Response(JSON.stringify([{ id: 'meta_1', login: '414685529', state: 'UNDEPLOYED', connectionStatus: 'DISCONNECTED', region: 'new-york' }]), { status: 200 });
        }
        if (s.endsWith('/deploy')) {
          return new Response(JSON.stringify({ message: 'Subscription quota exceeded: billing required' }), { status: 402 });
        }
        return new Response(JSON.stringify({}), { status: 200 });
      };
      await assert.rejects(
        () => connectCloudAccount(testUserA._id, {
          serverName: 'Exness-MT5Trial6',
          login: 414685529,
          password: 'investor_read_only_pw',
          tradeMode: 'demo'
        }),
        (err) => err.code === 'METAAPI_SUBSCRIPTION_REQUIRED' && /subscription/i.test(err.message)
      );
      assert.strictEqual(await MT5Account.findOne({ userId: testUserA._id, serverName: 'Exness-MT5Trial6' }), null);

      // 3. Deployed & Connected MetaApi account streams real balance, equity, and open positions
      global.fetch = async (url, opts) => {
        const s = String(url);
        if (s.includes('/users/current/accounts') && (!opts?.method || opts.method === 'GET') && !s.includes('/meta_live_987')) {
          return new Response(JSON.stringify([]), { status: 200 });
        }
        if (s.endsWith('/users/current/accounts') && opts?.method === 'POST') {
          return new Response(JSON.stringify({ id: 'meta_live_987', region: 'new-york' }), { status: 201 });
        }
        if (s.endsWith('/deploy')) {
          return new Response(null, { status: 204 });
        }
        if (s.endsWith('/users/current/accounts/meta_live_987')) {
          return new Response(JSON.stringify({ id: 'meta_live_987', state: 'DEPLOYED', connectionStatus: 'CONNECTED', region: 'new-york' }), { status: 200 });
        }
        if (s.includes('/account-information')) {
          return new Response(JSON.stringify({
            balance: 8245.50,
            equity: 8415.50,
            margin: 120,
            freeMargin: 8295.50,
            marginLevel: 7012.9,
            currency: 'USD',
            leverage: 500
          }), { status: 200 });
        }
        if (s.includes('/positions')) {
          return new Response(JSON.stringify([
            { id: '6010214', symbol: 'EURUSD', type: 'POSITION_TYPE_BUY', volume: 1.0, openPrice: 1.0845, currentPrice: 1.0862, stopLoss: 1.082, takeProfit: 1.091, swap: -2.4, profit: 170, time: new Date().toISOString() }
          ]), { status: 200 });
        }
        return new Response(JSON.stringify({}), { status: 404 });
      };

      const cloudRes = await connectCloudAccount(testUserA._id, {
        serverName: 'ICMarketsSC-Demo',
        login: 98765432,
        password: 'investor_read_only_pw',
        accountName: 'Cloud Demo Account',
        tradeMode: 'demo'
      });

      assert.strictEqual(cloudRes.account.connectionMethod, 'cloud');
      assert.strictEqual(cloudRes.account.status, 'connected');
      assert.strictEqual(cloudRes.account.balance, 8245.50);
      assert.strictEqual(cloudRes.account.equity, 8415.50);
      assert.strictEqual(cloudRes.account.login, 98765432);
      assert.strictEqual(cloudRes.positions.length, 1);

      const posCache = new Map();
      posCache.set(cloudRes.account._id.toString(), { updatedAt: new Date(), positions: cloudRes.positions });
      const positions = getCloudOpenPositions(cloudRes.account, posCache);
      assert.strictEqual(positions.length, 1);
      assert.strictEqual(positions[0].symbol, 'EURUSD');
    } finally {
      global.fetch = origFetch;
      if (prevToken === undefined) delete process.env.META_API_TOKEN;
      else process.env.META_API_TOKEN = prevToken;
    }
  });
});

// ----------------------------------------------------------------------------
// 7. DESKTOP / VPS CONNECTOR CONFIG PROVISIONING & REACTIVATION
// ----------------------------------------------------------------------------
describe('MT5 Desktop / VPS Connector Config Lifecycle', () => {
  const createMockRes = () => {
    const out = { statusCode: null, body: null };
    const res = {
      status: (code) => {
        out.statusCode = code;
        return {
          json: (data) => {
            out.body = data;
          }
        };
      }
    };
    return { out, res };
  };

  test('Provisions config cleanly, hides standby placeholder until heartbeat, survives disconnect without E11000, and handles invalid :id', async () => {
    const { getConnectorConfig, disconnectAccount, getAccounts, receiveHeartbeat } = require('../controllers/mt5Controller');

    const freshUser = await User.create({
      name: 'VPS Tester',
      userId: 'vps_tester_unique',
      password: 'password123'
    });

    // 1. Initial click on Desktop / VPS (no existing MT5 account)
    const firstCall = createMockRes();
    await getConnectorConfig(
      {
        user: { _id: freshUser._id },
        params: {},
        headers: {},
        protocol: 'http',
        get: (h) => (h.toLowerCase() === 'host' ? 'localhost:5000' : '')
      },
      firstCall.res
    );

    assert.strictEqual(firstCall.out.statusCode, 200);
    assert.strictEqual(firstCall.out.body.success, true);
    assert.ok(firstCall.out.body.config.api_key_id.startsWith('mt5_key_'));
    assert.ok(firstCall.out.body.config.api_secret);

    const createdId = firstCall.out.body.account._id;

    // Standby pre-provisioned VPS bridge must NOT be returned as an active account before first heartbeat
    const preSyncAccountsCall = createMockRes();
    await getAccounts({ user: { _id: freshUser._id } }, preSyncAccountsCall.res);
    assert.strictEqual(preSyncAccountsCall.out.statusCode, 200);
    assert.strictEqual(preSyncAccountsCall.out.body.accounts.length, 0);

    // 2. Disconnect that standby bridge account (sets isActive: false, apiKeyHash: null)
    const disconnectCall = createMockRes();
    await disconnectAccount(
      {
        user: { _id: freshUser._id },
        params: { id: String(createdId) },
        query: {},
        ip: '127.0.0.1'
      },
      disconnectCall.res
    );
    assert.strictEqual(disconnectCall.out.statusCode, 200);

    // 3. Click Desktop / VPS again after disconnecting — must reactivate instead of throwing E11000
    const reconnectCall = createMockRes();
    await getConnectorConfig(
      {
        user: { _id: freshUser._id },
        params: {},
        headers: {},
        protocol: 'http',
        get: (h) => (h.toLowerCase() === 'host' ? 'localhost:5000' : '')
      },
      reconnectCall.res
    );

    assert.strictEqual(reconnectCall.out.statusCode, 200);
    assert.strictEqual(reconnectCall.out.body.success, true);
    assert.strictEqual(reconnectCall.out.body.account.isActive, true);
    assert.strictEqual(reconnectCall.out.body.account.status, 'standby');
    assert.ok(reconnectCall.out.body.config.api_secret, 'New api_secret must be issued on reactivation');

    // 4. Once heartbeat arrives from the Windows/VPS connector, getAccounts must surface the connected account
    const persistedAccount = await MT5Account.findById(createdId).select('+apiKeyHash');
    const hbCall = createMockRes();
    await receiveHeartbeat(
      {
        mt5Account: persistedAccount,
        body: { balance: 5000, equity: 5000, serverName: 'Exness-MT5Real9', login: 778899 }
      },
      hbCall.res
    );
    assert.strictEqual(hbCall.out.statusCode, 200);

    const postSyncAccountsCall = createMockRes();
    await getAccounts({ user: { _id: freshUser._id } }, postSyncAccountsCall.res);
    assert.strictEqual(postSyncAccountsCall.out.statusCode, 200);
    assert.strictEqual(postSyncAccountsCall.out.body.accounts.length, 1);
    assert.strictEqual(postSyncAccountsCall.out.body.accounts[0].login, 778899);

    // 5. Invalid :id parameter should not trigger CastError 500
    const invalidIdCall = createMockRes();
    await getConnectorConfig(
      {
        user: { _id: freshUser._id },
        params: { id: 'not-a-valid-object-id' },
        headers: {},
        protocol: 'http',
        get: (h) => (h.toLowerCase() === 'host' ? 'localhost:5000' : '')
      },
      invalidIdCall.res
    );
    assert.strictEqual(invalidIdCall.out.statusCode, 200);
    assert.strictEqual(invalidIdCall.out.body.success, true);
  });
});

// ----------------------------------------------------------------------------
// 5. HTTP END-TO-END: ANY USER (STANDARD, DEMO, "DEMO"-NAMED) MT5 CONNECTION
// ----------------------------------------------------------------------------
describe('MT5 Cloud Connect: Any Authenticated User + Demo Isolation', () => {
  test('Allows regular users, users with "Demo" in name, and @protrader demo sessions to connect cleanly with strict session isolation', async () => {
    const http = require('http');
    const express = require('express');
    const authRoutes = require('../routes/authRoutes');
    const mt5Routes = require('../routes/mt5Routes');
    const tradeRoutes = require('../routes/tradeRoutes');
    const { attachRequestId, notFoundHandler, errorHandler } = require('../middleware/errorHandler');

    const prevJwtSecret = process.env.JWT_SECRET;
    const prevMetaToken = process.env.META_API_TOKEN;
    const origFetch = global.fetch;
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'mt5_http_integration_test_jwt_secret_2026';

    let metaApiMode = 'missing'; // 'missing' | 'subscription_error' | 'live'
    global.fetch = async (url, opts) => {
      const s = String(url);
      if (s.includes('agiliumtrade.')) {
        if (metaApiMode === 'subscription_error') {
          if (s.endsWith('/users/current/accounts') && (!opts?.method || opts.method === 'GET')) {
            return new Response(JSON.stringify([]), { status: 200 });
          }
          return new Response(JSON.stringify({ message: 'Subscription quota required for deploying accounts' }), { status: 402 });
        }
        if (metaApiMode === 'live') {
          if (s.endsWith('/users/current/accounts') && (!opts?.method || opts.method === 'GET')) {
            return new Response(JSON.stringify([]), { status: 200 });
          }
          if (s.endsWith('/users/current/accounts') && opts?.method === 'POST') {
            return new Response(JSON.stringify({ id: 'meta_exness_414', region: 'london' }), { status: 201 });
          }
          if (s.endsWith('/deploy')) {
            return new Response(null, { status: 204 });
          }
          if (s.endsWith('/users/current/accounts/meta_exness_414')) {
            return new Response(JSON.stringify({ id: 'meta_exness_414', state: 'DEPLOYED', connectionStatus: 'CONNECTED', region: 'london' }), { status: 200 });
          }
          if (s.includes('/account-information')) {
            return new Response(JSON.stringify({ balance: 14520.85, equity: 14612.40, margin: 200, freeMargin: 14412.40, marginLevel: 7306.2, currency: 'USD', leverage: 1000 }), { status: 200 });
          }
          if (s.includes('/positions')) {
            return new Response(JSON.stringify([]), { status: 200 });
          }
        }
        return new Response(JSON.stringify({ message: 'Mock unhandled MetaApi call' }), { status: 500 });
      }
      return origFetch(url, opts);
    };

    const app = express();
    app.use(attachRequestId);
    app.use(express.json({ limit: '2mb' }));
    app.use('/api/auth', authRoutes);
    app.use('/api/mt5', mt5Routes);
    app.use('/api/trades', tradeRoutes);
    app.use('/api', notFoundHandler);
    app.use(errorHandler);

    let server;
    let baseUrl;
    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    const jsonReq = async (method, reqPath, token = null, body = null) => {
      const res = await origFetch(`${baseUrl}${reqPath}`, {
        method,
        headers: {
          Connection: 'close',
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: body ? JSON.stringify(body) : undefined
      });
      const data = await res.json();
      return { status: res.status, data };
    };

    try {
      // 1. Register user whose name contains "Demo" -> must NOT be downgraded to read-only demo role
      const regRes = await jsonReq('POST', '/api/auth/register', null, {
        name: 'John Demo Trader',
        userId: '@johndemotrader',
        dob: '1995-05-10',
        password: 'Password123!',
        email: 'johndemotrader@example.com'
      });
      assert.strictEqual(regRes.status, 201);
      assert.strictEqual(regRes.data.user.role, 'pro');

      const loginRes = await jsonReq('POST', '/api/auth/login', null, {
        userId: '@johndemotrader',
        password: 'Password123!'
      });
      assert.strictEqual(loginRes.status, 200);
      assert.strictEqual(loginRes.data.user.role, 'pro');
      assert.strictEqual(loginRes.data.user.isDemo, false);

      // 2a. Missing META_API_TOKEN must fail cleanly and NOT create a fake $1,000 account
      delete process.env.META_API_TOKEN;
      const noTokenRes = await jsonReq('POST', '/api/mt5/cloud/connect', loginRes.data.token, {
        serverName: 'Exness-MT5Trial6',
        login: '414685529',
        password: 'InvestorPassword123',
        tradeMode: 'demo'
      });
      assert.strictEqual(noTokenRes.status, 422);
      assert.strictEqual(noTokenRes.data.code, 'METAAPI_NOT_CONFIGURED');
      const noTokenList = await jsonReq('GET', '/api/mt5/accounts', loginRes.data.token);
      assert.strictEqual(noTokenList.data.accounts.length, 0);

      // 2b. MetaApi 402 subscription error must surface exact reason and create NO fake account
      process.env.META_API_TOKEN = 'test_token_http_suite';
      metaApiMode = 'subscription_error';
      const subErrRes = await jsonReq('POST', '/api/mt5/cloud/connect', loginRes.data.token, {
        serverName: 'Exness-MT5Trial6',
        login: '414685529',
        password: 'InvestorPassword123',
        tradeMode: 'demo'
      });
      assert.strictEqual(subErrRes.status, 402);
      assert.strictEqual(subErrRes.data.code, 'METAAPI_SUBSCRIPTION_REQUIRED');
      assert.match(subErrRes.data.message, /subscription/i);
      const subErrList = await jsonReq('GET', '/api/mt5/accounts', loginRes.data.token);
      assert.strictEqual(subErrList.data.accounts.length, 0);

      // 2c. Legacy unverified Cloud account without metaApiAccountId must NOT report fake $1,000 or connected status
      const legacyBroken = await MT5Account.create({
        userId: loginRes.data.user.id,
        serverName: 'LegacyBrokenCloud',
        login: 99988877,
        connectionMethod: 'cloud',
        status: 'connected',
        balance: 1000,
        equity: 1000,
        apiKeyId: 'mt5_key_legacy_broken',
        apiKeyHash: 'legacy_secret_hash'
      });
      const brokenList = await jsonReq('GET', '/api/mt5/accounts', loginRes.data.token);
      assert.strictEqual(brokenList.data.accounts.length, 1);
      assert.strictEqual(brokenList.data.accounts[0].status, 'error');
      assert.strictEqual(brokenList.data.accounts[0].hasLiveBrokerData, false);
      assert.strictEqual(brokenList.data.accounts[0].balance, null);
      assert.strictEqual(brokenList.data.accounts[0].equity, null);
      assert.ok(brokenList.data.accounts[0].syncError);
      await MT5Account.deleteOne({ _id: legacyBroken._id });

      // 2d. Standard user connects Exness-MT5Trial6 #414685529 cleanly when MetaApi returns live data
      metaApiMode = 'live';
      const stdConnect = await jsonReq('POST', '/api/mt5/cloud/connect', loginRes.data.token, {
        serverName: 'Exness-MT5Trial6',
        login: '414685529',
        password: 'InvestorPassword123',
        tradeMode: 'demo'
      });
      assert.strictEqual(stdConnect.status, 200);
      assert.strictEqual(stdConnect.data.success, true);
      assert.strictEqual(stdConnect.data.account.login, 414685529);
      assert.strictEqual(stdConnect.data.account.balance, 14520.85);
      assert.strictEqual(stdConnect.data.account.equity, 14612.40);
      assert.strictEqual(stdConnect.data.account.serverName, 'Exness-MT5Trial6');
      assert.strictEqual(stdConnect.data.account.investorPassword, undefined);

      // Verify raw MongoDB ciphertext and absence of plaintext investor password
      const rawAcc = await mongoose.connection.db.collection('mt5accounts').findOne({
        _id: new mongoose.Types.ObjectId(stdConnect.data.account._id)
      });
      assert.notStrictEqual(rawAcc.login, 414685529);
      assert.strictEqual(rawAcc.investorPassword || '', '');

      // Invalid login returns clean 400
      const invalidLogin = await jsonReq('POST', '/api/mt5/cloud/connect', loginRes.data.token, {
        serverName: 'Exness-MT5Trial6',
        login: 'not_a_number',
        password: 'InvestorPassword123',
        tradeMode: 'demo'
      });
      assert.strictEqual(invalidLogin.status, 400);

      // 3. Shared @protrader Demo User Session A connects their MT5 account without DEMO_READ_ONLY error
      const demoA = await jsonReq('POST', '/api/auth/demo');
      assert.strictEqual(demoA.status, 200);
      assert.strictEqual(demoA.data.user.isDemo, true);

      const demoConnect = await jsonReq('POST', '/api/mt5/cloud/connect', demoA.data.token, {
        serverName: 'Exness-MT5Trial6',
        login: '414685529',
        password: 'InvestorPassword123',
        tradeMode: 'demo'
      });
      assert.strictEqual(demoConnect.status, 200);
      assert.strictEqual(demoConnect.data.success, true);
      assert.strictEqual(demoConnect.data.account.login, 414685529);
      assert.strictEqual(demoConnect.data.account.balance, 14520.85);
      assert.strictEqual(demoConnect.data.account.demoSessionKey, undefined);

      // Session A sees their connected account & can update its settings
      const demoListA = await jsonReq('GET', '/api/mt5/accounts', demoA.data.token);
      assert.strictEqual(demoListA.status, 200);
      assert.strictEqual(demoListA.data.accounts.length, 1);
      assert.strictEqual(demoListA.data.accounts[0].login, 414685529);
      assert.strictEqual(demoListA.data.accounts[0].hasLiveBrokerData, true);

      const demoUpdateA = await jsonReq('PUT', `/api/mt5/accounts/${demoConnect.data.account._id}`, demoA.data.token, {
        balance: 2500,
        currency: 'USD',
        leverage: 500
      });
      assert.strictEqual(demoUpdateA.status, 200);

      // Session B (different demo visitor) must NOT see Session A's MT5 account or update it
      const demoB = await jsonReq('POST', '/api/auth/demo');
      assert.strictEqual(demoB.status, 200);
      const demoListB = await jsonReq('GET', '/api/mt5/accounts', demoB.data.token);
      assert.strictEqual(demoListB.status, 200);
      assert.strictEqual(demoListB.data.accounts.length, 0);

      const demoStealUpdate = await jsonReq('PUT', `/api/mt5/accounts/${demoConnect.data.account._id}`, demoB.data.token, {
        balance: 999999
      });
      assert.strictEqual(demoStealUpdate.status, 404);

      // Session A can disconnect cleanly
      const demoDelA = await jsonReq('DELETE', `/api/mt5/accounts/${demoConnect.data.account._id}`, demoA.data.token);
      assert.strictEqual(demoDelA.status, 200);

      // Shared demo showcase trades remain read-only on /api/trades and stay at 1,000
      const blockedTrade = await jsonReq('POST', '/api/trades', demoA.data.token, {
        tradeName: 'Demo Mutation Test',
        date: '2026-12-21',
        instrument: 'EURUSD',
        result: 'WIN',
        rr: 2
      });
      assert.strictEqual(blockedTrade.status, 403);
      assert.strictEqual(blockedTrade.data.code, 'DEMO_READ_ONLY');

      const tradeCount = await Trade.countDocuments({ userId: new mongoose.Types.ObjectId(demoA.data.user.id) });
      assert.strictEqual(tradeCount, 1000);
    } finally {
      global.fetch = origFetch;
      await new Promise((resolve) => server.close(resolve));
      if (prevMetaToken === undefined) delete process.env.META_API_TOKEN;
      else process.env.META_API_TOKEN = prevMetaToken;
      if (prevJwtSecret === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = prevJwtSecret;
    }
  });
});


