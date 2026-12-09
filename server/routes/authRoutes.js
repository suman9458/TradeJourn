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
  forgotPasswordSendOtp,
  forgotPasswordVerifyOtp,
  forgotPasswordReset,
  forgotPasswordResetWithPin
} = require('../controllers/authController');
const { protect, preventDemoModification } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const {
  loginLimiter,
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
  forgotPasswordPinResetSchema
} = require('../validators/authValidators');

// Public Auth Routes protected by strict 5 req/min limiters (+ distributed credential-stuffing shield)
router.post('/register', signupLimiter, validateBody(registerSchema), registerUser);
router.post('/login', loginLimiter, loginTargetLimiter, validateBody(loginSchema), loginUser);
router.post('/demo', loginLimiter, demoLogin);
router.post('/social', loginLimiter, validateBody(socialSchema), socialLogin);
router.post('/forgot-password/send-otp', sendOtpLimiter, validateBody(forgotPasswordSendSchema), forgotPasswordSendOtp);
router.post('/forgot-password/verify-otp', passwordRecoveryLimiter, validateBody(forgotPasswordVerifySchema), forgotPasswordVerifyOtp);
router.post('/forgot-password/reset-password', passwordRecoveryLimiter, validateBody(forgotPasswordResetSchema), forgotPasswordReset);
router.post('/forgot-password/reset-with-pin', passwordRecoveryLimiter, validateBody(forgotPasswordPinResetSchema), forgotPasswordResetWithPin);
router.get('/me', protect, getMe);
router.put('/settings', protect, preventDemoModification, updateSettings);
router.post('/logout', protect, logoutUser);

module.exports = router;
