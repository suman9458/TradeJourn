const Trade = require('../models/Trade');
const { fetchEvaluatedTradesForUser } = require('../services/verifiedTradeService');
const {
  normalizeTradeResult,
  isCompletedResult,
  getEffectiveProfitUSD,
  getEffectiveR,
  getEffectivePips,
  getReferenceDateWindow
} = require('../utils/tradeClassification');

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const getTradeWeekday = (dateVal) => {
  if (!dateVal) return '';
  const clean = String(dateVal).trim().slice(0, 10);
  const parts = clean.split('-').map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return '';
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return Number.isNaN(d.getUTCDay()) ? '' : WEEKDAY_NAMES[d.getUTCDay()];
};

const isEarlyExit = (t) =>
  Boolean(t && (t.earlyExitFlag === 1 || (t.reasonEarlyExit && String(t.reasonEarlyExit).trim() !== '' && String(t.reasonEarlyExit).trim() !== 'None')));

const isMistakeFree = (t) => {
  if (!t || !Array.isArray(t.mistakes) || t.mistakes.length === 0) return true;
  return t.mistakes.filter((m) => m && m !== 'None').length === 0;
};

const buildReviewBuckets = (list, getKeyFn) => {
  const map = {};
  for (const t of list) {
    const key = getKeyFn(t);
    if (!key) continue;
    if (!map[key]) {
      map[key] = { name: key, count: 0, profit: 0, rSum: 0, grossProfit: 0, grossLoss: 0, wins: 0, losses: 0, be: 0 };
    }
    const b = map[key];
    const profit = getEffectiveProfitUSD(t);
    const res = normalizeTradeResult(t);
    b.count += 1;
    b.profit += profit;
    b.rSum += getEffectiveR(t);
    if (profit > 0) b.grossProfit += profit;
    else if (profit < 0) b.grossLoss += Math.abs(profit);

    if (res === 'WIN') b.wins += 1;
    else if (res === 'LOSS') b.losses += 1;
    else if (res === 'BE') b.be += 1;
  }

  return Object.values(map).map((b) => ({
    ...b,
    winRate: b.count > 0 ? (b.wins / b.count) * 100 : 0,
    lossRate: b.count > 0 ? (b.losses / b.count) * 100 : 0,
    avgProfit: b.count > 0 ? b.profit / b.count : 0,
    avgR: b.count > 0 ? b.rSum / b.count : 0,
    profitFactor: b.grossLoss > 0 ? b.grossProfit / b.grossLoss : (b.grossProfit > 0 ? 999999 : 0)
  }));
};

