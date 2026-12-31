const mongoose = require('mongoose');
const Trade = require('../models/Trade');
const { fetchEvaluatedTradesForUser } = require('../services/verifiedTradeService');
const {
  normalizeDirection,
  normalizeTradeResult,
  normalizeSetupRating,
  isCompletedResult,
  getEffectiveR,
  getEffectivePips,
  getEffectiveProfitUSD,
  getReferenceDateWindow
} = require('../utils/tradeClassification');

const toObjectId = (id) => (
  mongoose.Types.ObjectId.isValid(id) ? new mongoose.Types.ObjectId(String(id)) : id
);

/**
 * Shared MongoDB aggregation pipeline stages computing canonical result,
 * signed USD profit, signed pips, R-multiple, and direction inside MongoDB
 * so large ledgers (10k–100k+ trades) aggregate cleanly without transferring full docs.
 */
const buildNormalizedMatchAndProjectStages = (ownerId, excludedIds = []) => [
  {
    $match: excludedIds.length > 0
      ? { userId: ownerId, _id: { $nin: excludedIds } }
      : { userId: ownerId }
  },
  {
    $addFields: {
      normResult: {
        $let: {
          vars: { r: { $toUpper: { $trim: { input: { $ifNull: ['$result', ''] } } } } },
          in: {
            $switch: {
              branches: [
                { case: { $in: ['$$r', ['WIN', 'W', 'PROFIT']] }, then: 'WIN' },
                { case: { $in: ['$$r', ['LOSS', 'L']] }, then: 'LOSS' },
                { case: { $in: ['$$r', ['BE', 'BREAKEVEN', 'BREAK-EVEN', 'BREAK EVEN']] }, then: 'BE' },
                { case: { $eq: ['$$r', 'PENDING'] }, then: 'PENDING' },
                { case: { $eq: ['$$r', 'DRAFT'] }, then: 'DRAFT' }
              ],
              default: 'UNKNOWN'
            }
          }
        }
      }
    }
  },
  {
    $addFields: {
      effPips: {
        $let: {
          vars: { rawPips: { $convert: { input: '$pips', to: 'double', onError: 0, onNull: 0 } } },
          in: {
            $switch: {
              branches: [
                { case: { $eq: ['$normResult', 'WIN'] }, then: { $abs: '$$rawPips' } },
                { case: { $eq: ['$normResult', 'LOSS'] }, then: { $multiply: [-1, { $abs: '$$rawPips' }] } }
              ],
              default: 0
            }
          }
        }
      },
      effR: {
        $switch: {
          branches: [
            {
              case: { $eq: ['$normResult', 'WIN'] },
              then: {
                $cond: [
                  { $gt: [{ $convert: { input: '$rResult', to: 'double', onError: 0, onNull: 0 } }, 0] },
                  { $abs: { $convert: { input: '$rResult', to: 'double', onError: 0, onNull: 0 } } },
                  { $abs: { $convert: { input: '$rr', to: 'double', onError: 0, onNull: 0 } } }
                ]
              }
            },
            {
              case: { $eq: ['$normResult', 'LOSS'] },
              then: {
                $cond: [
                  { $ne: [{ $convert: { input: '$rResult', to: 'double', onError: 0, onNull: 0 } }, 0] },
                  { $multiply: [-1, { $abs: { $convert: { input: '$rResult', to: 'double', onError: 0, onNull: 0 } } }] },
                  -1
                ]
              }
            }
          ],
          default: 0
        }
      },
      effDir: {
        $let: {
          vars: { d: { $toLower: { $trim: { input: { $ifNull: ['$direction', ''] } } } } },
          in: {
            $cond: [
              { $in: ['$$d', ['sell', 'short']] },
              'Sell',
              {
                $cond: [
                  { $in: ['$$d', ['buy', 'long']] },
                  'Buy',
                  { $cond: [{ $eq: ['$bias', 'Bearish'] }, 'Sell', 'Buy'] }
                ]
              }
            ]
          }
        }
      }
    }
  },
  {
    $addFields: {
      effProfitUSD: {
        $let: {
          vars: {
            rawTp: {
              $cond: [
                { $ne: [{ $convert: { input: '$takeProfit', to: 'double', onError: 0, onNull: 0 } }, 0] },
                { $convert: { input: '$takeProfit', to: 'double', onError: 0, onNull: 0 } },
                { $convert: { input: '$takeProfitUSD', to: 'double', onError: 0, onNull: 0 } }
              ]
            }
          },
          in: {
            $cond: [
              { $not: [{ $in: ['$normResult', ['WIN', 'LOSS']] }] },
              0,
              {
                $let: {
                  vars: {
                    mag: {
                      $cond: [
                        { $ne: ['$$rawTp', 0] },
                        { $abs: '$$rawTp' },
                        {
                          $cond: [
                            { $ne: ['$effPips', 0] },
                            { $abs: '$effPips' },
                            { $abs: { $multiply: ['$effR', 100] } }
                          ]
                        }
                      ]
                    }
                  },
                  in: { $cond: [{ $eq: ['$normResult', 'WIN'] }, '$$mag', { $multiply: [-1, '$$mag'] }] }
                }
              }
            ]
          }
        }
      }
    }
  }
];

