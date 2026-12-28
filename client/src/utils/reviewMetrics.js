/**
 * Pure quantitative performance, strength-edge, and avoidance-risk calculations
 * shared by Performance Reviews and unit tests.
 */

import {
  normalizeTradeResult,
  getTradeProfitUSD,
  getTradeR,
  getLocalTodayDateString,
  isValidCalendarDate,
  isCompletedTrade
} from './tradeClassification.js';
import {
  formatAuditTradeDate,
  getDisciplineGradeFromScore,
  getDisciplineRingGeometry
} from './tradeAuditModalMetrics.js';

export { normalizeTradeResult, getTradeProfitUSD, getTradeR, getDisciplineGradeFromScore, getDisciplineRingGeometry };

export const getTradeDisciplineScore = (trade) => {
  if (!trade || trade.disciplineScore === undefined || trade.disciplineScore === null || trade.disciplineScore === '') {
    return 100;
  }
  const num = Number(trade.disciplineScore);
  return Number.isNaN(num) ? 100 : num;
};

export const isEarlyExitTrade = (trade) => {
  if (!trade) return false;
  return trade.earlyExitFlag === 1 || Boolean(trade.reasonEarlyExit && String(trade.reasonEarlyExit).trim() !== '' && String(trade.reasonEarlyExit).trim() !== 'None');
};

export const isMistakeFreeTrade = (trade) => {
  if (!trade || !Array.isArray(trade.mistakes) || trade.mistakes.length === 0) return true;
  const realMistakes = trade.mistakes.filter(m => m && m !== 'None');
  return realMistakes.length === 0;
};

/**
 * Aggregates trades into quantitative performance buckets (Session, Day, Setup, Instrument)
 * with profit factor, win/loss rates, expectancy ($), and avg R-multiple.
 */
export const buildBucketStats = (tradesList = [], getKeyFn) => {
  const map = {};
  for (const trade of tradesList) {
    const key = getKeyFn(trade);
    if (!key) continue;

    if (!map[key]) {
      map[key] = {
        name: key,
        count: 0,
        profit: 0,
        rSum: 0,
        grossProfit: 0,
        grossLoss: 0,
        wins: 0,
        losses: 0,
        be: 0
      };
    }

    const bucket = map[key];
    const profit = getTradeProfitUSD(trade);
    const result = normalizeTradeResult(trade);

    bucket.count += 1;
    bucket.profit += profit;
    bucket.rSum += getTradeR(trade);

    if (profit > 0) bucket.grossProfit += profit;
    else if (profit < 0) bucket.grossLoss += Math.abs(profit);

    if (result === 'WIN') bucket.wins += 1;
    else if (result === 'LOSS') bucket.losses += 1;
    else if (result === 'BE') bucket.be += 1;
  }

  return Object.values(map).map((b) => ({
    ...b,
    winRate: b.count > 0 ? (b.wins / b.count) * 100 : 0,
    lossRate: b.count > 0 ? (b.losses / b.count) * 100 : 0,
    avgProfit: b.count > 0 ? b.profit / b.count : 0,
    avgR: b.count > 0 ? b.rSum / b.count : 0,
    profitFactor: b.grossLoss > 0 ? b.grossProfit / b.grossLoss : (b.grossProfit > 0 ? Infinity : 0)
  }));
};

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const getTradeWeekday = (trade) => {
  if (!trade?.date) return '';
  const dateOnly = String(trade.date).trim().slice(0, 10);
  const parts = dateOnly.split('-');
  if (parts.length !== 3) return '';
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  return Number.isNaN(d.getDay()) ? '' : WEEKDAY_NAMES[d.getDay()];
};

export const getTradeSessionKey = (trade) => {
  const raw = (trade?.session && trade.session.trim()) || 'Unassigned';
  return raw.replace(/\s+session$/i, '').trim() || 'Unassigned';
};

export const getTradeInstrumentKey = (trade) => {
  return (trade?.instrument && String(trade.instrument).trim().toUpperCase()) || '';
};

