/**
 * Centralized Versioned AES-256-GCM Field Encryption Utility
 * ==========================================================
 * Specifications:
 * - AES-256-GCM with 256-bit (32-byte) dedicated domain keys
 * - Fresh 12-byte random IV per encryption
 * - 16-byte GCM authentication tag verified on every decryption
 * - Context-bound AAD (`tradejourn:<domain>:<recordId>:<field>`)
 * - Envelope format: `enc:v<keyVersion>:<iv_b64>:<tag_b64>:<ciphertext_b64>`
 * - Strict separation: NEVER falls back to JWT_SECRET, MONGODB_URI, or hardcoded keys
 */

const crypto = require('crypto');
const { SecurityConfigError, CryptoOperationError } = require('./cryptoErrors');

const ENVELOPE_PREFIX = 'enc';
const ENVELOPE_REGEX = /^enc:v(\d+):([A-Za-z0-9+/=]+):([A-Za-z0-9+/=]+):([A-Za-z0-9+/=]+)$/;
const ALGORITHM = 'aes-256-gcm';
const KEY_LENGTH_BYTES = 32;
const IV_LENGTH_BYTES = 12;
const TAG_LENGTH_BYTES = 16;

const DOMAIN_ENV_MAP = {
  user: 'USER_ENCRYPTION_KEY',
  deleted_user: 'USER_ENCRYPTION_KEY',
  feedback: 'USER_ENCRYPTION_KEY',
  otp: 'USER_ENCRYPTION_KEY',
  mt5: 'MT5_ENCRYPTION_KEY'
};

function getCurrentKeyVersion() {
  const raw = String(process.env.ENCRYPTION_KEY_VERSION || '1').trim();
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new SecurityConfigError(
      'ENCRYPTION_KEY_VERSION must be a positive integer.',
      'INVALID_KEY_VERSION'
    );
  }
  return parsed;
}

/**
 * Decodes a 256-bit symmetric key from hex (64 chars) or base64 (32 bytes).
 */
function decodeAes256Key(rawKey, envName) {
  if (!rawKey || typeof rawKey !== 'string' || !rawKey.trim()) {
    throw new SecurityConfigError(
      `Missing required security key: ${envName} must be configured.`,
      'MISSING_SECURITY_KEY'
    );
  }

  const trimmed = rawKey.trim();
  let keyBuf = null;

  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    keyBuf = Buffer.from(trimmed, 'hex');
  } else {
    const b64 = Buffer.from(trimmed, 'base64');
    if (b64.length === KEY_LENGTH_BYTES) {
      keyBuf = b64;
    }
  }

  if (!keyBuf || keyBuf.length !== KEY_LENGTH_BYTES) {
    throw new SecurityConfigError(
      `Invalid ${envName}: key must decode to exactly 32 bytes (64 hex chars or 32-byte base64).`,
      'INVALID_KEY_LENGTH'
    );
  }

  return keyBuf;
}

/**
 * Resolves the 256-bit key for the requested domain and version.
 * Checks `<ENV>_V<version>` first for key rotation, then `<ENV>`.
 */
function resolveDomainKey(domain, version = getCurrentKeyVersion()) {
  const normDomain = String(domain || '').toLowerCase();
  const baseEnvName = DOMAIN_ENV_MAP[normDomain];
  if (!baseEnvName) {
    throw new SecurityConfigError(
      `Unsupported encryption domain "${domain}".`,
      'INVALID_ENCRYPTION_DOMAIN'
    );
  }

  const ver = Number.parseInt(String(version), 10);
  if (!Number.isInteger(ver) || ver < 1) {
    throw new CryptoOperationError('Invalid ciphertext key version.', 'INVALID_KEY_VERSION');
  }

  const versionedEnvName = `${baseEnvName}_V${ver}`;
  const versionedRaw = process.env[versionedEnvName];
  if (versionedRaw && versionedRaw.trim()) {
    return decodeAes256Key(versionedRaw, versionedEnvName);
  }

  return decodeAes256Key(process.env[baseEnvName], baseEnvName);
}

function isEncryptedValue(value) {
  return typeof value === 'string' && ENVELOPE_REGEX.test(value);
}

