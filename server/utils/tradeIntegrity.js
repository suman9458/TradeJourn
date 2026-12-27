/**
 * Trade Integrity Verification Utility (HMAC-SHA256 Canonical Signing)
 * =====================================================================
 * Detects unauthorized direct database modifications across Manual, Audited,
 * MT5 Imported, and Bulk/CSV Imported trades without encrypting calculation fields.
 */

const crypto = require('crypto');
const { SecurityConfigError } = require('./cryptoErrors');

const INTEGRITY_STATUS = {
  VERIFIED: 'VERIFIED',
  TAMPERED: 'TAMPERED',
  UNVERIFIED: 'UNVERIFIED',
  LEGACY_PENDING_VERIFICATION: 'LEGACY_PENDING_VERIFICATION'
};

const INTEGRITY_VERSION = 1;

function getIntegrityKeyVersion() {
  const raw = String(process.env.TRADE_INTEGRITY_KEY_VERSION || process.env.ENCRYPTION_KEY_VERSION || '1').trim();
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new SecurityConfigError(
      'TRADE_INTEGRITY_KEY_VERSION must be a positive integer.',
      'INVALID_KEY_VERSION'
    );
  }
  return parsed;
}

function decodeIntegrityKey(rawKey, envName) {
  if (!rawKey || typeof rawKey !== 'string' || !rawKey.trim()) {
    throw new SecurityConfigError(
      `Missing required key: ${envName} must be configured.`,
      'MISSING_SECURITY_KEY'
    );
  }
  const trimmed = rawKey.trim();
  const keyBuf = (/^[0-9a-fA-F]{32,}$/.test(trimmed) && trimmed.length % 2 === 0)
    ? Buffer.from(trimmed, 'hex')
    : Buffer.from(trimmed, 'utf8');

  if (keyBuf.length < 16) {
    throw new SecurityConfigError(
      `Invalid ${envName}: key must provide at least 16 bytes.`,
      'INVALID_KEY_LENGTH'
    );
  }
  return keyBuf;
}

function resolveTradeIntegrityKey(keyVersion = getIntegrityKeyVersion(), { throwIfMissing = true } = {}) {
  const ver = Number.parseInt(String(keyVersion), 10);
  if (!Number.isInteger(ver) || ver < 1) {
    if (throwIfMissing) {
      throw new SecurityConfigError('Invalid trade integrity key version.', 'INVALID_KEY_VERSION');
    }
    return null;
  }

  const versionedEnv = `TRADE_INTEGRITY_KEY_V${ver}`;
  const raw = (process.env[versionedEnv] && process.env[versionedEnv].trim())
    ? process.env[versionedEnv]
    : process.env.TRADE_INTEGRITY_KEY;

  if (!raw || !raw.trim()) {
    if (!throwIfMissing) return null;
    return decodeIntegrityKey(raw, versionedEnv);
  }
  return decodeIntegrityKey(raw, (process.env[versionedEnv] && process.env[versionedEnv].trim()) ? versionedEnv : 'TRADE_INTEGRITY_KEY');
}

function normalizeNum(val) {
  if (val === null || val === undefined || val === '') return 0;
  const n = Number(val);
  if (!Number.isFinite(n) || Object.is(n, -0)) return 0;
  return n;
}

function normalizeIsoTimestamp(val) {
  if (!val) return '';
  const d = val instanceof Date ? val : new Date(val);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}

function canonicalizeValue(val) {
  if (val === null || val === undefined) return null;
  if (Array.isArray(val)) return val.map(canonicalizeValue);
  if (typeof val === 'object') {
    const out = {};
    for (const key of Object.keys(val).sort()) {
      out[key] = canonicalizeValue(val[key]);
    }
    return out;
  }
  return val;
}

