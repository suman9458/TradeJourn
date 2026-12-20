import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { api, request, ApiError, normalizeHttpError } from '../src/services/api.js';
import { compressImageFile, processAndUploadChartImage } from '../src/utils/imageHelper.js';

const createMemoryStorage = () => {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear()
  };
};

describe('TradeJourn Frontend API & Helper Error Handling Suite', () => {
  let originalFetch;
  let originalLocalStorage;
  let originalNavigator;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    originalLocalStorage = globalThis.localStorage;
    originalNavigator = globalThis.navigator;
    globalThis.localStorage = createMemoryStorage();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    globalThis.localStorage = originalLocalStorage;
    if (originalNavigator !== undefined) {
      Object.defineProperty(globalThis, 'navigator', {
        value: originalNavigator,
        configurable: true
      });
    }
  });

  it('normalizes HTTP 400, 401, 403, 404, 409, 413, 422, 429, 500, 502, 503, 504 cleanly', () => {
    const cases = [
      [400, 'INVALID_REQUEST'],
      [401, 'SESSION_EXPIRED'],
      [403, 'FORBIDDEN'],
      [404, 'NOT_FOUND'],
      [409, 'CONFLICT'],
      [413, 'PAYLOAD_TOO_LARGE'],
      [422, 'VALIDATION_ERROR'],
      [429, 'RATE_LIMIT_EXCEEDED'],
      [500, 'INTERNAL_SERVER_ERROR'],
      [502, 'BAD_GATEWAY'],
      [503, 'SERVICE_UNAVAILABLE'],
      [504, 'GATEWAY_TIMEOUT']
    ];

    for (const [status, expectedCode] of cases) {
      const err = normalizeHttpError(
        status,
        status === 429 ? { retryAfterSeconds: 12 } : { message: '' },
        { headers: { get: () => 'req_unit_1' } },
        '/trades',
        'GET'
      );
      assert.ok(err instanceof ApiError);
      assert.equal(err.status, status);
      assert.equal(err.code, expectedCode);
      assert.equal(err.requestId, 'req_unit_1');
      if (status === 429) {
        assert.equal(err.retryAfterSeconds, 12);
        assert.match(err.message, /12 seconds/);
      }
    }
  });

  it('never calls /auth/demo automatically on missing token or 401 Unauthorized', async () => {
    const calledUrls = [];
    globalThis.fetch = async (url) => {
      calledUrls.push(String(url));
      return new Response(
        JSON.stringify({ success: false, code: 'SESSION_EXPIRED', message: 'Expired token' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      );
    };

    localStorage.setItem('tradejourn_token', 'real_user_expired_jwt');

    await assert.rejects(
      () => api.getTrades(),
      (err) => err instanceof ApiError && err.status === 401
    );

    assert.equal(calledUrls.some((u) => u.includes('/auth/demo')), false);
    assert.equal(localStorage.getItem('tradejourn_token'), null);
  });

  it('retries safe GET requests on 503/Retry-After, but never auto-retries POST mutations', async () => {
    let getAttempts = 0;
    globalThis.fetch = async () => {
      getAttempts += 1;
      if (getAttempts === 1) {
        return new Response(
          JSON.stringify({ success: false, code: 'SERVICE_UNAVAILABLE' }),
          {
            status: 503,
            headers: { 'Content-Type': 'application/json', 'Retry-After': '0.01' }
          }
        );
      }
      return new Response(
        JSON.stringify({ success: true, trades: [{ _id: 't1' }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const getRes = await api.getTrades({}, { maxRetries: 2 });
    assert.equal(getAttempts, 2);
    assert.equal(getRes.trades.length, 1);

    let postAttempts = 0;
    globalThis.fetch = async () => {
      postAttempts += 1;
      return new Response(
        JSON.stringify({ success: false, code: 'SERVICE_UNAVAILABLE', message: 'DB unavailable' }),
        { status: 503, headers: { 'Content-Type': 'application/json' } }
      );
    };

    await assert.rejects(
      () => api.createTrade({ tradeName: 'XAUUSD Test', clientRequestId: 'draft-1' }),
      (err) => err instanceof ApiError && err.status === 503
    );
    assert.equal(postAttempts, 1);
  });

  it('marks lost/timed-out POST /trades response as ambiguous with safe journal warning', async () => {
    globalThis.fetch = async () => {
      return new Response(
        JSON.stringify({ success: false, code: 'GATEWAY_TIMEOUT' }),
        { status: 504, headers: { 'Content-Type': 'application/json' } }
      );
    };

    await assert.rejects(
      () => api.createTrade({ tradeName: 'Timeout Trade', clientRequestId: 'draft-timeout' }),
      (err) => (
        err instanceof ApiError &&
        err.isAmbiguous === true &&
        /check your journal before submitting again/i.test(err.message)
      )
    );
  });

  it('handles invalid JSON responses and cancelled requests cleanly without retrying cancellations', async () => {
    globalThis.fetch = async () => new Response('<html>Bad HTML Proxy</html>', {
      status: 200,
      headers: { 'Content-Type': 'text/html' }
    });

    await assert.rejects(
      () => request('/trades', { retry: false }),
      (err) => err instanceof ApiError && err.code === 'INVALID_JSON'
    );

    const ac = new AbortController();
    let cancelAttempts = 0;
    globalThis.fetch = async (_url, init) => {
      cancelAttempts += 1;
      assert.ok(init.signal);
      throw Object.assign(new Error('Aborted'), { name: 'AbortError' });
    };
    ac.abort();

    await assert.rejects(
      () => request('/trades', { signal: ac.signal }),
      (err) => err instanceof ApiError && err.isAborted === true && err.code === 'REQUEST_ABORTED'
    );
    assert.equal(cancelAttempts, 0);
  });

  it('handles timeoutMs via AbortController cleanly on both reads and trade creation mutations', async () => {
    globalThis.fetch = async (_url, init) => new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => {
        reject(Object.assign(new Error('The operation was aborted'), { name: 'AbortError' }));
      }, { once: true });
    });

    await assert.rejects(
      () => request('/trades', { method: 'GET', timeoutMs: 25, retry: false }),
      (err) => err instanceof ApiError && err.code === 'REQUEST_TIMEOUT'
    );

    await assert.rejects(
      () => api.createTrade({ tradeName: 'Timeout Trade', clientRequestId: 'draft-timeout-2' }, { timeoutMs: 25 }),
      (err) => err instanceof ApiError && err.isAmbiguous === true && /check your journal/i.test(err.message)
    );
  });

  it('rejects immediately when browser is offline', async () => {
    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: false },
      configurable: true
    });

    await assert.rejects(
      () => api.getKPIs(),
      (err) => err instanceof ApiError && err.code === 'NETWORK_ERROR' && /Unable to connect/i.test(err.message)
    );
  });

  it('imageHelper surfaces upload failures explicitly instead of falling back to broken blobs', async () => {
    await assert.rejects(
      () => compressImageFile({ name: 'bad.txt', type: 'text/plain', size: 100 }),
      /Unsupported file format/i
    );

    await assert.rejects(
      () => compressImageFile({ name: 'huge.png', type: 'image/png', size: 12 * 1024 * 1024 }),
      /under 10 MB/i
    );

    globalThis.fetch = async () => new Response(
      JSON.stringify({ success: false, message: 'Cloudinary down' }),
      { status: 503, headers: { 'Content-Type': 'application/json' } }
    );

    await assert.rejects(
      () => processAndUploadChartImage('data:image/png;base64,iVBORw0KGgo='),
      /Your screenshot could not be uploaded/i
    );
  });
});
