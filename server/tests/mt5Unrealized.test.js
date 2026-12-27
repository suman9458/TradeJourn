require('./helpers/testSecurityEnv');
const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const express = require('express');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');

const User = require('../models/User');
const MT5Account = require('../models/MT5Account');
const mt5Routes = require('../routes/mt5Routes');
const { attachRequestId, notFoundHandler, errorHandler } = require('../middleware/errorHandler');

function buildTestApp() {
  const app = express();
  app.use(attachRequestId);
  app.use(express.json({ limit: '2mb' }));
  app.use('/api/mt5', mt5Routes);
  app.use('/api', notFoundHandler);
  app.use(errorHandler);
  return app;
}

function signHmacHeaders(apiKeyId, apiKeyHash, method, urlPath, bodyObj) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = crypto.randomBytes(8).toString('hex');
  const rawBody = bodyObj && Object.keys(bodyObj).length > 0 ? JSON.stringify(bodyObj) : '';
  const bodyHash = crypto.createHash('sha256').update(rawBody).digest('hex');
  const payloadToSign = `${method.toUpperCase()}:${urlPath}:${timestamp}:${nonce}:${bodyHash}`;
  const sig = crypto
    .createHmac('sha256', apiKeyHash)
    .update(payloadToSign)
    .digest('hex');
  return {
    'Content-Type': 'application/json',
    'x-connector-key': apiKeyId,
    'x-connector-timestamp': timestamp,
    'x-connector-nonce': nonce,
    'x-connector-signature': sig
  };
}

describe('Dashboard Unrealized Profit Direct MT5 Integration Data', () => {
  let mongoServer;
  let server;
  let baseUrl;
  let user;
  let token;

  before(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'mt5_unrealized_test_secret_123456';
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    await Promise.all([User.syncIndexes(), MT5Account.syncIndexes()]);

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
    if (server) await new Promise((r) => server.close(r));
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });

  beforeEach(async () => {
    await Promise.all([User.deleteMany({}), MT5Account.deleteMany({})]);
    user = await User.create({
      name: 'MT5 Dashboard Trader',
      userId: '@mt5_dash_tester',
      email: 'mt5dash@example.com',
      password: 'Password123!'
    });
    token = jwt.sign(
      { id: user._id.toString(), tokenVersion: 0 },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
  });

  it('returns live floating profit and open positions count when MT5 is connected, 0 when closed or disconnected', async () => {
    const apiKeyId = `tj_key_${crypto.randomBytes(6).toString('hex')}`;
    const apiKeyHash = crypto.createHash('sha256').update('test_secret').digest('hex');

    await MT5Account.create({
      userId: user._id,
      serverName: 'ICMarkets-Demo',
      login: 10020030,
      apiKeyId,
      apiKeyHash,
      connectionMethod: 'vps',
      status: 'standby',
      balance: 10000,
      equity: 10000,
      floatingProfit: 0
    });

    // 1. Disconnected / Standby state
    const discRes = await fetch(`${baseUrl}/api/mt5/accounts`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const discData = await discRes.json();
    assert.equal(discRes.status, 200);
    assert.equal(discData.accounts[0].status, 'standby');
    assert.equal(discData.accounts[0].openPositionsCount, 0);
    assert.equal(discData.accounts[0].liveFloatingProfit, 0);

    // 2. Heartbeat connects terminal
    const hbBody = { balance: 10000, equity: 10145.5, floatingProfit: 145.5, margin: 120, freeMargin: 10025.5, marginLevel: 8450 };
    const hbRes = await fetch(`${baseUrl}/api/mt5/telemetry/heartbeat`, {
      method: 'POST',
      headers: signHmacHeaders(apiKeyId, apiKeyHash, 'POST', '/api/mt5/telemetry/heartbeat', hbBody),
      body: JSON.stringify(hbBody)
    });
    assert.equal(hbRes.status, 200);

    // 3. Open positions snapshot arrives
    const posBody = {
      positions: [
        { ticket: 111, symbol: 'XAUUSD', direction: 'Buy', volume: 0.2, profit: 95.5 },
        { ticket: 112, symbol: 'EURUSD', direction: 'Sell', volume: 0.5, profit: 50.0 }
      ]
    };
    const posRes = await fetch(`${baseUrl}/api/mt5/sync/positions`, {
      method: 'POST',
      headers: signHmacHeaders(apiKeyId, apiKeyHash, 'POST', '/api/mt5/sync/positions', posBody),
      body: JSON.stringify(posBody)
    });
    assert.equal(posRes.status, 200);

    const liveRes = await fetch(`${baseUrl}/api/mt5/accounts`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const liveData = await liveRes.json();
    assert.equal(liveData.accounts[0].status, 'connected');
    assert.equal(liveData.accounts[0].openPositionsCount, 2);
    assert.equal(liveData.accounts[0].liveFloatingProfit, 145.5);

    // 4. All open positions closed -> reports 0 open positions cleanly
    const clearBody = { positions: [] };
    const clearRes = await fetch(`${baseUrl}/api/mt5/sync/positions`, {
      method: 'POST',
      headers: signHmacHeaders(apiKeyId, apiKeyHash, 'POST', '/api/mt5/sync/positions', clearBody),
      body: JSON.stringify(clearBody)
    });
    assert.equal(clearRes.status, 200);

    const closedRes = await fetch(`${baseUrl}/api/mt5/accounts`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const closedData = await closedRes.json();
    assert.equal(closedData.accounts[0].status, 'connected');
    assert.equal(closedData.accounts[0].openPositionsCount, 0);
    assert.equal(closedData.accounts[0].liveFloatingProfit, 0);
  });
});