// Helper to compute consecutive streaks across completed trades
const computeStreaks = (trades) => {
  if (!trades.length) {
    return { currentWinStreak: 0, currentLossStreak: 0, maxWinStreak: 0, maxLossStreak: 0 };
  }

  const sorted = [...trades].sort((a, b) => {
    const cmpDate = String(a.date || '').localeCompare(String(b.date || ''));
    if (cmpDate !== 0) return cmpDate;
    return String(a.time || '00:00').localeCompare(String(b.time || '00:00'));
  });

  let maxWin = 0;
  let maxLoss = 0;
  let currentWin = 0;
  let currentLoss = 0;

  for (const t of sorted) {
    const res = normalizeTradeResult(t);
    if (res === 'WIN') {
      currentWin += 1;
      currentLoss = 0;
      if (currentWin > maxWin) maxWin = currentWin;
    } else if (res === 'LOSS') {
      currentLoss += 1;
      currentWin = 0;
      if (currentLoss > maxLoss) maxLoss = currentLoss;
    } else {
      // BE resets active winning/losing streak cleanly without counting as win or loss
      currentWin = 0;
      currentLoss = 0;
    }
  }

  let lastWinStreak = 0;
  let lastLossStreak = 0;
  for (let i = sorted.length - 1; i >= 0; i--) {
    if (normalizeTradeResult(sorted[i]) === 'WIN') lastWinStreak++;
    else break;
  }
  for (let i = sorted.length - 1; i >= 0; i--) {
    if (normalizeTradeResult(sorted[i]) === 'LOSS') lastLossStreak++;
    else break;
  }

  return {
    currentWinStreak: lastWinStreak,
    currentLossStreak: lastLossStreak,
    maxWinStreak: maxWin,
    maxLossStreak: maxLoss
  };
};

