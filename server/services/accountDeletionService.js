const mongoose = require('mongoose');
const User = require('../models/User');
const DeletedUser = require('../models/DeletedUser');
const Trade = require('../models/Trade');
const Goal = require('../models/Goal');
const Playbook = require('../models/Playbook');
const Feedback = require('../models/Feedback');
const MT5Account = require('../models/MT5Account');
const MT5AuditLog = require('../models/MT5AuditLog');
const MT5Deal = require('../models/MT5Deal');
const MT5Position = require('../models/MT5Position');
const OtpToken = require('../models/OtpToken');
const Conversation = require('../models/Conversation');
const TradeAuditLog = require('../models/TradeAuditLog');
const { AppError } = require('../middleware/errorHandler');
const { sanitizeUserSettings, logEvent } = require('../utils/logger');
const { evaluateTradeCollectionIntegrity } = require('../utils/tradeIntegrity');
const {
  normalizeTradeResult,
  normalizeSetupRating,
  getEffectiveProfitUSD,
  getEffectivePips
} = require('../utils/tradeClassification');

const MAX_ARCHIVED_TRADES = 1000;

const maskMt5Login = (rawLogin) => {
  if (rawLogin === undefined || rawLogin === null || rawLogin === '') return 'Protected';
  const str = String(rawLogin).trim();
  if (!str) return 'Protected';
  if (str.length <= 4) return '*'.repeat(str.length);
  return `****${str.slice(-4)}`;
};

