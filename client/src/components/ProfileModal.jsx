import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  User,
  AtSign,
  Mail,
  Phone,
  Calendar,
  ShieldCheck,
  Camera,
  Upload,
  Trash2,
  Loader2,
  Check,
  Pencil,
  LogOut,
  Settings
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { uploadAvatarImage } from '../utils/imageHelper';

const formatDisplayDob = (rawDob) => {
  if (!rawDob) return 'Not set';
  const clean = String(rawDob).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return String(rawDob);
  const [y, m, d] = clean.split('-').map(Number);
  const parsed = new Date(y, m - 1, d);
  if (Number.isNaN(parsed.getTime())) return clean;
  return parsed.toLocaleDateString('en-US', { day: '2-digit', month: 'short', year: 'numeric' });
};

const ProfileModalBody = ({ user, updateUserSettings, logout, onClose, onOpenSettings }) => {
  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(user?.name || '');
  const [userId, setUserId] = useState(user?.userId || '');
  const [email, setEmail] = useState(user?.email || '');
  const [phoneNumber, setPhoneNumber] = useState(user?.phoneNumber || '');
  const [dob, setDob] = useState(user?.dob ? String(user.dob).slice(0, 10) : '');
  const [tradingExperience, setTradingExperience] = useState(user?.tradingExperience || 'Intermediate');
  const [avatar, setAvatar] = useState(user?.avatar || '');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoSuccess, setPhotoSuccess] = useState(false);
  const [isAvatarPreviewOpen, setIsAvatarPreviewOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (isAvatarPreviewOpen) {
          setIsAvatarPreviewOpen(false);
        } else {
          onClose?.();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isAvatarPreviewOpen, onClose]);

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

  const handleStartEdit = () => {
    setName(user?.name || '');
    setUserId(user?.userId || '');
    setEmail(user?.email || '');
    setPhoneNumber(user?.phoneNumber || '');
    setDob(user?.dob ? String(user.dob).slice(0, 10) : '');
    setTradingExperience(user?.tradingExperience || 'Intermediate');
    setErrorMsg('');
    setSavedMsg('');
    setIsEditing(true);
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg('');
    setSavedMsg('');
    try {
      await updateUserSettings({
        name: name.trim(),
        userId: userId.trim(),
        email: email.trim(),
        phoneNumber: phoneNumber.trim(),
        dob: dob.trim(),
        tradingExperience
      });
      setIsEditing(false);
      setSavedMsg('Profile updated cleanly.');
      setTimeout(() => setSavedMsg(''), 2500);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      onClose?.();
      await logout();
    } finally {
      setSigningOut(false);
    }
  };

  const displayedAvatar = avatar || user?.avatar || '';
  const displayedName = user?.name || name || user?.username || 'Trader';
  const displayedHandle = user?.userId || userId || (user?.email ? `@${user.email.split('@')[0]}` : '@trader');
  const displayedExp = user?.tradingExperience || tradingExperience || 'Intermediate';

  return (
    <>
      <div className="modal-overlay" onClick={onClose}>
        <div
          className="modal-content poppins-page settings-modal-slate profile-modal-card"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="modal-header" style={{ paddingBottom: '14px', borderBottom: '1px solid var(--border-subtle)', marginBottom: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div className="settings-header-badge">
                <User size={18} />
              </div>
              <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: '600', letterSpacing: '-0.01em' }}>Trader Profile</h3>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              {!isEditing && (
                <button
                  type="button"
                  className="settings-sec-btn-outline profile-edit-toggle-btn"
                  onClick={handleStartEdit}
                >
                  <Pencil size={13} />
                  <span>Edit Profile</span>
                </button>
              )}
              <button type="button" className="btn-close" onClick={onClose} aria-label="Close Profile">
                <X size={20} />
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="settings-sec-alert error" style={{ marginBottom: '12px' }}>
              {errorMsg}
            </div>
          )}

          {savedMsg && (
            <div className="settings-sec-alert success" style={{ marginBottom: '12px' }}>
              {savedMsg}
            </div>
          )}

          {/* Hero Identity Card */}
          <div
            className="profile-photo-card profile-hero-box"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '16px',
              padding: '14px 16px',
              borderRadius: '12px',
              border: '1px solid var(--border-medium)',
              marginBottom: '16px',
              flexWrap: 'wrap'
            }}
          >
            <div style={{ position: 'relative', flexShrink: 0 }}>
              <div
                role={displayedAvatar ? 'button' : undefined}
                tabIndex={displayedAvatar ? 0 : undefined}
                onClick={() => displayedAvatar && setIsAvatarPreviewOpen(true)}
                onKeyDown={(e) => {
                  if (displayedAvatar && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    setIsAvatarPreviewOpen(true);
                  }
                }}
                title={displayedAvatar ? 'Click to view full photo' : undefined}
                className={`profile-avatar-circle ${displayedAvatar ? 'clickable' : ''}`}
                style={{
                  width: '68px',
                  height: '68px',
                  borderRadius: '50%',
                  background: 'linear-gradient(135deg, rgba(2, 132, 199, 0.12), rgba(5, 150, 105, 0.12))',
                  border: '2px solid var(--border-medium)',
                  display: 'grid',
                  placeItems: 'center',
                  overflow: 'hidden',
                  color: 'var(--text-primary)',
                  fontSize: '1.5rem',
                  fontWeight: '600',
                  cursor: displayedAvatar ? 'pointer' : 'default'
                }}
              >
                {displayedAvatar ? (
                  <img
                    src={displayedAvatar}
                    alt={displayedName}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  displayedName.charAt(0).toUpperCase()
                )}
              </div>
              <button
                type="button"
                className="profile-avatar-camera-btn"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingPhoto}
                title="Upload profile photo"
                aria-label="Upload profile photo"
              >
                <Camera size={13} strokeWidth={2.25} />
              </button>
            </div>

            <div style={{ flex: 1, minWidth: '180px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <h4 style={{ margin: 0, fontSize: '1.02rem', fontWeight: '600', color: 'var(--text-white)' }}>
                  {displayedName}
                </h4>
                {user?.role === 'admin' ? (
                  <span className="profile-role-pill admin">ADMIN</span>
                ) : (
                  <span className="profile-role-pill">{displayedExp.toUpperCase()}</span>
                )}
                {photoSuccess && (
                  <span style={{ fontSize: '0.72rem', color: 'var(--profit)', fontWeight: '500', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <Check size={12} strokeWidth={2.5} /> Photo Updated!
                  </span>
                )}
              </div>

              <div className="profile-handle-text">{displayedHandle}</div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginTop: '2px' }}>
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
                  className="settings-sec-btn-outline"
                  style={{ padding: '5px 11px', fontSize: '0.76rem' }}
                >
                  {uploadingPhoto ? (
                    <>
                      <Loader2 size={12} className="spin" />
                      <span>Uploading...</span>
                    </>
                  ) : (
                    <>
                      <Upload size={12} />
                      <span>{displayedAvatar ? 'Change Photo' : 'Upload Photo'}</span>
                    </>
                  )}
                </button>
                {displayedAvatar && (
                  <button
                    type="button"
                    onClick={handleRemovePhoto}
                    disabled={uploadingPhoto}
                    className="btn-ghost settings-remove-photo-btn"
                  >
                    <Trash2 size={12} />
                    <span>Remove</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Details View OR Inline Edit Form */}
          {!isEditing ? (
            <div className="profile-info-grid">
              <div className="profile-info-item">
                <span className="profile-info-label">
                  <User size={13} />
                  <span>Full Name</span>
                </span>
                <span className="profile-info-value">{displayedName}</span>
              </div>

              <div className="profile-info-item">
                <span className="profile-info-label">
                  <AtSign size={13} />
                  <span>User ID / Handle</span>
                </span>
                <span className="profile-info-value">{displayedHandle}</span>
              </div>

              <div className="profile-info-item">
                <span className="profile-info-label">
                  <Mail size={13} />
                  <span>Email Address</span>
                </span>
                <span className="profile-info-value">{user?.email || 'Not set'}</span>
              </div>

              <div className="profile-info-item">
                <span className="profile-info-label">
                  <Phone size={13} />
                  <span>Mobile No.</span>
                </span>
                <span className="profile-info-value">{user?.phoneNumber || 'Not added'}</span>
              </div>

              <div className="profile-info-item">
                <span className="profile-info-label">
                  <Calendar size={13} />
                  <span>Date of Birth</span>
                </span>
                <span className="profile-info-value">{formatDisplayDob(user?.dob)}</span>
              </div>

              <div className="profile-info-item">
                <span className="profile-info-label">
                  <ShieldCheck size={13} />
                  <span>Experience Level</span>
                </span>
                <span className="profile-info-value">{displayedExp}</span>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSaveProfile} style={{ display: 'grid', gap: '14px' }}>
              <div className="form-grid-2">
                <label>
                  <span>Full Name</span>
                  <input type="text" required value={name} onChange={(e) => setName(e.target.value)} />
                </label>
                <label>
                  <span>User ID / Handle</span>
                  <input type="text" required value={userId} onChange={(e) => setUserId(e.target.value)} />
                </label>
              </div>
              <div className="form-grid-2">
                <label>
                  <span>Email Address</span>
                  <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                </label>
                <label>
                  <span>Mobile No. (Optional)</span>
                  <input type="tel" value={phoneNumber} onChange={(e) => setPhoneNumber(e.target.value)} placeholder="+91 12345 67890" />
                </label>
              </div>
              <div className="form-grid-2">
                <label>
                  <span>Date of Birth</span>
                  <input type="date" value={dob} onChange={(e) => setDob(e.target.value)} />
                </label>
                <label>
                  <span>Experience Level</span>
                  <select value={tradingExperience} onChange={(e) => setTradingExperience(e.target.value)}>
                    <option value="Beginner">Beginner (0 - 1 years)</option>
                    <option value="Intermediate">Intermediate (1 - 3 years)</option>
                    <option value="Expert">Expert (3+ years)</option>
                  </select>
                </label>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '4px' }}>
                <button type="button" className="settings-sec-btn-outline" onClick={() => setIsEditing(false)} disabled={saving}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : 'Save Profile'}
                </button>
              </div>
            </form>
          )}

          {/* Footer */}
          <div className="profile-modal-footer">
            {onOpenSettings && (
              <button
                type="button"
                className="settings-sec-btn-outline"
                onClick={onOpenSettings}
              >
                <Settings size={14} />
                <span>Settings &amp; Security</span>
              </button>
            )}
            <button
              type="button"
              className="settings-sec-btn-warn"
              onClick={handleLogout}
              disabled={signingOut}
            >
              <LogOut size={14} />
              <span>{signingOut ? 'Logging out...' : 'Logout'}</span>
            </button>
          </div>
        </div>
      </div>

      {isAvatarPreviewOpen && displayedAvatar && (
        <div
          className="profile-dp-lightbox"
          onClick={(e) => {
            e.stopPropagation();
            setIsAvatarPreviewOpen(false);
          }}
        >
          <div className="profile-dp-lightbox-inner" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="profile-dp-lightbox-close"
              onClick={() => setIsAvatarPreviewOpen(false)}
              aria-label="Close photo preview"
            >
              <X size={20} />
            </button>
            <img src={displayedAvatar} alt={displayedName} className="profile-dp-lightbox-img" />
            <div className="profile-dp-lightbox-caption">
              <span>{displayedName}</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const ProfileModal = ({ isOpen = false, onClose, onOpenSettings }) => {
  const { user, updateUserSettings, logout } = useAuth();
  if (!isOpen) return null;

  return (
    <ProfileModalBody
      key={user?._id || user?.id || user?.userId || 'profile'}
      user={user}
      updateUserSettings={updateUserSettings}
      logout={logout}
      onClose={onClose}
      onOpenSettings={onOpenSettings}
    />
  );
};
