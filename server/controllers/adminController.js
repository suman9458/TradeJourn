const mongoose = require('mongoose');
const User = require('../models/User');
const DeletedUser = require('../models/DeletedUser');
const Trade = require('../models/Trade');
const Goal = require('../models/Goal');
const Playbook = require('../models/Playbook');
const Feedback = require('../models/Feedback');
const MT5Account = require('../models/MT5Account');
const { sanitizeUserSettings } = require('../utils/logger');
const { evaluateTradeCollectionIntegrity } = require('../utils/tradeIntegrity');
const { computeUserIdHash, computeEmailHash, computePhoneHashes } = require('../utils/blindIndex');
const { archiveAndDeleteUserAccount } = require('../services/accountDeletionService');

// @desc    Get all users with live profile metadata, telemetry, and trade aggregates (Admin only)
// @route   GET /api/admin/users
// @access  Private / Admin
const getAllUsers = async (req, res, next) => {
  try {
    const rawSearch = typeof req.query?.search === 'string' ? req.query.search.trim() : '';
    const lowerSearch = rawSearch.toLowerCase();

    let mongoFilter = {};
    if (rawSearch && (rawSearch.includes('@') || /^\+?\d{7,}$/.test(rawSearch.replace(/[\s\-()]/g, '')))) {
      const exactOr = [];
      const uHash = computeUserIdHash(rawSearch);
      const eHash = computeEmailHash(rawSearch);
      const { phoneHash, phoneLast10Hash } = computePhoneHashes(rawSearch);
      if (uHash) exactOr.push({ userIdHash: uHash });
      if (eHash) exactOr.push({ emailHash: eHash });
      if (phoneHash) exactOr.push({ phoneHash });
      if (phoneLast10Hash) exactOr.push({ phoneLast10Hash });
      // Allow exact blind-index lookup or fall back safely to encrypted full scan below
      void exactOr;
    }

    const users = await User.find(mongoFilter)
      .select('-password +securityPin')
      .sort({ createdAt: -1 })
      .lean();

    // 1. Live Aggregate trade metrics per user (Wins, Losses, BE, PnL, Pips, Last Trade)
    const tradeAgg = await Trade.aggregate([
      {
        $group: {
          _id: '$userId',
          totalTrades: { $sum: 1 },
          wins: { $sum: { $cond: [{ $eq: ['$result', 'WIN'] }, 1, 0] } },
          losses: { $sum: { $cond: [{ $eq: ['$result', 'LOSS'] }, 1, 0] } },
          breakevens: { $sum: { $cond: [{ $eq: ['$result', 'BE'] }, 1, 0] } },
          totalPnL: { $sum: '$takeProfitUSD' },
          totalPips: { $sum: '$pips' },
          lastTradeDate: { $max: '$date' }
        }
      }
    ]);
    const tradeStatsMap = new Map(tradeAgg.map(t => [t._id ? t._id.toString() : '', t]));

    // 2. Auxiliary counts: Playbooks, Feedbacks, MT5 Accounts
    const [playbookCounts, feedbackCounts, mt5Counts] = await Promise.all([
      Playbook.aggregate([{ $group: { _id: '$userId', count: { $sum: 1 } } }]),
      Feedback.aggregate([{ $group: { _id: '$userId', count: { $sum: 1 } } }]),
      MT5Account.aggregate([{ $group: { _id: '$userId', count: { $sum: 1 } } }])
    ]);

    const playbookMap = new Map(playbookCounts.map(p => [p._id ? p._id.toString() : '', p.count]));
    const feedbackMap = new Map(feedbackCounts.map(f => [f._id ? f._id.toString() : '', f.count]));
    const mt5Map = new Map(mt5Counts.map(m => [m._id ? m._id.toString() : '', m.count]));

    const formattedUsers = users.map(u => {
      const uIdStr = u._id.toString();
      const tStats = tradeStatsMap.get(uIdStr) || {
        totalTrades: 0,
        wins: 0,
        losses: 0,
        breakevens: 0,
        totalPnL: 0,
        totalPips: 0,
        lastTradeDate: null
      };

      const winRate = tStats.totalTrades > 0
        ? Math.round((tStats.wins / tStats.totalTrades) * 100)
        : 0;

      return {
        id: u._id,
        name: u.name,
        userId: u.userId,
        email: u.email || '',
        phoneNumber: u.phoneNumber || '',
        role: u.role || 'user',
        tradingExperience: u.tradingExperience || 'Intermediate',
        dob: u.dob || '',
        avatar: u.avatar || '',
        hasSecurityPin: Boolean(u.hasSecurityPin || u.securityPin),
        totalTrades: tStats.totalTrades,
        wins: tStats.wins,
        losses: tStats.losses,
        breakevens: tStats.breakevens,
        winRate,
        totalPnL: Math.round(tStats.totalPnL * 100) / 100,
        totalPips: Math.round(tStats.totalPips * 10) / 10,
        lastTradeDate: tStats.lastTradeDate,
        playbookCount: playbookMap.get(uIdStr) || 0,
        feedbackCount: feedbackMap.get(uIdStr) || 0,
        mt5Connected: (mt5Map.get(uIdStr) || 0) > 0,
        mt5AccountsCount: mt5Map.get(uIdStr) || 0,
        settings: sanitizeUserSettings(u.settings),
        createdAt: u.createdAt,
        updatedAt: u.updatedAt
      };
    });

    const filteredFormattedUsers = lowerSearch
      ? formattedUsers.filter((u) => {
          const hay = [u.name, u.userId, u.email, u.phoneNumber, u.role]
            .map((v) => String(v || '').toLowerCase());
          return hay.some((field) => field.includes(lowerSearch));
        })
      : formattedUsers;

    const totalPlatformTrades = filteredFormattedUsers.reduce((sum, u) => sum + u.totalTrades, 0);
    const totalPlatformPnL = Math.round(filteredFormattedUsers.reduce((sum, u) => sum + u.totalPnL, 0) * 100) / 100;
    const activeTradersCount = filteredFormattedUsers.filter(u => u.totalTrades > 0).length;

    const stats = {
      totalUsers: filteredFormattedUsers.length,
      adminCount: filteredFormattedUsers.filter(u => u.role === 'admin').length,
      proCount: filteredFormattedUsers.filter(u => u.role === 'pro').length,
      userCount: filteredFormattedUsers.filter(u => u.role === 'user').length,
      demoCount: filteredFormattedUsers.filter(u => u.role === 'demo').length,
      activeTradersCount,
      totalTradesAcrossAll: totalPlatformTrades,
      totalPlatformPnL
    };

    res.json({
      success: true,
      stats,
      users: filteredFormattedUsers
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get complete deep details, recent trades, and platform telemetry for a single user (Admin only)
// @route   GET /api/admin/users/:id
// @access  Private / Admin
const getUserDeepDetails = async (req, res, next) => {
  try {
    const { id } = req.params;

    const user = await User.findById(id)
      .select('-password +securityPin')
      .lean();

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    // 1. Fetch user trades and verify cryptographic integrity
    const allUserTrades = await Trade.find({ userId: id })
      .sort({ date: -1, createdAt: -1 })
      .lean();

    const evaluated = evaluateTradeCollectionIntegrity(allUserTrades);
    const trustedIds = evaluated.trustedTrades.map((t) => t._id);
    const recentTrades = allUserTrades.slice(0, 30);

    // 2. Aggregate instrument performance breakdown (excluding tampered/unverified records)
    const instrumentBreakdown = await Trade.aggregate([
      { $match: { userId: user._id, _id: { $in: trustedIds } } },
      {
        $group: {
          _id: '$instrument',
          tradesCount: { $sum: 1 },
          wins: { $sum: { $cond: [{ $eq: ['$result', 'WIN'] }, 1, 0] } },
          totalPnL: { $sum: '$takeProfitUSD' },
          totalPips: { $sum: '$pips' }
        }
      },
      { $sort: { tradesCount: -1 } },
      { $limit: 8 }
    ]);

    // 3. Aggregate session performance breakdown (excluding tampered/unverified records)
    const sessionBreakdown = await Trade.aggregate([
      { $match: { userId: user._id, _id: { $in: trustedIds } } },
      {
        $group: {
          _id: '$session',
          tradesCount: { $sum: 1 },
          wins: { $sum: { $cond: [{ $eq: ['$result', 'WIN'] }, 1, 0] } },
          totalPnL: { $sum: '$takeProfitUSD' }
        }
      },
      { $sort: { tradesCount: -1 } }
    ]);

    // 4. Lifetime stats (excluding tampered/unverified records)
    const lifetimeAgg = await Trade.aggregate([
      { $match: { userId: user._id, _id: { $in: trustedIds } } },
      {
        $group: {
          _id: null,
          totalTrades: { $sum: 1 },
          wins: { $sum: { $cond: [{ $eq: ['$result', 'WIN'] }, 1, 0] } },
          losses: { $sum: { $cond: [{ $eq: ['$result', 'LOSS'] }, 1, 0] } },
          breakevens: { $sum: { $cond: [{ $eq: ['$result', 'BE'] }, 1, 0] } },
          totalPnL: { $sum: '$takeProfitUSD' },
          totalPips: { $sum: '$pips' },
          grossProfit: {
            $sum: { $cond: [{ $gt: ['$takeProfitUSD', 0] }, '$takeProfitUSD', 0] }
          },
          grossLoss: {
            $sum: { $cond: [{ $lt: ['$takeProfitUSD', 0] }, { $abs: '$takeProfitUSD' }, 0] }
          }
        }
      }
    ]);

    const lt = lifetimeAgg[0] || {
      totalTrades: 0,
      wins: 0,
      losses: 0,
      breakevens: 0,
      totalPnL: 0,
      totalPips: 0,
      grossProfit: 0,
      grossLoss: 0
    };

    const profitFactor = lt.grossLoss > 0
      ? Math.round((lt.grossProfit / lt.grossLoss) * 100) / 100
      : lt.grossProfit > 0 ? 99.9 : 0;

    const winRate = lt.totalTrades > 0
      ? Math.round((lt.wins / lt.totalTrades) * 100)
      : 0;

    // 5. Fetch Auxiliaries: Playbook, MT5 Accounts, Feedbacks
    const [playbook, mt5Accounts, feedbacks] = await Promise.all([
      Playbook.findOne({ userId: id }).lean(),
      MT5Account.find({ userId: id }).select('-password -investorPassword -apiKeyHash -loginHash').lean(),
      Feedback.find({ userId: id }).sort({ createdAt: -1 }).limit(10).lean()
    ]);

    res.json({
      success: true,
      user: {
        id: user._id,
        name: user.name,
        userId: user.userId,
        email: user.email || '',
        phoneNumber: user.phoneNumber || '',
        role: user.role || 'user',
        tradingExperience: user.tradingExperience || 'Intermediate',
        dob: user.dob || '',
        avatar: user.avatar || '',
        hasSecurityPin: Boolean(user.hasSecurityPin || user.securityPin),
        settings: sanitizeUserSettings(user.settings),
        createdAt: user.createdAt,
        updatedAt: user.updatedAt
      },
      integritySummary: evaluated.integritySummary,
      performance: {
        totalTrades: lt.totalTrades,
        wins: lt.wins,
        losses: lt.losses,
        breakevens: lt.breakevens,
        winRate,
        totalPnL: Math.round(lt.totalPnL * 100) / 100,
        totalPips: Math.round(lt.totalPips * 10) / 10,
        grossProfit: Math.round(lt.grossProfit * 100) / 100,
        grossLoss: Math.round(lt.grossLoss * 100) / 100,
        profitFactor,
        instruments: instrumentBreakdown.map(i => ({
          instrument: i._id || 'Unknown',
          tradesCount: i.tradesCount,
          winRate: i.tradesCount > 0 ? Math.round((i.wins / i.tradesCount) * 100) : 0,
          totalPnL: Math.round(i.totalPnL * 100) / 100,
          totalPips: Math.round(i.totalPips * 10) / 10
        })),
        sessions: sessionBreakdown.map(s => ({
          session: s._id || 'Unknown',
          tradesCount: s.tradesCount,
          winRate: s.tradesCount > 0 ? Math.round((s.wins / s.tradesCount) * 100) : 0,
          totalPnL: Math.round(s.totalPnL * 100) / 100
        }))
      },
      recentTrades,
      playbook: playbook || null,
      mt5Accounts: mt5Accounts || [],
      feedbacks: feedbacks || []
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update a user's role (Admin only)
// @route   PATCH /api/admin/users/:id/role
// @access  Private / Admin
const updateUserRole = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { role } = req.body;

    const allowedRoles = ['user', 'admin', 'pro', 'demo'];
    if (!role || !allowedRoles.includes(role)) {
      return res.status(400).json({
        success: false,
        message: `Invalid role. Allowed roles are: ${allowedRoles.join(', ')}`
      });
    }

    const targetUser = await User.findById(id);
    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    // Protection: Prevent demoting primary admin or oneself
    if (targetUser._id.toString() === req.user._id.toString() && role !== 'admin') {
      return res.status(400).json({
        success: false,
        message: 'You cannot remove your own admin privileges.'
      });
    }
    if (targetUser.userId === '@sumansingh9458' && role !== 'admin') {
      return res.status(400).json({
        success: false,
        message: 'The primary system admin account (@sumansingh9458) cannot be demoted.'
      });
    }

    targetUser.role = role;
    await targetUser.save();

    res.json({
      success: true,
      message: `User role updated to ${role} successfully.`,
      user: {
        id: targetUser._id,
        name: targetUser.name,
        userId: targetUser.userId,
        role: targetUser.role
      }
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete a user account and purge their data (Admin only)
// @route   DELETE /api/admin/users/:id
// @access  Private / Admin
const deleteUser = async (req, res, next) => {
  try {
    const { id } = req.params;

    const targetUser = await User.findById(id);
    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    // Protection: Prevent deleting yourself or the primary admin
    if (targetUser._id.toString() === req.user._id.toString()) {
      return res.status(400).json({
        success: false,
        message: 'You cannot delete your own admin account while logged in.'
      });
    }
    if (targetUser.userId === '@sumansingh9458') {
      return res.status(400).json({
        success: false,
        code: 'PRIMARY_ADMIN_PROTECTED',
        message: 'The primary system admin account (@sumansingh9458) cannot be deleted.'
      });
    }
    if (
      targetUser.isDemo
      || targetUser.role === 'demo'
      || targetUser.email === 'protrader@tradejourn.com'
      || targetUser.userId === '@protrader'
    ) {
      return res.status(403).json({
        success: false,
        code: 'DEMO_READ_ONLY',
        message: 'The public demonstration account cannot be deleted.'
      });
    }

    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    const archived = await archiveAndDeleteUserAccount({
      targetUser,
      deletionType: 'admin',
      deletedByUser: req.user,
      deletionReason: reason || 'Removed by administrator',
      verifiedWithPin: false
    });

    res.json({
      success: true,
      message: `User account @${targetUser.userId.replace(/^@/, '')} archived and purged cleanly.`,
      deletedArchiveId: archived._id
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get list of all deleted user archives (Admin only)
// @route   GET /api/admin/deleted-users
// @access  Private / Admin
const getDeletedUsers = async (req, res, next) => {
  try {
    const rawSearch = typeof req.query?.search === 'string' ? req.query.search.trim() : '';
    const lowerSearch = rawSearch.toLowerCase();

    const archives = await DeletedUser.find({})
      .select('-archivedTrades -playbookSnapshot -goalsSnapshot -feedbacksSnapshot')
      .sort({ deletedAt: -1 })
      .lean();

    const formatted = archives.map((a) => {
      const perf = a.performanceSnapshot || {};
      const counts = a.counts || {};
      return {
        id: a._id,
        originalUserId: a.originalUserId,
        name: a.name || 'Unnamed Trader',
        userId: a.userId || '',
        email: a.email || '',
        phoneNumber: a.phoneNumber || '',
        dob: a.dob || '',
        avatar: a.avatar || '',
        role: a.role || 'user',
        tradingExperience: a.tradingExperience || 'Intermediate',
        hasSecurityPin: Boolean(a.hasSecurityPin),
        settings: sanitizeUserSettings(a.settings),
        accountCreatedAt: a.accountCreatedAt,
        deletedAt: a.deletedAt,
        deletionType: a.deletionType || 'self',
        deletedBy: a.deletedBy || '',
        deletionReason: a.deletionReason || '',
        verifiedWithPin: Boolean(a.verifiedWithPin),
        totalTrades: Number(perf.totalTrades || counts.trades || 0),
        wins: Number(perf.wins || 0),
        losses: Number(perf.losses || 0),
        breakevens: Number(perf.breakevens || 0),
        winRate: Number(perf.winRate || 0),
        totalPnL: Number(perf.totalPnL || 0),
        totalPips: Number(perf.totalPips || 0),
        counts: {
          trades: Number(counts.trades || 0),
          goals: Number(counts.goals || 0),
          playbooks: Number(counts.playbooks || 0),
          feedbacks: Number(counts.feedbacks || 0),
          mt5Accounts: Number(counts.mt5Accounts || 0),
          auditLogs: Number(counts.auditLogs || 0),
          conversations: Number(counts.conversations || 0),
          otpTokens: Number(counts.otpTokens || 0)
        },
        mt5AccountsCount: Number(counts.mt5Accounts || (Array.isArray(a.mt5AccountsSnapshot) ? a.mt5AccountsSnapshot.length : 0))
      };
    });

    const filtered = lowerSearch
      ? formatted.filter((u) => {
          const hay = [u.name, u.userId, u.email, u.phoneNumber, u.role, u.deletedBy, u.deletionReason]
            .map((v) => String(v || '').toLowerCase());
          return hay.some((field) => field.includes(lowerSearch));
        })
      : formatted;

    const stats = {
      totalDeleted: filtered.length,
      selfDeletedCount: filtered.filter((u) => u.deletionType === 'self').length,
      adminDeletedCount: filtered.filter((u) => u.deletionType === 'admin').length,
      totalDeletedTrades: filtered.reduce((sum, u) => sum + u.totalTrades, 0),
      totalDeletedPnL: Math.round(filtered.reduce((sum, u) => sum + u.totalPnL, 0) * 100) / 100
    };

    res.json({
      success: true,
      stats,
      deletedUsers: filtered
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get complete archived snapshot and details of a deleted user (Admin only)
// @route   GET /api/admin/deleted-users/:id
// @access  Private / Admin
const getDeletedUserDetails = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid deleted user archive ID.' });
    }

    const archive = await DeletedUser.findById(id).lean();
    if (!archive) {
      return res.status(404).json({ success: false, message: 'Deleted user record not found.' });
    }

    res.json({
      success: true,
      user: {
        id: archive._id,
        originalUserId: archive.originalUserId,
        name: archive.name || 'Unnamed Trader',
        userId: archive.userId || '',
        email: archive.email || '',
        phoneNumber: archive.phoneNumber || '',
        dob: archive.dob || '',
        avatar: archive.avatar || '',
        role: archive.role || 'user',
        tradingExperience: archive.tradingExperience || 'Intermediate',
        hasSecurityPin: Boolean(archive.hasSecurityPin),
        settings: sanitizeUserSettings(archive.settings),
        createdAt: archive.accountCreatedAt,
        updatedAt: archive.accountUpdatedAt,
        deletedAt: archive.deletedAt,
        deletionType: archive.deletionType || 'self',
        deletedBy: archive.deletedBy || '',
        deletionReason: archive.deletionReason || '',
        verifiedWithPin: Boolean(archive.verifiedWithPin)
      },
      integritySummary: archive.integritySummary || {},
      performance: archive.performanceSnapshot || {
        totalTrades: 0,
        wins: 0,
        losses: 0,
        breakevens: 0,
        winRate: 0,
        totalPnL: 0,
        totalPips: 0,
        grossProfit: 0,
        grossLoss: 0,
        profitFactor: 0,
        instruments: [],
        sessions: []
      },
      recentTrades: Array.isArray(archive.archivedTrades) ? archive.archivedTrades : [],
      archivedTradesTotal: Number(archive.archivedTradesTotal || 0),
      archivedTradesTruncated: Boolean(archive.archivedTradesTruncated),
      playbook: archive.playbookSnapshot || null,
      goals: Array.isArray(archive.goalsSnapshot) ? archive.goalsSnapshot : [],
      mt5Accounts: Array.isArray(archive.mt5AccountsSnapshot) ? archive.mt5AccountsSnapshot : [],
      feedbacks: Array.isArray(archive.feedbacksSnapshot) ? archive.feedbacksSnapshot : [],
      counts: archive.counts || {}
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Permanently erase a deleted user archive record from Admin Deleted Users vault
// @route   DELETE /api/admin/deleted-users/:id
// @access  Private / Admin
const purgeDeletedUserArchive = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid deleted user archive ID.' });
    }

    const existing = await DeletedUser.findById(id).select('_id userId').lean();
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Deleted user record not found.' });
    }

    await DeletedUser.deleteOne({ _id: existing._id });

    res.json({
      success: true,
      message: 'Archived deleted user record permanently erased.'
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getAllUsers,
  getUserDeepDetails,
  updateUserRole,
  deleteUser,
  getDeletedUsers,
  getDeletedUserDetails,
  purgeDeletedUserArchive
};