const sanitizeImageRefs = (images) => {
  if (!Array.isArray(images)) return [];
  return images
    .filter((img) => typeof img === 'string' && img.trim() !== '' && !/^data:image\//i.test(img.trim()))
    .slice(0, 3);
};

const buildArchiveTradeSnapshot = (t) => ({
  _id: t?._id ? String(t._id) : '',
  tradeName: t?.tradeName || '',
  date: t?.date || '',
  time: t?.time || '',
  instrument: t?.instrument || '',
  direction: t?.direction || '',
  bias: t?.bias || '',
  session: t?.session || '',
  setupRating: normalizeSetupRating(t?.setupRating, ''),
  entryType: t?.entryType || '',
  confirmation: t?.confirmation || '',
  emotion: t?.emotion || '',
  marketCondition: t?.marketCondition || '',
  levelTraded: t?.levelTraded || '',
  reasonEarlyExit: t?.reasonEarlyExit || 'None',
  mistakes: Array.isArray(t?.mistakes) ? t.mistakes : [],
  notes: typeof t?.notes === 'string' ? t.notes : '',
  result: normalizeTradeResult(t),
  rr: Number(t?.rr || 0),
  rResult: Number(t?.rResult || 0),
  pips: getEffectivePips(t),
  takeProfit: Number(t?.takeProfit || 0),
  takeProfitUSD: getEffectiveProfitUSD(t),
  disciplineScore: Number(t?.disciplineScore ?? 0),
  tradeGrade: t?.tradeGrade || '',
  images: sanitizeImageRefs(t?.images),
  isFromMT5: Boolean(t?.isFromMT5),
  integrityStatus: t?.integrityStatus || 'VERIFIED',
  createdAt: t?.createdAt || null
});

function computeArchivePerformance(allUserTrades = []) {
  const evaluated = evaluateTradeCollectionIntegrity(allUserTrades);
  const trusted = evaluated.trustedTrades || [];

  let wins = 0;
  let losses = 0;
  let breakevens = 0;
  let totalPnL = 0;
  let totalPips = 0;
  let grossProfit = 0;
  let grossLoss = 0;

  const instrumentMap = {};
  const sessionMap = {};

  for (const t of trusted) {
    const res = normalizeTradeResult(t);
    if (res !== 'WIN' && res !== 'LOSS' && res !== 'BE') continue;

    const pnl = getEffectiveProfitUSD(t);
    const pips = getEffectivePips(t);
    totalPnL += pnl;
    totalPips += pips;

    if (pnl > 0) grossProfit += pnl;
    else if (pnl < 0) grossLoss += Math.abs(pnl);

    if (res === 'WIN') wins += 1;
    else if (res === 'LOSS') losses += 1;
    else if (res === 'BE') breakevens += 1;

    const instKey = String(t.instrument || 'Unknown').trim() || 'Unknown';
    if (!instrumentMap[instKey]) {
      instrumentMap[instKey] = { instrument: instKey, tradesCount: 0, wins: 0, totalPnL: 0, totalPips: 0 };
    }
    instrumentMap[instKey].tradesCount += 1;
    if (res === 'WIN') instrumentMap[instKey].wins += 1;
    instrumentMap[instKey].totalPnL += pnl;
    instrumentMap[instKey].totalPips += pips;

    const sesKey = String(t.session || 'Unknown').trim() || 'Unknown';
    if (!sessionMap[sesKey]) {
      sessionMap[sesKey] = { session: sesKey, tradesCount: 0, wins: 0, totalPnL: 0 };
    }
    sessionMap[sesKey].tradesCount += 1;
    if (res === 'WIN') sessionMap[sesKey].wins += 1;
    sessionMap[sesKey].totalPnL += pnl;
  }

  const totalTrades = wins + losses + breakevens;
  const winRate = totalTrades > 0 ? Math.round((wins / totalTrades) * 100) : 0;
  const profitFactor = grossLoss > 0
    ? Math.round((grossProfit / grossLoss) * 100) / 100
    : grossProfit > 0 ? 99.9 : 0;

  const instruments = Object.values(instrumentMap)
    .sort((a, b) => b.tradesCount - a.tradesCount)
    .slice(0, 8)
    .map((i) => ({
      instrument: i.instrument,
      tradesCount: i.tradesCount,
      winRate: i.tradesCount > 0 ? Math.round((i.wins / i.tradesCount) * 100) : 0,
      totalPnL: Math.round(i.totalPnL * 100) / 100,
      totalPips: Math.round(i.totalPips * 10) / 10
    }));

  const sessions = Object.values(sessionMap)
    .sort((a, b) => b.tradesCount - a.tradesCount)
    .map((s) => ({
      session: s.session,
      tradesCount: s.tradesCount,
      winRate: s.tradesCount > 0 ? Math.round((s.wins / s.tradesCount) * 100) : 0,
      totalPnL: Math.round(s.totalPnL * 100) / 100
    }));

  return {
    integritySummary: evaluated.integritySummary,
    performanceSnapshot: {
      totalTrades,
      wins,
      losses,
      breakevens,
      winRate,
      totalPnL: Math.round(totalPnL * 100) / 100,
      totalPips: Math.round(totalPips * 10) / 10,
      grossProfit: Math.round(grossProfit * 100) / 100,
      grossLoss: Math.round(grossLoss * 100) / 100,
      profitFactor,
      instruments,
      sessions
    }
  };
}

const activeDeletionUsers = new Set();

const isProtectedDemoAccount = (user) => Boolean(
  user?.isDemo
  || user?.role === 'demo'
  || user?.email === 'protrader@tradejourn.com'
  || user?.userId === '@protrader'
);

const isTransactionUnavailableError = (err) => {
  if (!err) return false;
  if (err.code === 20 || err.codeName === 'IllegalOperation') return true;
  const msg = typeof err.message === 'string' ? err.message : '';
  return /Transaction numbers are only allowed on a replica set member or mongos|does not support transactions|transactions are not supported|replica set member/i.test(msg);
};

const isTransientTransactionConflict = (err) => {
  if (!err || err instanceof AppError) return false;
  if (err.code === 112 || err.codeName === 'WriteConflict') return true;
  if (typeof err.hasErrorLabel === 'function' && err.hasErrorLabel('TransientTransactionError')) {
    return true;
  }
  return false;
};

/**
 * Atomically captures an encrypted archive snapshot of a user's complete profile, trades, playbook,
 * goals, sanitized MT5 accounts, and feedback into DeletedUser before purging all live records
 * inside a single MongoDB ACID transaction. Fails safely with no partial state if transactions are unavailable.
 */
async function archiveAndDeleteUserAccount({
  targetUser,
  deletionType = 'self',
  deletedByUser = null,
  deletionReason = '',
  verifiedWithPin = false
}) {
  if (!targetUser || !targetUser._id) {
    throw new AppError('Target user document is required for account deletion.', 400, 'INVALID_TARGET_USER');
  }

  if (!['self', 'admin'].includes(deletionType)) {
    throw new AppError('Unsupported account deletion type.', 400, 'INVALID_DELETION_TYPE');
  }

  if (deletionType === 'self' && !verifiedWithPin) {
    throw new AppError('Mandatory 4-digit Security PIN verification is required to delete your account.', 400, 'PIN_REQUIRED');
  }

  const uid = targetUser._id;
  const uidStr = String(uid);

  if (deletionType === 'admin' && deletedByUser && String(deletedByUser._id) === uidStr) {
    throw new AppError('You cannot delete your own admin account while logged in.', 400, 'SELF_ADMIN_DELETE_BLOCKED');
  }

  if (isProtectedDemoAccount(targetUser)) {
    throw new AppError('The public demonstration account cannot be deleted.', 403, 'DEMO_READ_ONLY');
  }

  if (targetUser.userId === '@sumansingh9458') {
    throw new AppError('The primary system admin account (@sumansingh9458) cannot be deleted.', 400, 'PRIMARY_ADMIN_PROTECTED');
  }

  if (mongoose.connection?.readyState !== 1) {
    throw new AppError('Database connection unavailable; atomic account deletion aborted.', 503, 'DATABASE_UNAVAILABLE');
  }

  if (activeDeletionUsers.has(uidStr)) {
    throw new AppError('Account deletion is already in progress for this user.', 409, 'DELETION_IN_PROGRESS');
  }

  activeDeletionUsers.add(uidStr);
  const maxAttempts = 2;

  try {
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const session = await mongoose.startSession();
      try {
        session.startTransaction({
          readConcern: { level: 'snapshot' },
          writeConcern: { w: 'majority' }
        });

        // 1. Re-fetch live user inside the transaction for snapshot/lock consistency
        const liveUser = await User.findById(uid).select('+securityPin').session(session);
        if (!liveUser) {
          throw new AppError('User account not found or has already been deleted.', 404, 'USER_NOT_FOUND');
        }

        if (isProtectedDemoAccount(liveUser)) {
          throw new AppError('The public demonstration account cannot be deleted.', 403, 'DEMO_READ_ONLY');
        }
        if (liveUser.userId === '@sumansingh9458') {
          throw new AppError('The primary system admin account (@sumansingh9458) cannot be deleted.', 400, 'PRIMARY_ADMIN_PROTECTED');
        }

        // 2. Reject if an archive already exists inside the transaction
        const existingArchive = await DeletedUser.findOne({ originalUserId: uidStr })
          .select('_id')
          .session(session)
          .lean();
        if (existingArchive) {
          throw new AppError('An archive already exists for this account; duplicate deletion aborted.', 409, 'ACCOUNT_ALREADY_DELETED');
        }

        // 3. Read all user-owned collections sequentially on the single transaction session
        const allUserTrades = await Trade.find({ userId: uid })
          .sort({ date: -1, time: -1, createdAt: -1 })
          .session(session)
          .lean();
        const goals = await Goal.find({ userId: uid }).session(session).lean();
        const playbook = await Playbook.findOne({ userId: uid }).session(session).lean();
        const playbooksCount = await Playbook.countDocuments({ userId: uid }).session(session);
        const feedbacks = await Feedback.find({ userId: uid })
          .sort({ createdAt: -1 })
          .limit(50)
          .session(session)
          .lean();
        const mt5Accounts = await MT5Account.find({ userId: uid })
          .select('-investorPassword -apiKeyHash -loginHash')
          .session(session)
          .lean();
        const auditLogsCount = await TradeAuditLog.countDocuments({ userId: uid }).session(session);
        const conversationsCount = await Conversation.countDocuments({ userId: uid }).session(session);
        const otpTokensCount = await OtpToken.countDocuments({ userId: uid }).session(session);

        const { integritySummary, performanceSnapshot } = computeArchivePerformance(allUserTrades);
        const archivedTrades = allUserTrades.slice(0, MAX_ARCHIVED_TRADES).map(buildArchiveTradeSnapshot);

        const sanitizedMt5Accounts = (mt5Accounts || []).map((acc) => ({
          _id: acc?._id ? String(acc._id) : '',
          serverName: acc?.serverName || '',
          maskedLogin: maskMt5Login(acc?.login),
          accountName: acc?.accountName || '',
          tradeMode: acc?.tradeMode || 'demo',
          accountType: acc?.accountType || 'hedging',
          currency: acc?.currency || 'USD',
          leverage: Number(acc?.leverage || 100),
          balance: Number.isFinite(Number(acc?.balance)) ? Number(acc.balance) : 0,
          equity: Number.isFinite(Number(acc?.equity)) ? Number(acc.equity) : 0,
          status: acc?.status || 'disconnected',
          connectionMethod: acc?.connectionMethod || 'cloud',
          lastHeartbeat: acc?.lastHeartbeat || null,
          lastSyncTime: acc?.lastSyncTime || null
        }));

        const deletedByLabel = deletionType === 'self'
          ? (liveUser.userId || 'self')
          : (deletedByUser?.userId || deletedByUser?.name || 'admin');

        const safeAvatar = (typeof liveUser.avatar === 'string' && !/^data:image\//i.test(liveUser.avatar.trim()))
          ? liveUser.avatar.trim()
          : '';

        const archivePayload = {
          originalUserId: uidStr,
          name: liveUser.name || 'Trader',
          userId: liveUser.userId || `@deleted_${uidStr.slice(-6)}`,
          email: liveUser.email || '',
          phoneNumber: liveUser.phoneNumber || '',
          dob: liveUser.dob || '',
          role: liveUser.role || 'user',
          tradingExperience: liveUser.tradingExperience || 'Intermediate',
          avatar: safeAvatar,
          hasSecurityPin: Boolean(liveUser.hasSecurityPin || liveUser.securityPin),
          settings: sanitizeUserSettings(liveUser.settings),
          accountCreatedAt: liveUser.createdAt || null,
          accountUpdatedAt: liveUser.updatedAt || null,
          deletedAt: new Date(),
          deletionType,
          deletedBy: String(deletedByLabel).slice(0, 80),
          deletionReason: String(deletionReason || '').trim().slice(0, 300),
          verifiedWithPin: Boolean(verifiedWithPin),
          performanceSnapshot,
          integritySummary,
          archivedTrades,
          archivedTradesTotal: allUserTrades.length,
          archivedTradesTruncated: allUserTrades.length > MAX_ARCHIVED_TRADES,
          playbookSnapshot: playbook || null,
          goalsSnapshot: Array.isArray(goals) ? goals : [],
          mt5AccountsSnapshot: sanitizedMt5Accounts,
          feedbacksSnapshot: Array.isArray(feedbacks) ? feedbacks : [],
          counts: {
            trades: allUserTrades.length,
            goals: Array.isArray(goals) ? goals.length : 0,
            playbooks: playbooksCount || 0,
            feedbacks: Array.isArray(feedbacks) ? feedbacks.length : 0,
            mt5Accounts: sanitizedMt5Accounts.length,
            auditLogs: auditLogsCount || 0,
            conversations: conversationsCount || 0,
            otpTokens: otpTokensCount || 0
          }
        };

        // 4. Create archive document inside transaction
        const createdArchives = await DeletedUser.create([archivePayload], { session });
        const deletedArchive = Array.isArray(createdArchives) ? createdArchives[0] : createdArchives;
        if (!deletedArchive) {
          throw new AppError('Failed to persist account archive inside transaction.', 500, 'ARCHIVE_CREATION_FAILED');
        }

        // 5. Purge every related collection sequentially using the same transaction session
        await Trade.deleteMany({ userId: uid }, { session });
        await Goal.deleteMany({ userId: uid }, { session });
        await Playbook.deleteMany({ userId: uid }, { session });
        await Feedback.deleteMany({ userId: uid }, { session });
        await MT5Account.deleteMany({ userId: uid }, { session });
        await MT5AuditLog.deleteMany({ userId: uid }, { session });
        await MT5Deal.deleteMany({ userId: uid }, { session });
        await MT5Position.deleteMany({ userId: uid }, { session });
        await OtpToken.deleteMany({ userId: uid }, { session });
        await Conversation.deleteMany({ userId: uid }, { session });
        await TradeAuditLog.deleteMany({ userId: uid }, { session });

        // 6. Final user deletion inside transaction
        const userDeleteRes = await User.deleteOne({ _id: uid }, { session });
        if (!userDeleteRes || userDeleteRes.deletedCount !== 1) {
          throw new AppError('User record was modified or already deleted; transaction aborted.', 409, 'USER_DELETE_CONFLICT');
        }

        // 7. Commit ONLY after archive + all collection deletions + user deletion succeed
        await session.commitTransaction();
        return deletedArchive;
      } catch (err) {
        if (session.inTransaction()) {
          await session.abortTransaction().catch(() => {});
        }

        if (isTransactionUnavailableError(err)) {
          logEvent('error', 'atomic_deletion_transactions_unavailable', { targetUserId: uidStr });
          throw new AppError(
            'Account deletion requires atomic database transactions, which are currently unavailable. No account data was deleted.',
            503,
            'TRANSACTIONS_UNAVAILABLE'
          );
        }

        if (err?.code === 11000) {
          throw new AppError(
            'An archive already exists for this account; duplicate deletion aborted.',
            409,
            'ACCOUNT_ALREADY_DELETED'
          );
        }

        if (isTransientTransactionConflict(err) && attempt < maxAttempts) {
          continue;
        }

        logEvent('error', 'atomic_account_deletion_aborted', {
          targetUserId: uidStr,
          code: err?.code || 'DELETION_ABORTED',
          error: err
        });
        throw err;
      } finally {
        await session.endSession().catch(() => {});
      }
    }

    throw new AppError('Account deletion could not be completed due to a concurrent update.', 409, 'DELETION_CONFLICT');
  } finally {
    activeDeletionUsers.delete(uidStr);
  }
}

module.exports = {
  archiveAndDeleteUserAccount,
  maskMt5Login
};