const computeServerReviewMatrices = (completedList) => {
  if (!Array.isArray(completedList) || completedList.length === 0) {
    return null;
  }

  const sessions = buildReviewBuckets(completedList, (t) => (t.session || 'Unassigned').replace(/\s+session$/i, '').trim() || 'Unassigned');
  const days = buildReviewBuckets(completedList, (t) => getTradeWeekday(t.date));
  const setups = buildReviewBuckets(completedList, (t) => (t.setupRating || 'No Setup').trim());
  const instruments = buildReviewBuckets(completedList, (t) => (t.instrument ? String(t.instrument).trim().toUpperCase() : ''));

  const isDragging = (b) => Boolean(b && b.count > 0 && (b.profit < 0 || (b.losses > b.wins && b.profit <= 0)));
  const isWinning = (b) => Boolean(b && b.count > 0 && b.profit > 0);
  const sortWorst = (a, b) => a.profit - b.profit || b.lossRate - a.lossRate || b.count - a.count;
  const sortSetupWorst = (a, b) => {
    if ((a.profit < 0) !== (b.profit < 0)) return a.profit < 0 ? -1 : 1;
    if (a.profit !== b.profit) return a.profit - b.profit;
    const aHigh = a.name === 'A+' || a.name === 'A';
    const bHigh = b.name === 'A+' || b.name === 'A';
    if (aHigh !== bHigh) return aHigh ? 1 : -1;
    return b.lossRate - a.lossRate || b.count - a.count;
  };
  const sortBest = (a, b) => b.profit - a.profit || b.winRate - a.winRate || b.avgR - a.avgR || b.count - a.count;

  const draggingSessions = sessions.filter(isDragging).sort(sortWorst);
  const draggingDays = days.filter(isDragging).sort(sortWorst);
  const draggingSetups = setups.filter(isDragging).sort(sortSetupWorst);
  const draggingInstruments = instruments.filter(isDragging).sort(sortWorst);

  const badSession = draggingSessions[0] || null;
  const badDay = draggingDays[0] || null;
  const badSetup = draggingSetups[0] || null;
  const badInstrument = draggingInstruments[0] || null;
  const bestSession = sessions.filter(isWinning).sort(sortBest)[0] || null;
  const bestDay = days.filter(isWinning).sort(sortBest)[0] || null;
  const bestSetup = setups.filter(isWinning).sort(sortBest)[0] || null;
  const bestInstrument = instruments.filter(isWinning).sort(sortBest)[0] || null;

  let grossProfit = 0;
  let grossLoss = 0;
  let netProfit = 0;
  let totalR = 0;
  let winCount = 0;
  let lossCount = 0;
  let beCount = 0;
  let profitWinCount = 0;
  let profitLossCount = 0;
  let disciplineSum = 0;
  let mistakeFreeCount = 0;
  let planHoldCount = 0;
  let earlyExitCount = 0;
  let lowDisciplineCount = 0;
  const mistakeStatsMap = {};

  for (const t of completedList) {
    const p = getEffectiveProfitUSD(t);
    const res = normalizeTradeResult(t);
    netProfit += p;
    totalR += getEffectiveR(t);
    if (p > 0) {
      grossProfit += p;
      profitWinCount += 1;
    } else if (p < 0) {
      grossLoss += Math.abs(p);
      profitLossCount += 1;
    }

    if (res === 'WIN') winCount += 1;
    else if (res === 'LOSS') lossCount += 1;
    else if (res === 'BE') beCount += 1;

    const dScore = t.disciplineScore !== undefined && t.disciplineScore !== null ? Number(t.disciplineScore) : 100;
    const cleanScore = Number.isNaN(dScore) ? 100 : dScore;
    disciplineSum += cleanScore;
    if (cleanScore < 75) lowDisciplineCount += 1;

    if (isMistakeFree(t)) {
      mistakeFreeCount += 1;
    } else {
      const uniqueMistakes = new Set(
        (t.mistakes || []).map((m) => String(m || '').trim()).filter((m) => m && m !== 'None')
      );
      uniqueMistakes.forEach((m) => {
        if (!mistakeStatsMap[m]) {
          mistakeStatsMap[m] = { name: m, count: 0, profit: 0, losses: 0 };
        }
        mistakeStatsMap[m].count += 1;
        mistakeStatsMap[m].profit += p;
        if (res === 'LOSS') mistakeStatsMap[m].losses += 1;
      });
    }

    if (isEarlyExit(t)) earlyExitCount += 1;
    else planHoldCount += 1;
  }

  const count = completedList.length;
  const avgWin = profitWinCount > 0 ? grossProfit / profitWinCount : 0;
  const avgLoss = profitLossCount > 0 ? grossLoss / profitLossCount : 0;
  const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : (grossProfit > 0 ? 999999 : 0);
  const payoffRatio = avgLoss > 0 ? avgWin / avgLoss : (avgWin > 0 ? 999999 : 0);
  const expectancyUSD = netProfit / count;
  const avgR = totalR / count;
  const winRate = (winCount / count) * 100;
  const lossRate = (lossCount / count) * 100;
  const mistakeFreePct = (mistakeFreeCount / count) * 100;
  const mistakeRatePct = ((count - mistakeFreeCount) / count) * 100;
  const planHoldPct = (planHoldCount / count) * 100;
  const earlyExitPct = (earlyExitCount / count) * 100;
  const lowDisciplinePct = (lowDisciplineCount / count) * 100;

  const rankedMistakes = Object.values(mistakeStatsMap)
    .map((m) => ({
      ...m,
      lossRate: m.count > 0 ? (m.losses / m.count) * 100 : 0
    }))
    .sort((a, b) => a.profit - b.profit || b.count - a.count);
  const topMistake = rankedMistakes[0] || null;

  return {
    hasAudits: true,
    totalCount: count,
    avoidance: {
      hasAnyRisk: Boolean(
        badSession ||
        badDay ||
        badSetup ||
        badInstrument ||
        (grossLoss > 0 && (profitFactor < 1 || (avgWin > 0 && avgLoss > avgWin))) ||
        topMistake ||
        earlyExitCount > 0
      ),
      hasSessionToAvoid: Boolean(badSession),
      hasDayToAvoid: Boolean(badDay),
      hasSetupToAvoid: Boolean(badSetup),
      hasInstrumentToAvoid: Boolean(badInstrument),
      allSessionsPositive: !badSession && sessions.some(isWinning),
      allDaysPositive: !badDay && days.some(isWinning),
      allSetupsPositive: !badSetup && setups.some(isWinning),
      allInstrumentsPositive: !badInstrument && instruments.some(isWinning),
      session: badSession,
      day: badDay,
      setup: badSetup,
      instrument: badInstrument,
      allSessions: draggingSessions,
      allDays: draggingDays,
      allSetups: draggingSetups,
      allInstruments: draggingInstruments,
      edgeLeak: {
        grossLoss,
        avgLoss,
        avgWin,
        lossCount,
        lossRate,
        profitFactor,
        payoffRatio,
        expectancyUSD,
        avgR,
        hasNegativeEdge: Boolean((grossLoss > 0 && profitFactor < 1) || expectancyUSD < 0),
        hasInvertedPayoff: Boolean(grossLoss > 0 && avgWin > 0 && avgLoss > avgWin)
      },
      disciplineLeak: {
        topMistake,
        rankedMistakes,
        hasTopMistake: Boolean(topMistake),
        mistakeCount: count - mistakeFreeCount,
        mistakeRatePct,
        earlyExitCount,
        earlyExitPct,
        lowDisciplineCount,
        lowDisciplinePct,
        hasDisciplineLeak: Boolean(topMistake) || earlyExitCount > 0 || lowDisciplineCount > 0
      }
    },
    strengths: {
      hasBestSession: Boolean(bestSession),
      hasBestDay: Boolean(bestDay),
      hasBestSetup: Boolean(bestSetup),
      hasBestInstrument: Boolean(bestInstrument),
      session: bestSession,
      day: bestDay,
      setup: bestSetup,
      instrument: bestInstrument,
      edge: {
        count,
        wins: winCount,
        losses: lossCount,
        be: beCount,
        winRate,
        netProfit,
        grossProfit,
        grossLoss,
        expectancyUSD,
        avgR,
        profitFactor,
        avgWin,
        avgLoss,
        payoffRatio
      },
      habits: {
        avgDiscipline: disciplineSum / count,
        mistakeFreePct,
        planHoldPct
      }
    }
  };
};

