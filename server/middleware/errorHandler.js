const crypto = require('crypto');
const { sanitizeStringForLog, logEvent } = require('../utils/logger');

const VALID_REQUEST_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;

/**
 * Operational application error carrying HTTP status and standardized error code.
 */
class AppError extends Error {
  constructor(message, statusCode = 500, code = 'INTERNAL_SERVER_ERROR', details = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.status = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace?.(this, this.constructor);
  }
}

/**
 * Wraps async route/controller functions and forwards rejected promises to Express errorHandler.
 */
const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch((err) => {
    if (typeof next === 'function') {
      return next(err);
    }
    return errorHandler(err, req, res, () => {});
  });
};

/**
 * Attaches a unique requestId to every request (`req.requestId`) and exposes `X-Request-Id`.
 */
const attachRequestId = (req, res, next) => {
  const incoming = typeof req.headers?.['x-request-id'] === 'string'
    ? req.headers['x-request-id'].trim()
    : '';
  const requestId = VALID_REQUEST_ID_REGEX.test(incoming)
    ? incoming
    : (typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `req_${crypto.randomBytes(8).toString('hex')}`);

  req.requestId = requestId;
  if (typeof res.setHeader === 'function') {
    res.setHeader('X-Request-Id', requestId);
  }
  next();
};

/**
 * Handles unknown `/api/*` endpoints consistently in JSON without falling back to HTML 404.
 */
const notFoundHandler = (req, res, next) => {
  next(
    new AppError(
      `API endpoint not found: ${req.method} ${req.originalUrl || req.url}`,
      404,
      'ROUTE_NOT_FOUND'
    )
  );
};

const CODE_BY_STATUS = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  422: 'VALIDATION_ERROR',
  429: 'RATE_LIMIT_EXCEEDED',
  500: 'INTERNAL_SERVER_ERROR',
  502: 'BAD_GATEWAY',
  503: 'SERVICE_UNAVAILABLE',
  504: 'GATEWAY_TIMEOUT'
};

/**
 * Normalized centralized Express error-handling middleware.
 * Maps DB, validation, JSON parse, upload, JWT, rate-limit, and external service errors
 * cleanly without exposing sensitive credentials or production stack traces.
 */
