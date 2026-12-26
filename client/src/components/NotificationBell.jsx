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
  Play,
  Pause,
  ChevronDown,
  Check,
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
  stopReminderSound,
  isDeviceNotificationsSupported,
  getDeviceNotificationPermission,
  registerNotificationServiceWorker,
  requestDeviceNotificationPermission,
  showDeviceNotification,
  syncNativeApkDailySchedule
} from '../utils/reminderHelper';

export const NotificationBell = ({ onOpenAddTrade, onNavigateTab }) => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const scopeKey = getReminderScopeKey(user);

  const [isOpen, setIsOpen] = useState(false);
  const [activePane, setActivePane] = useState('feed'); // 'feed' | 'settings'
  const [settings, setSettings] = useState(() => loadReminderSettings(scopeKey));
  const [notifications, setNotifications] = useState(() => loadNotifications(scopeKey));
  const [clearingIds, setClearingIds] = useState(() => new Set());
  const [isSoundMenuOpen, setIsSoundMenuOpen] = useState(false);
  const [playingSoundId, setPlayingSoundId] = useState(null);
  const [devicePerm, setDevicePerm] = useState('default');
  const [osDeliveryBlocked, setOsDeliveryBlocked] = useState(false);
  const [deviceSupported] = useState(() => isDeviceNotificationsSupported());

  const wrapperRef = useRef(null);
  const settingsRef = useRef(settings);
  const clearTimerRef = useRef(null);

  useEffect(() => () => {
    if (clearTimerRef.current) clearTimeout(clearTimerRef.current);
    stopReminderSound();
  }, []);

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

  // Persist notifications list whenever changed & listen for cross-component pushes
  useEffect(() => {
    saveNotifications(scopeKey, notifications);
  }, [scopeKey, notifications]);

  useEffect(() => {
    const handleExternalNotifications = (event) => {
      if (event?.detail?.scopeKey && event.detail.scopeKey !== scopeKey) return;
      setNotifications(loadNotifications(scopeKey));
    };
    window.addEventListener('tradejourn:notifications-updated', handleExternalNotifications);
    return () => window.removeEventListener('tradejourn:notifications-updated', handleExternalNotifications);
  }, [scopeKey]);

  // Close popover on outside click or Escape
  useEffect(() => {
    if (!isOpen) return undefined;
    const handleOutside = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        stopReminderSound();
        setPlayingSoundId(null);
        setIsSoundMenuOpen(false);
        setIsOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        stopReminderSound();
        setPlayingSoundId(null);
        setIsSoundMenuOpen(false);
        setIsOpen(false);
      }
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
      const nextSettings = { ...curSettings, lastTriggeredDate: todayKey };
      settingsRef.current = nextSettings;
      saveReminderSettings(scopeKey, nextSettings);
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
  }, [scopeKey, user, showToast, onOpenAddTrade]);

  // Check daily reminder schedule (debounced slightly on time edits + checked every 10s)
  useEffect(() => {
    if (!settings.enabled) return undefined;

    const checkNow = () => {
      const persisted = loadReminderSettings(scopeKey);
      const effectiveSettings = {
        ...settingsRef.current,
        lastTriggeredDate: persisted.lastTriggeredDate || settingsRef.current.lastTriggeredDate
      };
      if (shouldTriggerDailyReminder(effectiveSettings, new Date())) {
        fireReminderNotification(false);
      }
    };

    const initialCheck = setTimeout(checkNow, 1200);
    const timer = setInterval(checkNow, 10000);
    return () => {
      clearTimeout(initialCheck);
      clearInterval(timer);
    };
  }, [scopeKey, settings.enabled, settings.time, fireReminderNotification]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleStopSoundPreview = () => {
    stopReminderSound();
    setPlayingSoundId(null);
  };

  const handlePlaySoundPreview = (soundId) => {
    if (!soundId || soundId === 'none') {
      handleStopSoundPreview();
      return;
    }
    setPlayingSoundId(soundId);
    const started = playReminderSound(soundId, {
      onEnded: () => setPlayingSoundId((cur) => (cur === soundId ? null : cur))
    });
    if (!started) {
      setPlayingSoundId(null);
    }
  };

  const handleToggleSoundPreview = (soundId) => {
    if (playingSoundId === soundId) {
      handleStopSoundPreview();
    } else {
      handlePlaySoundPreview(soundId);
    }
  };

  const handleToggleOpen = () => {
    setIsOpen((prev) => {
      const next = !prev;
      if (next) {
        setActivePane('feed');
      } else {
        handleStopSoundPreview();
        setIsSoundMenuOpen(false);
      }
      return next;
    });
  };

  const handleToggleEnabled = () => {
    setSettings((prev) => {
      const nextEnabled = !prev.enabled;
      if (!nextEnabled) {
        handleStopSoundPreview();
        setIsSoundMenuOpen(false);
      }
      return { ...prev, enabled: nextEnabled };
    });
  };

  const handleTimeChange = (e) => {
    const val = e.target.value;
    if (!val) return;
    // Reset lastTriggeredDate if user schedules a new time for today so they can test/use it right away
    setSettings((prev) => ({ ...prev, time: val, lastTriggeredDate: '' }));
  };

  const handleSelectSound = (nextSound) => {
    setSettings((prev) => ({ ...prev, sound: nextSound }));
    setIsSoundMenuOpen(false);
    handleStopSoundPreview();
  };

  const selectedSoundOption = REMINDER_SOUND_OPTIONS.find((opt) => opt.id === settings.sound)
    || REMINDER_SOUND_OPTIONS[0];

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
    if (notifications.length === 0 || clearingIds.size > 0) return;

    const clearSet = new Set(notifications.map((n) => n.id));
    setClearingIds(clearSet);

    if (clearTimerRef.current) clearTimeout(clearTimerRef.current);
    const slideDurationMs = 300 + Math.min(Math.max(notifications.length - 1, 0), 5) * 45;
    clearTimerRef.current = setTimeout(() => {
      setNotifications((prev) => prev.filter((n) => !clearSet.has(n.id)));
      setClearingIds(new Set());
      clearTimerRef.current = null;
    }, slideDurationMs);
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
                  onClick={() => {
                    handleStopSoundPreview();
                    setIsSoundMenuOpen(false);
                    setActivePane('feed');
                  }}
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
                onClick={() => {
                  const nextPane = activePane === 'settings' ? 'feed' : 'settings';
                  if (nextPane !== 'settings') {
                    handleStopSoundPreview();
                    setIsSoundMenuOpen(false);
                  }
                  setActivePane(nextPane);
                }}
                title={activePane === 'settings' ? 'Back to Notifications' : 'Notification & Reminder Settings'}
                aria-label="Notification Settings"
              >
                <Settings size={15} />
              </button>
              <button
                type="button"
                className="notif-header-icon-btn"
                onClick={() => {
                  handleStopSoundPreview();
                  setIsSoundMenuOpen(false);
                  setIsOpen(false);
                }}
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
                  <button
                    type="button"
                    className="notif-text-action"
                    onClick={handleMarkAllRead}
                    disabled={clearingIds.size > 0}
                  >
                    <CheckCheck size={13} />
                    <span>Mark all read</span>
                  </button>
                  <button
                    type="button"
                    className="notif-text-action danger"
                    onClick={handleClearAll}
                    disabled={clearingIds.size > 0}
                  >
                    <Trash2 size={13} />
                    <span>Clear</span>
                  </button>
                </div>
              )}

              {notifications.length === 0 ? (
                <div className="notif-empty-state">
                  <Bell size={26} className="notif-empty-icon" />
                  <p className="notif-empty-title">No notifications yet</p>
                </div>
              ) : (
                <div className="notif-feed-list">
                  {notifications.map((item, idx) => {
                    const isItemClearing = clearingIds.has(item.id);
                    return (
                      <div
                        key={item.id}
                        className={`notif-feed-item ${item.read ? 'read' : 'unread'}${isItemClearing ? ' clearing' : ''}`}
                        style={isItemClearing ? { transitionDelay: `${Math.min(idx, 5) * 45}ms` } : undefined}
                        onClick={() => {
                          if (isItemClearing) return;
                          handleMarkOneRead(item.id);
                          setIsOpen(false);
                          if (item.actionTab && onNavigateTab) {
                            onNavigateTab(item.actionTab);
                          } else if (onOpenAddTrade) {
                            onOpenAddTrade();
                          }
                        }}
                      >
                        <div className="notif-item-top">
                          <span className="notif-item-title">{item.title}</span>
                          <span className="notif-item-time">{item.timeLabel}</span>
                        </div>
                        <p className="notif-item-msg">{item.message}</p>
                        {(item.actionTab ? onNavigateTab : onOpenAddTrade) && (
                          <button
                            type="button"
                            className="notif-journal-cta"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMarkOneRead(item.id);
                              setIsOpen(false);
                              if (item.actionTab && onNavigateTab) {
                                onNavigateTab(item.actionTab);
                              } else if (onOpenAddTrade) {
                                onOpenAddTrade();
                              }
                            }}
                          >
                            <Plus size={13} />
                            <span>{item.ctaLabel || "Journal Today's Trade"}</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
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

              {settings.enabled && (
                <>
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
                    />
                  </div>

                  {/* 3. Reminder Sound Selector with Play/Pause button per option */}
                  <div className="notif-setting-field">
                    <label className="notif-setting-label" htmlFor="tj-reminder-sound">
                      {settings.sound === 'none' ? <VolumeX size={14} /> : <Volume2 size={14} />}
                      <span>Reminder Sound</span>
                    </label>
                    <div className="notif-sound-picker">
                      <button
                        type="button"
                        id="tj-reminder-sound"
                        className={`notif-sound-trigger${isSoundMenuOpen ? ' open' : ''}`}
                        onClick={() => setIsSoundMenuOpen((prev) => !prev)}
                        aria-expanded={isSoundMenuOpen}
                        aria-haspopup="listbox"
                      >
                        <span className="notif-sound-trigger-label">{selectedSoundOption?.label}</span>
                        <ChevronDown size={15} className="notif-sound-chevron" />
                      </button>

                      {isSoundMenuOpen && (
                        <div className="notif-sound-menu" role="listbox" aria-label="Reminder Sound Options">
                          {REMINDER_SOUND_OPTIONS.map((opt) => {
                            const isSelected = settings.sound === opt.id;
                            const isPlayingThis = playingSoundId === opt.id;
                            return (
                              <div
                                key={opt.id}
                                className={`notif-sound-option${isSelected ? ' selected' : ''}${isPlayingThis ? ' playing' : ''}`}
                              >
                                <button
                                  type="button"
                                  role="option"
                                  aria-selected={isSelected}
                                  className="notif-sound-option-select"
                                  onClick={() => handleSelectSound(opt.id)}
                                >
                                  <Check
                                    size={13}
                                    className={`notif-sound-check${isSelected ? ' visible' : ''}`}
                                  />
                                  <span className="notif-sound-option-label">{opt.label}</span>
                                </button>

                                {opt.id !== 'none' && (
                                  <button
                                    type="button"
                                    className={`notif-sound-mini-btn ${isPlayingThis ? 'pause' : 'play'}`}
                                    onClick={() => handleToggleSoundPreview(opt.id)}
                                    title={isPlayingThis ? `Pause ${opt.label}` : `Play ${opt.label}`}
                                    aria-label={isPlayingThis ? `Pause ${opt.label}` : `Play ${opt.label}`}
                                  >
                                    {isPlayingThis ? <Pause size={11} /> : <Play size={11} />}
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Device Notification Permission Status */}
                  {deviceSupported && devicePerm === 'granted' && osDeliveryBlocked && (
                    <div className="notif-perm-inline-note blocked">
                      <span>
                        Chrome allowed alerts, but Windows/Mac OS blocked display. Enable notifications for your browser in System Settings → Notifications.
                      </span>
                    </div>
                  )}
                  {deviceSupported && devicePerm === 'default' && (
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
                  {deviceSupported && devicePerm === 'denied' && (
                    <div className="notif-perm-inline-note blocked">
                      <span>Notifications are blocked in browser/app settings.</span>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
