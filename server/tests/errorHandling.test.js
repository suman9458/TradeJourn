require('./helpers/testSecurityEnv');
const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const { sanitizeStringForLog, sanitizeForLog, sanitizeUserSettings } = require('../utils/logger');
const {
  AppError,
  attachRequestId,
  notFoundHandler,
  errorHandler
} = require('../middleware/errorHandler');
const { protect } = require('../middleware/auth');
const User = require('../models/User');
const Trade = require('../models/Trade');
const { createTrade, exportTradesCSV } = require('../controllers/tradeController');
const { updateSettings, getMe } = require('../controllers/authController');
const { askAiCoach } = require('../controllers/aiController');
const { generateGeminiContent } = require('../services/ai/geminiClient');
const { processAiCoachChat } = require('../services/ai/aiCoachService');
const { sendOtp } = require('../services/otpService');
const uploadRoutes = require('../routes/uploadRoutes');
const mt5Controller = require('../controllers/mt5Controller');

const createMockRes = () => {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    headersSent: false,
    setHeader(k, v) {
      this.headers[k.toLowerCase()] = v;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      this.headersSent = true;
      return this;
    },
    send(payload) {
      this.body = payload;
      this.headersSent = true;
      return this;
    }
  };
  return res;
};

describe('TradeJourn Production Error Handling & Resilience Suite', () => {
  let mongoServer;
  let testUser;

  before(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_error_handling_secret_1234567890';
    mongoServer = await MongoMemoryServer.create();
    const uri = mongoServer.getUri();
    await mongoose.connect(uri);
    await Trade.syncIndexes();

    testUser = await User.create({
      name: 'Error Audit Trader',
      userId: '@errortester',
      email: 'errortester@tradejourn.test',
      password: 'StrongPassword123!'
    });
  });

  after(async () => {
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });

  beforeEach(async () => {
    await Trade.deleteMany({});
  });

  describe('1. Security Log Scrubbing & Error Middleware Normalization', () => {
    it('scrubs MongoDB URIs, API keys, Bearer JWTs, and sensitive keys', () => {
      const mockSrvUri = ['mongodb', '+srv://', 'mockAdmin', ':', 'MockPassValue', '@', 'cluster0.example.invalid/testdb'].join('');
      const mockGeminiParamKey = ['AIza', 'SyMockUnitTest123456'].join('');
      const mockJwtToken = ['eyJ', 'hbGciOiJIUzI1NiJ9', '.', 'eyJ1c2VyIjoxfQ', '.', 'mockSigValue'].join('');
      const mockGeminiShort = ['AIza', 'TestKey'].join('');
      const mockGeminiMaskInput = ['AIza', 'SyMockLiveGeminiKey12345'].join('');
      const mockOpenAiMaskInput = ['sk-', 'proj-', 'MockOpenAiKey98765'].join('');

      const dirtyStr = `Failed connecting to ${mockSrvUri} and https://api.example.com/v1?key=${mockGeminiParamKey} Bearer ${mockJwtToken}`;
      const cleaned = sanitizeStringForLog(dirtyStr);
      assert.equal(cleaned.includes('MockPassValue'), false);
      assert.equal(cleaned.includes(mockGeminiParamKey), false);
      assert.equal(cleaned.includes(mockJwtToken.slice(0, 12)), false);
      assert.match(cleaned, /mongodb\+srv:\/\/\[REDACTED\]/);
      assert.match(cleaned, /\?key=\[REDACTED\]/);

      const cleanedObj = sanitizeForLog({
        password: 'mockpassword',
        geminiApiKey: mockGeminiShort,
        nested: { token: 'mock-jwt-token' },
        safeField: 'XAUUSD'
      });
      assert.equal(cleanedObj.password, '[REDACTED]');
      assert.equal(cleanedObj.geminiApiKey, '[REDACTED]');
      assert.equal(cleanedObj.nested.token, '[REDACTED]');
      assert.equal(cleanedObj.safeField, 'XAUUSD');

      const cleanSettings = sanitizeUserSettings({
        currency: 'USD',
        aiModel: 'gemini-2.0-flash',
        geminiApiKey: mockGeminiMaskInput,
        aiApiKey: mockOpenAiMaskInput
      });
      assert.equal(cleanSettings.geminiApiKey, undefined);
      assert.equal(cleanSettings.aiApiKey, undefined);
      assert.equal(cleanSettings.hasGeminiApiKey, true);
      assert.equal(cleanSettings.hasAiApiKey, true);
      assert.equal(cleanSettings.geminiKeyMask, ['AIza', '••••2345'].join(''));
      assert.equal(cleanSettings.aiKeyMask, ['sk-p', '••••8765'].join(''));
    });

    it('handles malformed JSON (400), oversized payloads (413), unknown API routes (404), and hides prod stacks', async () => {
      const mockLocalUri = ['mongodb', '://', 'mockuser', ':', 'mockpw', '@', 'localhost:27017/db'].join('');
      const app = express();
      app.use(attachRequestId);
      app.use(express.json({ limit: '1kb' }));
      app.post('/api/ping', (req, res) => res.json({ ok: true }));
      app.get('/api/crash', () => {
        throw new Error(`Unhandled crash with ${mockLocalUri}`);
      });
      app.use('/api', notFoundHandler);
      app.use(errorHandler);

      const server = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
      });

      const prevNodeEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      try {
        const port = server.address().port;
        const base = `http://127.0.0.1:${port}`;

        // A. Malformed JSON
        const badJsonRes = await fetch(`${base}/api/ping`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{ invalid json'
        });
        const badJson = await badJsonRes.json();
        assert.equal(badJsonRes.status, 400);
        assert.equal(badJson.success, false);
        assert.equal(badJson.code, 'INVALID_JSON');
        assert.ok(badJson.requestId);
        assert.equal(badJsonRes.headers.get('x-request-id'), badJson.requestId);

        // B. Oversized payload (> 1kb)
        const bigRes = await fetch(`${base}/api/ping`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ payload: 'x'.repeat(2500) })
        });
        const bigData = await bigRes.json();
        assert.equal(bigRes.status, 413);
        assert.equal(bigData.code, 'PAYLOAD_TOO_LARGE');

        // C. Unknown /api route
        const notFoundRes = await fetch(`${base}/api/does-not-exist`);
        const notFoundData = await notFoundRes.json();
        assert.equal(notFoundRes.status, 404);
        assert.equal(notFoundData.code, 'ROUTE_NOT_FOUND');
        assert.ok(notFoundData.requestId);

        // D. Internal error omits stack & redacts connection string in production
        const crashRes = await fetch(`${base}/api/crash`);
        const crashData = await crashRes.json();
        assert.equal(crashRes.status, 500);
        assert.equal(crashData.stack, undefined);
        assert.equal(JSON.stringify(crashData).includes(['mongodb', '://'].join('')), false);
      } finally {
        process.env.NODE_ENV = prevNodeEnv;
        await new Promise((resolve) => server.close(resolve));
      }
    });

    it('maps CastError to 404, 11000 to 409, ZodError to 422, and Mongo errors to 503', () => {
      const req = { requestId: 'req_test_1234', originalUrl: '/api/trades', method: 'GET' };

      const castRes = createMockRes();
      errorHandler({ name: 'CastError', kind: 'ObjectId', message: 'Cast failed' }, req, castRes);
      assert.equal(castRes.statusCode, 404);
      assert.equal(castRes.body.code, 'RESOURCE_NOT_FOUND');

      const dupRes = createMockRes();
      errorHandler({ code: 11000, keyPattern: { userId: 1 }, message: 'E11000' }, req, dupRes);
      assert.equal(dupRes.statusCode, 409);
      assert.equal(dupRes.body.code, 'DUPLICATE_RECORD');

      const zodRes = createMockRes();
      errorHandler({ name: 'ZodError', issues: [{ path: ['tradeName'], message: 'Required' }] }, req, zodRes);
      assert.equal(zodRes.statusCode, 422);
      assert.equal(zodRes.body.code, 'VALIDATION_ERROR');

      const dbRes = createMockRes();
      errorHandler({ name: 'MongoServerSelectionError', message: 'Topology closed' }, req, dbRes);
      assert.equal(dbRes.statusCode, 503);
      assert.equal(dbRes.body.code, 'SERVICE_UNAVAILABLE');
    });
  });

  describe('2. Auth Middleware Outage Isolation', () => {
    it('returns 503 instead of 401 when MongoDB fails during protect()', async () => {
      const validToken = jwt.sign(
        { id: testUser._id.toString(), tokenVersion: 0 },
        process.env.JWT_SECRET,
        { expiresIn: '1h' }
      );
      const req = {
        requestId: 'req_auth_outage',
        headers: { authorization: `Bearer ${validToken}` }
      };
      const res = createMockRes();
      const originalFindById = User.findById;

      User.findById = () => ({
        select: () => ({
          maxTimeMS: async () => {
            const dbErr = new Error('MongoServerSelectionError: connection refused');
            dbErr.name = 'MongoServerSelectionError';
            throw dbErr;
          }
        })
      });

      let forwardedErr = null;
      try {
        await protect(req, res, (err) => {
          forwardedErr = err;
        });
      } finally {
        User.findById = originalFindById;
      }

      if (forwardedErr) {
        errorHandler(forwardedErr, req, res);
      }
      assert.equal(res.statusCode, 503);
      assert.equal(res.body.code, 'SERVICE_UNAVAILABLE');
    });
  });

  describe('3. Trade Creation Idempotency', () => {
    it('deduplicates repeated POST /trades requests carrying the same Idempotency-Key', async () => {
      const baseBody = {
        tradeName: 'London Gold Sweep',
        date: '2026-12-20',
        instrument: 'XAUUSD',
        result: 'WIN',
        rr: 2.5,
        takeProfit: 250,
        clientRequestId: 'draft-unique-12345'
      };

      const req1 = {
        user: { _id: testUser._id },
        body: { ...baseBody },
        get: (h) => (h.toLowerCase() === 'idempotency-key' ? 'draft-unique-12345' : undefined)
      };
      const res1 = createMockRes();
      await createTrade(req1, res1, (err) => { throw err; });
      assert.equal(res1.statusCode, 201);
      assert.equal(res1.body.success, true);
      const createdId = String(res1.body.trade._id);

      // Simulate retry with lost response / double-click
      const req2 = {
        user: { _id: testUser._id },
        body: { ...baseBody },
        get: (h) => (h.toLowerCase() === 'idempotency-key' ? 'draft-unique-12345' : undefined)
      };
      const res2 = createMockRes();
      await createTrade(req2, res2, (err) => { throw err; });
      assert.equal(res2.statusCode, 200);
      assert.equal(res2.body.deduplicated, true);
      assert.equal(String(res2.body.trade._id), createdId);

      const count = await Trade.countDocuments({ userId: testUser._id });
      assert.equal(count, 1);
    });

    it('forwards CSV export DB errors safely without unhandled rejections', async () => {
      const origFind = Trade.find;
      Trade.find = () => ({
        sort: async () => {
          const err = new Error('MongoNetworkTimeoutError: socket timeout');
          err.name = 'MongoNetworkTimeoutError';
          throw err;
        }
      });

      const req = { user: { _id: testUser._id }, query: {} };
      const res = createMockRes();
      let caughtErr = null;
      try {
        await exportTradesCSV(req, res, (err) => {
          caughtErr = err;
        });
      } finally {
        Trade.find = origFind;
      }
      assert.ok(caughtErr);
      errorHandler(caughtErr, req, res);
      assert.equal(res.statusCode, 503);
    });
  });

  describe('4. External Service Failure Resilience', () => {
    it('retries retryable Gemini 503 failures and strips API keys from error messages', async () => {
      let calls = 0;
      const mockFetch = async () => {
        calls += 1;
        if (calls < 3) {
          return {
            ok: false,
            status: 503,
            headers: { get: () => null },
            json: async () => ({ error: { message: 'Overloaded ?key=SECRET_KEY_VALUE' } })
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            candidates: [{ content: { parts: [{ text: 'Recovered Gemini response.' }] } }]
          })
        };
      };

      const result = await generateGeminiContent({
        apiKey: 'SECRET_KEY_VALUE',
        contents: [{ role: 'user', parts: [{ text: 'Hello' }] }],
        maxRetries: 2,
        fetchFn: mockFetch
      });

      assert.equal(calls, 3);
      assert.equal(result.text, 'Recovered Gemini response.');

      // Non-retryable 400 should fail after 1 attempt without leaking key
      let badCalls = 0;
      await assert.rejects(
        () => generateGeminiContent({
          apiKey: 'SECRET_KEY_VALUE',
          contents: [{ role: 'user', parts: [{ text: 'Hello' }] }],
          maxRetries: 2,
          fetchFn: async () => {
            badCalls += 1;
            return {
              ok: false,
              status: 400,
              headers: { get: () => null },
              json: async () => ({ error: { message: 'Bad request with ?key=SECRET_KEY_VALUE' } })
            };
          }
        }),
        (err) => {
          assert.equal(badCalls, 1);
          assert.equal(err.message.includes('SECRET_KEY_VALUE'), false);
          return true;
        }
      );
    });

    it('fails explicitly with 503 OTP_SERVICE_UNAVAILABLE in production when providers are unavailable', async () => {
      const prevEnv = process.env.NODE_ENV;
      const prevSmtp = process.env.SMTP_HOST;
      process.env.NODE_ENV = 'production';
      delete process.env.SMTP_HOST;

      try {
        await assert.rejects(
          () => sendOtp({ destination: 'trader@example.com', otp: '123456' }),
          (err) => err instanceof AppError && err.statusCode === 503 && err.code === 'OTP_SERVICE_UNAVAILABLE'
        );
      } finally {
        process.env.NODE_ENV = prevEnv;
        if (prevSmtp !== undefined) process.env.SMTP_HOST = prevSmtp;
      }
    });

    it('returns structured 503 on Cloudinary outage in uploadRoutes without exposing stack', async () => {
      const cloudinary = require('../config/cloudinary');
      const prevCloud = process.env.CLOUDINARY_CLOUD_NAME;
      const prevKey = process.env.CLOUDINARY_API_KEY;
      const prevSec = process.env.CLOUDINARY_API_SECRET;
      const prevUpload = cloudinary.uploader.upload;

      process.env.CLOUDINARY_CLOUD_NAME = 'test_cloud';
      process.env.CLOUDINARY_API_KEY = 'test_key';
      process.env.CLOUDINARY_API_SECRET = 'test_sec';
      cloudinary.uploader.upload = async () => {
        const e = new Error('Cloudinary gateway down');
        e.http_code = 503;
        throw e;
      };

      const validPngBase64 = 'data:image/png;base64,' + Buffer.from([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
        0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
        0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
        0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4
      ]).toString('base64');

      const app = express();
      app.use(attachRequestId);
      app.use('/api/upload', uploadRoutes);
      app.use(errorHandler);

      const server = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
      });

      try {
        const token = jwt.sign(
          { id: testUser._id.toString(), tokenVersion: 0 },
          process.env.JWT_SECRET,
          { expiresIn: '1h' }
        );
        const port = server.address().port;
        const uploadRes = await fetch(`http://127.0.0.1:${port}/api/upload/image`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({ image: validPngBase64 })
        });
        const data = await uploadRes.json();
        assert.equal(uploadRes.status, 503);
        assert.equal(data.code, 'UPLOAD_SERVICE_UNAVAILABLE');
        assert.match(data.message, /screenshot could not be uploaded/i);
      } finally {
        cloudinary.uploader.upload = prevUpload;
        process.env.CLOUDINARY_CLOUD_NAME = prevCloud;
        process.env.CLOUDINARY_API_KEY = prevKey;
        process.env.CLOUDINARY_API_SECRET = prevSec;
        await new Promise((resolve) => server.close(resolve));
      }
    });

    it('rejects malformed MT5 ObjectId cleanly with 400 INVALID_ID even when invoked with 2 args', async () => {
      const req = {
        user: { _id: testUser._id },
        params: { id: 'not-an-object-id' },
        requestId: 'req_mt5_bad_id'
      };
      const res = createMockRes();
      await mt5Controller.getOpenPositions(req, res);
      assert.equal(res.statusCode, 400);
      assert.equal(res.body.code, 'INVALID_ID');
    });

    it('processAiCoachChat degrades gracefully with degraded:true when live Gemini is unreachable', async () => {
      const origFetch = globalThis.fetch;
      globalThis.fetch = async () => {
        throw new Error('ECONNREFUSED external Gemini endpoint');
      };
      try {
        const res = await processAiCoachChat({
          question: 'What is my win rate?',
          userApiKey: ['AIza', 'MockKeyThatFailsExternalCall'].join(''),
          user: { _id: testUser._id, role: 'user', settings: { aiModel: 'gemini-2.0-flash' } }
        });
        assert.equal(res.success, true);
        assert.equal(res.degraded, true);
        assert.match(res.aiNotice, /AI Coach is temporarily unavailable/i);
        assert.ok(res.answer);
      } finally {
        globalThis.fetch = origFetch;
      }
    });

    it('restricts AI model selection to admin and propagates admin-chosen model to all non-admin users', async () => {
      const adminUser = await User.create({
        name: 'Workspace Admin',
        userId: '@admin_global_ai',
        password: 'Password123!',
        email: 'admin-global-ai@example.com',
        role: 'admin',
        settings: { aiModel: 'gemini-1.5-flash' }
      });

      // Non-admin attempts to change aiModel directly -> ignored; keeps Admin's model
      const nonAdminUpdateReq = {
        user: { id: testUser._id.toString() },
        body: { settings: { currency: 'EUR', aiModel: 'gpt-4o' } }
      };
      const nonAdminUpdateRes = createMockRes();
      await updateSettings(nonAdminUpdateReq, nonAdminUpdateRes, (err) => {
        if (err) throw err;
      });
      assert.equal(nonAdminUpdateRes.statusCode, 200);
      assert.equal(nonAdminUpdateRes.body.user.settings.currency, 'EUR');
      assert.equal(nonAdminUpdateRes.body.user.settings.aiModel, 'gemini-1.5-flash');

      // Admin updates aiModel -> propagates globally to all existing & read users
      const adminUpdateReq = {
        user: { id: adminUser._id.toString() },
        body: { settings: { aiModel: 'gemini-1.5-pro' } }
      };
      const adminUpdateRes = createMockRes();
      await updateSettings(adminUpdateReq, adminUpdateRes, (err) => {
        if (err) throw err;
      });
      assert.equal(adminUpdateRes.statusCode, 200);
      assert.equal(adminUpdateRes.body.user.settings.aiModel, 'gemini-1.5-pro');

      const refreshedUserRes = createMockRes();
      await getMe({ user: { id: testUser._id.toString() } }, refreshedUserRes, (err) => {
        if (err) throw err;
      });
      assert.equal(refreshedUserRes.statusCode, 200);
      assert.equal(refreshedUserRes.body.user.settings.aiModel, 'gemini-1.5-pro');

      const origFetch = globalThis.fetch;
      const prevEnvKey = process.env.GEMINI_API_KEY;
      const requestedUrls = [];
      process.env.GEMINI_API_KEY = ['AIza', 'MockServerKeyForGlobalModelTest'].join('');
      globalThis.fetch = async (url) => {
        requestedUrls.push(String(url));
        return {
          ok: true,
          status: 200,
          json: async () => ({
            candidates: [{ content: { parts: [{ text: 'Verified test answer.' }] } }]
          })
        };
      };

      try {
        // Non-admin chat uses Admin-selected gemini-1.5-pro even if client payload tries gemini-2.0-flash
        const userChatRes = createMockRes();
        await askAiCoach(
          {
            user: { _id: testUser._id, role: 'user', settings: { aiModel: 'gemini-2.0-flash' } },
            body: { question: 'Analyze my win rate and profit factor', userModel: 'gemini-2.0-flash' }
          },
          userChatRes,
          (err) => {
            if (err) throw err;
          }
        );
        assert.match(requestedUrls[0], /\/models\/gemini-1\.5-pro:generateContent/);

        const adminChatRes = createMockRes();
        await askAiCoach(
          {
            user: { _id: adminUser._id, role: 'admin', settings: { aiModel: 'gemini-1.5-pro' } },
            body: { question: 'Analyze my win rate and profit factor', userModel: 'gemini-1.5-flash' }
          },
          adminChatRes,
          (err) => {
            if (err) throw err;
          }
        );
        assert.match(requestedUrls[1], /\/models\/gemini-1\.5-flash:generateContent/);
      } finally {
        globalThis.fetch = origFetch;
        if (prevEnvKey === undefined) delete process.env.GEMINI_API_KEY;
        else process.env.GEMINI_API_KEY = prevEnvKey;
      }
    });
  });
});