/**
 * Negative expectancy bucket: genuinely net losing or losing more often than winning without positive edge.
 * Profitable buckets (net profit > 0) are never flagged as "to avoid".
 */
export const isDraggingBucket = (bucket) =>
  Boolean(bucket && bucket.count > 0 && (bucket.profit < 0 || (bucket.losses > bucket.wins && bucket.profit <= 0)));

/**
 * Positive expectancy bucket: strictly net profitable (profit > 0).
 */
export const isWinningBucket = (bucket) => Boolean(bucket && bucket.count > 0 && bucket.profit > 0);

const sortWorstFirst = (a, b) =>
  a.profit - b.profit || b.lossRate - a.lossRate || b.count - a.count;

const sortBestFirst = (a, b) =>
  b.profit - a.profit || b.winRate - a.winRate || b.avgR - a.avgR || b.count - a.count;

export const formatProfitFactor = (pf) => {
  if (pf === Infinity || pf >= 999999) return '∞';
  if (!Number.isFinite(pf) || pf <= 0) return '0.00';
  return pf.toFixed(2);
};

/**
 * Computes complete Avoidance (negative capital drains) and Winning Strengths (positive edges + habits)
 * across the audited trade set.
 */
export const computeReviewMatrices = (allTradesList = []) => {
  const trades = Array.isArray(allTradesList) ? allTradesList : [];
  const totalCount = trades.length;

  const sessionBuckets = buildBucketStats(trades, getTradeSessionKey);
  const dayBuckets = buildBucketStats(trades, getTradeWeekday);
  const setupBuckets = buildBucketStats(trades, (t) => (t?.setupRating && t.setupRating.trim()) || 'Unrated');
  const instrumentBuckets = buildBucketStats(trades, getTradeInstrumentKey);

  const pickAvoidAndStrength = (buckets, sortAvoid = sortWorstFirst) => {
    const dragging = buckets.filter(isDraggingBucket).sort(sortAvoid);
    const winning = buckets.filter(isWinningBucket).sort(sortBestFirst);
    return {
      hasAvoid: dragging.length > 0,
      avoid: dragging[0] || null,
      allAvoid: dragging,
      hasStrength: winning.length > 0,
      best: winning[0] || null
    };
  };

  // Prefer flagging lower-tier setups when setup losses are tied cleanly
  const sortSetupAvoid = (a, b) => {
    if ((a.profit < 0) !== (b.profit < 0)) return a.profit < 0 ? -1 : 1;
    if (a.profit !== b.profit) return a.profit - b.profit;
    const aHigh = a.name === 'A+' || a.name === 'A';
    const bHigh = b.name === 'A+' || b.name === 'A';
    if (aHigh !== bHigh) return aHigh ? 1 : -1;
    return b.lossRate - a.lossRate || b.count - a.count;
  };

  const session = pickAvoidAndStrength(sessionBuckets);
  const day = pickAvoidAndStrength(dayBuckets);
  const setup = pickAvoidAndStrength(setupBuckets, sortSetupAvoid);
  const instrument = pickAvoidAndStrength(instrumentBuckets);

  // Portfolio-wide quantitative edge & execution discipline + behavioral/mistake leaks
  let grossProfit = 0;
  let grossLoss = 0;
  let winTradeCount = 0;
  let lossTradeCount = 0;
  let profitWinCount = 0;
  let profitLossCount = 0;
  let totalR = 0;
  let disciplineSum = 0;
  let mistakeFreeCount = 0;
  let planHoldCount = 0;
  let earlyExitCount = 0;
  let lowDisciplineCount = 0;
  const mistakeStatsMap = {};

  for (const t of trades) {
    const profit = getTradeProfitUSD(t);
    const result = normalizeTradeResult(t);
    if (profit > 0) {
      grossProfit += profit;
      profitWinCount += 1;
    } else if (profit < 0) {
      grossLoss += Math.abs(profit);
      profitLossCount += 1;
    }

    if (result === 'WIN') winTradeCount += 1;
    else if (result === 'LOSS') lossTradeCount += 1;

    totalR += getTradeR(t);
    const dScore = getTradeDisciplineScore(t);
    disciplineSum += dScore;
    if (dScore < 75) lowDisciplineCount += 1;

    if (isMistakeFreeTrade(t)) {
      mistakeFreeCount += 1;
    } else {
      const uniqueTradeMistakes = new Set(
        (t.mistakes || []).map((m) => String(m || '').trim()).filter((m) => m && m !== 'None')
      );
      uniqueTradeMistakes.forEach((m) => {
        if (!mistakeStatsMap[m]) {
          mistakeStatsMap[m] = { name: m, count: 0, profit: 0, losses: 0 };
        }
        mistakeStatsMap[m].count += 1;
        mistakeStatsMap[m].profit += profit;
        if (result === 'LOSS') mistakeStatsMap[m].losses += 1;
      });
    }

    if (isEarlyExitTrade(t)) earlyExitCount += 1;
    else planHoldCount += 1;
  }

  const netProfit = grossProfit - grossLoss;
  const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : (grossProfit > 0 ? Infinity : 0);
  const avgWin = profitWinCount > 0 ? grossProfit / profitWinCount : 0;
  const avgLoss = profitLossCount > 0 ? grossLoss / profitLossCount : 0;
  const payoffRatio = avgLoss > 0 ? avgWin / avgLoss : (avgWin > 0 ? Infinity : 0);
  const expectancyUSD = totalCount > 0 ? netProfit / totalCount : 0;
  const avgR = totalCount > 0 ? totalR / totalCount : 0;
  const winRate = totalCount > 0 ? (winTradeCount / totalCount) * 100 : 0;
  const lossRate = totalCount > 0 ? (lossTradeCount / totalCount) * 100 : 0;

  const avgDiscipline = totalCount > 0 ? Math.round(disciplineSum / totalCount) : 0;
  const mistakeFreePct = totalCount > 0 ? (mistakeFreeCount / totalCount) * 100 : 0;
  const mistakeRatePct = totalCount > 0 ? ((totalCount - mistakeFreeCount) / totalCount) * 100 : 0;
  const planHoldPct = totalCount > 0 ? (planHoldCount / totalCount) * 100 : 0;
  const earlyExitPct = totalCount > 0 ? (earlyExitCount / totalCount) * 100 : 0;
  const lowDisciplinePct = totalCount > 0 ? (lowDisciplineCount / totalCount) * 100 : 0;

  const rankedMistakes = Object.values(mistakeStatsMap)
    .map((m) => ({
      ...m,
      lossRate: m.count > 0 ? (m.losses / m.count) * 100 : 0
    }))
    .sort((a, b) => a.profit - b.profit || b.count - a.count);
  const topMistake = rankedMistakes[0] || null;

  return {
    totalCount,
    hasAudits: totalCount > 0,
    avoidance: {
      session: session.avoid,
      hasSessionToAvoid: session.hasAvoid,
      allSessionsPositive: sessionBuckets.length > 0 && sessionBuckets.every(b => b.profit > 0),
      day: day.avoid,
      hasDayToAvoid: day.hasAvoid,
      allDaysPositive: dayBuckets.length > 0 && dayBuckets.every(b => b.profit > 0),
      setup: setup.avoid,
      hasSetupToAvoid: setup.hasAvoid,
      allSetupsPositive: setupBuckets.length > 0 && setupBuckets.every(b => b.profit > 0),
      instrument: instrument.avoid,
      hasInstrumentToAvoid: instrument.hasAvoid,
      allInstrumentsPositive: instrumentBuckets.length > 0 && instrumentBuckets.every(b => b.profit > 0),
      allSessions: session.allAvoid,
      allDays: day.allAvoid,
      allSetups: setup.allAvoid,
      allInstruments: instrument.allAvoid,
      edgeLeak: {
        grossLoss,
        avgLoss,
        avgWin,
        lossCount: lossTradeCount,
        lossRate,
        profitFactor,
        payoffRatio,
        expectancyUSD,
        avgR,
        hasNegativeEdge: totalCount > 0 && ((grossLoss > 0 && profitFactor < 1) || expectancyUSD < 0),
        hasInvertedPayoff: grossLoss > 0 && avgWin > 0 && avgLoss > avgWin
      },
      disciplineLeak: {
        topMistake,
        rankedMistakes,
        hasTopMistake: Boolean(topMistake),
        mistakeCount: totalCount - mistakeFreeCount,
        mistakeRatePct,
        earlyExitCount,
        earlyExitPct,
        lowDisciplineCount,
        lowDisciplinePct,
        hasDisciplineLeak: Boolean(topMistake) || earlyExitCount > 0 || lowDisciplineCount > 0
      },
      hasAnyRisk: Boolean(
        session.hasAvoid ||
        day.hasAvoid ||
        setup.hasAvoid ||
        instrument.hasAvoid ||
        (grossLoss > 0 && (profitFactor < 1 || (avgWin > 0 && avgLoss > avgWin))) ||
        topMistake ||
        earlyExitCount > 0
      )
    },
    strengths: {
      session: session.best,
      hasBestSession: session.hasStrength,
      day: day.best,
      hasBestDay: day.hasStrength,
      setup: setup.best,
      hasBestSetup: setup.hasStrength,
      instrument: instrument.best,
      hasBestInstrument: instrument.hasStrength,
      edge: {
        grossProfit,
        grossLoss,
        netProfit,
        profitFactor,
        payoffRatio,
        expectancyUSD,
        avgR,
        winRate,
        hasPositiveEdge: netProfit > 0 || payoffRatio >= 1.25 || winRate >= 50
      },
      habits: {
        avgDiscipline,
        mistakeFreePct,
        planHoldPct,
        mistakeFreeCount,
        planHoldCount,
        hasStrongHabits: totalCount > 0 && (avgDiscipline >= 75 || mistakeFreePct >= 75 || planHoldPct >= 75)
      }
    }
  };
};

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const REVIEW_PERIOD_OPTIONS = [
  { key: 'daily', label: 'Daily', fullLabel: 'Daily Performance Review', days: 1 },
  { key: 'weekly', label: 'Weekly', fullLabel: 'Weekly Rolling Audit (7 Days)', days: 7 },
  { key: 'monthly', label: 'Monthly', fullLabel: 'Monthly Macro Audit (30 Days)', days: 30 },
  { key: 'yearly', label: 'Yearly', fullLabel: '1 Year Macro Audit (365 Days)', days: 365 }
];

