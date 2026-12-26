export const REMINDER_SOUND_OPTIONS = [
  { id: 'chime', label: 'Bell Chime (Default)' },
  { id: 'market_bell', label: 'Market Open Bell (Loud)' },
  { id: 'digital_alarm', label: 'Loud Digital Alarm' },
  { id: 'classic_ringer', label: 'Classic Desk Bell (Loud)' },
  { id: 'urgent_beacon', label: 'Urgent Attention Ping' },
  { id: 'double_horn', label: 'High-Volume Dual Chime' },
  { id: 'crystal', label: 'Crystal Alert' },
  { id: 'triple', label: 'Triple Ding' },
  { id: 'pulse', label: 'Soft Pulse' },
  { id: 'sonar_ping', label: 'Radar Sonar Ping' },
  { id: 'power_chord', label: 'Bold Fanfare' },
  { id: 'cyber_alert', label: 'Cyber Terminal Alert' },
  { id: 'none', label: 'Silent (Visual Only)' }
];

export const DEFAULT_REMINDER_SETTINGS = {
  enabled: true,
  time: '20:30',
  sound: 'chime',
  browserPush: true,
  lastTriggeredDate: ''
};

export const getLocalDateKey = (d = new Date()) => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const parseTimeToMinutes = (hhmm) => {
  if (typeof hhmm !== 'string') return null;
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
};

export const formatTimeDisplay12h = (hhmm) => {
  const mins = parseTimeToMinutes(hhmm);
  if (mins === null) return hhmm || '8:30 PM';
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
};

export const getReminderUserDisplayName = (user) => {
  if (!user) return 'Trader';
  const rawName = String(user.name || '').replace(/\s*\((Demo|Admin)\)\s*$/i, '').trim();
  if (rawName) return rawName;
  const rawId = String(user.userId || user.username || '').trim();
  if (rawId) return rawId;
  return 'Trader';
};

export const formatReminderMessage = (user) => {
  const name = getReminderUserDisplayName(user);
  return `Hey ${name}, it's time to journ your trade`;
};

/**
 * Determines whether the daily reminder should fire at `now` (within a 15-minute window
 * from the configured target HH:mm, and at most once per local calendar date).
 */
export const shouldTriggerDailyReminder = (settings, now = new Date()) => {
  if (!settings || settings.enabled !== true) return false;
  const targetMinutes = parseTimeToMinutes(settings.time);
  if (targetMinutes === null) return false;

  const todayKey = getLocalDateKey(now);
  if (settings.lastTriggeredDate === todayKey) return false;

  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  return nowMinutes >= targetMinutes && nowMinutes < targetMinutes + 15;
};

export const getReminderScopeKey = (user) => (
  String(user?._id || user?.id || user?.userId || 'guest')
);

export const loadReminderSettings = (scope) => {
  try {
    const raw = localStorage.getItem(`tradejourn_reminder_settings_${scope}`);
    if (!raw) return { ...DEFAULT_REMINDER_SETTINGS };
    const parsed = JSON.parse(raw);
    const soundValid = REMINDER_SOUND_OPTIONS.some((o) => o.id === parsed?.sound);
    const timeValid = parseTimeToMinutes(parsed?.time) !== null;
    return {
      enabled: parsed?.enabled !== undefined ? Boolean(parsed.enabled) : DEFAULT_REMINDER_SETTINGS.enabled,
      time: timeValid ? parsed.time : DEFAULT_REMINDER_SETTINGS.time,
      sound: soundValid ? parsed.sound : DEFAULT_REMINDER_SETTINGS.sound,
      browserPush: Boolean(parsed?.browserPush),
      lastTriggeredDate: typeof parsed?.lastTriggeredDate === 'string' ? parsed.lastTriggeredDate : ''
    };
  } catch {
    return { ...DEFAULT_REMINDER_SETTINGS };
  }
};

export const saveReminderSettings = (scope, settings) => {
  try {
    localStorage.setItem(`tradejourn_reminder_settings_${scope}`, JSON.stringify(settings));
  } catch {
    // Ignore storage quota / private mode failures
  }
};

