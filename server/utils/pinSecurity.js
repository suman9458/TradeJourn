/**
 * 4-Digit Security PIN Hardening Utility
 * ======================================
 * - Validates strictly 4 numeric characters as strings (preserves leading zeros like '0042')
 * - Combines PIN with server-side PIN_PEPPER (HMAC-SHA256) outside MongoDB before bcrypt
 * - Individual random bcrypt salt (cost factor 12)
 * - Prevents double-hashing of existing bcrypt hashes
 * - Supports seamless legacy unpeppered hash verification + upgrade on verified match
 */

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { SecurityConfigError } = require('./cryptoErrors');

const PIN_HASH_VERSION_LEGACY = 1;
const PIN_HASH_VERSION_PEPPERED = 2;
const PIN_BCRYPT_ROUNDS = 12;
const BCRYPT_HASH_REGEX = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;
const FOUR_DIGIT_PIN_REGEX = /^\d{4}$/;

function getPinPepper() {
  const raw = process.env.PIN_PEPPER;
  if (!raw || typeof raw !== 'string' || raw.trim().length < 16) {
    throw new SecurityConfigError(
      'Missing or weak PIN_PEPPER: must be at least 16 characters.',
      'MISSING_PIN_PEPPER'
    );
  }
  return raw.trim();
}

function isBcryptHash(value) {
  return typeof value === 'string' && BCRYPT_HASH_REGEX.test(value.trim());
}

function isValidSecurityPin(pin) {
  if (typeof pin !== 'string') return false;
  return FOUR_DIGIT_PIN_REGEX.test(pin.trim());
}

function computePepperedPinInput(pin) {
  const cleanPin = String(pin).trim();
  if (!FOUR_DIGIT_PIN_REGEX.test(cleanPin)) {
    throw new SecurityConfigError('Security PIN must be exactly 4 digits.', 'INVALID_PIN_FORMAT');
  }
  return crypto
    .createHmac('sha256', getPinPepper())
    .update(`tradejourn:pin:v2:${cleanPin}`, 'utf8')
    .digest('base64');
}

/**
 * Hashes a 4-digit string PIN using PIN_PEPPER + bcrypt(salt 12).
 * Never double-hashes an existing bcrypt hash.
 */
async function hashSecurityPin(pinInput) {
  const raw = typeof pinInput === 'string' ? pinInput.trim() : String(pinInput || '').trim();
  if (isBcryptHash(raw)) {
    return {
      hash: raw,
      pinHashVersion: null,
      skippedDoubleHash: true
    };
  }

  if (!FOUR_DIGIT_PIN_REGEX.test(raw)) {
    throw new Error('Security PIN must be exactly 4 numeric digits.');
  }

  const peppered = computePepperedPinInput(raw);
  const salt = await bcrypt.genSalt(PIN_BCRYPT_ROUNDS);
  const hash = await bcrypt.hash(peppered, salt);

  return {
    hash,
    pinHashVersion: PIN_HASH_VERSION_PEPPERED,
    skippedDoubleHash: false
  };
}

/**
 * Verifies a 4-digit candidate PIN against stored hash and hash version.
 * Returns `{ matched, needsUpgrade }` so verified legacy PINs can upgrade to v2 cleanly.
 */
async function verifySecurityPin(pinInput, storedHash, pinHashVersion = 0) {
  if (!storedHash || typeof storedHash !== 'string') {
    return { matched: false, needsUpgrade: false };
  }
  const cleanPin = typeof pinInput === 'string' ? pinInput.trim() : String(pinInput || '').trim();
  if (!FOUR_DIGIT_PIN_REGEX.test(cleanPin)) {
    return { matched: false, needsUpgrade: false };
  }

  const version = Number(pinHashVersion || 0);
  if (version >= PIN_HASH_VERSION_PEPPERED) {
    const peppered = computePepperedPinInput(cleanPin);
    const matched = await bcrypt.compare(peppered, storedHash);
    return { matched, needsUpgrade: false };
  }

  // Legacy pre-pepper bcrypt hash compatibility check
  const matched = await bcrypt.compare(cleanPin, storedHash);
  return { matched, needsUpgrade: Boolean(matched) };
}

module.exports = {
  PIN_HASH_VERSION_LEGACY,
  PIN_HASH_VERSION_PEPPERED,
  PIN_BCRYPT_ROUNDS,
  isBcryptHash,
  isValidSecurityPin,
  computePepperedPinInput,
  hashSecurityPin,
  verifySecurityPin
};
