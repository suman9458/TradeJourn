/**
 * Shared Prop Firm Challenge evaluation, persistence, and completion notification helpers.
 * Used identically by GoalsView and AuthenticatedApp so calculations and alerts never diverge.
 */

import {
  normalizeTradeResult,
  getTradeProfitUSD,
  isCompletedTrade,
  getLocalTodayDateString
} from './tradeClassification.js';
import {
  getReminderScopeKey,
  getReminderUserDisplayName,
  loadReminderSettings,
  pushAppNotification,
  playReminderSound,
  showDeviceNotification
} from './reminderHelper.js';

export const DEFAULT_PROP_GOAL = {
  isChallengeActive: false,
  challengeStartedAt: null,
  accountSize: 50000,
  profitTarget: 5000,
  maxLoss: 5000,
  maxDailyLoss: 2500,
  hasConsistencyRule: true,
  consistencyPct: 50,
  minTradingDays: 5
};

const toNum = (val, fallback) => {
  if (val === undefined || val === null || val === '') return fallback;
  const num = Number(val);
  return Number.isFinite(num) ? num : fallback;
};

export const isDemoAccount = (user) => Boolean(
  user?.isDemo ||
  user?.role === 'demo' ||
  user?.email === 'protrader@tradejourn.com'
);

export const getPropChallengeStorageKey = (user) => (
  `tradejourn_prop_goal_state_${getReminderScopeKey(user)}`
);

export const getPropCompletionStorageKey = (user) => (
  `tradejourn_prop_completed_key_${getReminderScopeKey(user)}`
);

export const sanitizePropGoalState = (raw = {}) => {
  const consistencyPctVal = toNum(raw?.consistencyPct, DEFAULT_PROP_GOAL.consistencyPct);
  const hasConsistencyRule = raw?.hasConsistencyRule !== undefined
    ? Boolean(raw.hasConsistencyRule)
    : consistencyPctVal > 0;
  const startAt = raw?.challengeStartedAt instanceof Date
    ? (!Number.isNaN(raw.challengeStartedAt.getTime()) ? raw.challengeStartedAt.toISOString() : null)
    : (raw?.challengeStartedAt && String(raw.challengeStartedAt).trim() !== ''
      ? String(raw.challengeStartedAt)
      : null);

  return {
    isChallengeActive: Boolean(raw?.isChallengeActive),
    challengeStartedAt: startAt,
    accountSize: toNum(raw?.accountSize, DEFAULT_PROP_GOAL.accountSize),
    profitTarget: toNum(raw?.profitTarget, DEFAULT_PROP_GOAL.profitTarget),
    maxLoss: toNum(raw?.maxLoss, DEFAULT_PROP_GOAL.maxLoss),
    maxDailyLoss: toNum(raw?.maxDailyLoss, DEFAULT_PROP_GOAL.maxDailyLoss),
    hasConsistencyRule,
    consistencyPct: consistencyPctVal,
    minTradingDays: Math.max(0, Math.round(toNum(raw?.minTradingDays, DEFAULT_PROP_GOAL.minTradingDays)))
  };
};

export const loadCachedPropGoal = (user) => {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(getPropChallengeStorageKey(user));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return sanitizePropGoalState(parsed);
  } catch {
    return null;
  }
};

export const saveCachedPropGoal = (user, goalState) => {
  if (typeof localStorage === 'undefined' || !goalState) return;
  try {
    const clean = sanitizePropGoalState(goalState);
    localStorage.setItem(getPropChallengeStorageKey(user), JSON.stringify(clean));
  } catch {
    // Ignore quota / private mode failures
  }
};

export const clearPropChallengeNotificationLock = (user) => {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(getPropCompletionStorageKey(user));
  } catch {
    // Ignore storage failures
  }
};

