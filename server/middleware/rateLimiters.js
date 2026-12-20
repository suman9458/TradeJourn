const rateLimit = require('express-rate-limit');
const { MemoryStore } = rateLimit;
const { maskDestination } = require('../services/otpService');
const { logEvent } = require('../utils/logger');

const ONE_MINUTE_MS = 60 * 1000;
const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
const AUTH_REQUESTS_PER_MINUTE = 5;
const MAX_CONCURRENT_LOGINS = 100;
const GLOBAL_LOGIN_REQUESTS_PER_MINUTE = 100;
const DEFAULT_MAX_STORE_KEYS = 10000;

/**
 * Memory-bounded rate-limit store extending express-rate-limit's MemoryStore.
 * Evicts expired/oldest buckets above `maxEntries` so distributed IP-spoof or
 * fake-username DoS floods cannot cause Node.js Out-Of-Memory crashes.
 */
class BoundedMemoryStore extends MemoryStore {
  constructor(maxEntries = DEFAULT_MAX_STORE_KEYS) {
    super();
    this.maxEntries = Math.max(1, Number(maxEntries) || DEFAULT_MAX_STORE_KEYS);
  }

  async increment(key) {
    const isKnown = this.current.has(key) || this.previous.has(key);
    if (!isKnown) {
      if (this.current.size + this.previous.size >= this.maxEntries) {
        if (this.previous.size > 0) {
          this.previous.clear();
        }
        while (this.current.size + this.previous.size >= this.maxEntries) {
          const oldestKey = this.current.keys().next().value;
          if (oldestKey === undefined) break;
          this.current.delete(oldestKey);
        }
      }
    }
    return super.increment(key);
  }
}

/**
 * Normalize client IP address consistently so attackers cannot bypass limits
 * by toggling between IPv4 (`127.0.0.1`) and IPv4-mapped IPv6 (`::ffff:127.0.0.1`).
 */
function normalizeClientIp(req) {
  const rawIp = String(req?.ip || req?.socket?.remoteAddress || 'unknown').trim().toLowerCase();
  if (!rawIp) return 'unknown';
  if (rawIp.startsWith('::ffff:')) {
    return rawIp.slice(7) || 'unknown';
  }
  return rawIp;
}

/**
 * Normalize login / signup identifiers (User ID with/without @, email, mobile)
 * to stop case/whitespace/prefix variation bypasses and bound key length.
 */
function normalizeAuthIdentifier(body = {}) {
  const raw = body?.userId || body?.loginId || body?.email || body?.identifier || '';
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().toLowerCase().slice(0, 64);
  if (!trimmed) return '';
  if (trimmed.includes('@') && !trimmed.startsWith('@')) {
    return trimmed; // email
  }
  if (/^\+?\d[\d\s-]{6,}$/.test(trimmed)) {
    return trimmed.replace(/[\s-]/g, '');
  }
  return trimmed.startsWith('@') ? trimmed : `@${trimmed}`;
}

/**
 * Compute remaining seconds until the rate limit window resets.
 */
function getRetryAfterSeconds(req, fallbackWindowMs) {
  const resetTime = req?.rateLimit?.resetTime;
  if (resetTime instanceof Date) {
    const diffMs = resetTime.getTime() - Date.now();
    if (diffMs > 0) return Math.ceil(diffMs / 1000);
  }
  return Math.max(1, Math.ceil(fallbackWindowMs / 1000));
}

/**
 * Shared hardened 429 handler emitting Retry-After, standard payload, and safe security logs.
 */
function createRateLimitHandler(actionLabel, windowMs, logPrefix = 'AUTH_RATE_LIMIT') {
  let lastLogAt = 0;

  return (req, res) => {
    const retryAfterSeconds = getRetryAfterSeconds(req, windowMs);
    const now = Date.now();

    // Throttle security alert logging under volumetric DoS floods to avoid stdout/disk exhaustion
    if (now - lastLogAt >= 1000) {
      lastLogAt = now;
      const clientIp = normalizeClientIp(req);
      const target = normalizeAuthIdentifier(req.body);
      const maskedTarget = target ? maskDestination(target.replace(/^@/, '')) : undefined;

      logEvent('warn', `${logPrefix}_EXCEEDED`, {
        action: actionLabel,
        method: req.method,
        path: req.originalUrl || req.url,
        ip: clientIp,
        target: maskedTarget || null,
        retryAfterSeconds,
        requestId: req.requestId
      });
    }

    res.setHeader('Retry-After', String(retryAfterSeconds));
    return res.status(429).json({
      success: false,
      code: 'RATE_LIMIT_EXCEEDED',
      message: `Too many ${actionLabel} attempts. Please wait ${retryAfterSeconds} seconds before trying again.`,
      retryAfterSeconds,
      requestId: req.requestId
    });
  };
}

