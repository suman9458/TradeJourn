import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Bell,
  Settings,
  ArrowLeft,
  Volume2,
  VolumeX,
  Clock,
  CheckCheck,
  Trash2,
  Plus,
  X
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  REMINDER_SOUND_OPTIONS,
  getLocalDateKey,
  formatTimeDisplay12h,
  formatReminderMessage,
  shouldTriggerDailyReminder,
  getReminderScopeKey,
  loadReminderSettings,
  saveReminderSettings,
  loadNotifications,
  saveNotifications,
  playReminderSound,
  isDeviceNotificationsSupported,
  getDeviceNotificationPermission,
  registerNotificationServiceWorker,
  requestDeviceNotificationPermission,
  showDeviceNotification,
  syncNativeApkDailySchedule
} from '../utils/reminderHelper';

export const NotificationBell = ({ onOpenAddTrade }) => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const scopeKey = getReminderScopeKey(user);

  const [isOpen, setIsOpen] = useState(false);
  const [activePane, setActivePane] = useState('feed'); // 'feed' | 'settings'
  const [settings, setSettings] = useState(() => loadReminderSettings(scopeKey));
  const [notifications, setNotifications] = useState(() => loadNotifications(scopeKey));
  const [devicePerm, setDevicePerm] = useState('default');
  const [osDeliveryBlocked, setOsDeliveryBlocked] = useState(false);
  const [deviceSupported] = useState(() => isDeviceNotificationsSupported());

  const wrapperRef = useRef(null);
  const settingsRef = useRef(settings);

  useEffect(() => {
    settingsRef.current = settings;
    saveReminderSettings(scopeKey, settings);
    syncNativeApkDailySchedule(settings, formatReminderMessage(user));
  }, [scopeKey, settings, user]);

  useEffect(() => {
    let active = true;
    registerNotificationServiceWorker();
    const refreshPermission = () => {
      getDeviceNotificationPermission().then((perm) => {
        if (active) setDevicePerm(perm);
      });
    };
    refreshPermission();
    window.addEventListener('tradejourn:notif-permission-updated', refreshPermission);
    return () => {
      active = false;
      window.removeEventListener('tradejourn:notif-permission-updated', refreshPermission);
    };
  }, []);

  // Persist notifications list whenever changed
  useEffect(() => {
    saveNotifications(scopeKey, notifications);
  }, [scopeKey, notifications]);

  // Close popover on outside click or Escape
  useEffect(() => {
    if (!isOpen) return undefined;
    const handleOutside = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isOpen]);

  const fireReminderNotification = useCallback(async (isManualTest = false) => {
    const curSettings = settingsRef.current;
    const now = new Date();
    const message = formatReminderMessage(user);
    const id = `rem_${now.getTime()}_${Math.random().toString(36).slice(2, 6)}`;

    const newItem = {
      id,
      type: 'daily_reminder',
      title: isManualTest ? 'Daily Journal Reminder (Test)' : 'Daily Journal Reminder',
      message,
      createdAt: now.toISOString(),
      timeLabel: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true }),
      read: false
    };

    setNotifications((prev) => [newItem, ...prev].slice(0, 25));

    if (!isManualTest) {
      const todayKey = getLocalDateKey(now);
      setSettings((prev) => ({ ...prev, lastTriggeredDate: todayKey }));
    }

    if (curSettings.sound && curSettings.sound !== 'none') {
      playReminderSound(curSettings.sound);
    }

    showToast({
      type: 'info',
      title: 'Daily Journal Reminder',
      message,
      actionHint: 'Click to open Add Trade →',
      dedupeKey: isManualTest ? `rem-test-${now.getTime()}` : `rem-daily-${getLocalDateKey(now)}`,
      durationMs: 25000,
      onClick: () => {
        if (onOpenAddTrade) onOpenAddTrade();
      }
    });

    const delivery = await showDeviceNotification({
      title: 'TradeJourn Reminder',
      body: message,
      tag: 'tradejourn-daily-reminder',
      onClick: () => {
        if (onOpenAddTrade) onOpenAddTrade();
      }
    });
    if (delivery?.osBlocked) {
      setOsDeliveryBlocked(true);
    } else if (delivery?.shown) {
      setOsDeliveryBlocked(false);
    }
  }, [user, showToast, onOpenAddTrade]);

  // Check daily reminder schedule (debounced slightly on time edits + checked every 10s)
  useEffect(() => {
    if (!settings.enabled) return undefined;

    const checkNow = () => {
      if (shouldTriggerDailyReminder(settingsRef.current, new Date())) {
        fireReminderNotification(false);
      }
    };

    const initialCheck = setTimeout(checkNow, 1200);
    const timer = setInterval(checkNow, 10000);
    return () => {
      clearTimeout(initialCheck);
      clearInterval(timer);
    };
  }, [settings.enabled, settings.time, fireReminderNotification]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleToggleOpen = () => {
    setIsOpen((prev) => {
      const next = !prev;
      if (next) setActivePane('feed');
      return next;
    });
  };

  const handleToggleEnabled = () => {
    setSettings((prev) => ({ ...prev, enabled: !prev.enabled }));
  };

  const handleTimeChange = (e) => {
    const val = e.target.value;
    if (!val) return;
    // Reset lastTriggeredDate if user schedules a new time for today so they can test/use it right away
    setSettings((prev) => ({ ...prev, time: val, lastTriggeredDate: '' }));
  };

  const handleSoundChange = (e) => {
    const nextSound = e.target.value;
    setSettings((prev) => ({ ...prev, sound: nextSound }));
    if (nextSound !== 'none') {
      playReminderSound(nextSound);
    }
  };

  const handleRequestDevicePermission = async () => {
    const nextPerm = await requestDeviceNotificationPermission();
    setDevicePerm(nextPerm);
    window.dispatchEvent(new CustomEvent('tradejourn:notif-permission-updated'));
  };

  const handleMarkAllRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const handleMarkOneRead = (id) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  };

  const handleClearAll = () => {
    setNotifications([]);
  };

  return (
    <div className="topbar-notif-wrap" ref={wrapperRef}>
      <button
        type="button"
        className={`btn-secondary topbar-icon-btn topbar-notif-btn ${isOpen ? 'active' : ''}`}
        onClick={handleToggleOpen}
        title="Notifications & Daily Journal Reminder"
        aria-label="Notifications"
        aria-expanded={isOpen}
        aria-haspopup="dialog"
      >
        <Bell size={16} />
        {unreadCount > 0 && (
          <span className="notif-unread-badge" aria-label={`${unreadCount} unread notifications`}>
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          className="notif-popover"
          role="dialog"
          aria-label={activePane === 'settings' ? 'Reminder Settings' : 'Notifications'}
        >
          {/* Header with upper-right Settings gear icon */}
          <div className="notif-popover-header">
            <div className="notif-popover-title-group">
              {activePane === 'settings' && (
                <button
                  type="button"
                  className="notif-header-icon-btn"
                  onClick={() => setActivePane('feed')}
                  title="Back to Notifications"
                  aria-label="Back to Notifications"
                >
                  <ArrowLeft size={15} />
                </button>
              )}
              <span className="notif-popover-title">
                {activePane === 'settings' ? 'Reminder Settings' : 'Notifications'}
              </span>
            </div>

            <div className="notif-popover-header-actions">
              <button
                type="button"
                className={`notif-header-icon-btn ${activePane === 'settings' ? 'active' : ''}`}
                onClick={() => setActivePane((prev) => (prev === 'settings' ? 'feed' : 'settings'))}
                title={activePane === 'settings' ? 'Back to Notifications' : 'Notification & Reminder Settings'}
                aria-label="Notification Settings"
              >
                <Settings size={15} />
              </button>
              <button
                type="button"
                className="notif-header-icon-btn"
                onClick={() => setIsOpen(false)}
                title="Close"
                aria-label="Close notifications"
              >
                <X size={15} />
              </button>
            </div>
          </div>

          {activePane === 'feed' ? (
            <div className="notif-popover-body">
              {/* Quick reminder status strip */}
              <button
                type="button"
                className="notif-status-strip"
                onClick={() => setActivePane('settings')}
              >
                <span className={`notif-status-dot ${settings.enabled ? 'on' : 'off'}`} />
                <span className="notif-status-text">
                  Daily Reminder: <strong>{settings.enabled ? `ON · ${formatTimeDisplay12h(settings.time)}` : 'OFF'}</strong>
                </span>
                <span className="notif-status-link">Configure</span>
              </button>

              {notifications.length > 0 && (
                <div className="notif-feed-toolbar">
                  <button type="button" className="notif-text-action" onClick={handleMarkAllRead}>
                    <CheckCheck size={13} />
                    <span>Mark all read</span>
                  </button>
                  <button type="button" className="notif-text-action danger" onClick={handleClearAll}>
                    <Trash2 size={13} />
                    <span>Clear</span>
                  </button>
                </div>
              )}

              {notifications.length === 0 ? (
                <div className="notif-empty-state">
                  <Bell size={26} className="notif-empty-icon" />
                  <p className="notif-empty-title">No notifications yet</p>
                  <p className="notif-empty-sub">
                    Click the settings icon above to customize your daily trade journal reminder, time, and alert sound.
                  </p>
                </div>
              ) : (
                <div className="notif-feed-list">
                  {notifications.map((item) => (
                    <div
                      key={item.id}
                      className={`notif-feed-item ${item.read ? 'read' : 'unread'}`}
                      onClick={() => {
                        handleMarkOneRead(item.id);
                        if (onOpenAddTrade) {
                          setIsOpen(false);
                          onOpenAddTrade();
                        }
                      }}
                    >
                      <div className="notif-item-top">
                        <span className="notif-item-title">{item.title}</span>
                        <span className="notif-item-time">{item.timeLabel}</span>
                      </div>
                      <p className="notif-item-msg">{item.message}</p>
                      {onOpenAddTrade && (
                        <button
                          type="button"
                          className="notif-journal-cta"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleMarkOneRead(item.id);
                            setIsOpen(false);
                            onOpenAddTrade();
                          }}
                        >
                          <Plus size={13} />
                          <span>Journal Today&apos;s Trade</span>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="notif-popover-body notif-settings-body">
              {/* 1. Enable / Disable Daily Reminder */}
              <div className="notif-setting-row">
                <div className="notif-setting-info">
                  <span className="notif-setting-label">Daily Journal Reminder</span>
                  <span className="notif-setting-hint">Remind me every day to log today&apos;s trades</span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.enabled}
                  className={`notif-switch ${settings.enabled ? 'on' : ''}`}
                  onClick={handleToggleEnabled}
                  aria-label="Toggle Daily Journal Reminder"
                >
                  <span className="notif-switch-thumb" />
                </button>
              </div>

              {/* 2. Reminder Time */}
              <div className="notif-setting-field">
                <label className="notif-setting-label" htmlFor="tj-reminder-time">
                  <Clock size={14} />
                  <span>Reminder Time</span>
                  <span className="notif-time-badge">{formatTimeDisplay12h(settings.time)}</span>
                </label>
                <input
                  id="tj-reminder-time"
                  type="time"
                  className="notif-input"
                  value={settings.time}
                  onChange={handleTimeChange}
                  disabled={!settings.enabled}
                />
              </div>

              {/* 3. Reminder Sound Selector + Preview */}
              <div className="notif-setting-field">
                <label className="notif-setting-label" htmlFor="tj-reminder-sound">
                  {settings.sound === 'none' ? <VolumeX size={14} /> : <Volume2 size={14} />}
                  <span>Reminder Sound</span>
                </label>
                <div className="notif-sound-row">
                  <select
                    id="tj-reminder-sound"
                    className="notif-input"
                    value={settings.sound}
                    onChange={handleSoundChange}
                    disabled={!settings.enabled}
                  >
                    {REMINDER_SOUND_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="notif-sound-test-btn"
                    onClick={() => playReminderSound(settings.sound)}
                    disabled={!settings.enabled || settings.sound === 'none'}
                    title="Preview selected sound"
                  >
                    <Volume2 size={14} />
                    <span>Test</span>
                  </button>
                </div>
              </div>

              {/* Device Notification Permission Status (Always active when device permits) */}
              {deviceSupported && settings.enabled && devicePerm === 'granted' && (
                <>
                  <div className="notif-perm-inline-note ready">
                    <span>OS / Device alerts active</span>
                    <button
                      type="button"
                      className="notif-perm-allow-btn ready"
                      onClick={() => fireReminderNotification(true)}
                    >
                      Test Alert
                    </button>
                  </div>
                  {osDeliveryBlocked && (
                    <div className="notif-perm-inline-note blocked">
                      <span>
                        Chrome allowed alerts, but Windows/Mac OS blocked display. Enable notifications for your browser in System Settings → Notifications.
                      </span>
                    </div>
                  )}
                </>
              )}
              {deviceSupported && settings.enabled && devicePerm === 'default' && (
                <div className="notif-perm-inline-note">
                  <span>Allow notifications on this device for alerts</span>
                  <button
                    type="button"
                    className="notif-perm-allow-btn"
                    onClick={handleRequestDevicePermission}
                  >
                    Allow
                  </button>
                </div>
              )}
              {deviceSupported && settings.enabled && devicePerm === 'denied' && (
                <div className="notif-perm-inline-note blocked">
                  <span>Notifications are blocked in browser/app settings.</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