// @desc    Get Daily, Rolling Weekly, Rolling Monthly, and Yearly reviews computed from ALL MongoDB trades
// @route   GET /api/reviews
// @access  Private
const getReviews = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const evaluated = await fetchEvaluatedTradesForUser(userId, { userId }, {
      sort: { date: -1, time: -1, _id: -1 },
      source: 'performance_reviews'
    });

    const completedTrades = evaluated.trustedTrades.filter((t) => isCompletedResult(t));
    const { todayStr, rolling7Start, rolling30Start, rolling365Start } = getReferenceDateWindow(req.query.todayDate);

    if (!completedTrades.length) {
      return res.json({
        success: true,
        integritySummary: evaluated.integritySummary,
        reviews: {
          daily: { hasData: false, tradeCount: 0, wins: 0, losses: 0, be: 0, dateRange: { startDate: todayStr, endDate: todayStr }, message: 'No trades recorded yet for review.' },
          weekly: { hasData: false, tradeCount: 0, wins: 0, losses: 0, be: 0, dateRange: { startDate: rolling7Start, endDate: todayStr }, message: 'No trades recorded yet for review.' },
          monthly: { hasData: false, tradeCount: 0, wins: 0, losses: 0, be: 0, dateRange: { startDate: rolling30Start, endDate: todayStr }, message: 'No trades recorded yet for review.' },
          yearly: { hasData: false, tradeCount: 0, wins: 0, losses: 0, be: 0, dateRange: { startDate: rolling365Start, endDate: todayStr }, message: 'No trades recorded yet for review.' },
          matrices: null
        }
      });
    }

    const dateOf = (t) => String(t?.date || '').trim().slice(0, 10);
    const dailyTrades = completedTrades.filter((t) => dateOf(t) === todayStr);
    const weeklyTrades = completedTrades.filter((t) => dateOf(t) >= rolling7Start && dateOf(t) <= todayStr);
    const monthlyTrades = completedTrades.filter((t) => dateOf(t) >= rolling30Start && dateOf(t) <= todayStr);
    const yearlyTrades = completedTrades.filter((t) => dateOf(t) >= rolling365Start && dateOf(t) <= todayStr);

    const buildReviewStats = (items, dateRange) => {
      if (!items.length) {
        return {
          hasData: false,
          tradeCount: 0,
          wins: 0,
          losses: 0,
          be: 0,
          dateRange,
          message: 'No trades recorded yet for this review period.'
        };
      }
      const count = items.length;
      const wins = items.filter((t) => normalizeTradeResult(t) === 'WIN').length;
      const losses = items.filter((t) => normalizeTradeResult(t) === 'LOSS').length;
      const be = items.filter((t) => normalizeTradeResult(t) === 'BE').length;
      const totalR = items.reduce((sum, t) => sum + getEffectiveR(t), 0);
      const avgR = totalR / count;
      const winRate = (wins / count) * 100;
      const earlyExits = items.filter(isEarlyExit).length;
      const avgDiscipline = items.reduce((sum, t) => {
        const rawScore = t.disciplineScore !== undefined && t.disciplineScore !== null && t.disciplineScore !== ''
          ? Number(t.disciplineScore)
          : 100;
        return sum + (Number.isNaN(rawScore) ? 100 : rawScore);
      }, 0) / count;
      const totalProfitUSD = items.reduce((sum, t) => sum + getEffectiveProfitUSD(t), 0);
      const avgProfitUSD = count ? totalProfitUSD / count : 0;

      const mistakeMap = {};
      items.flatMap((t) => t.mistakes || []).filter((m) => m && m !== 'None').forEach((m) => {
        mistakeMap[m] = (mistakeMap[m] || 0) + 1;
      });
      const topMistakes = Object.entries(mistakeMap).sort((a, b) => b[1] - a[1]).slice(0, 3);

      const emotionMap = {};
      items.forEach((t) => {
        if (t.emotion) emotionMap[t.emotion] = (emotionMap[t.emotion] || 0) + 1;
      });
      const topEmotion = Object.entries(emotionMap).sort((a, b) => b[1] - a[1])[0];

      // Strictly only winning trades qualify as bestTrade (BE / LOSS are never chosen)
      const winningTrades = items.filter((t) => normalizeTradeResult(t) === 'WIN');
      const bestTrade = winningTrades.length > 0
        ? [...winningTrades]
            .map((t) => ({ ...t, pips: getEffectivePips(t), rResult: getEffectiveR(t) }))
            .sort((a, b) => getEffectiveProfitUSD(b) - getEffectiveProfitUSD(a))[0]
        : null;

      // Strictly only losing trades qualify as worstTrade
      const losingTrades = items.filter((t) => normalizeTradeResult(t) === 'LOSS');
      const worstTrade = losingTrades.length > 0
        ? [...losingTrades]
            .map((t) => ({ ...t, pips: getEffectivePips(t), rResult: getEffectiveR(t) }))
            .sort((a, b) => getEffectiveProfitUSD(a) - getEffectiveProfitUSD(b))[0]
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
        topMistakes,
        topEmotion: topEmotion ? topEmotion[0] : 'None',
        dateRange
      };
    };

    res.json({
      success: true,
      integritySummary: evaluated.integritySummary,
      reviews: {
        daily: buildReviewStats(dailyTrades, { startDate: todayStr, endDate: todayStr }),
        weekly: buildReviewStats(weeklyTrades, { startDate: rolling7Start, endDate: todayStr }),
        monthly: buildReviewStats(monthlyTrades, { startDate: rolling30Start, endDate: todayStr }),
        yearly: buildReviewStats(yearlyTrades, { startDate: rolling365Start, endDate: todayStr }),
        matrices: computeServerReviewMatrices(completedTrades)
      }
    });
  } catch (error) {
    next(error);
  }
};

module.exports = { getReviews };
