import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REMINDER_SOUND_OPTIONS,
  DEFAULT_REMINDER_SETTINGS,
  parseTimeToMinutes,
  formatTimeDisplay12h,
  getReminderUserDisplayName,
  formatReminderMessage,
  shouldTriggerDailyReminder,
  isDeviceNotificationsSupported,
  getDeviceNotificationPermission,
  playReminderSound,
  stopReminderSound,
  showDeviceNotification
} from '../src/utils/reminderHelper.js';

test('keeps browser & phone notifications enabled by default and exposes safe permission helpers', async () => {
  assert.equal(DEFAULT_REMINDER_SETTINGS.enabled, true);
  assert.equal(DEFAULT_REMINDER_SETTINGS.browserPush, true);
  assert.equal(isDeviceNotificationsSupported(), false);
  assert.equal(await getDeviceNotificationPermission(), 'unsupported');
});

test('formats reminder user name cleanly and produces personalized daily reminder copy', () => {
  assert.equal(getReminderUserDisplayName({ name: 'Suman Singh (Admin)' }), 'Suman Singh');
  assert.equal(getReminderUserDisplayName({ name: 'Pro Trader (Demo)' }), 'Pro Trader');
  assert.equal(getReminderUserDisplayName({ userId: '@alex' }), '@alex');
  assert.equal(getReminderUserDisplayName(null), 'Trader');

  assert.equal(
    formatReminderMessage({ name: 'Suman Singh (Admin)' }),
    "Hey Suman Singh, it's time to journ your trade"
  );
  assert.equal(
    formatReminderMessage({ name: 'Rahul' }),
    "Hey Rahul, it's time to journ your trade"
  );
});

test('parses HH:mm reminder times and formats 12-hour display', () => {
  assert.equal(parseTimeToMinutes('00:00'), 0);
  assert.equal(parseTimeToMinutes('20:30'), 1230);
  assert.equal(parseTimeToMinutes('23:59'), 1439);
  assert.equal(parseTimeToMinutes('25:00'), null);
  assert.equal(parseTimeToMinutes('bad'), null);

  assert.equal(formatTimeDisplay12h('00:05'), '12:05 AM');
  assert.equal(formatTimeDisplay12h('12:00'), '12:00 PM');
  assert.equal(formatTimeDisplay12h('20:30'), '8:30 PM');
});

test('shouldTriggerDailyReminder obeys on/off state, 15m window, and once-per-day lock', () => {
  const targetDayExact = new Date(2026, 11, 22, 20, 30, 0);
  const targetDayPlus10 = new Date(2026, 11, 22, 20, 40, 0);
  const targetDayEarly = new Date(2026, 11, 22, 20, 29, 0);
  const targetDayStale = new Date(2026, 11, 22, 20, 46, 0);
  const nextDayExact = new Date(2026, 11, 23, 20, 30, 0);

  assert.equal(
    shouldTriggerDailyReminder({ enabled: false, time: '20:30', lastTriggeredDate: '' }, targetDayExact),
    false
  );
  assert.equal(
    shouldTriggerDailyReminder({ enabled: true, time: '20:30', lastTriggeredDate: '' }, targetDayEarly),
    false
  );
  assert.equal(
    shouldTriggerDailyReminder({ enabled: true, time: '20:30', lastTriggeredDate: '' }, targetDayExact),
    true
  );
  assert.equal(
    shouldTriggerDailyReminder({ enabled: true, time: '20:30', lastTriggeredDate: '' }, targetDayPlus10),
    true
  );
  assert.equal(
    shouldTriggerDailyReminder({ enabled: true, time: '20:30', lastTriggeredDate: '' }, targetDayStale),
    false
  );
  assert.equal(
    shouldTriggerDailyReminder({ enabled: true, time: '20:30', lastTriggeredDate: '2026-12-22' }, targetDayExact),
    false
  );
  assert.equal(
    shouldTriggerDailyReminder({ enabled: true, time: '20:30', lastTriggeredDate: '2026-12-22' }, nextDayExact),
    true
  );
  assert.ok(REMINDER_SOUND_OPTIONS.some((o) => o.id === 'chime'));
  assert.ok(REMINDER_SOUND_OPTIONS.some((o) => o.id === 'none'));
  const audible = REMINDER_SOUND_OPTIONS.filter((o) => o.id !== 'none');
  assert.ok(audible.length >= 10, `Expected at least 10 audible sound options, got ${audible.length}`);
  assert.equal(new Set(REMINDER_SOUND_OPTIONS.map((o) => o.id)).size, REMINDER_SOUND_OPTIONS.length);
});

test('showDeviceNotification handles desktop onshow, onerror fallback, and requireInteraction', async () => {
  const noWin = await showDeviceNotification({ body: 'Test' });
  assert.deepEqual(noWin, { shown: false, via: 'none', osBlocked: false });

  const prevWindow = globalThis.window;
  const prevNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const created = [];

  class MockNotification {
    static permission = 'granted';
    constructor(title, options) {
      this.title = title;
      this.options = options;
      created.push(this);
    }
    close() { }
  }

  globalThis.window = {
    location: { origin: 'https://tradejourn.in' },
    Notification: MockNotification,
    focus: () => { }
  };
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
  });

  try {
    const showPromise = showDeviceNotification({ body: 'Reminder ready' });
    assert.equal(created.length, 1);
    assert.equal(created[0].options.requireInteraction, true);
    assert.equal(created[0].options.icon, 'https://tradejourn.in/favicon.png?v=2');
    created[0].onshow();
    assert.deepEqual(await showPromise, { shown: true, via: 'desktop', osBlocked: false });

    const errorPromise = showDeviceNotification({ body: 'Reminder blocked' });
    assert.equal(created.length, 2);
    created[1].onerror();
    assert.deepEqual(await errorPromise, { shown: false, via: 'desktop', osBlocked: true });
  } finally {
    globalThis.window = prevWindow;
    if (prevNavDesc) {
      Object.defineProperty(globalThis, 'navigator', prevNavDesc);
    }
  }
});

test('playReminderSound and stopReminderSound manage active audio cleanly', () => {
  assert.equal(stopReminderSound(), false);
  const prevWindow = globalThis.window;
  let closedCount = 0;

  class MockAudioContext {
    constructor() {
      this.state = 'running';
      this.currentTime = 0;
      this.destination = {};
    }
    createGain() {
      return {
        gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {} },
        connect() {}
      };
    }
    createOscillator() {
      return {
        type: 'sine',
        frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
        start() {},
        stop() {}
      };
    }
    createDynamicsCompressor() {
      return {
        threshold: { setValueAtTime() {} },
        knee: { setValueAtTime() {} },
        ratio: { setValueAtTime() {} },
        attack: { setValueAtTime() {} },
        release: { setValueAtTime() {} },
        connect() {}
      };
    }
    close() {
      this.state = 'closed';
      closedCount += 1;
      return Promise.resolve();
    }
  }

  globalThis.window = { AudioContext: MockAudioContext };
  try {
    let endedCount = 0;
    const started = playReminderSound('market_bell', { onEnded: () => { endedCount += 1; } });
    assert.equal(started, true);
    assert.equal(stopReminderSound(), true);
    assert.equal(closedCount, 1);
    assert.equal(endedCount, 1);
    assert.equal(stopReminderSound(), false);
  } finally {
    globalThis.window = prevWindow;
  }
});
