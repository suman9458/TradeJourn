const jwt = require('jsonwebtoken');
const User = require('../models/User');

const getJwtSecret = () => {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('FATAL SECURITY CONFIGURATION: JWT_SECRET environment variable is not defined in production.');
    }
    return 'super_secret_trading_command_center_jwt_token_2026_secure';
  }
  return secret;
};

const protect = async (req, res, next) => {
  const authHeader = req.headers?.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer')) {
    return res.status(401).json({
      success: false,
      code: 'UNAUTHORIZED',
      message: 'Not authorized, no token provided',
      requestId: req.requestId
    });
  }

  const token = authHeader.split(' ')[1];
  if (!token || token.trim() === '' || token === 'null' || token === 'undefined') {
    return res.status(401).json({
      success: false,
      code: 'INVALID_TOKEN',
      message: 'Not authorized, invalid token format',
      requestId: req.requestId
    });
  }

  // 1. Verify JWT signature & expiration cleanly (isolated from DB lookup errors)
  let decoded;
  try {
    const secret = getJwtSecret();
    decoded = jwt.verify(token, secret);
  } catch (jwtErr) {
    const isExpired = jwtErr?.name === 'TokenExpiredError';
    return res.status(401).json({
      success: false,
      code: isExpired ? 'SESSION_EXPIRED' : 'INVALID_TOKEN',
      message: isExpired
        ? 'Your session has expired. Please sign in again.'
        : 'Not authorized, token failed or expired',
      requestId: req.requestId
    });
  }

  // SEC-TOKEN: Strictly reject tokens with missing, null, or non-numeric tokenVersion
  if (decoded.tokenVersion === undefined || decoded.tokenVersion === null || typeof decoded.tokenVersion !== 'number') {
    return res.status(401).json({
      success: false,
      code: 'TOKEN_INVALIDATED',
      message: 'Token is missing tokenVersion. Please sign in again.',
      requestId: req.requestId
    });
  }

  // 2. Look up user in MongoDB — transient DB failures return 503 so users are NEVER logged out accidentally
  let user;
  try {
    user = await User.findById(decoded.id).select('-password +revokedSessionIds').maxTimeMS(5000);
  } catch (dbErr) {
    if (typeof next === 'function') {
      return next(dbErr);
    }
    return res.status(503).json({
      success: false,
      code: 'SERVICE_UNAVAILABLE',
      message: 'Database temporarily unavailable. Please try again in a moment.',
      requestId: req.requestId
    });
  }

  if (!user) {
    return res.status(401).json({
      success: false,
      code: 'USER_NOT_FOUND',
      message: 'User not found with this token',
      requestId: req.requestId
    });
  }

  // Validate tokenVersion against database user record to enforce immediate revocation on logout or password change
  const userVersion = user.tokenVersion !== undefined ? user.tokenVersion : 0;
  if (decoded.tokenVersion !== userVersion) {
    return res.status(401).json({
      success: false,
      code: 'TOKEN_INVALIDATED',
      message: 'Session has been invalidated due to password change or logout. Please sign in again.',
      requestId: req.requestId
    });
  }

  // Validate per-session revocation if token carries a session identifier
  if (decoded.sid && Array.isArray(user.revokedSessionIds) && user.revokedSessionIds.includes(decoded.sid)) {
    return res.status(401).json({
      success: false,
      code: 'TOKEN_INVALIDATED',
      message: 'This login session has been signed out. Please sign in again.',
      requestId: req.requestId
    });
  }

  req.tokenSessionId = decoded.sid || null;
  req.authToken = token;
  req.user = user;
  return next();
};

const isDemoAccount = (user) => Boolean(
  user?.isDemo ||
  user?.role === 'demo' ||
  user?.email === 'protrader@tradejourn.com' ||
  user?.userId === '@protrader'
);

/**
 * Role-Based Access Control (RBAC) middleware.
 * Verifies that the authenticated user possesses one of the allowed roles.
 * @param  {...string} roles - e.g. 'admin', 'pro', 'user'
 */
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        code: 'UNAUTHORIZED',
        message: 'Not authorized, no authenticated user found',
        requestId: req.requestId
      });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        message: `Forbidden: role '${req.user.role}' is not authorized to access this resource`,
        requestId: req.requestId
      });
    }
    next();
  };
};

/**
 * Prevents demo/guest accounts from modifying shared demonstration data.
 */
const preventDemoModification = (req, res, next) => {
  if (isDemoAccount(req.user)) {
    return res.status(403).json({
      success: false,
      code: 'DEMO_READ_ONLY',
      message: 'The shared demonstration account is read-only. Please create a free account to log, edit, or delete trades.',
      requestId: req.requestId
    });
  }
  next();
};

module.exports = { protect, authorize, preventDemoModification, getJwtSecret, isDemoAccount };