function hasEnvelopePrefix(value) {
  return typeof value === 'string' && value.startsWith(`${ENVELOPE_PREFIX}:`);
}

function buildAad({ domain, field, recordId }) {
  const scopeId = recordId ? String(recordId) : 'global';
  return Buffer.from(`tradejourn:${String(domain).toLowerCase()}:${scopeId}:${String(field)}`, 'utf8');
}

/**
 * Encrypts a string or number using AES-256-GCM.
 * Returns empty string unchanged when optional value is empty (unless encryptEmpty: true).
 * Prevents double encryption when value already matches the encrypted envelope.
 */
function encryptValue(plaintext, { domain, field, recordId, keyVersion, encryptEmpty = false } = {}) {
  if (plaintext === null || plaintext === undefined) {
    return plaintext;
  }

  const strVal = typeof plaintext === 'string' ? plaintext : String(plaintext);
  if (!encryptEmpty && strVal === '') {
    return '';
  }

  if (isEncryptedValue(strVal)) {
    return strVal;
  }
  if (hasEnvelopePrefix(strVal)) {
    throw new CryptoOperationError(
      `Refusing to encrypt malformed envelope for ${domain}.${field}.`,
      'INVALID_ENVELOPE'
    );
  }

  const ver = keyVersion ? Number.parseInt(String(keyVersion), 10) : getCurrentKeyVersion();
  const key = resolveDomainKey(domain, ver);
  const iv = crypto.randomBytes(IV_LENGTH_BYTES);
  const aad = buildAad({ domain, field, recordId });

  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_LENGTH_BYTES });
  cipher.setAAD(aad);

  const encrypted = Buffer.concat([cipher.update(strVal, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${ENVELOPE_PREFIX}:v${ver}:${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

/**
 * Decrypts an AES-256-GCM field envelope.
 * Rejects tampered ciphertext, wrong keys, mismatched AAD, or malformed envelopes.
 */
function decryptValue(value, { domain, field, recordId, allowLegacyPlaintext = true } = {}) {
  if (value === null || value === undefined) {
    return value;
  }

  if (typeof value !== 'string') {
    if (allowLegacyPlaintext) return value;
    throw new CryptoOperationError(
      `Expected encrypted envelope for ${domain}.${field}.`,
      'UNENCRYPTED_DATA'
    );
  }

  if (value === '') {
    return '';
  }

  const match = ENVELOPE_REGEX.exec(value);
  if (!match) {
    if (hasEnvelopePrefix(value)) {
      throw new CryptoOperationError(
        `Malformed encrypted envelope for ${domain}.${field}.`,
        'INVALID_ENVELOPE'
      );
    }
    if (allowLegacyPlaintext) {
      return value;
    }
    throw new CryptoOperationError(
      `Unencrypted value rejected for protected field ${domain}.${field}.`,
      'UNENCRYPTED_DATA'
    );
  }

  const version = Number.parseInt(match[1], 10);
  const iv = Buffer.from(match[2], 'base64');
  const authTag = Buffer.from(match[3], 'base64');
  const ciphertext = Buffer.from(match[4], 'base64');

  if (iv.length !== IV_LENGTH_BYTES || authTag.length !== TAG_LENGTH_BYTES) {
    throw new CryptoOperationError(
      `Invalid cryptographic parameters in envelope for ${domain}.${field}.`,
      'INVALID_ENVELOPE'
    );
  }

  const key = resolveDomainKey(domain, version);
  const aad = buildAad({ domain, field, recordId });

  try {
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_LENGTH_BYTES });
    decipher.setAAD(aad);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    throw new CryptoOperationError(
      `Decryption authentication failed for ${domain}.${field}.`,
      'DECRYPTION_FAILED'
    );
  }
}

module.exports = {
  ALGORITHM,
  IV_LENGTH_BYTES,
  TAG_LENGTH_BYTES,
  KEY_LENGTH_BYTES,
  ENVELOPE_PREFIX,
  getCurrentKeyVersion,
  decodeAes256Key,
  resolveDomainKey,
  isEncryptedValue,
  hasEnvelopePrefix,
  encryptValue,
  decryptValue
};
