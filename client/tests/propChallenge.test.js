import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PROP_GOAL,
  isDemoAccount,
  loadCachedPropGoal,
  saveCachedPropGoal,
  clearPropChallengeNotificationLock,
  evaluatePropChallengeState,
  maybeNotifyPropChallengeCompleted
} from '../src/utils/propChallenge.js';
import {
  getReminderScopeKey,
  loadNotifications
} from '../src/utils/reminderHelper.js';

const createMockStorage = () => {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
    clear: () => { store.clear(); }
  };
};

test('counts only trades created AFTER prop challenge is enabled and ignores previous trades', () => {
  const enableTime = '2026-12-26T10:00:00.000Z';
  const trades = [
    // Previous trades before challenge enable MUST NOT be counted
    { result: 'WIN', rr: 3, pips: 50, takeProfit: 9000, date: '2026-12-20', createdAt: '2026-12-20T09:00:00.000Z', isPropTrade: true },
    { result: 'LOSS', rr: 1, pips: -30, takeProfit: -3000, date: '2026-12-26', createdAt: '2026-12-26T09:59:58.000Z', isPropTrade: true },
    // Trades logged after enabling MUST be counted
    { result: 'WIN', rr: 2, pips: 30, takeProfit: 2600, date: '2026-12-26', createdAt: '2026-12-26T10:05:00.000Z', isPropTrade: true },
    { result: 'WIN', rr: 2, pips: 25, takeProfit: 1400, date: '2026-12-27', createdAt: '2026-12-27T10:05:00.000Z', isPropTrade: true },
    { result: 'LOSS', rr: 1, pips: -15, takeProfit: -400, date: '2026-12-28', createdAt: '2026-12-28T10:05:00.000Z', isPropTrade: true },
    { result: 'WIN', rr: 2, pips: 30, takeProfit: 1500, date: '2026-12-29', createdAt: '2026-12-29T10:05:00.000Z', isPropTrade: true },
    { result: 'WIN', rr: 1.5, pips: 20, takeProfit: 900, date: '2026-12-30', createdAt: '2026-12-30T10:05:00.000Z', isPropTrade: true },
    // Explicitly excluded personal trade
    { result: 'WIN', rr: 5, pips: 100, takeProfit: 9999, date: '2026-12-30', createdAt: '2026-12-30T11:00:00.000Z', isPropTrade: false }
  ];

  // OFF state evaluates to zeroes
  const offMetrics = evaluatePropChallengeState({ ...DEFAULT_PROP_GOAL, isChallengeActive: false }, null, trades);
  assert.equal(offMetrics.totalNetProfitUSD, 0);
  assert.equal(offMetrics.uniqueTradingDays, 0);
  assert.equal(offMetrics.isPassed, false);

  // Immediately after enabling ON before any new trade -> $0 (previous trades excluded)
  const rightAfterEnable = evaluatePropChallengeState(
    { ...DEFAULT_PROP_GOAL, isChallengeActive: true, challengeStartedAt: enableTime },
    null,
    trades.slice(0, 2)
  );
  assert.equal(rightAfterEnable.challengeTradesCount, 0);
  assert.equal(rightAfterEnable.totalNetProfitUSD, 0);
  assert.equal(rightAfterEnable.uniqueTradingDays, 0);

  // After new prop trades are logged post-enable -> counts ONLY post-enable prop trades
  const onMetrics = evaluatePropChallengeState(
    { ...DEFAULT_PROP_GOAL, isChallengeActive: true, challengeStartedAt: enableTime },
    null,
    trades
  );

  assert.equal(onMetrics.challengeTradesCount, 5);
  assert.equal(onMetrics.totalNetProfitUSD, 6000);
  assert.equal(onMetrics.uniqueTradingDays, 5);
  assert.equal(onMetrics.worstDailyLossUSD, 400);
  assert.equal(onMetrics.bestSingleTradeProfit, 2600);
  assert.equal(Number(onMetrics.consistencyCurrentPct.toFixed(2)), 40.63);
  assert.equal(onMetrics.targetMet, true);
  assert.equal(onMetrics.minDaysMet, true);
  assert.equal(onMetrics.consistencyBreached, false);
  assert.equal(onMetrics.isPassed, true);
  assert.equal(onMetrics.isFailed, false);
});

test('uses authoritative serverChallengeSummary when available and rejects breached limits', () => {
  const goal = {
    isChallengeActive: true,
    challengeStartedAt: null,
    accountSize: 50000,
    profitTarget: 5000,
    maxLoss: 5000,
    maxDailyLoss: 2500,
    hasConsistencyRule: true,
    consistencyPct: 50,
    minTradingDays: 5
  };

  const serverSummaryBreached = {
    challengeTradesCount: 40,
    totalNetProfitUSD: 7200,
    currentOverallLoss: 0,
    worstDailyLossUSD: 2800,
    worstDailyLossDate: '2026-12-18',
    todayNetPnL: 450,
    bestSingleTradeProfit: 1200,
    totalGrossProfit: 10000,
    uniqueTradingDays: 12
  };

  const metrics = evaluatePropChallengeState(goal, serverSummaryBreached, []);
  assert.equal(metrics.dailyLossBreached, true);
  assert.equal(metrics.isFailed, true);
  assert.equal(metrics.isPassed, false);
});

