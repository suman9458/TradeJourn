/**
 * Centralized sanitized structured logger for TradeJourn server.
 * Automatically scrubs connection URIs, API keys, JWTs, passwords,
 * and sensitive user/trade payloads from logs and error strings.
 */

const SENSITIVE_KEY_PATTERN = /^(password|currentpassword|newpassword|securitypin|currentpin|newpin|pin|pinhash|pinhashversion|otp|otphash|reauthotp|verificationtoken|reauthtoken|sensitiveauthexpiresat|sensitiveauthmethod|sensitiveauthsessionid|sensitiveauthtokenversion|token|idtoken|resettoken|jwt|apikey|geminiapikey|aiapikey|apikeyhash|authorization|cookie|secret|mongodb_uri|twilio_auth_token|smtp_pass|meta_api_token|cloudinary_api_secret|investorpassword|tradedata|notes|user_encryption_key|mt5_encryption_key|blind_index_key|pin_pepper|trade_integrity_key|audit_integrity_key|name|email|phonenumber|phone|dob|useridhash|emailhash|phonehash|phonelast10hash|useridrawhash|loginhash|useremail|userhandle|username|fullname|identifier|destination|login|mt5login|balance|equity)$/i;

/**
 * Scrubs secrets, credentials, connection strings, and query-param keys from text.
 */
function sanitizeStringForLog(input) {
  if (typeof input !== 'string') return input;
  return input
    // Mask MongoDB connection URIs
    .replace(/mongodb(\+srv)?:\/\/[^\s"'`]+/gi, 'mongodb$1://[REDACTED]')
    // Mask URL query API keys / tokens (?key=..., ?auth-token=..., ?apiKey=...)
    .replace(/([?&](?:key|api_key|apiKey|token|auth_token|secret|password)=)[^&\s"'`]+/gi, '$1[REDACTED]')
    // Mask Bearer JWT tokens
    .replace(/Bearer\s+[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+/gi, 'Bearer [REDACTED]')
    // Mask standalone JWTs
    .replace(/\beyJ[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\b/g, '[JWT_REDACTED]');
}

/**
 * Deeply redacts sensitive object fields up to a bounded recursion depth.
 */
function sanitizeForLog(value, depth = 0, seen = new WeakSet()) {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return sanitizeStringForLog(value);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (value instanceof Date) return value.toISOString();

  if (value instanceof Error) {
    return {
      name: value.name,
      message: sanitizeStringForLog(value.message || 'Unknown error'),
      code: value.code || undefined,
      status: value.statusCode || value.status || undefined
    };
  }

  if (depth >= 4 || typeof value !== 'object') {
    return '[Object]';
  }

  if (seen.has(value)) return '[Circular]';
  seen.add(value);

  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeForLog(item, depth + 1, seen));
  }

  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (SENSITIVE_KEY_PATTERN.test(k)) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = sanitizeForLog(v, depth + 1, seen);
    }
  }
  return out;
}

function logEvent(level, event, meta = {}) {
  const safeMeta = sanitizeForLog(meta);
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    event,
    ...(typeof safeMeta === 'object' && safeMeta !== null ? safeMeta : { detail: safeMeta })
  };
  const serialized = JSON.stringify(entry);

  if (level === 'error') {
    console.error(serialized);
  } else if (level === 'warn') {
    console.warn(serialized);
  } else {
    console.info(serialized);
  }
}

/**
 * Masks an API key so the browser only receives non-sensitive status and hints.
 */
function maskApiKey(key) {
  if (typeof key !== 'string' || !key.trim()) return '';
  const trimmed = key.trim();
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

/**
 * Strips raw AI API keys from user settings before sending JSON to any client,
 * exposing only boolean configured flags and masked hints.
 */
function sanitizeUserSettings(rawSettings) {
  const src = rawSettings && typeof rawSettings === 'object'
    ? (typeof rawSettings.toObject === 'function' ? rawSettings.toObject() : { ...rawSettings })
    : {};

  const rawGemini = typeof src.geminiApiKey === 'string' ? src.geminiApiKey.trim() : '';
  const rawOpenAi = typeof src.aiApiKey === 'string' ? src.aiApiKey.trim() : '';
  delete src.geminiApiKey;
  delete src.aiApiKey;

  return {
    ...src,
    hasGeminiApiKey: Boolean(rawGemini),
    hasAiApiKey: Boolean(rawOpenAi),
    geminiKeyMask: rawGemini ? maskApiKey(rawGemini) : '',
    aiKeyMask: rawOpenAi ? maskApiKey(rawOpenAi) : ''
  };
}

module.exports = {
  sanitizeStringForLog,
  sanitizeForLog,
  logEvent,
  maskApiKey,
  sanitizeUserSettings
};
