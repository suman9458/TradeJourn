import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  AtSign,
  Calendar,
  Lock,
  Eye,
  EyeOff,
  ShieldCheck,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  CirclePlay,
  Sun,
  Moon,
  Check,
  X,
  KeyRound,
  Mail,
  Phone,
  RefreshCw,
  ChevronDown
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { requestDeviceNotificationPermission } from '../utils/reminderHelper';
import { AuthArtworkPanel } from './AuthArtworkPanel';
import '../styles/auth.css';

const REMEMBER_PREF_KEY = 'tradejourn_remember_me';
const REMEMBER_ID_KEY = 'tradejourn_saved_identifier';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[+]?[0-9\s\-()]{7,18}$/;
const HANDLE_REGEX = /^[a-zA-Z0-9_]{3,24}$/;

const EXPERIENCE_TIERS = [
  { id: 'Beginner', title: 'Beginner (0-1y)' },
  { id: 'Intermediate', title: 'Intermediate (1-3y)' },
  { id: 'Expert', title: 'Expert (3y+)' }
];

const getPasswordStrength = (password) => {
  if (!password) return { level: 0, label: '', tone: '' };
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/[0-9]/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;

  if (password.length < 8) {
    return { level: 1, label: 'Too short', tone: 'weak' };
  }
  if (score <= 2) return { level: 2, label: 'Fair', tone: 'fair' };
  if (score === 3 || score === 4) return { level: 3, label: 'Good', tone: 'good' };
  return { level: 4, label: 'Strong', tone: 'strong' };
};