export const evaluatePropChallengeState = (goal = {}, serverChallengeSummary = null, fallbackTrades = []) => {
  const cleanGoal = sanitizePropGoalState(goal);
  const {
    isChallengeActive,
    challengeStartedAt,
    accountSize,
    profitTarget,
    maxLoss,
    maxDailyLoss,
    hasConsistencyRule,
    consistencyPct,
    minTradingDays
  } = cleanGoal;

  let totalNetProfitUSD = 0;
  let totalGrossProfit = 0;
  let bestSingleTradeProfit = 0;
  let currentOverallLoss = 0;
  let worstDailyLossUSD = 0;
  let worstDailyLossDate = null;
  let todayNetPnL = 0;
  let todayDailyLossUSD = 0;
  let uniqueTradingDays = 0;
  let challengeTradesCount = 0;

  if (isChallengeActive && serverChallengeSummary) {
    totalNetProfitUSD = Number(serverChallengeSummary.totalNetProfitUSD || 0);
    totalGrossProfit = Number(serverChallengeSummary.totalGrossProfit || 0);
    bestSingleTradeProfit = Number(serverChallengeSummary.bestSingleTradeProfit || 0);
    currentOverallLoss = Number(serverChallengeSummary.currentOverallLoss || 0);
    worstDailyLossUSD = Number(serverChallengeSummary.worstDailyLossUSD || 0);
    worstDailyLossDate = serverChallengeSummary.worstDailyLossDate || null;
    todayNetPnL = Number(serverChallengeSummary.todayNetPnL || 0);
    todayDailyLossUSD = todayNetPnL < 0 ? Math.abs(todayNetPnL) : 0;
    uniqueTradingDays = Number(serverChallengeSummary.uniqueTradingDays || 0);
    challengeTradesCount = Number(serverChallengeSummary.challengeTradesCount || 0);
  } else if (isChallengeActive && Array.isArray(fallbackTrades)) {
    const startTimeMs = challengeStartedAt ? new Date(challengeStartedAt).getTime() : 0;
    const hasValidStart = Number.isFinite(startTimeMs) && startTimeMs > 0;
    const challengeTrades = fallbackTrades.filter((t) => {
      if (!t || t.isPropTrade === false || !isCompletedTrade(t)) return false;
      if (!hasValidStart) return true;

      if (t.createdAt) {
        const cTime = new Date(t.createdAt).getTime();
        if (!Number.isNaN(cTime)) return cTime >= startTimeMs;
      }

      if (t.date) {
        const timeStr = t.time || '00:00';
        const pDate = new Date(`${String(t.date).slice(0, 10)}T${timeStr}:00`).getTime();
        if (!Number.isNaN(pDate)) return pDate >= startTimeMs;
        return String(t.date).slice(0, 10) >= getLocalTodayDateString(new Date(startTimeMs));
      }

      return false;
    });

    const dailyProfitsMap = {};
    const dailyTradesCountMap = {};
    const sortedTrades = [...challengeTrades].sort(
      (a, b) => new Date(a.date || a.createdAt || 0) - new Date(b.date || b.createdAt || 0)
    );

    sortedTrades.forEach((t) => {
      const pnl = getTradeProfitUSD(t);
      totalNetProfitUSD += pnl;

      if (normalizeTradeResult(t) === 'WIN' && pnl > 0) {
        totalGrossProfit += pnl;
        if (pnl > bestSingleTradeProfit) {
          bestSingleTradeProfit = pnl;
        }
      }

      let dateKey = t.date ? String(t.date).slice(0, 10) : '';
      if (!dateKey && t.createdAt) {
        dateKey = getLocalTodayDateString(new Date(t.createdAt));
      }
      if (dateKey) {
        dailyProfitsMap[dateKey] = (dailyProfitsMap[dateKey] || 0) + pnl;
        dailyTradesCountMap[dateKey] = (dailyTradesCountMap[dateKey] || 0) + 1;
      }
    });

    currentOverallLoss = Math.max(0, -totalNetProfitUSD);
    Object.entries(dailyProfitsMap).forEach(([dateKey, dayPnl]) => {
      const dayLoss = dayPnl < 0 ? Math.abs(dayPnl) : 0;
      if (dayLoss > worstDailyLossUSD) {
        worstDailyLossUSD = dayLoss;
        worstDailyLossDate = dateKey;
      }
    });

    const todayStr = getLocalTodayDateString();
    todayNetPnL = dailyProfitsMap[todayStr] ?? 0;
    todayDailyLossUSD = todayNetPnL < 0 ? Math.abs(todayNetPnL) : 0;
    uniqueTradingDays = Object.keys(dailyTradesCountMap).filter((d) => dailyTradesCountMap[d] > 0).length;
    challengeTradesCount = challengeTrades.length;
  }

  const consistencyCurrentPct = totalGrossProfit > 0 ? (bestSingleTradeProfit / totalGrossProfit) * 100 : 0;

  const targetMet = isChallengeActive && (
    profitTarget > 0 ? totalNetProfitUSD >= profitTarget : (challengeTradesCount > 0 && totalNetProfitUSD >= 0)
  );
  const maxLossBreached = isChallengeActive && currentOverallLoss > maxLoss;
  const dailyLossBreached = isChallengeActive && worstDailyLossUSD > maxDailyLoss;
  const consistencyBreached = isChallengeActive && hasConsistencyRule && (consistencyCurrentPct > consistencyPct && totalGrossProfit > 0);
  const minDaysMet = isChallengeActive && (
    minTradingDays > 0 ? uniqueTradingDays >= minTradingDays : challengeTradesCount > 0
  );

  const isPassed = isChallengeActive && targetMet && !maxLossBreached && !dailyLossBreached && !consistencyBreached && minDaysMet;
  const isFailed = isChallengeActive && (maxLossBreached || dailyLossBreached);

  return {
    isChallengeActive,
    challengeStartedAt,
    accountSize,
    profitTarget,
    maxLoss,
    maxDailyLoss,
    hasConsistencyRule,
    consistencyPct,
    minTradingDays,
    totalNetProfitUSD,
    currentOverallLoss,
    worstDailyLossUSD,
    worstDailyLossDate,
    todayNetPnL,
    todayDailyLossUSD,
    bestSingleTradeProfit,
    totalGrossProfit,
    consistencyCurrentPct,
    uniqueTradingDays,
    challengeTradesCount,
    targetMet,
    maxLossBreached,
    dailyLossBreached,
    consistencyBreached,
    minDaysMet,
    isPassed,
    isFailed
  };
};

