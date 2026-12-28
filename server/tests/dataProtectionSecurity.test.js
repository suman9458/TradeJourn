require('./helpers/testSecurityEnv');

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'data_protection_test_jwt_secret_2026_isolated';
process.env.ADMIN_EMAIL = 'admin@testjourn.local';

const User = require('../models/User');
const Feedback = require('../models/Feedback');
const OtpToken = require('../models/OtpToken');
const MT5Account = require('../models/MT5Account');
const MT5Deal = require('../models/MT5Deal');
const MT5AuditLog = require('../models/MT5AuditLog');
const Trade = require('../models/Trade');
const TradeAuditLog = require('../models/TradeAuditLog');
const Playbook = require('../models/Playbook');
const Goal = require('../models/Goal');

const {
  encryptValue,
  decryptValue,
  isEncryptedValue,
  resolveDomainKey
} = require('../utils/encryption');
const { computeEmailHash, computeUserIdHash, computeMt5LoginHash } = require('../utils/blindIndex');
const { hashSecurityPin, verifySecurityPin, isBcryptHash } = require('../utils/pinSecurity');
const { INTEGRITY_STATUS, verifyTradeIntegrity } = require('../utils/tradeIntegrity');
const { IntegrityViolationError } = require('../utils/cryptoErrors');
const { verifyAuditLogChain } = require('../services/auditService');
const { seedDemoData } = require('../utils/seedData');
const { processDealsBatch } = require('../services/mt5SyncService');
const {
  runDataProtectionMigration,
  rollbackDataProtectionMigration,
  verifyMigrationConsistency
} = require('../migrations/003_encrypt_and_integrity_migration');
const { getRuleBasedCoachAnalysis } = require('../controllers/aiController');
const { getTradeStats, getTradeDetails } = require('../services/ai/journalTools');
const { sanitizeForLog } = require('../utils/logger');

const authRoutes = require('../routes/authRoutes');
const tradeRoutes = require('../routes/tradeRoutes');
const analyticsRoutes = require('../routes/analyticsRoutes');
const reviewRoutes = require('../routes/reviewRoutes');
const adminRoutes = require('../routes/adminRoutes');
const feedbackRoutes = require('../routes/feedbackRoutes');
const mt5Routes = require('../routes/mt5Routes');
const { attachRequestId, notFoundHandler, errorHandler } = require('../middleware/errorHandler');

