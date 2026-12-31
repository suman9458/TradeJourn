const express = require('express');
const router = express.Router();
const {
  registerUser,
  loginUser,
  getMe,
  updateSettings,
  reauthenticateUser,
  sendReauthOtp,
  changeSecurityPin,
  changePassword,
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
  deleteAccountSchema,
  reauthenticateSchema,
  changeSecurityPinSchema,
  changePasswordSchema
} = require('../validators/authValidators');

const conditionalCredentialLimiter = (req, res, next) => {
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const hasSensitiveChange = Boolean(
    b.securityPin !== undefined
    || b.newPin !== undefined
    || b.currentPin !== undefined
    || b.password !== undefined
    || b.newPassword !== undefined
    || b.currentPassword !== undefined
    || b.otp !== undefined
    || b.idToken !== undefined
  );
  if (!hasSensitiveChange) return next();
  return passwordRecoveryLimiter(req, res, next);
};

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
router.post('/reauthenticate/send-otp', protect, preventDemoModification, sendOtpLimiter, sendReauthOtp);
router.post('/reauthenticate', protect, preventDemoModification, passwordRecoveryLimiter, validateBody(reauthenticateSchema), reauthenticateUser);
router.put('/security-pin', protect, preventDemoModification, passwordRecoveryLimiter, validateBody(changeSecurityPinSchema), changeSecurityPin);
router.put('/password', protect, preventDemoModification, passwordRecoveryLimiter, validateBody(changePasswordSchema), changePassword);
router.put('/settings', protect, preventDemoModification, conditionalCredentialLimiter, updateSettings);
router.get('/sessions', protect, getLoginSessions);
router.delete('/sessions/:sessionId', protect, preventDemoModification, revokeLoginSession);
router.post('/logout', protect, logoutUser);
router.post('/logout-all', protect, preventDemoModification, logoutAllSessions);
router.delete('/account', protect, preventDemoModification, passwordRecoveryLimiter, validateBody(deleteAccountSchema), deleteOwnAccount);

module.exports = router;
