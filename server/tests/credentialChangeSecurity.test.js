require('./helpers/testSecurityEnv');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'credential_change_test_secret_2026';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { OAuth2Client } = require('google-auth-library');
const nodemailer = require('nodemailer');

const User = require('../models/User');
const OtpToken = require('../models/OtpToken');
const authRoutes = require('../routes/authRoutes');
const { attachRequestId, notFoundHandler, errorHandler } = require('../middleware/errorHandler');
const { isBcryptHash } = require('../utils/pinSecurity');

function buildTestApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(attachRequestId);
  app.use(express.json({ limit: '2mb' }));
  app.use('/api/auth', authRoutes);
  app.use('/api', notFoundHandler);
  app.use(errorHandler);
  return app;
}

async function httpJson(baseUrl, method, path, { token, body, ip = '198.51.100.1' } = {}) {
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

describe('Security PIN & Password Change Re-Authentication Protection', () => {
  let mongoServer;
  let server;
  let baseUrl;

  before(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    await Promise.all([User.init(), OtpToken.init()]);

    const app = buildTestApp();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });

  beforeEach(async () => {
    await Promise.all([User.deleteMany({}), OtpToken.deleteMany({})]);
  });

  it('rejects PIN/password changes without verified server re-authentication and never breaks general settings', async () => {
    const reg = await httpJson(baseUrl, 'POST', '/api/auth/register', {
      ip: '198.51.100.10',
      body: {
        name: 'Credential Guard User',
        userId: '@cred_guard',
        dob: '1997-04-12',
        email: 'credguard@example.com',
        securityPin: '0042',
        password: 'StrongPassword@123'
      }
    });
    assert.equal(reg.status, 201);
    const token = reg.data.token;

    // Harmless general settings update succeeds without re-auth
    const prefRes = await httpJson(baseUrl, 'PUT', '/api/auth/settings', {
      token,
      ip: '198.51.100.10',
      body: { settings: { currency: 'EUR', riskPerTrade: 2 } }
    });
    assert.equal(prefRes.status, 200);
    assert.equal(prefRes.data.user.settings.currency, 'EUR');

    // Attempt PIN overwrite directly via PUT /api/auth/settings without re-auth or currentPin
    const bypassSettingsPin = await httpJson(baseUrl, 'PUT', '/api/auth/settings', {
      token,
      ip: '198.51.100.11',
      body: { securityPin: '9999' }
    });
    assert.equal(bypassSettingsPin.status, 401);
    assert.equal(bypassSettingsPin.data.code, 'REAUTH_REQUIRED');

    // Attempt PIN change via dedicated endpoint without re-auth (even with correct currentPin)
    const noReauthPin = await httpJson(baseUrl, 'PUT', '/api/auth/security-pin', {
      token,
      ip: '198.51.100.12',
      body: { currentPin: '0042', newPin: '5678' }
    });
    assert.equal(noReauthPin.status, 401);
    assert.equal(noReauthPin.data.code, 'REAUTH_REQUIRED');

    // Attempt Password change directly via /settings or /password with missing or wrong currentPassword
    const noPwRes = await httpJson(baseUrl, 'PUT', '/api/auth/password', {
      token,
      ip: '198.51.100.13',
      body: { newPassword: 'ReplacedPassword@999' }
    });
    assert.equal(noPwRes.status, 401);
    assert.equal(noPwRes.data.code, 'REAUTH_REQUIRED');

    const wrongPwRes = await httpJson(baseUrl, 'PUT', '/api/auth/password', {
      token,
      ip: '198.51.100.14',
      body: { currentPassword: 'WrongPassword!', newPassword: 'ReplacedPassword@999' }
    });
    assert.equal(wrongPwRes.status, 401);
    assert.equal(wrongPwRes.data.code, 'INVALID_CURRENT_PASSWORD');

    // Confirm original PIN '0042' and password remain unchanged
    const rawUser = await User.findById(reg.data.user.id).select('+password +securityPin');
    assert.equal(await rawUser.comparePin('0042'), true);
    assert.equal(await rawUser.comparePassword('StrongPassword@123'), true);
  });

  it('requires current PIN + re-auth for existing PIN changes, enforces lockout, preserves leading zeros, and revokes auth after change', async () => {
    const reg = await httpJson(baseUrl, 'POST', '/api/auth/register', {
      ip: '198.51.100.20',
      body: {
        name: 'Pin Trader',
        userId: '@pintrader',
        dob: '1996-03-01',
        email: 'pintrader@example.com',
        securityPin: '0042',
        password: 'PinPassword@123'
      }
    });
    const token = reg.data.token;

    // 1. Wrong currentPassword at reauthenticate rejected
    const badReauth = await httpJson(baseUrl, 'POST', '/api/auth/reauthenticate', {
      token,
      ip: '198.51.100.20',
      body: { currentPassword: 'WrongPassword!' }
    });
    assert.equal(badReauth.status, 401);

    // 2. Valid password re-authentication succeeds without leaking credentials/tokens
    const capturedLogs = [];
    const origLog = console.log;
    console.log = (...args) => capturedLogs.push(args.join(' '));
    try {
      const goodReauth = await httpJson(baseUrl, 'POST', '/api/auth/reauthenticate', {
        token,
        ip: '198.51.100.21',
        body: { currentPassword: 'PinPassword@123' }
      });
      assert.equal(goodReauth.status, 200);
      assert.equal(goodReauth.data.reauthenticated, true);
      assert.equal(goodReauth.data.token, undefined);
      assert.equal(goodReauth.data.reauthToken, undefined);

      // 3. Even when reauthenticated, missing currentPin MUST be rejected
      const missingCurPin = await httpJson(baseUrl, 'PUT', '/api/auth/security-pin', {
        token,
        ip: '198.51.100.21',
        body: { newPin: '0007' }
      });
      assert.equal(missingCurPin.status, 400);
      assert.equal(missingCurPin.data.code, 'CURRENT_PIN_REQUIRED');

      // 4. Wrong currentPin triggers lockout after 5 attempts across distinct IPs
      for (let i = 1; i <= 4; i++) {
        const wrongPinRes = await httpJson(baseUrl, 'PUT', '/api/auth/security-pin', {
          token,
          ip: `198.51.100.${30 + i}`,
          body: { currentPin: '9999', newPin: '0007' }
        });
        assert.equal(wrongPinRes.status, 400);
        assert.equal(wrongPinRes.data.code, 'INVALID_CURRENT_PIN');
      }

      const fifthWrongPin = await httpJson(baseUrl, 'PUT', '/api/auth/security-pin', {
        token,
        ip: '198.51.100.35',
        body: { currentPin: '9999', newPin: '0007' }
      });
      assert.equal(fifthWrongPin.status, 429);
      assert.equal(fifthWrongPin.data.code, 'PIN_LOCKED');

      // Correct currentPin rejected while PIN change is locked
      const lockedCorrectPin = await httpJson(baseUrl, 'PUT', '/api/auth/security-pin', {
        token,
        ip: '198.51.100.36',
        body: { currentPin: '0042', newPin: '0007' }
      });
      assert.equal(lockedCorrectPin.status, 429);
      assert.equal(lockedCorrectPin.data.code, 'PIN_LOCKED');

      // Clear lockout window to verify successful change + leading zeros + sensitive auth revocation
      await User.updateOne({ _id: reg.data.user.id }, { $set: { pinLockedUntil: null, pinAttempts: 0 } });

      const changePinOk = await httpJson(baseUrl, 'PUT', '/api/auth/security-pin', {
        token,
        ip: '198.51.100.37',
        body: { currentPin: '0042', newPin: '0007' }
      });
      assert.equal(changePinOk.status, 200);
      assert.equal(changePinOk.data.user.hasSecurityPin, true);
      assert.equal(changePinOk.data.user.securityPin, undefined);

      // Sensitive-action authorization MUST be revoked immediately after PIN change
      const reuseWindow = await httpJson(baseUrl, 'PUT', '/api/auth/security-pin', {
        token,
        ip: '198.51.100.38',
        body: { currentPin: '0007', newPin: '1234' }
      });
      assert.equal(reuseWindow.status, 401);
      assert.equal(reuseWindow.data.code, 'REAUTH_REQUIRED');
    } finally {
      console.log = origLog;
    }

    const joinedLogs = capturedLogs.join('\n');
    assert.equal(joinedLogs.includes('PinPassword@123'), false);
    assert.equal(joinedLogs.includes('0042'), false);
    assert.equal(joinedLogs.includes('0007'), false);

    // Raw DB stores peppered bcrypt hash preserving leading zeros '0007'
    const updatedUser = await User.findById(reg.data.user.id).select('+securityPin');
    assert.equal(isBcryptHash(updatedUser.securityPin), true);
    assert.equal(updatedUser.pinHashVersion, 2);
    assert.equal(await updatedUser.comparePin('0007'), true);
    assert.equal(await updatedUser.comparePin('7'), false);
    assert.equal(await updatedUser.comparePin('0042'), false);
  });

  it('invalidates all existing sessions and revokes sensitive auth on password change, and enforces first-time PIN re-auth', async () => {
    // Register user WITHOUT initial Security PIN
    const reg = await httpJson(baseUrl, 'POST', '/api/auth/register', {
      ip: '198.51.100.40',
      body: {
        name: 'First Pin User',
        userId: '@firstpin',
        dob: '1999-09-09',
        email: 'firstpin@example.com',
        password: 'InitialPassword@123'
      }
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.data.user.hasSecurityPin, false);
    const session1Token = reg.data.token;

    // Second active session via login
    const login2 = await httpJson(baseUrl, 'POST', '/api/auth/login', {
      ip: '198.51.100.41',
      body: { userId: '@firstpin', password: 'InitialPassword@123' }
    });
    const session2Token = login2.data.token;

    // First-time PIN setup blocked without server-side re-authentication
    const unauthFirstPin = await httpJson(baseUrl, 'PUT', '/api/auth/security-pin', {
      token: session1Token,
      ip: '198.51.100.42',
      body: { newPin: '0123' }
    });
    assert.equal(unauthFirstPin.status, 401);
    assert.equal(unauthFirstPin.data.code, 'REAUTH_REQUIRED');

    // First-time PIN setup succeeds after password re-authentication (and consumes auth)
    const firstPinOk = await httpJson(baseUrl, 'PUT', '/api/auth/security-pin', {
      token: session1Token,
      ip: '198.51.100.43',
      body: { currentPassword: 'InitialPassword@123', newPin: '0123' }
    });
    assert.equal(firstPinOk.status, 200);
    assert.equal(firstPinOk.data.user.hasSecurityPin, true);

    // Session 2's active window check: Session 1 reauth cannot be hijacked cleanly, and after password change ALL sessions die
    const pwChangeRes = await httpJson(baseUrl, 'PUT', '/api/auth/password', {
      token: session1Token,
      ip: '198.51.100.44',
      body: {
        currentPassword: 'InitialPassword@123',
        newPassword: 'UpdatedPassword@999'
      }
    });
    assert.equal(pwChangeRes.status, 200);
    assert.equal(pwChangeRes.data.sessionInvalidated, true);

    // Both old JWTs must immediately fail verification (401 TOKEN_INVALIDATED)
    const checkS1 = await httpJson(baseUrl, 'GET', '/api/auth/me', {
      token: session1Token,
      ip: '198.51.100.44'
    });
    const checkS2 = await httpJson(baseUrl, 'GET', '/api/auth/me', {
      token: session2Token,
      ip: '198.51.100.44'
    });
    assert.equal(checkS1.status, 401);
    assert.equal(checkS2.status, 401);

    // Old password rejected, new password succeeds & activeSessions / sensitiveAuth were cleared cleanly
    const oldLogin = await httpJson(baseUrl, 'POST', '/api/auth/login', {
      ip: '198.51.100.45',
      body: { userId: '@firstpin', password: 'InitialPassword@123' }
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await httpJson(baseUrl, 'POST', '/api/auth/login', {
      ip: '198.51.100.46',
      body: { userId: '@firstpin', password: 'UpdatedPassword@999' }
    });
    assert.equal(newLogin.status, 200);

    const dbUser = await User.findById(reg.data.user.id).select('+sensitiveAuthExpiresAt +sensitiveAuthMethod');
    assert.equal(dbUser.sensitiveAuthExpiresAt, null);
    assert.equal(dbUser.sensitiveAuthMethod, '');
    assert.equal(dbUser.activeSessions.length, 1); // Only fresh login session exists
  });

  it('supports accounts without local passwords (Google OAuth) using OTP & OAuth re-authentication without exposing tokens/OTPs', async () => {
    const origVerify = OAuth2Client.prototype.verifyIdToken;
    const origGoogleClientId = process.env.GOOGLE_CLIENT_ID;
    const origSmtp = {
      SMTP_HOST: process.env.SMTP_HOST,
      SMTP_USER: process.env.SMTP_USER,
      SMTP_PASS: process.env.SMTP_PASS
    };
    const origCreateTransport = nodemailer.createTransport;
    let capturedOtpEmail = null;

    process.env.GOOGLE_CLIENT_ID = 'test-oauth-client-id';
    process.env.SMTP_HOST = 'smtp.test.local';
    process.env.SMTP_USER = 'mailer@test.local';
    process.env.SMTP_PASS = 'mailer-pass';

    nodemailer.createTransport = () => ({
      sendMail: async (mailOpts) => {
        capturedOtpEmail = mailOpts;
        return { messageId: 'msg-test-001' };
      }
    });

    OAuth2Client.prototype.verifyIdToken = async ({ idToken }) => {
      if (idToken === 'valid.google.token') {
        return {
          getPayload: () => ({
            iss: 'https://accounts.google.com',
            exp: Math.floor(Date.now() / 1000) + 3600,
            email: 'oauthuser@example.com',
            email_verified: true,
            name: 'OAuth Trader',
            sub: 'oauth-sub-999'
          })
        };
      }
      if (idToken === 'other.google.token') {
        return {
          getPayload: () => ({
            iss: 'https://accounts.google.com',
            exp: Math.floor(Date.now() / 1000) + 3600,
            email: 'attacker@example.com',
            email_verified: true,
            name: 'Attacker',
            sub: 'oauth-sub-evil'
          })
        };
      }
      throw new Error('Invalid token');
    };

    try {
      const socialRes = await httpJson(baseUrl, 'POST', '/api/auth/social', {
        ip: '198.51.100.60',
        body: { provider: 'google', idToken: 'valid.google.token' }
      });
      assert.equal(socialRes.status, 200);
      assert.equal(socialRes.data.user.hasLocalPassword, false);
      assert.equal(socialRes.data.user.authProvider, 'google');
      const oauthToken = socialRes.data.token;

      // Password re-auth is cleanly rejected when user has no local password
      const pwReauthReject = await httpJson(baseUrl, 'POST', '/api/auth/reauthenticate', {
        token: oauthToken,
        ip: '198.51.100.60',
        body: { currentPassword: 'anything123' }
      });
      assert.equal(pwReauthReject.status, 400);
      assert.equal(pwReauthReject.data.code, 'NO_LOCAL_PASSWORD');

      // Mismatched Google OAuth identity is rejected
      const mismatchOauth = await httpJson(baseUrl, 'POST', '/api/auth/reauthenticate', {
        token: oauthToken,
        ip: '198.51.100.61',
        body: { idToken: 'other.google.token' }
      });
      assert.equal(mismatchOauth.status, 401);
      assert.equal(mismatchOauth.data.code, 'OAUTH_IDENTITY_MISMATCH');

      // Valid re-auth OTP dispatch NEVER exposes devOtp or token in HTTP response
      const logs = [];
      const origConsoleLog = console.log;
      console.log = (...a) => logs.push(a.join(' '));
      let sentOtpCode = '';
      try {
        const otpReq = await httpJson(baseUrl, 'POST', '/api/auth/reauthenticate/send-otp', {
          token: oauthToken,
          ip: '198.51.100.62'
        });
        assert.equal(otpReq.status, 200);
        assert.equal(otpReq.data.devOtp, undefined);

        const match = String(capturedOtpEmail?.text || '').match(/\b(\d{6})\b/);
        assert.ok(match, '6-digit verification code sent via email transport');
        sentOtpCode = match[1];
        assert.equal(logs.join('\n').includes(sentOtpCode), false, 'Re-auth OTP must never print in stdout logs');
      } finally {
        console.log = origConsoleLog;
      }

      // Wrong OTP rejected, valid OTP allows first-time PIN setup cleanly
      const badOtpReauth = await httpJson(baseUrl, 'POST', '/api/auth/reauthenticate', {
        token: oauthToken,
        ip: '198.51.100.63',
        body: { otp: '000000' }
      });
      assert.equal(badOtpReauth.status, 400);

      const goodOtpReauth = await httpJson(baseUrl, 'POST', '/api/auth/reauthenticate', {
        token: oauthToken,
        ip: '198.51.100.63',
        body: { otp: sentOtpCode }
      });
      assert.equal(goodOtpReauth.status, 200);

      const firstPinViaOtp = await httpJson(baseUrl, 'PUT', '/api/auth/security-pin', {
        token: oauthToken,
        ip: '198.51.100.63',
        body: { newPin: '0456' }
      });
      assert.equal(firstPinViaOtp.status, 200);
      assert.equal(firstPinViaOtp.data.user.hasSecurityPin, true);

      // Fresh Google OAuth re-authentication allows setting an initial local password -> sets hasLocalPassword: true and invalidates old token
      const setPwViaGoogle = await httpJson(baseUrl, 'PUT', '/api/auth/password', {
        token: oauthToken,
        ip: '198.51.100.64',
        body: { idToken: 'valid.google.token', newPassword: 'GoogleSetPassword@123' }
      });
      assert.equal(setPwViaGoogle.status, 200);
      assert.equal(setPwViaGoogle.data.sessionInvalidated, true);

      const staleCheck = await httpJson(baseUrl, 'GET', '/api/auth/me', {
        token: oauthToken,
        ip: '198.51.100.64'
      });
      assert.equal(staleCheck.status, 401);

      const localLoginAfterSet = await httpJson(baseUrl, 'POST', '/api/auth/login', {
        ip: '198.51.100.65',
        body: { email: 'oauthuser@example.com', password: 'GoogleSetPassword@123' }
      });
      assert.equal(localLoginAfterSet.status, 200);
      assert.equal(localLoginAfterSet.data.user.hasLocalPassword, true);
    } finally {
      OAuth2Client.prototype.verifyIdToken = origVerify;
      nodemailer.createTransport = origCreateTransport;
      process.env.GOOGLE_CLIENT_ID = origGoogleClientId;
      if (origSmtp.SMTP_HOST === undefined) delete process.env.SMTP_HOST; else process.env.SMTP_HOST = origSmtp.SMTP_HOST;
      if (origSmtp.SMTP_USER === undefined) delete process.env.SMTP_USER; else process.env.SMTP_USER = origSmtp.SMTP_USER;
      if (origSmtp.SMTP_PASS === undefined) delete process.env.SMTP_PASS; else process.env.SMTP_PASS = origSmtp.SMTP_PASS;
    }
  });

  it('applies rate limiting on credential change and re-authentication endpoints', async () => {
    const reg = await httpJson(baseUrl, 'POST', '/api/auth/register', {
      ip: '198.51.100.80',
      body: {
        name: 'Rate Limit User',
        userId: '@ratelimitpin',
        dob: '1995-07-07',
        email: 'rlpin@example.com',
        password: 'RatePassword@123'
      }
    });
    const token = reg.data.token;

    // 5 reauthenticate requests hit limiter, 6th must return 429 RATE_LIMIT_EXCEEDED
    for (let i = 1; i <= 5; i++) {
      const r = await httpJson(baseUrl, 'POST', '/api/auth/reauthenticate', {
        token,
        ip: '198.51.100.81',
        body: { currentPassword: 'WrongPassword!' }
      });
      assert.equal(r.status, 401);
    }
    const sixth = await httpJson(baseUrl, 'POST', '/api/auth/reauthenticate', {
      token,
      ip: '198.51.100.81',
      body: { currentPassword: 'RatePassword@123' }
    });
    assert.equal(sixth.status, 429);
    assert.equal(sixth.data.code, 'RATE_LIMIT_EXCEEDED');

    // Existing JWT helper smoke check
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    assert.equal(decoded.id, reg.data.user.id);
  });
});