// @desc    Get comprehensive KPI statistics & dashboard summary across ALL user trades
// @route   GET /api/analytics/kpis
// @access  Private
const getKPIs = async (req, res, next) => {
  try {
    const userId = req.user._id;

    const evaluated = await fetchEvaluatedTradesForUser(userId, { userId }, { source: 'analytics_kpis' });
    const allDocs = evaluated.trustedTrades;

    const completedTrades = allDocs.filter((t) => isCompletedResult(t));
    const pendingOrUnknownTrades = allDocs.length - completedTrades.length;
    const totalTrades = completedTrades.length;

    if (totalTrades === 0) {
      return res.json({
        success: true,
        integritySummary: evaluated.integritySummary,
        stats: {
          totalTrades: 0,
          pendingOrUnknownTrades,
          winningTrades: 0,
          losingTrades: 0,
          breakEvenTrades: 0,
          winRate: 0,
          winRateExcludingBE: 0,
          lossRate: 0,
          totalR: 0,
          avgR: 0,
          avgRR: 0,
          totalProfit: 0,
          avgProfit: 0,
          avgWin: 0,
          avgLoss: 0,
          avgWinUSD: 0,
          avgLossUSD: 0,
          bestTradeUSD: 0,
          worstTradeUSD: 0,
          largestWinPips: 0,
          largestLossPips: 0,
          profitFactor: 0,
          totalPips: 0,
          pipsGain: 0,
          loosePips: 0,
          avgPips: 0,
          bestTrade: 0,
          worstTrade: 0,
          currentWinStreak: 0,
          currentLossStreak: 0,
          maxWinStreak: 0,
          maxLossStreak: 0,
          aPlusWinRate: 0,
          earlyExitCount: 0,
          emotionalTradeCount: 0,
          disciplineScoreAverage: 0,
          noSetupCount: 0,
          confirmedCount: 0,
          lowEmotionCount: 0,
          emotionCounts: {},
          bestSetup: 'None',
          bestSession: 'None'
        }
      });
    }

    const winningTrades = completedTrades.filter((t) => normalizeTradeResult(t) === 'WIN');
    const losingTrades = completedTrades.filter((t) => normalizeTradeResult(t) === 'LOSS');
    const breakEvenTrades = completedTrades.filter((t) => normalizeTradeResult(t) === 'BE');

    const totalR = completedTrades.reduce((sum, t) => sum + getEffectiveR(t), 0);
    const avgR = totalR / totalTrades;

    const rrTrades = completedTrades.filter((t) => {
      const val = Number(t.rr !== undefined && t.rr !== null ? t.rr : getEffectiveR(t));
      return !Number.isNaN(val) && val > 0;
    });
    const avgRR = rrTrades.length
      ? rrTrades.reduce((sum, t) => sum + Number(t.rr !== undefined && t.rr !== null ? t.rr : getEffectiveR(t)), 0) / rrTrades.length
      : 0;

    // BE contributes 0 pips and does not inflate gains or losses
    const totalPipsGain = winningTrades.reduce((sum, t) => sum + Math.abs(getEffectivePips(t)), 0);
    const totalLoosePips = losingTrades.reduce((sum, t) => sum + Math.abs(getEffectivePips(t)), 0);
    const totalPips = totalPipsGain - totalLoosePips;
    const avgPips = totalTrades ? totalPips / totalTrades : 0;

    // Profit Factor excludes BE (sum of winning R / sum of |losing R|)
    const totalWinR = winningTrades.reduce((sum, t) => sum + getEffectiveR(t), 0);
    const totalLossR = Math.abs(losingTrades.reduce((sum, t) => sum + getEffectiveR(t), 0));

    const avgWin = winningTrades.length ? totalWinR / winningTrades.length : 0;
    const avgLoss = losingTrades.length ? -totalLossR / losingTrades.length : 0;
    const profitFactor = totalLossR > 0 ? totalWinR / totalLossR : totalWinR > 0 ? 99.99 : 0;

    const effectiveRs = completedTrades.map((t) => getEffectiveR(t));
    const bestTrade = effectiveRs.length ? Math.max(...effectiveRs) : 0;
    const worstTrade = effectiveRs.length ? Math.min(...effectiveRs) : 0;

    const streaks = computeStreaks(completedTrades);

    const aPlusTrades = completedTrades.filter((t) => normalizeSetupRating(t.setupRating, 'D') === 'A');
    const aPlusWins = aPlusTrades.filter((t) => normalizeTradeResult(t) === 'WIN').length;
    const aPlusWinRate = aPlusTrades.length ? (aPlusWins / aPlusTrades.length) * 100 : 0;

    const isEarlyExitRecord = (t) => Boolean(
      t && (
        t.earlyExitFlag === 1 ||
        (t.reasonEarlyExit && String(t.reasonEarlyExit).trim() !== '' && String(t.reasonEarlyExit).trim() !== 'None')
      )
    );
    const earlyExitCount = completedTrades.filter(isEarlyExitRecord).length;
    const emotionalTradeCount = completedTrades.filter((t) => t.emotionalTradeFlag === 1).length;
    const disciplineScoreAverage = completedTrades.reduce((sum, t) => {
      const score = t.disciplineScore !== undefined && t.disciplineScore !== null && t.disciplineScore !== ''
        ? Number(t.disciplineScore)
        : 100;
      return sum + (Number.isNaN(score) ? 100 : score);
    }, 0) / totalTrades;
    const noSetupCount = completedTrades.filter((t) => normalizeSetupRating(t.setupRating, 'D') === 'D').length;
    const confirmedCount = completedTrades.filter((t) => t.confirmation === 'Yes').length;
    const lowEmotionCount = completedTrades.filter((t) => t.emotionalTradeFlag === 0).length;

    const emotionCounts = {};
    for (const t of completedTrades) {
      if (t.emotion) {
        emotionCounts[t.emotion] = (emotionCounts[t.emotion] || 0) + 1;
      }
    }

    const totalProfit = completedTrades.reduce((sum, t) => sum + getEffectiveProfitUSD(t), 0);
    const avgProfit = totalTrades ? totalProfit / totalTrades : 0;
    const winProfitUSD = winningTrades.reduce((sum, t) => sum + getEffectiveProfitUSD(t), 0);
    const lossProfitUSD = losingTrades.reduce((sum, t) => sum + Math.abs(getEffectiveProfitUSD(t)), 0);
    const avgWinUSD = winningTrades.length ? winProfitUSD / winningTrades.length : 0;
    const avgLossUSD = losingTrades.length ? -(lossProfitUSD / losingTrades.length) : 0;
    const bestTradeUSD = winningTrades.length ? Math.max(...winningTrades.map((t) => getEffectiveProfitUSD(t))) : 0;
    const worstTradeUSD = losingTrades.length ? Math.min(...losingTrades.map((t) => getEffectiveProfitUSD(t))) : 0;
    const largestWinPips = winningTrades.length ? Math.max(...winningTrades.map((t) => Math.abs(getEffectivePips(t)))) : 0;
    const largestLossPips = losingTrades.length ? Math.min(...losingTrades.map((t) => -Math.abs(getEffectivePips(t)))) : 0;

    const setupProfitMap = {};
    const sessionProfitMap = {};
    for (const t of completedTrades) {
      const pnl = getEffectiveProfitUSD(t);
      const normSetup = normalizeSetupRating(t.setupRating, 'D');
      if (normSetup) setupProfitMap[normSetup] = (setupProfitMap[normSetup] || 0) + pnl;
      if (t.session) sessionProfitMap[t.session] = (sessionProfitMap[t.session] || 0) + pnl;
    }
    const bestSetupEntry = Object.entries(setupProfitMap).sort((a, b) => b[1] - a[1])[0];
    const bestSessionEntry = Object.entries(sessionProfitMap).sort((a, b) => b[1] - a[1])[0];

    const formatPnlDisplay = (entry) => {
      if (!entry) return 'None';
      const [name, pnl] = entry;
      const formatted = Math.abs(pnl).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
      return `${name} (${pnl >= 0 ? '+' : '-'}$${formatted})`;
    };

    const decisiveCount = winningTrades.length + losingTrades.length;

    res.json({
      success: true,
      integritySummary: evaluated.integritySummary,
      stats: {
        totalTrades,
        pendingOrUnknownTrades,
        winningTrades: winningTrades.length,
        losingTrades: losingTrades.length,
        breakEvenTrades: breakEvenTrades.length,
        // Standard Win Rate includes BE in completed denominator; winRateExcludingBE reports W/(W+L)
        winRate: (winningTrades.length / totalTrades) * 100,
        winRateExcludingBE: decisiveCount > 0 ? (winningTrades.length / decisiveCount) * 100 : 0,
        lossRate: (losingTrades.length / totalTrades) * 100,
        totalR,
        avgR,
        avgRR,
        totalProfit,
        avgProfit,
        avgWin,
        avgLoss,
        avgWinUSD,
        avgLossUSD,
        bestTradeUSD,
        worstTradeUSD,
        largestWinPips,
        largestLossPips,
        profitFactor,
        totalPips,
        pipsGain: totalPipsGain,
        loosePips: totalLoosePips,
        avgPips,
        bestTrade,
        worstTrade,
        ...streaks,
        aPlusWinRate,
        earlyExitCount,
        emotionalTradeCount,
        disciplineScoreAverage,
        noSetupCount,
        confirmedCount,
        lowEmotionCount,
        emotionCounts,
        bestSetup: formatPnlDisplay(bestSetupEntry),
        bestSession: formatPnlDisplay(bestSessionEntry)
      }
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get full breakdown analytics (Setup, Session, Weekday, Bias, Emotion, Mistake, Instrument, Direction, Risk, Periods)
// @route   GET /api/analytics/breakdowns
// @access  Private
const getBreakdowns = async (req, res, next) => {
  try {
    const ownerId = toObjectId(req.user._id);
    const evaluated = await fetchEvaluatedTradesForUser(req.user._id, { userId: req.user._id }, { source: 'analytics_breakdowns' });
    const baseStages = buildNormalizedMatchAndProjectStages(ownerId, evaluated.excludedIds);
    const completedOnlyStage = { $match: { normResult: { $in: ['WIN', 'LOSS', 'BE'] } } };

    const refWindow = getReferenceDateWindow(req.query.todayDate);
    const activeYear = /^\d{4}$/.test(req.query.year || '') ? req.query.year : refWindow.todayStr.slice(0, 4);

    const [facetResult] = await Trade.aggregate([
      ...baseStages,
      completedOnlyStage,
      {
        $facet: {
          setups: [
            {
              $group: {
                _id: {
                  $switch: {
                    branches: [
                      { case: { $in: ['$setupRating', ['A', 'A+']] }, then: 'A' },
                      { case: { $in: ['$setupRating', ['B', 'B+']] }, then: 'B' },
                      { case: { $eq: ['$setupRating', 'C'] }, then: 'C' },
                      { case: { $in: ['$setupRating', ['D', 'No Setup']] }, then: 'D' }
                    ],
                    default: 'D'
                  }
                },
                count: { $sum: 1 },
                wins: { $sum: { $cond: [{ $eq: ['$normResult', 'WIN'] }, 1, 0] } },
                totalR: { $sum: '$effR' },
                totalPips: { $sum: '$effPips' },
                totalProfit: { $sum: '$effProfitUSD' }
              }
            },
            {
              $project: {
                setup: { $ifNull: ['$_id', 'Unassigned'] },
                count: 1,
                winRate: { $multiply: [{ $divide: ['$wins', '$count'] }, 100] },
                avgR: { $divide: ['$totalR', '$count'] },
                totalR: 1,
                avgPips: { $divide: ['$totalPips', '$count'] },
                avgProfit: { $divide: ['$totalProfit', '$count'] },
                totalProfit: 1
              }
            },
            { $sort: { winRate: -1, totalProfit: -1, count: -1 } }
          ],
          sessions: [
            {
              $group: {
                _id: '$session',
                count: { $sum: 1 },
                wins: { $sum: { $cond: [{ $eq: ['$normResult', 'WIN'] }, 1, 0] } },
                totalR: { $sum: '$effR' },
                totalPips: { $sum: '$effPips' },
                totalProfit: { $sum: '$effProfitUSD' }
              }
            },
            {
              $project: {
                session: { $ifNull: ['$_id', 'Other'] },
                count: 1,
                winRate: { $multiply: [{ $divide: ['$wins', '$count'] }, 100] },
                totalR: 1,
                avgR: { $divide: ['$totalR', '$count'] },
                avgPips: { $divide: ['$totalPips', '$count'] },
                avgProfit: { $divide: ['$totalProfit', '$count'] },
                totalProfit: 1
              }
            },
            { $sort: { winRate: -1, totalProfit: -1, count: -1 } }
          ],
          biases: [
            {
              $group: {
                _id: '$bias',
                count: { $sum: 1 },
                wins: { $sum: { $cond: [{ $eq: ['$normResult', 'WIN'] }, 1, 0] } },
                totalR: { $sum: '$effR' },
                totalPips: { $sum: '$effPips' },
                totalProfit: { $sum: '$effProfitUSD' }
              }
            },
            {
              $project: {
                bias: { $ifNull: ['$_id', 'Bullish'] },
                count: 1,
                winRate: { $multiply: [{ $divide: ['$wins', '$count'] }, 100] },
                avgR: { $divide: ['$totalR', '$count'] },
                totalR: 1,
                avgPips: { $divide: ['$totalPips', '$count'] },
                avgProfit: { $divide: ['$totalProfit', '$count'] },
                totalProfit: 1
              }
            },
            { $sort: { winRate: -1, totalProfit: -1, count: -1 } }
          ],
          emotions: [
            {
              $group: {
                _id: '$emotion',
                count: { $sum: 1 },
                wins: { $sum: { $cond: [{ $eq: ['$normResult', 'WIN'] }, 1, 0] } },
                totalR: { $sum: '$effR' },
                totalPips: { $sum: '$effPips' },
                totalProfit: { $sum: '$effProfitUSD' }
              }
            },
            {
              $project: {
                emotion: { $ifNull: ['$_id', 'Calm'] },
                count: 1,
                winRate: { $multiply: [{ $divide: ['$wins', '$count'] }, 100] },
                avgR: { $divide: ['$totalR', '$count'] },
                totalR: 1,
                avgPips: { $divide: ['$totalPips', '$count'] },
                avgProfit: { $divide: ['$totalProfit', '$count'] },
                totalProfit: 1
              }
            },
            { $sort: { winRate: -1, totalProfit: -1, count: -1 } }
          ],
          mistakes: [
            { $unwind: '$mistakes' },
            { $match: { mistakes: { $nin: ['None', '', null] } } },
            {
              $group: {
                _id: '$mistakes',
                count: { $sum: 1 },
                wins: { $sum: { $cond: [{ $eq: ['$normResult', 'WIN'] }, 1, 0] } },
                totalR: { $sum: '$effR' },
                totalPips: { $sum: '$effPips' },
                totalProfit: { $sum: '$effProfitUSD' }
              }
            },
            {
              $project: {
                mistake: '$_id',
                count: 1,
                winRate: { $multiply: [{ $divide: ['$wins', '$count'] }, 100] },
                totalR: 1,
                avgR: { $divide: ['$totalR', '$count'] },
                avgPips: { $divide: ['$totalPips', '$count'] },
                totalProfit: 1,
                avgProfit: { $divide: ['$totalProfit', '$count'] }
              }
            },
            { $sort: { totalProfit: 1, count: -1 } }
          ],
          instruments: [
            {
              $group: {
                _id: '$instrument',
                count: { $sum: 1 },
                wins: { $sum: { $cond: [{ $eq: ['$normResult', 'WIN'] }, 1, 0] } },
                totalPips: { $sum: '$effPips' },
                totalR: { $sum: '$effR' },
                totalProfit: { $sum: '$effProfitUSD' }
              }
            },
            {
              $project: {
                instrument: '$_id',
                count: 1,
                winRate: { $multiply: [{ $divide: ['$wins', '$count'] }, 100] },
                totalPips: 1,
                totalR: 1,
                totalProfit: 1
              }
            },
            { $sort: { count: -1, totalProfit: -1 } }
          ],
          directions: [
            {
              $group: {
                _id: '$effDir',
                count: { $sum: 1 },
                wins: { $sum: { $cond: [{ $eq: ['$normResult', 'WIN'] }, 1, 0] } },
                losses: { $sum: { $cond: [{ $eq: ['$normResult', 'LOSS'] }, 1, 0] } },
                totalProfit: { $sum: '$effProfitUSD' },
                totalR: { $sum: '$effR' }
              }
            },
            { $project: { direction: '$_id', count: 1, wins: 1, losses: 1, totalProfit: 1, totalR: 1 } }
          ],
          riskBuckets: [
            {
              $project: {
                rrVal: {
                  $let: {
                    vars: { numRR: { $convert: { input: '$rr', to: 'double', onError: 0, onNull: 0 } } },
                    in: { $cond: [{ $ne: ['$$numRR', 0] }, '$$numRR', { $abs: '$effR' }] }
                  }
                }
              }
            },
            {
              $group: {
                _id: {
                  $switch: {
                    branches: [
                      { case: { $lt: ['$rrVal', 1.0] }, then: '< 1.0 R' },
                      { case: { $lte: ['$rrVal', 1.5] }, then: '1.0 - 1.5 R' },
                      { case: { $lte: ['$rrVal', 2.5] }, then: '1.5 - 2.5 R' }
                    ],
                    default: '> 2.5 R'
                  }
                },
                count: { $sum: 1 }
              }
            }
          ],
          monthly: [
            {
              $project: {
                yearMonth: { $substr: [{ $ifNull: ['$date', ''] }, 0, 7] },
                effPips: 1,
                effR: 1,
                effProfitUSD: 1,
                normResult: 1,
                rrPos: {
                  $let: {
                    vars: { v: { $convert: { input: '$rr', to: 'double', onError: 0, onNull: 0 } } },
                    in: { $cond: [{ $gt: ['$$v', 0] }, '$$v', 0] }
                  }
                }
              }
            },
            { $match: { yearMonth: { $regex: /^\d{4}-\d{2}$/ } } },
            {
              $group: {
                _id: '$yearMonth',
                count: { $sum: 1 },
                wins: { $sum: { $cond: [{ $eq: ['$normResult', 'WIN'] }, 1, 0] } },
                losses: { $sum: { $cond: [{ $eq: ['$normResult', 'LOSS'] }, 1, 0] } },
                totalPips: { $sum: '$effPips' },
                totalR: { $sum: '$effR' },
                totalProfitUSD: { $sum: '$effProfitUSD' },
                rrSum: { $sum: '$rrPos' },
                rrCount: { $sum: { $cond: [{ $gt: ['$rrPos', 0] }, 1, 0] } }
              }
            },
            { $sort: { _id: 1 } }
          ],
          dailyInYear: [
            { $match: { date: { $regex: `^${activeYear}-\\d{2}-\\d{2}$` } } },
            {
              $group: {
                _id: '$date',
                count: { $sum: 1 },
                wins: { $sum: { $cond: [{ $eq: ['$normResult', 'WIN'] }, 1, 0] } },
                losses: { $sum: { $cond: [{ $eq: ['$normResult', 'LOSS'] }, 1, 0] } },
                pips: { $sum: '$effPips' },
                rTotal: { $sum: '$effR' },
                profitUSD: { $sum: '$effProfitUSD' }
              }
            },
            { $sort: { _id: 1 } }
          ],
          yearly: [
            {
              $project: {
                yr: { $substr: [{ $ifNull: ['$date', ''] }, 0, 4] },
                effPips: 1,
                effR: 1,
                effProfitUSD: 1,
                normResult: 1
              }
            },
            { $match: { yr: { $regex: /^\d{4}$/ } } },
            {
              $group: {
                _id: '$yr',
                count: { $sum: 1 },
                wins: { $sum: { $cond: [{ $eq: ['$normResult', 'WIN'] }, 1, 0] } },
                losses: { $sum: { $cond: [{ $eq: ['$normResult', 'LOSS'] }, 1, 0] } },
                totalPips: { $sum: '$effPips' },
                totalR: { $sum: '$effR' },
                totalProfitUSD: { $sum: '$effProfitUSD' }
              }
            },
            { $sort: { _id: 1 } }
          ],
          weekdays: [
            { $match: { date: { $regex: /^\d{4}-\d{2}-\d{2}/ } } },
            {
              $project: {
                dow: {
                  $dayOfWeek: {
                    $dateFromString: {
                      dateString: { $substr: ['$date', 0, 10] },
                      format: '%Y-%m-%d',
                      onError: null,
                      onNull: null
                    }
                  }
                },
                effPips: 1,
                effR: 1,
                effProfitUSD: 1,
                normResult: 1
              }
            },
            { $match: { dow: { $ne: null } } },
            {
              $group: {
                _id: '$dow',
                count: { $sum: 1 },
                wins: { $sum: { $cond: [{ $eq: ['$normResult', 'WIN'] }, 1, 0] } },
                losses: { $sum: { $cond: [{ $eq: ['$normResult', 'LOSS'] }, 1, 0] } },
                be: { $sum: { $cond: [{ $eq: ['$normResult', 'BE'] }, 1, 0] } },
                totalPips: { $sum: '$effPips' },
                totalR: { $sum: '$effR' },
                totalProfit: { $sum: '$effProfitUSD' }
              }
            }
          ]
        }
      }
    ]);

    const raw = facetResult || {};
    const dayMapByDow = {
      1: 'Sunday',
      2: 'Monday',
      3: 'Tuesday',
      4: 'Wednesday',
      5: 'Thursday',
      6: 'Friday',
      7: 'Saturday'
    };

    const weekdays = (raw.weekdays || []).map((w) => ({
      weekday: dayMapByDow[w._id] || 'Unknown',
      count: w.count,
      wins: w.wins,
      losses: w.losses,
      be: w.be,
      winRate: w.count > 0 ? (w.wins / w.count) * 100 : 0,
      avgPips: w.count > 0 ? Math.round(w.totalPips / w.count) : 0,
      totalPips: Math.round(w.totalPips),
      avgProfit: w.count > 0 ? Number((w.totalProfit / w.count).toFixed(2)) : 0,
      totalProfit: Number((w.totalProfit || 0).toFixed(2))
    }));

    const curMonthKey = refWindow.todayStr.slice(0, 7);
    const [cy, cm] = curMonthKey.split('-').map(Number);
    const prevMDate = new Date(Date.UTC(cy, cm - 2, 1));
    const lastMonthKey = `${prevMDate.getUTCFullYear()}-${String(prevMDate.getUTCMonth() + 1).padStart(2, '0')}`;

    const monthlyArr = raw.monthly || [];
    const curMonthBucket = monthlyArr.find((m) => m._id === curMonthKey) || { totalProfitUSD: 0, totalPips: 0, count: 0, wins: 0 };
    const lastMonthBucket = monthlyArr.find((m) => m._id === lastMonthKey) || { totalProfitUSD: 0, totalPips: 0, count: 0, wins: 0 };

    const curAvgRR = curMonthBucket.rrCount > 0 ? Number((curMonthBucket.rrSum / curMonthBucket.rrCount).toFixed(2)) : 0;
    const lastAvgRR = lastMonthBucket.rrCount > 0 ? Number((lastMonthBucket.rrSum / lastMonthBucket.rrCount).toFixed(2)) : 0;

    res.json({
      success: true,
      integritySummary: evaluated.integritySummary,
      data: {
        setups: raw.setups || [],
        sessions: raw.sessions || [],
        biases: raw.biases || [],
        emotions: raw.emotions || [],
        mistakes: raw.mistakes || [],
        instruments: raw.instruments || [],
        directions: raw.directions || [],
        riskBuckets: raw.riskBuckets || [],
        monthly: monthlyArr,
        daily: raw.dailyInYear || [],
        yearly: raw.yearly || [],
        weekdays,
        availableYears: (raw.yearly || []).map((y) => y._id),
        momTrends: {
          currentMonthKey: curMonthKey,
          lastMonthKey,
          curProfit: Math.round(curMonthBucket.totalProfitUSD || 0),
          lastProfit: Math.round(lastMonthBucket.totalProfitUSD || 0),
          curPips: Math.round(curMonthBucket.totalPips || 0),
          lastPips: Math.round(lastMonthBucket.totalPips || 0),
          curCount: curMonthBucket.count || 0,
          lastCount: lastMonthBucket.count || 0,
          curWins: curMonthBucket.wins || 0,
          lastWins: lastMonthBucket.wins || 0,
          curAvgRR,
          lastAvgRR
        }
      }
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get Calendar daily aggregation across ALL user trades (for arbitrary month)
// @route   GET /api/analytics/calendar
// @access  Private
const getCalendarStats = async (req, res, next) => {
  try {
    const evaluated = await fetchEvaluatedTradesForUser(req.user._id, { userId: req.user._id }, { source: 'analytics_calendar' });
    const monthParam = /^\d{4}-\d{2}$/.test(req.query.month || '')
      ? req.query.month
      : new Date().toISOString().slice(0, 7);

    const [y, m] = monthParam.split('-').map(Number);
    const firstDayUtc = new Date(Date.UTC(y, m - 1, 1));
    const startPad = new Date(firstDayUtc);
    startPad.setUTCDate(startPad.getUTCDate() - 7);
    const endPad = new Date(Date.UTC(y, m, 7));

    const startStr = startPad.toISOString().slice(0, 10);
    const endStr = endPad.toISOString().slice(0, 10);

    const days = {};
    for (const trade of evaluated.trustedTrades) {
      const normRes = normalizeTradeResult(trade);
      if (!isCompletedResult(normRes)) continue;
      const dateStr = String(trade?.date || '').trim().slice(0, 10);
      if (!dateStr || dateStr < startStr || dateStr > endStr) continue;

      if (!days[dateStr]) {
        days[dateStr] = {
          date: dateStr,
          tradesCount: 0,
          profitUSD: 0,
          pips: 0,
          wins: 0,
          losses: 0,
          be: 0
        };
      }

      const bucket = days[dateStr];
      bucket.tradesCount += 1;
      bucket.profitUSD += normRes === 'BE' ? 0 : getEffectiveProfitUSD(trade);
      bucket.pips += getEffectivePips(trade);
      if (normRes === 'WIN') bucket.wins += 1;
      else if (normRes === 'LOSS') bucket.losses += 1;
      else if (normRes === 'BE') bucket.be += 1;
    }

    for (const key of Object.keys(days)) {
      days[key].profitUSD = Number(days[key].profitUSD.toFixed(2));
      days[key].pips = Number(days[key].pips.toFixed(1));
    }

    res.json({
      success: true,
      integritySummary: evaluated.integritySummary,
      month: monthParam,
      days
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get Early Exit Analyzer data and detected patterns
// @route   GET /api/analytics/early-exits
// @access  Private
const getEarlyExitAnalytics = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const evaluated = await fetchEvaluatedTradesForUser(userId, { userId }, { source: 'analytics_early_exits' });

    const trustedCompleted = evaluated.trustedTrades.filter((t) => isCompletedResult(t));
    const totalTrades = trustedCompleted.length;
    const earlyTrades = trustedCompleted.filter(
      (t) => Boolean(t && (t.earlyExitFlag === 1 || (t.reasonEarlyExit && String(t.reasonEarlyExit).trim() !== '' && String(t.reasonEarlyExit).trim() !== 'None')))
    );

    if (totalTrades === 0 || earlyTrades.length === 0) {
      return res.json({
        success: true,
        integritySummary: evaluated.integritySummary,
        data: {
          totalTrades,
          earlyExitCount: 0,
          pct: 0,
          totalR: 0,
          avgR: 0,
          reasons: [],
          emotions: [],
          setups: [],
          patterns: []
        }
      });
    }

    const earlyExitCount = earlyTrades.length;
    const pct = (earlyExitCount / totalTrades) * 100;
    const totalR = earlyTrades.reduce((sum, t) => sum + getEffectiveR(t), 0);
    const avgR = totalR / earlyExitCount;

    const reasonMap = {};
    const emotionMap = {};
    const setupMap = {};
    let losingEarlyCount = 0;

    for (const t of earlyTrades) {
      const reason = t.reasonEarlyExit || 'Unknown';
      reasonMap[reason] = (reasonMap[reason] || 0) + 1;

      const emotion = t.emotion || 'Calm';
      emotionMap[emotion] = (emotionMap[emotion] || 0) + 1;

      const setup = normalizeSetupRating(t.setupRating, 'D');
      setupMap[setup] = (setupMap[setup] || 0) + 1;

      if (normalizeTradeResult(t) === 'LOSS') losingEarlyCount++;
    }

    const reasons = Object.entries(reasonMap).map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count);
    const emotions = Object.entries(emotionMap).map(([emotion, count]) => ({ emotion, count })).sort((a, b) => b.count - a.count);
    const setups = Object.entries(setupMap).map(([setup, count]) => ({ setup, count })).sort((a, b) => b.count - a.count);

    const patterns = [];
    if (emotions.length) patterns.push(`Most early exits happen when emotion = ${emotions[0].emotion} (${emotions[0].count} trades).`);
    if (setups.length) patterns.push(`Most early exits occur on ${setups[0].setup} setups (${setups[0].count} trades).`);
    if (losingEarlyCount > earlyExitCount / 2) {
      patterns.push(`Majority of early exits happen on losing trades (${losingEarlyCount} of ${earlyExitCount}).`);
    }

    res.json({
      success: true,
      integritySummary: evaluated.integritySummary,
      data: {
        totalTrades,
        earlyExitCount,
        pct,
        totalR,
        avgR,
        reasons,
        emotions,
        setups,
        patterns
      }
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get Equity Curve points (Chronological cumulative R, Pips, and Profit)
// @route   GET /api/analytics/equity-curve
// @access  Private
const getEquityCurve = async (req, res, next) => {
  try {
    const userId = req.user._id;

    const evaluated = await fetchEvaluatedTradesForUser(userId, { userId }, {
      sort: { date: 1, time: 1, _id: 1 },
      source: 'analytics_equity_curve'
    });
    const completed = evaluated.trustedTrades.filter((t) => isCompletedResult(t));

    let cumulativeR = 0;
    let cumulativePips = 0;
    const curve = completed.map((t, idx) => {
      const normRes = normalizeTradeResult(t);
      const effPips = getEffectivePips(t);
      const effR = getEffectiveR(t);
      const effTp = normRes === 'BE' ? 0 : getEffectiveProfitUSD(t);

      cumulativeR += effR;
      cumulativePips += effPips;

      return {
        _id: t._id,
        tradeIndex: idx + 1,
        date: t.date,
        time: t.time,
        tradeName: t.tradeName,
        instrument: t.instrument,
        result: normRes,
        rr: t.rr,
        pips: effPips,
        pipsGain: effPips > 0 ? effPips : 0,
        loosePips: effPips < 0 ? Math.abs(effPips) : 0,
        takeProfit: effTp,
        takeProfitUSD: effTp,
        rResult: effR,
        cumulativeR: Number(cumulativeR.toFixed(2)),
        cumulativePips: Math.round(cumulativePips)
      };
    });

    res.json({
      success: true,
      integritySummary: evaluated.integritySummary,
      curve
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getKPIs,
  getBreakdowns,
  getEarlyExitAnalytics,
  getEquityCurve,
  getCalendarStats
};
