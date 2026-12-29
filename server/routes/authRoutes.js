const express = require('express');
const router = express.Router();
const {
  registerUser,
  loginUser,
  getMe,
  updateSettings,
  demoLogin,
  socialLogin,
  logoutUser,
  logoutAllSessions,
  getLoginSessions,
  revokeLoginSession,
  forgotPasswordSendOtp,
  forgotPasswordVerifyOtp,
  forgotPasswordReset,
  forgotPasswordResetWithPin,
  deleteOwnAccount
} = require('../controllers/authController');
const { protect, preventDemoModification } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const {
  loginConcurrencyGuard,
  loginLimiter,
  globalLoginLimiter,
  loginTargetLimiter,
  signupLimiter,
  passwordRecoveryLimiter,
  sendOtpLimiter
} = require('../middleware/rateLimiters');
const {
  registerSchema,
  loginSchema,
  socialSchema,
  forgotPasswordSendSchema,
  forgotPasswordVerifySchema,
  forgotPasswordResetSchema,
  forgotPasswordPinResetSchema,
  deleteAccountSchema
} = require('../validators/authValidators');

// Public Auth Routes protected by 100-concurrent-user DoS guard, 5 req/min per-IP limiters, 100 req/min global capacity, & target shield
router.post('/register', signupLimiter, validateBody(registerSchema), registerUser);
router.post('/login', loginConcurrencyGuard, loginLimiter, globalLoginLimiter, loginTargetLimiter, validateBody(loginSchema), loginUser);
router.post('/demo', loginConcurrencyGuard, loginLimiter, globalLoginLimiter, demoLogin);
router.post('/social', loginConcurrencyGuard, loginLimiter, globalLoginLimiter, validateBody(socialSchema), socialLogin);
router.post('/forgot-password/send-otp', sendOtpLimiter, validateBody(forgotPasswordSendSchema), forgotPasswordSendOtp);
router.post('/forgot-password/verify-otp', passwordRecoveryLimiter, validateBody(forgotPasswordVerifySchema), forgotPasswordVerifyOtp);
router.post('/forgot-password/reset-password', passwordRecoveryLimiter, validateBody(forgotPasswordResetSchema), forgotPasswordReset);
router.post('/forgot-password/reset-with-pin', passwordRecoveryLimiter, validateBody(forgotPasswordPinResetSchema), forgotPasswordResetWithPin);
router.get('/me', protect, getMe);
router.put('/settings', protect, preventDemoModification, updateSettings);
router.get('/sessions', protect, getLoginSessions);
router.delete('/sessions/:sessionId', protect, preventDemoModification, revokeLoginSession);
router.post('/logout', protect, logoutUser);
router.post('/logout-all', protect, preventDemoModification, logoutAllSessions);
router.delete('/account', protect, preventDemoModification, passwordRecoveryLimiter, validateBody(deleteAccountSchema), deleteOwnAccount);

module.exports = router;