export const computePeriodDateWindow = (periodKey = 'daily', referenceTodayStr = null) => {
  const todayStr = isValidCalendarDate(referenceTodayStr)
    ? referenceTodayStr.trim()
    : getLocalTodayDateString();

  const [y, m, d] = todayStr.split('-').map(Number);
  const utcEnd = new Date(Date.UTC(y, m - 1, d));

  const offsetDays = periodKey === 'weekly'
    ? 7
    : periodKey === 'monthly'
      ? 30
      : periodKey === 'yearly'
        ? 365
        : 0;

  const utcStart = new Date(utcEnd);
  utcStart.setUTCDate(utcEnd.getUTCDate() - offsetDays);
  const startDate = utcStart.toISOString().slice(0, 10);

  return {
    startDate,
    endDate: todayStr
  };
};

export const formatReviewDateRange = (startDate, endDate, periodKey = 'daily') => {
  const start = String(startDate || '').trim().slice(0, 10);
  const end = String(endDate || '').trim().slice(0, 10);
  if (!isValidCalendarDate(end)) return '';
  if (periodKey === 'daily' || !isValidCalendarDate(start) || start === end) {
    return formatAuditTradeDate(end);
  }

  const [sy, sm, sd] = start.split('-').map(Number);
  const [ey, em, ed] = end.split('-').map(Number);
  const startNoYear = `${sd} ${MONTHS_SHORT[sm - 1]}`;
  const endFull = `${ed} ${MONTHS_SHORT[em - 1]} ${ey}`;

  return sy === ey
    ? `${startNoYear} – ${endFull}`
    : `${startNoYear} ${sy} – ${endFull}`;
};