/**
 * In-flight concurrency shield capping simultaneous login executions (default: 100 at a time).
 * Rejects excess concurrent spikes in O(1) before MongoDB queries or CPU-heavy bcrypt hashing
 * can saturate the Node.js event loop or crash the server during DoS floods.
 */
function createLoginConcurrencyGuard(overrides = {}) {
  const maxConcurrent = Math.max(1, Number(overrides.maxConcurrent) || MAX_CONCURRENT_LOGINS);
  const retryAfterSeconds = Math.max(1, Number(overrides.retryAfterSeconds) || 5);
  const slotTimeoutMs = Math.max(1000, Number(overrides.slotTimeoutMs) || 30000);
  let activeCount = 0;
  let lastLogAt = 0;

  const guard = (req, res, next) => {
    if (activeCount >= maxConcurrent) {
      const now = Date.now();
      if (now - lastLogAt >= 1000) {
        lastLogAt = now;
        logEvent('warn', 'LOGIN_CONCURRENCY_LIMIT_EXCEEDED', {
          activeCount,
          maxConcurrent,
          path: req.originalUrl || req.url,
          ip: normalizeClientIp(req),
          retryAfterSeconds,
          requestId: req.requestId
        });
      }

      res.setHeader('Retry-After', String(retryAfterSeconds));
      return res.status(429).json({
        success: false,
        code: 'RATE_LIMIT_EXCEEDED',
        reason: 'TOO_MANY_CONCURRENT_LOGINS',
        message: `Server is handling maximum concurrent login load (${maxConcurrent} users at a time). Please wait ${retryAfterSeconds} seconds and try again.`,
        retryAfterSeconds,
        requestId: req.requestId
      });
    }

    activeCount += 1;
    let released = false;
    let safetyTimer = null;

    const releaseSlot = () => {
      if (released) return;
      released = true;
      if (safetyTimer) {
        clearTimeout(safetyTimer);
        safetyTimer = null;
      }
      activeCount = Math.max(0, activeCount - 1);
    };

    safetyTimer = setTimeout(releaseSlot, slotTimeoutMs);
    if (safetyTimer.unref) safetyTimer.unref();

    if (typeof res?.once === 'function') {
      res.once('finish', releaseSlot);
      res.once('close', releaseSlot);
      res.once('error', releaseSlot);
    }

    try {
      return next();
    } catch (err) {
      releaseSlot();
      return next(err);
    }
  };

  guard.getActiveCount = () => activeCount;
  guard.maxConcurrent = maxConcurrent;
  return guard;
}

/**
 * Factory creating fresh, isolated, memory-bounded rate limiter instances cleanly.
 */