export const buildPropChallengeCycleKey = (metrics) => {
  if (!metrics) return '';
  return [
    metrics.challengeStartedAt || 'all',
    metrics.accountSize,
    metrics.profitTarget,
    metrics.maxLoss,
    metrics.maxDailyLoss,
    metrics.hasConsistencyRule ? 1 : 0,
    metrics.consistencyPct,
    metrics.minTradingDays
  ].join('|');
};

const defaultUsdFormatter = (val, showSign = false) => {
  const n = Number(val || 0);
  const absFormatted = Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: showSign ? 2 : 0 });
  if (showSign) return `${n >= 0 ? '+' : '-'}$${absFormatted}`;
  return `$${absFormatted}`;
};

/**
 * Fires once per challenge cycle completion: updates NotificationBell feed,
 * plays audio cue, shows toast, and dispatches native OS / PWA / APK push notification.
 */
export const maybeNotifyPropChallengeCompleted = async ({
  user,
  metrics,
  formatCurrency,
  showToast,
  onOpenGoals
}) => {
  if (!metrics || !metrics.isChallengeActive) {
    return { triggered: false, reason: 'inactive' };
  }

  const completionKey = getPropCompletionStorageKey(user);

  if (!metrics.isPassed || metrics.isFailed) {
    // Re-arm so if trader crosses target later (or adjusts rules), completion notifies cleanly
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.removeItem(completionKey);
      } catch {
        // Ignore storage failures
      }
    }
    return { triggered: false, reason: 'not_passed' };
  }

  const cycleKey = buildPropChallengeCycleKey(metrics);
  if (typeof localStorage !== 'undefined') {
    try {
      if (localStorage.getItem(completionKey) === cycleKey) {
        return { triggered: false, reason: 'already_notified' };
      }
      localStorage.setItem(completionKey, cycleKey);
    } catch {
      // Proceed even if storage write fails
    }
  }

  const scopeKey = getReminderScopeKey(user);
  const name = getReminderUserDisplayName(user);
  const acctText = typeof formatCurrency === 'function'
    ? formatCurrency(metrics.accountSize, { showSign: false, decimals: 0 })
    : defaultUsdFormatter(metrics.accountSize, false);
  const pnlText = typeof formatCurrency === 'function'
    ? formatCurrency(metrics.totalNetProfitUSD, { showSign: true, decimals: 2 })
    : defaultUsdFormatter(metrics.totalNetProfitUSD, true);

  const dayCount = metrics.uniqueTradingDays || 0;
  const message = `Congratulations ${name}! You completed your ${acctText} Prop Firm Challenge (${pnlText} across ${dayCount} trading day${dayCount === 1 ? '' : 's'}).`;

  pushAppNotification(scopeKey, {
    type: 'prop_challenge_complete',
    title: 'Prop Firm Challenge Completed!',
    message,
    actionTab: 'goals',
    ctaLabel: 'View Prop Challenge',
    dedupeKey: `prop-pass-${cycleKey}`
  });

  const reminderSettings = loadReminderSettings(scopeKey);
  if (reminderSettings?.sound && reminderSettings.sound !== 'none') {
    playReminderSound(reminderSettings.sound);
  }

  if (typeof showToast === 'function') {
    showToast({
      type: 'success',
      title: 'Prop Firm Challenge Passed!',
      message,
      actionHint: 'Click to view Prop Challenge →',
      dedupeKey: `toast-prop-pass-${cycleKey}`,
      durationMs: 20000,
      onClick: () => {
        if (typeof onOpenGoals === 'function') onOpenGoals();
      }
    });
  }

  const delivery = await showDeviceNotification({
    title: 'Prop Firm Challenge Passed!',
    body: message,
    tag: 'tradejourn-prop-complete',
    url: '/?tab=goals',
    messageType: 'OPEN_GOALS',
    onClick: () => {
      if (typeof onOpenGoals === 'function') onOpenGoals();
    }
  });

  return { triggered: true, cycleKey, message, delivery };
};