export const filterTradesForReviewPeriod = (trades = [], periodKey = 'daily', referenceTodayStr = null) => {
  if (!Array.isArray(trades) || trades.length === 0) return [];
  const { startDate, endDate } = computePeriodDateWindow(periodKey, referenceTodayStr);
  const tradeDateOf = (t) => String(t?.date || '').trim().slice(0, 10);

  return trades.filter((t) => {
    const dt = tradeDateOf(t);
    return dt >= startDate && dt <= endDate;
  });
};

export const buildFallbackPeriodReview = (trades = [], periodKey = 'daily', referenceTodayStr = null) => {
  const dateRange = computePeriodDateWindow(periodKey, referenceTodayStr);
  const periodTrades = filterTradesForReviewPeriod(trades, periodKey, referenceTodayStr);
  const completedTrades = periodTrades.filter(isCompletedTrade);

  if (!completedTrades.length) {
    return {
      hasData: false,
      tradeCount: 0,
      wins: 0,
      losses: 0,
      be: 0,
      winRate: 0,
      totalR: 0,
      avgR: 0,
      totalProfitUSD: 0,
      avgProfitUSD: 0,
      avgDiscipline: 0,
      earlyExits: 0,
      earlyExitPct: 0,
      bestTrade: null,
      worstTrade: null,
      hasLosses: false,
      dateRange
    };
  }

  const count = completedTrades.length;
  const wins = completedTrades.filter((t) => normalizeTradeResult(t) === 'WIN').length;
  const losses = completedTrades.filter((t) => normalizeTradeResult(t) === 'LOSS').length;
  const be = completedTrades.filter((t) => normalizeTradeResult(t) === 'BE').length;
  const totalR = completedTrades.reduce((sum, t) => sum + getTradeR(t), 0);
  const avgR = totalR / count;
  const winRate = (wins / count) * 100;
  const earlyExits = completedTrades.filter(isEarlyExitTrade).length;
  const avgDiscipline = completedTrades.reduce((sum, t) => sum + getTradeDisciplineScore(t), 0) / count;
  const totalProfitUSD = completedTrades.reduce((sum, t) => sum + getTradeProfitUSD(t), 0);
  const avgProfitUSD = totalProfitUSD / count;

  const winningTrades = completedTrades.filter((t) => normalizeTradeResult(t) === 'WIN');
  const bestTrade = winningTrades.length > 0
    ? [...winningTrades].sort((a, b) => getTradeProfitUSD(b) - getTradeProfitUSD(a))[0]
    : null;

  const losingTrades = completedTrades.filter((t) => normalizeTradeResult(t) === 'LOSS');
  const worstTrade = losingTrades.length > 0
    ? [...losingTrades].sort((a, b) => getTradeProfitUSD(a) - getTradeProfitUSD(b))[0]
    : null;

  return {
    hasData: true,
    tradeCount: count,
    wins,
    losses,
    be,
    winRate,
    totalR,
    avgR,
    totalProfitUSD,
    avgProfitUSD,
    earlyExits,
    earlyExitPct: (earlyExits / count) * 100,
    avgDiscipline,
    bestTrade,
    worstTrade,
    hasLosses: losses > 0,
    dateRange
  };
};

export const resolveWeaknessCategoryState = ({
  hasAudits,
  hasAvoid,
  allPositive,
  primaryItem,
  allItems = []
}) => {
  if (!hasAudits) {
    return { status: 'insufficient', primary: null, items: [] };
  }
  if (hasAvoid && primaryItem) {
    const extras = Array.isArray(allItems) && allItems.length > 0 ? allItems : [primaryItem];
    return { status: 'weakness', primary: primaryItem, items: extras };
  }
  if (allPositive) {
    return { status: 'clear', primary: null, items: [] };
  }
  return { status: 'insufficient', primary: null, items: [] };
};