function buildCanonicalTradePayload(doc) {
  const images = Array.isArray(doc?.images) ? doc.images.map((img) => String(img || '')) : [];
  return {
    tradeId: doc?._id ? String(doc._id) : '',
    userId: doc?.userId ? String(doc.userId) : '',
    tradeName: String(doc?.tradeName || ''),
    instrument: String(doc?.instrument || ''),
    date: String(doc?.date || ''),
    time: String(doc?.time || '00:00'),
    direction: String(doc?.direction || 'Buy'),
    entryPrice: normalizeNum(doc?.entryPrice),
    exitPrice: normalizeNum(doc?.exitPrice),
    stopLoss: normalizeNum(doc?.stopLoss),
    takeProfit: normalizeNum(doc?.takeProfit),
    takeProfitUSD: normalizeNum(doc?.takeProfitUSD),
    lotSize: normalizeNum(doc?.lotSize),
    result: String(doc?.result || 'UNKNOWN'),
    rr: normalizeNum(doc?.rr),
    rResult: normalizeNum(doc?.rResult),
    pips: normalizeNum(doc?.pips),
    commission: normalizeNum(doc?.commission),
    swap: normalizeNum(doc?.swap),
    session: String(doc?.session || ''),
    setupRating: String(doc?.setupRating || ''),
    notes: String(doc?.notes || ''),
    screenshotUrl: String(doc?.screenshotUrl || ''),
    imageUrl: String(doc?.imageUrl || ''),
    images,
    mt5PositionId: doc?.mt5PositionId !== null && doc?.mt5PositionId !== undefined ? normalizeNum(doc.mt5PositionId) : null,
    mt5AccountId: doc?.mt5AccountId ? String(doc.mt5AccountId) : null,
    isFromMT5: Boolean(doc?.isFromMT5),
    mt5DataChanged: Boolean(doc?.mt5DataChanged),
    journalStatus: String(doc?.journalStatus || 'completed'),
    recordVersion: Math.max(1, Math.floor(Number(doc?.recordVersion || 1))),
    createdAt: normalizeIsoTimestamp(doc?.createdAt)
  };
}

function serializeCanonicalTrade(doc) {
  return JSON.stringify(canonicalizeValue(buildCanonicalTradePayload(doc)));
}

function computeTradeIntegritySignature(doc, { keyVersion = getIntegrityKeyVersion(), integrityVersion = INTEGRITY_VERSION } = {}) {
  const key = resolveTradeIntegrityKey(keyVersion, { throwIfMissing: true });
  const canonical = serializeCanonicalTrade(doc);
  return crypto
    .createHmac('sha256', key)
    .update(`trade:v${integrityVersion}:${canonical}`, 'utf8')
    .digest('hex');
}

function signTradeMetadata(doc, {
  keyVersion = getIntegrityKeyVersion(),
  integrityVersion = INTEGRITY_VERSION,
  now = new Date(),
  isBaseline = false
} = {}) {
  if (!doc.createdAt) {
    doc.createdAt = now;
  }
  doc.recordVersion = Math.max(1, Math.floor(Number(doc.recordVersion || 1)));
  doc.integrityVersion = integrityVersion;
  doc.integrityKeyVersion = keyVersion;
  doc.integrityUpdatedAt = now;
  if (isBaseline) {
    doc.integrityBaseline = true;
  }
  doc.integritySignature = computeTradeIntegritySignature(doc, { keyVersion, integrityVersion });
  return doc;
}

function verifyTradeIntegrity(doc) {
  if (!doc) {
    return { status: INTEGRITY_STATUS.UNVERIFIED, trusted: false, reason: 'missing_document' };
  }

  const sig = typeof doc.integritySignature === 'string' ? doc.integritySignature.trim() : '';

  if (!sig) {
    // Detect stripped signature tampering if integrity metadata or record updates already existed
    const hasIntegrityHistory = Boolean(
      doc.integrityUpdatedAt ||
      Number(doc.integrityKeyVersion || 0) > 0 ||
      Number(doc.recordVersion || 1) > 1
    );
    if (hasIntegrityHistory) {
      return { status: INTEGRITY_STATUS.TAMPERED, trusted: false, reason: 'signature_stripped' };
    }
    return { status: INTEGRITY_STATUS.LEGACY_PENDING_VERIFICATION, trusted: false, isLegacy: true, reason: 'missing_signature_legacy' };
  }

  if (!/^[0-9a-f]{64}$/i.test(sig)) {
    return { status: INTEGRITY_STATUS.TAMPERED, trusted: false, reason: 'malformed_signature' };
  }

  const keyVersion = Number(doc.integrityKeyVersion || 1);
  const integrityVersion = Number(doc.integrityVersion || INTEGRITY_VERSION);
  const key = resolveTradeIntegrityKey(keyVersion, { throwIfMissing: false });

  if (!key) {
    return { status: INTEGRITY_STATUS.UNVERIFIED, trusted: false, reason: 'missing_verification_key' };
  }

  const expected = crypto
    .createHmac('sha256', key)
    .update(`trade:v${integrityVersion}:${serializeCanonicalTrade(doc)}`, 'utf8')
    .digest('hex');

  const actualBuf = Buffer.from(sig.toLowerCase(), 'hex');
  const expectedBuf = Buffer.from(expected.toLowerCase(), 'hex');

  if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    return { status: INTEGRITY_STATUS.TAMPERED, trusted: false, reason: 'signature_mismatch' };
  }

  return {
    status: INTEGRITY_STATUS.VERIFIED,
    trusted: true,
    isHistoricalBaseline: Boolean(doc.integrityBaseline)
  };
}

