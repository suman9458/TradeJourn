const Goal = require('../models/Goal');
const Trade = require('../models/Trade');
const {
  isCompletedResult,
  normalizeTradeResult,
  getEffectiveProfitUSD,
  getReferenceDateWindow
} = require('../utils/tradeClassification');

const computePropChallengeSummary = (trades, goal, todayDateParam = null) => {
  const isActive = Boolean(goal?.isChallengeActive);
  const rawStart = goal?.challengeStartedAt;
  const startDate = rawStart instanceof Date
    ? rawStart
    : (rawStart ? new Date(String(rawStart)) : null);
  const hasValidStart = startDate && !Number.isNaN(startDate.getTime());
  const startMs = hasValidStart ? startDate.getTime() : 0;

  const { todayStr } = getReferenceDateWindow(todayDateParam);

  let challengeTrades = [];
  if (isActive) {
    challengeTrades = trades.filter((t) => {
      if (!isCompletedResult(t)) return false;
      if (t.isPropTrade === false) return false;

      if (hasValidStart) {
        if (t.createdAt) {
          const createdMs = t.createdAt instanceof Date
            ? t.createdAt.getTime()
            : new Date(t.createdAt).getTime();
          if (!Number.isNaN(createdMs)) return createdMs >= startMs;
        }
        const dtStr = `${String(t.date || '').slice(0, 10)}T${t.time || '00:00'}:00`;
        const tradeDt = new Date(dtStr);
        if (!Number.isNaN(tradeDt.getTime())) {
          return tradeDt.getTime() >= startMs;
        }
      }
      return true;
    });
  }

  let totalNetProfitUSD = 0;
  let totalGrossProfit = 0;
  let bestSingleTradeProfit = 0;
  const dailyMap = {};
  const daysSet = new Set();

  for (const t of challengeTrades) {
    const net = getEffectiveProfitUSD(t);
    totalNetProfitUSD += net;
    if (normalizeTradeResult(t) === 'WIN' && net > 0) {
      totalGrossProfit += net;
      if (net > bestSingleTradeProfit) bestSingleTradeProfit = net;
    }
    const dayKey = String(t.date || '').slice(0, 10);
    if (dayKey) {
      daysSet.add(dayKey);
      dailyMap[dayKey] = (dailyMap[dayKey] || 0) + net;
    }
  }

  let worstDailyLossUSD = 0;
  let worstDailyLossDate = null;
  for (const [dKey, net] of Object.entries(dailyMap)) {
    if (net < 0 && Math.abs(net) > worstDailyLossUSD) {
      worstDailyLossUSD = Math.abs(net);
      worstDailyLossDate = dKey;
    }
  }

  const todayNetPnL = dailyMap[todayStr] || 0;
  const currentOverallLoss = totalNetProfitUSD < 0 ? Math.abs(totalNetProfitUSD) : 0;

  return {
    challengeTradesCount: challengeTrades.length,
    totalNetProfitUSD,
    currentOverallLoss,
    worstDailyLossUSD,
    worstDailyLossDate,
    todayNetPnL,
    bestSingleTradeProfit,
    totalGrossProfit,
    uniqueTradingDays: daysSet.size
  };
};

// @desc    Get user's trading goals + full-history prop challenge summary
// @route   GET /api/goals
// @access  Private
const getGoals = async (req, res, next) => {
  try {
    let goal = await Goal.findOne({ userId: req.user._id });
    if (!goal) {
      goal = await Goal.create({ userId: req.user._id });
    }

    const trades = await Trade.find({
      userId: req.user._id,
      isPropTrade: { $ne: false }
    })
      .select('date time createdAt result rr rResult pips takeProfit takeProfitUSD isPropTrade')
      .lean();

    const effectiveGoal = goal.toObject ? goal.toObject() : { ...goal };
    if (req.query.previewActive === 'true' || req.query.previewActive === 'false') {
      effectiveGoal.isChallengeActive = req.query.previewActive === 'true';
    }
    if (req.query.previewStartedAt !== undefined) {
      effectiveGoal.challengeStartedAt = (
        req.query.previewStartedAt &&
        req.query.previewStartedAt !== 'null' &&
        req.query.previewStartedAt !== 'undefined'
      )
        ? req.query.previewStartedAt
        : null;
    }

    const challengeSummary = computePropChallengeSummary(trades, effectiveGoal, req.query.todayDate);

    res.json({
      success: true,
      goal,
      challengeSummary
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update user's trading goals
// @route   PUT /api/goals
// @access  Private
const updateGoals = async (req, res, next) => {
  try {
    const existingGoal = await Goal.findOne({ userId: req.user._id }).lean();

    // SEC-11: Whitelist and protect userId/id from mass-assignment tampering
    const { startNow, resetChallenge, ...restUpdates } = req.body;
    const cleanUpdates = { ...restUpdates };
    delete cleanUpdates._id;
    delete cleanUpdates.userId;

    if (cleanUpdates.challengeStartedAt === '') {
      cleanUpdates.challengeStartedAt = null;
    }

    // Stamp authoritative server UTC time on OFF->ON transition or explicit Reset so Trade.createdAt compares on the exact same clock
    if (resetChallenge === true || (startNow === true && !existingGoal?.isChallengeActive)) {
      cleanUpdates.challengeStartedAt = new Date();
    } else if (cleanUpdates.isChallengeActive === false) {
      cleanUpdates.challengeStartedAt = null;
    }

    const goal = await Goal.findOneAndUpdate(
      { userId: req.user._id },
      { $set: cleanUpdates },
      { new: true, upsert: true, runValidators: true }
    );

    const trades = await Trade.find({
      userId: req.user._id,
      isPropTrade: { $ne: false }
    })
      .select('date time createdAt result rr rResult pips takeProfit takeProfitUSD isPropTrade')
      .lean();

    const effectiveGoal = goal.toObject ? goal.toObject() : { ...goal };
    if (req.query.previewActive === 'true' || req.query.previewActive === 'false') {
      effectiveGoal.isChallengeActive = req.query.previewActive === 'true';
    }
    if (req.query.previewStartedAt !== undefined) {
      effectiveGoal.challengeStartedAt = (
        req.query.previewStartedAt &&
        req.query.previewStartedAt !== 'null' &&
        req.query.previewStartedAt !== 'undefined'
      )
        ? req.query.previewStartedAt
        : null;
    }

    const challengeSummary = computePropChallengeSummary(trades, effectiveGoal, req.query.todayDate);

    res.json({ success: true, goal, challengeSummary });
  } catch (error) {
    next(error);
  }
};

module.exports = { getGoals, updateGoals };
