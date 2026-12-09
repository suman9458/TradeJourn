const rateLimit = require('express-rate-limit');
const { maskDestination } = require('../services/otpService');

const ONE_MINUTE_MS = 60 * 1000;
const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
const AUTH_REQUESTS_PER_MINUTE = 5;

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
 * to stop case/whitespace/prefix variation bypasses in distributed credential stuffing.
 */
function normalizeAuthIdentifier(body = {}) {
  const raw = body?.userId || body?.loginId || body?.email || body?.identifier || '';
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().toLowerCase();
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
  return (req, res) => {
    const retryAfterSeconds = getRetryAfterSeconds(req, windowMs);
    const clientIp = normalizeClientIp(req);
    const target = normalizeAuthIdentifier(req.body);
    const maskedTarget = target ? maskDestination(target.replace(/^@/, '')) : undefined;

    console.warn(
      `[SECURITY ALERT] ${logPrefix}_EXCEEDED`,
      JSON.stringify({
        action: actionLabel,
        method: req.method,
        path: req.originalUrl || req.url,
        ip: clientIp,
        target: maskedTarget || null,
        retryAfterSeconds
      })
    );

    res.setHeader('Retry-After', String(retryAfterSeconds));
    return res.status(429).json({
      success: false,
      code: 'RATE_LIMIT_EXCEEDED',
      message: `Too many ${actionLabel} attempts. Please wait ${retryAfterSeconds} seconds before trying again.`,
      retryAfterSeconds
    });
  };
}

/**
 * Factory creating fresh, isolated rate limiter instances cleanly (used in prod & tests).
 */
function createAuthRateLimiters(overrides = {}) {
  const windowMs = Number(overrides.windowMs) || ONE_MINUTE_MS;
  const maxPerMinute = Number(overrides.maxPerMinute) || AUTH_REQUESTS_PER_MINUTE;

  // 1. Strict Per-IP Login Limiter (5 requests / 1 minute, counts ALL attempts)
  const loginLimiter = rateLimit({
    windowMs,
    max: maxPerMinute,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: false,
    keyGenerator: (req) => `login_ip:${normalizeClientIp(req)}`,
    handler: createRateLimitHandler('login', windowMs, 'LOGIN_IP_LIMIT'),
    ...(overrides.loginStore ? { store: overrides.loginStore } : {})
  });

  // 2. Distributed Credential-Stuffing Shield (5 failed login attempts / 1 minute per target account)
  const loginTargetLimiter = rateLimit({
    windowMs,
    max: maxPerMinute,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    keyGenerator: (req) => {
      const ident = normalizeAuthIdentifier(req.body);
      return ident ? `login_target:${ident}` : `login_target_ip:${normalizeClientIp(req)}`;
    },
    handler: createRateLimitHandler('login for this account', windowMs, 'LOGIN_TARGET_LIMIT'),
    ...(overrides.loginTargetStore ? { store: overrides.loginTargetStore } : {})
  });

  // 3. Strict Per-IP Signup / Registration Limiter (5 requests / 1 minute, blocks account spam & enumeration)
  const signupLimiter = rateLimit({
    windowMs,
    max: maxPerMinute,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: false,
    keyGenerator: (req) => `signup_ip:${normalizeClientIp(req)}`,
    handler: createRateLimitHandler('signup', windowMs, 'SIGNUP_IP_LIMIT'),
    ...(overrides.signupStore ? { store: overrides.signupStore } : {})
  });

  // 4. Strict Per-IP Password/PIN Recovery Limiter (5 requests / 1 minute, blocks PIN/OTP brute-force)
  const passwordRecoveryLimiter = rateLimit({
    windowMs,
    max: maxPerMinute,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: false,
    keyGenerator: (req) => `recovery_ip:${normalizeClientIp(req)}`,
    handler: createRateLimitHandler('password recovery', windowMs, 'RECOVERY_IP_LIMIT'),
    ...(overrides.recoveryStore ? { store: overrides.recoveryStore } : {})
  });

  // 5. Strict OTP Dispatch Limiter (5 OTP dispatches / 15 minutes per IP to prevent SMS/email toll fraud)
  const sendOtpLimiter = rateLimit({
    windowMs: Number(overrides.otpWindowMs) || FIFTEEN_MINUTES_MS,
    max: maxPerMinute,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: false,
    keyGenerator: (req) => `otp_ip:${normalizeClientIp(req)}`,
    handler: createRateLimitHandler(
      'OTP request',
      Number(overrides.otpWindowMs) || FIFTEEN_MINUTES_MS,
      'OTP_IP_LIMIT'
    ),
    ...(overrides.otpStore ? { store: overrides.otpStore } : {})
  });

  return {
    loginLimiter,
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
  normalizeClientIp,
  normalizeAuthIdentifier,
  createRateLimitHandler,
  createAuthRateLimiters,
  ...defaultLimiters
};