function createTestServer() {
  const app = express();
  app.use(express.json({
    verify: (req, _res, buf) => {
      req.rawBody = buf.toString('utf8');
    }
  }));
  app.use(attachRequestId);
  app.use('/api/auth', authRoutes);
  app.use('/api/trades', tradeRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/reviews', reviewRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/feedback', feedbackRoutes);
  app.use('/api/mt5', mt5Routes);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

async function httpJson(server, method, urlPath, { token, body, headers = {} } = {}) {
  const addr = server.address();
  const payload = body !== undefined ? JSON.stringify(body) : undefined;
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port: addr.port,
      path: urlPath,
      method,
      headers: {
        ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers
      }
    }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        let parsed = data;
        try {
          parsed = JSON.parse(data);
        } catch {
          // CSV or plain text response
        }
        resolve({ status: res.statusCode, headers: res.headers, body: parsed, text: data });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

describe('Preventive Database Data Protection & Integrity Security Suite', () => {
  let mongod;
  let server;
  let tmpCheckpointDir;

  before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await User.init();
    await MT5Account.init();
    await Trade.init();
    await TradeAuditLog.init();

    const app = createTestServer();
    server = app.listen(0);
    tmpCheckpointDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-audit-cp-'));
  });

  after(async () => {
    delete process.env.AUDIT_CHECKPOINT_FILE;
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
    if (server) server.close();
    if (tmpCheckpointDir) fs.rmSync(tmpCheckpointDir, { recursive: true, force: true });
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      Feedback.deleteMany({}),
      OtpToken.deleteMany({}),
      MT5Account.deleteMany({}),
      MT5Deal.deleteMany({}),
      Trade.deleteMany({}),
      TradeAuditLog.deleteMany({}),
      MT5AuditLog.deleteMany({}),
      Playbook.deleteMany({}),
      Goal.deleteMany({})
    ]);
    delete process.env.AUDIT_CHECKPOINT_FILE;
  });

  describe('1. AES-256-GCM Core Cryptographic Primitives & Key Management', () => {
    it('encrypts with fresh random 12-byte IV, authenticates AAD, rejects wrong key and tampered ciphertext, prevents double encryption', () => {
      const a1 = encryptValue('Alice Trader', { domain: 'user', field: 'name', recordId: 'rec_1' });
      const a2 = encryptValue('Alice Trader', { domain: 'user', field: 'name', recordId: 'rec_1' });

      assert.equal(isEncryptedValue(a1), true);
      assert.notEqual(a1, a2, 'Each encryption must generate a fresh random IV');
      assert.equal(decryptValue(a1, { domain: 'user', field: 'name', recordId: 'rec_1' }), 'Alice Trader');

      // Double encryption prevention
      assert.equal(encryptValue(a1, { domain: 'user', field: 'name', recordId: 'rec_1' }), a1);

      // AAD cross-record / cross-field swap rejection
      assert.throws(() => decryptValue(a1, { domain: 'user', field: 'name', recordId: 'rec_2' }), /DECRYPTION_FAILED|Decryption/);
      assert.throws(() => decryptValue(a1, { domain: 'user', field: 'email', recordId: 'rec_1' }), /DECRYPTION_FAILED|Decryption/);

      // Tampered ciphertext rejection
      const parts = a1.split(':');
      parts[4] = Buffer.from('tampered_payload_bytes').toString('base64');
      assert.throws(() => decryptValue(parts.join(':'), { domain: 'user', field: 'name', recordId: 'rec_1' }), /Decryption/);

      // Wrong key rejection
      const origKey = process.env.USER_ENCRYPTION_KEY;
      process.env.USER_ENCRYPTION_KEY = '9999999999999999999999999999999999999999999999999999999999999999';
      try {
        assert.throws(() => decryptValue(a1, { domain: 'user', field: 'name', recordId: 'rec_1' }), /Decryption/);
      } finally {
        process.env.USER_ENCRYPTION_KEY = origKey;
      }

      // Missing key fails closed without auto-generating fallback key
      delete process.env.USER_ENCRYPTION_KEY;
      try {
        assert.throws(() => resolveDomainKey('user'), /Missing required security key/);
      } finally {
        process.env.USER_ENCRYPTION_KEY = origKey;
      }
    });
  });

  describe('2. User PII Encryption, Blind Indexes, Auth, OTP, OAuth, Profile, Admin Search & No PII Logs', () => {
    it('stores encrypted PII in raw DB across all write methods, preserves auth flows, and never leaks hashes or PII', async () => {
      // Registration via API
      const regRes = await httpJson(server, 'POST', '/api/auth/register', {
        body: {
          name: 'Rohan Mehta',
          userId: '@rohanfx',
          dob: '1997-08-21',
          email: 'rohan@example.com',
          phoneNumber: '+91 9876543210',
          securityPin: '0042',
          password: 'Password123!'
        }
      });
      assert.equal(regRes.status, 201);
      assert.equal(regRes.body.user.name, 'Rohan Mehta');
      assert.equal(regRes.body.user.email, 'rohan@example.com');
      assert.equal(regRes.body.user.securityPin, undefined);
      assert.equal(regRes.body.user.emailHash, undefined);

      // Raw MongoDB check — MUST be unreadable ciphertext with NO plaintext searchable copies
      const rawUser = await mongoose.connection.db.collection('users').findOne({ _id: new mongoose.Types.ObjectId(regRes.body.user.id) });
      for (const field of ['name', 'userId', 'email', 'phoneNumber', 'dob']) {
        assert.equal(isEncryptedValue(rawUser[field]), true, `Raw users.${field} must be AES-256-GCM encrypted`);
        assert.equal(JSON.stringify(rawUser).includes('Rohan Mehta'), false);
        assert.equal(JSON.stringify(rawUser).includes('rohan@example.com'), false);
        assert.equal(JSON.stringify(rawUser).includes('9876543210'), false);
      }
      assert.equal(rawUser.userIdHash, computeUserIdHash('@rohanfx'));
      assert.equal(rawUser.emailHash, computeEmailHash('rohan@example.com'));
      assert.equal(rawUser.pinHashVersion, 2);
      assert.equal(isBcryptHash(rawUser.securityPin), true);

      // Duplicate account detection via blind indexes
      const dupEmail = await httpJson(server, 'POST', '/api/auth/register', {
        body: {
          name: 'Clone Trader',
          userId: '@rohanclone',
          dob: '1998-01-01',
          email: 'ROHAN@example.com',
          password: 'Password123!'
        }
      });
      assert.equal(dupEmail.status, 400);

      // Login by handle, email, and phone works transparently
      const loginHandle = await httpJson(server, 'POST', '/api/auth/login', {
        body: { userId: 'rohanfx', password: 'Password123!' }
      });
      assert.equal(loginHandle.status, 200);
      assert.equal(loginHandle.body.user.email, 'rohan@example.com');

      const loginEmail = await httpJson(server, 'POST', '/api/auth/login', {
        body: { userId: 'rohan@example.com', password: 'Password123!' }
      });
      assert.equal(loginEmail.status, 200);
      const token = loginEmail.body.token;

      // Profile Update & blind-index resync
      const updRes = await httpJson(server, 'PUT', '/api/auth/settings', {
        token,
        body: {
          name: 'Rohan M. Pro',
          phoneNumber: '+1-415-555-0199'
        }
      });
      assert.equal(updRes.status, 200);
      assert.equal(updRes.body.user.name, 'Rohan M. Pro');
      assert.equal(updRes.body.user.phoneNumber, '+1-415-555-0199');
      assert.equal(updRes.body.user.securityPin, undefined);
      assert.equal(updRes.body.user.pinHashVersion, undefined);
      assert.equal(updRes.body.user.phoneHash, undefined);

      // UpdateOne & FindOneAndUpdate & BulkWrite coverage on User
      await User.updateOne({ _id: regRes.body.user.id }, { $set: { dob: '1996-02-02' } });
      await User.findOneAndUpdate({ emailHash: computeEmailHash('rohan@example.com') }, { $set: { name: 'Rohan Verified' } });
      const bulkId = new mongoose.Types.ObjectId();
      await User.bulkWrite([
        {
          insertOne: {
            document: {
              _id: bulkId,
              name: 'Bulk User',
              userId: '@bulkuser',
              email: 'bulk@example.com',
              phoneNumber: '+19998887777',
              dob: '1995-05-05',
              password: await bcrypt.hash('Password123!', 10)
            }
          }
        },
        {
          updateOne: {
            filter: { _id: bulkId },
            update: { $set: { name: 'Bulk User Updated' } }
          }
        }
      ]);
      const rawBulk = await mongoose.connection.db.collection('users').findOne({ _id: bulkId });
      assert.equal(isEncryptedValue(rawBulk.name), true);
      assert.equal(isEncryptedValue(rawBulk.email), true);
      const decBulk = await User.findById(bulkId).lean();
      assert.equal(decBulk.name, 'Bulk User Updated');
      assert.equal(decBulk.email, 'bulk@example.com');

      // Feedback collection has NO plaintext PII duplication
      const fbRes = await httpJson(server, 'POST', '/api/feedback', {
        token,
        body: { type: 'Feedback', message: 'Great analytics engine', page: 'Overview' }
      });
      assert.equal(fbRes.status, 201);
      const rawFb = await mongoose.connection.db.collection('feedbacks').findOne({});
      assert.equal(isEncryptedValue(rawFb.userName), true);
      assert.equal(isEncryptedValue(rawFb.userHandle), true);
      assert.equal(isEncryptedValue(rawFb.userEmail), true);

      // Forgot Password OTP & Pin Reset encrypts OtpToken and enforces leading-zero PIN
      const otpSend = await httpJson(server, 'POST', '/api/auth/forgot-password/send-otp', {
        body: { identifier: '+14155550199' }
      });
      assert.equal(otpSend.status, 200);
      assert.ok(otpSend.body.devOtp);
      const rawOtp = await mongoose.connection.db.collection('otptokens').findOne({});
      assert.equal(isEncryptedValue(rawOtp.identifier), true);
      assert.equal(isEncryptedValue(rawOtp.destination), true);

      const otpVerify = await httpJson(server, 'POST', '/api/auth/forgot-password/verify-otp', {
        body: { identifier: 'rohan@example.com', otp: otpSend.body.devOtp }
      });
      assert.equal(otpVerify.status, 200);

      // Wrong PIN (stripping leading zeros) MUST fail & NOT reset password
      const badOtpReset = await httpJson(server, 'POST', '/api/auth/forgot-password/reset-password', {
        body: { resetToken: otpVerify.body.resetToken, newPassword: 'NewPassword99!', securityPin: '0041' }
      });
      assert.equal(badOtpReset.status, 400);

      const goodOtpReset = await httpJson(server, 'POST', '/api/auth/forgot-password/reset-password', {
        body: { resetToken: otpVerify.body.resetToken, newPassword: 'NewPassword99!', securityPin: '0042' }
      });
      assert.equal(goodOtpReset.status, 200);

      // Google OAuth verified user login via mocked google-auth-library token verification -> ensure blind index query
      const { OAuth2Client } = require('google-auth-library');
      const origVerify = OAuth2Client.prototype.verifyIdToken;
      const origGoogleId = process.env.GOOGLE_CLIENT_ID;
      process.env.GOOGLE_CLIENT_ID = 'test-google-client-id';
      OAuth2Client.prototype.verifyIdToken = async () => ({
        getPayload: () => ({
          iss: 'https://accounts.google.com',
          exp: Math.floor(Date.now() / 1000) + 3600,
          email: 'rohan@example.com',
          email_verified: true,
          name: 'Rohan Verified',
          sub: 'google-sub-123456'
        })
      });
      try {
        const oauthRes = await httpJson(server, 'POST', '/api/auth/social', {
          body: { provider: 'google', idToken: 'valid.google.id.token' }
        });
        assert.equal(oauthRes.status, 200);
        assert.equal(oauthRes.body.user.email, 'rohan@example.com');
        assert.equal(oauthRes.body.user.id, regRes.body.user.id);
      } finally {
        OAuth2Client.prototype.verifyIdToken = origVerify;
        process.env.GOOGLE_CLIENT_ID = origGoogleId;
      }
      const adminUser = await User.create({
        name: 'Admin Supervisor',
        userId: '@adminsup',
        email: 'adminsup@example.com',
        role: 'admin',
        password: 'AdminPassword123!'
      });
      const adminToken = jwt.sign({ id: adminUser._id, tokenVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '1h' });

      // Admin User Search works across decrypted PII while raw DB stays encrypted
      const adminSearch = await httpJson(server, 'GET', '/api/admin/users?search=Rohan', { token: adminToken });
      assert.equal(adminSearch.status, 200);
      assert.equal(adminSearch.body.users.length, 1);
      assert.equal(adminSearch.body.users[0].email, 'rohan@example.com');
      assert.equal(adminSearch.body.users[0].securityPin, undefined);

      // Logger sanitization redacts keys & PII fields cleanly
      const scrubbed = sanitizeForLog({
        name: 'Rohan Verified',
        email: 'rohan@example.com',
        USER_ENCRYPTION_KEY: 'secret-value',
        PIN_PEPPER: 'secret-pepper',
        nested: { login: 88123456, balance: 15000 }
      });
      assert.equal(scrubbed.name, '[REDACTED]');
      assert.equal(scrubbed.email, '[REDACTED]');
      assert.equal(scrubbed.USER_ENCRYPTION_KEY, '[REDACTED]');
      assert.equal(scrubbed.PIN_PEPPER, '[REDACTED]');
      assert.equal(scrubbed.nested.login, '[REDACTED]');
      assert.equal(scrubbed.nested.balance, '[REDACTED]');
    });

    it('enforces leading-zero PIN, upgrades legacy v1 hashes on success without double-hashing, locks after 5 failures, and has no 1234 fallback', async () => {
      // Seed demo & admin without PIN env var -> NO '1234' fallback created
      await seedDemoData();
      const seededAdmin = await User.findOne({ role: 'admin' }).select('+securityPin');
      assert.ok(seededAdmin);
      assert.equal(Boolean(seededAdmin.securityPin), false, 'seedDemoData must never inject hardcoded 1234 fallback PIN');

      // Legacy pre-pepper bcrypt hash preservation & upgrade on verified PIN match
      const legacyPinHash = await bcrypt.hash('0091', 10);
      assert.equal((await hashSecurityPin(legacyPinHash)).skippedDoubleHash, true, 'Must never double-hash an existing bcrypt hash');

      const user = await User.create({
        name: 'Legacy Pin User',
        userId: '@legacypin',
        email: 'legacypin@example.com',
        password: 'Password123!',
        securityPin: legacyPinHash,
        pinHashVersion: 1
      });
      const reloaded = await User.findById(user._id).select('+securityPin');
      assert.equal(reloaded.securityPin, legacyPinHash, 'Existing legacy hash must be preserved on save without double-hashing');

      // Failed verify must NOT upgrade hash
      assert.equal(await reloaded.comparePin('9100'), false);
      const afterFail = await User.findById(user._id).select('+securityPin');
      assert.equal(afterFail.securityPin, legacyPinHash);
      assert.equal(afterFail.pinHashVersion, 1);

      // Successful verify with exact leading zeros upgrades transparently to v2 peppered
      assert.equal(await afterFail.comparePin('0091'), true);
      const afterUpgrade = await User.findById(user._id).select('+securityPin');
      assert.equal(afterUpgrade.pinHashVersion, 2);
      assert.notEqual(afterUpgrade.securityPin, legacyPinHash);
      assert.equal(await afterUpgrade.comparePin('0091'), true);

      // 5 bad attempts triggers temporary lockout (direct controller call isolates per-account lockout from IP limiter)
      const { forgotPasswordResetWithPin } = require('../controllers/authController');
      const invokePinReset = async (body) => {
        let code = 200;
        let payload = null;
        const mockRes = { status: (c) => { code = c; return mockRes; }, json: (p) => { payload = p; return mockRes; } };
        await forgotPasswordResetWithPin({ body }, mockRes, (err) => { if (err) throw err; });
        return { status: code, body: payload };
      };
      for (let i = 1; i <= 5; i++) {
        const res = await invokePinReset({ identifier: '@legacypin', securityPin: '9999', newPassword: 'Password999!' });
        assert.equal(res.status, i < 5 ? 400 : 429);
      }
      const lockedRes = await invokePinReset({ identifier: '@legacypin', securityPin: '0091', newPassword: 'Password999!' });
      assert.equal(lockedRes.status, 429);
    });
  });

  describe('3. MT5 Sensitive Encryption, Python HMAC Compatibility & Deal Sync', () => {
    it('encrypts login, exact decimal balance/equity, apiKeyHash, keeps HMAC valid, and scrubs MT5AuditLog & MT5Deal', async () => {
      const user = await User.create({
        name: 'MT5 Trader',
        userId: '@mt5trader',
        email: 'mt5@example.com',
        password: 'Password123!'
      });
      const reusableSecret = crypto.randomBytes(32).toString('hex');
      const apiKeyId = 'mt5_key_test_1234';

      const acc = await MT5Account.create({
        userId: user._id,
        serverName: 'Broker-Live01',
        login: 88123456,
        accountName: 'Live Vault',
        tradeMode: 'live',
        balance: 10250.75,
        equity: 10312.43,
        connectionMethod: 'vps',
        apiKeyId,
        apiKeyHash: reusableSecret,
        isActive: true
      });

      const rawAcc = await mongoose.connection.db.collection('mt5accounts').findOne({ _id: acc._id });
      assert.equal(isEncryptedValue(rawAcc.login), true);
      assert.equal(isEncryptedValue(rawAcc.balance), true);
      assert.equal(isEncryptedValue(rawAcc.equity), true);
      assert.equal(isEncryptedValue(rawAcc.apiKeyHash), true);
      assert.equal(rawAcc.loginHash, computeMt5LoginHash(88123456));
      assert.equal(rawAcc.investorPassword || '', '');

      // Authorized read preserves decimal precision
      const hydrated = await MT5Account.findById(acc._id);
      assert.equal(hydrated.login, 88123456);
      assert.equal(hydrated.balance, 10250.75);
      assert.equal(hydrated.equity, 10312.43);
      assert.equal(JSON.stringify(hydrated.toJSON()).includes(reusableSecret), false);

      // Python connector HMAC signed heartbeat works without regenerating secret
      const hbBody = { balance: 10500.25, equity: 10625.89, margin: 120, freeMargin: 10505.89, floatingProfit: 125.64 };
      const rawBody = JSON.stringify(hbBody);
      const ts = Math.floor(Date.now() / 1000).toString();
      const nonce = crypto.randomBytes(8).toString('hex');
      const bodyHash = crypto.createHash('sha256').update(rawBody).digest('hex');
      const payloadToSign = `POST:/api/mt5/telemetry/heartbeat:${ts}:${nonce}:${bodyHash}`;
      const sig = crypto.createHmac('sha256', reusableSecret).update(payloadToSign).digest('hex');

      const hbRes = await httpJson(server, 'POST', '/api/mt5/telemetry/heartbeat', {
        body: hbBody,
        headers: {
          'x-connector-key': apiKeyId,
          'x-connector-timestamp': ts,
          'x-connector-nonce': nonce,
          'x-connector-signature': sig
        }
      });
      assert.equal(hbRes.status, 200);

      const updatedRaw = await mongoose.connection.db.collection('mt5accounts').findOne({ _id: acc._id });
      assert.equal(isEncryptedValue(updatedRaw.balance), true);
      assert.equal(isEncryptedValue(updatedRaw.equity), true);
      assert.equal(
        decryptValue(updatedRaw.apiKeyHash, { domain: 'mt5', field: 'apiKeyHash', recordId: String(acc._id) }),
        reusableSecret,
        'Existing connector secret must not be regenerated'
      );

      const updatedHydrated = await MT5Account.findById(acc._id).select('+apiKeyHash');
      assert.equal(updatedHydrated.balance, 10500.25);
      assert.equal(updatedHydrated.equity, 10625.89);

      // Synced MT5 deals scrub PII/login from rawPayload & emit MT5 Trade Synced audit log
      const syncOut = await processDealsBatch(updatedHydrated, user._id, [
        {
          dealTicket: 9001,
          orderTicket: 9001,
          positionId: 77701,
          symbol: 'EURUSD',
          type: 'BUY',
          entry: 'IN',
          volume: 0.5,
          price: 1.1000,
          timeUTC: '2026-12-20T10:00:00Z',
          profit: 0,
          commission: -2,
          swap: 0,
          rawPayload: { login: 88123456, apiSecret: reusableSecret, email: 'mt5@example.com', ticket: 9001 }
        },
        {
          dealTicket: 9002,
          orderTicket: 9002,
          positionId: 77701,
          symbol: 'EURUSD',
          type: 'SELL',
          entry: 'OUT',
          volume: 0.5,
          price: 1.1050,
          timeUTC: '2026-12-20T12:00:00Z',
          profit: 250,
          commission: -2,
          swap: 0,
          rawPayload: { login: 88123456, ticket: 9002, equity: 10875.89 }
        }
      ]);
      assert.equal(syncOut.closedPositions.length, 1);
      const rawDeal = await mongoose.connection.db.collection('mt5deals').findOne({ dealTicket: 9001 });
      assert.equal(rawDeal.rawPayload.login, undefined);
      assert.equal(rawDeal.rawPayload.apiSecret, undefined);
      assert.equal(rawDeal.rawPayload.email, undefined);

      const syncTrade = await Trade.findOne({ userId: user._id, mt5PositionId: 77701 });
      assert.equal(syncTrade.integrityStatus, INTEGRITY_STATUS.VERIFIED);

      const logs = await TradeAuditLog.find({ userId: user._id, tradeId: syncTrade._id }).lean();
      assert.equal(logs.some((l) => l.eventType === 'MT5 Trade Synced'), true);

      // Verify MT5AuditLog doesn't store plaintext login during cloud connect (with live MetaApi response)
      const prevMetaToken = process.env.META_API_TOKEN;
      const origFetch = global.fetch;
      process.env.META_API_TOKEN = 'test_meta_api_token_123';
      global.fetch = async (url, opts) => {
        const s = String(url);
        if (s.includes('agiliumtrade.')) {
          if (s.includes('/account-information')) {
            return new Response(JSON.stringify({ balance: 5432.10, equity: 5432.10, margin: 0, freeMargin: 5432.10, marginLevel: 0, currency: 'USD', leverage: 100 }), { status: 200 });
          }
          if (s.includes('/positions')) {
            return new Response(JSON.stringify([]), { status: 200 });
          }
          if (s.endsWith('/accounts/meta_acc_audit_1')) {
            return new Response(JSON.stringify({ id: 'meta_acc_audit_1', state: 'DEPLOYED', connectionStatus: 'CONNECTED', region: 'new-york' }), { status: 200 });
          }
          if (s.endsWith('/users/current/accounts') && (!opts?.method || opts.method === 'GET')) {
            return new Response(JSON.stringify([{ id: 'meta_acc_audit_1', login: '77112233', state: 'DEPLOYED', connectionStatus: 'CONNECTED', region: 'new-york' }]), { status: 200 });
          }
          return new Response(JSON.stringify({}), { status: 200 });
        }
        return origFetch(url, opts);
      };
      try {
        const userToken = jwt.sign({ id: user._id, tokenVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '1h' });
        const cloudConnectOut = await httpJson(server, 'POST', '/api/mt5/cloud/connect', {
          token: userToken,
          body: { serverName: 'CloudBroker', login: '77112233', password: 'investor_secret_never_saved', tradeMode: 'demo' }
        });
        assert.equal(cloudConnectOut.status, 200);
        assert.equal(cloudConnectOut.body.account.balance, 5432.10);
        const rawAudit = await mongoose.connection.db.collection('mt5auditlogs').findOne({ event: 'cloud_account_connected' });
        assert.equal(rawAudit.details?.login, undefined);
      } finally {
        global.fetch = origFetch;
        if (prevMetaToken === undefined) delete process.env.META_API_TOKEN;
        else process.env.META_API_TOKEN = prevMetaToken;
      }
    });
  });

  describe('4. Audited Trade Integrity Protection & Tamper-Evident Audit History', () => {
    it('protects all write paths, detects tampering, excludes compromised trades from analytics/AI/CSV, and verifies hash chain + checkpoints', async () => {
      const checkpointFile = path.join(tmpCheckpointDir, 'audit-checkpoints.ndjson');
      process.env.AUDIT_CHECKPOINT_FILE = checkpointFile;

      const trader = await User.create({
        name: 'Audit Trader',
        userId: '@audittrader',
        email: 'audit@example.com',
        password: 'Password123!'
      });
      const token = jwt.sign({ id: trader._id, tokenVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '1h' });

      // 1) Manual create via API -> Trade Created
      const cRes = await httpJson(server, 'POST', '/api/trades', {
        token,
        body: {
          instrument: 'XAUUSD',
          date: '2026-12-20',
          time: '14:15',
          direction: 'Buy',
          result: 'WIN',
          rr: 2.5,
          rResult: 2.5,
          pips: 120,
          takeProfitUSD: 500,
          session: 'London',
          setupRating: 'A+',
          entryPrice: 2640,
          exitPrice: 2652,
          stopLoss: 2635,
          lotSize: 0.5,
          notes: 'Clean liquidity sweep'
        }
      });
      assert.equal(cRes.status, 201);
      const t1 = cRes.body.trade;
      assert.equal(t1.integrityStatus, INTEGRITY_STATUS.VERIFIED);
      assert.equal(t1.recordVersion, 1);

      // 2) Legitimate update -> verifies old sig, bumps recordVersion to 2, re-signs, logs Trade Updated
      const uRes = await httpJson(server, 'PUT', `/api/trades/${t1._id}`, {
        token,
        body: { notes: 'Updated note post review', pips: 130, takeProfitUSD: 520, result: 'WIN' }
      });
      assert.equal(uRes.status, 200);
      assert.equal(uRes.body.trade.recordVersion, 2);
      assert.notEqual(uRes.body.trade.integritySignature, t1.integritySignature);
      assert.equal(uRes.body.trade.integrityStatus, INTEGRITY_STATUS.VERIFIED);

      // 3) CSV Import -> creates signed verified trades + Trade Imported audit logs
      const csvRes = await httpJson(server, 'POST', '/api/trades/import/csv', {
        token,
        body: {
          csv: 'Date,Time,Instrument,Direction,Result,RR,R Result,Pips,Take Profit (USD)\n2026-12-21,09:30,EURUSD,Sell,WIN,2,2,45,300'
        }
      });
      assert.equal(csvRes.status, 201);
      assert.equal(csvRes.body.count, 1);
      const importedTrade = csvRes.body.trades[0];
      assert.equal(verifyTradeIntegrity(importedTrade).status, INTEGRITY_STATUS.VERIFIED);

      // 4) Cover insertMany, updateOne, findOneAndUpdate, bulkWrite directly
      const [m1] = await Trade.insertMany([{
        userId: trader._id,
        tradeName: 'gbpusd221220261000',
        date: '2026-12-22',
        time: '10:00',
        instrument: 'GBPUSD',
        direction: 'Buy',
        result: 'WIN',
        rr: 1.5,
        rResult: 1.5,
        pips: 30,
        takeProfitUSD: 180
      }]);
      assert.equal(m1.integrityStatus, INTEGRITY_STATUS.VERIFIED);

      await Trade.updateOne({ _id: m1._id }, { $set: { takeProfitUSD: 200, takeProfit: 200 } });
      const m1AfterUpdateOne = await Trade.findById(m1._id);
      assert.equal(m1AfterUpdateOne.recordVersion, 2);
      assert.equal(m1AfterUpdateOne.integrityStatus, INTEGRITY_STATUS.VERIFIED);

      const m1AfterFindUpd = await Trade.findOneAndUpdate(
        { _id: m1._id },
        { $set: { notes: 'Signed via findOneAndUpdate' } },
        { new: true }
      );
      assert.equal(m1AfterFindUpd.recordVersion, 3);
      assert.equal(m1AfterFindUpd.integrityStatus, INTEGRITY_STATUS.VERIFIED);

      const bulkTradeId = new mongoose.Types.ObjectId();
      await Trade.bulkWrite([
        {
          insertOne: {
            document: {
              _id: bulkTradeId,
              userId: trader._id,
              tradeName: 'usdjpy231220261100',
              date: '2026-12-23',
              time: '11:00',
              instrument: 'USDJPY',
              direction: 'Sell',
              result: 'LOSS',
              rr: 1,
              rResult: -1,
              pips: -20,
              takeProfit: -100,
              takeProfitUSD: -100
            }
          }
        },
        {
          updateOne: {
            filter: { _id: bulkTradeId },
            update: { $set: { notes: 'Bulk signed update' } }
          }
        }
      ]);
      const bulkLoaded = await Trade.findById(bulkTradeId).lean();
      assert.equal(bulkLoaded.recordVersion, 2);
      assert.equal(bulkLoaded.integrityStatus, INTEGRITY_STATUS.VERIFIED);

      // 5) Unauthorized direct MongoDB tampering of `t1` -> inflate takeProfitUSD directly!
      await mongoose.connection.db.collection('trades').updateOne(
        { _id: new mongoose.Types.ObjectId(t1._id) },
        { $set: { takeProfitUSD: 999999, pips: 50000 } }
      );

      // Trusted totals WITHOUT t1: imported (+300) + m1 (+200) + bulk (-100) = $400 across 3 trades
      const kpiRes = await httpJson(server, 'GET', '/api/analytics/kpis', { token });
      assert.equal(kpiRes.status, 200);
      assert.equal(kpiRes.body.stats.totalTrades, 3);
      assert.equal(kpiRes.body.stats.totalProfit, 400);
      assert.equal(kpiRes.body.integritySummary.tamperedCount, 1);
      assert.equal(kpiRes.body.integritySummary.hasSecurityWarning, true);

      const breakdownRes = await httpJson(server, 'GET', '/api/analytics/breakdowns', { token });
      assert.equal(breakdownRes.status, 200);
      assert.equal(breakdownRes.body.integritySummary.tamperedCount, 1);

      const curveRes = await httpJson(server, 'GET', '/api/analytics/equity-curve', { token });
      assert.equal(curveRes.status, 200);
      assert.equal(curveRes.body.curve.length, 3);

      const reviewRes = await httpJson(server, 'GET', '/api/reviews', { token });
      assert.equal(reviewRes.status, 200);
      assert.equal(reviewRes.body.reviews.yearly.tradeCount, 3);
      assert.equal(reviewRes.body.reviews.yearly.totalProfitUSD, 400);

      // Concurrent dashboard burst coalesces safely while maintaining exact sorting and tamper exclusion
      const [burstKpi, burstBreak, burstEarly, burstCurve, burstCal, burstReview, daySliceRes] = await Promise.all([
        httpJson(server, 'GET', '/api/analytics/kpis', { token }),
        httpJson(server, 'GET', '/api/analytics/breakdowns', { token }),
        httpJson(server, 'GET', '/api/analytics/early-exits', { token }),
        httpJson(server, 'GET', '/api/analytics/equity-curve', { token }),
        httpJson(server, 'GET', '/api/analytics/calendar?month=2026-12', { token }),
        httpJson(server, 'GET', '/api/reviews', { token }),
        httpJson(server, 'GET', '/api/trades?startDate=2026-12-21&endDate=2026-12-21&includeFacets=false', { token })
      ]);
      assert.equal(burstKpi.body.stats.totalTrades, 3);
      assert.equal(burstBreak.body.integritySummary.tamperedCount, 1);
      assert.equal(burstEarly.body.data.totalTrades, 3);
      assert.equal(burstCurve.body.curve.length, 3);
      assert.equal(burstCurve.body.curve[0].date <= burstCurve.body.curve[2].date, true);
      assert.equal(burstCal.body.days['2026-12-21'].profitUSD, 300);
      assert.equal(burstReview.body.reviews.yearly.tradeCount, 3);
      assert.equal(daySliceRes.status, 200);
      assert.equal(daySliceRes.body.trades.length, 1);
      assert.equal(daySliceRes.body.filterCounts, null);
      assert.equal(daySliceRes.body.structuredCounts, null);

      // AI Coach Rule Analysis & AI Journal Tools exclude tampered trade
      let coachJson = null;
      await getRuleBasedCoachAnalysis({ user: { _id: trader._id } }, { json: (d) => { coachJson = d; } }, (e) => { throw e; });
      assert.equal(coachJson.data.summary.totalTrades, 3);
      assert.equal(coachJson.integritySummary.tamperedCount, 1);

      const aiStats = await getTradeStats(String(trader._id), {});
      assert.equal(aiStats.totalTrades, 3);
      const aiDetailTampered = await getTradeDetails(String(trader._id), { tradeId: String(t1._id) });
      assert.equal(aiDetailTampered.securityWarning, true);

      // CSV Export quarantines tampered row and sets warning header
      const csvExport = await httpJson(server, 'GET', '/api/trades/export/csv', { token });
      assert.equal(csvExport.status, 200);
      assert.ok(csvExport.headers['x-tradejourn-integrity-warning']);
      assert.equal(csvExport.text.includes('TAMPERED_EXCLUDED'), true);
      assert.equal(csvExport.text.includes('999999'), false);

      // Reject update on tampered trade across PUT, updateOne, findOneAndUpdate, bulkWrite and preserve evidence
      const blockedPut = await httpJson(server, 'PUT', `/api/trades/${t1._id}`, { token, body: { notes: 'Overwrite' } });
      assert.equal(blockedPut.status, 409);
      assert.equal(blockedPut.body.code, 'TRADE_TAMPERED');

      await assert.rejects(() => Trade.updateOne({ _id: t1._id }, { $set: { notes: 'bypass' } }), IntegrityViolationError);
      await assert.rejects(() => Trade.findOneAndUpdate({ _id: t1._id }, { $set: { notes: 'bypass' } }), IntegrityViolationError);
      await assert.rejects(() => Trade.bulkWrite([{ updateOne: { filter: { _id: t1._id }, update: { $set: { notes: 'bypass' } } } }]), IntegrityViolationError);

      // Verify evidence is still intact in DB (not overwritten or deleted)
      const preserved = await mongoose.connection.db.collection('trades').findOne({ _id: new mongoose.Types.ObjectId(t1._id) });
      assert.equal(preserved.takeProfitUSD, 999999);

      // Delete legitimate trade logs Trade Deleted
      const delRes = await httpJson(server, 'DELETE', `/api/trades/${m1._id}`, { token });
      assert.equal(delRes.status, 200);

      // Audit chain check verifies all events + external checkpoint sync!
      const chainRes = await verifyAuditLogChain(trader._id);
      assert.equal(chainRes.valid, true, `Expected valid audit chain, issues: ${JSON.stringify(chainRes.issues)}`);
      assert.equal(chainRes.externalCheckpointVerified, true);

      const allAuditEvents = await TradeAuditLog.find({ userId: trader._id }).lean();
      for (const expectedType of ['Trade Created', 'Trade Updated', 'Trade Imported', 'Trade Deleted', 'Integrity Verification Failed']) {
        assert.equal(allAuditEvents.some((e) => e.eventType === expectedType), true, `Missing audit event: ${expectedType}`);
      }

      // Tamper detection on AuditLog & Rollback/Tail deletion via Checkpoint file
      const tailLog = await TradeAuditLog.findOne({ userId: trader._id }).sort({ sequenceNumber: -1 }).lean();
      await mongoose.connection.db.collection('tradeauditlogs').deleteOne({ _id: tailLog._id });
      const postTailDeleteCheck = await verifyAuditLogChain(trader._id);
      assert.equal(postTailDeleteCheck.valid, false);
      assert.equal(postTailDeleteCheck.issues.some((i) => i.type === 'MISSING_ENTRY_DETECTED_BY_CHECKPOINT'), true);
    });
  });

  describe('5. Idempotent Resumable Migration & Consistency Verification', () => {
    it('enforces backup gate, runs dry-run safely, migrates legacy data without loss, avoids double encryption, and supports verified rollback', async () => {
      const db = mongoose.connection.db;
      const legacyUserId = new mongoose.Types.ObjectId();
      const legacyPinHash = await bcrypt.hash('0077', 10);
      const legacyPassHash = await bcrypt.hash('LegacyPass123!', 12);
      const legacyApiSecret = 'legacy_mt5_secret_key_preserve_exact';

      await db.collection('users').insertOne({
        _id: legacyUserId,
        name: 'Legacy User',
        userId: '@legacyuser',
        email: 'legacy@example.com',
        phoneNumber: '+15551112233',
        dob: '1992-03-10',
        password: legacyPassHash,
        securityPin: legacyPinHash,
        hasSecurityPin: true,
        role: 'pro'
      });

      const legacyMt5Id = new mongoose.Types.ObjectId();
      await db.collection('mt5accounts').insertOne({
        _id: legacyMt5Id,
        userId: legacyUserId,
        serverName: 'LegacyBroker',
        login: 55112233,
        balance: 2500.55,
        equity: 2510.25,
        apiKeyId: 'mt5_legacy_1',
        apiKeyHash: legacyApiSecret,
        isActive: true
      });

      const legacyTradeId = new mongoose.Types.ObjectId();
      await db.collection('trades').insertOne({
        _id: legacyTradeId,
        userId: legacyUserId,
        tradeName: 'eurusd010120261200',
        date: '2026-01-01',
        time: '12:00',
        instrument: 'EURUSD',
        direction: 'Buy',
        result: 'WIN',
        rr: 2,
        rResult: 2,
        pips: 40,
        takeProfit: 200,
        takeProfitUSD: 200,
        entryPrice: 1.09,
        exitPrice: 1.094,
        lotSize: 0.5,
        notes: 'Historical audited trade'
      });

      // Safety gate blocks apply without verified backup
      await assert.rejects(
        () => runDataProtectionMigration(db, { dryRun: false, backupVerified: false, disableStateFile: true }),
        /Verified database backup is required/
      );

      // Dry-run mutates nothing and report has no sensitive leaks
      const dryReport = await runDataProtectionMigration(db, { dryRun: true, batchSize: 1, disableStateFile: true });
      assert.equal(dryReport.collections.users.migrated, 1);
      assert.equal(dryReport.collections.mt5accounts.migrated, 1);
      assert.equal(dryReport.collections.trades.baselineSigned, 1);
      assert.equal(JSON.stringify(dryReport).includes('legacy@example.com'), false);
      assert.equal((await db.collection('users').findOne({ _id: legacyUserId })).email, 'legacy@example.com');

      // Apply with backupVerified + batchSize=1 + consistency verification
      const applyReport = await runDataProtectionMigration(db, {
        dryRun: false,
        backupVerified: true,
        batchSize: 1,
        disableStateFile: true
      });
      assert.equal(applyReport.consistency.passed, true);
      assert.equal(applyReport.consistency.baselineTrades, 1);

      const postUser = await db.collection('users').findOne({ _id: legacyUserId });
      assert.equal(postUser.password, legacyPassHash, 'Password hash preserved');
      assert.equal(postUser.securityPin, legacyPinHash, 'PIN hash preserved without double-hashing');
      assert.equal(isEncryptedValue(postUser.email), true);

      const postMt5 = await MT5Account.findById(legacyMt5Id).select('+apiKeyHash');
      assert.equal(postMt5.balance, 2500.55);
      assert.equal(postMt5.equity, 2510.25);
      assert.equal(postMt5.apiKeyHash, legacyApiSecret);

      // Re-run migration is idempotent (no double encryption)
      const rerunReport = await runDataProtectionMigration(db, {
        dryRun: false,
        backupVerified: true,
        batchSize: 10,
        disableStateFile: true
      });
      assert.equal(rerunReport.collections.users.migrated, 0);
      assert.equal(rerunReport.collections.users.alreadyEncrypted, 1);
      assert.equal(rerunReport.collections.mt5accounts.migrated, 0);
      assert.equal(rerunReport.collections.trades.alreadyVerified, 1);

      // Login & legacy PIN upgrade work seamlessly post-migration
      const migratedUserDoc = await User.findOne({ emailHash: computeEmailHash('legacy@example.com') }).select('+password +securityPin');
      assert.ok(migratedUserDoc);
      assert.equal(migratedUserDoc.email, 'legacy@example.com');
      assert.equal(await migratedUserDoc.comparePin('0077'), true);

      // Rollback cleanly restores original pre-encryption data when backupVerified=true
      const rb = await rollbackDataProtectionMigration(db, { dryRun: false, backupVerified: true });
      assert.equal(rb.usersRestored, 1);
      assert.equal(rb.mt5Restored, 1);
      const rolledUser = await db.collection('users').findOne({ _id: legacyUserId });
      assert.equal(rolledUser.email, 'legacy@example.com');
    });
  });
});