export const AuthPage = ({
  onDemoAccess,
  theme: propTheme,
  onToggleTheme: propToggleTheme,
  initialMode = 'register',
  onNavigate
}) => {
  const { login, register, demoLogin, authNotice, clearAuthNotice } = useAuth();

  const [localTheme, setLocalTheme] = useState(() => {
    return propTheme || localStorage.getItem('tradejourn_theme') || 'dark';
  });

  const activeTheme = propTheme || localTheme;

  const handleToggleTheme = () => {
    if (propToggleTheme) {
      propToggleTheme();
    } else {
      const next = activeTheme === 'dark' ? 'light' : 'dark';
      setLocalTheme(next);
      document.documentElement.setAttribute('data-theme', next);
      localStorage.setItem('tradejourn_theme', next);
    }
  };

  // Mode: 'login' | 'register' | 'forgot'
  const [mode, setMode] = useState(() => (initialMode === 'login' ? 'login' : 'register'));
  const [prevInitialMode, setPrevInitialMode] = useState(initialMode);

  if (initialMode !== prevInitialMode) {
    setPrevInitialMode(initialMode);
    if (initialMode === 'login' || initialMode === 'register') {
      setMode(initialMode);
    }
  }

  // Signup step state: 1 (Your Profile) | 2 (Account Security)
  const [signupStep, setSignupStep] = useState(1);

  // Login State (never persist passwords)
  const [rememberMe, setRememberMe] = useState(() => {
    return localStorage.getItem(REMEMBER_PREF_KEY) !== 'false';
  });
  const [loginId, setLoginId] = useState(() => {
    if (localStorage.getItem(REMEMBER_PREF_KEY) !== 'false') {
      return localStorage.getItem(REMEMBER_ID_KEY) || '';
    }
    return '';
  });
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Register State
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regDob, setRegDob] = useState('');
  const [regExperience, setRegExperience] = useState('Intermediate');
  const [regUserId, setRegUserId] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [regSecurityPin, setRegSecurityPin] = useState('');
  const [showRegPin, setShowRegPin] = useState(false);
  const [agreeTerms, setAgreeTerms] = useState(false);

  // Inline Validation State
  const [step1Errors, setStep1Errors] = useState({});
  const [step2Errors, setStep2Errors] = useState({});
  const [loginErrors, setLoginErrors] = useState({});

  // Field Refs for focusing first invalid input
  const firstNameRef = useRef(null);
  const lastNameRef = useRef(null);
  const emailRef = useRef(null);
  const phoneRef = useRef(null);
  const dobRef = useRef(null);
  const userIdRef = useRef(null);
  const regPasswordRef = useRef(null);
  const regPinRef = useRef(null);

  // Feedback & Modals
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [authCooldown, setAuthCooldown] = useState(0);

  // Forgot Password & Recovery State (Split-Screen Inline)
  const [forgotRecoveryMethod, setForgotRecoveryMethod] = useState('pin'); // 'pin' | 'otp'
  const [forgotStep, setForgotStep] = useState(1); // 1: input/reset, 2: otp & new pass, 3: success
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [forgotSecurityPin, setForgotSecurityPin] = useState('');
  const [showForgotPin, setShowForgotPin] = useState(false);
  const [forgotOtp, setForgotOtp] = useState('');
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState('');
  const [showForgotNewPassword, setShowForgotNewPassword] = useState(false);
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState('');
  const [forgotSuccess, setForgotSuccess] = useState('');
  const [maskedDestination, setMaskedDestination] = useState('');
  const [devOtpHint, setDevOtpHint] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const passwordStrength = useMemo(() => getPasswordStrength(regPassword), [regPassword]);
  const cleanHandle = regUserId.trim().replace(/^@/, '');
  const isHandleValid = cleanHandle.length > 0 && HANDLE_REGEX.test(cleanHandle);
  const isPinValid = regSecurityPin === '' || /^\d{4}$/.test(regSecurityPin);
  const isStep2Ready =
    isHandleValid &&
    regPassword.length >= 8 &&
    regPassword.length <= 128 &&
    isPinValid &&
    agreeTerms;

  // Resend OTP countdown timer
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  // Auth rate-limit cooldown countdown timer
  useEffect(() => {
    if (authCooldown <= 0) return;
    const timer = setInterval(() => {
      setAuthCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [authCooldown]);

  // Escape key support for Terms Modal
  useEffect(() => {
    if (!showTermsModal) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setShowTermsModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showTermsModal]);

  const handleHomeClick = (e) => {
    if (!onNavigate) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate('/');
  };

  const switchAuthMode = (targetMode) => {
    setError('');
    setLoginErrors({});
    setStep1Errors({});
    setStep2Errors({});
    clearAuthNotice?.();
    if (targetMode === 'register') {
      setMode('register');
      if (onNavigate && window.location.pathname !== '/signup') {
        onNavigate('/signup');
      }
    } else if (targetMode === 'login') {
      setMode('login');
      if (onNavigate && window.location.pathname !== '/login') {
        onNavigate('/login');
      }
    }
  };

  const openForgotPassword = () => {
    setError('');
    clearAuthNotice?.();
    setForgotIdentifier(loginId.trim() || '');
    setForgotRecoveryMethod('pin');
    setForgotSecurityPin('');
    setShowForgotPin(false);
    setForgotStep(1);
    setForgotOtp('');
    setForgotNewPassword('');
    setForgotConfirmPassword('');
    setShowForgotNewPassword(false);
    setForgotError('');
    setForgotSuccess('');
    setDevOtpHint('');
    setMode('forgot');
  };

  // Auto-generate suggested handle when user blurs first/last name
  const handleNameBlur = () => {
    if (!regUserId && (firstName.trim() || lastName.trim())) {
      const base = (firstName + (lastName ? lastName.charAt(0) : ''))
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
      if (base) {
        setRegUserId(`@${base}${Math.floor(100 + Math.random() * 900)}`);
      }
    }
  };

  const handleUserIdChange = (e) => {
    let val = e.target.value.replace(/\s+/g, '');
    if (val && !val.startsWith('@')) {
      val = '@' + val;
    }
    setRegUserId(val);
    if (step2Errors.userId) {
      setStep2Errors((prev) => ({ ...prev, userId: '' }));
    }
  };

  const validateStep1 = () => {
    const errors = {};
    const fName = firstName.trim();
    const lName = lastName.trim();
    const fullName = `${fName} ${lName}`.trim();
    const emailVal = regEmail.trim();
    const phoneVal = regPhone.trim();

    if (!fName) {
      errors.firstName = 'First name is required';
    } else if (fullName.length < 2) {
      errors.firstName = 'Please enter at least 2 characters for your name';
    }

    if (!emailVal) {
      errors.email = 'Email address is required';
    } else if (!EMAIL_REGEX.test(emailVal) || emailVal.length > 120) {
      errors.email = 'Enter a valid email address (e.g. trader@domain.com)';
    }

    if (phoneVal && !PHONE_REGEX.test(phoneVal)) {
      errors.phone = 'Enter a valid phone number (7-18 digits)';
    }

    if (!regDob) {
      errors.dob = 'Date of birth is required';
    } else if (regDob > todayIso || regDob < '1900-01-01') {
      errors.dob = 'Enter a valid past date of birth';
    }

    setStep1Errors(errors);

    if (Object.keys(errors).length > 0) {
      const refMap = {
        firstName: firstNameRef,
        lastName: lastNameRef,
        email: emailRef,
        phone: phoneRef,
        dob: dobRef
      };
      const firstKey = Object.keys(errors)[0];
      refMap[firstKey]?.current?.focus();
      return false;
    }

    return true;
  };

  const handleContinueToStep2 = () => {
    setError('');
    if (validateStep1()) {
      handleNameBlur();
      setSignupStep(2);
    }
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    if (authCooldown > 0 || loading) return;

    const errs = {};
    if (!loginId.trim()) errs.loginId = 'Enter your Trader ID or email';
    if (!loginPassword) errs.loginPassword = 'Enter your password';
    setLoginErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setError('');
    setLoading(true);

    try {
      // Persist only non-sensitive preference & identifier if Remember Me is enabled
      localStorage.setItem(REMEMBER_PREF_KEY, rememberMe ? 'true' : 'false');
      if (rememberMe) {
        localStorage.setItem(REMEMBER_ID_KEY, loginId.trim());
      } else {
        localStorage.removeItem(REMEMBER_ID_KEY);
      }

      await login({ userId: loginId.trim(), password: loginPassword });
    } catch (err) {
      if (err.status === 429) {
        setAuthCooldown(err.retryAfterSeconds || 60);
      }
      setError(err.message || 'Invalid Trader ID or Password');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    if (authCooldown > 0 || loading) return;

    setError('');
    if (!validateStep1()) {
      setSignupStep(1);
      return;
    }

    const errs2 = {};
    if (!cleanHandle) {
      errs2.userId = 'Choose a unique Trader ID (e.g. @trader_01)';
    } else if (!HANDLE_REGEX.test(cleanHandle)) {
      errs2.userId = 'Use 3-24 English letters, numbers, or underscores';
    }

    if (regPassword.length < 8) {
      errs2.password = 'Password must be at least 8 characters long';
    } else if (regPassword.length > 128) {
      errs2.password = 'Password cannot exceed 128 characters';
    }

    if (regSecurityPin && !/^\d{4}$/.test(regSecurityPin.trim())) {
      errs2.securityPin = 'Security PIN must be exactly 4 digits (e.g. 0429)';
    }

    if (!agreeTerms) {
      errs2.agreeTerms = 'Please accept the Terms & Conditions to continue';
    }

    setStep2Errors(errs2);
    if (Object.keys(errs2).length > 0) {
      const refMap = {
        userId: userIdRef,
        password: regPasswordRef,
        securityPin: regPinRef
      };
      const firstKey = Object.keys(errs2)[0];
      refMap[firstKey]?.current?.focus();
      return;
    }

    const fullName = `${firstName.trim()} ${lastName.trim()}`.trim();

    // Trigger notification permission cleanly inside synchronous user gesture
    requestDeviceNotificationPermission().catch(() => {});

    setLoading(true);
    try {
      await register({
        name: fullName,
        userId: regUserId.trim(),
        dob: regDob,
        tradingExperience: regExperience,
        email: regEmail.trim(),
        phoneNumber: regPhone.trim(),
        securityPin: regSecurityPin.trim(),
        password: regPassword
      });
    } catch (err) {
      if (err.status === 429) {
        setAuthCooldown(err.retryAfterSeconds || 60);
      }
      const msg = err.message || 'Registration failed. Please check your details.';
      setError(msg);
      if (/email/i.test(msg)) {
        setStep1Errors((prev) => ({ ...prev, email: msg }));
        setSignupStep(1);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleQuickDemo = async () => {
    if (loading || demoLoading) return;
    setError('');
    setDemoLoading(true);
    try {
      await demoLogin();
      if (onDemoAccess) onDemoAccess();
    } catch (err) {
      setError('Demo launch failed: ' + (err.message || 'Unable to connect'));
    } finally {
      setDemoLoading(false);
    }
  };

  // Forgot Password Handlers
  const handleResetWithPin = async (e) => {
    if (e) e.preventDefault();
    setForgotError('');
    setForgotSuccess('');

    const ident = forgotIdentifier.trim();
    if (!ident) {
      setForgotError('Please enter your Trader ID, Email, or Mobile Number');
      return;
    }

    const cleanPin = forgotSecurityPin.trim();
    if (!/^\d{4}$/.test(cleanPin)) {
      setForgotError('Please enter your 4-digit Security PIN (e.g. 0429)');
      return;
    }

    if (forgotNewPassword.length < 8) {
      setForgotError('New password must be at least 8 characters long');
      return;
    }

    if (forgotNewPassword !== forgotConfirmPassword) {
      setForgotError('Passwords do not match. Please check and try again.');
      return;
    }

    setForgotLoading(true);
    try {
      const data = await api.forgotPasswordResetWithPin({
        identifier: ident,
        securityPin: cleanPin,
        newPassword: forgotNewPassword
      });
      setForgotSuccess(data.message || 'Password reset successfully with your 4-digit Security PIN!');
      setForgotStep(3);
    } catch (err) {
      setForgotError(err.message || 'Failed to reset password. Please check your 4-digit PIN.');
    } finally {
      setForgotLoading(false);
    }
  };

  const handleSendOtp = async (e) => {
    if (e) e.preventDefault();
    setForgotError('');
    setForgotSuccess('');
    const ident = forgotIdentifier.trim();
    if (!ident) {
      setForgotError('Please enter your registered Trader ID, Email, or Mobile Number');
      return;
    }

    setForgotLoading(true);
    try {
      const data = await api.forgotPasswordSendOtp({ identifier: ident });
      setMaskedDestination(data.destination || 'your registered contact');
      if (data.devOtp) {
        setDevOtpHint(data.devOtp);
      }
      setForgotSuccess(data.message || 'Verification code dispatched!');
      setForgotStep(2);
      setResendCooldown(600);
    } catch (err) {
      setForgotError(err.message || 'Failed to send OTP code. Verify your Trader ID, Email, or Mobile.');
    } finally {
      setForgotLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0 || forgotLoading) return;
    setForgotError('');
    setForgotSuccess('');

    setForgotLoading(true);
    try {
      const data = await api.forgotPasswordSendOtp({ identifier: forgotIdentifier.trim() });
      if (data.devOtp) {
        setDevOtpHint(data.devOtp);
      }
      setForgotSuccess('New verification code dispatched!');
      setResendCooldown(600);
    } catch (err) {
      setForgotError(err.message || 'Failed to resend code');
    } finally {
      setForgotLoading(false);
    }
  };

  const handleVerifyAndResetPassword = async (e) => {
    if (e) e.preventDefault();
    setForgotError('');
    setForgotSuccess('');

    const cleanOtp = forgotOtp.trim();
    if (cleanOtp.length !== 6) {
      setForgotError('Please enter the 6-digit verification code');
      return;
    }

    if (forgotNewPassword.length < 8) {
      setForgotError('New password must be at least 8 characters long');
      return;
    }

    if (forgotNewPassword !== forgotConfirmPassword) {
      setForgotError('Passwords do not match. Please re-enter carefully.');
      return;
    }

    setForgotLoading(true);
    try {
      const verifyData = await api.forgotPasswordVerifyOtp({
        identifier: forgotIdentifier.trim(),
        otp: cleanOtp
      });

      const resetPayload = {
        resetToken: verifyData.resetToken,
        newPassword: forgotNewPassword
      };
      if (forgotSecurityPin.trim()) {
        resetPayload.securityPin = forgotSecurityPin.trim();
      }
      const resetData = await api.forgotPasswordReset(resetPayload);

      setForgotSuccess(resetData.message || 'Password reset successfully!');
      setForgotStep(3);
    } catch (err) {
      setForgotError(err.message || 'Verification failed. Check your OTP code and try again.');
    } finally {
      setForgotLoading(false);
    }
  };

  const handleReturnFromForgotToLogin = () => {
    if (forgotStep === 3 && forgotIdentifier.trim()) {
      setLoginId(forgotIdentifier.trim());
    }
    setLoginPassword('');
    setForgotError('');
    setForgotSuccess('');
    setMode('login');
  };

  return (
    <div className="auth-split-root">
      <div className="auth-split-frame">
        {/* Left 45% Atmospheric Artwork Panel (+ Compact Mobile Banner) */}
        <AuthArtworkPanel
          activeTheme={activeTheme}
          onToggleTheme={handleToggleTheme}
          onNavigate={onNavigate}
        />

        {/* Right 55% Form Area */}
        <main className="auth-form-panel">
        {/* Desktop Top Navigation */}
        <div className="auth-right-topbar">
          {onNavigate ? (
            <a href="/" onClick={handleHomeClick} className="auth-home-link">
              <ArrowLeft size={16} />
              <span>Home</span>
            </a>
          ) : (
            <span />
          )}

          <button
            type="button"
            className="auth-theme-toggle-btn"
            onClick={handleToggleTheme}
            title={activeTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            aria-label="Toggle color theme"
          >
            {activeTheme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
        </div>

        <div className="auth-form-center">
          <div className="auth-form-shell">
            {/* ==================== LOGIN MODE ==================== */}
            {mode === 'login' && (
              <>
                <header className="auth-form-header">
                  <h1 className="auth-form-title">Welcome back</h1>
                  <p className="auth-form-subtitle">
                    New to TradeJourn?{' '}
                    <button
                      type="button"
                      className="auth-inline-link"
                      onClick={() => switchAuthMode('register')}
                    >
                      Sign up
                    </button>
                  </p>
                </header>

                {(error || authNotice) && (
                  <div className="auth-feedback-banner error" role="alert">
                    <AlertTriangle size={16} />
                    <span>{error || authNotice}</span>
                  </div>
                )}

                <form onSubmit={handleLoginSubmit} className="auth-form-body" noValidate>
                  {/* Field 1: Trader ID or Email */}
                  <div className="auth-field">
                    <label htmlFor="auth-login-id" className="auth-field-label">
                      Trader ID or Email
                    </label>
                    <div className={`auth-input-wrap ${loginErrors.loginId ? 'has-error' : ''}`}>
                      <AtSign size={17} className="auth-input-icon-left" aria-hidden="true" />
                      <input
                        id="auth-login-id"
                        type="text"
                        value={loginId}
                        onChange={(e) => {
                          setLoginId(e.target.value);
                          if (loginErrors.loginId) setLoginErrors((p) => ({ ...p, loginId: '' }));
                        }}
                        placeholder="Enter your trader ID or email"
                        autoComplete="username"
                        className="auth-input has-left-icon"
                        aria-invalid={Boolean(loginErrors.loginId)}
                      />
                    </div>
                    {loginErrors.loginId && <p className="auth-field-error">{loginErrors.loginId}</p>}
                  </div>

                  {/* Field 2: Password */}
                  <div className="auth-field">
                    <label htmlFor="auth-login-password" className="auth-field-label">
                      Password
                    </label>
                    <div className={`auth-input-wrap ${loginErrors.loginPassword ? 'has-error' : ''}`}>
                      <Lock size={17} className="auth-input-icon-left" aria-hidden="true" />
                      <input
                        id="auth-login-password"
                        type={showLoginPassword ? 'text' : 'password'}
                        value={loginPassword}
                        onChange={(e) => {
                          setLoginPassword(e.target.value);
                          if (loginErrors.loginPassword) setLoginErrors((p) => ({ ...p, loginPassword: '' }));
                        }}
                        placeholder="Enter your password"
                        autoComplete="current-password"
                        className="auth-input has-left-icon has-right-icon"
                        aria-invalid={Boolean(loginErrors.loginPassword)}
                      />
                      <button
                        type="button"
                        className="auth-input-toggle-btn"
                        onClick={() => setShowLoginPassword((prev) => !prev)}
                        onMouseDown={(e) => e.preventDefault()}
                        aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                      >
                        {showLoginPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                    </div>
                    {loginErrors.loginPassword && (
                      <p className="auth-field-error">{loginErrors.loginPassword}</p>
                    )}
                  </div>

                  {/* Remember Me & Forgot Password */}
                  <div className="auth-login-meta-row">
                    <label className="auth-checkbox-row" htmlFor="auth-remember-me">
                      <input
                        id="auth-remember-me"
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="auth-checkbox-native"
                      />
                      <span className={`auth-checkbox-box ${rememberMe ? 'checked' : ''}`} aria-hidden="true">
                        {rememberMe && <Check size={12} strokeWidth={3} />}
                      </span>
                      <span className="auth-checkbox-text">Remember me</span>
                    </label>

                    <button
                      type="button"
                      className="auth-inline-link"
                      onClick={openForgotPassword}
                    >
                      Forgot password?
                    </button>
                  </div>

                  {/* Primary Log in CTA */}
                  <button
                    type="submit"
                    className="auth-primary-btn"
                    disabled={loading || demoLoading || authCooldown > 0}
                  >
                    {loading ? (
                      <>
                        <span className="auth-spinner" />
                        <span>Logging in...</span>
                      </>
                    ) : authCooldown > 0 ? (
                      <span>Please wait {authCooldown}s...</span>
                    ) : (
                      <>
                        <span>Log in</span>
                        <ArrowRight size={17} />
                      </>
                    )}
                  </button>
                </form>

                {/* Thin "or" Divider */}
                <div className="auth-divider" role="separator">
                  <span className="auth-divider-line" />
                  <span className="auth-divider-text">or</span>
                  <span className="auth-divider-line" />
                </div>

                {/* Outlined Demo Access Button */}
                <button
                  type="button"
                  className="auth-demo-btn"
                  onClick={handleQuickDemo}
                  disabled={loading || demoLoading}
                >
                  {demoLoading ? (
                    <>
                      <span className="auth-spinner emerald" />
                      <span>Launching demo...</span>
                    </>
                  ) : (
                    <>
                      <CirclePlay size={18} className="auth-demo-icon" aria-hidden="true" />
                      <span className="auth-demo-label">Try the demo</span>
                      <span className="auth-demo-handle">@protrader</span>
                    </>
                  )}
                </button>
              </>
            )}

            {/* ==================== SIGNUP MODE (2 STEPS) ==================== */}
            {mode === 'register' && (
              <>
                <header className="auth-form-header compact">
                  <h1 className="auth-form-title">
                    {signupStep === 1 ? 'Create your account' : 'Set up your login'}
                  </h1>
                  <p className="auth-form-subtitle">
                    Already registered?{' '}
                    <button
                      type="button"
                      className="auth-inline-link"
                      onClick={() => switchAuthMode('login')}
                    >
                      Log in
                    </button>
                  </p>
                </header>

                {/* Compact Horizontal Step Progress Indicator */}
                <nav className="auth-stepper" aria-label="Registration steps">
                  <button
                    type="button"
                    className={`auth-step-item ${signupStep === 1 ? 'active' : 'completed'}`}
                    onClick={() => {
                      setError('');
                      setSignupStep(1);
                    }}
                  >
                    <span className="auth-step-badge" aria-hidden="true">
                      {signupStep === 2 ? <Check size={12} strokeWidth={3} /> : '1'}
                    </span>
                    <span className="auth-step-meta">
                      <span className="auth-step-kicker">STEP 1</span>
                      <span className="auth-step-label">Your Profile</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    className={`auth-step-item ${signupStep === 2 ? 'active' : 'upcoming'}`}
                    onClick={() => {
                      if (signupStep === 1) handleContinueToStep2();
                    }}
                  >
                    <span className="auth-step-badge" aria-hidden="true">
                      2
                    </span>
                    <span className="auth-step-meta">
                      <span className="auth-step-kicker">STEP 2</span>
                      <span className="auth-step-label">Account Security</span>
                    </span>
                  </button>
                </nav>

                {(error || authNotice) && (
                  <div className="auth-feedback-banner error" role="alert">
                    <AlertTriangle size={16} />
                    <span>{error || authNotice}</span>
                  </div>
                )}

                <form onSubmit={handleRegisterSubmit} className="auth-form-body" noValidate>
                  {/* STEP 1 — YOUR PROFILE */}
                  {signupStep === 1 && (
                    <>
                      {/* Row 1: First Name & Last Name */}
                      <div className="auth-grid-2">
                        <div className="auth-field">
                          <label htmlFor="auth-first-name" className="auth-field-label">
                            First Name
                          </label>
                          <div className={`auth-input-wrap ${step1Errors.firstName ? 'has-error' : ''}`}>
                            <input
                              ref={firstNameRef}
                              id="auth-first-name"
                              type="text"
                              value={firstName}
                              onChange={(e) => {
                                setFirstName(e.target.value);
                                if (step1Errors.firstName) {
                                  setStep1Errors((p) => ({ ...p, firstName: '' }));
                                }
                              }}
                              onBlur={handleNameBlur}
                              placeholder="First name"
                              autoComplete="given-name"
                              className="auth-input"
                              aria-invalid={Boolean(step1Errors.firstName)}
                            />
                          </div>
                          {step1Errors.firstName && (
                            <p className="auth-field-error">{step1Errors.firstName}</p>
                          )}
                        </div>

                        <div className="auth-field">
                          <label htmlFor="auth-last-name" className="auth-field-label">
                            Last Name
                          </label>
                          <div className={`auth-input-wrap ${step1Errors.lastName ? 'has-error' : ''}`}>
                            <input
                              ref={lastNameRef}
                              id="auth-last-name"
                              type="text"
                              value={lastName}
                              onChange={(e) => setLastName(e.target.value)}
                              onBlur={handleNameBlur}
                              placeholder="Last name"
                              autoComplete="family-name"
                              className="auth-input"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Row 2: Email Address */}
                      <div className="auth-field">
                        <label htmlFor="auth-reg-email" className="auth-field-label">
                          Email Address
                        </label>
                        <div className={`auth-input-wrap ${step1Errors.email ? 'has-error' : ''}`}>
                          <Mail size={17} className="auth-input-icon-left" aria-hidden="true" />
                          <input
                            ref={emailRef}
                            id="auth-reg-email"
                            type="email"
                            value={regEmail}
                            onChange={(e) => {
                              setRegEmail(e.target.value);
                              if (step1Errors.email) {
                                setStep1Errors((p) => ({ ...p, email: '' }));
                              }
                            }}
                            placeholder="trader@example.com"
                            autoComplete="email"
                            className="auth-input has-left-icon"
                            aria-invalid={Boolean(step1Errors.email)}
                          />
                        </div>
                        {step1Errors.email && (
                          <p className="auth-field-error">{step1Errors.email}</p>
                        )}
                      </div>

                      {/* Row 3: Mobile Number (Optional) */}
                      <div className="auth-field">
                        <div className="auth-field-label-row">
                          <label htmlFor="auth-reg-phone" className="auth-field-label">
                            Mobile Number
                          </label>
                          <span className="auth-optional-tag">Optional</span>
                        </div>
                        <div className={`auth-input-wrap ${step1Errors.phone ? 'has-error' : ''}`}>
                          <Phone size={17} className="auth-input-icon-left" aria-hidden="true" />
                          <input
                            ref={phoneRef}
                            id="auth-reg-phone"
                            type="tel"
                            value={regPhone}
                            onChange={(e) => {
                              setRegPhone(e.target.value);
                              if (step1Errors.phone) {
                                setStep1Errors((p) => ({ ...p, phone: '' }));
                              }
                            }}
                            placeholder="+1 (555) 000-0000"
                            autoComplete="tel"
                            className="auth-input has-left-icon"
                            aria-invalid={Boolean(step1Errors.phone)}
                          />
                        </div>
                        {step1Errors.phone && (
                          <p className="auth-field-error">{step1Errors.phone}</p>
                        )}
                      </div>

                      {/* Row 4: Date of Birth & Trading Experience */}
                      <div className="auth-grid-2">
                        <div className="auth-field">
                          <label htmlFor="auth-reg-dob" className="auth-field-label">
                            Date of Birth
                          </label>
                          <div className={`auth-input-wrap ${step1Errors.dob ? 'has-error' : ''}`}>
                            <Calendar size={17} className="auth-input-icon-left" aria-hidden="true" />
                            <input
                              ref={dobRef}
                              id="auth-reg-dob"
                              type="date"
                              max={todayIso}
                              value={regDob}
                              onChange={(e) => {
                                setRegDob(e.target.value);
                                if (step1Errors.dob) {
                                  setStep1Errors((p) => ({ ...p, dob: '' }));
                                }
                              }}
                              className="auth-input has-left-icon auth-date-input"
                              aria-invalid={Boolean(step1Errors.dob)}
                            />
                          </div>
                          {step1Errors.dob && (
                            <p className="auth-field-error">{step1Errors.dob}</p>
                          )}
                        </div>

                        <div className="auth-field">
                          <label htmlFor="auth-reg-experience" className="auth-field-label">
                            Trading Experience
                          </label>
                          <div className="auth-input-wrap">
                            <select
                              id="auth-reg-experience"
                              value={regExperience}
                              onChange={(e) => setRegExperience(e.target.value)}
                              className="auth-input auth-select-input has-right-icon"
                            >
                              {EXPERIENCE_TIERS.map((tier) => (
                                <option key={tier.id} value={tier.id}>
                                  {tier.title}
                                </option>
                              ))}
                            </select>
                            <ChevronDown size={16} className="auth-select-chevron" aria-hidden="true" />
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        className="auth-primary-btn"
                        onClick={handleContinueToStep2}
                      >
                        <span>Continue</span>
                        <ArrowRight size={17} />
                      </button>
                    </>
                  )}

                  {/* STEP 2 — ACCOUNT SECURITY */}
                  {signupStep === 2 && (
                    <>
                      {/* Field 1: Unique Trader ID */}
                      <div className="auth-field">
                        <div className="auth-field-label-row">
                          <label htmlFor="auth-reg-userid" className="auth-field-label">
                            Unique Trader ID
                          </label>
                          {regUserId && (
                            <span className={`auth-status-tag ${isHandleValid ? 'valid' : 'invalid'}`}>
                              {isHandleValid ? 'Valid handle' : '3-24 chars (a-z, 0-9, _)'}
                            </span>
                          )}
                        </div>
                        <div className={`auth-input-wrap ${step2Errors.userId ? 'has-error' : ''}`}>
                          <AtSign size={17} className="auth-input-icon-left" aria-hidden="true" />
                          <input
                            ref={userIdRef}
                            id="auth-reg-userid"
                            type="text"
                            value={regUserId}
                            onChange={handleUserIdChange}
                            placeholder="@protrader"
                            autoComplete="username"
                            className="auth-input has-left-icon"
                            aria-invalid={Boolean(step2Errors.userId)}
                          />
                        </div>
                        {step2Errors.userId && (
                          <p className="auth-field-error">{step2Errors.userId}</p>
                        )}
                      </div>

                      {/* Field 2: Password + Strength Meter */}
                      <div className="auth-field">
                        <div className="auth-field-label-row">
                          <label htmlFor="auth-reg-password" className="auth-field-label">
                            Password
                          </label>
                          {regPassword && (
                            <span className={`auth-strength-tag ${passwordStrength.tone}`}>
                              {passwordStrength.label}
                            </span>
                          )}
                        </div>
                        <div className={`auth-input-wrap ${step2Errors.password ? 'has-error' : ''}`}>
                          <Lock size={17} className="auth-input-icon-left" aria-hidden="true" />
                          <input
                            ref={regPasswordRef}
                            id="auth-reg-password"
                            type={showRegPassword ? 'text' : 'password'}
                            value={regPassword}
                            onChange={(e) => {
                              setRegPassword(e.target.value);
                              if (step2Errors.password) {
                                setStep2Errors((p) => ({ ...p, password: '' }));
                              }
                            }}
                            placeholder="Create a password (min. 8 characters)"
                            autoComplete="new-password"
                            className="auth-input has-left-icon has-right-icon"
                            aria-invalid={Boolean(step2Errors.password)}
                          />
                          <button
                            type="button"
                            className="auth-input-toggle-btn"
                            onClick={() => setShowRegPassword((prev) => !prev)}
                            onMouseDown={(e) => e.preventDefault()}
                            aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                          >
                            {showRegPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                          </button>
                        </div>

                        {/* Password Strength Bar & Requirements */}
                        <div className="auth-password-meter" aria-hidden="true">
                          {[1, 2, 3, 4].map((segment) => (
                            <span
                              key={segment}
                              className={`auth-meter-bar ${
                                passwordStrength.level >= segment ? `active ${passwordStrength.tone}` : ''
                              }`}
                            />
                          ))}
                        </div>
                        <p className="auth-field-hint">
                          At least 8 characters. Mix uppercase, numbers, and symbols for stronger security.
                        </p>
                        {step2Errors.password && (
                          <p className="auth-field-error">{step2Errors.password}</p>
                        )}
                      </div>

                      {/* Field 3: 4-Digit Security PIN */}
                      <div className="auth-field">
                        <div className="auth-field-label-row">
                          <label htmlFor="auth-reg-pin" className="auth-field-label">
                            4-Digit Security PIN
                          </label>
                          <span className="auth-optional-tag">For password recovery</span>
                        </div>
                        <div className={`auth-input-wrap ${step2Errors.securityPin ? 'has-error' : ''}`}>
                          <KeyRound size={17} className="auth-input-icon-left" aria-hidden="true" />
                          <input
                            ref={regPinRef}
                            id="auth-reg-pin"
                            type={showRegPin ? 'text' : 'password'}
                            maxLength={4}
                            inputMode="numeric"
                            pattern="[0-9]{4}"
                            value={regSecurityPin}
                            onChange={(e) => {
                              setRegSecurityPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                              if (step2Errors.securityPin) {
                                setStep2Errors((p) => ({ ...p, securityPin: '' }));
                              }
                            }}
                            placeholder="••••"
                            autoComplete="off"
                            className="auth-input auth-pin-input has-left-icon has-right-icon"
                            aria-invalid={Boolean(step2Errors.securityPin)}
                          />
                          <button
                            type="button"
                            className="auth-input-toggle-btn"
                            onClick={() => setShowRegPin((prev) => !prev)}
                            onMouseDown={(e) => e.preventDefault()}
                            aria-label={showRegPin ? 'Hide security PIN' : 'Show security PIN'}
                          >
                            {showRegPin ? <EyeOff size={17} /> : <Eye size={17} />}
                          </button>
                        </div>
                        {step2Errors.securityPin && (
                          <p className="auth-field-error">{step2Errors.securityPin}</p>
                        )}
                      </div>

                      {/* Terms & Conditions Consent */}
                      <div className="auth-terms-check-block">
                        <label className="auth-checkbox-row" htmlFor="auth-agree-terms">
                          <input
                            id="auth-agree-terms"
                            type="checkbox"
                            checked={agreeTerms}
                            onChange={(e) => {
                              setAgreeTerms(e.target.checked);
                              if (step2Errors.agreeTerms) {
                                setStep2Errors((p) => ({ ...p, agreeTerms: '' }));
                              }
                            }}
                            className="auth-checkbox-native"
                          />
                          <span className={`auth-checkbox-box ${agreeTerms ? 'checked' : ''}`} aria-hidden="true">
                            {agreeTerms && <Check size={12} strokeWidth={3} />}
                          </span>
                          <span className="auth-checkbox-text">
                            I agree to the{' '}
                            <button
                              type="button"
                              className="auth-inline-link"
                              onClick={(e) => {
                                e.preventDefault();
                                setShowTermsModal(true);
                              }}
                            >
                              Terms &amp; Conditions
                            </button>
                          </span>
                        </label>
                        {step2Errors.agreeTerms && (
                          <p className="auth-field-error">{step2Errors.agreeTerms}</p>
                        )}
                      </div>

                      {/* Step 2 Bottom Actions: Back + Create Account */}
                      <div className="auth-step2-actions">
                        <button
                          type="button"
                          className="auth-secondary-btn"
                          onClick={() => {
                            setError('');
                            setSignupStep(1);
                          }}
                          disabled={loading}
                        >
                          <ArrowLeft size={16} />
                          <span>Back</span>
                        </button>

                        <button
                          type="submit"
                          className="auth-primary-btn"
                          disabled={loading || demoLoading || authCooldown > 0 || !isStep2Ready}
                        >
                          {loading ? (
                            <>
                              <span className="auth-spinner" />
                              <span>Creating account...</span>
                            </>
                          ) : authCooldown > 0 ? (
                            <span>Wait {authCooldown}s...</span>
                          ) : (
                            <>
                              <span>Create account</span>
                              <ArrowRight size={17} />
                            </>
                          )}
                        </button>
                      </div>
                    </>
                  )}
                </form>
              </>
            )}

            {/* ==================== FORGOT PASSWORD MODE (INLINE SPLIT-SCREEN) ==================== */}
            {mode === 'forgot' && (
              <div className="auth-forgot-section">
                <header className="auth-form-header">
                  <h1 className="auth-form-title">Forgot password?</h1>
                  <p className="auth-form-subtitle">
                    Enter your trader ID or email to start account recovery.
                  </p>
                </header>

                {/* Method Switcher (PIN vs OTP) */}
                {forgotStep !== 3 && (
                  <div className="auth-recovery-tabs" role="tablist" aria-label="Recovery method">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={forgotRecoveryMethod === 'pin'}
                      className={`auth-recovery-tab ${forgotRecoveryMethod === 'pin' ? 'active' : ''}`}
                      onClick={() => {
                        setForgotRecoveryMethod('pin');
                        setForgotStep(1);
                        setForgotError('');
                        setForgotSuccess('');
                      }}
                    >
                      <ShieldCheck size={15} />
                      <span>4-Digit PIN (Instant)</span>
                    </button>

                    <button
                      type="button"
                      role="tab"
                      aria-selected={forgotRecoveryMethod === 'otp'}
                      className={`auth-recovery-tab ${forgotRecoveryMethod === 'otp' ? 'active' : ''}`}
                      onClick={() => {
                        setForgotRecoveryMethod('otp');
                        setForgotStep(1);
                        setForgotError('');
                        setForgotSuccess('');
                      }}
                    >
                      <Mail size={15} />
                      <span>OTP Verification</span>
                    </button>
                  </div>
                )}

                {forgotError && (
                  <div className="auth-feedback-banner error" role="alert">
                    <AlertTriangle size={16} />
                    <span>{forgotError}</span>
                  </div>
                )}

                {forgotSuccess && forgotStep !== 3 && (
                  <div className="auth-feedback-banner success" role="status">
                    <CheckCircle2 size={16} />
                    <span>{forgotSuccess}</span>
                  </div>
                )}

                {/* Method 1: Instant Reset with 4-Digit Security PIN */}
                {forgotRecoveryMethod === 'pin' && forgotStep === 1 && (
                  <form onSubmit={handleResetWithPin} className="auth-form-body" noValidate>
                    <div className="auth-field">
                      <label htmlFor="auth-forgot-ident-pin" className="auth-field-label">
                        Trader ID, Email, or Mobile
                      </label>
                      <div className="auth-input-wrap">
                        <AtSign size={17} className="auth-input-icon-left" aria-hidden="true" />
                        <input
                          id="auth-forgot-ident-pin"
                          type="text"
                          required
                          placeholder="Enter your trader ID, email, or mobile"
                          value={forgotIdentifier}
                          onChange={(e) => setForgotIdentifier(e.target.value)}
                          className="auth-input has-left-icon"
                          autoFocus
                        />
                      </div>
                    </div>

                    <div className="auth-field">
                      <label htmlFor="auth-forgot-pin" className="auth-field-label">
                        4-Digit Security PIN
                      </label>
                      <div className="auth-input-wrap">
                        <KeyRound size={17} className="auth-input-icon-left" aria-hidden="true" />
                        <input
                          id="auth-forgot-pin"
                          type={showForgotPin ? 'text' : 'password'}
                          required
                          maxLength={4}
                          pattern="[0-9]{4}"
                          inputMode="numeric"
                          placeholder="••••"
                          value={forgotSecurityPin}
                          onChange={(e) =>
                            setForgotSecurityPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                          }
                          className="auth-input auth-pin-input has-left-icon has-right-icon"
                        />
                        <button
                          type="button"
                          className="auth-input-toggle-btn"
                          onClick={() => setShowForgotPin((p) => !p)}
                          onMouseDown={(e) => e.preventDefault()}
                          aria-label={showForgotPin ? 'Hide security PIN' : 'Show security PIN'}
                        >
                          {showForgotPin ? <EyeOff size={17} /> : <Eye size={17} />}
                        </button>
                      </div>
                    </div>

                    <div className="auth-field">
                      <label htmlFor="auth-forgot-newpass-pin" className="auth-field-label">
                        New Password
                      </label>
                      <div className="auth-input-wrap">
                        <Lock size={17} className="auth-input-icon-left" aria-hidden="true" />
                        <input
                          id="auth-forgot-newpass-pin"
                          type={showForgotNewPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          placeholder="At least 8 characters"
                          value={forgotNewPassword}
                          onChange={(e) => setForgotNewPassword(e.target.value)}
                          className="auth-input has-left-icon has-right-icon"
                          autoComplete="new-password"
                        />
                        <button
                          type="button"
                          className="auth-input-toggle-btn"
                          onClick={() => setShowForgotNewPassword((p) => !p)}
                          onMouseDown={(e) => e.preventDefault()}
                          aria-label={showForgotNewPassword ? 'Hide password' : 'Show password'}
                        >
                          {showForgotNewPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                        </button>
                      </div>
                    </div>

                    <div className="auth-field">
                      <label htmlFor="auth-forgot-confirmpass-pin" className="auth-field-label">
                        Confirm New Password
                      </label>
                      <div className="auth-input-wrap">
                        <Lock size={17} className="auth-input-icon-left" aria-hidden="true" />
                        <input
                          id="auth-forgot-confirmpass-pin"
                          type={showForgotNewPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          placeholder="Re-enter new password"
                          value={forgotConfirmPassword}
                          onChange={(e) => setForgotConfirmPassword(e.target.value)}
                          className="auth-input has-left-icon"
                          autoComplete="new-password"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      className="auth-primary-btn"
                      disabled={
                        forgotLoading ||
                        !forgotIdentifier.trim() ||
                        forgotSecurityPin.length !== 4 ||
                        forgotNewPassword.length < 8
                      }
                    >
                      {forgotLoading ? (
                        <>
                          <span className="auth-spinner" />
                          <span>Verifying PIN...</span>
                        </>
                      ) : (
                        <>
                          <span>Reset password</span>
                          <ArrowRight size={17} />
                        </>
                      )}
                    </button>
                  </form>
                )}

                {/* Method 2, Step 1: Enter Identifier for OTP */}
                {forgotRecoveryMethod === 'otp' && forgotStep === 1 && (
                  <form onSubmit={handleSendOtp} className="auth-form-body" noValidate>
                    <div className="auth-field">
                      <label htmlFor="auth-forgot-ident-otp" className="auth-field-label">
                        Trader ID, Email, or Mobile
                      </label>
                      <div className="auth-input-wrap">
                        <AtSign size={17} className="auth-input-icon-left" aria-hidden="true" />
                        <input
                          id="auth-forgot-ident-otp"
                          type="text"
                          required
                          placeholder="Enter your trader ID, email, or mobile"
                          value={forgotIdentifier}
                          onChange={(e) => setForgotIdentifier(e.target.value)}
                          className="auth-input has-left-icon"
                          autoFocus
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      className="auth-primary-btn"
                      disabled={forgotLoading || !forgotIdentifier.trim()}
                    >
                      {forgotLoading ? (
                        <>
                          <span className="auth-spinner" />
                          <span>Sending verification code...</span>
                        </>
                      ) : (
                        <>
                          <span>Send verification OTP</span>
                          <ArrowRight size={17} />
                        </>
                      )}
                    </button>
                  </form>
                )}

                {/* Method 2, Step 2: Verify OTP & Set New Password */}
                {forgotStep === 2 && (
                  <form onSubmit={handleVerifyAndResetPassword} className="auth-form-body" noValidate>
                    <p className="auth-field-hint" style={{ marginTop: 0 }}>
                      Code dispatched to <strong>{maskedDestination}</strong>.
                    </p>

                    {devOtpHint && (
                      <div className="otp-dev-helper-box">
                        <div className="otp-dev-helper-badge">Dev Preview</div>
                        <div className="otp-dev-helper-code">
                          OTP: <strong>{devOtpHint}</strong>
                        </div>
                        <button
                          type="button"
                          className="otp-autofill-btn"
                          onClick={() => setForgotOtp(devOtpHint)}
                        >
                          Auto-fill
                        </button>
                      </div>
                    )}

                    <div className="auth-field">
                      <label htmlFor="auth-forgot-otp-input" className="auth-field-label">
                        6-Digit Verification Code
                      </label>
                      <input
                        id="auth-forgot-otp-input"
                        type="text"
                        required
                        maxLength={6}
                        pattern="[0-9]{6}"
                        inputMode="numeric"
                        placeholder="••••••"
                        value={forgotOtp}
                        onChange={(e) => setForgotOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        className="auth-input otp-digit-input"
                        autoFocus
                      />
                    </div>

                    <div className="auth-field">
                      <div className="auth-field-label-row">
                        <label htmlFor="auth-forgot-otp-pin" className="auth-field-label">
                          4-Digit Security PIN
                        </label>
                        <span className="auth-optional-tag">If configured on account</span>
                      </div>
                      <div className="auth-input-wrap">
                        <KeyRound size={17} className="auth-input-icon-left" aria-hidden="true" />
                        <input
                          id="auth-forgot-otp-pin"
                          type={showForgotPin ? 'text' : 'password'}
                          maxLength={4}
                          pattern="[0-9]{4}"
                          inputMode="numeric"
                          placeholder="••••"
                          value={forgotSecurityPin}
                          onChange={(e) =>
                            setForgotSecurityPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                          }
                          className="auth-input auth-pin-input has-left-icon has-right-icon"
                        />
                        <button
                          type="button"
                          className="auth-input-toggle-btn"
                          onClick={() => setShowForgotPin((p) => !p)}
                          onMouseDown={(e) => e.preventDefault()}
                          aria-label={showForgotPin ? 'Hide security PIN' : 'Show security PIN'}
                        >
                          {showForgotPin ? <EyeOff size={17} /> : <Eye size={17} />}
                        </button>
                      </div>
                    </div>

                    <div className="auth-field">
                      <label htmlFor="auth-forgot-newpass-otp" className="auth-field-label">
                        New Password
                      </label>
                      <div className="auth-input-wrap">
                        <Lock size={17} className="auth-input-icon-left" aria-hidden="true" />
                        <input
                          id="auth-forgot-newpass-otp"
                          type={showForgotNewPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          placeholder="At least 8 characters"
                          value={forgotNewPassword}
                          onChange={(e) => setForgotNewPassword(e.target.value)}
                          className="auth-input has-left-icon has-right-icon"
                          autoComplete="new-password"
                        />
                        <button
                          type="button"
                          className="auth-input-toggle-btn"
                          onClick={() => setShowForgotNewPassword((p) => !p)}
                          onMouseDown={(e) => e.preventDefault()}
                          aria-label={showForgotNewPassword ? 'Hide password' : 'Show password'}
                        >
                          {showForgotNewPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                        </button>
                      </div>
                    </div>

                    <div className="auth-field">
                      <label htmlFor="auth-forgot-confirmpass-otp" className="auth-field-label">
                        Confirm New Password
                      </label>
                      <div className="auth-input-wrap">
                        <Lock size={17} className="auth-input-icon-left" aria-hidden="true" />
                        <input
                          id="auth-forgot-confirmpass-otp"
                          type={showForgotNewPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          placeholder="Re-enter new password"
                          value={forgotConfirmPassword}
                          onChange={(e) => setForgotConfirmPassword(e.target.value)}
                          className="auth-input has-left-icon"
                          autoComplete="new-password"
                        />
                      </div>
                    </div>

                    <div className="auth-otp-actions-row">
                      <button
                        type="button"
                        className="auth-inline-link with-icon"
                        onClick={() => setForgotStep(1)}
                      >
                        <ArrowLeft size={14} />
                        <span>Change identifier</span>
                      </button>

                      {resendCooldown > 0 ? (
                        <span className="auth-cooldown-text">
                          Resend in {Math.floor(resendCooldown / 60)}:
                          {(resendCooldown % 60).toString().padStart(2, '0')}
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="auth-inline-link with-icon"
                          onClick={handleResendOtp}
                          disabled={forgotLoading}
                        >
                          <RefreshCw size={14} className={forgotLoading ? 'spin-icon' : ''} />
                          <span>Resend OTP</span>
                        </button>
                      )}
                    </div>

                    <button
                      type="submit"
                      className="auth-primary-btn"
                      disabled={
                        forgotLoading || forgotOtp.length !== 6 || forgotNewPassword.length < 8
                      }
                    >
                      {forgotLoading ? (
                        <>
                          <span className="auth-spinner" />
                          <span>Verifying &amp; resetting...</span>
                        </>
                      ) : (
                        <>
                          <ShieldCheck size={17} />
                          <span>Reset password</span>
                        </>
                      )}
                    </button>
                  </form>
                )}

                {/* Step 3: Password Reset Complete */}
                {forgotStep === 3 && (
                  <div className="auth-forgot-success-card">
                    <div className="forgot-success-icon-badge">
                      <CheckCircle2 size={36} strokeWidth={2.2} />
                    </div>
                    <h2 className="forgot-success-heading">Password Reset Complete</h2>
                    <p className="auth-forgot-success-copy">
                      Your password has been updated securely. You can now log into TradeJourn with your new credentials.
                    </p>
                    <button
                      type="button"
                      className="auth-primary-btn"
                      onClick={handleReturnFromForgotToLogin}
                    >
                      <span>Back to login</span>
                      <ArrowRight size={17} />
                    </button>
                  </div>
                )}

                {forgotStep !== 3 && (
                  <div className="auth-forgot-footer-back">
                    <button
                      type="button"
                      className="auth-inline-link with-icon"
                      onClick={handleReturnFromForgotToLogin}
                    >
                      <ArrowLeft size={15} />
                      <span>Back to login</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </main>
      </div>

      {/* Comprehensive Terms & Conditions Modal (Preserved 13 Sections) */}
      {showTermsModal && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="terms-modal-heading"
          onClick={() => setShowTermsModal(false)}
        >
          <div className="terms-modal-wrapper" onClick={(e) => e.stopPropagation()}>
            {/* Header */}
            <div className="terms-header-box">
              <div className="terms-header-info">
                <div className="terms-kicker-row">
                  <ShieldCheck size={15} />
                  <span>LEGAL &amp; TRADING DISCLOSURES</span>
                </div>
                <h3 id="terms-modal-heading" className="terms-modal-title">
                  Terms and Conditions
                </h3>
                <div className="terms-meta-row">
                  <span className="terms-meta-tag">Effective Date: October 18, 2026</span>
                  <span className="terms-meta-tag">Last Updated: October 18, 2026</span>
                  <span className="terms-meta-tag">Platform: TradeJourn</span>
                  <span className="terms-meta-tag">Contact: support.tradejourn@gmail.com</span>
                </div>
              </div>
              <button
                type="button"
                className="terms-close-btn"
                onClick={() => setShowTermsModal(false)}
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            {/* Scrollable Body with All 13 Sections */}
            <div className="terms-scroll-body">
              {/* Section 1 */}
              <div className="terms-section-block">
                <div className="terms-section-header">
                  <div className="terms-section-num">1</div>
                  <h4 className="terms-section-heading">Acceptance of Terms</h4>
                </div>
                <ol className="terms-points-list">
                  <li>By accessing, registering for, or using this website, you agree to these Terms and Conditions.</li>
                  <li>If you do not agree with any part of these terms, you must stop using the website.</li>
                  <li>These terms apply to all users, including visitors, registered users, free-plan users, and paid subscribers.</li>
                  <li>You confirm that you have the legal capacity to enter into a binding agreement under the laws applicable to you.</li>
                  <li>If you use the website on behalf of an organization, you confirm that you have the authority to bind that organization to these terms.</li>
                </ol>
              </div>

              {/* Section 2 */}
              <div className="terms-section-block">
                <div className="terms-section-header">
                  <div className="terms-section-num">2</div>
                  <h4 className="terms-section-heading">Purpose of the Platform</h4>
                </div>
                <ol className="terms-points-list">
                  <li>The website provides tools for recording, organizing, reviewing, and analyzing trading activities.</li>
                  <li>Features may include trade journals, trading statistics, performance analytics, risk-reward calculations, chart screenshots, trading notes, trading psychology tracking, and historical trade reviews.</li>
                  <li>Additional features may include AI-assisted analysis, trading reports, chart integrations, replay functionality, or third-party integrations.</li>
                  <li>Features may vary depending on the user&apos;s subscription plan, region, or technical availability.</li>
                  <li>The website is intended to support trading discipline, recordkeeping, and self-evaluation.</li>
                </ol>
              </div>

              {/* Section 3 */}
              <div className="terms-section-block">
                <div className="terms-section-header">
                  <div className="terms-section-num">3</div>
                  <h4 className="terms-section-heading">No Financial or Investment Advice</h4>
                </div>
                <ol className="terms-points-list">
                  <li>The website is a trading recordkeeping and analytical tool and is not intended to provide personalized investment advice.</li>
                  <li>Information, statistics, reports, AI-generated insights, and educational materials available on the platform are provided for informational and educational purposes only.</li>
                  <li>Nothing on the website constitutes a recommendation to buy, sell, hold, or trade any financial instrument.</li>
                  <li>The platform does not guarantee that any trading strategy, setup, indicator, analysis, or trading method will be profitable.</li>
                  <li>Users are solely responsible for their trading decisions and should independently evaluate their financial circumstances and risk tolerance.</li>
                  <li>Users should consult an appropriately qualified and authorized financial professional when professional investment advice is required.</li>
                  <li>The platform must not be used as a substitute for professional financial, legal, tax, or investment advice.</li>
                  <li>If any service offered by the platform constitutes regulated financial or investment advice in a relevant jurisdiction, it will be offered only as permitted by applicable law and subject to any required authorization or registration.</li>
                </ol>
              </div>

              {/* Section 4 */}
              <div className="terms-section-block">
                <div className="terms-section-header">
                  <div className="terms-section-num">4</div>
                  <h4 className="terms-section-heading">Trading Risk Disclaimer</h4>
                </div>
                <ol className="terms-points-list">
                  <li>Trading in forex, commodities, stocks, cryptocurrencies, derivatives, futures, and other financial instruments involves risk.</li>
                  <li>Leveraged trading and margin trading can result in substantial losses, including the loss of all or more than the amount initially committed, depending on the instrument and applicable arrangements.</li>
                  <li>Historical trading performance does not guarantee future results.</li>
                  <li>Win rates, profit factors, drawdowns, risk-reward ratios, and other statistics are not guarantees of future profitability.</li>
                  <li>Any backtesting, simulation, paper trading, or replay results may differ significantly from actual live-market results.</li>
                  <li>Users acknowledge that market conditions can change rapidly and that slippage, spreads, liquidity, execution delays, and broker restrictions may affect trading outcomes.</li>
                  <li>The platform is not responsible for losses arising from trading decisions made using information or calculations displayed on the website, to the extent permitted by applicable law.</li>
                </ol>
              </div>

              {/* Section 5 */}
              <div className="terms-section-block">
                <div className="terms-section-header">
                  <div className="terms-section-num">5</div>
                  <h4 className="terms-section-heading">User Accounts and Registration</h4>
                </div>
                <ol className="terms-points-list">
                  <li>Users must provide accurate, current, and complete information when creating an account.</li>
                  <li>Users must keep their account information updated.</li>
                  <li>Users must not impersonate another person or create an account using false information.</li>
                  <li>Users are responsible for maintaining the confidentiality of their passwords and authentication credentials.</li>
                  <li>Users must promptly notify the website operator if they suspect unauthorized access to their account.</li>
                  <li>Users must not share, sell, rent, or transfer their accounts without written permission.</li>
                  <li>The website operator may restrict or suspend accounts where there is reasonable evidence of fraud, unauthorized access, abuse, or violation of these terms.</li>
                  <li>Users must not create multiple accounts to abuse promotions, free trials, referral benefits, or subscription restrictions.</li>
                </ol>
              </div>

              {/* Section 6 */}
              <div className="terms-section-block">
                <div className="terms-section-header">
                  <div className="terms-section-num">6</div>
                  <h4 className="terms-section-heading">Age and Legal Eligibility</h4>
                </div>
                <ol className="terms-points-list">
                  <li>Users must meet the minimum age and legal-capacity requirements applicable in their jurisdiction.</li>
                  <li>Where applicable law requires parental or guardian consent for certain online services, users must satisfy those requirements.</li>
                  <li>The website must not be used by anyone who is legally prohibited from accessing the service.</li>
                  <li>Users are responsible for ensuring that their use of the website complies with the laws applicable to them.</li>
                </ol>
              </div>

              {/* Section 7 */}
              <div className="terms-section-block">
                <div className="terms-section-header">
                  <div className="terms-section-num">7</div>
                  <h4 className="terms-section-heading">User-Submitted Content and Trading Records</h4>
                </div>
                <ol className="terms-points-list">
                  <li>Users may be able to upload or enter trade records, screenshots, charts, notes, strategies, journal entries, and other content.</li>
                  <li>Users retain ownership of their original content, subject to any rights they grant to the platform under these terms.</li>
                  <li>Users confirm that they own or have permission to upload, store, and use the content they submit.</li>
                  <li>Users must not upload content that infringes copyright, trademarks, privacy rights, or other third-party rights.</li>
                  <li>Users must not upload illegal, fraudulent, threatening, abusive, or malicious content.</li>
                  <li>Users are responsible for the accuracy and completeness of their trading records.</li>
                  <li>Users should avoid uploading broker passwords, API secrets, payment credentials, identity documents, or other sensitive information unless the platform expressly supports the relevant data securely.</li>
                  <li>The platform may remove or restrict content where reasonably necessary to comply with law, protect users, or enforce these terms.</li>
                </ol>
              </div>

              {/* Section 8 */}
              <div className="terms-section-block">
                <div className="terms-section-header">
                  <div className="terms-section-num">8</div>
                  <h4 className="terms-section-heading">Ownership and License to User Content</h4>
                </div>
                <ol className="terms-points-list">
                  <li>Users grant the platform a limited, non-exclusive license to host, store, reproduce, process, and display submitted content as reasonably necessary to operate the services requested by the user.</li>
                  <li>This license includes processing content to generate user-requested statistics, reports, analytics, and other platform features.</li>
                  <li>The license continues only for as long as reasonably necessary to provide the service, comply with legal obligations, resolve disputes, or enforce legitimate rights.</li>
                  <li>The platform will handle personal data according to its Privacy Policy and applicable law.</li>
                  <li>User content will not be publicly displayed or used for unrelated promotional purposes without an appropriate legal basis or permission where required.</li>
                  <li>Users must not assume that content entered into a journal is automatically public or automatically private in every circumstance; the platform&apos;s actual sharing settings and Privacy Policy govern its handling.</li>
                </ol>
              </div>

              {/* Section 9 */}
              <div className="terms-section-block">
                <div className="terms-section-header">
                  <div className="terms-section-num">9</div>
                  <h4 className="terms-section-heading">AI-Generated Analysis and Automated Calculations</h4>
                </div>
                <ol className="terms-points-list">
                  <li>The platform may use artificial intelligence, algorithms, statistical models, or automated calculations to analyze trading records and generate insights.</li>
                  <li>AI-generated outputs may contain errors, omissions, inaccurate assumptions, or incomplete interpretations.</li>
                  <li>Automated calculations may be affected by incorrect inputs, missing data, rounding, time-zone differences, or technical issues.</li>
                  <li>AI-generated suggestions are informational only and must not be treated as guaranteed trading signals or personalized investment recommendations.</li>
                  <li>Users should independently verify important calculations, trading records, and analytical outputs.</li>
                  <li>The platform does not guarantee the accuracy, completeness, reliability, or suitability of AI-generated content.</li>
                  <li>Users must not rely exclusively on AI-generated analysis when making financial decisions.</li>
                </ol>
              </div>

              {/* Section 10 */}
              <div className="terms-section-block">
                <div className="terms-section-header">
                  <div className="terms-section-num">10</div>
                  <h4 className="terms-section-heading">Third-Party Services and Integrations</h4>
                </div>
                <ol className="terms-points-list">
                  <li>The website may integrate with third-party services such as TradingView, brokers, market-data providers, cloud-storage services, authentication providers, or payment processors.</li>
                  <li>Third-party services may have separate terms, privacy policies, subscription fees, and usage restrictions.</li>
                  <li>The platform does not control the availability, accuracy, security, or operation of independent third-party services.</li>
                  <li>Users are responsible for reviewing the applicable third-party terms before connecting an external account.</li>
                  <li>Users must not share third-party credentials with the platform unless a supported integration explicitly requires and securely handles the relevant authorization.</li>
                  <li>Unless expressly disclosed, the platform does not execute trades, hold customer funds, or act as a broker or custodian.</li>
                  <li>Integration availability may change without notice where permitted by law.</li>
                  <li>Use of third-party names, trademarks, or logos does not necessarily imply sponsorship, endorsement, or affiliation.</li>
                </ol>
              </div>

              {/* Section 11 */}
              <div className="terms-section-block">
                <div className="terms-section-header">
                  <div className="terms-section-num">11</div>
                  <h4 className="terms-section-heading">Market Data and Chart Information</h4>
                </div>
                <ol className="terms-points-list">
                  <li>Any market prices, charts, historical data, indicators, or financial information displayed on the website may be delayed, incomplete, estimated, or supplied by third parties.</li>
                  <li>The website does not guarantee real-time data availability unless expressly stated for a particular feature.</li>
                  <li>Data displayed by the platform may differ from prices or records shown by a broker or exchange.</li>
                  <li>Users must verify prices, contract specifications, trading sessions, and execution details with their relevant broker or data provider.</li>
                  <li>Chart screenshots and historical chart replays may not represent actual executable market prices or live trading conditions.</li>
                  <li>Users must not rely on the website as the sole source for time-sensitive trading decisions.</li>
                </ol>
              </div>

              {/* Section 12 */}
              <div className="terms-section-block">
                <div className="terms-section-header">
                  <div className="terms-section-num">12</div>
                  <h4 className="terms-section-heading">Acceptable Use</h4>
                </div>
                <p className="terms-subnote">Users agree not to:</p>
                <ol className="terms-points-list">
                  <li>Use the website for illegal activities, fraud, scams, or unauthorized financial services.</li>
                  <li>Hack, disrupt, overload, or interfere with the website, its servers, or other users.</li>
                  <li>Attempt to bypass authentication, access controls, subscription restrictions, or security measures.</li>
                  <li>Introduce malware, viruses, malicious code, or harmful scripts.</li>
                  <li>Scrape, copy, extract, or harvest platform data through unauthorized automated means.</li>
                  <li>Reverse engineer, decompile, or attempt to obtain source code except where applicable law expressly permits it.</li>
                  <li>Use the platform to infringe another person&apos;s intellectual property or privacy rights.</li>
                  <li>Resell, redistribute, or commercially exploit platform services without written permission.</li>
                  <li>Manipulate analytics, fabricate performance data, or misrepresent generated reports as independently verified results.</li>
                  <li>Use the platform to distribute spam, deceptive advertisements, or unauthorized promotional material.</li>
                </ol>
              </div>

              {/* Section 13 */}
              <div className="terms-section-block">
                <div className="terms-section-header">
                  <div className="terms-section-num">13</div>
                  <h4 className="terms-section-heading">Intellectual Property Rights</h4>
                </div>
                <ol className="terms-points-list">
                  <li>The website&apos;s software, source code, design, layout, branding, logos, original text, graphics, and proprietary features are owned by or licensed to the website operator.</li>
                  <li>These materials are protected by applicable intellectual property laws.</li>
                  <li>Users receive a limited, revocable, non-exclusive, non-transferable right to use the website for its intended purpose.</li>
                  <li>Users must not copy, reproduce, modify, distribute, publish, or commercially exploit protected platform materials without authorization.</li>
                  <li>Nothing in these terms transfers ownership of the platform&apos;s intellectual property to users.</li>
                </ol>
              </div>
            </div>

            {/* Footer Actions */}
            <div className="terms-modal-footer-box">
              <button
                type="button"
                className="terms-dismiss-btn"
                onClick={() => setShowTermsModal(false)}
              >
                Close
              </button>
              <button
                type="button"
                className="auth-primary-btn terms-accept-btn"
                onClick={() => {
                  setAgreeTerms(true);
                  setStep2Errors((prev) => ({ ...prev, agreeTerms: '' }));
                  setShowTermsModal(false);
                }}
              >
                I Understand &amp; Agree to Terms
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