export const loadNotifications = (scope) => {
  try {
    const raw = localStorage.getItem(`tradejourn_notifications_${scope}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 25) : [];
  } catch {
    return [];
  }
};

export const saveNotifications = (scope, list) => {
  try {
    localStorage.setItem(`tradejourn_notifications_${scope}`, JSON.stringify((list || []).slice(0, 25)));
  } catch {
    // Ignore storage quota / private mode failures
  }
};

export const pushAppNotification = (scope, entry = {}) => {
  if (!scope || !entry?.message || typeof localStorage === 'undefined') return null;
  const now = new Date();
  const existing = loadNotifications(scope);
  if (entry.dedupeKey && existing.some((item) => item.dedupeKey === entry.dedupeKey)) {
    return null;
  }

  const item = {
    id: entry.id || `ntf_${now.getTime()}_${Math.random().toString(36).slice(2, 6)}`,
    type: entry.type || 'info',
    title: entry.title || 'TradeJourn Notification',
    message: entry.message,
    createdAt: now.toISOString(),
    timeLabel: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true }),
    read: false,
    actionTab: entry.actionTab || null,
    ctaLabel: entry.ctaLabel || null,
    dedupeKey: entry.dedupeKey || undefined
  };

  const nextList = [item, ...existing].slice(0, 25);
  saveNotifications(scope, nextList);

  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('tradejourn:notifications-updated', {
      detail: { scopeKey: scope, notifications: nextList, latest: item }
    }));
  }
  return item;
};

let activeSoundHandle = null;

/**
 * Stops any currently playing reminder sound preview cleanly.
 */
export const stopReminderSound = () => {
  const handle = activeSoundHandle;
  if (!handle) return false;
  activeSoundHandle = null;

  if (handle.timer) {
    clearTimeout(handle.timer);
  }
  try {
    if (handle.masterGain && handle.ctx && handle.ctx.state !== 'closed') {
      handle.masterGain.gain.cancelScheduledValues(handle.ctx.currentTime);
      handle.masterGain.gain.setValueAtTime(0, handle.ctx.currentTime);
    }
    if (handle.ctx && typeof handle.ctx.close === 'function' && handle.ctx.state !== 'closed') {
      handle.ctx.close().catch(() => {});
    }
  } catch {
    // Ignore AudioContext close failures
  }
  if (typeof handle.onEnded === 'function') {
    handle.onEnded();
  }
  return true;
};

/**
 * Plays rich, loud Web Audio reminder tones normalized safely through a limiter/compressor
 * so alerts stay clear and audible on both laptop and phone speakers without clipping.
 */
export const playReminderSound = (soundId = 'chime', options = {}) => {
  stopReminderSound();
  if (!soundId || soundId === 'none' || typeof window === 'undefined') return false;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return false;

  const onEnded = typeof options?.onEnded === 'function' ? options.onEnded : null;

  try {
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      ctx.resume().catch(() => { });
    }

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.95, ctx.currentTime);

    let outputNode = masterGain;
    if (typeof ctx.createDynamicsCompressor === 'function') {
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-12, ctx.currentTime);
      compressor.knee.setValueAtTime(12, ctx.currentTime);
      compressor.ratio.setValueAtTime(6, ctx.currentTime);
      compressor.attack.setValueAtTime(0.003, ctx.currentTime);
      compressor.release.setValueAtTime(0.18, ctx.currentTime);
      masterGain.connect(compressor);
      compressor.connect(ctx.destination);
      outputNode = masterGain;
    } else {
      masterGain.connect(ctx.destination);
    }

    let maxDurationSec = 1.0;

    const scheduleTone = (freq, startOffset, duration, type = 'triangle', peakGain = 0.65, endFreq = null) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
      if (endFreq && endFreq > 0) {
        osc.frequency.exponentialRampToValueAtTime(endFreq, ctx.currentTime + startOffset + duration);
      }
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + startOffset);
      gain.gain.exponentialRampToValueAtTime(peakGain, ctx.currentTime + startOffset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + startOffset + duration);
      osc.connect(gain);
      gain.connect(outputNode);
      osc.start(ctx.currentTime + startOffset);
      osc.stop(ctx.currentTime + startOffset + duration + 0.03);
      maxDurationSec = Math.max(maxDurationSec, startOffset + duration + 0.05);
    };

    if (soundId === 'market_bell') {
      // Loud classic trading floor bell burst
      for (let i = 0; i < 6; i += 1) {
        const t = i * 0.08;
        scheduleTone(1396.91, t, 0.14, 'triangle', 0.85);
        scheduleTone(2793.83, t, 0.12, 'sine', 0.55);
      }
      scheduleTone(1396.91, 0.52, 0.55, 'triangle', 0.78);
    } else if (soundId === 'digital_alarm') {
      // Sharp loud twin-beep alarm
      [0, 0.24, 0.48].forEach((t) => {
        scheduleTone(1480, t, 0.14, 'square', 0.55);
        scheduleTone(1975.53, t + 0.06, 0.11, 'triangle', 0.75);
      });
    } else if (soundId === 'classic_ringer') {
      // Bold high-SPL desk bell strike + overtone ring
      scheduleTone(1174.66, 0, 0.65, 'triangle', 0.88);
      scheduleTone(2349.32, 0, 0.55, 'sine', 0.62);
      scheduleTone(1174.66, 0.35, 0.75, 'triangle', 0.82);
    } else if (soundId === 'urgent_beacon') {
      // Strong rising attention sweep
      scheduleTone(784, 0, 0.22, 'sawtooth', 0.48, 1318.5);
      scheduleTone(784, 0.28, 0.25, 'sawtooth', 0.52, 1567.98);
      scheduleTone(1567.98, 0.55, 0.38, 'triangle', 0.78);
    } else if (soundId === 'double_horn') {
      // Full-body loud dual-octave strike
      scheduleTone(523.25, 0, 0.32, 'triangle', 0.85);
      scheduleTone(1046.5, 0, 0.32, 'triangle', 0.75);
      scheduleTone(659.25, 0.24, 0.48, 'triangle', 0.88);
      scheduleTone(1318.51, 0.24, 0.48, 'sine', 0.68);
    } else if (soundId === 'crystal') {
      scheduleTone(880, 0, 0.24, 'triangle', 0.7);
      scheduleTone(1174.66, 0.12, 0.28, 'triangle', 0.74);
      scheduleTone(1567.98, 0.24, 0.48, 'triangle', 0.78);
      scheduleTone(3135.96, 0.24, 0.36, 'sine', 0.4);
    } else if (soundId === 'pulse') {
      scheduleTone(523.25, 0, 0.34, 'triangle', 0.68);
      scheduleTone(659.25, 0.2, 0.44, 'triangle', 0.72);
    } else if (soundId === 'triple') {
      scheduleTone(880, 0, 0.16, 'triangle', 0.76);
      scheduleTone(880, 0.19, 0.16, 'triangle', 0.78);
      scheduleTone(1174.66, 0.38, 0.38, 'triangle', 0.85);
      scheduleTone(2349.32, 0.38, 0.3, 'sine', 0.45);
    } else if (soundId === 'sonar_ping') {
      scheduleTone(987.77, 0, 0.6, 'sine', 0.84);
      scheduleTone(493.88, 0, 0.6, 'triangle', 0.52);
      scheduleTone(987.77, 0.48, 0.55, 'sine', 0.52);
    } else if (soundId === 'power_chord') {
      scheduleTone(523.25, 0, 0.2, 'triangle', 0.74);
      scheduleTone(659.25, 0.11, 0.22, 'triangle', 0.76);
      scheduleTone(783.99, 0.22, 0.24, 'triangle', 0.8);
      scheduleTone(1046.5, 0.34, 0.55, 'triangle', 0.88);
    } else if (soundId === 'cyber_alert') {
      [920, 1240, 1580, 2093].forEach((hz, idx) => {
        scheduleTone(hz, idx * 0.08, 0.18, 'sawtooth', 0.45);
      });
      scheduleTone(2093, 0.36, 0.35, 'triangle', 0.76);
    } else {
      // Default 'chime' (loud harmonic bell chime)
      scheduleTone(659.25, 0, 0.38, 'triangle', 0.76);
      scheduleTone(987.77, 0.13, 0.5, 'triangle', 0.82);
      scheduleTone(1975.53, 0.13, 0.4, 'sine', 0.42);
    }

    const finishDelayMs = Math.max(850, Math.round(maxDurationSec * 1000) + 200);
    const handle = { ctx, masterGain, onEnded, timer: null };
    activeSoundHandle = handle;

    handle.timer = setTimeout(() => {
      if (activeSoundHandle === handle) {
        activeSoundHandle = null;
        if (typeof ctx.close === 'function' && ctx.state !== 'closed') {
          ctx.close().catch(() => {});
        }
        if (typeof onEnded === 'function') {
          onEnded();
        }
      }
    }, finishDelayMs);
    return true;
  } catch {
    return false;
  }
};

// ============================================================================
// CROSS-PLATFORM DEVICE PERMISSIONS (Desktop Browser, Android PWA, Phone APK)
// ============================================================================

let swRegisterPromise = null;

export const getNativeApkLocalNotifications = () => {
  if (typeof window === 'undefined') return null;
  return window.Capacitor?.Plugins?.LocalNotifications || null;
};

export const getCustomAndroidBridge = () => {
  if (typeof window === 'undefined') return null;
  return window.AndroidNotificationBridge || window.AndroidNotifications || null;
};

export const isDeviceNotificationsSupported = () => {
  if (typeof window === 'undefined') return false;
  return Boolean(
    getNativeApkLocalNotifications() ||
    getCustomAndroidBridge() ||
    'Notification' in window ||
    ('serviceWorker' in navigator && 'PushManager' in window)
  );
};

export const getDeviceNotificationPermission = async () => {
  if (typeof window === 'undefined') return 'unsupported';

  const localNotifs = getNativeApkLocalNotifications();
  if (localNotifs && typeof localNotifs.checkPermissions === 'function') {
    try {
      const status = await localNotifs.checkPermissions();
      const val = status?.display;
      if (val === 'granted') return 'granted';
      if (val === 'denied') return 'denied';
      return 'default';
    } catch {
      // Fall back to Web Notifications API
    }
  }

  const androidBridge = getCustomAndroidBridge();
  if (androidBridge && typeof androidBridge.hasPermission === 'function') {
    try {
      return androidBridge.hasPermission() ? 'granted' : 'default';
    } catch {
      // Ignore bridge error
    }
  }

  if ('Notification' in window) {
    return window.Notification.permission || 'default';
  }

  return 'unsupported';
};

export const registerNotificationServiceWorker = async () => {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration('/');
    if (existing?.active) return existing;
    if (!swRegisterPromise) {
      swRegisterPromise = navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then(async (reg) => {
          if (reg?.active) return reg;
          const readyReg = await Promise.race([
            navigator.serviceWorker.ready,
            new Promise((resolve) => setTimeout(() => resolve(reg), 2000))
          ]);
          return readyReg || reg;
        })
        .catch(() => null);
    }
    return await swRegisterPromise;
  } catch {
    return null;
  }
};

export const requestDeviceNotificationPermission = async () => {
  if (typeof window === 'undefined') return 'unsupported';

  // Ensure service worker is registered ahead of Android Chrome / TWA APK notifications
  registerNotificationServiceWorker().catch(() => null);

  const localNotifs = getNativeApkLocalNotifications();
  if (localNotifs && typeof localNotifs.requestPermissions === 'function') {
    try {
      const res = await localNotifs.requestPermissions();
      if (res?.display === 'granted') return 'granted';
      if (res?.display === 'denied') return 'denied';
    } catch {
      // Continue to web Notification API
    }
  }

  const androidBridge = getCustomAndroidBridge();
  if (androidBridge && typeof androidBridge.requestPermission === 'function') {
    try {
      const ok = androidBridge.requestPermission();
      if (ok === true) return 'granted';
    } catch {
      // Ignore bridge error
    }
  }

  if ('Notification' in window && typeof window.Notification.requestPermission === 'function') {
    try {
      return await window.Notification.requestPermission();
    } catch {
      return window.Notification.permission || 'default';
    }
  }

  return 'unsupported';
};

export const showDeviceNotification = async ({
  title = 'TradeJourn Reminder',
  body,
  tag = 'tradejourn-daily-reminder',
  url = '/dashboard?action=add-trade',
  messageType = 'OPEN_ADD_TRADE',
  onClick = null
}) => {
  if (typeof window === 'undefined' || !body) {
    return { shown: false, via: 'none', osBlocked: false };
  }
  const uniqueTag = `${tag}_${Date.now()}`;
  const origin = typeof window.location?.origin === 'string' && window.location.origin !== 'null'
    ? window.location.origin
    : '';
  const iconUrl = origin ? `${origin}/favicon.png?v=2` : '/favicon.png?v=2';
  const badgeUrl = origin ? `${origin}/favicon-32x32.png?v=2` : '/favicon-32x32.png?v=2';

  const invokeClickHandler = () => {
    if (typeof window.focus === 'function') window.focus();
    if (typeof onClick === 'function') onClick();
  };

  // 1. Native Capacitor Android/iOS APK notification
  const localNotifs = getNativeApkLocalNotifications();
  if (localNotifs && typeof localNotifs.schedule === 'function') {
    try {
      await localNotifs.schedule({
        notifications: [{
          id: Math.floor(Date.now() % 1000000) + 1000,
          title,
          body,
          smallIcon: 'ic_stat_icon_config_sample',
          sound: 'default',
          extra: { action: messageType === 'OPEN_GOALS' ? 'open-goals' : 'add-trade' }
        }]
      });
      return { shown: true, via: 'capacitor', osBlocked: false };
    } catch {
      // Fall through cleanly
    }
  }

  // 2. Custom Android WebView JavaScript Interface APK bridge
  const androidBridge = getCustomAndroidBridge();
  if (androidBridge && typeof androidBridge.showNotification === 'function') {
    try {
      androidBridge.showNotification(title, body);
      return { shown: true, via: 'android-bridge', osBlocked: false };
    } catch {
      // Fall through cleanly
    }
  }

  if (!('Notification' in window) || window.Notification.permission !== 'granted') {
    return { shown: false, via: 'permission', osBlocked: false };
  }

  const showViaServiceWorker = async () => {
    try {
      const reg = await registerNotificationServiceWorker();
      if (reg && reg.active && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: iconUrl,
          badge: badgeUrl,
          tag: uniqueTag,
          renotify: true,
          requireInteraction: true,
          vibrate: [200, 100, 200],
          data: { url, messageType }
        });
        return true;
      }
    } catch {
      // SW unavailable or rejected
    }
    return false;
  };

  // 3. Desktop Browser Notification API (Windows Action Center & macOS Notification Center)
  // On Android / mobile WebViews `new Notification()` throws Illegal constructor, so use SW there.
  const isAndroidUa = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent || '');
  if (!isAndroidUa) {
    try {
      const result = await new Promise((resolve) => {
        let settled = false;
        let timer = null;
        const finish = (res) => {
          if (settled) return;
          settled = true;
          if (timer) clearTimeout(timer);
          resolve(res);
        };

        const notif = new window.Notification(title, {
          body,
          icon: iconUrl,
          badge: badgeUrl,
          tag: uniqueTag,
          silent: false,
          requireInteraction: true
        });

        notif.onclick = () => {
          if (typeof notif.close === 'function') notif.close();
          invokeClickHandler();
        };

        notif.onshow = () => {
          finish({ shown: true, via: 'desktop', osBlocked: false });
        };

        notif.onerror = async () => {
          const swShown = await showViaServiceWorker();
          finish({ shown: swShown, via: swShown ? 'sw' : 'desktop', osBlocked: true });
        };

        timer = setTimeout(() => {
          finish({ shown: true, via: 'desktop', osBlocked: false });
        }, 1200);
      });

      if (result.shown || result.osBlocked) {
        return result;
      }
    } catch {
      // On browsers that disallow `new Notification()`, fall through to SW showNotification
    }
  }

  // 4. Active Service Worker showNotification (Android Chrome, Installed PWA & Android TWA APK)
  if (await showViaServiceWorker()) {
    return { shown: true, via: 'sw', osBlocked: false };
  }

  return { shown: false, via: 'none', osBlocked: false };
};

export const syncNativeApkDailySchedule = async (settings, message) => {
  const localNotifs = getNativeApkLocalNotifications();
  if (!localNotifs || typeof localNotifs.schedule !== 'function') return;

  try {
    if (typeof localNotifs.cancel === 'function') {
      await localNotifs.cancel({ notifications: [{ id: 90211 }] });
    }
    if (!settings?.enabled) return;

    const mins = parseTimeToMinutes(settings.time);
    if (mins === null) return;
    const hour = Math.floor(mins / 60);
    const minute = mins % 60;

    await localNotifs.schedule({
      notifications: [{
        id: 90211,
        title: 'TradeJourn Daily Reminder',
        body: message,
        schedule: {
          on: { hour, minute },
          repeats: true,
          allowWhileIdle: true
        }
      }]
    });
  } catch {
    // Non-critical native APK scheduling fallback
  }
};

export const markPostSignupNotificationPrompt = (scope) => {
  try {
    localStorage.setItem(`tradejourn_notif_signup_prompt_${scope}`, 'pending');
    localStorage.removeItem(`tradejourn_notif_prompt_dismissed_${scope}`);
  } catch {
    // Ignore storage errors
  }
};

export const consumePostSignupNotificationPrompt = (scope) => {
  try {
    const key = `tradejourn_notif_signup_prompt_${scope}`;
    const isPending = localStorage.getItem(key) === 'pending';
    if (isPending) localStorage.removeItem(key);
    return isPending;
  } catch {
    return false;
  }
};

export const isNotificationPromptDismissed = (scope) => {
  try {
    return localStorage.getItem(`tradejourn_notif_prompt_dismissed_${scope}`) === 'true';
  } catch {
    return false;
  }
};

export const dismissNotificationPrompt = (scope) => {
  try {
    localStorage.setItem(`tradejourn_notif_prompt_dismissed_${scope}`, 'true');
  } catch {
    // Ignore storage errors
  }
};
