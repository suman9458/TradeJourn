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
const { sanitizeUserSettings } = require('../utils/logger');
const { evaluateTradeCollectionIntegrity } = require('../utils/tradeIntegrity');
const {
  normalizeTradeResult,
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
  setupRating: t?.setupRating || '',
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

/**
 * Captures an encrypted archive snapshot of a user's complete profile, trades, playbook,
 * goals, sanitized MT5 accounts, and feedback into DeletedUser before purging live records.
 */
async function archiveAndDeleteUserAccount({
  targetUser,
  deletionType = 'self',
  deletedByUser = null,
  deletionReason = '',
  verifiedWithPin = false
}) {
  if (!targetUser || !targetUser._id) {
    throw new Error('Target user document is required for account deletion.');
  }

  const uid = targetUser._id;

  const [
    allUserTrades,
    goals,
    playbook,
    playbooksCount,
    feedbacks,
    mt5Accounts,
    auditLogsCount,
    conversationsCount,
    otpTokensCount
  ] = await Promise.all([
    Trade.find({ userId: uid }).sort({ date: -1, time: -1, createdAt: -1 }).lean(),
    Goal.find({ userId: uid }).lean(),
    Playbook.findOne({ userId: uid }).lean(),
    Playbook.countDocuments({ userId: uid }),
    Feedback.find({ userId: uid }).sort({ createdAt: -1 }).limit(50).lean(),
    MT5Account.find({ userId: uid }).select('-investorPassword -apiKeyHash -loginHash').lean(),
    TradeAuditLog.countDocuments({ userId: uid }),
    Conversation.countDocuments({ userId: uid }),
    OtpToken.countDocuments({ userId: uid })
  ]);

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
    ? (targetUser.userId || 'self')
    : (deletedByUser?.userId || deletedByUser?.name || 'admin');

  const safeAvatar = (typeof targetUser.avatar === 'string' && !/^data:image\//i.test(targetUser.avatar.trim()))
    ? targetUser.avatar.trim()
    : '';

  const deletedArchive = await DeletedUser.create({
    originalUserId: String(uid),
    name: targetUser.name || 'Trader',
    userId: targetUser.userId || `@deleted_${String(uid).slice(-6)}`,
    email: targetUser.email || '',
    phoneNumber: targetUser.phoneNumber || '',
    dob: targetUser.dob || '',
    role: targetUser.role || 'user',
    tradingExperience: targetUser.tradingExperience || 'Intermediate',
    avatar: safeAvatar,
    hasSecurityPin: Boolean(targetUser.hasSecurityPin || targetUser.securityPin),
    settings: sanitizeUserSettings(targetUser.settings),
    accountCreatedAt: targetUser.createdAt || null,
    accountUpdatedAt: targetUser.updatedAt || null,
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
  });

  // Purge all live user records across collections after archive creation succeeds
  await Promise.all([
    Trade.deleteMany({ userId: uid }),
    Goal.deleteMany({ userId: uid }),
    Playbook.deleteMany({ userId: uid }),
    Feedback.deleteMany({ userId: uid }),
    MT5Account.deleteMany({ userId: uid }),
    MT5AuditLog.deleteMany({ userId: uid }),
    MT5Deal.deleteMany({ userId: uid }),
    MT5Position.deleteMany({ userId: uid }),
    OtpToken.deleteMany({ userId: uid }),
    Conversation.deleteMany({ userId: uid }),
    TradeAuditLog.deleteMany({ userId: uid })
  ]);

  await User.deleteOne({ _id: uid });

  return deletedArchive;
}

module.exports = {
  archiveAndDeleteUserAccount,
  maskMt5Login
};