/**
 * Evaluates integrity for a collection of trade records.
 * Excludes TAMPERED and corrupted UNVERIFIED records from trusted analytics.
 */
function evaluateTradeCollectionIntegrity(trades = []) {
  const verifiedTrades = [];
  const trustedTrades = [];
  const tamperedTrades = [];
  const unverifiedTrades = [];
  const legacyTrades = [];

  for (const t of trades) {
    if (!t) continue;
    const verification = verifyTradeIntegrity(t);
    t.integrityStatus = verification.status;
    t.isHistoricalBaseline = Boolean(t.integrityBaseline);

    if (verification.status === INTEGRITY_STATUS.VERIFIED) {
      verifiedTrades.push(t);
      trustedTrades.push(t);
    } else if (verification.status === INTEGRITY_STATUS.LEGACY_PENDING_VERIFICATION) {
      legacyTrades.push(t);
      if (process.env.STRICT_TRADE_INTEGRITY !== 'true') {
        trustedTrades.push(t);
      }
    } else if (verification.status === INTEGRITY_STATUS.TAMPERED) {
      tamperedTrades.push(t);
    } else {
      unverifiedTrades.push(t);
    }
  }

  const tamperedIds = tamperedTrades.map((t) => String(t._id));
  const unverifiedIds = unverifiedTrades.map((t) => String(t._id));
  const legacyIds = legacyTrades.map((t) => String(t._id));
  const excludedIds = [...tamperedTrades, ...unverifiedTrades, ...(process.env.STRICT_TRADE_INTEGRITY === 'true' ? legacyTrades : [])].map((t) => t._id);

  const tamperedCount = tamperedTrades.length;
  const unverifiedCount = unverifiedTrades.length;
  const legacyCount = legacyTrades.length;
  const hasSecurityWarning = tamperedCount > 0 || unverifiedCount > 0;

  let warningMessage = null;
  if (tamperedCount > 0) {
    warningMessage = `Security Alert: ${tamperedCount} trade record${tamperedCount === 1 ? '' : 's'} failed cryptographic integrity verification and ${tamperedCount === 1 ? 'has' : 'have'} been excluded from trusted analytics.`;
  } else if (unverifiedCount > 0) {
    warningMessage = `Security Warning: ${unverifiedCount} trade record${unverifiedCount === 1 ? '' : 's'} could not be verified and ${unverifiedCount === 1 ? 'has' : 'have'} been excluded from trusted analytics.`;
  }

  return {
    trustedTrades,
    tamperedTrades,
    unverifiedTrades,
    legacyTrades,
    excludedIds,
    integritySummary: {
      totalChecked: trades.length,
      verifiedCount: verifiedTrades.length,
      tamperedCount,
      unverifiedCount,
      legacyCount,
      hasSecurityWarning,
      flaggedTradeIds: [...tamperedIds, ...unverifiedIds],
      legacyTradeIds: legacyIds,
      warningMessage
    }
  };
}

module.exports = {
  INTEGRITY_STATUS,
  INTEGRITY_VERSION,
  getIntegrityKeyVersion,
  resolveTradeIntegrityKey,
  buildCanonicalTradePayload,
  serializeCanonicalTrade,
  computeTradeIntegritySignature,
  signTradeMetadata,
  verifyTradeIntegrity,
  evaluateTradeCollectionIntegrity
};
