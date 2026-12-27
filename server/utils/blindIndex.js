/**
 * Keyed HMAC-SHA256 Blind Indexing Utility
 * ========================================
 * Uses dedicated BLIND_INDEX_KEY (never encryption keys or JWT_SECRET)
 * to support exact authenticated lookups over encrypted fields without
 * storing searchable plaintext in MongoDB.
 */

const crypto = require('crypto');
const { SecurityConfigError } = require('./cryptoErrors');

function decodeSecretKey(rawKey, envName) {
  if (!rawKey || typeof rawKey !== 'string' || !rawKey.trim()) {
    throw new SecurityConfigError(
      `Missing required key: ${envName} must be configured.`,
      'MISSING_SECURITY_KEY'
    );
  }

  const trimmed = rawKey.trim();
  let keyBuf;
  if (/^[0-9a-fA-F]{32,}$/.test(trimmed) && trimmed.length % 2 === 0) {
    keyBuf = Buffer.from(trimmed, 'hex');
  } else {
    keyBuf = Buffer.from(trimmed, 'utf8');
  }

  if (keyBuf.length < 16) {
    throw new SecurityConfigError(
      `Invalid ${envName}: key must provide at least 16 bytes of entropy.`,
      'INVALID_KEY_LENGTH'
    );
  }
  return keyBuf;
}

function getBlindIndexKey() {
  return decodeSecretKey(process.env.BLIND_INDEX_KEY, 'BLIND_INDEX_KEY');
}

function computeBlindIndex(domainScope, normalizedValue) {
  if (normalizedValue === null || normalizedValue === undefined || normalizedValue === '') {
    return null;
  }
  const key = getBlindIndexKey();
  return crypto
    .createHmac('sha256', key)
    .update(`${domainScope}:${String(normalizedValue)}`, 'utf8')
    .digest('hex');
}

function normalizeUserHandle(rawHandle, { forceLeadingAt = true } = {}) {
  if (!rawHandle || typeof rawHandle !== 'string') return '';
  const cleaned = rawHandle.trim().toLowerCase();
  if (!cleaned) return '';
  if (forceLeadingAt) {
    return cleaned.startsWith('@') ? cleaned : `@${cleaned}`;
  }
  return cleaned;
}

function normalizeEmail(rawEmail) {
  if (!rawEmail || typeof rawEmail !== 'string') return '';
  return rawEmail.trim().toLowerCase();
}

function normalizePhoneDigits(rawPhone) {
  if (!rawPhone || typeof rawPhone !== 'string') {
    return { fullDigits: '', last10: '' };
  }
  const fullDigits = rawPhone.replace(/[^0-9]/g, '');
  if (!fullDigits) {
    return { fullDigits: '', last10: '' };
  }
  const last10 = fullDigits.length >= 7 ? fullDigits.slice(-10) : '';
  return { fullDigits, last10 };
}

function computeUserIdHash(handle) {
  const norm = normalizeUserHandle(handle, { forceLeadingAt: true });
  return norm ? computeBlindIndex('user:handle', norm) : null;
}

function computeRawHandleHash(handle) {
  const norm = normalizeUserHandle(handle, { forceLeadingAt: false });
  return norm ? computeBlindIndex('user:handle', norm) : null;
}

function computeEmailHash(email) {
  const norm = normalizeEmail(email);
  return norm ? computeBlindIndex('user:email', norm) : null;
}

function computePhoneHashes(phone) {
  const { fullDigits, last10 } = normalizePhoneDigits(phone);
  return {
    phoneHash: fullDigits ? computeBlindIndex('user:phone', fullDigits) : null,
    phoneLast10Hash: last10 ? computeBlindIndex('user:phone_last10', last10) : null
  };
}

function computeMt5LoginHash(login) {
  if (login === null || login === undefined || login === '') return null;
  const num = Number(login);
  if (Number.isNaN(num)) return null;
  return computeBlindIndex('mt5:login', String(Math.trunc(num)));
}

module.exports = {
  decodeSecretKey,
  computeBlindIndex,
  normalizeUserHandle,
  normalizeEmail,
  normalizePhoneDigits,
  computeUserIdHash,
  computeRawHandleHash,
  computeEmailHash,
  computePhoneHashes,
  computeMt5LoginHash
};
