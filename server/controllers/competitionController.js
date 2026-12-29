const User = require('../models/User');
const Trade = require('../models/Trade');
const MT5Account = require('../models/MT5Account');
const { evaluateTradeCollectionIntegrity } = require('../utils/tradeIntegrity');
const { recordIntegrityFailuresForEvaluated } = require('../services/verifiedTradeService');
const {
  isValidCalendarDate,
  getReferenceDateWindow,
  normalizeTradeResult,
  isCompletedResult,
  getEffectiveProfitUSD,
  getEffectivePips,
  getEffectiveR
} = require('../utils/tradeClassification');

const MAX_LEADERBOARD_ENTRIES = 100;

const TRADE_INTEGRITY_SELECT = [
  '_id',
  'userId',
  'tradeName',
  'instrument',
  'date',
  'time',
  'direction',
  'entryPrice',
  'exitPrice',
  'stopLoss',
  'takeProfit',
  'takeProfitUSD',
  'lotSize',
  'result',
  'rr',
  'rResult',
  'pips',
  'commission',
  'swap',
  'session',
  'setupRating',
  'notes',
  'screenshotUrl',
  'imageUrl',
  'images',
  'mt5PositionId',
  'mt5AccountId',
  'isFromMT5',
  'mt5DataChanged',
  'journalStatus',
  'recordVersion',
  'createdAt',
  'integritySignature',
  'integrityVersion',
  'integrityKeyVersion',
  'integrityUpdatedAt',
  'integrityBaseline'
].join(' ');

// Coalesces strictly simultaneous in-flight leaderboard snapshots without caching stale state across sequential polls
const inflightLeaderboardSnapshots = new Map();

function sanitizePublicAvatar(rawAvatar) {
  if (typeof rawAvatar !== 'string') return '';
  const trimmed = rawAvatar.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed) && trimmed.length <= 1024) {
    return trimmed;
  }
  if (/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(trimmed) && trimmed.length <= 80000) {
    return trimmed;
  }
  return '';
}

function resolveLeaderboardWindow(periodRaw, todayDateRaw) {
  const normalized = String(periodRaw || '').toLowerCase();
  const period = ['all', 'year', 'month', 'week'].includes(normalized)
    ? normalized
    : 'year';

  const validToday = isValidCalendarDate(todayDateRaw) ? String(todayDateRaw).trim() : null;
  const {
    todayStr,
    calendarWeekStart,
    calendarMonthStart,
    calendarYearStart
  } = getReferenceDateWindow(validToday);

  if (period === 'year') {
    return { period, startDate: calendarYearStart, endDate: todayStr };
  }
  if (period === 'month') {
    return { period, startDate: calendarMonthStart, endDate: todayStr };
  }
  if (period === 'week') {
    return { period, startDate: calendarWeekStart, endDate: todayStr };
  }
  return { period: 'all', startDate: null, endDate: null };
}