test('persists Prop Challenge ON state per user including Demo accounts until explicitly turned OFF', () => {
  const prevStorage = globalThis.localStorage;
  globalThis.localStorage = createMockStorage();
  try {
    const demoUser = { _id: 'demo_123', email: 'protrader@tradejourn.com', role: 'demo', isDemo: true, name: 'Pro Trader (Demo)' };
    const realUser = { _id: 'user_456', email: 'trader@example.com', role: 'user', name: 'Alex' };

    assert.equal(isDemoAccount(demoUser), true);
    assert.equal(isDemoAccount(realUser), false);

    saveCachedPropGoal(demoUser, { ...DEFAULT_PROP_GOAL, isChallengeActive: true, profitTarget: 2500 });
    saveCachedPropGoal(realUser, { ...DEFAULT_PROP_GOAL, isChallengeActive: false });

    const loadedDemo = loadCachedPropGoal(demoUser);
    const loadedReal = loadCachedPropGoal(realUser);
    assert.equal(loadedDemo.isChallengeActive, true);
    assert.equal(loadedDemo.profitTarget, 2500);
    assert.equal(loadedReal.isChallengeActive, false);

    // Demo stays ON until explicitly disabled
    saveCachedPropGoal(demoUser, { ...loadedDemo, isChallengeActive: false });
    assert.equal(loadCachedPropGoal(demoUser).isChallengeActive, false);
  } finally {
    globalThis.localStorage = prevStorage;
  }
});

test('fires push + bell notification once when Prop Firm Challenge completes and avoids spam on reload', async () => {
  const prevStorage = globalThis.localStorage;
  const prevWindow = globalThis.window;
  globalThis.localStorage = createMockStorage();

  const dispatchedEvents = [];
  globalThis.window = {
    location: { origin: 'https://tradejourn.in' },
    dispatchEvent: (evt) => {
      dispatchedEvents.push(evt?.type);
      return true;
    },
    CustomEvent: class CustomEvent {
      constructor(type, init = {}) {
        this.type = type;
        this.detail = init.detail;
      }
    }
  };
  globalThis.CustomEvent = globalThis.window.CustomEvent;

  try {
    const user = { _id: 'user_999', name: 'Suman' };
    const scopeKey = getReminderScopeKey(user);
    const toasts = [];
    const passedMetrics = evaluatePropChallengeState(
      { ...DEFAULT_PROP_GOAL, isChallengeActive: true, profitTarget: 5000, minTradingDays: 5 },
      {
        challengeTradesCount: 18,
        totalNetProfitUSD: 5400,
        currentOverallLoss: 0,
        worstDailyLossUSD: 300,
        worstDailyLossDate: '2026-12-10',
        todayNetPnL: 650,
        bestSingleTradeProfit: 1100,
        totalGrossProfit: 6500,
        uniqueTradingDays: 7
      }
    );

    assert.equal(passedMetrics.isPassed, true);

    const first = await maybeNotifyPropChallengeCompleted({
      user,
      metrics: passedMetrics,
      showToast: (payload) => toasts.push(payload)
    });
    assert.equal(first.triggered, true);
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0].title, 'Prop Firm Challenge Passed!');
    assert.match(toasts[0].message, /Congratulations Suman!/);

    const bellItems = loadNotifications(scopeKey);
    assert.equal(bellItems.length, 1);
    assert.equal(bellItems[0].type, 'prop_challenge_complete');
    assert.equal(bellItems[0].actionTab, 'goals');
    assert.ok(dispatchedEvents.includes('tradejourn:notifications-updated'));

    // Second check in same completed cycle must NOT re-trigger notification
    const second = await maybeNotifyPropChallengeCompleted({
      user,
      metrics: passedMetrics,
      showToast: (payload) => toasts.push(payload)
    });
    assert.equal(second.triggered, false);
    assert.equal(second.reason, 'already_notified');
    assert.equal(toasts.length, 1);
    assert.equal(loadNotifications(scopeKey).length, 1);

    // Clearing lock (e.g., Challenge Reset or OFF->ON) allows notifying cleanly on next pass
    clearPropChallengeNotificationLock(user);
    const third = await maybeNotifyPropChallengeCompleted({
      user,
      metrics: passedMetrics,
      showToast: (payload) => toasts.push(payload)
    });
    assert.equal(third.triggered, true);
    assert.equal(toasts.length, 2);
  } finally {
    globalThis.localStorage = prevStorage;
    globalThis.window = prevWindow;
  }
});
