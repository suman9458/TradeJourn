/**
 * Typed cryptographic and data-integrity errors so callers fail closed
 * without exposing encryption keys, ciphertexts, or sensitive internals.
 */

class SecurityConfigError extends Error {
  constructor(message, code = 'SECURITY_CONFIG_ERROR') {
    super(message);
    this.name = 'SecurityConfigError';
    this.code = code;
    this.statusCode = 500;
    this.isOperational = true;
  }
}

class CryptoOperationError extends Error {
  constructor(message, code = 'CRYPTO_OPERATION_FAILED', statusCode = 500) {
    super(message);
    this.name = 'CryptoOperationError';
    this.code = code;
    this.statusCode = statusCode;
    this.isOperational = true;
  }
}

class IntegrityViolationError extends Error {
  constructor(message, code = 'TRADE_TAMPERED', statusCode = 409) {
    super(message);
    this.name = 'IntegrityViolationError';
    this.code = code;
    this.statusCode = statusCode;
    this.isOperational = true;
  }
}

module.exports = {
  SecurityConfigError,
  CryptoOperationError,
  IntegrityViolationError
};