async function computeLeaderboardSnapshot({ period, startDate, endDate }) {
  const users = await User.find({ role: { $ne: 'demo' } })
    .select('name userId role avatar tradingExperience createdAt')
    .lean();

  const eligibleUsers = (users || []).filter((u) => {
    if (!u || !u._id) return false;
    const role = String(u.role || 'user').toLowerCase();
    const handle = String(u.userId || '').trim().toLowerCase();
    return role !== 'demo' && handle !== '@protrader';
  });

  if (eligibleUsers.length === 0) {
    return {
      rankedEntries: [],
      statsMap: new Map(),
      generatedAt: new Date().toISOString()
    };
  }

  const eligibleIds = eligibleUsers.map((u) => u._id);
  const tradeFilter = { userId: { $in: eligibleIds } };
  if (startDate && endDate) {
    tradeFilter.date = { $gte: startDate, $lte: endDate };
  }

  const [candidateTrades, connectedMt5OwnerIds] = await Promise.all([
    Trade.find(tradeFilter).select(TRADE_INTEGRITY_SELECT).lean(),
    MT5Account.distinct('userId', { userId: { $in: eligibleIds }, status: 'connected' })
  ]);

  const connectedMt5Set = new Set((connectedMt5OwnerIds || []).map((id) => String(id)));

  const tradesByUser = new Map();
  for (const t of candidateTrades || []) {
    if (!t?.userId) continue;
    const key = String(t.userId);
    let bucket = tradesByUser.get(key);
    if (!bucket) {
      bucket = [];
      tradesByUser.set(key, bucket);
    }
    bucket.push(t);
  }

  const rankedEntries = [];
  const statsMap = new Map();

  for (const u of eligibleUsers) {
    const ownerKey = String(u._id);
    const userTrades = tradesByUser.get(ownerKey) || [];

    let trustedTrades = [];
    let excludedTamperedCount = 0;

    if (userTrades.length > 0) {
      const evaluated = evaluateTradeCollectionIntegrity(userTrades);
      trustedTrades = evaluated.trustedTrades || [];
      excludedTamperedCount = (evaluated.tamperedTrades?.length || 0) + (evaluated.unverifiedTrades?.length || 0);

      if (excludedTamperedCount > 0) {
        await recordIntegrityFailuresForEvaluated(evaluated, {
          userId: u._id,
          source: 'competition_leaderboard'
        });
      }
    }

    let rawNetPnL = 0;
    let totalPips = 0;
    let totalR = 0;
    let grossProfit = 0;
    let grossLoss = 0;
    let wins = 0;
    let losses = 0;
    let breakevens = 0;
    let bestTradePnL = 0;
    let hasPositiveTrade = false;
    let lastTradeDate = null;
    let hasMt5Trade = false;

    for (const t of trustedTrades) {
      if (!isCompletedResult(t)) continue;

      const res = normalizeTradeResult(t);
      const pnl = getEffectiveProfitUSD(t);
      const pips = getEffectivePips(t);
      const rVal = getEffectiveR(t);

      rawNetPnL += pnl;
      totalPips += pips;
      totalR += rVal;

      if (res === 'WIN') {
        wins += 1;
      } else if (res === 'LOSS') {
        losses += 1;
      } else if (res === 'BE') {
        breakevens += 1;
      }

      if (pnl > 0) {
        grossProfit += pnl;
        if (!hasPositiveTrade || pnl > bestTradePnL) {
          bestTradePnL = pnl;
          hasPositiveTrade = true;
        }
      } else if (pnl < 0) {
        grossLoss += Math.abs(pnl);
      }

      if (t.isFromMT5) {
        hasMt5Trade = true;
      }

      if (t.date && (!lastTradeDate || String(t.date) > lastTradeDate)) {
        lastTradeDate = String(t.date);
      }
    }

    const totalTrades = wins + losses + breakevens;
    const winRate = totalTrades > 0 ? Math.round((wins / totalTrades) * 1000) / 10 : 0;
    const netPnL = Math.round(rawNetPnL * 100) / 100;
    const avgTradePnL = totalTrades > 0 ? Math.round((rawNetPnL / totalTrades) * 100) / 100 : 0;
    const isPerfectPF = grossLoss === 0 && grossProfit > 0;
    const profitFactor = grossLoss > 0
      ? Math.round((grossProfit / grossLoss) * 100) / 100
      : (isPerfectPF ? null : 0);

    const userStats = {
      ownerKey,
      name: String(u.name || 'Trader').trim() || 'Trader',
      userId: String(u.userId || '').trim() || '@trader',
      avatar: sanitizePublicAvatar(u.avatar),
      tradingExperience: u.tradingExperience || 'Intermediate',
      mt5Verified: connectedMt5Set.has(ownerKey) || hasMt5Trade,
      rawNetPnL,
      netPnL,
      totalTrades,
      wins,
      losses,
      breakevens,
      winRate,
      totalPips: Math.round(totalPips * 10) / 10,
      totalR: Math.round(totalR * 100) / 100,
      grossProfit: Math.round(grossProfit * 100) / 100,
      grossLoss: Math.round(grossLoss * 100) / 100,
      profitFactor,
      isPerfectPF,
      avgTradePnL,
      bestTradePnL: hasPositiveTrade ? Math.round(bestTradePnL * 100) / 100 : 0,
      lastTradeDate,
      excludedTamperedCount,
      createdAtMs: u.createdAt ? new Date(u.createdAt).getTime() : 0
    };

    statsMap.set(ownerKey, userStats);

    if (totalTrades > 0) {
      rankedEntries.push(userStats);
    }
  }

  // Deterministic live ranking strictly by verified Net Profit (highest -> lowest),
  // breaking exact ties cleanly by win rate, total R, sample size, and account seniority.
  rankedEntries.sort((a, b) => {
    const pnlDiff = b.rawNetPnL - a.rawNetPnL;
    if (Math.abs(pnlDiff) > 1e-9) return pnlDiff;
    if (b.winRate !== a.winRate) return b.winRate - a.winRate;
    if (b.totalR !== a.totalR) return b.totalR - a.totalR;
    if (b.totalTrades !== a.totalTrades) return b.totalTrades - a.totalTrades;
    if (a.createdAtMs !== b.createdAtMs) return a.createdAtMs - b.createdAtMs;
    return a.userId.localeCompare(b.userId);
  });

  for (let i = 0; i < rankedEntries.length; i++) {
    rankedEntries[i].rank = i + 1;
  }

  return {
    rankedEntries,
    statsMap,
    generatedAt: new Date().toISOString()
  };
}

