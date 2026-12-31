import React, { useState, useEffect, useRef } from 'react';
import { X, Settings, Check, User, Calendar, Mail, Phone, AtSign, Sparkles, Sliders, ShieldCheck, ExternalLink, Camera, Upload, Trash2, Loader2, KeyRound, Lock, Monitor, Smartphone, LogOut, RefreshCw, AlertTriangle, Pencil } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCurrency } from '../context/CurrencyContext';
import { api } from '../services/api';
import { uploadAvatarImage } from '../utils/imageHelper';
import { MAJOR_CURRENCIES } from '../utils/currencyHelper';

const formatDisplayDob = (rawDob) => {
  if (!rawDob) return 'Not set';
  const clean = String(rawDob).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return String(rawDob);
  const [y, m, d] = clean.split('-').map(Number);
  const parsed = new Date(y, m - 1, d);
  if (Number.isNaN(parsed.getTime())) return clean;
  return parsed.toLocaleDateString('en-US', { day: '2-digit', month: 'short', year: 'numeric' });
};

const detectClientSessionMeta = () => {
  const ua = typeof navigator !== 'undefined' ? String(navigator.userAgent || '') : '';
  let device = 'Desktop / Browser';
  if (/android/i.test(ua)) device = 'Android Device';
  else if (/iphone|ipad|ipod/i.test(ua)) device = 'iPhone / iPad';
  else if (/macintosh|mac os x/i.test(ua)) device = 'Mac';
  else if (/windows/i.test(ua)) device = 'Windows PC';
  else if (/linux/i.test(ua)) device = 'Linux PC';

  let browser = 'Web Browser';
  if (/edg(?:a|ios)?\//i.test(ua)) browser = 'Microsoft Edge';
  else if (/opr\//i.test(ua) || /opera/i.test(ua)) browser = 'Opera';
  else if (/samsungbrowser/i.test(ua)) browser = 'Samsung Internet';
  else if (/firefox|fxios/i.test(ua)) browser = 'Firefox';
  else if (/chrome|crios/i.test(ua)) browser = 'Chrome';
  else if (/safari/i.test(ua)) browser = 'Safari';

  return { device, browser };
};

export const SettingsModal = ({ isOpen = false, onClose, isPage = false, onClearData }) => {
  const { user, updateUserSettings, changeSecurityPin, changePassword, logout, logoutAll, deleteAccount } = useAuth();
  const isDemoProfile = user?.role === 'demo' || user?.isDemo || user?.email === 'protrader@tradejourn.com';
  const isPrimaryAdmin = user?.userId === '@sumansingh9458';
  const hasLocalPassword = user?.hasLocalPassword !== false;
  const [sessions, setSessions] = useState([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsError, setSessionsError] = useState('');
  const [revokingSessionId, setRevokingSessionId] = useState('');
  const [currentPin, setCurrentPin] = useState('');
  const [pinCurrentPassword, setPinCurrentPassword] = useState('');
  const [pinReauthOtp, setPinReauthOtp] = useState('');
  const [pinOtpSending, setPinOtpSending] = useState(false);
  const [pinOtpNotice, setPinOtpNotice] = useState('');
  const [pinSaving, setPinSaving] = useState(false);
  const [pinSaved, setPinSaved] = useState(false);
  const [pinError, setPinError] = useState('');
  const [pwCurrentPassword, setPwCurrentPassword] = useState('');
  const [pwNewPassword, setPwNewPassword] = useState('');
  const [pwConfirmPassword, setPwConfirmPassword] = useState('');
  const [pwReauthOtp, setPwReauthOtp] = useState('');
  const [pwOtpSending, setPwOtpSending] = useState(false);
  const [pwOtpNotice, setPwOtpNotice] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwSaved, setPwSaved] = useState(false);
  const [pwError, setPwError] = useState('');
  const [confirmLogoutAll, setConfirmLogoutAll] = useState(false);
  const [signingOutAll, setSigningOutAll] = useState(false);
  const [signingOutCurrent, setSigningOutCurrent] = useState(false);
  const [showDeleteAccount, setShowDeleteAccount] = useState(false);
  const [deletePin, setDeletePin] = useState('');
  const [deleteReason, setDeleteReason] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const formatSessionTime = (iso, isCurrent = false) => {
    if (isCurrent) return 'Active now';
    if (!iso) return 'Recently active';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'Active';
    const diffMs = Date.now() - d.getTime();
    if (diffMs >= 0 && diffMs < 60000) return 'Active just now';
    if (diffMs >= 60000 && diffMs < 3600000) return `Active ${Math.floor(diffMs / 60000)}m ago`;
    return `Active ${d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`;
  };

  const loadLoginSessions = async () => {
    const localMeta = detectClientSessionMeta();
    if (isDemoProfile) {
      setSessions([
        {
          sessionId: 'demo-current',
          device: localMeta.device,
          browser: `${localMeta.browser} (Demo)`,
          ipMasked: 'Shared Demo',
          lastActiveAt: new Date().toISOString(),
          isCurrent: true
        }
      ]);
      setSessionsError('');
      setSessionsLoading(false);
      return;
    }
    setSessionsLoading(true);
    setSessionsError('');
    try {
      const res = await api.getLoginSessions();
      if (Array.isArray(res?.sessions)) {
        setSessions(res.sessions);
      } else {
        setSessions([]);
      }
    } catch (err) {
      setSessionsError(err?.message || 'Unable to load active login sessions');
    } finally {
      setSessionsLoading(false);
    }
  };

  const handleRevokeSession = async (sessionId) => {
    if (!sessionId || isDemoProfile) return;
    setRevokingSessionId(sessionId);
    setSessionsError('');
    try {
      const res = await api.revokeLoginSession(sessionId);
      if (Array.isArray(res?.sessions)) {
        setSessions(res.sessions);
      } else {
        setSessions(prev => prev.filter(s => s.sessionId !== sessionId));
      }
    } catch (err) {
      setSessionsError(err?.message || 'Failed to revoke login session');
    } finally {
      setRevokingSessionId('');
    }
  };

  const handleSendPinOtp = async () => {
    if (pinOtpSending || isDemoProfile) return;
    setPinError('');
    setPinOtpNotice('');
    setPinOtpSending(true);
    try {
      const res = await api.sendReauthOtp();
      setPinOtpNotice(res?.message || 'Verification code sent.');
    } catch (err) {
      setPinError(err?.message || 'Failed to send verification code.');
    } finally {
      setPinOtpSending(false);
    }
  };

  const handleSavePin = async () => {
    setPinError('');
    setPinSaved(false);
    if (isDemoProfile) {
      setPinError('Demo account cannot modify its Security PIN.');
      return;
    }
    if (!securityPin || securityPin === '••••') {
      setPinError('Enter a new 4-digit PIN before saving.');
      return;
    }
    if (!/^\d{4}$/.test(securityPin)) {
      setPinError('Security PIN must be exactly 4 numeric digits.');
      return;
    }
    if (user?.hasSecurityPin && !/^\d{4}$/.test(currentPin.trim())) {
      setPinError('Please enter your current 4-digit PIN.');
      return;
    }
    if (hasLocalPassword && !pinCurrentPassword) {
      setPinError('Please enter your current account password to verify your identity.');
      return;
    }
    if (!hasLocalPassword && !/^\d{6}$/.test(pinReauthOtp.trim())) {
      setPinError('Please request and enter the 6-digit verification code.');
      return;
    }

    setPinSaving(true);
    try {
      await api.reauthenticate(
        hasLocalPassword
          ? { currentPassword: pinCurrentPassword }
          : { otp: pinReauthOtp.trim() }
      );
      await changeSecurityPin({
        currentPin: user?.hasSecurityPin ? currentPin.trim() : undefined,
        newPin: securityPin.trim()
      });
      setSecurityPin('••••');
      setCurrentPin('');
      setPinCurrentPassword('');
      setPinReauthOtp('');
      setPinOtpNotice('');
      setPinSaved(true);
      setTimeout(() => setPinSaved(false), 3000);
    } catch (err) {
      setPinError(err?.message || 'Failed to update Security PIN');
    } finally {
      setPinSaving(false);
    }
  };

  const handleSendPasswordOtp = async () => {
    if (pwOtpSending || isDemoProfile) return;
    setPwError('');
    setPwOtpNotice('');
    setPwOtpSending(true);
    try {
      const res = await api.sendReauthOtp();
      setPwOtpNotice(res?.message || 'Verification code sent.');
    } catch (err) {
      setPwError(err?.message || 'Failed to send verification code.');
    } finally {
      setPwOtpSending(false);
    }
  };

  const handleChangePassword = async () => {
    setPwError('');
    setPwSaved(false);
    if (isDemoProfile) {
      setPwError('Demo account cannot change password.');
      return;
    }
    if (hasLocalPassword && !pwCurrentPassword) {
      setPwError('Please enter your current password.');
      return;
    }
    if (!hasLocalPassword && !/^\d{6}$/.test(pwReauthOtp.trim())) {
      setPwError('Please request and enter the 6-digit verification code.');
      return;
    }
    if (!pwNewPassword || pwNewPassword.trim().length < 8) {
      setPwError('New password must be at least 8 characters long.');
      return;
    }
    if (pwNewPassword.trim() !== pwConfirmPassword.trim()) {
      setPwError('New passwords do not match.');
      return;
    }

    setPwSaving(true);
    try {
      await api.reauthenticate(
        hasLocalPassword
          ? { currentPassword: pwCurrentPassword }
          : { otp: pwReauthOtp.trim() }
      );
      await changePassword({
        currentPassword: hasLocalPassword ? pwCurrentPassword : '',
        newPassword: pwNewPassword.trim()
      });
      setPwCurrentPassword('');
      setPwNewPassword('');
      setPwConfirmPassword('');
      setPwReauthOtp('');
      setPwOtpNotice('');
      setPwSaved(true);
      if (!isPage && onClose) onClose();
    } catch (err) {
      setPwError(err?.message || 'Failed to update password');
    } finally {
      setPwSaving(false);
    }
  };

  const handleLogoutCurrent = async () => {
    if (signingOutCurrent) return;
    setSigningOutCurrent(true);
    try {
      await logout();
    } finally {
      setSigningOutCurrent(false);
    }
  };

  const handleLogoutAllSessions = async () => {
    if (signingOutAll) return;
    if (!confirmLogoutAll) {
      setConfirmLogoutAll(true);
      return;
    }
    setSigningOutAll(true);
    try {
      if (logoutAll) {
        await logoutAll();
      } else {
        await logout();
      }
    } finally {
      setSigningOutAll(false);
      setConfirmLogoutAll(false);
    }
  };

  const handleTriggerClearData = () => {
    if (!isPage && onClose) onClose();
    if (onClearData) onClearData();
  };

  const handleConfirmDeleteAccount = async () => {
    if (deletingAccount || isDemoProfile || isPrimaryAdmin) return;
    setDeleteError('');

    if (!user?.hasSecurityPin) {
      setDeleteError('Please configure your 4-digit Security PIN above first.');
      return;
    }

    const cleanPin = String(deletePin || '').trim();
    if (!/^\d{4}$/.test(cleanPin)) {
      setDeleteError('Your 4-digit Security PIN is mandatory to delete your account.');
      return;
    }

    setDeletingAccount(true);
    try {
      await deleteAccount({
        securityPin: cleanPin,
        reason: deleteReason.trim()
      });
      if (!isPage && onClose) onClose();
    } catch (err) {
      setDeleteError(err?.message || 'Failed to delete account. Check your 4-digit PIN.');
    } finally {
      setDeletingAccount(false);
    }
  };
  const { currency: globalCurrency, setCurrency: setGlobalCurrency } = useCurrency();
  const isAdmin = user?.role === 'admin';

  // Profile Fields
  const [name, setName] = useState('');
  const [userId, setUserId] = useState('');
  const [dob, setDob] = useState('');
  const [email, setEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [securityPin, setSecurityPin] = useState('');
  const [tradingExperience, setTradingExperience] = useState('Intermediate');
  const [avatar, setAvatar] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoSuccess, setPhotoSuccess] = useState(false);
  const [isAvatarPreviewOpen, setIsAvatarPreviewOpen] = useState(false);
  const fileInputRef = useRef(null);

  // Trading & System Settings
  const [currency, setCurrency] = useState('USD');
  const [riskPerTrade, setRiskPerTrade] = useState(1);
  const [defaultInstrument, setDefaultInstrument] = useState('EURUSD');
  const [aiProvider, setAiProvider] = useState('gemini');
  const [geminiApiKey, setGeminiApiKey] = useState('');
  const [aiApiKey, setAiApiKey] = useState('');
  const [aiModel, setAiModel] = useState('gemini-3.8-flash');

  const [activeTab, setActiveTab] = useState('profile'); // 'profile' | 'trading' | 'ai'
  const [isProfileEditing, setIsProfileEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Sync state whenever modal opens or user data changes
  useEffect(() => {
    if (user) {
      setName(user.name || '');
      setUserId(user.userId || '');
      setDob(user.dob || '');
      setEmail(user.email || '');
      setPhoneNumber(user.phoneNumber || '');
      setSecurityPin(user.hasSecurityPin ? '••••' : '');
      setTradingExperience(user.tradingExperience || 'Intermediate');
      setAvatar(user.avatar || '');
      setCurrency(globalCurrency || user.settings?.currency || 'USD');
      setRiskPerTrade(user.settings?.riskPerTrade ?? 1);
      setDefaultInstrument(user.settings?.defaultInstrument || 'EURUSD');
      setAiProvider(user.settings?.aiProvider || 'gemini');
      setGeminiApiKey('');
      setAiApiKey('');
      setAiModel(user.settings?.aiModel || 'gemini-3.8-flash');
      setIsProfileEditing(false);
      setErrorMsg('');
      setPhotoSuccess(false);
      setIsAvatarPreviewOpen(false);
      setShowDeleteAccount(false);
      setDeletePin('');
      setDeleteReason('');
      setDeleteError('');
      setCurrentPin('');
      setPinCurrentPassword('');
      setPinReauthOtp('');
      setPinOtpNotice('');
      setPinError('');
      setPwCurrentPassword('');
      setPwNewPassword('');
      setPwConfirmPassword('');
      setPwReauthOtp('');
      setPwOtpNotice('');
      setPwError('');
    }
  }, [user, isOpen]);

  const handleStartProfileEdit = () => {
    if (user) {
      setName(user.name || '');
      setUserId(user.userId || '');
      setDob(user.dob || '');
      setEmail(user.email || '');
      setPhoneNumber(user.phoneNumber || '');
      setTradingExperience(user.tradingExperience || 'Intermediate');
    }
    setErrorMsg('');
    setIsProfileEditing(true);
  };

  const handleCancelProfileEdit = () => {
    if (user) {
      setName(user.name || '');
      setUserId(user.userId || '');
      setDob(user.dob || '');
      setEmail(user.email || '');
      setPhoneNumber(user.phoneNumber || '');
      setTradingExperience(user.tradingExperience || 'Intermediate');
    }
    setErrorMsg('');
    setIsProfileEditing(false);
  };

  useEffect(() => {
    if (!isAvatarPreviewOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setIsAvatarPreviewOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isAvatarPreviewOpen]);

  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    setErrorMsg('');
    try {
      const finalAvatarUrl = await uploadAvatarImage(file);
      setAvatar(finalAvatarUrl);
      await updateUserSettings({ avatar: finalAvatarUrl });
      setPhotoSuccess(true);
      setTimeout(() => setPhotoSuccess(false), 2500);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to upload photo');
    } finally {
      setUploadingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemovePhoto = async () => {
    setUploadingPhoto(true);
    setErrorMsg('');
    try {
      setAvatar('');
      await updateUserSettings({ avatar: '' });
      setPhotoSuccess(true);
      setTimeout(() => setPhotoSuccess(false), 2500);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to remove photo');
    } finally {
      setUploadingPhoto(false);
    }
  };

  if (!isPage && !isOpen) return null;

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg('');

    try {
      const updatedSettings = {
        currency,
        riskPerTrade: Number(riskPerTrade),
        defaultInstrument
      };

      if (isAdmin) {
        updatedSettings.aiProvider = aiProvider;
        updatedSettings.aiModel = aiModel;
        if (geminiApiKey.trim()) {
          updatedSettings.geminiApiKey = geminiApiKey.trim();
        }
        if (aiApiKey.trim()) {
          updatedSettings.aiApiKey = aiApiKey.trim();
        }
      }

      const updatePayload = {
        name: name.trim(),
        userId: userId.trim(),
        dob: dob.trim(),
        email: email.trim(),
        phoneNumber: phoneNumber.trim(),
        tradingExperience,
        avatar,
        settings: updatedSettings
      };

      const updatedUser = await updateUserSettings(updatePayload);
      setGeminiApiKey('');
      setAiApiKey('');
      setSecurityPin(updatedUser?.hasSecurityPin || user?.hasSecurityPin ? '••••' : '');
      if (updatedUser?.hasSecurityPin) {
        const userKey = user?._id || user?.id || user?.userId || 'current_user';
        localStorage.setItem(`tradejourn_pin_set_${userKey}`, 'true');
      }

      setGlobalCurrency(currency);
      setIsProfileEditing(false);
      setSaved(true);
      setTimeout(() => {
        setSaved(false);
        if (!isPage && onClose) onClose();
      }, isPage ? 2000 : 1000);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to update settings');
    } finally {
      setSaving(false);
    }
  };

  const settingsCardInner = (
    <>
      <div className={isPage ? 'panel-header' : 'modal-header'} style={{ paddingBottom: '14px', borderBottom: '1px solid var(--border-subtle)', marginBottom: isPage ? '12px' : undefined }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div className="settings-header-badge">
            <Settings size={18} />
          </div>
          <div>
            <h3 style={{ margin: 0, fontSize: isPage ? '1.12rem' : '1.05rem', fontWeight: '600', letterSpacing: '-0.01em' }}>Trader Profile &amp; Account Settings</h3>
          </div>
        </div>
        {!isPage && onClose && (
          <button type="button" className="btn-close" onClick={onClose}><X size={20} /></button>
        )}
      </div>

      {/* Segmented Tab Navigation */}
      <div className="settings-tabs-track">
        <button
          type="button"
          onClick={() => setActiveTab('profile')}
          className={`settings-tab-btn ${activeTab === 'profile' ? 'active' : ''}`}
        >
          <User size={14} />
          <span>Profile & Identity</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('trading')}
          className={`settings-tab-btn ${activeTab === 'trading' ? 'active' : ''}`}
        >
          <Sliders size={14} />
          <span>Trading & Risk</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('ai')}
          className={`settings-tab-btn ${activeTab === 'ai' ? 'active' : ''}`}
        >
          <Sparkles size={14} />
          <span>AI Coach</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('security');
            setConfirmLogoutAll(false);
            loadLoginSessions();
          }}
          className={`settings-tab-btn ${activeTab === 'security' ? 'active' : ''}`}
        >
          <ShieldCheck size={14} />
          <span>Security</span>
        </button>
      </div>

      {errorMsg && (
        <div style={{ padding: '10px 14px', background: 'rgba(255, 77, 77, 0.15)', border: '1px solid rgba(255, 77, 77, 0.4)', borderRadius: 'var(--radius-sm)', color: '#ff7373', fontSize: '0.84rem', marginTop: '12px' }}>
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
        <div style={{ flex: 1, minHeight: 0, overflowY: isPage ? 'visible' : 'auto', display: 'flex', flexDirection: 'column', gap: '16px', padding: '16px 2px 4px 2px' }}>
          {/* TAB 1: Profile & Personal Details */}
          {activeTab === 'profile' && (
            <div style={{ display: 'grid', gap: '16px' }}>
              {/* Profile Photo Upload Card */}
              <div className="profile-photo-card" style={{
                display: 'flex',
                alignItems: 'center',
                gap: '16px',
                padding: '14px 16px',
                borderRadius: '12px',
                background: 'rgba(255, 255, 255, 0.03)',
                border: '1px solid var(--border-medium)',
                position: 'relative',
                flexWrap: 'wrap'
              }}>
                {/* Photo Preview Circle */}
                <div style={{ position: 'relative', flexShrink: 0 }}>
                  <div
                    role={avatar ? 'button' : undefined}
                    tabIndex={avatar ? 0 : undefined}
                    onClick={() => avatar && setIsAvatarPreviewOpen(true)}
                    onKeyDown={(e) => {
                      if (avatar && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault();
                        setIsAvatarPreviewOpen(true);
                      }
                    }}
                    title={avatar ? 'Click to view full photo' : undefined}
                    aria-label={avatar ? 'View full profile photo' : undefined}
                    className={`profile-avatar-circle ${avatar ? 'clickable' : ''}`}
                    style={{
                      width: '68px',
                      height: '68px',
                      borderRadius: '50%',
                      background: 'linear-gradient(135deg, rgba(2, 132, 199, 0.12), rgba(5, 150, 105, 0.12))',
                      border: '2px solid var(--border-medium)',
                      display: 'grid',
                      placeItems: 'center',
                      overflow: 'hidden',
                      boxShadow: '0 2px 10px rgba(15, 23, 42, 0.08)',
                      color: 'var(--text-primary)',
                      fontSize: '1.5rem',
                      fontWeight: '600',
                      cursor: avatar ? 'pointer' : 'default'
                    }}
                  >
                    {avatar ? (
                      <img
                        src={avatar}
                        alt={name || 'Trader Avatar'}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : name ? (
                      name.charAt(0).toUpperCase()
                    ) : (
                      <User size={30} />
                    )}
                  </div>

                  <button
                    type="button"
                    className="profile-avatar-camera-btn"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadingPhoto}
                    title="Choose photo from device"
                    aria-label="Choose photo"
                  >
                    <Camera size={13} strokeWidth={2.25} />
                  </button>
                </div>

                {/* Trader Name & Upload Action */}
                <div style={{ flex: 1, minWidth: '180px', display: 'flex', flexDirection: 'column', gap: '8px', justifyContent: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <h4 style={{ margin: 0, fontSize: '1.02rem', fontWeight: '600', color: 'var(--text-white)' }}>
                        {name || user?.name || user?.username || 'Trader'}
                      </h4>
                      {photoSuccess && (
                        <span style={{ fontSize: '0.72rem', color: 'var(--profit)', fontWeight: '500', display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <Check size={12} strokeWidth={2.5} /> Photo Updated!
                        </span>
                      )}
                    </div>
                    {!isProfileEditing && (
                      <button
                        type="button"
                        className="settings-sec-btn-outline profile-edit-toggle-btn"
                        onClick={handleStartProfileEdit}
                      >
                        <Pencil size={13} />
                        <span>Edit Profile</span>
                      </button>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <input
                      type="file"
                      ref={fileInputRef}
                      onChange={handlePhotoUpload}
                      accept="image/png, image/jpeg, image/jpg, image/webp"
                      style={{ display: 'none' }}
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploadingPhoto}
                      className="btn-secondary"
                      style={{
                        padding: '7px 14px',
                        fontSize: '0.78rem',
                        fontWeight: '500',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        borderRadius: '8px'
                      }}
                    >
                      {uploadingPhoto ? (
                        <>
                          <Loader2 size={13} className="spin" />
                          <span>Uploading...</span>
                        </>
                      ) : (
                        <>
                          <Upload size={13} color="#71717a" />
                          <span>{avatar ? 'Change Photo' : 'Upload Photo'}</span>
                        </>
                      )}
                    </button>

                    {avatar && (
                      <button
                        type="button"
                        onClick={handleRemovePhoto}
                        disabled={uploadingPhoto}
                        className="btn-ghost settings-remove-photo-btn"
                        title="Remove custom photo and use letter avatar"
                      >
                        <Trash2 size={13} />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {!isProfileEditing ? (
                <div className="profile-info-grid">
                  <div className="profile-info-item">
                    <span className="profile-info-label">
                      <User size={13} />
                      <span>Trader Full Name</span>
                    </span>
                    <span className="profile-info-value">{user?.name || name || 'Not set'}</span>
                  </div>

                  <div className="profile-info-item">
                    <span className="profile-info-label">
                      <AtSign size={13} />
                      <span>Trader Handle / User ID</span>
                    </span>
                    <span className="profile-info-value">{user?.userId || userId || 'Not set'}</span>
                  </div>

                  <div className="profile-info-item">
                    <span className="profile-info-label">
                      <Mail size={13} />
                      <span>Email Address</span>
                    </span>
                    <span className="profile-info-value">{user?.email || email || 'Not set'}</span>
                  </div>

                  <div className="profile-info-item">
                    <span className="profile-info-label">
                      <Phone size={13} />
                      <span>Mobile No.</span>
                    </span>
                    <span className="profile-info-value">{user?.phoneNumber || phoneNumber || 'Not added'}</span>
                  </div>

                  <div className="profile-info-item">
                    <span className="profile-info-label">
                      <Calendar size={13} />
                      <span>Date of Birth (DOB)</span>
                    </span>
                    <span className="profile-info-value">{formatDisplayDob(user?.dob || dob)}</span>
                  </div>

                  <div className="profile-info-item">
                    <span className="profile-info-label">
                      <ShieldCheck size={13} />
                      <span>Trading Experience Level</span>
                    </span>
                    <span className="profile-info-value">{user?.tradingExperience || tradingExperience || 'Intermediate'}</span>
                  </div>
                </div>
              ) : (
                <>
                  <div className="form-grid-2">
                    <label>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <User size={13} color="#64748b" />
                        <span>Trader Full Name</span>
                      </span>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={e => setName(e.target.value)}
                        placeholder="e.g. Suman Singh"
                      />
                    </label>

                    <label>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <AtSign size={13} color="#64748b" />
                        <span>Trader Handle / User ID</span>
                      </span>
                      <input
                        type="text"
                        required
                        value={userId}
                        onChange={e => setUserId(e.target.value)}
                        placeholder="@abc123"
                      />
                    </label>
                  </div>

                  <div className="form-grid-2">
                    <label>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Mail size={13} color="#64748b" />
                        <span>Email Address</span>
                      </span>
                      <input
                        type="email"
                        value={email}
                        onChange={e => setEmail(e.target.value)}
                        placeholder="trader@tradejourn.com"
                      />
                    </label>

                    <label>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Phone size={13} color="#64748b" />
                        <span>Mobile No. (Optional)</span>
                      </span>
                      <input
                        type="tel"
                        value={phoneNumber}
                        onChange={e => setPhoneNumber(e.target.value)}
                        placeholder="+91 12345 67890 (Optional)"
                      />
                    </label>
                  </div>

                  <div className="form-grid-2">
                    <label>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Calendar size={13} color="#64748b" />
                        <span>Date of Birth (DOB)</span>
                      </span>
                      <input
                        type="date"
                        value={dob}
                        onChange={e => setDob(e.target.value)}
                      />
                    </label>

                    <label>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <ShieldCheck size={13} color="#64748b" />
                        <span>Trading Experience Level</span>
                      </span>
                      <select
                        value={tradingExperience}
                        onChange={e => setTradingExperience(e.target.value)}
                      >
                        <option value="Beginner">Beginner (0 - 1 years, mastering risk & setups)</option>
                        <option value="Intermediate">Intermediate (1 - 3 years, prop challenge scaling)</option>
                        <option value="Expert">Expert (3+ years, funded capital management)</option>
                      </select>
                    </label>
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB 2: Trading & Risk Parameters */}
          {activeTab === 'trading' && (
            <div style={{ display: 'grid', gap: '14px' }}>
              <div className="form-grid-2">
                <label>
                  <span>Account Currency</span>
                  <select value={currency} onChange={e => setCurrency(e.target.value)}>
                    {MAJOR_CURRENCIES.map(c => (
                      <option key={c.code} value={c.code}>
                        {c.code} ({c.symbol}) — {c.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  <span>Default Risk % Per Trade</span>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    max="10"
                    value={riskPerTrade ?? ''}
                    onFocus={(e) => e.target.select()}
                    onChange={e => {
                      let val = e.target.value;
                      if (typeof val === 'string' && /^0[0-9]+/.test(val)) {
                        val = val.replace(/^0+/, '');
                      }
                      setRiskPerTrade(val);
                    }}
                  />
                </label>
              </div>

              <label>
                <span>Default / Primary Instrument</span>
                <input
                  type="text"
                  value={defaultInstrument}
                  onChange={e => setDefaultInstrument(e.target.value)}
                  placeholder="EURUSD, XAUUSD, BTCUSD..."
                />
              </label>
            </div>
          )}

          {/* TAB 3: AI Coach Settings */}
          {activeTab === 'ai' && (
            <div style={{ display: 'grid', gap: '14px' }}>
              {isAdmin && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: '500' }}>AI Provider:</span>
                      <button
                        type="button"
                        className={aiProvider === 'gemini' ? 'btn-primary' : 'btn-secondary'}
                        onClick={() => {
                          setAiProvider('gemini');
                          if (!aiModel.startsWith('gemini')) setAiModel('gemini-3.8-flash');
                        }}
                        style={{ fontSize: '0.78rem', padding: '4px 12px', borderRadius: 'var(--radius-pill)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                      >
                        <Sparkles size={12} /> Google Gemini (Free)
                      </button>
                      <button
                        type="button"
                        className={aiProvider === 'openai' ? 'btn-primary' : 'btn-secondary'}
                        onClick={() => {
                          setAiProvider('openai');
                          if (aiModel.startsWith('gemini')) setAiModel('gpt-4o-mini');
                        }}
                        style={{ fontSize: '0.78rem', padding: '4px 12px', borderRadius: 'var(--radius-pill)' }}
                      >
                        OpenAI (GPT-4o)
                      </button>
                    </div>

                    {aiProvider === 'gemini' && (
                      <a
                        href="https://aistudio.google.com/app/apikey"
                        target="_blank"
                        rel="noreferrer"
                        style={{ fontSize: '0.76rem', color: 'var(--accent-cyan)', fontWeight: 500, display: 'inline-flex', alignItems: 'center', gap: '4px', textDecoration: 'none' }}
                      >
                        Get Free Gemini Key <ExternalLink size={11} />
                      </a>
                    )}
                  </div>

                  <label>
                    <span>
                      {aiProvider === 'gemini' ? 'Google Gemini API Key (Global Admin Key)' : 'OpenAI API Key (Global Admin Key)'}
                      {((aiProvider === 'gemini' && user?.settings?.hasGeminiApiKey) || (aiProvider === 'openai' && user?.settings?.hasAiApiKey)) && (
                        <span style={{ marginLeft: '8px', color: 'var(--profit)', fontWeight: 500, fontSize: '0.74rem' }}>
                          Saved ({aiProvider === 'gemini' ? user.settings.geminiKeyMask : user.settings.aiKeyMask})
                        </span>
                      )}
                    </span>
                    <input
                      type="password"
                      autoComplete="new-password"
                      placeholder={
                        aiProvider === 'gemini'
                          ? (user?.settings?.hasGeminiApiKey ? 'Configured on server — enter a new key to replace' : 'AIzaSy... (Paste free Gemini key)')
                          : (user?.settings?.hasAiApiKey ? 'Configured on server — enter a new key to replace' : 'sk-proj-...')
                      }
                      value={aiProvider === 'gemini' ? geminiApiKey : aiApiKey}
                      onChange={e => aiProvider === 'gemini' ? setGeminiApiKey(e.target.value) : setAiApiKey(e.target.value)}
                    />
                  </label>
                </>
              )}

              {isAdmin ? (
                <label>
                  <span>Selected AI Model</span>
                  <select value={aiModel} onChange={e => setAiModel(e.target.value)}>
                    <option value="gemini-3.8-flash">⚡ gemini-3.8-flash (Latest Fast &amp; Free - Recommended)</option>
                    <option value="gemini-3.8-pro">🧠 gemini-3.8-pro (Deep Quantitative Reasoning)</option>
                    <option value="gemini-3.5-flash">⚡ gemini-3.5-flash (High Speed)</option>
                    <option value="gemini-2.0-flash">⚡ gemini-2.0-flash (Fast &amp; Multimodal)</option>
                    <option value="gemini-1.5-flash">🛡️ gemini-1.5-flash (Production Standard)</option>
                    <option value="gemini-1.5-pro">🧠 gemini-1.5-pro (Deep Quantitative)</option>
                    <option value="auto">🔄 Auto-Detect (Best Available for Engine)</option>
                    <option value="gpt-4o-mini">gpt-4o-mini (Faster, cost-effective)</option>
                    <option value="gpt-4o">gpt-4o (Deep hedge-fund reasoning)</option>
                  </select>
                </label>
              ) : (
                <div className="settings-ai-readonly-card">
                  <div className="settings-ai-readonly-header">
                    <span>Selected AI Model</span>
                    <span className="settings-ai-admin-badge">Managed by Admin</span>
                  </div>
                  <div className="settings-ai-readonly-value">
                    {user?.settings?.aiModel || aiModel}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: Security, Sessions & Data Controls */}
          {activeTab === 'security' && (
            <div className="settings-security-stack">
              {/* 1. Active Login Sessions */}
              <div className="settings-sec-card">
                <div className="settings-sec-header">
                  <div>
                    <h4 className="settings-sec-title">
                      <Monitor size={15} />
                      <span>Login Sessions</span>
                    </h4>
                    <p className="settings-sec-subtitle">
                      Review active devices signed into your account and revoke unfamiliar sessions.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="settings-sec-btn-outline"
                    onClick={loadLoginSessions}
                    disabled={sessionsLoading}
                  >
                    <RefreshCw size={13} className={sessionsLoading ? 'animate-spin' : ''} />
                    <span>{sessionsLoading ? 'Refreshing...' : 'Refresh'}</span>
                  </button>
                </div>

                {sessionsError && (
                  <div className="settings-sec-alert error">{sessionsError}</div>
                )}

                {sessionsLoading && sessions.length === 0 ? (
                  <div className="settings-session-empty">
                    <Loader2 size={15} className="animate-spin" />
                    <span>Checking active sessions...</span>
                  </div>
                ) : sessions.length === 0 ? (
                  <div className="settings-session-list">
                    <div className="settings-session-row">
                      <div className="settings-session-meta">
                        <div className="settings-session-icon">
                          <Monitor size={16} />
                        </div>
                        <div>
                          <div className="settings-session-name">
                            Current Browser Session
                            <span className="settings-session-badge">Current</span>
                          </div>
                          <div className="settings-session-sub">Active right now</div>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="settings-session-list">
                    {sessions.map((session) => {
                      const isMobileDevice = /iphone|ipad|android|mobile/i.test(session.device || '');
                      const SessionIcon = isMobileDevice ? Smartphone : Monitor;
                      return (
                        <div key={session.sessionId} className="settings-session-row">
                          <div className="settings-session-meta">
                            <div className="settings-session-icon">
                              <SessionIcon size={16} />
                            </div>
                            <div>
                              <div className="settings-session-name">
                                <span>{session.device || 'Desktop'} &bull; {session.browser || 'Browser'}</span>
                                {session.isCurrent && (
                                  <span className="settings-session-badge">Current</span>
                                )}
                              </div>
                              <div className="settings-session-sub">
                                {session.ipMasked && !/^(localhost|shared demo|protected)/i.test(session.ipMasked)
                                  ? `IP ${session.ipMasked}`
                                  : (session.ipMasked || 'Protected Network')} &bull; {formatSessionTime(session.lastActiveAt || session.createdAt, session.isCurrent)}
                              </div>
                            </div>
                          </div>
                          {!session.isCurrent && (
                            <button
                              type="button"
                              className="settings-sec-btn-warn"
                              onClick={() => handleRevokeSession(session.sessionId)}
                              disabled={revokingSessionId === session.sessionId}
                            >
                              {revokingSessionId === session.sessionId ? 'Revoking...' : 'Revoke'}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 2. Change Forgot Password PIN */}
              <div className="settings-sec-card">
                <div className="settings-sec-header">
                  <div>
                    <h4 className="settings-sec-title">
                      <KeyRound size={15} />
                      <span>Change Forgot Password PIN</span>
                    </h4>
                    <p className="settings-sec-subtitle">
                      Set or update the 4-digit recovery PIN used to reset your password from the login screen.
                    </p>
                  </div>
                  {user?.hasSecurityPin ? (
                    <span className="settings-pin-badge">
                      <Check size={11} strokeWidth={3} /> PIN Set (••••)
                    </span>
                  ) : (
                    <span className="settings-pin-badge unset">Not Set</span>
                  )}
                </div>

                {(!user?.hasSecurityPin || securityPin !== '••••') && !isDemoProfile && (
                  <div style={{ display: 'grid', gap: '8px', marginBottom: '10px' }}>
                    {user?.hasSecurityPin && (
                      <div className="settings-pin-row">
                        <div className="settings-pin-input-wrap">
                          <input
                            type="password"
                            maxLength={4}
                            inputMode="numeric"
                            pattern="[0-9]{4}"
                            value={currentPin}
                            onChange={(e) => {
                              setPinError('');
                              setPinSaved(false);
                              setCurrentPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                            }}
                            placeholder="Current 4-digit PIN"
                            autoComplete="one-time-code"
                            disabled={pinSaving}
                          />
                        </div>
                      </div>
                    )}

                    {hasLocalPassword ? (
                      <div className="settings-pin-row">
                        <div className="settings-pin-input-wrap">
                          <input
                            type="password"
                            value={pinCurrentPassword}
                            onChange={(e) => {
                              setPinError('');
                              setPinSaved(false);
                              setPinCurrentPassword(e.target.value);
                            }}
                            placeholder="Current account password (re-authentication)"
                            autoComplete="current-password"
                            disabled={pinSaving}
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="settings-pin-row">
                        <div className="settings-pin-input-wrap">
                          <input
                            type="text"
                            maxLength={6}
                            inputMode="numeric"
                            pattern="[0-9]{6}"
                            value={pinReauthOtp}
                            onChange={(e) => {
                              setPinError('');
                              setPinSaved(false);
                              setPinReauthOtp(e.target.value.replace(/\D/g, '').slice(0, 6));
                            }}
                            placeholder="6-digit Email/SMS verification code"
                            autoComplete="one-time-code"
                            disabled={pinSaving}
                          />
                        </div>
                        <button
                          type="button"
                          className="settings-sec-btn-outline"
                          onClick={handleSendPinOtp}
                          disabled={pinOtpSending || pinSaving}
                        >
                          {pinOtpSending ? 'Sending...' : 'Send Code'}
                        </button>
                      </div>
                    )}

                    {pinOtpNotice && (
                      <div className="settings-sec-alert success">{pinOtpNotice}</div>
                    )}
                  </div>
                )}

                <div className="settings-pin-row">
                  <div className="settings-pin-input-wrap">
                    <input
                      type={securityPin === '••••' ? 'text' : 'password'}
                      maxLength={4}
                      inputMode="numeric"
                      pattern="[0-9]{4}"
                      value={securityPin}
                      onFocus={() => {
                        setPinError('');
                        setPinSaved(false);
                        if (securityPin === '••••') {
                          setSecurityPin('');
                        }
                      }}
                      onChange={e => {
                        setPinError('');
                        setPinSaved(false);
                        setSecurityPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                      }}
                      placeholder={user?.hasSecurityPin ? 'New 4-digit PIN (e.g. 5678)' : 'Enter 4-digit PIN (e.g. 1234)'}
                      style={{
                        letterSpacing: securityPin === '••••' ? '6px' : 'normal',
                        fontFamily: securityPin === '••••' ? 'monospace' : 'inherit',
                        fontSize: securityPin === '••••' ? '1.05rem' : 'inherit'
                      }}
                      autoComplete="off"
                      disabled={isDemoProfile || pinSaving}
                    />
                    {user?.hasSecurityPin && securityPin === '••••' && !isDemoProfile && (
                      <button
                        type="button"
                        onClick={() => {
                          setSecurityPin('');
                          setCurrentPin('');
                          setPinCurrentPassword('');
                          setPinReauthOtp('');
                          setPinError('');
                          setPinSaved(false);
                        }}
                        className="settings-inline-btn"
                      >
                        Change PIN
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn-primary settings-pin-save-btn"
                    onClick={handleSavePin}
                    disabled={
                      isDemoProfile
                      || pinSaving
                      || securityPin === '••••'
                      || securityPin.length !== 4
                      || (user?.hasSecurityPin && currentPin.length !== 4)
                      || (hasLocalPassword ? !pinCurrentPassword : pinReauthOtp.length !== 6)
                    }
                  >
                    {pinSaving ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        <span>Saving...</span>
                      </>
                    ) : pinSaved ? (
                      <>
                        <Check size={14} />
                        <span>PIN Saved</span>
                      </>
                    ) : (
                      <span>Save PIN</span>
                    )}
                  </button>
                </div>

                {pinError && <div className="settings-sec-alert error" style={{ marginTop: '8px' }}>{pinError}</div>}
                {pinSaved && <div className="settings-sec-alert success" style={{ marginTop: '8px' }}>Forgot password PIN updated cleanly.</div>}
              </div>

              {/* 2B. Change Account Password */}
              {!isDemoProfile && (
                <div className="settings-sec-card">
                  <div className="settings-sec-header">
                    <div>
                      <h4 className="settings-sec-title">
                        <Lock size={15} />
                        <span>{hasLocalPassword ? 'Change Account Password' : 'Set Account Password'}</span>
                      </h4>
                      <p className="settings-sec-subtitle">
                        {hasLocalPassword
                          ? 'Verify your current password before changing it. Updating your password signs out all active sessions.'
                          : 'Verify with an Email/SMS code to set a local password. Setting a password signs out all active sessions.'}
                      </p>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gap: '8px' }}>
                    {hasLocalPassword ? (
                      <div className="settings-pin-row">
                        <div className="settings-pin-input-wrap">
                          <input
                            type="password"
                            value={pwCurrentPassword}
                            onChange={(e) => {
                              setPwError('');
                              setPwSaved(false);
                              setPwCurrentPassword(e.target.value);
                            }}
                            placeholder="Current password"
                            autoComplete="current-password"
                            disabled={pwSaving}
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="settings-pin-row">
                        <div className="settings-pin-input-wrap">
                          <input
                            type="text"
                            maxLength={6}
                            inputMode="numeric"
                            pattern="[0-9]{6}"
                            value={pwReauthOtp}
                            onChange={(e) => {
                              setPwError('');
                              setPwSaved(false);
                              setPwReauthOtp(e.target.value.replace(/\D/g, '').slice(0, 6));
                            }}
                            placeholder="6-digit Email/SMS verification code"
                            autoComplete="one-time-code"
                            disabled={pwSaving}
                          />
                        </div>
                        <button
                          type="button"
                          className="settings-sec-btn-outline"
                          onClick={handleSendPasswordOtp}
                          disabled={pwOtpSending || pwSaving}
                        >
                          {pwOtpSending ? 'Sending...' : 'Send Code'}
                        </button>
                      </div>
                    )}

                    {pwOtpNotice && (
                      <div className="settings-sec-alert success">{pwOtpNotice}</div>
                    )}

                    <div className="settings-pin-row">
                      <div className="settings-pin-input-wrap">
                        <input
                          type="password"
                          value={pwNewPassword}
                          onChange={(e) => {
                            setPwError('');
                            setPwSaved(false);
                            setPwNewPassword(e.target.value);
                          }}
                          placeholder="New password (min 8 chars)"
                          autoComplete="new-password"
                          disabled={pwSaving}
                        />
                      </div>
                      <div className="settings-pin-input-wrap">
                        <input
                          type="password"
                          value={pwConfirmPassword}
                          onChange={(e) => {
                            setPwError('');
                            setPwSaved(false);
                            setPwConfirmPassword(e.target.value);
                          }}
                          placeholder="Confirm new password"
                          autoComplete="new-password"
                          disabled={pwSaving}
                        />
                      </div>
                      <button
                        type="button"
                        className="btn-primary settings-pin-save-btn"
                        onClick={handleChangePassword}
                        disabled={
                          pwSaving
                          || pwNewPassword.trim().length < 8
                          || pwNewPassword.trim() !== pwConfirmPassword.trim()
                          || (hasLocalPassword ? !pwCurrentPassword : pwReauthOtp.length !== 6)
                        }
                      >
                        {pwSaving ? (
                          <>
                            <Loader2 size={14} className="animate-spin" />
                            <span>Updating...</span>
                          </>
                        ) : (
                          <span>Update Password</span>
                        )}
                      </button>
                    </div>
                  </div>

                  {pwError && <div className="settings-sec-alert error" style={{ marginTop: '8px' }}>{pwError}</div>}
                  {pwSaved && <div className="settings-sec-alert success" style={{ marginTop: '8px' }}>Password updated. Please sign in again.</div>}
                </div>
              )}

              {/* 3. Account Sign-Out (Current & All Sessions) */}
              <div className="settings-sec-card">
                <div className="settings-sec-header">
                  <div>
                    <h4 className="settings-sec-title">
                      <LogOut size={15} />
                      <span>Account Sign-Out</span>
                    </h4>
                    <p className="settings-sec-subtitle">
                      Sign out of this browser only, or invalidate every active device token across all sessions.
                    </p>
                  </div>
                </div>

                <div className="settings-sec-actions">
                  <button
                    type="button"
                    className="settings-sec-btn-outline"
                    onClick={handleLogoutCurrent}
                    disabled={signingOutCurrent || signingOutAll}
                  >
                    <LogOut size={14} />
                    <span>{signingOutCurrent ? 'Logging out...' : 'Logout'}</span>
                  </button>

                  <div className="settings-logout-all-group">
                    <button
                      type="button"
                      className="settings-sec-btn-warn"
                      onClick={handleLogoutAllSessions}
                      disabled={signingOutAll || signingOutCurrent}
                    >
                      <ShieldCheck size={14} />
                      <span>
                        {signingOutAll
                          ? 'Signing out all...'
                          : confirmLogoutAll
                            ? 'Confirm Logout All Sessions'
                            : 'Logout from All Sessions'}
                      </span>
                    </button>
                    {confirmLogoutAll && !signingOutAll && (
                      <button
                        type="button"
                        className="settings-sec-link-cancel"
                        onClick={() => setConfirmLogoutAll(false)}
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* 4. Clear Data (Danger Zone) */}
              <div className="settings-sec-card danger">
                <div className="settings-sec-header" style={{ marginBottom: 0 }}>
                  <div>
                    <h4 className="settings-sec-title danger">
                      <AlertTriangle size={15} />
                      <span>Clear Data</span>
                    </h4>
                    <p className="settings-sec-subtitle">
                      Permanently wipe all logged trades, equity curve history, and statistics from this account.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="settings-sec-btn-danger"
                    onClick={handleTriggerClearData}
                    disabled={!onClearData}
                  >
                    <Trash2 size={14} />
                    <span>Clear Data</span>
                  </button>
                </div>
              </div>

              {/* 5. Delete Account Permanently (Mandatory 4-Digit PIN) */}
              <div className="settings-sec-card danger">
                <div className="settings-sec-header" style={{ marginBottom: showDeleteAccount || isDemoProfile || isPrimaryAdmin || !user?.hasSecurityPin ? '10px' : 0 }}>
                  <div>
                    <h4 className="settings-sec-title danger">
                      <Trash2 size={15} />
                      <span>Delete Account</span>
                    </h4>
                    <p className="settings-sec-subtitle">
                      Permanently delete your TradeJourn account and terminate active access. Your 4-digit Security PIN is mandatory.
                    </p>
                  </div>
                  {!showDeleteAccount && (
                    <button
                      type="button"
                      className="settings-sec-btn-danger"
                      onClick={() => {
                        setDeleteError('');
                        setDeletePin('');
                        setDeleteReason('');
                        setShowDeleteAccount(true);
                      }}
                      disabled={isDemoProfile || isPrimaryAdmin || !user?.hasSecurityPin}
                    >
                      <Trash2 size={14} />
                      <span>Delete Account</span>
                    </button>
                  )}
                </div>

                {isDemoProfile ? (
                  <div className="settings-sec-alert warn">
                    Demo account cannot be deleted. Sign in with your personal account to delete an account.
                  </div>
                ) : isPrimaryAdmin ? (
                  <div className="settings-sec-alert warn">
                    The primary system administrator account (@sumansingh9458) is protected and cannot be deleted.
                  </div>
                ) : !user?.hasSecurityPin ? (
                  <div className="settings-sec-alert warn">
                    Mandatory 4-digit Security PIN required: set a Security PIN in &ldquo;Change Forgot Password PIN&rdquo; above before deleting your account.
                  </div>
                ) : showDeleteAccount ? (
                  <div className="settings-delete-box">
                    <div className="settings-delete-field">
                      <label htmlFor="settings-delete-pin" className="settings-delete-label">
                        Enter Mandatory 4-Digit Security PIN *
                      </label>
                      <input
                        id="settings-delete-pin"
                        type="password"
                        maxLength={4}
                        inputMode="numeric"
                        pattern="[0-9]{4}"
                        autoComplete="one-time-code"
                        value={deletePin}
                        onChange={(e) => {
                          setDeleteError('');
                          setDeletePin(e.target.value.replace(/\D/g, '').slice(0, 4));
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleConfirmDeleteAccount();
                          }
                        }}
                        placeholder="••••"
                        className="settings-delete-pin-input"
                        disabled={deletingAccount}
                      />
                    </div>

                    <div className="settings-delete-field">
                      <label htmlFor="settings-delete-reason" className="settings-delete-label">
                        Reason (Optional)
                      </label>
                      <input
                        id="settings-delete-reason"
                        type="text"
                        maxLength={300}
                        value={deleteReason}
                        onChange={(e) => setDeleteReason(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleConfirmDeleteAccount();
                          }
                        }}
                        placeholder="Optional feedback on why you are closing your account..."
                        className="settings-delete-reason-input"
                        disabled={deletingAccount}
                      />
                    </div>

                    {deleteError && (
                      <div className="settings-sec-alert error">{deleteError}</div>
                    )}

                    <div className="settings-delete-actions">
                      <button
                        type="button"
                        className="settings-sec-btn-outline"
                        onClick={() => {
                          setShowDeleteAccount(false);
                          setDeletePin('');
                          setDeleteReason('');
                          setDeleteError('');
                        }}
                        disabled={deletingAccount}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="settings-sec-btn-danger"
                        onClick={handleConfirmDeleteAccount}
                        disabled={deletingAccount || deletePin.length !== 4}
                      >
                        {deletingAccount ? (
                          <>
                            <Loader2 size={14} className="animate-spin" />
                            <span>Deleting Account...</span>
                          </>
                        ) : (
                          <>
                            <Trash2 size={14} />
                            <span>Confirm Delete Account</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          )}

        </div>

        {(activeTab === 'trading' || (activeTab === 'profile' && isProfileEditing) || (activeTab === 'ai' && isAdmin)) ? (
          <div style={{ flexShrink: 0, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginTop: '16px', paddingTop: '14px', borderTop: '1px solid var(--border-subtle)' }}>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Logged in as <strong style={{ color: 'var(--text-white)', fontWeight: 500 }}>{user?.userId || user?.name}</strong>
            </div>
            <div style={{ display: 'flex', gap: '10px' }}>
              {activeTab === 'profile' && isProfileEditing ? (
                <button type="button" className="btn-ghost" onClick={handleCancelProfileEdit} disabled={saving}>Cancel</button>
              ) : (
                !isPage && onClose && (
                  <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
                )
              )}
              <button type="submit" className="btn-primary" disabled={saving}>
                {saved ? <><Check size={16} /> Saved Successfully</> : saving ? 'Saving Profile...' : 'Save Changes'}
              </button>
            </div>
          </div>
        ) : (
          <div style={{ flexShrink: 0, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginTop: '16px', paddingTop: '14px', borderTop: '1px solid var(--border-subtle)' }}>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Signed in as <strong style={{ color: 'var(--text-white)', fontWeight: 500 }}>{user?.userId || user?.name}</strong>
            </div>
            {!isPage && onClose && (
              <button type="button" className="btn-ghost" onClick={onClose}>Close</button>
            )}
          </div>
        )}
      </form>
    </>
  );

  const avatarLightbox = isAvatarPreviewOpen && avatar && (
    <div
      className="profile-dp-lightbox"
      onClick={(e) => {
        e.stopPropagation();
        setIsAvatarPreviewOpen(false);
      }}
    >
      <div className="profile-dp-lightbox-inner" onClick={e => e.stopPropagation()}>
        <button
          type="button"
          className="profile-dp-lightbox-close"
          onClick={() => setIsAvatarPreviewOpen(false)}
          aria-label="Close photo preview"
          title="Close (Esc)"
        >
          <X size={20} />
        </button>
        <img
          src={avatar}
          alt={name || 'Profile Photo'}
          className="profile-dp-lightbox-img"
        />
        {(name || user?.name || user?.userId) && (
          <div className="profile-dp-lightbox-caption">
            <span>{name || user?.name || user?.userId}</span>
          </div>
        )}
      </div>
    </div>
  );

  if (isPage) {
    return (
      <div className="dashboard-panel poppins-page settings-page-panel settings-modal-slate">
        {settingsCardInner}
        {avatarLightbox}
      </div>
    );
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content poppins-page settings-modal-slate"
        onClick={e => e.stopPropagation()}
        style={{
          maxWidth: '580px',
          width: '100%',
          height: 'min(740px, calc(100dvh - 32px))',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column'
        }}
      >
        {settingsCardInner}
      </div>
      {avatarLightbox}
    </div>
  );
};