const errorHandler = (err, req, res, next) => {
  if (res.headersSent) {
    return typeof next === 'function' ? next(err) : undefined;
  }

  const isProduction = process.env.NODE_ENV === 'production';
  const requestId = req?.requestId || `req_${crypto.randomBytes(6).toString('hex')}`;

  let statusCode = Number(err?.statusCode || err?.status) || (res.statusCode && res.statusCode !== 200 ? res.statusCode : 500);
  let code = err?.code && typeof err.code === 'string' && !/^\d+$/.test(err.code)
    ? err.code
    : (CODE_BY_STATUS[statusCode] || 'INTERNAL_SERVER_ERROR');
  let message = err?.message || 'An unexpected server error occurred.';
  let details = err?.details || null;

  // 1. Malformed JSON request body (Express body-parser SyntaxError)
  if (err?.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400 && 'body' in err)) {
    statusCode = 400;
    code = 'INVALID_JSON';
    message = 'Invalid JSON request payload. Please verify request syntax.';
  }

  // 2. Payload too large (Express body-parser or explicit 413)
  else if (err?.type === 'entity.too.large' || statusCode === 413) {
    statusCode = 413;
    code = 'PAYLOAD_TOO_LARGE';
    message = 'Uploaded file or request payload exceeds maximum allowed size.';
  }

  // 3. Multer / File upload errors
  else if (err?.name === 'MulterError') {
    statusCode = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    code = err.code === 'LIMIT_FILE_SIZE' ? 'PAYLOAD_TOO_LARGE' : 'UPLOAD_ERROR';
    message = err.code === 'LIMIT_FILE_SIZE'
      ? 'Uploaded file exceeds the maximum allowed size limit.'
      : 'File upload failed. Please check the selected file and try again.';
  }

  // 4. Zod validation errors
  else if (err?.name === 'ZodError' && Array.isArray(err.issues)) {
    statusCode = 422;
    code = 'VALIDATION_ERROR';
    details = err.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message
    }));
    const formatted = details.map((d) => `${d.field ? `${d.field}: ` : ''}${d.message}`).join(', ');
    message = formatted ? `Validation error: ${formatted}` : 'Invalid request fields provided.';
  }

  // 5. Mongoose Bad ObjectId (CastError)
  else if (err?.name === 'CastError' && err.kind === 'ObjectId') {
    statusCode = 404;
    code = 'RESOURCE_NOT_FOUND';
    message = 'Requested resource was not found.';
  }

  // 6. Mongoose Duplicate Key Error (11000)
  else if (err?.code === 11000) {
    statusCode = 409;
    code = 'DUPLICATE_RECORD';
    const dupFields = err?.keyPattern ? Object.keys(err.keyPattern).join(', ') : '';
    message = dupFields
      ? `A record with the same ${dupFields} already exists.`
      : 'Duplicate record already exists.';
  }

  // 7. Mongoose Schema ValidationError
  else if (err?.name === 'ValidationError' && err.errors) {
    statusCode = 400;
    code = 'VALIDATION_ERROR';
    details = Object.values(err.errors).map((val) => ({
      field: val.path || '',
      message: val.message
    }));
    message = details.map((d) => d.message).join(', ') || 'Invalid input values.';
  }

  // 8. JWT / Authentication errors
  else if (err?.name === 'TokenExpiredError') {
    statusCode = 401;
    code = 'SESSION_EXPIRED';
    message = 'Your session has expired. Please sign in again.';
  } else if (err?.name === 'JsonWebTokenError' || err?.name === 'NotBeforeError') {
    statusCode = 401;
    code = 'INVALID_TOKEN';
    message = 'Invalid authentication token. Please sign in again.';
  }

  // 9. CORS policy rejections
  else if (typeof err?.message === 'string' && err.message.startsWith('Blocked by CORS policy')) {
    statusCode = 403;
    code = 'CORS_FORBIDDEN';
    message = 'Request origin is not permitted by CORS policy.';
  }

  // 10. MongoDB Connection / Timeout / Network Unavailability
  else if (
    err?.name === 'MongoServerSelectionError' ||
    err?.name === 'MongoNetworkError' ||
    err?.name === 'MongoNetworkTimeoutError' ||
    err?.name === 'MongoExecutionTimeoutError' ||
    err?.code === 50 ||
    err?.code === 'ECONNRESET' ||
    err?.code === 'ETIMEDOUT' ||
    err?.code === 'ECONNREFUSED' ||
    (typeof err?.message === 'string' && (
      err.message.includes('ECONNRESET') ||
      err.message.includes('buffering timed out') ||
      err.message.includes('operation exceeded time limit') ||
      err.message.includes('Topology is closed')
    ))
  ) {
    statusCode = 503;
    code = 'SERVICE_UNAVAILABLE';
    message = 'Database service is temporarily unavailable. Please try again in a moment.';
  }

  // Never leak internal error strings, DB URIs, keys, or stack traces for 500s in production
  const safeClientMessage = (statusCode >= 500 && isProduction && !err?.isOperational)
    ? 'An unexpected server error occurred. Please try again.'
    : sanitizeStringForLog(message);

  logEvent(statusCode >= 500 ? 'error' : 'warn', 'HTTP_REQUEST_ERROR', {
    requestId,
    method: req?.method,
    path: req?.originalUrl || req?.url,
    statusCode,
    code,
    userId: req?.user?._id ? String(req.user._id) : undefined,
    error: err
  });

  if (typeof res.setHeader === 'function' && !res.headersSent) {
    res.setHeader('X-Request-Id', requestId);
  }

  return res.status(statusCode).json({
    success: false,
    code: CODE_BY_STATUS[statusCode] && code === 'INTERNAL_SERVER_ERROR' ? CODE_BY_STATUS[statusCode] : code,
    message: safeClientMessage,
    requestId,
    ...(Array.isArray(details) && details.length > 0 ? { errors: details } : {}),
    ...(!isProduction && err?.stack ? { stack: sanitizeStringForLog(err.stack) } : {})
  });
};

module.exports = {
  AppError,
  asyncHandler,
  attachRequestId,
  notFoundHandler,
  errorHandler
};
