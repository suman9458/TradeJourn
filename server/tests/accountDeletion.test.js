require('./helpers/testSecurityEnv');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'account_deletion_test_jwt_secret_2026';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { MongoMemoryServer, MongoMemoryReplSet } = require('mongodb-memory-server');

const User = require('../models/User');
const DeletedUser = require('../models/DeletedUser');
const Trade = require('../models/Trade');
const Goal = require('../models/Goal');
const Playbook = require('../models/Playbook');
const Feedback = require('../models/Feedback');
const MT5Account = require('../models/MT5Account');
const MT5AuditLog = require('../models/MT5AuditLog');
const MT5Deal = require('../models/MT5Deal');
const MT5Position = require('../models/MT5Position');
const TradeAuditLog = require('../models/TradeAuditLog');
const OtpToken = require('../models/OtpToken');
const Conversation = require('../models/Conversation');
const { archiveAndDeleteUserAccount } = require('../services/accountDeletionService');

const authRoutes = require('../routes/authRoutes');
const tradeRoutes = require('../routes/tradeRoutes');
const adminRoutes = require('../routes/adminRoutes');
const { attachRequestId, notFoundHandler, errorHandler } = require('../middleware/errorHandler');
const { isEncryptedValue } = require('../utils/encryption');

function buildTestApp() {
  const app = express();
  // Single-hop trust proxy allows distinct X-Forwarded-For client IPs per test case
  // so passwordRecoveryLimiter (5/min per IP) can be tested alongside multi-attempt PIN lockout.
  app.set('trust proxy', 1);
  app.use(attachRequestId);
  app.use(express.json({ limit: '5mb' }));
  app.use('/api/auth', authRoutes);
  app.use('/api/trades', tradeRoutes);
  app.use('/api/admin', adminRoutes);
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

async function jsonRequest(baseUrl, method, path, { token, body, ip = '198.51.100.1' } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      Connection: 'close',
      'Content-Type': 'application/json',
      'X-Forwarded-For': ip,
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

describe('Self-Service Account Deletion & Admin Deleted Users Archive', () => {
  let mongoServer;
  let server;
  let baseUrl;

  before(async () => {
    mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await mongoose.connect(mongoServer.getUri());
    await Promise.all([
      User.init(),
      DeletedUser.init(),
      Trade.init(),
      Goal.init(),
      Playbook.init(),
      Feedback.init(),
      MT5Account.init(),
      MT5AuditLog.init(),
      MT5Deal.init(),
      MT5Position.init(),
      TradeAuditLog.init(),
      OtpToken.init(),
      Conversation.init()
    ]);

    const app = buildTestApp();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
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
      DeletedUser.deleteMany({}),
      Trade.deleteMany({}),
      Goal.deleteMany({}),
      Playbook.deleteMany({}),
      Feedback.deleteMany({}),
      MT5Account.deleteMany({}),
      MT5AuditLog.deleteMany({}),
      MT5Deal.deleteMany({}),
      MT5Position.deleteMany({}),
      TradeAuditLog.deleteMany({}),
      OtpToken.deleteMany({}),
      Conversation.deleteMany({})
    ]);
  });

  it('requires valid 4-digit Security PIN, blocks users without PIN, protects demo & root admin, and enforces 5-attempt lockout', async () => {
    const userNoPin = await User.create({
      name: 'No Pin User',
      userId: '@nopin_user',
      email: 'nopin@example.com',
      password: 'Password@123'
    });
    const noPinToken = signToken(userNoPin);

    // Invalid PIN format rejected by schema validator
    const badFmt = await jsonRequest(baseUrl, 'DELETE', '/api/auth/account', {
      token: noPinToken,
      body: { securityPin: '12a' },
      ip: '198.51.100.10'
    });
    assert.equal(badFmt.status, 400);

    // User without a configured Security PIN cannot delete account
    const missingPinRes = await jsonRequest(baseUrl, 'DELETE', '/api/auth/account', {
      token: noPinToken,
      body: { securityPin: '1234' },
      ip: '198.51.100.10'
    });
    assert.equal(missingPinRes.status, 400);
    assert.equal(missingPinRes.data.code, 'NO_PIN_CONFIGURED');

    // Demo account is read-only and blocked
    const demoUser = await User.create({
      name: 'Pro Trader',
      userId: '@protrader',
      email: 'demo@example.com',
      password: 'Password@123',
      securityPin: '1234',
      role: 'demo'
    });
    const demoRes = await jsonRequest(baseUrl, 'DELETE', '/api/auth/account', {
      token: signToken(demoUser),
      body: { securityPin: '1234' },
      ip: '198.51.100.11'
    });
    assert.equal(demoRes.status, 403);
    assert.equal(demoRes.data.code, 'DEMO_READ_ONLY');

    // Primary system admin cannot delete own account
    const rootAdmin = await User.create({
      name: 'Root Admin',
      userId: '@sumansingh9458',
      email: 'root@example.com',
      password: 'Password@123',
      securityPin: '9876',
      role: 'admin'
    });
    const rootRes = await jsonRequest(baseUrl, 'DELETE', '/api/auth/account', {
      token: signToken(rootAdmin),
      body: { securityPin: '9876' },
      ip: '198.51.100.12'
    });
    assert.notEqual(rootRes.status, 200);
    assert.ok(await User.findById(rootAdmin._id), 'Root admin must remain in database');

    // User with PIN '0042': 5 failed attempts trigger 15-minute lockout (429 PIN_LOCKED)
    const lockUser = await User.create({
      name: 'Lock Test User',
      userId: '@lockuser',
      email: 'lock@example.com',
      password: 'Password@123',
      securityPin: '0042'
    });
    const lockToken = signToken(lockUser);

    for (let attempt = 1; attempt <= 4; attempt++) {
      const wrongRes = await jsonRequest(baseUrl, 'DELETE', '/api/auth/account', {
        token: lockToken,
        body: { securityPin: '9999' },
        ip: '198.51.100.13'
      });
      assert.equal(wrongRes.status, 400);
      assert.equal(wrongRes.data.code, 'INVALID_PIN');
    }

    const fifthRes = await jsonRequest(baseUrl, 'DELETE', '/api/auth/account', {
      token: lockToken,
      body: { securityPin: '9999' },
      ip: '198.51.100.13'
    });
    assert.equal(fifthRes.status, 429);
    assert.equal(fifthRes.data.code, 'PIN_LOCKED');

    // Even sending the CORRECT PIN from a fresh IP must be rejected while account PIN is locked
    const correctWhileLocked = await jsonRequest(baseUrl, 'DELETE', '/api/auth/account', {
      token: lockToken,
      body: { securityPin: '0042' },
      ip: '198.51.100.14'
    });
    assert.equal(correctWhileLocked.status, 429);
    assert.equal(correctWhileLocked.data.code, 'PIN_LOCKED');
    assert.ok(await User.findById(lockUser._id), 'Locked user must NOT be deleted');
  });

  it('archives encrypted PII & sanitized data into DeletedUser, purges live collections, supports re-registration, and powers Admin Deleted Users inspector', async () => {
    const adminUser = await User.create({
      name: 'Admin Reviewer',
      userId: '@sumansingh9458',
      email: 'admin.reviewer@example.com',
      password: 'AdminPassword@123',
      role: 'admin'
    });
    const adminToken = signToken(adminUser);

    const trader = await User.create({
      name: 'Aarav Sharma',
      userId: '@aarav_fx',
      email: 'aarav.sharma@example.com',
      phoneNumber: '+919876543210',
      dob: '1998-05-14',
      password: 'TraderPassword@123',
      securityPin: '0042',
      tradingExperience: 'Intermediate',
      settings: {
        defaultRiskPct: 1.5,
        preferredCurrency: 'USD',
        aiApiKey: 'sk-should-not-leak-secret'
      }
    });
    const traderToken = signToken(trader);

    // Seed verified trades through trade API (generates integritySignature & TradeAuditLog)
    const t1Res = await jsonRequest(baseUrl, 'POST', '/api/trades', {
      token: traderToken,
      ip: '198.51.100.20',
      body: {
        tradeName: 'London Gold Breakout',
        date: '2026-12-20',
        time: '10:30',
        instrument: 'XAUUSD',
        direction: 'Buy',
        bias: 'Bullish',
        session: 'London',
        setupRating: 'A+',
        entryType: 'Breakout',
        confirmation: 'Yes',
        emotion: 'Calm',
        marketCondition: 'Trending',
        levelTraded: 'PDH',
        result: 'WIN',
        rr: 2,
        rResult: 2,
        pips: 45,
        takeProfit: 350,
        takeProfitUSD: 350,
        notes: 'Clean retest and impulse push.',
        images: ['https://res.cloudinary.com/demo/image/upload/v1/chart1.png']
      }
    });
    assert.equal(t1Res.status, 201);

    const t2Res = await jsonRequest(baseUrl, 'POST', '/api/trades', {
      token: traderToken,
      ip: '198.51.100.20',
      body: {
        tradeName: 'NY EURUSD Reversal',
        date: '2026-12-21',
        time: '14:15',
        instrument: 'EURUSD',
        direction: 'Sell',
        bias: 'Bearish',
        session: 'New York',
        setupRating: 'B',
        entryType: 'Early Entry',
        confirmation: 'No',
        emotion: 'Anxious',
        marketCondition: 'Ranging',
        levelTraded: 'Session High',
        result: 'LOSS',
        rr: 1.5,
        rResult: -1,
        pips: -15,
        takeProfit: -120,
        takeProfitUSD: -120,
        mistakes: ['Early Entry']
      }
    });
    assert.equal(t2Res.status, 201);

    // Seed Goal, Playbook, Feedback, MT5Account (with secrets & sensitive login)
    await Goal.create({ userId: trader._id, accountSize: 100000, profitTarget: 8000 });
    await Playbook.create({ userId: trader._id, entryRules: ['Wait for H1 BOS'] });
    await Feedback.create({
      userId: trader._id,
      userName: trader.name,
      userHandle: trader.userId,
      userEmail: trader.email,
      type: 'Feedback',
      message: 'Great analytics!'
    });
    await MT5Account.create({
      userId: trader._id,
      accountName: 'Funded Challenge',
      serverName: 'Exness-MT5Real7',
      login: '414685529',
      apiKeyHash: 'secret-connector-key-never-archive',
      balance: 102500.75,
      equity: 102800.25,
      tradeMode: 'demo'
    });

    // Self-delete with leading-zero Security PIN '0042'
    const delRes = await jsonRequest(baseUrl, 'DELETE', '/api/auth/account', {
      token: traderToken,
      ip: '198.51.100.21',
      body: {
        securityPin: '0042',
        reason: 'Taking a break from trading'
      }
    });
    assert.equal(delRes.status, 200);
    assert.equal(delRes.data.success, true);

    // Old JWT immediately fails against protected endpoints
    const meAfterDelete = await jsonRequest(baseUrl, 'GET', '/api/auth/me', {
      token: traderToken,
      ip: '198.51.100.21'
    });
    assert.equal(meAfterDelete.status, 401);

    // Live collections are completely purged for deleted user
    assert.equal(await User.countDocuments({ _id: trader._id }), 0);
    assert.equal(await Trade.countDocuments({ userId: trader._id }), 0);
    assert.equal(await Goal.countDocuments({ userId: trader._id }), 0);
    assert.equal(await Playbook.countDocuments({ userId: trader._id }), 0);
    assert.equal(await Feedback.countDocuments({ userId: trader._id }), 0);
    assert.equal(await MT5Account.countDocuments({ userId: trader._id }), 0);
    assert.equal(await TradeAuditLog.countDocuments({ userId: trader._id }), 0);

    // Deleted handle & email can be registered again cleanly
    const reregisterRes = await jsonRequest(baseUrl, 'POST', '/api/auth/register', {
      ip: '198.51.100.22',
      body: {
        name: 'Aarav Returned',
        userId: '@aarav_fx',
        dob: '1998-05-14',
        email: 'aarav.sharma@example.com',
        securityPin: '1234',
        password: 'NewPassword@123'
      }
    });
    assert.equal(reregisterRes.status, 201);

    // Inspect raw MongoDB deletedusers record -> verify AES-256-GCM encryption & secret removal
    const rawArchive = await mongoose.connection.db
      .collection('deletedusers')
      .findOne({ originalUserId: String(trader._id) });

    assert.ok(rawArchive, 'DeletedUser archive must exist in MongoDB');
    assert.ok(isEncryptedValue(rawArchive.name), 'Archive name must be AES-256-GCM encrypted in raw DB');
    assert.ok(isEncryptedValue(rawArchive.userId), 'Archive userId must be AES-256-GCM encrypted in raw DB');
    assert.ok(isEncryptedValue(rawArchive.email), 'Archive email must be AES-256-GCM encrypted in raw DB');
    assert.ok(isEncryptedValue(rawArchive.phoneNumber), 'Archive phoneNumber must be encrypted in raw DB');
    assert.ok(isEncryptedValue(rawArchive.dob), 'Archive dob must be encrypted in raw DB');

    assert.equal(rawArchive.password, undefined);
    assert.equal(rawArchive.securityPin, undefined);
    assert.equal(rawArchive.emailHash, undefined);
    assert.equal(rawArchive.userIdHash, undefined);
    assert.equal(rawArchive.settings?.aiApiKey, undefined, 'API keys must never be stored in DeletedUser archive');
    assert.equal(rawArchive.deletionType, 'self');
    assert.equal(rawArchive.verifiedWithPin, true);
    assert.equal(rawArchive.mt5AccountsSnapshot.length, 1);
    assert.equal(rawArchive.mt5AccountsSnapshot[0].maskedLogin, '****5529');
    assert.equal(rawArchive.mt5AccountsSnapshot[0].login, undefined);
    assert.equal(rawArchive.mt5AccountsSnapshot[0].apiKeyHash, undefined);
    assert.equal(rawArchive.mt5AccountsSnapshot[0].investorPassword, undefined);

    // Non-admin user cannot view or purge Admin Deleted Users endpoints
    const freshUser = await User.findById(reregisterRes.data.user.id);
    const nonAdminToken = signToken(freshUser);
    const forbiddenList = await jsonRequest(baseUrl, 'GET', '/api/admin/deleted-users', {
      token: nonAdminToken
    });
    assert.equal(forbiddenList.status, 403);

    // Admin directory lists deleted user with decrypted PII, search filter, and accurate stats
    const adminList = await jsonRequest(baseUrl, 'GET', '/api/admin/deleted-users', {
      token: adminToken
    });
    assert.equal(adminList.status, 200);
    assert.equal(adminList.data.success, true);
    assert.equal(adminList.data.deletedUsers.length, 1);
    assert.equal(adminList.data.stats.totalDeleted, 1);
    assert.equal(adminList.data.stats.selfDeletedCount, 1);
    assert.equal(adminList.data.stats.totalDeletedTrades, 2);
    assert.equal(adminList.data.stats.totalDeletedPnL, 230);

    const listed = adminList.data.deletedUsers[0];
    assert.equal(listed.name, 'Aarav Sharma');
    assert.equal(listed.userId, '@aarav_fx');
    assert.equal(listed.email, 'aarav.sharma@example.com');
    assert.equal(listed.phoneNumber, '+919876543210');
    assert.equal(listed.dob, '1998-05-14');
    assert.equal(listed.deletionReason, 'Taking a break from trading');
    assert.equal(listed.verifiedWithPin, true);
    assert.equal(listed.counts.trades, 2);
    assert.equal(listed.counts.mt5Accounts, 1);
    assert.equal(listed.counts.auditLogs, 2);

    // Case-insensitive search over decrypted email/handle/name works dynamically
    const searchMatch = await jsonRequest(
      baseUrl,
      'GET',
      '/api/admin/deleted-users?search=AARAV.SHARMA',
      { token: adminToken }
    );
    assert.equal(searchMatch.status, 200);
    assert.equal(searchMatch.data.deletedUsers.length, 1);

    const searchMiss = await jsonRequest(
      baseUrl,
      'GET',
      '/api/admin/deleted-users?search=nonexistent_handle_xyz',
      { token: adminToken }
    );
    assert.equal(searchMiss.status, 200);
    assert.equal(searchMiss.data.deletedUsers.length, 0);

    // Admin deep inspector endpoint returns full decrypted archive details
    const detailRes = await jsonRequest(
      baseUrl,
      'GET',
      `/api/admin/deleted-users/${listed.id}`,
      { token: adminToken }
    );
    assert.equal(detailRes.status, 200);
    assert.equal(detailRes.data.user.name, 'Aarav Sharma');
    assert.equal(detailRes.data.performance.totalTrades, 2);
    assert.equal(detailRes.data.performance.wins, 1);
    assert.equal(detailRes.data.performance.losses, 1);
    assert.equal(detailRes.data.performance.totalPnL, 230);
    assert.equal(detailRes.data.recentTrades.length, 2);
    assert.equal(detailRes.data.playbook.entryRules[0], 'Wait for H1 BOS');
    assert.equal(detailRes.data.goals[0].accountSize, 100000);
    assert.equal(detailRes.data.mt5Accounts[0].maskedLogin, '****5529');
    assert.equal(detailRes.data.feedbacks[0].message, 'Great analytics!');

    // Admin-initiated user deletion (DELETE /api/admin/users/:id) also archives under deletionType: 'admin'
    const adminDelRes = await jsonRequest(
      baseUrl,
      'DELETE',
      `/api/admin/users/${freshUser._id}`,
      { token: adminToken }
    );
    assert.equal(adminDelRes.status, 200);

    const listAfterAdminDel = await jsonRequest(baseUrl, 'GET', '/api/admin/deleted-users', {
      token: adminToken
    });
    assert.equal(listAfterAdminDel.status, 200);
    assert.equal(listAfterAdminDel.data.deletedUsers.length, 2);
    assert.equal(listAfterAdminDel.data.stats.selfDeletedCount, 1);
    assert.equal(listAfterAdminDel.data.stats.adminDeletedCount, 1);

    // Admin permanent purge of archived record
    const purgeRes = await jsonRequest(
      baseUrl,
      'DELETE',
      `/api/admin/deleted-users/${listed.id}`,
      { token: adminToken }
    );
    assert.equal(purgeRes.status, 200);
    assert.equal(await DeletedUser.countDocuments({ _id: listed.id }), 0);
  });

  it('rolls back completely when failure occurs during archive creation, collection purges, user delete, or commit', async () => {
    const trader = await User.create({
      name: 'Rollback Trader',
      userId: '@rollback_fx',
      email: 'rollback@example.com',
      password: 'Password@123',
      securityPin: '0042'
    });
    const token = signToken(trader);

    const acc = await MT5Account.create({
      userId: trader._id,
      accountName: 'Main MT5',
      serverName: 'Broker-Demo',
      login: '777888999',
      apiKeyHash: 'secret-key-001',
      balance: 10000,
      equity: 10000
    });
    await Trade.create({
      userId: trader._id,
      tradeName: 'eurusd301220261000',
      date: '2026-12-30',
      time: '10:00',
      instrument: 'EURUSD',
      direction: 'Buy',
      result: 'WIN',
      rr: 2,
      rResult: 2,
      pips: 25,
      takeProfit: 200,
      takeProfitUSD: 200
    });
    await Goal.create({ userId: trader._id, accountSize: 50000, profitTarget: 4000 });
    await Playbook.create({ userId: trader._id, entryRules: ['Wait for BOS'] });
    await Feedback.create({ userId: trader._id, userName: trader.name, userHandle: trader.userId, type: 'Bug', message: 'Check' });
    await MT5AuditLog.create({ userId: trader._id, accountId: acc._id, event: 'paired' });
    await MT5Deal.create({
      userId: trader._id,
      accountId: acc._id,
      dealTicket: 1001,
      positionId: 2001,
      symbol: 'EURUSD',
      normalizedSymbol: 'EURUSD',
      type: 'BUY',
      entry: 'IN',
      volume: 0.1,
      price: 1.1,
      timeUTC: new Date(),
      profit: 10
    });
    await MT5Position.create({
      userId: trader._id,
      accountId: acc._id,
      positionId: 2001,
      symbol: 'EURUSD',
      normalizedSymbol: 'EURUSD',
      direction: 'Buy',
      volume: 0.1,
      openPrice: 1.1,
      openTimeUTC: new Date()
    });
    await OtpToken.create({ userId: trader._id, identifier: trader.email, destination: trader.email, otpHash: 'hash', expiresAt: new Date(Date.now() + 60000) });
    await Conversation.create({ userId: trader._id, conversationId: `conv_${Date.now()}`, title: 'Chat' });
    await TradeAuditLog.create({
      tradeId: new mongoose.Types.ObjectId(),
      userId: trader._id,
      sequenceNumber: 1,
      eventType: 'Trade Created',
      recordVersion: 1,
      previousAuditHash: 'GENESIS',
      currentAuditSignature: 'sig_1',
      auditKeyVersion: 1
    });

    const assertAllLiveDataIntact = async (label) => {
      assert.equal(await DeletedUser.countDocuments({ originalUserId: String(trader._id) }), 0, `${label}: 0 archives`);
      assert.equal(await User.countDocuments({ _id: trader._id }), 1, `${label}: user intact`);
      assert.equal(await Trade.countDocuments({ userId: trader._id }), 1, `${label}: trade intact`);
      assert.equal(await Goal.countDocuments({ userId: trader._id }), 1, `${label}: goal intact`);
      assert.equal(await Playbook.countDocuments({ userId: trader._id }), 1, `${label}: playbook intact`);
      assert.equal(await Feedback.countDocuments({ userId: trader._id }), 1, `${label}: feedback intact`);
      assert.equal(await MT5Account.countDocuments({ userId: trader._id }), 1, `${label}: mt5 account intact`);
      assert.equal(await MT5AuditLog.countDocuments({ userId: trader._id }), 1, `${label}: mt5 audit intact`);
      assert.equal(await MT5Deal.countDocuments({ userId: trader._id }), 1, `${label}: mt5 deal intact`);
      assert.equal(await MT5Position.countDocuments({ userId: trader._id }), 1, `${label}: mt5 pos intact`);
      assert.equal(await OtpToken.countDocuments({ userId: trader._id }), 1, `${label}: otp intact`);
      assert.equal(await Conversation.countDocuments({ userId: trader._id }), 1, `${label}: conversation intact`);
      assert.equal(await TradeAuditLog.countDocuments({ userId: trader._id }), 1, `${label}: audit log intact`);
    };

    // Stage 1 failure: Archive creation failure
    const origCreate = DeletedUser.create;
    DeletedUser.create = async () => { throw new Error('Simulated archive write failure'); };
    try {
      const r = await jsonRequest(baseUrl, 'DELETE', '/api/auth/account', {
        token,
        ip: '198.51.100.30',
        body: { securityPin: '0042' }
      });
      assert.equal(r.status, 500);
    } finally {
      DeletedUser.create = origCreate;
    }
    await assertAllLiveDataIntact('archive failure');

    // Stage 2 failure: Mid-purge failure after archive & Trade.deleteMany ran inside tx
    const origMt5DeleteMany = MT5Account.deleteMany;
    MT5Account.deleteMany = () => { throw new Error('Simulated mid-purge MT5 deletion failure'); };
    try {
      const r = await jsonRequest(baseUrl, 'DELETE', '/api/auth/account', {
        token,
        ip: '198.51.100.31',
        body: { securityPin: '0042' }
      });
      assert.equal(r.status, 500);
    } finally {
      MT5Account.deleteMany = origMt5DeleteMany;
    }
    await assertAllLiveDataIntact('mid-purge failure');

    // Stage 3 failure: Final User.deleteOne fails after all collection purges inside tx
    const origUserDeleteOne = User.deleteOne;
    User.deleteOne = () => { throw new Error('Simulated User.deleteOne failure'); };
    try {
      const r = await jsonRequest(baseUrl, 'DELETE', '/api/auth/account', {
        token,
        ip: '198.51.100.32',
        body: { securityPin: '0042' }
      });
      assert.equal(r.status, 500);
    } finally {
      User.deleteOne = origUserDeleteOne;
    }
    await assertAllLiveDataIntact('final user deletion failure');

    // Stage 4 failure: commitTransaction failure rolls back entire tx
    const origStartSession = mongoose.startSession;
    mongoose.startSession = async (...args) => {
      const realSession = await origStartSession.apply(mongoose, args);
      realSession.commitTransaction = async () => {
        throw new Error('Simulated commit failure');
      };
      return realSession;
    };
    try {
      const r = await jsonRequest(baseUrl, 'DELETE', '/api/auth/account', {
        token,
        ip: '198.51.100.33',
        body: { securityPin: '0042' }
      });
      assert.equal(r.status, 500);
    } finally {
      mongoose.startSession = origStartSession;
    }
    await assertAllLiveDataIntact('commit failure');

    // Stage 5: Retry succeeds atomically -> creates exact 1 archive and removes ALL 12 live collections
    const okRes = await jsonRequest(baseUrl, 'DELETE', '/api/auth/account', {
      token,
      ip: '198.51.100.34',
      body: { securityPin: '0042' }
    });
    assert.equal(okRes.status, 200);
    assert.equal(await DeletedUser.countDocuments({ originalUserId: String(trader._id) }), 1);
    assert.equal(await User.countDocuments({ _id: trader._id }), 0);
    assert.equal(await MT5AuditLog.countDocuments({ userId: trader._id }), 0);
    assert.equal(await MT5Deal.countDocuments({ userId: trader._id }), 0);
    assert.equal(await MT5Position.countDocuments({ userId: trader._id }), 0);
    assert.equal(await OtpToken.countDocuments({ userId: trader._id }), 0);
    assert.equal(await Conversation.countDocuments({ userId: trader._id }), 0);
  });

  it('prevents duplicate archives under concurrent deletion requests and retries', async () => {
    const admin = await User.create({
      name: 'Admin Conc',
      userId: '@sumansingh9458',
      email: 'admin.conc@example.com',
      password: 'Password@123',
      role: 'admin'
    });
    const trader = await User.create({
      name: 'Concurrent User',
      userId: '@conc_fx',
      email: 'conc@example.com',
      password: 'Password@123',
      securityPin: '0099'
    });
    await Trade.create({
      userId: trader._id,
      tradeName: 'xauusd301220261100',
      date: '2026-12-30',
      time: '11:00',
      instrument: 'XAUUSD',
      direction: 'Sell',
      result: 'LOSS',
      rr: 1.5,
      rResult: -1,
      pips: -15,
      takeProfit: -100,
      takeProfitUSD: -100
    });

    const selfToken = signToken(trader);
    const adminToken = signToken(admin);

    // Concurrent self + self + admin deletion requests simultaneously
    const [r1, r2, r3] = await Promise.all([
      jsonRequest(baseUrl, 'DELETE', '/api/auth/account', {
        token: selfToken,
        ip: '198.51.100.40',
        body: { securityPin: '0099' }
      }),
      jsonRequest(baseUrl, 'DELETE', '/api/auth/account', {
        token: selfToken,
        ip: '198.51.100.41',
        body: { securityPin: '0099' }
      }),
      jsonRequest(baseUrl, 'DELETE', `/api/admin/users/${trader._id}`, {
        token: adminToken,
        ip: '198.51.100.42'
      })
    ]);

    const successes = [r1, r2, r3].filter((r) => r.status === 200);
    const nonSuccesses = [r1, r2, r3].filter((r) => r.status !== 200);
    assert.equal(successes.length, 1, 'Exactly one concurrent deletion must succeed');
    assert.equal(nonSuccesses.length, 2, 'Competing deletion calls must be rejected');
    assert.equal(await DeletedUser.countDocuments({ originalUserId: String(trader._id) }), 1);
    assert.equal(await User.countDocuments({ _id: trader._id }), 0);
    assert.equal(await Trade.countDocuments({ userId: trader._id }), 0);

    // Delayed retry must fail cleanly without creating any duplicate archive
    const retryAdmin = await jsonRequest(baseUrl, 'DELETE', `/api/admin/users/${trader._id}`, {
      token: adminToken,
      ip: '198.51.100.43'
    });
    assert.equal(retryAdmin.status, 404);
    assert.equal(await DeletedUser.countDocuments({ originalUserId: String(trader._id) }), 1);

    // Direct service invocation retry must reject without duplicating
    await assert.rejects(
      () => archiveAndDeleteUserAccount({
        targetUser: trader,
        deletionType: 'admin',
        deletedByUser: admin
      }),
      (err) => err && (err.code === 'USER_NOT_FOUND' || err.code === 'ACCOUNT_ALREADY_DELETED')
    );
    assert.equal(await DeletedUser.countDocuments({ originalUserId: String(trader._id) }), 1);
  });

  it('fails safely without deleting anything when MongoDB transactions are unavailable (standalone fallback forbidden)', async () => {
    await mongoose.disconnect();
    const standalone = await MongoMemoryServer.create();
    try {
      await mongoose.connect(standalone.getUri());
      await Promise.all([User.init(), DeletedUser.init(), Trade.init()]);

      const trader = await User.create({
        name: 'Standalone User',
        userId: '@standalone_fx',
        email: 'standalone@example.com',
        password: 'Password@123',
        securityPin: '0042'
      });
      await Trade.create({
        userId: trader._id,
        tradeName: 'gbpusd301220261200',
        date: '2026-12-30',
        time: '12:00',
        instrument: 'GBPUSD',
        direction: 'Buy',
        result: 'WIN',
        rr: 2,
        rResult: 2,
        pips: 20,
        takeProfit: 150,
        takeProfitUSD: 150
      });

      const res = await jsonRequest(baseUrl, 'DELETE', '/api/auth/account', {
        token: signToken(trader),
        ip: '198.51.100.50',
        body: { securityPin: '0042' }
      });

      assert.equal(res.status, 503);
      assert.equal(res.data.code, 'TRANSACTIONS_UNAVAILABLE');
      assert.equal(await DeletedUser.countDocuments({ originalUserId: String(trader._id) }), 0);
      assert.equal(await User.countDocuments({ _id: trader._id }), 1);
      assert.equal(await Trade.countDocuments({ userId: trader._id }), 1);
    } finally {
      await mongoose.disconnect();
      await standalone.stop();
      await mongoose.connect(mongoServer.getUri());
    }
  });
});