function createAuthRateLimiters(overrides = {}) {
  const windowMs = Number(overrides.windowMs) || ONE_MINUTE_MS;
  const maxPerMinute = Number(overrides.maxPerMinute) || AUTH_REQUESTS_PER_MINUTE;
  const globalLoginWindowMs = Number(overrides.globalLoginWindowMs) || ONE_MINUTE_MS;
  const globalLoginMax = Number(overrides.globalLoginMax) || GLOBAL_LOGIN_REQUESTS_PER_MINUTE;
  const maxStoreKeys = Number(overrides.maxStoreKeys) || DEFAULT_MAX_STORE_KEYS;

  // 0. Concurrent In-Flight Shield (100 simultaneous login requests at a time)
  const loginConcurrencyGuard = createLoginConcurrencyGuard({
    maxConcurrent: overrides.maxConcurrentLogins,
    retryAfterSeconds: overrides.concurrencyRetryAfterSeconds,
    slotTimeoutMs: overrides.slotTimeoutMs
  });

  // 1. Strict Per-IP Login Limiter (5 requests / 1 minute, counts ALL attempts)
  const loginLimiter = rateLimit({
    windowMs,
    max: maxPerMinute,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: false,
    store: overrides.loginStore || new BoundedMemoryStore(maxStoreKeys),
    keyGenerator: (req) => `login_ip:${normalizeClientIp(req)}`,
    handler: createRateLimitHandler('login', windowMs, 'LOGIN_IP_LIMIT')
  });

  // 2. Server-Wide Global Login Capacity Limiter (100 requests / 1 minute across all IPs combined)
  // Shields DB & bcrypt thread pool from distributed multi-IP DDoS floods.
  const globalLoginLimiter = rateLimit({
    windowMs: globalLoginWindowMs,
    max: globalLoginMax,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: false,
    store: overrides.globalLoginStore || new BoundedMemoryStore(10),
    keyGenerator: () => 'global_login_pool',
    handler: createRateLimitHandler('login (high traffic)', globalLoginWindowMs, 'LOGIN_GLOBAL_LIMIT')
  });

  // 3. Distributed Credential-Stuffing Shield (5 failed login attempts / 1 minute per target account)
  const loginTargetLimiter = rateLimit({
    windowMs,
    max: maxPerMinute,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    store: overrides.loginTargetStore || new BoundedMemoryStore(maxStoreKeys),
    keyGenerator: (req) => {
      const ident = normalizeAuthIdentifier(req.body);
      return ident ? `login_target:${ident}` : `login_target_ip:${normalizeClientIp(req)}`;
    },
    handler: createRateLimitHandler('login for this account', windowMs, 'LOGIN_TARGET_LIMIT')
  });

  // 4. Strict Per-IP Signup / Registration Limiter (5 requests / 1 minute, blocks account spam & enumeration)
  const signupLimiter = rateLimit({
    windowMs,
    max: maxPerMinute,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: false,
    store: overrides.signupStore || new BoundedMemoryStore(maxStoreKeys),
    keyGenerator: (req) => `signup_ip:${normalizeClientIp(req)}`,
    handler: createRateLimitHandler('signup', windowMs, 'SIGNUP_IP_LIMIT')
  });

  // 5. Strict Per-IP Password/PIN Recovery Limiter (5 requests / 1 minute, blocks PIN/OTP brute-force)
  const passwordRecoveryLimiter = rateLimit({
    windowMs,
    max: maxPerMinute,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: false,
    store: overrides.recoveryStore || new BoundedMemoryStore(maxStoreKeys),
    keyGenerator: (req) => `recovery_ip:${normalizeClientIp(req)}`,
    handler: createRateLimitHandler('password recovery', windowMs, 'RECOVERY_IP_LIMIT')
  });

  // 6. Strict OTP Dispatch Limiter (5 OTP dispatches / 15 minutes per IP to prevent SMS/email toll fraud)
  const sendOtpLimiter = rateLimit({
    windowMs: Number(overrides.otpWindowMs) || FIFTEEN_MINUTES_MS,
    max: maxPerMinute,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: false,
    store: overrides.otpStore || new BoundedMemoryStore(maxStoreKeys),
    keyGenerator: (req) => `otp_ip:${normalizeClientIp(req)}`,
    handler: createRateLimitHandler(
      'OTP request',
      Number(overrides.otpWindowMs) || FIFTEEN_MINUTES_MS,
      'OTP_IP_LIMIT'
    )
  });

  return {
    loginConcurrencyGuard,
    loginLimiter,
    globalLoginLimiter,
    loginTargetLimiter,
    signupLimiter,
    passwordRecoveryLimiter,
    sendOtpLimiter
  };
}

const defaultLimiters = createAuthRateLimiters();

module.exports = {
  ONE_MINUTE_MS,
  FIFTEEN_MINUTES_MS,
  AUTH_REQUESTS_PER_MINUTE,
  MAX_CONCURRENT_LOGINS,
  GLOBAL_LOGIN_REQUESTS_PER_MINUTE,
  DEFAULT_MAX_STORE_KEYS,
  BoundedMemoryStore,
  normalizeClientIp,
  normalizeAuthIdentifier,
  createRateLimitHandler,
  createLoginConcurrencyGuard,
  createAuthRateLimiters,
  ...defaultLimiters
};
