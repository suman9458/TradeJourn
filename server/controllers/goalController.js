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
  const startIso = goal?.challengeStartedAt ? String(goal.challengeStartedAt) : null;
  const startDate = startIso ? new Date(startIso) : null;
  const hasValidStart = startDate && !Number.isNaN(startDate.getTime());

  const { todayStr } = getReferenceDateWindow(todayDateParam);

  let challengeTrades = [];
  if (isActive) {
    challengeTrades = trades.filter((t) => {
      if (!isCompletedResult(t)) return false;
      if (t.isPropTrade === false) return false;

      if (hasValidStart) {
        if (t.createdAt) {
          return new Date(t.createdAt) >= startDate;
        }
        const dtStr = `${String(t.date || '').slice(0, 10)}T${t.time || '00:00'}:00`;
        const tradeDt = new Date(dtStr);
        if (!Number.isNaN(tradeDt.getTime())) {
          return tradeDt >= startDate;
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

    const challengeSummary = computePropChallengeSummary(trades, goal, req.query.todayDate);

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
    // SEC-11: Whitelist and protect userId/id from mass-assignment tampering
    const cleanUpdates = { ...req.body };
    delete cleanUpdates._id;
    delete cleanUpdates.userId;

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

    const challengeSummary = computePropChallengeSummary(trades, goal, req.query.todayDate);

    res.json({ success: true, goal, challengeSummary });
  } catch (error) {
    next(error);
  }
};

module.exports = { getGoals, updateGoals };
