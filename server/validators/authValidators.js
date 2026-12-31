const { z } = require('zod');

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(60),
  userId: z.string().trim().min(3, 'User ID must be at least 3 characters').max(30),
  password: z.string().min(8, 'Password must be at least 8 characters long').max(128, 'Password cannot exceed 128 characters'),
  dob: z.string().max(30).optional(),
  tradingExperience: z.enum(['Beginner', 'Intermediate', 'Advanced', 'Expert', '']).optional(),
  email: z.string().trim().max(120, 'Email cannot exceed 120 characters').email('Invalid email address format').optional().or(z.literal('')),
  phoneNumber: z.string().trim().max(25).optional().or(z.literal('')),
  securityPin: z.string().trim().regex(/^\d{4}$/, 'Security PIN must be exactly 4 digits').optional().or(z.literal(''))
});

const loginSchema = z.object({
  userId: z.string().trim().max(60, 'User ID cannot exceed 60 characters').optional(),
  email: z.string().trim().max(120, 'Email cannot exceed 120 characters').optional(),
  password: z.string().min(1, 'Password is required').max(128, 'Password cannot exceed 128 characters')
}).refine(data => data.userId || data.email, {
  message: 'Please provide either User ID or Email to sign in',
  path: ['identifier']
});

const socialSchema = z.object({
  provider: z.literal('google').default('google'),
  idToken: z.string().trim().min(10, 'Google OAuth idToken must be a valid JWT token string').max(4096)
});

const forgotPasswordSendSchema = z.object({
  identifier: z.string().trim().min(2, 'User ID, Email, or Phone Number is required').max(120)
});

const forgotPasswordVerifySchema = z.object({
  identifier: z.string().trim().min(2, 'User ID, Email, or Phone Number is required').max(120),
  otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be exactly a 6-digit number')
});

const forgotPasswordResetSchema = z.object({
  resetToken: z.string().trim().min(16, 'Reset token must be a valid security token').max(256),
  newPassword: z.string().min(8, 'New password must be at least 8 characters long').max(128, 'Password cannot exceed 128 characters'),
  securityPin: z.string().trim().regex(/^\d{4}$/, 'Security PIN must be exactly 4 digits').optional()
});

const forgotPasswordPinResetSchema = z.object({
  identifier: z.string().trim().min(2, 'User ID, Email, or Phone Number is required').max(120),
  securityPin: z.string().trim().regex(/^\d{4}$/, 'Security PIN must be exactly 4 digits'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters long').max(128, 'Password cannot exceed 128 characters')
});

const deleteAccountSchema = z.object({
  securityPin: z.string().trim().regex(/^\d{4}$/, 'Your 4-digit Security PIN is required to delete your account'),
  reason: z.string().trim().max(300, 'Reason cannot exceed 300 characters').optional().or(z.literal(''))
});

const reauthenticateSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required').max(128, 'Password cannot exceed 128 characters').optional(),
  otp: z.string().trim().regex(/^\d{6}$/, 'Verification code must be exactly 6 digits').optional(),
  idToken: z.string().trim().min(10, 'Google OAuth idToken must be valid').max(4096).optional()
}).refine((data) => Boolean(data.currentPassword || data.otp || data.idToken), {
  message: 'Please provide currentPassword, a 6-digit verification code, or a Google sign-in token to re-authenticate.'
});

const changeSecurityPinSchema = z.object({
  newPin: z.string().trim().regex(/^\d{4}$/, 'Security PIN must be exactly 4 digits').optional(),
  securityPin: z.string().trim().regex(/^\d{4}$/, 'Security PIN must be exactly 4 digits').optional(),
  currentPin: z.string().trim().regex(/^\d{4}$/, 'Current Security PIN must be exactly 4 digits').optional().or(z.literal('')),
  currentPassword: z.string().max(128, 'Password cannot exceed 128 characters').optional().or(z.literal('')),
  otp: z.string().trim().regex(/^\d{6}$/, 'Verification code must be exactly 6 digits').optional().or(z.literal('')),
  idToken: z.string().trim().max(4096).optional().or(z.literal(''))
}).refine((data) => Boolean(data.newPin || data.securityPin), {
  message: 'New 4-digit Security PIN is required.'
});

const changePasswordSchema = z.object({
  currentPassword: z.string().max(128, 'Password cannot exceed 128 characters').optional().or(z.literal('')),
  newPassword: z.string().min(8, 'New password must be at least 8 characters long').max(128, 'Password cannot exceed 128 characters'),
  otp: z.string().trim().regex(/^\d{6}$/, 'Verification code must be exactly 6 digits').optional().or(z.literal('')),
  idToken: z.string().trim().max(4096).optional().or(z.literal(''))
});

module.exports = {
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
};