function serializePublicEntry(entry, requesterIdStr) {
  return {
    rank: entry.rank,
    name: entry.name,
    userId: entry.userId,
    avatar: entry.avatar,
    tradingExperience: entry.tradingExperience,
    mt5Verified: Boolean(entry.mt5Verified),
    isCurrentUser: entry.ownerKey === requesterIdStr,
    netPnL: entry.netPnL,
    totalTrades: entry.totalTrades,
    wins: entry.wins,
    losses: entry.losses,
    breakevens: entry.breakevens,
    winRate: entry.winRate,
    totalPips: entry.totalPips,
    profitFactor: entry.profitFactor,
    isPerfectPF: entry.isPerfectPF,
    avgTradePnL: entry.avgTradePnL,
    bestTradePnL: entry.bestTradePnL,
    lastTradeDate: entry.lastTradeDate
  };
}

// @desc    Get live Competition leaderboard (Top 3 Stage + Ranks #4 to #100) sorted by verified Net Profit
// @route   GET /api/competition/leaderboard
// @access  Private
const getCompetitionLeaderboard = async (req, res, next) => {
  try {
    const { period, startDate, endDate } = resolveLeaderboardWindow(
      req.query?.period,
      req.query?.todayDate
    );
    const cacheKey = `${period}:${startDate || 'all'}:${endDate || 'all'}`;

    let sharedPromise = inflightLeaderboardSnapshots.get(cacheKey);
    if (!sharedPromise) {
      sharedPromise = computeLeaderboardSnapshot({ period, startDate, endDate });
      inflightLeaderboardSnapshots.set(cacheKey, sharedPromise);
    }

    let snapshot;
    try {
      snapshot = await sharedPromise;
    } finally {
      if (inflightLeaderboardSnapshots.get(cacheKey) === sharedPromise) {
        inflightLeaderboardSnapshots.delete(cacheKey);
      }
    }

    const requesterIdStr = String(req.user?._id || '');
    const requesterRole = String(req.user?.role || '').toLowerCase();
    const requesterHandle = String(req.user?.userId || '').trim().toLowerCase();
    const isDemoViewer = requesterRole === 'demo' || requesterHandle === '@protrader';

    const top100Raw = snapshot.rankedEntries.slice(0, MAX_LEADERBOARD_ENTRIES);
    const serializedTop100 = top100Raw.map((entry) => serializePublicEntry(entry, requesterIdStr));

    const podium = serializedTop100.slice(0, 3);
    const standings = serializedTop100.slice(3, MAX_LEADERBOARD_ENTRIES);

    const leaderEntry = snapshot.rankedEntries[0] || null;
    const thirdEntry = snapshot.rankedEntries[2] || null;
    const hundredthEntry = snapshot.rankedEntries[MAX_LEADERBOARD_ENTRIES - 1] || null;

    let currentUser = null;
    if (isDemoViewer) {
      currentUser = {
        isDemo: true,
        ranked: false,
        rank: null,
        inTop3: false,
        inTop100: false,
        name: req.user?.name || 'Pro Trader (Demo)',
        userId: req.user?.userId || '@protrader',
        netPnL: 0,
        totalTrades: 0,
        winRate: 0,
        totalPips: 0,
        message: 'Demo workspaces are read-only previews and are excluded from official competition rankings.'
      };
    } else {
      const ownStats = snapshot.statsMap.get(requesterIdStr) || null;
      const ownRank = ownStats && ownStats.totalTrades > 0 ? ownStats.rank : null;
      const ownPnL = ownStats ? ownStats.netPnL : 0;
      const ownRawPnL = ownStats ? ownStats.rawNetPnL : 0;

      currentUser = {
        isDemo: false,
        ranked: ownRank !== null,
        rank: ownRank,
        inTop3: ownRank !== null && ownRank <= 3,
        inTop100: ownRank !== null && ownRank <= MAX_LEADERBOARD_ENTRIES,
        name: ownStats?.name || req.user?.name || 'Trader',
        userId: ownStats?.userId || req.user?.userId || '@trader',
        avatar: ownStats?.avatar || sanitizePublicAvatar(req.user?.avatar),
        mt5Verified: Boolean(ownStats?.mt5Verified),
        netPnL: ownPnL,
        totalTrades: ownStats?.totalTrades || 0,
        wins: ownStats?.wins || 0,
        losses: ownStats?.losses || 0,
        breakevens: ownStats?.breakevens || 0,
        winRate: ownStats?.winRate || 0,
        totalPips: ownStats?.totalPips || 0,
        profitFactor: ownStats?.profitFactor ?? 0,
        isPerfectPF: Boolean(ownStats?.isPerfectPF),
        excludedTamperedCount: ownStats?.excludedTamperedCount || 0,
        gapToLeader: leaderEntry && ownRank !== 1
          ? Math.max(0, Math.round((leaderEntry.rawNetPnL - ownRawPnL) * 100) / 100)
          : 0,
        gapToTop3: thirdEntry && (ownRank === null || ownRank > 3)
          ? Math.max(0, Math.round((thirdEntry.rawNetPnL - ownRawPnL) * 100) / 100)
          : 0,
        gapToTop100: hundredthEntry && (ownRank === null || ownRank > MAX_LEADERBOARD_ENTRIES)
          ? Math.max(0, Math.round((hundredthEntry.rawNetPnL - ownRawPnL) * 100) / 100)
          : 0
      };
    }

    const totalRankedTraders = snapshot.rankedEntries.length;
    const totalQualifiedProfitable = snapshot.rankedEntries.filter((e) => e.rawNetPnL > 0).length;
    const combinedTop100PnL = Math.round(
      top100Raw.reduce((sum, e) => sum + e.rawNetPnL, 0) * 100
    ) / 100;

    res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json({
      success: true,
      period,
      dateWindow: {
        startDate,
        endDate
      },
      generatedAt: snapshot.generatedAt,
      maxRankLimit: MAX_LEADERBOARD_ENTRIES,
      stats: {
        totalRankedTraders,
        displayedCount: serializedTop100.length,
        podiumCount: podium.length,
        standingsCount: standings.length,
        totalQualifiedProfitable,
        topProfitUSD: leaderEntry ? leaderEntry.netPnL : 0,
        combinedTop100PnL
      },
      podium,
      standings,
      currentUser
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getCompetitionLeaderboard,
  computeLeaderboardSnapshot
};
